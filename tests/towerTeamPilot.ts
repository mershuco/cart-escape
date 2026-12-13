import {parseArgs} from 'node:util'
import {Race,initPhysics} from '../server/physics'
import {sections,jumps,parking} from '../shared/endless'
import {devices,poseAt} from '../shared/devices'
import {endlessCourse} from '../shared/courses'
import {
  CART_REAR_HOOK,NEUTRAL,PHYSICS_HZ,clamp,dot,magnitude,mix,rotate,sub,
  type CartState,type Drive,type Snapshot,type Vec
} from '../shared/model'
import {PilotLink,readFrameTrace} from './towerPilotLink'

const args=parseArgs({allowPositionals:true,options:{
  isolated:{type:'boolean'},trace:{type:'string'},latency:{type:'string',default:'0'}
}})
const count=Number(args.positionals[0]??4)
const latency=Number(args.values.latency)
if(![2,3,4].includes(count)||!Number.isFinite(latency)||latency<0||latency>2000)
  throw new Error('Use a team size of 2–4 and one-way latency in milliseconds (0–2000)')
const sectionIds=args.positionals.slice(1)
if(sectionIds.length&&!args.values.isolated)throw new Error('Select sections with --isolated')
if(sectionIds.some(id=>!sections.some(s=>s.id===id)))throw new Error('Unknown section ID')
const ids=Array.from({length:count},(_,i)=>'pilot-'+(i+1))
const trace=args.values.trace?readFrameTrace(args.values.trace):undefined
const profile=trace?'frame-replay':'reference'
const formationGap=3.05
type Section=(typeof sections)[number]
const staged=sections.map(s=>({
  hasLift:devices.some(d=>d.section===s.index&&d.motion==='lift'),
  devices:devices.filter(d=>d.section===s.index),
  jumps:jumps.filter(j=>j.id===s.id),
  samples:Array.from({length:Math.ceil(s.length)+20},(_,d)=>point(s,d))
}))

function point(s:Section,d:number,lane=0){
  if(d>s.length&&s.index<99)return sections[s.index+1].at(d-s.length,lane)
  return s.at(d,lane)
}
function projected(s:Section,p:Vec,near:number){
  const row=staged[s.index].samples
  let distance=Infinity,index=near
  for(let d=Math.max(0,near-23);d<Math.min(row.length,near+34);d++){
    const delta=sub(p,row[d])
    const metric=delta.x**2+delta.z**2+delta.y**2*(staged[s.index].hasLift?0:.20)
    if(metric<distance){index=d;distance=metric}
  }
  const sample=row[index],delta=sub(p,sample)
  const d=index+clamp(dot(delta,{x:Math.sin(sample.yaw),y:0,z:Math.cos(sample.yaw)}),-1,1)
  return {index,d,delta}
}

// Independent sections start with the team already lined up on the approach.
// No body is moved by the harness after the countdown starts.
function placeSectionFixture(race:Race,s:Section){
  const anchors:Vec[]=[]
  race.carts.forEach(({body},i)=>{
    const p=s.at(16-i*formationGap,0,.7)
    const q={x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)}
    body.setTranslation(p,true)
    body.setRotation(q,true)
    const hook=rotate(CART_REAR_HOOK,q)
    anchors.push({x:p.x+hook.x,y:p.y+hook.y,z:p.z+hook.z})
  })
  race.chains.forEach(({bodies},i)=>bodies.forEach((body,j)=>{
    const f=(j+1)/(bodies.length+1)
    const p=mix(anchors[i],anchors[i+1],f)
    p.y-=.09*Math.sin(f*Math.PI)
    body.setTranslation(p,true)
  }))
  race.checkpoint=Math.floor(s.index/10)
}

class Pilot {
  private station:number[]
  private runeLaunch=false
  private crossingLaunch=false
  constructor(private s:Section){
    this.station=ids.map(()=>s.index===0?10:0)
  }
  controls(state:Snapshot):Drive[]{
    const s=this.s,local=staged[s.index],tower=state.tower!
    const coords=state.carts.map((c,i)=>projected(s,c.p,this.station[i]))
    this.station=coords.map(c=>c.index)
    const entry=s.index===0
    const lead=coords[0].d
    const lift=local.devices.find(d=>d.motion==='lift'&&lead>d.d-d.l*.5-9&&
      coords.at(-1)!.d<d.d+d.l*.5&&!poseAt(d,tower).active)
    const unlocked=tower.events?.[s.id]!==undefined
    const pressure=local.devices.filter(d=>d.motion==='pressure'&&poseAt(d,tower).visible)
    const launch=local.jumps.find(j=>lead>=j.launch-(j.gap>=17?136:67)&&coords.at(-1)!.d<j.launch+j.gap)
    const rune=local.devices.find(d=>d.kind==='rune')
    // Let the entire convoy settle before timing the first crossing.
    const truck=local.devices.find(d=>d.kind==='forklift')
    if(truck&&lead>18.4&&state.carts.every(c=>magnitude(c.v)<.45)){
      const future=poseAt(truck,{...tower,time:tower.time+3.9})
      const lateral=dot(sub(future,truck.pose),{x:Math.cos(future.yaw),y:0,z:-Math.sin(future.yaw)})
      this.crossingLaunch ||= lateral>5.42
    }
    if(rune&&lead>=13){
      const arrival=poseAt(rune,{...tower,time:tower.time+2.2})
      this.runeLaunch||=arrival.visible&&arrival.progress<.17
    }

    return state.carts.map((cart,i)=>{
      const d=coords[i].d
      const speed=Math.hypot(cart.v.x,cart.v.z)
      const curvature=Math.abs(point(s,d+8).yaw-point(s,d).yaw)
      let desiredSpeed=curvature>.29?4.2:s.width(d)<7?4.1:7.2
      let lane=0,stopAt:number|undefined
      if(s.id==='01-04'&&d<53)lane=2.55
      if(truck&&d<64){
        desiredSpeed=9.7
        if(!this.crossingLaunch)stopAt=19-i*formationGap
      }
      if(s.id==='02-07'&&d<110)lane=5
      if(s.id==='03-01'&&d<106)lane=-1.5
      if(s.id==='03-05'&&lead<57){
        const bridge=local.devices.find(d=>d.kind==='drawbridge')!
        if(Math.abs(poseAt(bridge,tower).pitch)>.08)stopAt=53-i*formationGap
      }
      if(s.id==='04-04'&&d<94)desiredSpeed=9
      if(s.id==='04-06')lane=1.6*clamp((d-8)/10,0,1)*clamp((122-d)/12,0,1)
      if(s.id==='04-07')lane=d<39?-1.65*clamp((d-12)/9,0,1)*clamp((39-d)/5,0,1):1.8*clamp((d-44)/7,0,1)*clamp((79-d)/8,0,1)
      if(s.id==='05-07'){
        lane=6*clamp((d-11)/14,0,1)*clamp((82-d)/14,0,1)
        desiredSpeed=4.0
      }
      if(s.id==='06-09'&&d<151)lane=-2.2
      if(s.id==='07-01'&&d<52)lane=5.05
      if(s.id==='07-02'&&d<157)desiredSpeed=10
      if(s.id==='07-07'&&d>127&&d<150)lane=-.85*clamp((d-127)/6,0,1)*clamp((150-d)/6,0,1)
      if(s.id==='07-03'||s.id==='07-09'){
        const hazard=local.devices.find(item=>(item.kind==='pendulum'||item.kind==='second')&&item.d>=d-5)
        if(hazard)lane=-hazard.side*(s.id==='07-03'?4.55:3.2)
        desiredSpeed=5.4
      }
      if(s.id==='08-04')lane=6*clamp((d-13)/12,0,1)*clamp((s.length-1-d)/10,0,1)
      if(s.id==='08-09')desiredSpeed=10
      if(s.id==='08-06'&&d<56)desiredSpeed=9
      if((s.id==='07-04'&&d<100)||(s.id==='09-04'&&d>64&&d<98)){
        lane=((count-1)*.5-i)*(s.id==='09-04'?1.64:2.02)
        if(lift)stopAt=lift.d
      }
      if(rune&&d<191){
        desiredSpeed=d<154?12.8:clamp(12.8-(d-154)*.14,7.2,12.8)
        if(!this.runeLaunch)stopAt=13.2-i*formationGap
      }
      if(s.id==='10-02'&&lead<28){
        const ramp=local.devices.find(d=>d.kind==='ramp')!
        if(Math.abs(poseAt(ramp,tower).pitch-ramp.pose.pitch)>.03)stopAt=26-i*formationGap
      }
      if(entry){
        const side=((count-1)/2-i)*2.05
        lane=side*clamp((s.length+6-d)/14,0,1)
        desiredSpeed=d>38?4.1:5
      }
      if(lift&&lift.kind!=='piston'&&lift.kind!=='pillar'){
        const gap=Math.min(formationGap,(lift.l-2.8)/(count-1))
        stopAt=lift.d+((count-1)*.5-i)*gap
      }
      if((s.id==='09-08'||s.id==='10-07')&&!unlocked){
        const plate=pressure[Math.min(i,pressure.length-1)]
        if(plate){
          const pose=poseAt(plate,tower)
          desiredSpeed=3.8
          const delta=sub(pose,s.at(plate.d))
          lane=dot(delta,{x:Math.cos(pose.yaw),y:0,z:-Math.sin(pose.yaw)})
          if(s.id==='09-08')lane*=.83
          stopAt=plate.d-(i>=pressure.length?(i-pressure.length+1)*formationGap:0)
        }
      }
      if(s.index===99){
        const bay=parking[i]
        const delta=sub(bay,s.at(60))
        lane=dot(delta,{x:Math.cos(bay.yaw),y:0,z:-Math.sin(bay.yaw)})*clamp((d-17)/18,0,1)
        desiredSpeed=clamp((60-d)*.85,0,4.8)
        stopAt=60
      }
      if(launch&&launch.gap>=23&&curvature<.15)desiredSpeed=d<launch.launch-32?8.5:13.6
      if(i>0&&!entry&&s.id!=='07-04'&&stopAt===undefined){
        const predecessor=state.carts[i-1]
        const gap=coords[i-1].d-d
        const aheadSpeed=Math.hypot(predecessor.v.x,predecessor.v.z)
        desiredSpeed=Math.min(desiredSpeed+1,clamp(desiredSpeed+(gap-formationGap)*1.8+(aheadSpeed-speed)*.4,0,Math.max(axisCreep(gap),aheadSpeed+2+(gap-formationGap)*2)))
      }
      if(launch&&launch.gap<23&&d<launch.launch+launch.gap&&curvature<.20){
        desiredSpeed=launch.gap>=12?22:13.5
      }
      if(s.id==='04-09'&&d>108&&d<135)desiredSpeed=clamp(13.5-(d-108)*.24,7.2,13.5)
      if(stopAt!==undefined)desiredSpeed=Math.min(desiredSpeed,Math.max(0,(stopAt-d)*1.3))
      return driveToward(cart,s,d,lane,desiredSpeed,stopAt)
    })
  }
}

const axisCreep=(gap:number)=>gap>2?.65:0
function driveToward(cart:CartState,s:Section,d:number,lane:number,desiredSpeed:number,stopAt?:number):Drive {
  const speed=Math.hypot(cart.v.x,cart.v.z)
  const aim=d+clamp(speed*.56+2.3,2.3,8)
  const target=point(s,Math.min(aim,Math.max(d+1.4,stopAt??Infinity)),lane)
  const forward=rotate({x:0,y:0,z:1},cart.q)
  const angle=Math.atan2(target.x-cart.p.x,target.z-cart.p.z)-Math.atan2(forward.x,forward.z)
  const steer=cart.tipped?(cart.recoverSide||1):clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*1.25,-1,1)
  return {...NEUTRAL,steer,push:cart.tipped?0:clamp((desiredSpeed-speed)*.75,0,1),
    brake:desiredSpeed<.05?1:clamp((speed-desiredSpeed)*.60,0,1)}
}

function stateSummary(race:Race,s:Section,stations:number[]){
  return race.carts.map(({body},i)=>{
    const p=s.at(stations[i]),delta=sub(body.translation(),p)
    return [delta.x*Math.cos(p.yaw)-delta.z*Math.sin(p.yaw),delta.y,magnitude(body.linvel())].map(n=>n.toFixed(1)).join("/")
  }).join(" ")
}
type Run={race:Race;link:PilotLink;tick:number}
function runSection(run:Run,s:Section){
  const {race,link}=run
  const pilot=new Pilot(s)
  const firstTick=run.tick,resetCount=race.resets
  let progressTick=run.tick,peak=-Infinity
  const stations:number[]=ids.map(()=>s.index===0?10:0)
  const crossed=new Set<number>()
  let outcome='time-limit'
  while(run.tick-firstTick<240*PHYSICS_HZ){
    race.carts.forEach((cart,i)=>{
      const position=projected(s,cart.body.translation(),stations[i])
      stations[i]=position.index
      if(position.d>=s.length-2.5 && cart.grounded>=2 && Math.abs(position.delta.y)<1.6)crossed.add(i)
    })
    const rear=Math.min(...stations)
    if(rear>peak){peak=rear;progressTick=run.tick}
    if(race.phase==='finished'||(s.index<99&&crossed.size===count)){
      outcome='passed'
      break
    }
    if(race.resets!==resetCount){outcome='reset';break}
    if(run.tick-progressTick>36*PHYSICS_HZ){outcome='stalled';break}
    const drives=link.step(run.tick,race.epoch,()=>race.snapshot(),state=>pilot.controls(state))
    if(process.env.DEBUG_TEAM && run.tick%60===0)console.error(s.id,run.tick,stations,stateSummary(race,s,stations))
    race.step(drives)
    run.tick++
  }
  const state=race.snapshot()
  return {
    section:s.id,outcome,stations,crossed:crossed.size,furthestRear:peak,
    time:Number(((run.tick-firstTick)/PHYSICS_HZ).toFixed(2)),
    checkpoints:state.checkpoint,resets:state.resets,parked:state.finish,
    carts:outcome==='passed'?undefined:state.carts.map((c,i)=>({
      slot:i+1,speed:Number(magnitude(c.v).toFixed(1)),grounded:c.grounded,
      tipped:c.tipped,fall:Number(projected(s,c.p,stations[i]).delta.y.toFixed(1))
    }))
  }
}

await initPhysics()
const targets=sections.filter(s=>!sectionIds.length||sectionIds.includes(s.id))
console.log(JSON.stringify({profile,players:count,mode:args.values.isolated?'isolated':'continuous',
  sections:targets.length,trace:trace?.engine,recordedFrames:trace?.frameMs.length,oneWayMs:latency}))
const newRun=():Run=>({race:new Race(endlessCourse,ids,1),link:new PilotLink(ids,trace,latency),tick:0})
const continuous=args.values.isolated?undefined:newRun()
let cleared=0,attempted=0,sent=0,timeouts=0
try{
  for(const s of targets){
    const run=continuous??newRun()
    try{
      if(!continuous&&s.index>0)placeSectionFixture(run.race,s)
      const result=runSection(run,s)
      console.log(JSON.stringify(result))
      attempted++
      if(result.outcome==='passed')cleared++
      else if(continuous)break
    }finally{
      if(!continuous){
        sent+=run.link.sentCount
        timeouts+=run.link.timedOut
        run.race.dispose()
      }
    }
  }
  console.log(JSON.stringify({profile,players:count,cleared,attempted,total:targets.length,
    finished:continuous?continuous.race.phase==='finished':undefined,
    checkpoints:continuous?.race.checkpoint,resets:continuous?.race.resets,
    packets:continuous?.link.sentCount??sent,inputTimeouts:continuous?.link.timedOut??timeouts}))
  if(cleared!==targets.length||(continuous&&continuous.race.phase!=='finished'))process.exitCode=1
}finally{continuous?.race.dispose()}
