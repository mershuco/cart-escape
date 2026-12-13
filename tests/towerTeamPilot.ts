import {Race,initPhysics} from '../server/physics'
import {sections,jumps,parking} from '../shared/endless'
import {devices,poseAt} from '../shared/devices'
import {endlessCourse} from '../shared/courses'
import {NEUTRAL,clamp,dot,sub,rotate,type Drive,type Vec} from '../shared/model'

const count=Number(process.argv[2]??2)
if(![2,3,4].includes(count))throw new Error('Pass 2, 3 or 4 for team size')
const ids=Array.from({length:count},(_,i)=>'pilot-'+(i+1))
const formationGap=3.15
const staged=sections.map(s=>({
  samples:Array.from({length:Math.ceil(s.length)+1},(_,d)=>s.at(d)),
  devices:devices.filter(d=>d.section===s.index),
  jumps:jumps.filter(j=>j.id===s.id)
}))

function projected(section:number,p:Vec,near:number) {
  const row=staged[section].samples
  let distance=Infinity,index=near
  for(let d=Math.max(0,near-18);d<Math.min(row.length,near+30);d++){
    const delta=sub(p,row[d])
    // Lifts pass above their station during the climb.
    const metric=delta.x**2+delta.z**2+delta.y**2*.08
    if(metric<distance){index=d;distance=metric}
  }
  const sample=row[index]
  const delta=sub(p,sample)
  const forward={x:Math.sin(sample.yaw),y:0,z:Math.cos(sample.yaw)}
  return {index,d:index+clamp(dot(delta,forward),-1,1),sample,delta}
}

await initPhysics()
const race=new Race(endlessCourse,ids,1)
let cleared=0
try {
  for(const s of sections){
    const local=staged[s.index]
    let samples:number[]=ids.map(()=>s.index===0?10:0)
    let peak=-1
    let progressTick=0
    let complete=false
    const next=sections[s.index+1]
    for(let tick=0;tick<60*240;tick++){
      const state=race.snapshot(),tower=state.tower!
      const coords=state.carts.map((c,i)=>projected(s.index,c.p,samples[i]))
      samples=coords.map(item=>item.index)
      const rear=Math.min(...coords.map(item=>item.d))
      if(rear>peak+.25){peak=rear;progressTick=tick}
      if(state.phase==='finished' || (next&&rear>s.length-2.6 &&
         state.carts.every((cart,i)=>cart.grounded>=2&&Math.abs(coords[i].delta.y)<2))){
        complete=true
        break
      }
      if(tick-progressTick>50*60 || state.resets)break
      const controls=new Map<string,Drive>()
      const lift=local.devices.find(d=>d.motion==='lift'&&
        coords[0].d>d.d-d.l*.5-9&&coords[0].d<=d.d+d.l*.5+1&&!poseAt(d,tower).active)
      const pressure=local.devices.filter(d=>d.motion==='pressure'&&poseAt(d,tower).visible)
      state.carts.forEach((cart,i)=>{
        const {d}=coords[i]
        const speed=Math.hypot(cart.v.x,cart.v.z)
        const curvature=Math.abs(s.at(d+8).yaw-s.at(d).yaw)
        let desiredSpeed=curvature>.31?4.3:s.width(d)<7?3.8:7.5
        let lane=0,stopAt:number|undefined
        const jump=local.jumps.find(j=>d>=j.launch-(j.gap>=23?135:65)&&d<j.launch+j.gap)
        if(jump&&curvature<.18)desiredSpeed=jump.gap>12?22:13
        if(s.id==='01-04')lane=2.55
        if(s.id==='02-07')lane=5
        if(s.id==='03-01'&&d<106)lane=-1.5
        if(s.id==='04-06'&&d>23&&d<s.length-17)lane=1.6
        if(s.id==='05-07'){
          lane=6*clamp((d-11)/14,0,1)*clamp((82-d)/14,0,1)
          desiredSpeed=4.1
        }
        if(s.id==='07-02'&&d>115)desiredSpeed=4.1
        if(s.id==='07-03'||s.id==='07-09'){
          const hazard=local.devices.find(item=>(item.kind==='pendulum'||item.kind==='second')&&item.d>=d-5)
          if(hazard)lane=-hazard.side*(s.id==='07-03'?4.55:3.2)
          desiredSpeed=5.4
        }
        if(s.id==='08-04'&&d>18)lane=6
        if(s.index===0) {
          lane=((count-1)/2-i)*2.05*clamp((28-d)/11,0,1)
          if(d<31)desiredSpeed=4.6
          if(state.time<i*.72)stopAt=10
        }
        if(lift)stopAt=lift.d+(count-1)*formationGap*.5-i*formationGap

        if((s.id==='09-08'||s.id==='10-07')&&!tower.events?.[s.id]){
          const plate=pressure[Math.min(i,pressure.length-1)]
          if(plate){
            const pose=poseAt(plate,tower)
            const delta=sub(pose,s.at(plate.d))
            lane=dot(delta,{x:Math.cos(pose.yaw),y:0,z:-Math.sin(pose.yaw)})
            stopAt=plate.d-(i>=pressure.length?(i-pressure.length+1)*formationGap:0)
          }
        }
        if(!next){
          const bay=parking[i]
          const delta=sub(bay,s.at(60))
          lane=dot(delta,{x:Math.cos(bay.yaw),y:0,z:-Math.sin(bay.yaw)})
          stopAt=60
        }

        const earlyGrid=s.index===0 && d<26
        if(i>0&&stopAt===undefined){
          const predecessor=state.carts[i-1]
          const gap=coords[i-1].d-d
          const leadSpeed=Math.hypot(predecessor.v.x,predecessor.v.z)
          const desiredGap=earlyGrid?2.25:formationGap
          const followerSpeed=leadSpeed+(gap-desiredGap)*1.7
          desiredSpeed=Math.min(desiredSpeed+1.2,Math.max(0,followerSpeed))
          if(jump&&d>jump.launch-12)desiredSpeed=Math.max(desiredSpeed,17)
        }
        if(stopAt!==undefined)desiredSpeed=Math.min(desiredSpeed,Math.max(0,(stopAt-d)*1.35))
        const look=d+clamp(speed*.52+1.8,2.1,8)
        const target=look>s.length&&next?next.at(look-s.length,lane):s.at(look,lane)
        const forward=rotate({x:0,y:0,z:1},cart.q)
        const angle=Math.atan2(target.x-cart.p.x,target.z-cart.p.z)-Math.atan2(forward.x,forward.z)
        const steer=cart.tipped?(cart.recoverSide||1):clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*1.3,-1,1)
        const brake=desiredSpeed<.03?1:clamp((speed-desiredSpeed)*.58,0,1)
        controls.set(cart.id,{...NEUTRAL,steer,push:desiredSpeed>speed+.12?1:0,brake})
      })
      race.step(controls)
    }
    if(complete)cleared++
    const state=race.snapshot()
    console.log(JSON.stringify({
      players:count,section:s.id,complete,checkpoints:state.checkpoint,time:state.time,
      resets:state.resets,phase:state.phase,parked:state.finish,
      stations:samples,furthestRear:Number(peak.toFixed(1)),
      positions:complete?undefined:state.carts.map(c=>c.p)
    }))
    if(!complete)break
  }
  const state=race.snapshot()
  console.log(JSON.stringify({players:count,cleared,total:sections.length,
    completed:state.phase==='finished',checkpoints:state.checkpoint,parked:state.finish,resets:state.resets}))
  if(state.phase!=='finished')process.exitCode=1
} finally {race.dispose()}
