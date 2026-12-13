// Both ends evaluate poses from the server's clock, not local frame counts.
import type { Device, Pose, Section, TowerState } from './tower'
import { sections, decks, jumps } from './endless'
import { orientation } from './towerTrack'
import { clamp, rotate, type Vec } from './model'

export const devices: Device[]=[]
const pi=Math.PI, tau=2*pi, rad=pi/180
const smooth=(x:number)=>clamp(x,0,1)**2*(3-2*clamp(x,0,1))
const phase=(time:number,period:number)=>((time%period)+period)%period
const pulse=(x:number,begin:number,end:number,fade:number)=>smooth((x-begin)/fade)*smooth((end-x)/fade)
export type DisplayPose=Pose & {visible:boolean;alarm:boolean;active:boolean;progress:number}
export function relative(p:Vec,o:Pose) {
  const x=p.x-o.x,z=p.z-o.z
  return {x:x*Math.cos(o.yaw)-z*Math.sin(o.yaw),y:p.y-o.y,z:z*Math.cos(o.yaw)+x*Math.sin(o.yaw)}
}
const deckStyle:Record<string,[string,string,number]>={
  '01-09':['tiltDeck','rocker',0.32],
  '02-05':['lift','lift',0.45], '02-08':['carRoof','collapse',1.7],
  '03-03':['bus','hinge',3], '03-04':['slab','collapse',0.5],
  '03-05':['drawbridge','drawbridge',0.5], '03-06':['truck','slide',3],
  '04-03':['lift','lift',0.5], '04-04':['sorter','disc',0.55],
  '04-05':['parcel','collapse',1.4], '04-08':['pallet','swing',0.4],
  '04-10':['lift','lift',0.65], '05-01':['slab','hinge',0.25],
  '05-03':['concrete','swing',0.55], '05-04':['seesaw','rocker',0.6],
  '05-05':['gondola','lift',0.6], '05-06':['crane','dock',0.5],
  '05-07':['bridge','unlock',0.4], '05-08':['slab','collapse',0.55],
  '06-04':['transfer','transfer',0.45], '06-06':['lever','slide',0.35],
  '07-02':['gear','disc',0.65], '07-04':['piston','lift',0.6],
  '07-05':['lift','lift',0.6], '07-06':['basket','lift',0.6], '07-08':['minute','dock',0.45],
  '08-02':['ice','collapse',0.55], '08-06':['glass','collapse',0.29], '08-07':['cablecar','lift',0.5],
  '09-02':['rune','vanish',0.4], '09-03':['temple','disc',0.7],
  '09-08':['bridge','unlock',0.4], '09-04':['rock','float',0.8], '09-06':['spring','lift',0.7], '09-09':['slab','collapse',0.45],
  '10-01':['lift','lift',0.55], '10-02':['ramp','ramp',0.4],
  '10-04':['solar','solar',0.3], '10-05':['asteroid','spin',0.68], '10-07':['lift','lift',0.6]
}

function buildSection(s:Section) {
  const {id,length:L}=s
  let serial=0
  const prop=(kind:string,d:number,x:number,y:number,w:number,h:number,l:number,motion='',opt:Record<string,unknown>={})=>{
    const pose=s.at(d,x,y)
    const obj:Device={id:id+'/'+serial++,section:s.index,kind,pose,w,h,l,motion,d,code:id,i:0,side:Math.sign(x)||1,x,...opt}
    devices.push(obj)
    return obj
  }
  const row=(n:number,fn:(i:number,side:number,d:number)=>void,first=30,end=L-15)=>{
    for(let i=0;i<n;i++) fn(i,i%2===0?1:-1,first+(end-first)*(i+0.5)/n)
  }
  // Keep a run-up for each cart, including the one towing the whole chain.
  for(const jump of jumps.filter(j=>j.id===id&&j.gap>=17&&id!=='06-10')){
    if(jump.gap>=23){
      for(let i=0;i<7;i++)prop('boost',jump.launch-1-i*2,0,.035,12,.06,1.35,
        i===0?'boost':'',{i,sensor:true,launchGap:jump.gap})
      continue
    }
    const pads=2
    for(let i=0;i<pads;i++)prop('boost',jump.launch-14-i*9,0,.03,12,.06,1,'boost',{i,sensor:true})
  }
  const list=decks[id]??[]
  list.forEach(({from,to,width,rise},i)=>{
    let [kind,motion,h]=deckStyle[id]
    if(id==='07-02' && width===24) kind='cross'
    if(id==='09-04' && rise>0) {kind='pillar';motion='lift'}
    if(id==='04-05' && i%3!==1) motion=''
    const d=(from+to)/2
    const shape=motion==='disc'||kind==='pillar'||kind==='asteroid'?'disc':'box'
    const deck=prop(kind,d,0,-h/2,width,h,to-from-(kind==='seesaw'?12:0),motion,{i,shape,rise,deck:true,side:i%2?-1:1,last:i===list.length-1})
    if(motion==='lift') {
      deck.pose.y=s.at(from).y-h/2;deck.pose.pitch=0
      if(rise>=3 && kind!=='spring'){
        const stop=prop('stop',to-0.18,0,.61,width,1.12,.32,'liftStop',{parentDeck:deck})
        stop.pose.y=deck.pose.y+h/2+.61
        stop.pose.pitch=0
      }
    }
    if(kind==='seesaw')for(const side of [-1,1]){
      prop('apron',side<0?from+3:to-3,0,-.14,width,.28,6.9,'dockApron',
        {parentDeck:deck,anchor:s.at(side<0?from:to),edge:side})
    }
    if(id==='05-03') prop('container',d,0,-1.9,width,2.7,to-from,motion,{i,deck:false,under:deck.id})
    if(id==='04-10') row(3,(k,side)=>prop('beam',d,side*10,5+k*9,5,1,16,'push',{i:k}))
  })
  const field=(kind:string,d:number,x:number,w:number,l:number,height=5)=>{
    prop(kind,d,x,height/2,w,height,l,'field',{sensor:true})
  }
  switch(id){
    case '01-01':
      row(2,(i,side)=>prop('autoDoor',26,side*2.5,1.5,5,3,.24,'door',{i}))
      break
    case '01-02':
      row(6,(i,_,d)=>{
        for(const side of [-1,1]) prop('shelf',d,side*4.15,1.5,3,3,5,'',{i})
        if(i%2===1)prop('fruitCrate',d,1.96,.5,1,.9,.8,'loose',{i})
      },26,L-7)
      break
    case '01-03':
      row(8,(i,side,d)=>{
        prop('freezer',d,side*(s.width(d)*.5+.95),1,2,2,4,'',{i})
        if(i>4)prop('cardboard',d,-s.width(d)*.38,.42,.8,.7,.7,'loose',{i})
      })
      break
    case '01-04':
      for(let i=0;i<4;i++){
        const x=(i-1.5)*5.1
        prop('barrier',34,x,.86,4,.23,.22,'barrier',{i})
        for(const side of [-1,1])prop('checkout',31+side*2,x+side*2.55,.65,1.1,1.3,2.4,'',{i})
      }
      break
    case '01-05':
      row(3,(i,side,d)=>prop('forklift',d,side*.7,1.46,3.7,2.9,1.7,'crossing',{i,offset:i*4.2+2.5}),29,L-15)
      break
    case '01-08':
      for(const [i,x] of [-3.4,-1.9,2,3.5].entries()){
        prop('emptyCart',L-12,x,.68,1.2,1.35,2,'roll',{i,travel:Math.min(58,L-38),period:11,offset:i*2.75+.8})
      }
      break
    case '01-10':prop('shutter',L-15,0,1.5,10,3,.4,'door');break
    case '02-01':
      for(let i=-1;i<=1;i++){
        prop('parkingBarrier',36,i*5.6,.9,4,.25,.25,'barrier',{i:i+1})
        prop('booth',35,i*5.6+2.8,1.5,1.6,3,2,'',{i})
      }
      break
    case '02-03':
      row(15,(i,side,d)=>{
        for(const sign of [-1,1]) prop('sedan',d,sign*5.2,.8,2,1.6,4,i%4===1&&side===sign?'reverse':'',{i})
        prop('post',d,9.5+(i%3)*4.6,2.5,1,5,1,'',{shape:'disc',i})
      },27,L-6)
      break
    case '02-07':
      for(let i=0;i<6;i++)prop('tire',L-10,(i%3-1)*2.85,1,1,2,2,'roll',{i,shape:'wheel',travel:Math.min(75,L-35),period:12,offset:i*4+(i>=3?6:.8)})
      break
    case '03-01':
      for(let i=0;i<10;i++)if(i%5!==2)prop('oncoming',L-10,(i%5-2)*3.65,.8,2,1.6,4,'roll',{i,travel:L-36,period:10,offset:(i%5)*2.1+Math.floor(i/5)*5+.7})
      break
    case '03-07':
      row(6,(i,side,d)=>prop('fan',d,side*(s.width(d)*.5+1),2,4,4,.5,'fan',{i}))
      break
    case '03-09':
      for(let i=0;i<4;i++)prop('reel',L-10,3.8*(i%2?1:-1),2,3,4,4,'roll',{i,shape:'wheel',travel:L-42,period:10,offset:i*2.5+.65})
      break
    case '03-10':prop('glass',L-22,0,3,12,6,.24,'break');break
    case '04-01':
      row(8,(i,side,d)=>prop('package',d,side*(1.75+(i%2)*2.5),.66,1.35,1.2,1.25,'loose',{i}))
      break
    case '04-02':
      row(12,(i,side,d)=>prop('pusher',d,side*(s.width(d)/2+2),.8,4,1.5,1.5,'push',{i}))
      row(Math.max(1,Math.floor((L-40)/10)),(i,side,d)=>prop('limbo',d,side*2,-.19,3,.46,.46,'limbo',{shape:'wheel',i}))
      break
    case '04-07':
      prop('wrapper',32,3,.9,6,.58,.64,'spin',{period:8})
      prop('wrapper',63,-3,.9,6,.58,.64,'spin',{period:7,offset:2.3})
      prop('press',44,0,3.2,4,1.5,2,'press')
      prop('package',52,-2,.65,1.35,1.2,1.25,'loose')
      row(2,(i,side)=>prop('wall',L-16,side*(s.width(L-16)/2+1),1.75,2,3.5,6,'push',{i,offset:0}))
      break
    case '05-07':
      prop('plate',39,6,-1.97,2.7,.065,4,'pressure',{need:1})
      break
    case '06-01':
      row(2,(i,side)=>prop('platformDoor',34,side*3,1.7,6,3.4,.29,'door',{i}))
      break
    case '06-03':
      row(6,(i,side,d)=>prop('signal',d,side*4,1.02,3,2,1,'push',{i}))
      prop('hammer',L-13,3.8,.72,5.5,1,1,'spin',{period:6})
      prop('hammer',L-34,-3.8,.72,5.5,1,1,'spin',{period:6,offset:3})
      break
    case '06-04':
      row(2,(i,side)=>prop('train',42,side*6,-1.6,4,3,24,'train',{i}))
      break
    case '06-09':
      prop('express',26,2,1.55,4,3,16,'roll',{travel:Math.max(L-42,24),dir:1,period:13})
      break
    case '07-01':row(3,(i)=>prop('revolving',38,0,1.75,4.3,3.5,.25,'revolving',{i}));break
    case '07-03':row(5,(i,side,d)=>prop('pendulum',d,side*1.45,1.1,2.2,2.2,2.2,'pendulum',{shape:'ball',i}));break
    case '07-07':prop('drum',L*.53,0,8,16,16,12,'drum',{shell:true});break
    case '07-09':
      row(3,(i,side,d)=>prop('second',d,side*2.6,.82,8.4,.6,.36,'spin',{i,period:8,offset:i*2.6}))
      break
    case '07-10':
      prop('bell',38,0,6,6,6,6,'bell')
      row(2,(i,side)=>prop('post',33,side*3,3,1.4,6,1.4,'',{shape:'disc',i}))
      break
    case '08-04':
      row(6,(i)=>prop('snowball',L-12,(i%3-1)*3.25,1.55,3.1,3.1,3.1,'roll',{shape:'ball',travel:L-41,period:13,offset:(i%3)*4.33+(i>=3?6.5:.65),i}))
      break
    case '08-05': case '08-08':field('wind',L*.55,0,16,L*.64);break
    case '08-06':row(12,(i,side,d)=>prop('icicle',d,side*(i%3)*1.5,4,1.1,2.8,1.1,'fall',{i}));break
    case '08-09':prop('avalanche',24,0,3,14,6,8,'chase',{travel:L-38});break
    case '09-06':{
      const spring=devices.find(d=>d.section===s.index&&d.kind==='spring')!
      prop('updraft',spring.d,0,8,13,32,15,'field',{sensor:true,source:spring})
      break
    }
    case '09-08':
      row(2,(i,side)=>prop('plate',26,side*1.6,.03,2.45,.06,4,'pressure',{i,need:2}))
      break
    case '10-02':field('gravity',L*.52,0,30,L*.9,22);break
    case '10-03':row(6,(i,side,d)=>prop('bulkhead',d,0,2,6,4,.4,'door',{i}));break
    case '10-06':field('turn',L*.5,0,28,L,25);break
    case '10-07':row(4,(i)=>prop('plate',26,(i-1.5)*2.6,.03,2,.06,4,'pressure',{i,need:4}));break
    case '10-09':row(5,(i,_,d)=>prop('boost',d,0,.03,12,.06,1,'boost',{i,sensor:true}),110,170);break
  }
}
sections.forEach(buildSection)

export const OBSTACLE_TEMPO=1.55
export const minimumLiftRiders=(count:number)=>Math.ceil(count/2)
export function liftTiming(d:Device) {
  const wait=d.kind==='piston'?2.4:d.kind==='spring'?2:5
  return {wait,duration:d.kind==='spring'?3:Math.max(1.2,d.rise*.30)}
}
export function poseAt(d:Device,state:TowerState):DisplayPose {
  const {time:t,events={},players=1}=state
  const pose={...d.pose,visible:true,active:false,alarm:false,progress:0}
  const start=events[d.id],age=start===undefined?-1:t-start
  const angle=pose.yaw
  const shift=(x:number,z=0)=>{
    pose.x+=Math.cos(angle)*x+Math.sin(angle)*z
    pose.z+=Math.cos(angle)*z-Math.sin(angle)*x
  }
  const {kind:k,i,side}=d
  const cycle=(period:number)=>phase(t*OBSTACLE_TEMPO+(d.offset??i*1.8),period)
  const swing=(period:number)=>Math.sin(cycle(period)*tau/period)
  switch(d.motion) {
    case 'loose':
      Object.assign(pose,state.loose?.[d.id]??{})
      break
    case 'door':{
      let open=1
      if(k==='autoDoor') open=smooth((t+2)/1.75)
      if(k==='platformDoor')open=age>=0?smooth(age):0
      if(k==='shutter')open=age>=0?1-smooth(age-1):1
      if(k==='bulkhead')open=age>=0?1:1-pulse(cycle(9),3.2,8.6,.85)
      if(k==='shutter'||k==='bulkhead')pose.y+=open*(d.h+.1)
      else shift(side*d.w*open)
      pose.active=open>.94;pose.alarm=!pose.active
      break
    }
    case 'barrier':{
      const a=cycle(9)
      const r=age>=0?0:pulse(a,4.8,9,.65)
      pose.alarm=a>=4 && a<4.8
      pose.active=r<.08
      pose.roll+=(1-r)*pi/2
      shift((Math.cos(pose.roll)-1)*d.w/2)
      pose.y+=Math.sin(pose.roll)*d.w/2
      break
    }
    case 'crossing':
      shift(5.5*swing(13));pose.alarm=Math.abs(swing(13))>.85
      break
    case 'reverse':{
      const a=cycle(12)
      pose.alarm=a>2&&a<4;pose.active=a>4&&a<10
      shift(-side*1.6*pulse(a,4,10,2.3))
      pose.yaw+=side*pi/2
      break
    }
    case 'roll':case 'chase':{
      const chase=d.motion==='chase'
      const a=chase?age:cycle(d.period)
      const lead=.6
      const seconds=chase?d.travel/6.2:d.period-1.55
      const f=clamp((a-lead)/seconds,0,1)
      pose.visible=a>=0 && a<seconds+lead
      pose.alarm=a>=0 && a<lead;pose.active=a>=lead && pose.visible
      const dir=chase?1:d.dir??-1
      Object.assign(pose,sections[d.section].at(d.d+dir*f*d.travel,d.x,d.h/2))
      if(d.shape==='wheel'||d.shape==='ball')pose.pitch+=dir*f*d.travel*2/d.h
      if(chase)pose.progress=f
      break
    }
    case 'fan':
      pose.yaw-=side*pi/2
      pose.alarm=phase(t*OBSTACLE_TEMPO,7)>5.5;pose.active=phase(t*OBSTACLE_TEMPO,7)<4
      break
    case 'break':
      pose.visible=age<0;pose.active=!pose.visible;break
    case 'liftStop':{
      const parent=d.parentDeck as Device
      const deck=poseAt(parent,state)
      pose.y+=deck.y-parent.pose.y
      pose.active=deck.active
      pose.visible=!deck.active
      pose.alarm=deck.alarm
      break
    }
    case 'lift':{
      const {wait,duration}=liftTiming(d)
      pose.progress=clamp(age/wait,0,1)
      pose.alarm=age>=wait-2 && age>=0 && age<wait
      pose.active=age>=wait+duration
      pose.y+=d.rise*smooth((age-wait)/duration)
      if(k==='spring')pose.y-=.18*pulse(age,.1,wait,.55)
      if(k==='basket')shift(2*Math.sin(pi*smooth((age-wait)/duration)))
      break
    }
    case 'dockApron':{
      const parent=d.parentDeck as Device,deck=poseAt(parent,state)
      const delta=rotate({x:0,y:parent.h/2,z:d.edge*parent.l/2},orientation(deck))
      const p={x:deck.x+delta.x,y:deck.y+delta.y,z:deck.z+delta.z}
      const a=d.anchor as Pose,b=d.edge>0?a:p,c=d.edge>0?p:a
      pose.x=(b.x+c.x)/2;pose.y=(b.y+c.y)/2-d.h/2;pose.z=(b.z+c.z)/2
      pose.pitch=-Math.atan2(b.y-c.y,Math.hypot(b.x-c.x,b.z-c.z))
      break
    }
    case 'hinge':case 'rocker':
      pose.pitch+=events[d.id]??0;break
    case 'collapse':{
      const duration=2+players
      const f=age-duration
      pose.progress=clamp(age/duration,0,1)
      pose.active=age>=0
      pose.alarm=age>=0 && f>=-1
      pose.visible=f<1.1
      if(f>=0) {pose.y-=Math.min(f*f*4.9,6);pose.roll+=side*Math.min(f*.5,.7)}
      else if(pose.alarm) pose.roll+=.009*Math.sin(t*35)
      if(k==='carRoof'&&i===0){pose.visible=true;pose.active=pose.alarm=false;pose.roll=d.pose.roll;pose.y=d.pose.y}
      break
    }
    case 'vanish':{
      const a=phase(t*1.2-i*.6,14)
      pose.progress=a/11;pose.visible=a<11;pose.alarm=a>=9;pose.active=a>=10.5
      break
    }
    case 'drawbridge':{
      const a=cycle(24)
      pose.alarm=a>=13&&a<15
      const tilt=age>=0?0:70*rad*pulse(a,15,24,3.5)
      pose.pitch-=tilt
      shift(0,(Math.cos(tilt)-1)*d.l/2);pose.y+=Math.sin(tilt)*d.l/2
      break
    }
    case 'disc':
      pose.yaw+=k==='cross'?(events[d.id]??t*OBSTACLE_TEMPO*tau/12):k==='temple'?(events[d.id]??side*t*.19):k==='sorter'&&i===2?.32*swing(10):side*t*.19
      break
    case 'spin':pose.yaw+=d.period?cycle(d.period)*tau/d.period:t*.075*OBSTACLE_TEMPO;break
    case 'slide':
      shift(k==='lever'?1.3*swing(14):.8*swing(16),k==='truck'?1.5*swing(10):0)
      break
    case 'swing':
      if(k!=='pallet'||d.last)shift(.92*swing(10))
      pose.roll+=events[d.under??d.id]??0
      break
    case 'dock':{
      const a=cycle(23)
      pose.yaw+=age>=0?0:.46*pulse(a,13,23,4.7)
      pose.alarm=a>11 && a<13
      break
    }
    case 'transfer':case 'train':{
      const a=cycle(24),dist=pulse(a,15,24,3.5)
      pose.progress=clamp(1-a/15,0,1);pose.alarm=a>12&&a<15;pose.active=a<15
      if(k==='train')shift(side*dist*5,side*1.8*swing(15))
      else shift(dist*6)
      break
    }
    case 'push':case 'press':case 'limbo':{
      const a=cycle(8),progress=age>=0?0:pulse(a,2.25,7,1.05)
      pose.alarm=a>1.45&&a<2.25;pose.active=progress>.02
      if(k==='limbo')pose.y+=.32*progress
      else if(k==='press')pose.y-=2.35*progress
      else {
        shift(-side*progress*(k==='wall'?4.5:k==='signal'?2.3:3.4))
        if(side<0)pose.yaw+=pi
      }
      break
    }
    case 'revolving':{
      const theta=(events[d.code+'-angle']??t*.50)+tau*i/3
      shift(Math.cos(theta)*d.w/2,-Math.sin(theta)*d.w/2);pose.yaw+=theta
      break
    }
    case 'pendulum':{
      const v=.97*Math.sin(t*OBSTACLE_TEMPO*tau/4+i*tau/3)
      pose.roll+=v;shift(Math.sin(v)*5);pose.y+=5*(1-Math.cos(v))
      break
    }
    case 'drum':pose.roll+=t*.20;break
    case 'bell':{
      const a=age-.75
      pose.alarm=age>=0&&age<.75
      pose.active=a>=0 && a<6 && phase(a,2)<.4
      if(a>=0&&a<6)pose.roll+=.33*Math.sin(a*pi)
      break
    }
    case 'fall':{
      const a=cycle(8)
      pose.alarm=a>.6&&a<1.75;pose.active=a>=1.75&&a<3.2
      pose.y-=Math.min(2.62,4.9*Math.max(0,a-1.75)**2)
      pose.visible=a<3.2&&!(age>=0&&age<1&&pose.active)
      break
    }
    case 'unlock':
      pose.progress=smooth(t-(events[d.code]??Infinity))
      pose.y-=3*(1-pose.progress)
      pose.active=pose.progress===1
      break
    case 'pressure':{
      const required=Math.min(d.need,players)
      if(i>=required)pose.visible=false
      if(d.need===4)shift((4-required)*1.3)
      if(d.need===2&&required===1)shift(-1.6)
      pose.active=age>=0 || events[d.code]!==undefined
      if(pose.active)pose.y-=.025
      break
    }
    case 'float':
      if(i%2)shift(1.25*swing(9))
      else pose.y+=.16*swing(9)
      break
    case 'solar':
      pose.roll+=side*.22*pulse(cycle(19),11,19,3.2)
      pose.alarm=cycle(19)>9&&cycle(19)<11
      break
    case 'ramp':{
      const tilt=25*rad*pulse(phase((start??t),16),6,16,4)
      pose.alarm=tilt>=12*rad&&tilt<=20*rad
      pose.pitch-=tilt;pose.y+=Math.sin(tilt)*d.l/2;shift(0,(Math.cos(tilt)-1)*d.l/2)
      break
    }
    case 'field':
      pose.visible=k==='wind'
      pose.alarm=phase(t*OBSTACLE_TEMPO,7)>5.5;pose.active=phase(t*OBSTACLE_TEMPO,7)<4
      break
  }
  return pose
}
