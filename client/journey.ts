import { icon } from './icons'

import { chapters, names } from '../shared/towerNames'

const colors=['#e57969','#f7b52f','#ff8b34','#ffa225','#ffbe26','#53dcf0','#f3d78a','#f17a36','#e8b958','#54ddf4']
const advice=[
  [
    '출구 표시를 따라 나란히 출발하세요','매대 사이에서는 한 줄로 이동하세요','물막에 들어가기 전에 속도를 줄이세요',
    '차단봉이 열리면 같은 차로로 이동하세요','지게차의 후진등을 살피세요','화살표 방향으로 벨트가 움직여요',
    '다리에서 떨어지면 아래쪽 복귀로를 찾으세요','빈 카트와 마주치면 옆으로 피하세요','기울어진 철판에서 중심을 잡으세요','모두 영수증 게이트에 모이세요',
  ],[
    '초록불이 켜진 차로로 이동하세요','안쪽 난간이 끊겨요','후진등이 켜진 차를 주의하세요',
    '기름을 밟기 전에 속도를 줄이세요','층 높이가 맞을 때 하차하세요','좁은 길에서는 한 줄로 이동하세요',
    '굴러오는 타이어를 피해 기다리세요','차 지붕이 무너지기 전에 넘어가세요','직선에서 속도를 내고 도약하세요','간판 뒤 점검로로 이동하세요',
  ],[
    '전조등을 보고 갓길에서 기다리세요','중앙분리대 위에서 한 줄로 이동하세요','버스 지붕에서 간격을 유지하세요',
    '금이 간 판 위에서는 멈추지 마세요','팀과 같은 갈림길을 택하세요','트럭이 나란히 왔을 때 건너세요',
    '송풍이 멎을 때 출발하세요','도약하기 전에 방향을 곧게 맞추세요','릴이 지나갈 때까지 옆에서 기다리세요','착지 표시를 향해 도약하세요',
  ],[
    '각 벨트의 화살표를 확인하세요','노란 경고등이 켜지면 멈추세요','선반이 도착하면 신속히 빠져나오세요',
    '회전판 중심을 향해 가세요','흰 상자는 밟으면 내려앉아요','나란히 달리며 속도를 맞추세요',
    '회전팔이 지나가면 진입하세요','발판 위에서 무게를 분산하세요','파란색 갈래로 진입하세요','승강대 중앙을 유지하세요',
  ],[
    '모서리에서 속도를 줄이세요','교차점에서 방향을 정하세요','발판이 정렬되면 올라타세요',
    '시소의 기울기를 맞추세요','두 승강대가 만날 때 이동하세요','크레인이 멈추면 건너세요',
    '아래쪽 주황 압력판을 밟으세요','무너지는 판 사이에서 속도를 유지하세요','정렬판에서 간격을 맞추세요','긴 직선에서 충분히 가속하세요',
  ],[
    '안전문이 열리면 탑승하세요','지붕 중앙으로 이동하세요','빨간 신호기 반대편으로 피하세요',
    '열차가 나란히 달릴 때 건너세요','터널 외벽의 점검로를 따라가세요','초록불 쪽으로 진행하세요',
    '회전 중 안쪽으로 쏠리지 않게 주의하세요','객차 내부 중앙으로 진행하세요','경적이 울리면 대피 공간으로 이동하세요','속도를 맞춰 시계탑으로 도약하세요',
  ],[
    '날개를 따라 움직이세요','톱니바퀴 가운데를 지나세요','추가 지나간 직후에 움직이세요',
    '발판 높이가 같아질 때 넘어가세요','균형추가 내려가면 탑승대가 올라가요','꼭대기에서 하차하세요',
    '길이 좁아져요 · 일렬로 이동하세요','분침 끝이 출구에 닿을 때 하차하세요','초침을 피해 안쪽에서 기다리세요','세 번 울릴 때까지 기둥 뒤에서 버티세요',
  ],[
    '눈과 자갈 위에서는 제동 거리가 달라요','얼음이 깨지기 전에 통과하세요','눈 위에서 미리 속도를 줄이세요',
    '눈덩이 그림자를 확인하세요','바람을 살피며 다리 중앙으로 달리세요','원형 그림자를 피하세요',
    '케이블카 지붕에서 정차하세요','깃발이 가리키는 방향을 살피세요','눈벽보다 앞서 달리세요','직선에서 가속한 뒤 섬으로 도약하세요',
  ],[
    '석조 경사로를 따라 올라가세요','빨간 X가 나타나면 발판이 사라져요','출구가 맞을 때까지 기다리세요',
    '바위가 가까워지면 건너세요','폭포 뒤의 금빛 문양을 찾으세요','기류에 올라타 옆 발판으로 이동하세요',
    '거인의 팔을 따라 어깨로 올라가세요','바퀴 문양을 밟아 다리를 여세요','뒤에서부터 길이 무너져요','황금 고리 중앙으로 도약하세요',
  ],[
    '층이 맞을 때 다음 승강대로 이동하세요','중력이 약해서 멀리 날아가요','격벽이 열린 방향을 확인하세요',
    '패널이 수평이 되면 움직이세요','흰색 접안면을 향해 이동하세요','팀이 모이면 중력 방향이 바뀌어요',
    '각자 번호판에 올라 3초간 멈추세요','정렬판에서 속도를 맞추세요','발광 가속띠를 따라 도약하세요','각자 빈 반납 칸에 정차하세요',
  ],
]

export function tip(index:number) {
  return advice[Math.floor(index/10)]?.[index%10]??''
}

const pad=(value:number)=>String(value).padStart(2,'0')

function panorama() {
  const lights=Array.from({length:27},(_,i)=>{
    const h=10+((i*37)%49)
    return `<g transform="translate(${i*22} ${150-h})"><rect width="20" height="${h}" fill="#0e2534"/><rect x="4" y="4" width="12" height="${h-4}" fill="url(#tower-windows)"/></g>`
  }).join('')
  return `<svg class="journey-art" aria-hidden="true" viewBox="0 0 600 150" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="tower-sky" x2="0" y2="1"><stop stop-color="#0c1832"/><stop offset=".58" stop-color="#236277"/><stop offset="1" stop-color="#fcb58c"/></linearGradient>
      <radialGradient id="tower-sun"><stop stop-color="#ffe5af"/><stop offset="1" stop-color="#ffb965" stop-opacity="0"/></radialGradient>
      <pattern id="tower-windows" width="7" height="6" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#7adee4" opacity=".44"/></pattern>
    </defs>
    <path fill="url(#tower-sky)" d="M0 0H600V150H0z"/>
    <circle cx="280" cy="92" r="92" fill="url(#tower-sun)"/><circle cx="280" cy="92" r="30" fill="#fff0c9"/>
    <path fill="#395568" d="M0 95L91 42L141 96L180 69L278 110L371 45L412 81L443 62L481 99L547 34L600 79V150H0Z"/>
    <path fill="#c0dfe6" d="M328 75L371 45L412 81L378 63L374 69L365 60ZM508 72L547 34L583 65L551 52L539 59L539 52Z"/>
    <g fill="#fff4db">${Array.from({length:29},(_,i)=>`<circle cx="${(i*137)%600}" cy="${2+i*17%43}" r="${i%3===0?1.1:.52}"/>`).join('')}</g>
    ${lights}
    <g fill="none" stroke="#0c1c26" stroke-width="4"><path d="M197 150V57H208V150M197 57L204 38L208 57M156 57H266M166 54L204 38L254 54M250 57V78"/><path d="M197 57L208 75L197 92L208 109L197 126" stroke-width="2"/></g>
    <path fill="#0c1a29" d="M413 123L421 22H433L441 123Z"/><path fill="none" stroke="#73f7eb" stroke-width="2" d="M424 0L421 123M430 0L433 123"/>
    <g stroke="#afebf1" fill="#2b4c65"><path d="M415 20H439L450 27H404Z"/><ellipse cx="427" cy="28" rx="23" ry="3"/><path d="M409 28H445L439 34H415Z"/></g>
    <path stroke="#0d1c28" fill="none" stroke-width="12" d="M64 153Q300 163 370 103T532 76Q574 92 522 98T460 78Q459 61 425 57"/>
    <path stroke="#fcac75" fill="none" stroke-width="2" d="M64 147Q300 157 370 97T532 70Q574 86 522 92T460 72Q459 55 425 51"/>
    <g transform="translate(326 96) rotate(-25)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M-8 -3H1L7 19H33M3 4H37L33 15H6Z M13 5V14 M21 5V14 M29 5V14" stroke="#edf9fd" fill="#375868"/>
      <path d="M-10 -3H0" stroke="#ff725d" stroke-width="4"/>
      <g fill="#111e2b" stroke="#c9e8eb"><circle cx="10" cy="23" r="3.5"/><circle cx="30" cy="23" r="3.5"/></g>
    </g>
  </svg>`
}

export function journeyCard(active=false,host=false) {
  return `<button type="button" class="journey-card" data-action="course:endless" aria-pressed="${active}">
    ${panorama()}
    <span class="journey-pitch"><span class="overline">${icon('cart',17)} 장편 모드</span><strong>끝없는 장바구니</strong>
    <span class="journey-route">지하 마트에서 우주까지 · 10장 100구간</span></span>
    <span class="journey-open">${active?'선택됨':host?'선택하기':'자세히 보기'} ${icon(active?'check':'arrow',18)}</span>
  </button>`
}

export function chapterList() {
  return `<ol class="journey-stops">${chapters.map((name,i)=>`<li style="--chapter:${colors[i]}"><b>${pad(i+1)}</b>${name}</li>`).join('')}</ol>`
}

export function returnCoin(team:boolean) {
  return `<div class="return-machine" aria-label="카트 반납 완료, 100원 반환">
    <div class="return-handle">${icon('cart',23)}</div>
    ${team?`<div class="return-links">${icon('chain',22)}${icon('chain',22)}</div>`:''}
    <div class="return-cash">100</div><div class="return-slot"></div>
  </div>`
}

export const sectionId=(index:number)=>pad(Math.floor(index/10)+1)+'-'+pad(index%10+1)

export function sectionOptions(index:number) {
  const chapter=Math.floor(index/10)
  return names.slice(chapter*10,chapter*10+10).map((name,i)=>{
    const n=chapter*10+i
    return `<option value="${n}" ${n===index?'selected':''}>${sectionId(n)} · ${name}</option>`
  }).join('')
}

export function sectionMenu(index:number,racing=false) {
  return `<div class="section-start">
    <div class="section-start-head"><b>${icon('map',15)} 연습 시작 지점</b>${racing?'':'<span>혼자 연습 전용</span>'}</div>
    <div class="section-choices">
      <select name="journey-chapter" aria-label="연습할 장">${chapters.map((c,i)=>`<option value="${i}" ${i===Math.floor(index/10)?'selected':''}>${pad(i+1)}장 · ${c}</option>`).join('')}</select>
      <select name="journey-section" aria-label="연습할 구간">${sectionOptions(index)}</select>
    </div>
    <p id="section-tip">${tip(index)}</p>
    ${racing?'<button class="button secondary" type="button" data-action="restart-section">이 구간에서 새로 시작</button>':''}
  </div>`
}
