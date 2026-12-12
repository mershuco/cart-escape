import { sections } from '../shared/endless'
const rad=Math.PI/180
import R from '@dimforge/rapier3d-compat'
import { devices, poseAt, relative, liftTiming } from '../shared/devices'
import type { Device, Pose, TowerState } from '../shared/tower'
import type { Surface } from '../shared/courses'
import { clamp, magnitude, scale, sub, type Quat, type Vec } from '../shared/model'

type Ground=Map<number,{surface:Surface;belt?:Vec}>
type Entry={d:Device;body?:R.RigidBody;prev?:Pose;slow:number}
function setEnabled(body:R.RigidBody,enabled:boolean){
  body.setEnabled(enabled)
  for(let i=0;i<body.numColliders();i++){
    const collider=body.collider(i)
    collider.setCollisionGroups(enabled?0x10007:0)
    collider.setEnabled(enabled)
  }
  if(!enabled)body.setTranslation({x:0,y:-1000,z:0},true)
}
// YXZ Euler conventions match the visual hierarchy.
function quat({yaw,pitch,roll}:Pose):Quat {
  const a=Math.cos(yaw/2),b=Math.sin(yaw/2),c=Math.cos(pitch/2),d=Math.sin(pitch/2),e=Math.cos(roll/2),f=Math.sin(roll/2)
  return {x:a*d*e+b*c*f,y:b*c*e-a*d*f,z:a*c*f-b*d*e,w:a*c*e+b*d*f}
}
function pose(body:R.RigidBody):Pose {
  const {x,y,z,w}=body.rotation()
  return {...body.translation(),pitch:Math.asin(clamp(2*(w*x-z*y),-1,1)),
    yaw:Math.atan2(2*(x*z+w*y),1-2*(x*x+y*y)),roll:Math.atan2(2*(x*y+w*z),1-2*(x*x+z*z))}
}
const isNear=(p:Vec,q:Vec,r:number)=>Math.abs(p.x-q.x)<r&&Math.abs(p.z-q.z)<r&&Math.abs(p.y-q.y)<r
const conv=(v:number)=>Math.round(v*1000)/1000
export class Machinery {
  private entries:Entry[]=[]
  private time=0
  private events:Record<string,number>={}
  private loose:Record<string,Pose>={}
  private warning=''
  private triggered=new Set<string>()
  private active:Entry[]=[]
  private score=Infinity
  private tick=0

  constructor(private world:R.World,private ground:Ground,private players:number){
    for(const d of devices) {
      if(d.sensor){this.entries.push({d,slow:0});continue}
      const p=poseAt(d,this.snapshot())
      const {w,h,l}=d
      const desc=d.motion==='loose'?R.RigidBodyDesc.dynamic().setLinearDamping(.7).setAngularDamping(1.2).setCcdEnabled(true):
        d.motion?R.RigidBodyDesc.kinematicPositionBased():R.RigidBodyDesc.fixed()
      const body=world.createRigidBody(desc.setTranslation(p.x,p.y,p.z).setRotation(quat(p)))
      const shapes:R.ColliderDesc[]=[]
      if(d.shell){
        // Rings of tangent boxes leave the bore open for the carts.
        for(let n=0;n<24;n++) {
          const a=n*Math.PI/12
          shapes.push(R.ColliderDesc.cuboid(1.06,.12,l/2).setTranslation(-Math.sin(a)*7.84,Math.cos(a)*7.84,0).setRotation({x:0,y:0,z:Math.sin(a/2),w:Math.cos(a/2)}))
        }
      }else if(d.shape==='wheel')shapes.push(R.ColliderDesc.cylinder(w/2,h/2).setRotation({x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2}))
      else if(d.shape==='disc')shapes.push(R.ColliderDesc.cylinder(h/2,w/2))
      else if(d.shape==='ball')shapes.push(R.ColliderDesc.ball(h/2))
      else if(d.kind==='forklift')shapes.push(R.ColliderDesc.roundCuboid(w/2-.12,h/2-.12,l/2-.12,.12))
      else shapes.push(R.ColliderDesc.cuboid(w/2,h/2,l/2))
      if(d.kind==='pendulum')shapes.push(R.ColliderDesc.cylinder(2.5,.12).setTranslation(0,2.5,0))
      if(d.kind==='temple')for(let n=0;n<6;n++){
        const a=n*Math.PI/3
        shapes.push(R.ColliderDesc.cylinder(3,.54).setTranslation(10*Math.cos(a),3,10*Math.sin(a)))
      }
      for(const shape of shapes) {
        const c=world.createCollider(shape.setFriction(.7).setRestitution(.03).setCollisionGroups(0x10007).setMass(d.kind==='cardboard'?1.5:5),body)
        ground.set(c.handle,{surface:d.kind==='ice'?'ice':'dry'})
      }
      if(!p.visible)setEnabled(body,false)
      if(d.motion)this.entries.push({d,body,slow:0})
    }
  }
  private notify(message:string,dist:number){
    if(dist<this.score){this.score=dist;this.warning=message}
  }
  reset(){
    this.time=this.tick=0;this.events={};this.loose={};this.warning='';this.triggered.clear()
    for(const entry of this.entries) {
      const {d,body}=entry
      entry.prev=undefined;entry.slow=0
      if(!body)continue
      const p=poseAt(d,this.snapshot())
      body.setTranslation(p,true);body.setRotation(quat(p),true)
      setEnabled(body,p.visible)
      if(d.motion==='loose'){body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true)}
    }
  }
  snapshot():TowerState {
    return {time:this.time,players:this.players,events:{...this.events},loose:{...this.loose},section:0,parked:0,warning:this.warning}
  }
  step(carts:R.RigidBody[],links:R.RigidBody[],dt:number){
    this.time+=dt
    const t=this.time,e=this.events
    this.score=Infinity;this.warning=''
    const positions=carts.map(body=>body.translation())
    if(this.tick++%6===0) {
      this.active=this.entries.filter(({d})=>positions.some(p=>isNear(d.pose,p,Math.max(60,d.l+23,(d.travel??0)+12))))
    }
    this.loose={}
    const state:TowerState={time:t,events:e,section:0,players:this.players,parked:0}
    for(const entry of this.active){
      const {d,body}=entry
      const {motion:m,id,code,kind:k}=d
      if(m==='loose'){
        if(body)this.loose[id]=pose(body)
        continue
      }
      const now=poseAt(d,state)
      const local=positions.map(p=>relative(p,d.pose))
      const dist=Math.min(...local.map(p=>Math.hypot(p.x,p.z,p.y)))
      const occupied=local.filter(p=>Math.abs(p.x)<d.w/2 && Math.abs(p.z)<d.l/2 && Math.abs(p.y-d.h/2-.7+p.z*Math.tan(d.pose.pitch))<.64)
      const near=local.some(p=>Math.abs(p.x)<d.w/2+1 && Math.abs(p.z)<d.l/2+1.6 && Math.abs(p.y)<d.h+2)
      const age=e[id]===undefined?-1:t-e[id]
      const set=(hold:boolean)=>{if(hold)e[id]??=t;else delete e[id]}
      switch(m){
        case 'door':
          if(k==='shutter')set( local.every(p=>p.z>3) && links.every(link=>relative(link.translation(),d.pose).z>1))
          if(k==='platformDoor' && dist<24)e[id]??=t
          if(k==='bulkhead')set(near)
          break
        case 'break':if(dist<20)e[id]??=t;break
        case 'barrier': {
          const crossing=local.some(p=>Math.abs(p.z)<1.5&&Math.abs(p.x)<d.w/2+.75)
          set(crossing&&(now.active||age>=0))
          break
        }
        case 'press':case 'push':
          if(k==='wall'||k==='press')set(near)
          break
        case 'disc':
          if(k==='cross'){
            const rate=dist<d.w*.67?.12:Math.PI/6
            e[id]=(e[id]??t*Math.PI/6)+rate*dt
          }
          if(k==='temple'){
            const yaw=e[id]??d.side*t*.14
            const turn=Math.PI/3
            const landing=Math.round(yaw/turn)*turn
            // A gateway aligns and holds while the team crosses between its columns.
            e[id]=yaw+(dist<d.w/2+22?clamp(landing-yaw,-.42*dt,.42*dt):d.side*.14*dt)
          }
          break
        case 'drawbridge':set(near&&(Math.abs(now.pitch-d.pose.pitch)<.08||age>=0));break
        case 'dock':set(dist<d.l/2+9);break
        case 'ramp':set(near);break
        case 'lift':{
          if(code==='10-07'&&e[code]===undefined)break
          const count=occupied.filter(p=>Math.abs(p.x)<d.w/2-.46&&Math.abs(p.z)<d.l/2-.85).length
          const valid=k==='piston'?count>0:count===carts.length
          const {wait,duration}=liftTiming(d,this.players)
          if(age<wait)set(valid)
          if(dist<d.l/2+15)this.notify(now.active?'하차 · 다음 발판으로':age<0?'전원 탑승 후 제동':age<wait?'출발 '+Math.ceil(wait-age)+'초 · 제동 유지':'상승 중 · 제동 유지',dist)
          if(age>wait+duration+10&&local.every(p=>Math.abs(p.y)<2 && p.z< -d.l/2-1))delete e[id]
          break
        }
        case 'collapse':
          if(k==='carRoof'&&d.i===0)break
          if(occupied.length)e[id]??=t
          if(k==='ice'&&occupied.length>1)e[id]-=dt*(occupied.length-1)*.55
          if(age>2+this.players+8 && !near)delete e[id]
          if(now.alarm&&now.visible)this.notify('붕괴 임박 · 계속 이동',dist)
          break
        case 'rocker':case 'hinge':case 'swing':{
          if(d.under)break
          const coord=m==='swing'?'x':'z'
          const pressure=occupied.reduce((a,p)=>a+p[coord],0)/Math.max(1,occupied.length)
          const limit=(k==='seesaw'?18:m==='rocker'?8:5)*rad
          const aim=clamp(pressure*(coord==='x'?-1:1)*.016,-limit,limit)
          entry.slow+=(aim-(e[id]??0))*dt*5
          entry.slow*=Math.exp(-dt*4)
          if(occupied.length||Math.abs(e[id]??0)>.0001)e[id]=(e[id]??0)+entry.slow*dt
          else delete e[id]
          break
        }
        case 'pressure':{
          if(!now.visible)break
          const need=Math.min(d.need,this.players)
          const group=code+'-hold'
          const pressed=positions.some(p=>{
            const q=relative(p,now)
            return Math.abs(q.x)<=d.w/2 && Math.abs(q.z)<=d.l/2 && Math.abs(q.y-.68)<.45
          })
          set(pressed)
          if(d.i===need-1&&e[code]===undefined){
            const plates=this.active.filter(a=>a.d.section===d.section&&a.d.motion==='pressure'&&e[a.d.id]!==undefined)
            if(plates.length===need){
              e[group]??=t
              if(t-e[group]>=(code==='10-07'?3:0))e[code]=t
            }else delete e[group]
            this.notify('압력판 '+plates.length+' / '+need+(e[group]!==undefined?' · '+Math.ceil(3-(t-e[group]))+'초 유지':''),dist)
          }
          break
        }
        case 'revolving':
          if(d.i===0){
            const key=code+'-angle'
            e[key]=(e[key]??(t*.35))+(dist<4.5?.18:.35)*dt
          }
          break
        case 'chase':if(local.some(p=>p.z>=0))e[id]??=t;break
        case 'boost':
          carts.forEach((cart,j)=>{
            const p=local[j],key=id+'-'+j
            if(Math.abs(p.z)>.69||Math.abs(p.x)>d.w/2 || Math.abs(p.y-.7)>.55||this.triggered.has(key))return
            this.triggered.add(key)
            const delta=clamp(30-magnitude(cart.linvel()),0,3.8)
            cart.applyImpulse(scale({x:Math.sin(now.yaw),y:0,z:Math.cos(now.yaw)},cart.mass()*delta),true)
          })
          break
        case 'field':case 'fan':case 'bell':
          this.field(d,carts,links,local,dt,dist)
          break
      }
      if(!body)continue
      const next=poseAt(d,state)
      if(next.alarm&&dist<23)this.notify(k==='bell'?'종소리 예고 · 제동':k==='transfer'?'열차 분기 임박':k==='fan'?'횡풍 예고':k==='icicle'?'낙하 주의':'작동 예고 · 거리 확보',dist+3)
      if(body.isEnabled()!==next.visible)setEnabled(body,next.visible)
      if(!next.visible){entry.prev=undefined;continue}
      if(!entry.prev||magnitude(sub(next,entry.prev))>1.3){
        body.setTranslation(next,true);body.setRotation(quat(next),true)
      }
      body.setNextKinematicTranslation(next);body.setNextKinematicRotation(quat(next))
      entry.prev=next
    }
  }
  private field(d:Device,carts:R.RigidBody[],links:R.RigidBody[],local:Vec[],dt:number,dist:number){
    const t=this.time
    if(d.kind==='bell'&&dist<22)this.events[d.id]??=t
    const elapsed=t-(this.events[d.id]??Infinity)
    if(d.kind==='turn'&&local.every(q=>Math.abs(q.z)<d.l/2&&Math.abs(q.x)<d.w/2))this.events[d.id]??=t
    const low=d.kind==='gravity',roll=d.kind==='turn',bell=d.kind==='bell',updraft=d.kind==='updraft'
    const pulse=t%7
    if((d.kind==='wind'||d.kind==='fan')&&pulse>5.5&&dist<35)this.notify('횡풍 예고 · 중심 유지',dist)
    for(const body of low||roll||updraft?[...carts,...links]:carts){
      const p=body.translation(),q=relative(p,d.pose)
      let x=0,y=0,z=0
      if(low||roll) {
        const station=d.d+q.z
        const lane=sections[d.section].at(station)
        const weight=clamp((d.l/2-Math.abs(q.z))/9,0,1)
        if(!weight||Math.abs(q.x)>15||Math.abs(p.y-lane.y)>17)continue
        if(low)y=weight*3.924
        else {
          const turn=lane.roll*clamp(elapsed/1.3,0,1)*weight
          x=9.81*Math.sin(turn);y=9.81*(1-Math.cos(turn))
        }
      } else if(updraft) {
        const source=d.source as Device
        const start=this.events[source.id]
        if(start===undefined||Math.abs(q.x)>=d.w/2||Math.abs(q.z)>=d.l/2||Math.abs(q.y)>d.h/2)continue
        const {wait,duration}=liftTiming(source,this.players)
        const age=t-start-wait
        if(age<0||age>duration)continue
        const blend=Math.sin(Math.PI*age/duration)**2
        y=clamp(3-body.linvel().y,0,3.7)*blend
      } else if(bell) {
        if(elapsed<2||elapsed>8||Math.abs(q.z)>21||Math.abs(Math.abs(q.x)-3)<1.25&&q.z< -5)continue
        z=-8*Math.max(0,1-(elapsed%2)/.45)
      } else {
        const reach=d.kind==='wind'?d.l/2:10.5
        const strength=clamp((reach-Math.abs(q.z))/3,0,1)*clamp(Math.min(pulse,4-pulse)*2,0,1)
        if(Math.abs(q.x)>17||Math.abs(q.y)>8||!strength)continue
        x=d.kind==='fan'?-d.side*3.1*strength:Math.floor(t/7)%2?1.2*strength:-1.2*strength
      }
      if(!x&&!y&&!z)continue
      const a=d.pose.yaw
      body.applyImpulse(scale({x:x*Math.cos(a)+z*Math.sin(a),y,z:z*Math.cos(a)-x*Math.sin(a)},body.mass()*dt),true)
    }
  }
}
