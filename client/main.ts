import './style.css'
import { chapterList, journeyCard, returnCoin, sectionId, sectionMenu, sectionOptions, tip } from './journey'
import { chapters, names } from '../shared/towerNames'
import { COURSES, endlessCourse, buildTrack, courseById, type Course } from '../shared/courses'
import { COLORS, PHYSICS_HZ, magnitude, NEUTRAL, type ClientMessage, type Room, type ServerMessage, type Snapshot } from '../shared/model'
import { icon } from './icons'
import { defaultMode, Input, type InputMode, type InputPreference } from './input'
import { GameAudio } from './audio'
import type { Graphics, RaceView } from './scene'

const tabletTest=new URLSearchParams(location.search).get('tablet-test')==='1'
const app=document.querySelector<HTMLDivElement>('#app')!
const safe=(value:string)=>value.replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]!))
const initialInvite=(new URL(location.href).searchParams.get('room')??'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)
type Settings={input:InputPreference;graphics:Graphics;volume:number}
const defaults:Settings={input:'auto',graphics:matchMedia('(pointer: coarse)').matches?'low':'balanced',volume:0.64}
const readSettings=():Settings=>{
  try {return {...defaults,...JSON.parse(localStorage.getItem('cart-settings')??'{}')}}
  catch {return {...defaults}}
}
const settings=readSettings()
const audio=new GameAudio()
audio.setVolume(settings.volume)
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T|null
const timeLabel=(seconds:number)=>{
  const total=Math.round(seconds*100)
  const time=[Math.floor(total/6000),Math.floor(total/100)%60,total%100]
  const [minutes,whole,fraction]=time.map(part=>String(part).padStart(2,'0'))
  return `${minutes}:${whole}.${fraction}`
}
type Dialog='create'|'join'|'settings'|'controls'|'course'|'pause'|'leave'|null
type Session={id:string;token:string;code:string}
let room:Room|undefined
let session:Session|undefined
try {session=JSON.parse(sessionStorage.getItem('cart-session')??'null')??undefined} catch {}
let socket:WebSocket
let connection:'connecting'|'online'|'offline'='connecting'
let serverFeatures:string[]|undefined
let waitingInvite=initialInvite
let dialog:Dialog=null
let selected=COURSES[0]
let modalError=''
let pending=false
let page=0
let practiceSection=0
let creatingCourse=COURSES[0]
const longMode=()=>selected.id===endlessCourse.id
const gateCount=()=>longMode()?9:buildTrack(selected).gates.length
let view:RaceView|undefined
let latest:Snapshot|undefined
let input:Input|undefined
let surfaceToken=0
let inputSequence=0
let activeRun=0
let inputMode:InputMode=settings.input==='auto'?defaultMode():settings.input
let snapshotNotice=''
let noticeTimer=0
let reconnectTimer=0
let toastTimer=0
let paused=false
let networkingSince=0
let resumeStarted=0
let wasConnected=false
let mounted=false

const PLAY_STYLES:Record<InputMode,string>={keyboard:'키보드',touch:'터치',gamepad:'게임패드'}
const controlsCopy:Record<InputMode,[string,string][]> = {
  keyboard:[['W / ↑','발 밀기'],['A D / ← →','조향'],['S / Space','브레이크'],['Q E','몸 기울이기'],['드래그','시점'],['Esc','메뉴']],
  touch:[['왼쪽 조이스틱','조향 · 발 밀기'],['브레이크','제동'],['← / →','몸 기울이기'],['오른쪽 드래그','시점']],
  gamepad:[['L 스틱','조향'],['RT','발 밀기'],['LT','브레이크'],['LB / RB','몸 기울이기'],['R 스틱','시점']],
}

function connect() {
  clearTimeout(reconnectTimer)
  connection='connecting';serverFeatures=undefined;paintConnection()
  const address=import.meta.env.VITE_WS_URL || `${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws`
  socket=new WebSocket(address)
  socket.addEventListener('open',()=>{
    connection='online';paintConnection()
    if (session && !local) {
      resumeStarted ||= Date.now()
      send({type:'resume',code:session.code,token:session.token})
    }
    else if (waitingInvite && !room) {dialog='join';renderDialog()}
  })
  socket.addEventListener('message',event=>{
    let message:ServerMessage
    try {message=JSON.parse(event.data)} catch {return}
    if(message.type==='hello'){
      serverFeatures=message.features??[]
      return
    }
    if (!local) receive(message)
  })
  socket.addEventListener('close',()=>{
    connection='offline'
    networkingSince ||= Date.now()
    if (!local) {pending=false;input?.clear()}
    paintConnection()
    clearTimeout(reconnectTimer)
    reconnectTimer=window.setTimeout(connect,Math.min(3500,750+(Date.now()-networkingSince)*0.08))
  })
}

function receive(message:ServerMessage) {
  if (message.type==='joined') {
    session={id:message.id,token:message.token,code:message.room.code}
    if (!local) sessionStorage.setItem('cart-session',JSON.stringify(session))
    room=message.room;waitingInvite='';pending=false;modalError='';paused=false;dialog=null
    networkingSince=0;resumeStarted=0;wasConnected=true
    setCourse(room.course)
    clearInviteQuery()
    mount()
  } else if (message.type==='room') {
    if (!room || message.room.code!==room.code) return
    const old=room
    room=message.room
    setCourse(room.course)
    if (room.phase==='lobby' && old.phase!=='lobby') {paused=false;dialog=null}
    if (room.run!==old.run) {paused=false;dialog=null;latest=undefined}
    mount()
  } else if (message.type==='state') {
    if (!room || message.state.run!==room.run) return
    const state=message.state
    if (latest && latest.run===state.run && state.seq<=latest.seq) return
    const before=latest
    latest=state
    if (state.epoch!==before?.epoch || state.run!==before?.run) inputSequence=0
    if (before?.run===state.run && before.epoch!==state.epoch) notice('체크포인트로 복귀했습니다')
    if (before?.run===state.run && before.checkpoint!==state.checkpoint) notice(`체크포인트 ${state.checkpoint} 활성화`)
    view?.update(state)
    if (state.phase==='finished' && before?.phase!=='finished') {
      audio.update(state,session?.id??'',false)
      renderRacePanel()
    }
  } else if (message.type==='error') {
    pending=false
    if (message.code==='resume') {
      room=undefined;session=undefined;latest=undefined
      sessionStorage.removeItem('cart-session')
      mount();toast(message.message)
    } else if (message.code==='occupied') {
      if (!wasConnected && Date.now()-resumeStarted>4800) {
        session=undefined;room=undefined
        sessionStorage.removeItem('cart-session')
        mount();toast(message.message)
      } else {
        clearTimeout(reconnectTimer)
        reconnectTimer=window.setTimeout(()=>{if (session) send({type:'resume',code:session.code,token:session.token})},1400)
      }
    } else if (dialog) {modalError=message.message;renderDialog()}
    else toast(message.message)
  }
}

let local=false
let simulator:typeof import('../server/physics')|undefined
let practice:import('../server/physics').Race|undefined
let accumulated=0
function send(message:ClientMessage) {
  if (local && room) {
    if (message.type==='start'||message.type==='retry') {
      practice?.dispose()
      practice=new simulator!.Race(selected,['local'],room.run+1,longMode()?practiceSection:0)
      accumulated=0
      receive({type:'room',room:{...room,run:practice.run,phase:'countdown'}})
      receive({type:'state',state:practice.snapshot()})
    } else if (message.type==='vote') {
      practice?.reset()
    } else if (message.type==='course') {
      receive({type:'room',room:{...room,course:message.course}})
    } else if (message.type==='leave'||message.type==='lobby') {
      practice?.dispose()
      practice=undefined
      latest=undefined
      if (message.type==='leave') local=false
      else receive({type:'room',room:{...room,phase:'lobby'}})
    }
    return true
  }
  if(socket?.readyState===WebSocket.OPEN && (message.type==='create'||message.type==='course') &&
     message.course===endlessCourse.id && !serverFeatures?.includes('endless')){
    const error=serverFeatures
      ?'현재 온라인 서버는 장편 모드를 지원하지 않습니다. 구간 연습은 이용할 수 있어요.'
      :'서버 기능을 확인 중입니다. 잠시 후 다시 시도하세요.'
    if(dialog){modalError=error;renderDialog()}
    else toast(error)
    return false
  }
  if (socket?.readyState===WebSocket.OPEN) {socket.send(JSON.stringify(message));return true}
  if (message.type!=='input') toast('서버에 다시 연결 중입니다.')
  return false
}
function leave() {
  send({type:'leave'});room=undefined;session=undefined;latest=undefined;dialog=null;paused=false;pending=false
  sessionStorage.removeItem('cart-session')
  clearInviteQuery();mount()
  if (!socket) connect()
}
function clearInviteQuery() {
  const url=new URL(location.href)
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room');history.replaceState(null,'',url)
  }
}
function toast(message:string) {
  const element=$('toast')
  if (!element) return
  element.textContent=message;element.classList.add('show')
  clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>element.classList.remove('show'),3300)
}
function notice(message:string) {
  snapshotNotice=message
  clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>{snapshotNotice=''},2100)
}

const button=(label:string,action:string,kind='secondary',symbol='',extra='')=>
  `<button type="button" class="button ${kind}" data-action="${action}" ${extra}>${symbol?icon(symbol,19):''}<span>${label}</span></button>`
const iconButton=(label:string,action:string,i:string,extra='')=>
  `<button type="button" class="icon-btn" data-action="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(i,19)}</button>`
const courseNumber=(course:Course)=>String(COURSES.indexOf(course)+1).padStart(2,'0')
const difficulty=(course:Course)=>`<span class="difficulty level-${course.level}"><b></b>${course.difficulty}</span>`
const logo=()=>`<button type="button" class="brand" data-action="home" aria-label="카트 탈주 홈"><img src="${import.meta.env.BASE_URL}mark.svg" alt=""><span>카트 탈주<small>CART ESCAPE</small></span></button>`

function header() {
  return `<header class="topbar"><div class="shell topbar-inner">${logo()}<nav aria-label="게임 메뉴">
    <span class="network" id="network"><i></i><span>연결 중</span></span>
    ${iconButton('설정','settings','settings')} </nav></div></header>`
}
function footer() {
  return `<footer class="footer shell"><div><img src="${import.meta.env.BASE_URL}mark.svg" alt=""><span>CART ESCAPE</span></div><button class="plain-btn footer-controls" type="button" data-action="controls">${icon('keyboard',17)} 조작법</button><span>2–4인 온라인 협동 게임</span></footer>`
}
function courseCard(course:Course,isSelected=false) {
  return `<button type="button" class="course-card${isSelected?' selected':''}" data-action="course:${course.id}" ${room?'aria-pressed="'+String(isSelected)+'"':''}>
    <div class="course-image course-${course.id}" style="--accent:#${course.look.accent.toString(16).padStart(6,'0')}">
      <img src="${import.meta.env.BASE_URL}courses/${course.id}.webp" alt="" width="640" height="360"><span class="course-index">${courseNumber(course)}</span>
      ${isSelected?'<span class="course-tick">'+icon('check',16)+'</span>':''}</div>
    <div class="course-card-body"><h3>${course.name}</h3><div>${difficulty(course)}<span class="card-time">${icon('clock',13)}${course.target}</span></div></div></button>`
}
function courseRail() {
  return `<div class="course-grid">${COURSES.slice(page*4,page*4+4).map(course=>courseCard(course)).join('')}</div>`
}
function controlsLine(mode:InputMode) {
  return controlsCopy[mode].map(([key,label])=>`<span><kbd>${key}</kbd> ${label}</span>`).join('')
}
function renderTitle() {
  app.innerHTML=`${header()}<main class="shell landing">
    <section class="hero" aria-labelledby="game-title">
      <img class="hero-art" src="${import.meta.env.BASE_URL}escape-hero.webp" alt="두 탑승자가 사슬로 이어진 쇼핑카트에 앉아 야간 주차장 램프를 달리는 모습" fetchpriority="high">
      <div class="hero-shade"></div>
      <div class="hero-content">
        <div class="hero-tag">${icon('users',16)} <span>2–4인 온라인 협동</span></div>
        <h1 id="game-title">카트 <em>탈주</em></h1>
        <div class="english-title">CART ESCAPE<span></span></div>
        <p>사슬로 이어진 쇼핑카트에 올라타세요.<br>여덟 코스와 장편 모드에 도전하세요.</p>
        <div class="hero-actions">
          ${button('방 만들기','create','primary','plus')}
          ${button('방 참가','join','secondary','join')}
          ${button('혼자 연습','practice','tertiary','play')}
        </div>
      </div>
      <div class="hero-caption">${icon('map',16)}<span>폐점 후 배송로</span></div>
    </section>
    <div class="quick-controls"><span class="quick-label">${icon('keyboard',18)} 기본 조작</span><div>${controlsLine(settings.input==='auto'?defaultMode():settings.input).split('</span>').slice(0,4).map(x=>x+'</span>').join('')}</div><button type="button" class="plain-btn" data-action="controls">전체 조작법 ${icon('right',14)}</button></div>
    ${journeyCard()}
    <section class="tracks" aria-labelledby="tracks-title"><div class="section-heading">
      <div><h2 id="tracks-title">코스 둘러보기</h2><p>각 코스의 지형과 목표 기록을 확인하세요.</p></div>
      <div class="pagination">${iconButton('이전 코스','previous','left',page===0?'disabled':'')}<span id="page-count">${page+1} / 2</span>${iconButton('다음 코스','next','right',page===1?'disabled':'')}</div>
    </div><div id="course-rail">${courseRail()}</div></section>
  </main>${footer()}<div id="modal"></div><div class="toast" id="toast" role="status"></div>`
}
function lobbyMember(player:Room['players'][number],index:number,host:boolean,total:number) {
  const role=total===1?'중앙':index===0?'왼쪽':index===total-1?'오른쪽':'중간'
  return `<div class="member" style="--player:${player.color}">
    <div class="slot-number">${String(index+1).padStart(2,'0')}</div>
    <div class="member-identity"><b>${safe(player.name)} ${player.id===session?.id?'<span>나</span>':''}</b><small>${role}${player.id===room?.host?' · 방장':''}</small></div>
    <span class="member-status ${player.ready?'ready':''}">${!player.connected?'연결 끊김':room?.solo?'연습':player.ready?'준비 완료':'대기 중'}</span>
    ${host&&!room?.solo?`<div class="orders">${iconButton('왼쪽으로 이동','move:'+player.id+':-1','up',index===0?'disabled':'')}${iconButton('오른쪽으로 이동','move:'+player.id+':1','down',index===total-1?'disabled':'')}</div>`:''}
  </div>`
}
function renderLobby() {
  const r=room!
  const host=r.host===session?.id
  const myself=r.players.find(p=>p.id===session?.id)
  const starts=r.solo || (r.players.length>=2 && r.players.every(p=>p.ready&&p.connected))
  app.innerHTML=`${header()}<main class="shell lobby">
    <button class="plain-btn back" type="button" data-action="home">${icon('left',17)} 타이틀</button>
    <div class="lobby-intro"><div><div class="overline">${icon(r.solo?'play':'users',17)} ${r.solo?'SOLO PRACTICE':'ONLINE CO-OP'}</div><h1>${r.solo?'혼자 연습':'온라인 대기실'}</h1><p>${r.solo?'코스를 골라 카트 조작을 연습하세요.':'팀을 모으고 같은 코스를 준비하세요.'}</p></div>
    ${r.solo?'':`<div class="room-code"><div><small>방 코드</small><b>${r.code}</b></div>${button('초대 링크','invite','secondary','copy')}</div>`}</div>
    ${journeyCard(longMode(),host)}
    <div class="lobby-columns"><section class="panel team-panel"><div class="panel-title"><h2>${r.solo?'내 카트':'카트 순서'}</h2><span>${r.players.length} / ${r.solo?1:4}</span></div>
      <div class="members">${r.players.map((player,i)=>lobbyMember(player,i,host,r.players.length)).join('')}
      ${r.solo?'':Array.from({length:4-r.players.length},(_,i)=>`<div class="member vacant"><div class="slot-number">${String(r.players.length+i+1).padStart(2,'0')}</div><span>빈 슬롯</span></div>`).join('')}</div>
      ${local && longMode()?sectionMenu(practiceSection):''}
      <div class="lobby-actions">
        ${r.solo?'':button(myself?.ready?'준비 취소':'준비','ready',myself?.ready?'secondary':'primary','check')}
        ${host?button('출발','start',r.solo||starts?'primary':'secondary','play',starts?'':'disabled'):''}
      </div>
      ${r.solo?'':`<p class="panel-hint">${starts?'모든 팀원이 준비했습니다.':r.players.length<2?'친구를 초대해 2명 이상 모이면 출발할 수 있습니다.':'모든 팀원이 준비하면 방장이 출발할 수 있습니다.'}</p>`}
    </section><section class="panel selected-panel">
      <img src="${import.meta.env.BASE_URL}courses/${selected.id}.webp" alt="${selected.name} 실제 코스 미리보기">
      <div class="selected-body"><div class="overline">선택한 코스</div><div class="selected-heading"><h2>${selected.name}</h2>${difficulty(selected)}</div><p>${selected.description}</p>${longMode()?chapterList():`<ol class="selected-landmarks">${selected.landmarks.map(landmark=>`<li>${landmark}</li>`).join('')}</ol><span class="card-time">${icon('clock',16)} 목표 ${selected.target}</span>`}</div>
    </section></div>
    <section class="tracks lobby-tracks" aria-labelledby="tracks-title"><div class="section-heading"><div><h2 id="tracks-title">코스 선택</h2><p>${host?'카드를 선택해 이번 주행의 코스를 바꾸세요.':'방장이 바꾼 코스가 팀 전체에 적용됩니다.'}</p></div></div><div class="course-grid">${COURSES.map(course=>courseCard(course,course.id===selected.id)).join('')}</div></section>
  </main>${footer()}<div id="modal"></div><div class="toast" id="toast" role="status"></div>`
}

function paintConnection() {
  const el=$('network')
  if (!el) return
  el.classList.toggle('connected',connection==='online')
  const label=el.querySelector('span')!
  label.textContent=connection==='online'?'서버 연결됨':connection==='connecting'?'연결 중':'재연결 중'
  $('reconnecting')?.classList.toggle('visible',connection!=='online')
}
function setCourse(id:string) {selected=courseById(id)??COURSES[0]}
function mount() {
  const racing=Boolean(room && room.phase!=='lobby')
  if (racing && activeRun===room?.run && $('world')) {
    renderRacePanel();paintConnection();return
  }
  if (racing) {void mountRace();return}
  surfaceToken++;activeRun=0
  input?.dispose();input=undefined
  view?.dispose();view=undefined
  audio.quiet()
  if (room) renderLobby()
  else renderTitle()
  paintConnection();renderDialog()
}
function raceMarkup() {
  return `<main class="race${longMode()?' race-journey':''}" id="race" data-mode="${inputMode}">
    <canvas id="world" aria-label="3D 주행 화면"></canvas><div class="race-vignette"></div>
    <div class="race-top">
      <div class="race-course"><div class="live-dot"></div><div><small id="chapter-name">${room?.solo?'혼자 연습':'팀 주행'} · ${longMode()?'장편':courseNumber(selected)}</small><b id="section-name">${selected.name}</b></div></div>
      <div class="race-time"><small>팀 시간</small><b id="race-time">00:00.00</b></div>
      ${iconButton('주행 메뉴','pause','menu')}
    </div>
    <div class="checkpoint-hud"><small>${icon('flag',14)} 체크포인트</small><b id="race-cp">0 / ${gateCount()}</b><div class="cp-dots" id="cp-dots"></div></div>
    <div id="team-hud" class="team-hud"></div><div id="markers" class="markers"></div>
    <div class="countdown" id="countdown" aria-live="polite"></div>
    ${longMode()?'<div class="journey-hint" id="journey-hint"></div>':''}
    <div class="race-notice" id="race-notice"></div><div class="reconnecting" id="reconnecting">${icon('danger',17)} 서버에 다시 연결 중</div>
    <div class="race-bottom"><div class="speed"><b id="speed">0</b><small>km/h</small></div><div class="chain-hud" id="chain-hud"></div></div>
    <div class="race-keys" id="race-keys"></div>
    <div class="touch-controls"><div class="left-touch"><button type="button" class="stick" aria-label="조향 및 발 밀기"><i></i></button></div>
      <div class="right-touch"><div class="lean-touch"><button type="button" data-drive="left" aria-label="왼쪽으로 기울이기">${icon('left',24)}</button><button type="button" data-drive="right" aria-label="오른쪽으로 기울이기">${icon('right',24)}</button></div>
      <button type="button" class="brake-touch" data-drive="brake">${icon('brake',26)}<span>브레이크</span></button></div></div>
    <div class="rotate-tip">가로로 돌리면 앞길이 더 잘 보여요.</div>
    <div id="race-panel"></div><div id="modal"></div><div class="toast" id="toast" role="status"></div></main>`
}
async function mountRace() {
  const r=room!, token=++surfaceToken
  activeRun=r.run
  snapshotNotice=''
  lastPaint=0
  input?.dispose();view?.dispose();view=undefined
  app.innerHTML=raceMarkup()
  renderRacePanel();renderDialog();paintConnection()
  const canvas=$<HTMLCanvasElement>('world')!
  const touch=$('race')!.querySelector<HTMLElement>('.touch-controls')!
  input=new Input(canvas,touch,settings.input,mode=>{
    inputMode=mode
    $('race')?.setAttribute('data-mode',mode)
    const element=$('race-keys')
    if (element) element.innerHTML=`<span class="mode-name">${icon(mode,16)} ${PLAY_STYLES[mode]}</span>${controlsLine(mode)}`
  },()=>showDialog(dialog==='pause'?null:'pause'))
  try {
    const {RaceView}=await import('./scene')
    if (token!==surfaceToken) return
    view=new RaceView(canvas,selected,r.players,session?.id??'',settings.graphics,paintRace,
      tabletTest?local:undefined)
    if (latest?.run===r.run) view.update(latest)
  } catch (error) {
    if (token!==surfaceToken) return
    console.error(error)
    $('countdown')!.textContent='이 브라우저에서 3D 화면을 열 수 없습니다.'
  }
}
let lastPaint=0
function setText(id:string,value:string) {
  const el=$(id)
  if (el && el.textContent!==value) el.textContent=value
}
function paintRace(state:Snapshot,markers:{id:string;x:number;y:number;edge:boolean;angle:number}[]) {
  if (!room) return
  const now=performance.now()
  const markerLayer=$('markers')
  if (markerLayer) for (const mark of markers) {
    const player=room.players.find(p=>p.id===mark.id)
    if (!player) continue
    let element=markerLayer.querySelector<HTMLElement>(`[data-marker="${player.id}"]`)
    if (!element) {
      element=document.createElement('span');element.dataset.marker=player.id
      element.style.setProperty('--player',player.color)
      element.innerHTML=`<i>${icon('arrow',13)}</i><b>${safe(player.name)}</b>`
      markerLayer.append(element)
    }
    element.classList.toggle('edge',mark.edge)
    element.style.transform=`translate(${mark.x}px,${mark.y}px) translate(-50%,-50%)`
    element.style.setProperty('--angle',`${mark.angle}rad`)
  }
  if (now-lastPaint<65) return
  lastPaint=now
  const index=state.carts.findIndex(cart=>cart.id===session?.id), cart=state.carts[index]
  if (!cart) return
  setText('race-time',timeLabel(state.time))
  const total=gateCount()
  setText('race-cp',`${state.checkpoint} / ${total}`)
  const dots=$('cp-dots')
  if (dots && dots.dataset.checkpoint!==String(state.checkpoint)) {
    dots.innerHTML=Array.from({length:total},(_,i)=>`<i class="${i<state.checkpoint?'lit':''}"></i>`).join('')
    dots.dataset.checkpoint=String(state.checkpoint)
  }
  if (state.tower) {
    const {section,parked}=state.tower
    const chapter=Math.floor(section/10)
    setText('chapter-name',`${chapters[chapter]} · ${Math.round(cart.p.y)} m`)
    setText('section-name',`${sectionId(section)}  ${names[section]}`)
    setText('journey-hint',section===99?`반납 ${parked} / ${state.carts.length} · 각자 빈 칸에 정차하세요`:tip(section))
  }
  setText('speed',String(Math.round(magnitude(cart.v)*3.6)))
  setText('countdown',state.phase==='countdown'?String(Math.ceil(state.countdown)):state.time<0.64?'출발!':'')
  const deviceMessage=state.device.mode==='warning'?'발판 출발 · 브레이크를 잡으세요':state.device.mode==='moving'?'발판 이동 중':state.device.mode==='landed'?'반대편 부두에 도착했습니다':''
  const recoveryControl=inputMode==='touch'?'조이스틱 좌우':inputMode==='gamepad'?'왼쪽 스틱 좌우':'← / → 또는 A / D'
  setText('race-notice',cart.tipped?`전복 · ${cart.recoverSide===1?'← 왼쪽':cart.recoverSide===-1?'오른쪽 →':recoveryControl} 유지`:state.tower?.warning || snapshotNotice || deviceMessage)
  const team=$('team-hud')
  if (team) {
    const html=room.players.map((player,i)=>{
      const other=state.carts.find(c=>c.id===player.id)
      const status=!player.connected?'재접속 중':other?.tipped?'전복':other&&other.grounded===0?'공중':'주행'
      return `<div style="--player:${player.color}"><i></i><b>${safe(player.name)}${i===index?' · 나':''}</b><small>${status}</small></div>`
    }).join('')
    if (team.dataset.state!==html) {team.dataset.state=html;team.innerHTML=html}
  }
  const chain=$('chain-hud')
  if (chain && !room.solo) {
    const html=[['왼쪽',state.chains[index-1]],['오른쪽',state.chains[index]]].map(([side,value])=>{
      const data=typeof value==='string'?undefined:value
      const tension=data?.tension??0
      const level=tension>0.76?'strong':tension>0.44?'pull':'loose'
      return `<div data-tension="${level}" class="${data?'':'no-chain'}">${icon(side==='왼쪽'?'left':'right',16)}<span>${side} 팀원</span><b>${data?(level==='strong'?icon('danger',13)+' 강한 당김':level==='pull'?icon('chain',13)+' 당김':'느슨함'):'없음'}</b></div>`
    }).join('')
    if (chain.dataset.state!==html) {chain.dataset.state=html;chain.innerHTML=html}
  }
  audio.update(state,session?.id??'',selected.id==='rooftop')
}
function renderRacePanel() {
  const root=$('race-panel')
  if (!root) return
  if (room?.phase==='finished' && latest?.phase==='finished') {
    const host=room.host===session?.id
    const retry=host && room.players.every(p=>p.connected)
    root.innerHTML=`<div class="result-back"><section class="result" aria-label="주행 결과">
      ${longMode()?returnCoin(!room.solo):`<div class="result-icon">${icon('trophy',33)}</div>`}<div class="overline">${selected.name}</div>
      <h1>${longMode()?'100원 반환 완료':'탈주 성공!'}</h1><div class="result-time"><small>${longMode()&&room.solo&&practiceSection>0?sectionId(practiceSection)+'부터 연습 시간':'팀 완주 시간'}</small><b>${timeLabel(latest.time)}</b></div>
      <div class="result-stats"><span>${icon('redo',17)} 복귀 ${latest.resets}회</span><span>${icon('flag',17)} 체크포인트 ${latest.checkpoint}개</span></div>
      <div class="result-actions">${button('다시 달리기','retry','primary','redo',retry?'':'disabled')}${button('대기실로','lobby','secondary','left')}</div>
      ${host?'':'<p class="panel-hint">팀 재도전은 방장이 시작합니다.</p>'}
    </section></div>`
  } else root.innerHTML=''
  if (dialog==='pause') renderDialog()
}

function showDialog(next:Dialog) {
  dialog=next;modalError='';pending=false
  if (next) audio.enable()
  paused=Boolean(next)
  input?.setActive(!paused)
  if (paused && latest) send({type:'input',run:latest.run,epoch:latest.epoch,seq:++inputSequence,drive:NEUTRAL})
  renderDialog()
}
function renderDialog() {
  const root=$('modal')
  if (!root) return
  const prior=root.querySelector<HTMLFormElement>('form')
  const name=String(new FormData(prior??document.createElement('form')).get('nickname')??localStorage.getItem('cart-nickname')??'')
  const code=String(new FormData(prior??document.createElement('form')).get('code')??waitingInvite??'')
  if (!dialog) {root.innerHTML='';return}
  let title='',content=''
  switch (dialog) {
    case 'create':
    case 'join': {
      const join=dialog==='join'
      title=join?'방 참가':'방 만들기'
      content=`<p class="dialog-intro">${join?'친구가 공유한 방 코드를 입력하세요.':creatingCourse===endlessCourse?'끝없는 장바구니 · 방을 열고 함께 달릴 친구를 초대하세요.':'닉네임을 정하고 친구에게 초대 링크를 공유하세요.'}</p>
        <form id="room-form"><label>닉네임<input name="nickname" autocomplete="nickname" maxlength="20" placeholder="카트 라이더" value="${safe(name)}"></label>
        ${join?`<label>방 코드<input class="code-input" name="code" autocapitalize="characters" autocomplete="off" spellcheck="false" pattern="[A-Za-z0-9]{5}" maxlength="5" required placeholder="방 코드 5자리" value="${safe(code)}"></label>`:''}
        ${modalError?`<p class="form-error" role="alert">${safe(modalError)}</p>`:''}
        <button class="button primary" type="submit" ${pending?'disabled':''}>${icon(join?'join':'plus',19)} ${pending?'연결 중…':title}</button></form>`
      break
    }
    case 'settings':
      title='설정'
      content=`<form id="settings-form">
        <label>조작 UI<select name="input"><option value="auto" ${settings.input==='auto'?'selected':''}>입력에 따라 자동 전환</option>${Object.entries(PLAY_STYLES).map(([value,label])=>`<option value="${value}" ${settings.input===value?'selected':''}>${label}</option>`).join('')}</select></label>
        <label>그래픽 품질<select name="graphics"><option value="high" ${settings.graphics==='high'?'selected':''}>높음 · 그림자, 고해상도</option><option value="balanced" ${settings.graphics==='balanced'?'selected':''}>균형 · 기본 해상도</option><option value="low" ${settings.graphics==='low'?'selected':''}>낮음 · 태블릿용, 효과 감소</option></select></label>
        <label>소리 크기 <input name="volume" type="range" min="0" max="1" step="0.05" value="${settings.volume}"></label>
        ${button('닫기','close','primary','check')}</form>`
      break
    case 'controls':
      title='조작법'
      content=`<div class="controls-table">${Object.entries(controlsCopy).map(([mode,entries])=>`<section><h3>${icon(mode,19)}${PLAY_STYLES[mode as InputMode]}</h3><div>${entries.map(([key,label])=>`<span><kbd>${key}</kbd>${label}</span>`).join('')}</div></section>`).join('')}</div>`
      break
    case 'course': {
      const c=detailCourse
      title=c.name
      if (c===endlessCourse) {
        content=`<img class="detail-image" src="${import.meta.env.BASE_URL}courses/endless.webp" alt="끝없는 장바구니 실제 코스 미리보기">
          <p class="journey-intro">${c.description}</p>${chapterList()}
          <p class="dialog-intro">모두 게이트에 도착하면 복귀 지점이 저장돼요. 떨어지면 아래층에서 길을 찾거나 메뉴에서 복귀하세요.</p>
          ${room?'':`<div class="result-actions">${button('방 만들기','tower-create','primary','plus')}${button('구간 연습','practice:endless','secondary','play')}</div>`}`
        break
      }
      content=`<img class="detail-image" src="${import.meta.env.BASE_URL}courses/${c.id}.webp" alt="${c.name} 실제 코스 미리보기"><div class="detail-chips">${difficulty(c)}<span>${icon('clock',16)} 목표 ${c.target}</span></div><p class="dialog-intro">${c.description}</p><ol class="landmarks">${c.landmarks.map(landmark=>`<li>${landmark}</li>`).join('')}</ol>${room?'':button('이 코스 연습','practice:'+c.id,'primary','play')}`
      break
    }
    case 'pause': {
      title='주행 메뉴'
      const majority=Math.floor((room?.players.length??1)/2)+1
      content=`<div class="pause-actions">${button('계속 달리기','close','primary','play')}${button(room?.solo?'체크포인트 복귀':`복귀 투표 ${room?.votes??0} / ${majority}`,'vote','secondary','redo')}${button('시점 초기화','camera','secondary','mouse')}${button('설정','settings','secondary','settings')}${button('조작법','controls','secondary','keyboard')}
      ${room?.host===session?.id||room?.expired?button('대기실로','lobby','secondary','left'):button('방 나가기','home','secondary','left')}</div>
      ${local && longMode()?sectionMenu(latest?.tower?.section??practiceSection,true):''}
      <p class="panel-hint">${local?'연습이 일시 정지됐습니다.':'메뉴가 열려 있는 동안에도 주행 시간은 계속 흐릅니다.'}</p>`
      break
    }
    case 'leave':
      title='방을 나갈까요?'
      content=`<p class="dialog-intro">방을 나가면 현재 주행에서 내 카트의 조작권을 놓게 됩니다.</p><div class="result-actions">${button('계속하기','close','secondary')}${button('방 나가기','leave','primary','join')}</div>`
  }
  root.innerHTML=`<div class="modal-back" data-dismiss="true"><section class="dialog ${dialog==='controls'?'dialog-wide':''}" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-header"><h2 id="dialog-title">${title}</h2>${iconButton('닫기','close','close')}</div>${content}</section></div>`
  if ((dialog==='join'||dialog==='create') && !pending) {
    root.querySelector<HTMLInputElement>(dialog==='join'&&code?'input[name=nickname]':dialog==='join'?'input[name=code]':'input')?.focus({preventScroll:true})
  }
}

let detailCourse=COURSES[0]
async function enterPractice(course:Course) {
  audio.enable()
  const nick=localStorage.getItem('cart-nickname')||'카트 라이더'
  if (pending || session) return
  pending=true
  const control=document.querySelector<HTMLButtonElement>(`[data-action="practice:${course.id}"]`) ??
    document.querySelector<HTMLButtonElement>('[data-action="practice"]')
  const priorLabel=control?.innerHTML
  if (control) {control.disabled=true;control.textContent='연습 준비 중…'}
  try {
    if (!simulator) {
      const engine=await import('../server/physics')
      await engine.initPhysics()
      simulator=engine
    }
    if (session || room) return
    local=true
    receive({type:'joined',id:'local',token:'',room:{
      code:'LOCAL',host:'local',solo:true,course:course.id,phase:'lobby',run:0,votes:0,expired:false,
      players:[{id:'local',name:nick,color:COLORS[0],connected:true,ready:true}]
    }})
  } catch (error) {
    console.error(error)
    toast('연습 모드를 불러오지 못했습니다.')
    if (control && priorLabel) {control.disabled=false;control.innerHTML=priorLabel}
  } finally {pending=false}
}
function copyInvite() {
  if (!room) return
  const url=new URL(location.href);url.searchParams.set('room',room.code)
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(url.href).then(()=>toast('초대 링크를 복사했습니다.')).catch(()=>copyFallback(url.href))
  } else copyFallback(url.href)
}
function copyFallback(text:string) {
  const input=document.createElement('textarea');input.value=text;input.style.position='fixed';input.style.opacity='0'
  document.body.append(input);input.select()
  const copied=document.execCommand('copy');input.remove()
  if (copied) toast('초대 링크를 복사했습니다.')
  else window.prompt('초대 링크',text)
}
app.addEventListener('click',event=>{
  const target=event.target as HTMLElement
  const button=target.closest<HTMLButtonElement>('button[data-action]')
  if (!button) {if (target.dataset.dismiss) showDialog(null);return}
  if (button.disabled) return
  audio.enable()
  const action=button.dataset.action!
  if (action==='tower-create' || action==='create') {
    creatingCourse=action==='tower-create'?endlessCourse:COURSES[0]
    showDialog('create')
  } else if (action==='restart-section' && local && longMode()) {
    practiceSection=Number(document.querySelector<HTMLSelectElement>('[name=journey-section]')!.value)
    showDialog(null)
    send({type:'retry'})
  } else if (action==='join'||action==='settings'||action==='controls'||action==='pause') showDialog(action)
  else if (action==='close') showDialog(null)
  else if (action==='home') {
    if (room?.phase==='racing'||room?.phase==='countdown') showDialog('leave')
    else if (room) leave()
    else {showDialog(null);window.scrollTo({top:0,behavior:'smooth'})}
  } else if (action==='leave') leave()
  else if (action==='practice') {if (!pending) enterPractice(COURSES[0])}
  else if (action.startsWith('practice:')) {if (!pending) enterPractice(courseById(action.split(':')[1])??COURSES[0])}
  else if (action==='next'||action==='previous') {
    page=action==='next'?1:0
    $('course-rail')!.innerHTML=courseRail()
    setText('page-count',`${page+1} / 2`)
    document.querySelector<HTMLButtonElement>('[data-action=previous]')!.disabled=page===0
    document.querySelector<HTMLButtonElement>('[data-action=next]')!.disabled=page===1
  } else if (action.startsWith('course:')) {
    const course=courseById(action.split(':')[1])
    if (!course) return
    if (room?.host===session?.id && room && course.id!==room.course) send({type:'course',course:course.id})
    else {detailCourse=course;showDialog('course')}
  } else if (action.startsWith('move:')) {
    const [,player,by]=action.split(':');send({type:'reorder',player,by:Number(by)})
  } else if (action==='invite') copyInvite()
  else if (action==='camera') {view?.recenter();showDialog(null)}
  else if (action==='vote') {send({type:'vote'});showDialog(null)}
  else if (action==='lobby') {showDialog(null);send({type:'lobby'})}
  else if (action==='ready'||action==='start'||action==='retry') send({type:action})
})
app.addEventListener('submit',event=>{
  const form=event.target as HTMLFormElement
  event.preventDefault()
  if (form.id!=='room-form'||pending) return
  const values=new FormData(form)
  const name=String(values.get('nickname')??'').trim()||'카트 라이더'
  localStorage.setItem('cart-nickname',name)
  const requested=dialog==='join'?{type:'join' as const,name,code:String(values.get('code')??'').trim().toUpperCase()}:{type:'create' as const,name,course:creatingCourse.id}
  if (send(requested)) {pending=true;modalError='';renderDialog()}
})
app.addEventListener('change',event=>{
  const choice=event.target
  if (!(choice instanceof HTMLSelectElement) || !local || !longMode()) return
  const select=document.querySelector<HTMLSelectElement>('[name=journey-section]')
  if (!select) return
  if (choice.name==='journey-chapter') select.innerHTML=sectionOptions(Number(choice.value)*10)
  else if (choice!==select) return
  const index=Number(select.value)
  if (room?.phase==='lobby') practiceSection=index
  setText('section-tip',tip(index))
})
app.addEventListener('input',event=>{
  const target=event.target as HTMLInputElement
  if (target.name==='code') target.value=target.value.toUpperCase().replace(/[^0-9A-Z]/g,'')
  if (target.form?.id!=='settings-form') return
  if (target.name==='input') {settings.input=target.value as InputPreference;input?.setPreference(settings.input)}
  if (target.name==='graphics') {settings.graphics=target.value as Graphics;view?.setGraphics(settings.graphics)}
  if (target.name==='volume') {settings.volume=Number(target.value);audio.setVolume(settings.volume)}
  localStorage.setItem('cart-settings',JSON.stringify(settings))
  if (!room && target.name==='input') {
    const quick=document.querySelector('.quick-controls > div')
    if (quick) quick.innerHTML=controlsLine(settings.input==='auto'?defaultMode():settings.input).split('</span>').slice(0,4).map(x=>x+'</span>').join('')
  }
})
window.addEventListener('keydown',event=>{
  if (event.key==='Escape' && !$('race') && dialog) showDialog(null)
  if (event.key==='Tab' && dialog) {
    const nodes=Array.from(document.querySelectorAll<HTMLElement>('.dialog button:not(:disabled),.dialog input,.dialog select'))
    if (!nodes.length) return
    if (event.shiftKey && (document.activeElement===nodes[0]||!nodes.includes(document.activeElement as HTMLElement))) {
      event.preventDefault();nodes.at(-1)?.focus()
    } else if (!event.shiftKey && document.activeElement===nodes.at(-1)) {
      event.preventDefault();nodes[0].focus()
    }
  }
})
const neutral=()=>{
  input?.clear()
  if (latest && room?.phase==='racing') send({type:'input',run:latest.run,epoch:latest.epoch,seq:++inputSequence,drive:NEUTRAL})
}
window.addEventListener('blur',neutral)
document.addEventListener('visibilitychange',neutral)

let sentDrive=NEUTRAL
let previousFrame=performance.now(), lastInput=0
function update(now:number) {
  requestAnimationFrame(update)
  const dt=Math.min((now-previousFrame)/1000,0.10)
  previousFrame=now
  if (!input) return
  const {cameraX,cameraY,...drive}=input.read(dt)
  view?.setSteering(drive.steer)
  if (cameraX||cameraY) view?.orbit(cameraX,cameraY)
  if (practice && room) {
    if (!view || paused || document.hidden || practice.phase==='finished') return
    accumulated+=dt*PHYSICS_HZ
    if (accumulated<1) return
    const inputs=new Map([['local',drive]])
    while (accumulated>=1) {practice.step(inputs);accumulated--}
    const state=practice.snapshot()
    room.phase=state.phase
    receive({type:'state',state})
    return
  }
  const changed=Math.sign(drive.steer)!==Math.sign(sentDrive.steer) ||
    Math.sign(drive.lean)!==Math.sign(sentDrive.lean) ||
    Boolean(drive.push)!==Boolean(sentDrive.push) || Boolean(drive.brake)!==Boolean(sentDrive.brake)
  const same=drive.steer===sentDrive.steer && drive.push===sentDrive.push &&
    drive.brake===sentDrive.brake && drive.lean===sentDrive.lean
  if (!latest || latest.phase!=='racing'||now-lastInput<(changed?10:same?85:24)) return
  sentDrive=drive
  lastInput=now
  send({type:'input',run:latest.run,epoch:latest.epoch,seq:++inputSequence,drive})
}

const params=new URL(location.href).searchParams
const debugSection=(import.meta.env.DEV || tabletTest) ? names.findIndex((_,i)=>sectionId(i)===params.get('section')) : -1
const preview=params.get('preview')
if (debugSection>=0) {
  session=undefined
  practiceSection=debugSection
  void enterPractice(endlessCourse).then(()=>{
    if (local) {
      send({type:'start'})
      requestAnimationFrame(update)
      document.body.dataset.section=sectionId(debugSection)
    }
  })
} else if (import.meta.env.DEV && preview && courseById(preview)) {
  app.innerHTML='<canvas id="preview" width="640" height="360"></canvas>'
  void import('./scene').then(({renderCoursePreview})=>{
    renderCoursePreview($<HTMLCanvasElement>('preview')!,courseById(preview)!)
    document.body.dataset.previewReady='true'
  })
} else if (!mounted) {
  mounted=true
  if (initialInvite && session?.code!==initialInvite) {
    session=undefined
    sessionStorage.removeItem('cart-session')
  }
  mount()
  connect()
  requestAnimationFrame(update)
}
