import { TowerRace } from './towerRace'
import { entry,towerTrack } from '../shared/towerTrack'
import RAPIER from '@dimforge/rapier3d-compat'
import { across, buildTrack, closestSample, spawnAt, SURFACES, type Course, type Gate, type Surface, type Track } from '../shared/courses'
import {
  add, CART_SPACING, CHAIN_LENGTH, CHAIN_SEGMENTS, CART_REAR_HOOK, clamp, cross, dot, magnitude, mix, NEUTRAL, PHYSICS_HZ, rotate, scale, sub, unit,
  type CartState, type ChainState, type DeviceState, type Drive, type Phase, type Snapshot, type Vec,
} from '../shared/model'

export const initPhysics = () => RAPIER.init()
const DT = 1 / PHYSICS_HZ
const ZERO = {x:0,y:0,z:0}
const UP = {x:0,y:1,z:0}
const GROUP = { terrain: 1, cart: 2, chain: 4 }
const interactions = (group: number, mask: number) => (group << 16) | mask
const CHAIN_NODES = CHAIN_SEGMENTS - 1
const LINK_LIMIT = CHAIN_LENGTH / CHAIN_SEGMENTS
const TERRAIN_ONLY = interactions(GROUP.terrain,GROUP.terrain)
const WHEEL_OFFSETS: Vec[] = [
  {x:-0.54,y:-0.30,z:0.70},{x:0.54,y:-0.30,z:0.70},
  {x:-0.54,y:-0.30,z:-0.69},{x:0.54,y:-0.30,z:-0.69},
]
const rest = 0.45
const yawRotation = (yaw: number) => ({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)})
type Body = RAPIER.RigidBody
type TerrainContact = {surface:Surface; belt?:Vec}
type Cart = {id:string; body:Body; wheels:number[]; grounded:number; steer:number; lean:number; tipped:boolean; recoveryDirection:number; impact:number; lastVelocity:Vec; previous:Vec}
type Chain = {bodies:Body[]; tension:number; contact:boolean}

export class Race {
  readonly course: Course
  readonly track: Track
  readonly world: RAPIER.World
  readonly carts: Cart[] = []
  readonly chains: Chain[] = []
  readonly playerIds: string[]
  readonly run: number
  readonly ground = new Map<number,TerrainContact>()
  readonly device: DeviceState = {platform:0,mode:'waiting'}
  phase: Phase = 'countdown'
  countdown = 3
  time = 0
  checkpoint = 0
  resets = 0
  epoch = 0
  seq = 0
  private crossed = new Set<string>()
  private finishers = new Set<string>()
  private platform?: Body
  private stopRail?: RAPIER.Collider
  private deviceTimer = 0
  private fallTime = 0
  private ticks = 0

  readonly tower?:TowerRace
  constructor(course: Course, ids: string[], run: number, practice=0) {
    this.course = course
    this.track = course.id==='endless'?towerTrack:buildTrack(course)
    this.playerIds = ids
    this.run = run
    this.world = new RAPIER.World({x:0,y:-9.81,z:0})
    this.world.timestep = DT
    this.world.numSolverIterations = 12
    // Keep CCD on, but solve the rope on a uniform timestep. Very short
    // impact substeps can turn slack take-up into a reverse launch.
    this.world.maxCcdSubsteps = course.id==='endless' && ids.length>1 ? 1 : 3
    if(course.id==='endless'){
      const start=ids.length===1?clamp(Math.floor(practice)||0,0,99):0
      this.tower=new TowerRace(this.world,this.ground,ids.length,start)
      this.checkpoint=Math.floor(start/10)
      this.buildVehicles(entry(start))
      return
    }
    this.buildCollision()
    this.buildVehicles(this.track.start)
  }

  private fixed(desc: RAPIER.ColliderDesc, surface: Surface, belt?: Vec) {
    desc.setFriction(0.76).setCollisionGroups(interactions(GROUP.terrain,GROUP.terrain|GROUP.cart|GROUP.chain))
    const collider = this.world.createCollider(desc)
    this.ground.set(collider.handle,{surface,belt})
  }

  private buildCollision() {
    for (const mesh of this.track.terrains) {
      const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
      const segment = this.track.samples.find(row=>row.segment>=mesh.zone.from)
      const heading = segment?.heading ?? 0
      const belt = mesh.surface==='belt' ? scale({x:Math.cos(heading),y:0,z:-Math.sin(heading)},mesh.zone.belt??0) : undefined
      this.fixed(RAPIER.ColliderDesc.trimesh(mesh.vertices,mesh.indices,flags),mesh.surface,belt)
    }
    for (const prop of this.track.props) {
      const {x,y,z} = prop.size
      const collider = prop.kind==='post'
        ? RAPIER.ColliderDesc.cylinder(y/2,x/2)
        : RAPIER.ColliderDesc.cuboid(x/2,y/2,z/2)
      collider.setTranslation(prop.p.x,prop.p.y,prop.p.z).setRotation(yawRotation(prop.yaw))
      this.fixed(collider,prop.surface??'dry')
    }
    const deck = this.track.platform
    if (!deck) return
    const center = this.platformPosition(0)
    this.platform = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(center.x,center.y,center.z).setRotation(yawRotation(deck.yaw)))
    const shapes: RAPIER.ColliderDesc[] = [
      RAPIER.ColliderDesc.cuboid(deck.width/2,0.32,deck.length/2+0.08),
      ...[-1,1].map(side=>RAPIER.ColliderDesc.cuboid(0.18,0.60,deck.length/2).setTranslation(side*(deck.width/2-0.17),0.62,0)),
      
    ]
    shapes.forEach(desc => {
      desc.setFriction(0.9).setCollisionGroups(interactions(GROUP.terrain,GROUP.cart|GROUP.chain|GROUP.terrain))
      const collider = this.world.createCollider(desc,this.platform)
      this.ground.set(collider.handle,{surface:'dry'})
    })
    this.setPlatformRail(true)
  }

  private setPlatformRail(enabled: boolean) {
    if (!this.platform || !this.track.platform) return
    if (enabled && !this.stopRail) {
      const deck=this.track.platform
      const desc=RAPIER.ColliderDesc.cuboid(deck.width/2,0.53,0.16)
        .setTranslation(0,0.66,deck.length/2-0.16)
        .setCollisionGroups(interactions(GROUP.terrain,GROUP.cart|GROUP.chain))
      this.stopRail=this.world.createCollider(desc,this.platform)
    } else if (!enabled && this.stopRail) {
      this.world.removeCollider(this.stopRail,true)
      this.stopRail=undefined
    }
  }

  private platformPosition(progress: number): Vec {
    const deck = this.track.platform!
    const direction = {x:Math.sin(deck.yaw),y:0,z:Math.cos(deck.yaw)}
    return add(mix(deck.a,deck.b,progress),add(scale(direction,deck.length*(0.5-progress)),{x:0,y:-0.32,z:0}))
  }

  private rearAnchor(cart: Cart): Vec {
    return add(cart.body.translation(),rotate(CART_REAR_HOOK,cart.body.rotation()))
  }

  private buildVehicles(gate: Gate) {
    for (const chain of this.chains) for (const node of chain.bodies) this.world.removeRigidBody(node)
    for (const cart of this.carts) this.world.removeRigidBody(cart.body)
    this.carts.length = 0
    this.chains.length = 0
    this.playerIds.forEach((id,slot)=>{
      const side=((this.playerIds.length-1)/2-slot)*2.05
      const {p,yaw,pitch} = this.tower ? {
        p:across(gate.p,gate.heading,side,0.70),yaw:gate.heading,pitch:0
      } : spawnAt(this.track,gate,slot,this.playerIds.length)
      const heading=yawRotation(yaw)
      const sinPitch=Math.sin(pitch/2), cosPitch=Math.cos(pitch/2)
      const rotation={x:heading.w*sinPitch,y:heading.y*cosPitch,z:-heading.y*sinPitch,w:heading.w*cosPitch}
      const body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x,p.y,p.z).setRotation(rotation)
        .setAdditionalMassProperties(56,{x:0,y:-0.16,z:-0.05},{x:22,y:31,z:18},{...ZERO,w:1})
        .setCanSleep(false).setLinearDamping(0.045).setAngularDamping(1.35).setCcdEnabled(true))
      const shape = (x:number,y:number,z:number, p:Vec) => {
        const collar=RAPIER.ColliderDesc.roundCuboid(x,y,z,0.035).setTranslation(p.x,p.y,p.z)
          .setDensity(0).setFriction(0.59).setRestitution(0.035)
          .setCollisionGroups(interactions(GROUP.cart,GROUP.cart|GROUP.terrain))
        this.world.createCollider(collar,body)
      }
      shape(0.54,0.105,0.83,{x:0,y:-0.19,z:0})
      shape(0.53,0.31,0.64,{x:0,y:0.23,z:0.07})
      shape(0.56,0.085,0.11,{x:0,y:-0.12,z:0.87})
      shape(0.59,0.07,0.105,{x:0,y:0.64,z:-0.98})
      this.carts.push({id,body,wheels:[rest,rest,rest,rest],grounded:0,steer:0,lean:0,tipped:false,recoveryDirection:0,impact:0,lastVelocity:ZERO,previous:p})
    })
    for (let i=1;i<this.carts.length;i++) {
      const front=this.carts[i-1],rear=this.carts[i]
      const a=this.rearAnchor(front), b=this.rearAnchor(rear)
      const bodies: Body[] = []
      for (let j=1;j<=CHAIN_NODES;j++) {
        const t=j/(CHAIN_NODES+1)
        const p=add(mix(a,b,t),{x:0,y:-Math.sin(t*Math.PI)*0.12,z:0})
        const body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x,p.y,p.z)
          .setCanSleep(false).setLinearDamping(0.55).setAngularDamping(3).setCcdEnabled(true))
        const collider=RAPIER.ColliderDesc.ball(0.117).setMass(8.4/CHAIN_NODES).setFriction(0.30).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setCollisionGroups(interactions(GROUP.chain,GROUP.terrain))
        this.world.createCollider(collider,body)
        bodies.push(body)
      }
      const path=[front.body,...bodies,rear.body]
      for (let j=0;j<path.length-1;j++) {
        const start = j===0 ? CART_REAR_HOOK : ZERO
        const end = j===path.length-2 ? CART_REAR_HOOK : ZERO
        const joint=this.world.createImpulseJoint(RAPIER.JointData.rope(LINK_LIMIT,start,end),path[j],path[j+1],true)
        joint.setContactsEnabled(false)
      }
      this.chains.push({bodies,tension:0,contact:false})
    }
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  private recoveryAxis(body: Body, up: Vec) {
    const {heading}=closestSample(this.track,body.translation())
    const left={x:Math.cos(heading),y:0,z:-Math.sin(heading)}
    const wheels=-dot(up,left)
    let side=up.y> -0.94 && Math.abs(wheels)>0.18 ? Math.sign(wheels) : 0
    if (!side) {
      const blocked=(sign:number)=>this.wallAhead(body,body.translation(),scale(left,sign),1.6)
      if (blocked(1)) side=-1
      else if (blocked(-1)) side=1
    }
    return {left,side}
  }

  private rightCart(cart: Cart, direction: number, up: Vec, speed: number) {
    const {body}=cart
    if (Math.abs(direction)<0.25 || speed>5 || up.y>0.88 || (!cart.tipped && !cart.recoveryDirection)) return 0
    const position=body.translation()
    const floor=this.world.castRayAndGetNormal(new RAPIER.Ray(position,scale(UP,-1)),0.93,false,
      undefined,TERRAIN_ONLY,undefined,body,c=>this.ground.has(c.handle))
    if (!floor || floor.normal.y<0.4) return 0

    const velocity=body.linvel()
    const {left:right,side}=this.recoveryAxis(body,up)
    const playerDirection=Math.sign(direction)
    if (side && side!==playerDirection) return 0
    const towardUpright=cross(up,UP)
    // From the roof, either direction can begin the roll. Once on a side, finish over the nearest wheels.
    const axis=up.y< -0.94 && magnitude(right)>0.1 ? scale(cross(right,UP),-playerDirection) : unit(towardUpright)
    const angularSpeed=dot(body.angvel(),axis)
    const torque=clamp((Math.acos(clamp(up.y,-1,1))*3-angularSpeed)*92,-320,320)
    body.applyTorqueImpulse(scale(axis,torque*DT),true)
    const sideways=clamp(1.75-dot(velocity,scale(right,playerDirection)),0,2.3)*125
    const lift=clamp((0.9-floor.timeOfImpact)*2900-velocity.y*245,0,690)
    body.applyImpulse(scale(add(scale(right,sideways*playerDirection),scale(UP,lift)),DT),true)
    return playerDirection
  }

  private wallAhead(body: Body, origin: Vec, direction: Vec, distance: number) {
    const hit=this.world.castRayAndGetNormal(new RAPIER.Ray(origin,direction),distance,true,
      undefined,TERRAIN_ONLY,undefined,body,c=>c.shapeType()===RAPIER.ShapeType.Cuboid)
    return hit && Math.abs(hit.normal.y)<0.4 && dot(direction,hit.normal)< -0.42
  }

  private turnAwayFromWall(body: Body, position: Vec, forward: Vec, steer: number) {
    const heading=unit({x:forward.x,y:0,z:forward.z})
    const right=cross(UP,heading)
    const wall=[0,-0.42,0.42].some(side=>this.wallAhead(body,add(position,scale(right,side)),heading,1.63))
    if (!wall) return
    const backing=dot(body.linvel(),heading)
    body.applyImpulse(scale(heading,-clamp((backing+2)*155,0,385)*DT),true)
    body.applyTorqueImpulse(scale(UP,steer*350*DT),true)
  }

  private moveCart(cart: Cart, drive: Drive) {
    const body=cart.body, rotation=body.rotation(), p=body.translation(), v=body.linvel()
    const up=rotate(UP,rotation), forward=rotate({x:0,y:0,z:1},rotation)
    const right=rotate({x:1,y:0,z:0},rotation)
    cart.steer += (drive.steer-cart.steer)*0.48
    cart.lean += (drive.lean-cart.lean)*0.15
    cart.tipped=up.y<0.35
    const headingSpeed=dot(v,forward)
    let contactCount=0
    const wheelImpulses: {impulse:Vec; point:Vec}[]=[]
    if (up.y>0.12) WHEEL_OFFSETS.forEach((offset,index)=>{
      const attach=add(p,rotate(offset,rotation))
      const direction=scale(up,-1)
      const ray=new RAPIER.Ray(attach,direction)
      const result=this.world.castRayAndGetNormal(ray,0.64,true,undefined,
        TERRAIN_ONLY,undefined,body,c=>this.ground.has(c.handle))
      const hit=result && result.normal.y>0.28 && result.timeOfImpact>0.02 ? result : null
      cart.wheels[index] = hit ? hit.timeOfImpact : 0.54
      if (!hit) return
      const contact=this.ground.get(hit.collider.handle)!
      const props=SURFACES[contact.surface]
      const location=add(attach,scale(direction,hit.timeOfImpact))
      const surfaceVelocity=add(hit.collider.parent()?.velocityAtPoint(location)??ZERO,contact.belt??ZERO)
      const relative=sub(body.velocityAtPoint(location),surfaceVelocity)
      const normal=hit.normal
      const normalSpeed=dot(relative,normal)
      const lift=clamp((rest-hit.timeOfImpact)*2200-normalSpeed*146,0,540)
      if (lift<=0) return
      contactCount++
      const angle=index<2 ? cart.steer*(0.57-0.32*clamp(Math.abs(headingSpeed)/13,0,1)) : 0
      const wheelForward=add(scale(forward,Math.cos(angle)),scale(right,Math.sin(angle)))
      const directionOnFloor=unit(sub(wheelForward,scale(normal,dot(wheelForward,normal))))
      const lateral=unit(cross(normal,directionOnFloor))
      const rolling=dot(relative,directionOnFloor)
      const slip=dot(relative,lateral)
      const maxGrip=(lift+23)*props.grip*1.8
      const lateralForce=clamp(-slip*91,-maxGrip,maxGrip)
      const gripLeft=Math.sqrt(Math.max(0,maxGrip**2-lateralForce**2))
      const pedal=drive.push*(1-drive.brake)*75
      const rollingDrag=rolling*(0.9+15*props.roll)
      const brakeForce=clamp(-rolling*drive.brake*220,-215,215)
      const force=add(scale(normal,lift),add(scale(lateral,lateralForce),
        scale(directionOnFloor,clamp(pedal-rollingDrag+brakeForce,-gripLeft,gripLeft))))
      wheelImpulses.push({impulse:scale(force,DT),point:location})
    })
    else cart.wheels.fill(0.54)
    for (const {impulse,point} of wheelImpulses) body.applyImpulseAtPoint(impulse,point,true)
    cart.grounded=contactCount

    if (contactCount && Math.abs(headingSpeed)<2.35 && !cart.tipped) {
      body.applyTorqueImpulse(scale(up,cart.steer*(drive.push*24+Math.abs(headingSpeed)*4)*DT),true)
      if (Math.abs(drive.steer)>0.25 && Math.hypot(v.x,v.z)<2.35) {
        this.turnAwayFromWall(body,p,forward,drive.steer)
      }
    }
    if (!cart.tipped && Math.abs(cart.lean)>0.07) {
      const torso=add(p,add(scale(up,0.75),scale(right,cart.lean*0.44)))
      body.applyImpulseAtPoint({x:0,y:-Math.abs(cart.lean)*93*DT,z:0},torso,true)
    }
    const recoveryDirection=drive.steer
    cart.recoveryDirection=this.rightCart(cart,recoveryDirection,up,magnitude(v))
    if (this.course.id==='rooftop' && p.y>54 && p.z>395 && p.z<660) {
      const row=closestSample(this.track,p)
      const gust=(row.zone.wind??0)*(0.63+0.37*Math.sin(this.ticks*DT*0.89))
      body.applyImpulseAtPoint(scale({x:gust*24,y:0,z:gust*3},DT),add(p,{x:0,y:0.52,z:0}),true)
    }
  }

  private updatePlatform() {
    if (!this.platform || !this.track.platform) return
    const deck=this.track.platform
    const center=this.platformPosition(this.device.platform)
    const fullyOn = this.carts.every(cart=>{
      const p=cart.body.translation()
      const delta=sub(p,center)
      return Math.abs(delta.y-0.95)<0.8 &&
        Math.abs(delta.x*Math.cos(deck.yaw)-delta.z*Math.sin(deck.yaw))<deck.width/2-0.66 &&
        Math.abs(delta.x*Math.sin(deck.yaw)+delta.z*Math.cos(deck.yaw))<deck.length/2-1.0 &&
        cart.grounded>=2
    })
    if (this.device.mode==='waiting' && fullyOn) {
      this.device.mode='warning'
      this.deviceTimer=1.65
    } else if (this.device.mode==='warning') {
      if (!fullyOn) this.device.mode='waiting'
      else if ((this.deviceTimer-=DT)<=0) this.device.mode='moving'
    } else if (this.device.mode==='moving') {
      this.device.platform=clamp(this.device.platform+DT/15,0,1)
      if (this.device.platform>=1) {
        this.device.mode='landed'
        this.setPlatformRail(false)
      }
    }
    this.platform.setNextKinematicTranslation(this.platformPosition(this.device.platform))
  }

  private crossedGate(cart: Cart, gate: Gate) {
    const position=cart.body.translation(), prior=cart.previous
    const direction={x:Math.sin(gate.heading),y:0,z:Math.cos(gate.heading)}
    const delta=sub(position,gate.p), longitudinal=dot(direction,delta)
    return longitudinal>=-0.2 && longitudinal<3.4 && dot(direction,sub(prior,gate.p))<3.4 &&
      Math.abs(delta.y-0.65)<1.8 && Math.abs(dot(delta,cross(UP,direction)))<gate.width/2-0.18
  }

  step(drives: Map<string,Drive>) {
    if (this.phase==='finished') return
    this.ticks++
    if (this.phase==='countdown') {
      this.countdown=Math.max(0,this.countdown-DT)
      if (this.countdown>=1e-8) return
      this.countdown=0
      this.phase='racing'
    } else this.time+=DT
    this.tower?.machinery.step(this.carts.map(c=>c.body),this.chains.flatMap(c=>c.bodies),DT)
    for (const cart of this.carts) {
      cart.previous=cart.body.translation()
      this.moveCart(cart,drives.get(cart.id)??NEUTRAL)
    }
    this.updatePlatform()
    this.world.step()
    for (const cart of this.carts) {
      const velocity=cart.body.linvel()
      const hardStop=magnitude(sub(velocity,cart.lastVelocity))
      cart.impact=Math.max(cart.impact*0.82,clamp((hardStop-0.78)*0.45,0,1))
      cart.lastVelocity=velocity
    }
    if(this.tower){
      const status=this.tower.status(this.carts,this.checkpoint,this.ticks)
      if(status.save)this.checkpoint++
      if(status.done)this.phase='finished'
      else if(status.lost)this.reset()
      return
    }
    const gate=this.track.gates[this.checkpoint]
    if (gate) {
      for (const cart of this.carts) if (this.crossedGate(cart,gate)) this.crossed.add(cart.id)
      if (this.crossed.size===this.carts.length) {
        this.checkpoint++
        this.crossed.clear()
      }
    } else {
      for (const cart of this.carts) {
        if (this.crossedGate(cart,this.track.finish)) this.finishers.add(cart.id)
        const delta=sub(cart.body.translation(),this.track.finish.p)
        const direction={x:Math.sin(this.track.finish.heading),y:0,z:Math.cos(this.track.finish.heading)}
        if (dot(direction,delta)<-0.85 || Math.abs(dot(cross(UP,direction),delta))>this.track.finish.width/2+0.2 || delta.y<-1.3) this.finishers.delete(cart.id)
      }
      if (this.finishers.size===this.carts.length) {
        this.phase='finished'
        return
      }
    }
    const falling=this.carts.some(cart=>{
      const p=cart.body.translation()
      if (p.y>cart.previous.y+0.025) return false
      const road=closestSample(this.track,p)
      return p.y<road.p.y-7.5
    })
    this.fallTime=falling?this.fallTime+DT:0
    if (this.fallTime>0.27) this.reset()
  }

  reset() {
    if (this.phase!=='racing') return
    this.resets++
    this.epoch++
    this.fallTime=0
    this.finishers.clear()
    this.crossed.clear()
    if (this.track.platform && this.platform) {
      const gate=this.track.gates[this.checkpoint-1]
      const dock=this.track.platform.b
      this.device.platform=gate && gate.p.z>dock.z ? 1 : 0
      this.device.mode=this.device.platform===1?'landed':'waiting'
      this.deviceTimer=0
      const position=this.platformPosition(this.device.platform)
      this.platform.setTranslation(position,true)
      this.platform.setNextKinematicTranslation(position)
      this.setPlatformRail(this.device.platform===0)
    }
    if(this.tower){
      const section=Math.max(this.checkpoint*10,this.tower.practice)
      this.tower.reset(section)
      this.buildVehicles(entry(section))
      return
    }
    this.buildVehicles(this.track.gates[this.checkpoint-1]??this.track.start)
  }

  snapshot(): Snapshot {
    const carts: CartState[]=this.carts.map(cart=>({
      id:cart.id,p:cart.body.translation(),q:cart.body.rotation(),v:cart.body.linvel(),steer:cart.steer,
      lean:cart.lean,wheels:[...cart.wheels],grounded:cart.grounded,tipped:cart.tipped,recoverSide:cart.tipped?this.recoveryAxis(cart.body,rotate(UP,cart.body.rotation())).side:0,impact:cart.impact,
    }))
    const chains: ChainState[]=this.chains.map((chain,i)=>{
      const points=[this.rearAnchor(this.carts[i]),...chain.bodies.map(body=>body.translation()),this.rearAnchor(this.carts[i+1])]
      const lengths=points.slice(1).map((p,j)=>magnitude(sub(p,points[j])))
      const straight=magnitude(sub(points.at(-1)!,points[0]))
      const taut=lengths.filter(length=>length>LINK_LIMIT*0.955).length/lengths.length
      const demand=clamp((straight-CART_SPACING)/(CHAIN_LENGTH-CART_SPACING),0,1)*0.62 + taut*0.55
      chain.tension+=(clamp(demand,0,1)-chain.tension)*0.4
      chain.contact=chain.bodies.some(body=>{
        let touching=false
        const collider=body.collider(0)
        this.world.contactPairsWith(collider,other=>{if (this.ground.has(other.handle)) touching=true})
        return touching
      })
      return {points,tension:chain.tension,contact:chain.contact}
    })
    return {
      run:this.run,seq:++this.seq,epoch:this.epoch,phase:this.phase,time:this.time,countdown:this.countdown,
      tower:this.tower?.snapshot(),checkpoint:this.checkpoint,resets:this.resets,finish:this.tower?.parked.size??this.finishers.size,carts,chains,device:{...this.device},
    }
  }

  dispose() { this.world.free() }
}
