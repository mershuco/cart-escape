import {Race,initPhysics} from '../server/physics'
import {sections,decks,jumps} from '../shared/endless'
import {devices,poseAt} from '../shared/devices'
import {endlessCourse} from '../shared/courses'
import {NEUTRAL,clamp,dot,sub,magnitude,rotate} from '../shared/model'
await initPhysics()
const continuous=process.argv.includes('--continuous')
const targets=process.argv.slice(2).filter(value=>value!=='--continuous')
if(continuous&&targets.length)throw new Error('--continuous runs all sections from the supermarket')
const sharedRace=continuous?new Race(endlessCourse,['a'],1):undefined
const stalled:string[]=[]
let passed=0
for(const s of sections.filter(s=>!targets.length||targets.includes(s.id))){
 const race=sharedRace??new Race(endlessCourse,['a'],1,s.index)
 race.phase='racing'
 let high=0,when=0,done=false,runeLaunch=false
 const local=devices.filter(d=>d.section===s.index),samples=Array.from({length:Math.ceil(s.length)},(_,i)=>s.at(i))
 let c=race.carts[0]
 let i=continuous&&s.index>0?0:10
 for(let k=0;k<60*160;k++){
  c=race.carts[0]
  const p=c.body.translation(),v=c.body.linvel()
  let best=Infinity,tmp=i
  for(let j=Math.max(0,i-15);j<Math.min(samples.length,i+30);j++){
   const rel=sub(p,samples[j]),d=rel.x**2+rel.z**2+(rel.y-.69)**2*.08
   if(d<best){best=d;tmp=j}
  }
  i=tmp
  if(process.env.TOWER_TRACE && k%45===0){
    const q=sub(p,s.at(i))
    console.log('trace',k,i,q.x.toFixed(1),q.y.toFixed(1),q.z.toFixed(1),magnitude(v).toFixed(1),c.grounded)
  }
  if(i>high){high=i;when=k}
  if(i>s.length-3&&c.grounded>1&&Math.abs(p.y-s.at(i).y)<2){done=true;break}
  if(k-when>2200||race.resets) break
  const station=i+clamp(dot(sub(p,samples[i]),{x:Math.sin(samples[i].yaw),y:0,z:Math.cos(samples[i].yaw)}),-1,1)
  const tower=race.tower!.snapshot()
  const deck=(decks[s.id]??[]).find(l=>station>l.from-9 && station<l.to+1)
  const lift=deck&&local.find(d=>d.motion==='lift'&&Math.abs(d.d-(deck.from+deck.to)/2)<.01)
  const speed=Math.hypot(v.x,v.z)
  let targetSpeed=8.5, offset=0
  if(s.width(i)<7)targetSpeed=4
  const turn=s.at(i+7).yaw-s.at(i).yaw
  if(Math.abs(turn)>.35)targetSpeed=Math.min(targetSpeed,4.6)
  if(s.id==='01-04')offset=2.55
  if(s.id==='02-07')offset=5
  if(s.id==='08-04'&&i>18)offset=6
  if(s.id==='07-03'||s.id==='07-09'){
    const hazard=local.find(d=>(d.kind==='pendulum'||d.kind==='second')&&d.d>=station-5)
    if(hazard)offset=-hazard.side*(s.id==='07-03'?4.55:3.2)
    targetSpeed=5.4
  }
  if(s.id==='07-02'&&i>115)targetSpeed=4.0
  if(s.id==='04-06'&&i>23&&i<s.length-17)offset=1.6
  if(s.id==='03-01'&&i<106)offset=-1.5
  if(s.id==='05-07') {
    if(i<68)offset=clamp((i-11)/14,0,1)*6
    else offset=6*clamp((82-i)/14,0,1)
    targetSpeed=4.2
  }
  if(s.id==='09-02'&&station<191){
    const first=local.find(d=>d.kind==='rune')!
    const arrival=poseAt(first,{...tower,time:tower.time+2.25})
    runeLaunch ||= station>=12 && arrival.visible && arrival.progress<.20
    targetSpeed=runeLaunch?16:clamp((12.2-station)*1.15,0,4)
  }
  if(s.id==='10-02'&&station<28){
    const ramp=local.find(d=>d.kind==='ramp')!
    if(Math.abs(poseAt(ramp,tower).pitch-ramp.pose.pitch)>.03)targetSpeed=clamp((26-station)*1.3,0,4)
  }
  const jump=jumps.find(j=>j.id===s.id&&i>=j.launch-(j.gap>=23?135:60)&&i<j.launch)
  if(jump&&Math.abs(turn)<.15)targetSpeed=jump.gap>12?22:13
  if(['10-07','09-08'].includes(s.id) && !tower.events?.[s.id])targetSpeed=clamp((26-station)*1.25,0,3.6)
  if(s.id==='03-05'&&i<57){
    const bridge=local.find(d=>d.kind==='drawbridge')!
    if(bridge&&Math.abs(poseAt(bridge,tower).pitch)>.08)targetSpeed=clamp((53-station)*1.6,0,5)
  }
  if(lift && !(s.id==='10-07'&&!tower.events?.[s.id])){
    const state=poseAt(lift,tower)
    if(!state.active)targetSpeed=clamp((lift.d-station)*1.3,0,6)
  }
  const look=station+clamp(speed*.52+1.8,2,8)
  const target=s.at(look,offset)
  const forward=rotate({x:0,y:0,z:1},c.body.rotation())
  const desired=Math.atan2(target.x-p.x,target.z-p.z)-Math.atan2(forward.x,forward.z)
  let steer=clamp(Math.atan2(Math.sin(desired),Math.cos(desired))*1.3,-1,1)
  if(c.tipped)steer=race.snapshot().carts[0].recoverSide||1
  race.step(new Map([['a',{...NEUTRAL,push:speed<targetSpeed-.12?1:0,brake:clamp((speed-targetSpeed)*.43,0,1),steer}]]))
 }
 if(done)passed++
 else stalled.push(s.id)
 console.log(s.id,done?'PASS':'STALLED',high+'/'+Math.round(s.length),c.body.translation())
 if(!continuous)race.dispose()
 else if(!done)break
}

sharedRace?.dispose()
console.log(`Passed ${passed} of ${passed+stalled.length} section runs.`,stalled.join(', '))
if(stalled.length)process.exitCode=1
