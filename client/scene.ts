import {TabletProbe} from './tabletProbe'
import {coarsePointer} from './input'
import {makeTowerWorld} from './towerWorld'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { across, buildTrack, closestSample, sampleAtDistance, SURFACES, type Course, type Gate, type Prop, type Surface, type Track } from '../shared/courses'
import { CART_REAR_HOOK, CHAIN_SEGMENTS, clamp, lerp, magnitude, type CartState, type DeviceState, type Player, type Snapshot, type Vec } from '../shared/model'

export type Graphics = 'high' | 'balanced' | 'low'
const up=new T.Vector3(0,1,0)
const box=new T.BoxGeometry(1,1,1)
const ball=new T.IcosahedronGeometry(1,1)
const smoothSphere=new T.SphereGeometry(1,20,14)
const shadowPlane=new T.PlaneGeometry(2.32,3.56)
shadowPlane.rotateX(-Math.PI/2)
const tireCylinder=new T.CylinderGeometry(0.5,0.5,1,20)
const pole=new T.CylinderGeometry(0.5,0.5,1,10)
const ring=new T.TorusGeometry(0.115,0.024,5,10)
const rod=new T.CylinderGeometry(1,1,1,7)
const solid=(color:T.ColorRepresentation, metalness=0, roughness=0.76)=>new T.MeshStandardMaterial({color,metalness,roughness})
const glow=(color:T.ColorRepresentation)=>new T.MeshBasicMaterial({color})
const steel=solid(0xa6bbc0,0.46,0.37)
const darkSteel=solid(0x39454e,0.36,0.59)
const rubber=solid(0x151d25)
const white=solid(0xe7ede1)
const black=solid(0x111822)
const temp=new T.Object3D()
const vector=(p:Vec)=>new T.Vector3(p.x,p.y,p.z)
const shadowState=(mesh:T.Mesh)=>{mesh.castShadow=true;mesh.receiveShadow=true;return mesh}

function block(root:T.Object3D,p:Vec,size:Vec,mat:T.Material,yaw=0,geometry:T.BufferGeometry=box) {
  const mesh=shadowState(new T.Mesh(geometry,mat))
  mesh.position.copy(p);mesh.scale.copy(size);mesh.rotation.y=yaw;root.add(mesh)
  return mesh
}
function tube(root:T.Object3D, a:Vec,b:Vec,radius:number,mat:T.Material) {
  const diff=vector(b).sub(a)
  const bar=new T.Mesh(rod,mat)
  bar.position.copy(vector(a).addScaledVector(diff,0.5))
  bar.scale.set(radius,diff.length(),radius)
  bar.quaternion.setFromUnitVectors(up,diff.normalize())
  root.add(bar)
  return bar
}
type BatchItem={p:Vec;size:Vec;yaw:number;color?:T.ColorRepresentation}
class Batch {
  readonly items:BatchItem[]=[]
  add(p:Vec,size:Vec,yaw=0,color?:T.ColorRepresentation) {this.items.push({p,size,yaw,color})}
  place(root:T.Object3D,material:T.Material,geometry:T.BufferGeometry=box,cast=false) {
    if (!this.items.length) return
    const object=new T.InstancedMesh(geometry,material,this.items.length)
    this.items.forEach(({p,size,yaw,color},i)=>{
      temp.position.copy(p);temp.scale.copy(size);temp.rotation.set(0,yaw,0);temp.updateMatrix()
      object.setMatrixAt(i,temp.matrix)
      if (color!==undefined) object.setColorAt(i,new T.Color(color))
    })
    object.castShadow=cast;object.receiveShadow=true
    root.add(object)
  }
}

function seeded(seed:number) {
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}

function billboard(text:string,accent:number,width=7) {
  const canvas=document.createElement('canvas')
  canvas.width=640;canvas.height=144
  const ctx=canvas.getContext('2d')!
  const hex='#'+accent.toString(16).padStart(6,'0')
  ctx.fillStyle='#101921';ctx.fillRect(0,0,640,144)
  ctx.fillStyle=hex;ctx.fillRect(0,0,640,10);ctx.fillRect(0,134,640,10)
  ctx.fillStyle=hex;ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='800 59px "Pretendard", sans-serif';ctx.fillText(text,320,76,610)
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace
  const sign=new T.Mesh(new T.PlaneGeometry(width,width*144/640),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}))
  return sign
}
function gateDecoration(scene:T.Scene,gate:Gate,label:string,accent:number,finish=false) {
  const bright=glow(accent), main=solid(0x273840,0.30)
  const width=gate.width-0.95
  for (const side of [-1,1]) {
    const base=across(gate.p,gate.heading,side*width/2,2.06)
    block(scene,base,{x:0.35,y:4.15,z:0.45},main,gate.heading)
    block(scene,across(base,gate.heading,-side*0.21),{x:0.065,y:3.8,z:0.48},bright,gate.heading)
  }
  block(scene,across(gate.p,gate.heading,0,4.18),{x:width+0.33,y:0.26,z:0.35},main,gate.heading)
  const sign=billboard(label,accent,Math.min(width-1,8.4));sign.rotation.y=gate.heading+Math.PI
  sign.position.copy(across(gate.p,gate.heading,0,4.61));scene.add(sign)
  const count=Math.round(width/0.72)
  for (let i=0;i<count;i++) for (let r=0;r<2;r++) {
    const p=across(gate.p,gate.heading,(i-(count-1)/2)*width/count,0.035)
    p.x+=(r-0.5)*Math.sin(gate.heading)*0.43
    p.z+=(r-0.5)*Math.cos(gate.heading)*0.43
    block(scene,p,{x:width/count+0.012,y:0.033,z:0.44},(i+r)%2?black:(finish?white:bright),gate.heading)
  }
}

function detailedProp(scene:T.Scene, p:Prop,course:Course) {
  const {kind,yaw,size}=p
  const loc=p.p
  const color=solid(course.look.accent)
  if (kind==='post') {
    block(scene,loc,size,solid(0xf2b74c,0.25),yaw,pole)
    for (const y of [-0.59,0.25]) block(scene,{...loc,y:loc.y+y},{x:size.x*1.03,y:0.18,z:size.z*1.03},black,yaw,pole)
    block(scene,{...loc,y:loc.y+size.y/2},{x:0.26,y:0.13,z:0.26},glow(0xffdf94),yaw,pole)
    return
  }
  const baseColor=kind==='container'?(loc.z%2>0.8?0x944f51:0x277180):kind==='stall'?0x774359:0x4f6871
  block(scene,loc,size,solid(baseColor,0.23),yaw)
  if (kind==='stall') {
    for (let i=0;i<8;i++) {
      const stripe=across(loc,yaw,0,size.y/2+0.14)
      stripe.x+=Math.sin(yaw)*(i-3.5)*size.z/8
      stripe.z+=Math.cos(yaw)*(i-3.5)*size.z/8
      const canopy=block(scene,stripe,{x:size.x+0.90,y:0.20,z:size.z/8+0.025},i%2?white:color,yaw)
      canopy.rotateZ(0.055)
    }
    for (const side of [-1,1]) block(scene,across(loc,yaw,side*size.x/2,size.y/2-0.22),{x:0.12,y:0.09,z:size.z*0.91},glow(0xffd996),yaw)
  } else if (kind==='container' || kind==='cooler') {
    for (const side of [-1,1]) for (let n=0;n<10;n++) {
      const rib=across(loc,yaw,side*(size.x/2+0.026))
      const offset=(n-4.5)*size.z/10
      rib.x+=Math.sin(yaw)*offset;rib.z+=Math.cos(yaw)*offset
      block(scene,rib,{x:0.09,y:size.y*0.88,z:0.095},darkSteel,yaw)
    }
    if (kind==='cooler') for (const side of [-1,1]) {
      const vent=across(loc,yaw,side*0.78,size.y/2+0.10)
      block(scene,vent,{x:1.15,y:0.18,z:1.15},black,yaw,pole)
      block(scene,vent,{x:0.88,y:0.24,z:0.88},steel,yaw,pole)
    }
  } else {
    block(scene,across(loc,yaw,0,size.y/2+0.55),{x:size.x*0.66,y:1.1,z:size.z*0.64},darkSteel,yaw)
    block(scene,across(loc,yaw,0,size.y/2+1.15),{x:0.95,y:0.22,z:0.95},glow(0xffa553),yaw)
  }
}

function worldDecorations(scene:T.Scene,course:Course,track:Track) {
  const random=seeded(26+course.level)
  const groundY=Math.min(...course.nodes.map(n=>n[1]))-(course.id==='rooftop'?55:course.id==='harbor'?5.5:18)
  const accent=course.look.accent
  const worldFloor=new T.Mesh(new T.PlaneGeometry(3400,3400),solid(course.look.land,course.id==='harbor'?0.45:0))
  worldFloor.rotation.x=-Math.PI/2;worldFloor.position.set(25,groundY,580);worldFloor.receiveShadow=true
  scene.add(worldFloor)
  const rails=new Batch(), railTops=new Batch(), ledges=new Batch(), lines=new Batch(), marks=new Batch()
  const brackets=new Batch(), reflectors=new Batch(), barrierBands=new Batch(), seams=new Batch()
  const supports=new Batch(), buildings=new Batch(), windows=new Batch(), lamps=new Batch(), lampLights=new Batch(), underDeck=new Batch(), parking=new Batch()
  const railColor=new T.Color(course.look.land).lerp(new T.Color(0xa8b2ae),0.64)
  for (const [index,p] of track.props.entries()) {
    if (p.kind==='rail') {
      rails.add(p.p,p.size,p.yaw,railColor)
      railTops.add({...p.p,y:p.p.y+p.size.y/2-0.055},{x:p.size.x+0.065,y:0.11,z:p.size.z},p.yaw,0xc7cacc)
      barrierBands.add({...p.p,y:p.p.y+0.10},{x:p.size.x+0.04,y:0.17,z:p.size.z},p.yaw,accent)
      if (index%3!==2) brackets.add({...p.p,y:p.p.y-0.07},{x:p.size.x+0.075,y:p.size.y-0.18,z:0.14},p.yaw,0x515c67)
      if (index%6<2) reflectors.add({...p.p,y:p.p.y+0.34},{x:p.size.x+0.052,y:0.095,z:0.24},p.yaw,0xffda9e)
    } else if (p.kind==='ledge') ledges.add(p.p,p.size,p.yaw,0xcf934f)
    else detailedProp(scene,p,course)
  }
  const shape=new T.Shape()
  shape.moveTo(0.64,0.55);shape.lineTo(0,-0.76);shape.lineTo(-0.64,0.55)
  shape.lineTo(0,0.1);shape.closePath()
  const arrowGeometry=new T.ShapeGeometry(shape)
  arrowGeometry.rotateX(-Math.PI/2)
  for (let d=4;d<track.distance-3;d+=5.35) {
    const s=sampleAtDistance(track,d)
    if (s.zone.gap) continue
    if (course.id==='delivery' && (s.segment===0 || s.segment===1 || s.segment===9)) {
      const loading=s.segment===9
      for (const side of [-1,1]) {
        const color=loading?0xf2c378:0xc1d4d5
        parking.add(across(s.p,s.heading,side*s.width*0.37,0.067),{x:2.55,y:0.027,z:0.09},s.heading,color)
        if (Math.floor(d/5.35)%2===0) parking.add(across(s.p,s.heading,side*s.width*0.30,0.068),{x:0.13,y:0.029,z:2.4},s.heading,color)
      }
    }
    if (s.bank===0 && !s.zone.belt && Math.floor(d/5.35)%4===0) {
      seams.add({...s.p,y:s.p.y+0.026},{x:s.width*0.94,y:0.013,z:0.045},s.heading,0x293340)
    }
    for (const side of [-1,1]) {
      lines.add(across(s.p,s.heading,side*s.width*0.36,0.065+s.bank*0.52),{x:0.080,y:0.028,z:4.8},s.heading,0xcee2db)
    }
    if (s.zone.belt && s.d%2<1) {
      for (const side of [-1,0,1]) {
        marks.add(across(s.p,s.heading,side*s.width*0.19,0.09),{x:1.2,y:1,z:1.6},s.heading-Math.sign(s.zone.belt)*Math.PI/2,0xf9be63)
      }
    } else if (Math.floor(d/5.35)%3===0) {
      marks.add({...s.p,y:s.p.y+0.070},{x:1.1,y:1,z:1.75},s.heading,accent)
    }
    if (Math.floor(d/5.35)%5!==0) continue
    if (s.p.y-groundY>6) supports.add({x:s.p.x,y:(s.p.y+groundY)/2-0.67,z:s.p.z},{x:s.width*0.58,y:s.p.y-groundY-1.25,z:5.1},s.heading,0x3d4856)
    const side=Math.floor(d/5.35)%2===0?-1:1
    const base=across(s.p,s.heading,side*(s.width/2+0.82),0)
    lamps.add({...base,y:base.y+2.9},{x:0.17,y:5.8,z:0.17},s.heading,0x303944)
    const cap=across(base,s.heading,-side*0.51,5.78)
    lamps.add(cap,{x:1.23,y:0.23,z:0.34},s.heading,0x35444f)
    lampLights.add({...cap,y:cap.y-0.14},{x:1.10,y:0.075,z:0.26},s.heading,course.id==='quarry'?0xffc96f:accent)
  }

  for (let i=1;i<track.samples.length;i++) {
    const a=track.samples[i-1],b=track.samples[i]
    if (b.zone.gap || (a.zone.gap && a.segment===b.segment)) continue
    const w=(a.width+b.width)/2
    const gap=Math.hypot(b.p.x-a.p.x,b.p.z-a.p.z)
    underDeck.add({x:(a.p.x+b.p.x)/2,y:Math.min(a.p.y,b.p.y)-0.48,z:(a.p.z+b.p.z)/2},
      {x:w-0.31,y:0.88,z:gap+0.25},Math.atan2(b.p.x-a.p.x,b.p.z-a.p.z),course.look.land)
  }

  for (let i=0;i<track.samples.length;i+=7) {
    const s=track.samples[i]
    if (s.zone.gap) continue
    for (const side of [-1,1]) {
      const offset=s.width/2+15+random()*32
      const point=across(s.p,s.heading,side*offset)
      const near=closestSample(track,point)
      if (Math.hypot(point.x-near.p.x,point.z-near.p.z)<near.width/2+9) continue
      const width=8+random()*20, depth=10+random()*21
      const isHill=course.id==='quarry'
      const isMarket=course.id==='market'
      const isWater=course.id==='waterpark'||course.id==='harbor'
      if (isWater && i%3===0) continue
      const top=(isHill?s.p.y+(random()-0.73)*31: isMarket?s.p.y+(random()-0.58)*17:isWater?s.p.y-1:s.p.y+(random()-0.58)*41)
      const height=Math.max(6,top-groundY)
      const pos={...point,y:groundY+height/2}
      const baseColor=new T.Color(course.look.land).lerp(new T.Color(isHill?0xaf7b63:0x696d90),0.12+random()*0.48)
      buildings.add(pos,{x:width,y:height,z:depth},isHill?random()*2:0,baseColor)
      if (isHill || isWater) continue
      const front=pos.z-depth/2-0.04
      for (let y=Math.max(groundY+4,top-34);y<top-2;y+=3.1) {
        for (let x=pos.x-width/2+2;x<pos.x+width/2-1;x+=2.8) {
          if (random()<0.52) windows.add({x,y,z:front},{x:0.82,y:0.93,z:0.068},0,random()<0.24?0xe6ad73:0x729cb0)
        }
      }
    }
  }

  const mat=solid(0xffffff,0.12)
  rails.place(scene,mat,box,true);railTops.place(scene,mat)
  brackets.place(scene,mat);barrierBands.place(scene,mat);reflectors.place(scene,glow(0xffffff));seams.place(scene,mat)
  bendSigns(scene,track,course)
  ledges.place(scene,mat);lines.place(scene,mat);marks.place(scene,glow(0xffffff),arrowGeometry)
  supports.place(scene,mat);underDeck.place(scene,mat);parking.place(scene,mat);buildings.place(scene,mat);windows.place(scene,glow(0xffffff))
  lamps.place(scene,mat);lampLights.place(scene,glow(0xffffff))
  if (course.id==='delivery') {
    parkingCanopy(scene,track)
    for (const d of [29,102,270,427]) {
      const s=sampleAtDistance(track,d)
      for (const side of [-1,1]) {
        const p=across(s.p,s.heading,side*(s.width/2+4.5),1.12)
        block(scene,p,{x:5,y:2.5,z:10},solid(0x313c50),s.heading)
        block(scene,across(p,s.heading,-side*2.54,0.3),{x:0.12,y:0.19,z:8},glow(0xa7ffe7),s.heading)
      }
    }
  }
  if (course.id==='market') {
    const lanterns=new Batch(), cages=new Batch(), posts=new Batch()
    for (const row of track.samples.filter(s=>s.segment===4 || s.segment===5).filter((_,i)=>i%7===1)) {
      for (const side of [-1,1]) posts.add(across(row.p,row.heading,side*(row.width/2+0.4),3.75),{x:0.14,y:7.5,z:0.14},row.heading,0x60475a)
      for (let i=0;i<12;i++) {
        const t=i/11
        const p=across(row.p,row.heading,(t-0.5)*row.width,7.25-Math.sin(t*Math.PI)*1.24)
        lanterns.add(p,{x:0.54,y:0.61,z:0.54},row.heading,i%3===0?0xffb279:0xf8879a)
        cages.add({...p,y:p.y+0.32},{x:0.32,y:0.09,z:0.32},row.heading,0xa45768)
      }
    }
    lanterns.place(scene,glow(0xffffff),ball);cages.place(scene,mat,pole);posts.place(scene,mat)
  }
  if (course.id==='harbor') {
    for (const [n,heading] of [[0.47,0.08],[0.64,0.4],[0.76,-0.08]]) {
      const row=sampleAtDistance(track,track.distance*n)
      const base=across(row.p,row.heading,-row.width/2-18)
      const crane=new T.Group();crane.position.copy(base);crane.rotation.y=heading;scene.add(crane)
      const frames=solid(0x465c63,0.46), paint=solid(0xc88b58)
      for (const side of [-1,1]) {
        block(crane,{x:side*4,y:10,z:0},{x:1.6,y:22,z:2.1},frames)
        tube(crane,{x:side*4,y:21,z:0},{x:0,y:27,z:0},0.34,paint)
      }
      block(crane,{x:0,y:22,z:0},{x:10.5,y:1.7,z:2.2},paint)
      block(crane,{x:9,y:27,z:0},{x:27,y:0.9,z:1.0},paint)
      tube(crane,{x:0,y:22,z:0},{x:22,y:27,z:0},0.20,frames)
      for (const x of [3,11,20]) block(crane,{x,y:26.4,z:0},{x:0.58,y:0.22,z:0.47},glow(0xffd491))
    }
  }
  if (course.id==='waterpark') {
    const slide=sampleAtDistance(track,track.distance*0.50)
    for (let i=0;i<5;i++) {
      const p=across(slide.p,slide.heading,-slide.width-8-i*3,7+i*0.8)
      block(scene,p,{x:1.5,y:21,z:1.5},solid(i%2?0xe49068:0x70bfbb),slide.heading,pole)
    }
  }
  if (course.id==='amusement') {
    const p=across(track.finish.p,track.finish.heading,-25,25)
    const wheel=new T.Group();wheel.position.copy(p);wheel.rotation.y=track.finish.heading+0.35;scene.add(wheel)
    const wheelRing=new T.Mesh(new T.TorusGeometry(21,0.22,8,56),glow(0xfbad79));wheel.add(wheelRing)
    const rim=new T.Mesh(new T.TorusGeometry(17,0.15,6,56),glow(0xae97e9));wheel.add(rim)
    for (let i=0;i<16;i++) {
      const angle=i*Math.PI/8, x=Math.cos(angle)*21,y=Math.sin(angle)*21
      tube(wheel,{x:0,y:0,z:0},{x,y,z:0},0.075,glow(i%2?0xffa05f:0xa0edd2))
      block(wheel,{x,y:y-1.5,z:0},{x:2.9,y:2,z:1.8},solid(i%2?0x775da2:0x5b9d96))
      block(wheel,{x,y:y-1.3,z:-0.94},{x:2.2,y:0.3,z:0.1},glow(0xffd28a))
    }
    tube(wheel,{x:0,y:0,z:0},{x:12,y:-27,z:4},0.45,steel)
    tube(wheel,{x:0,y:0,z:0},{x:-12,y:-27,z:4},0.45,steel)
  }
}

function bendSigns(scene:T.Scene,track:Track,course:Course) {
  const face=new Batch(), reflective=new Batch()
  const chevron=new T.Shape()
  chevron.moveTo(-0.20,0.29);chevron.lineTo(0.02,0.29);chevron.lineTo(0.32,0)
  chevron.lineTo(0.02,-0.29);chevron.lineTo(-0.20,-0.29);chevron.lineTo(0.09,0);chevron.closePath()
  const shape=new T.ShapeGeometry(chevron)
  for (let distance=48;distance<track.distance-12;distance+=5.4) {
    const row=sampleAtDistance(track,distance)
    if (row.zone.gap) continue
    const before=sampleAtDistance(track,distance-6),next=sampleAtDistance(track,distance+9)
    const turn=Math.atan2(Math.sin(next.heading-before.heading),Math.cos(next.heading-before.heading))
    if (Math.abs(turn)<0.115) continue
    const outside=-Math.sign(turn)
    const hasRail=row.zone.rail==='both'||row.zone.rail===(outside===1?'right':'left')
    const side=outside*(row.width/2+(hasRail?-0.46:0.42))
    const yaw=row.heading-outside*3*Math.PI/4
    const position=across(row.p,row.heading,side,row.bank+(hasRail?0.79:1.12))
    face.add(position,{x:1.54,y:0.77,z:0.055},yaw,0x23303c)
    for (const offset of [-0.46,0,0.46]) {
      const arrow=across(position,yaw,offset)
      arrow.x+=Math.sin(yaw)*0.055
      arrow.z+=Math.cos(yaw)*0.055
      reflective.add(arrow,{x:0.71,y:1,z:1},yaw+(outside===1?Math.PI:0),course.id==='delivery'?0xffce75:course.look.accent)
    }
  }
  face.place(scene,solid(0xffffff,0.22))
  // Double-sided arrows allow mirroring the same geometry for both turn directions.
  const paint=glow(0xffffff);paint.side=T.DoubleSide
  reflective.place(scene,paint,shape)
}

function parkingCanopy(scene:T.Scene,track:Track) {
  const deck=solid(0x606876,0.03), column=solid(0x8a929a), safety=solid(0xcf9e55)
  deck.emissive.setHex(0x29313c);deck.emissiveIntensity=0.18
  const fixtures=new Batch(), ribs=new Batch(), pillars=new Batch(), footing=new Batch(), trims=new Batch()
  const light=new Batch(), sidePanels=new Batch(), ceilingSeams=new Batch(), conduits=new Batch()
  const utility=solid(0x646f78,0.15)
  utility.emissive.setHex(0x28303a);utility.emissiveIntensity=0.20
  for (let distance=28;distance<177;distance+=10.5) {
    const start=sampleAtDistance(track,distance-5.25),end=sampleAtDistance(track,distance+5.25)
    const row=sampleAtDistance(track,distance)
    const center=across(row.p,row.heading,0,7.55)
    const slab=block(scene,center,{x:row.width+3.4,y:0.60,z:11.08},deck,row.heading)
    slab.rotateX(Math.atan2(start.p.y-end.p.y,Math.hypot(start.p.x-end.p.x,start.p.z-end.p.z)))
    ribs.add({...center,y:center.y-0.28},{x:row.width+3.5,y:0.62,z:0.32},row.heading)
    for (const x of [-0.43,-0.14,0.14,0.43]) {
      ceilingSeams.add(across(row.p,row.heading,row.width*x,7.19),{x:0.06,y:0.085,z:3.8},row.heading)
    }
    for (const side of [-1,1]) {
      const x=side*(row.width/2+0.95)
      const base=across(row.p,row.heading,x,0)
      pillars.add({...base,y:base.y+3.65},{x:0.78,y:7.6,z:0.92},row.heading)
      footing.add({...base,y:base.y+0.60},{x:0.88,y:1.42,z:1.01},row.heading)
      sidePanels.add({...base,y:base.y+2.0},{x:0.26,y:4.4,z:7.6},row.heading,0x6f7983)
      if (side===1) trims.add({...base,y:base.y+2.69},{x:0.35,y:0.16,z:7.75},row.heading,0x83e1d0)
      const cable=across(row.p,row.heading,side*(row.width/2-0.15),6.25)
      conduits.add(cable,{x:0.12,y:0.12,z:7.7},row.heading)
      const lamp=across(row.p,row.heading,side*row.width*0.23,6.82)
      fixtures.add(lamp,{x:0.52,y:0.25,z:3.45},row.heading)
      light.add({...lamp,y:lamp.y-0.155},{x:0.40,y:0.061,z:3.32},row.heading,0xd8fff4)
    }
  }
  pillars.place(scene,column);footing.place(scene,safety)
  sidePanels.place(scene,solid(0xffffff));trims.place(scene,glow(0xffffff))
  ribs.place(scene,column)
  fixtures.place(scene,darkSteel)
  ceilingSeams.place(scene,utility);conduits.place(scene,utility)
  light.place(scene,glow(0xffffff))
}

function surfaceTexture(surface:Surface) {
  const size=256, canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d')!, random=seeded(32137)
  const colors=ctx.createImageData(size,size)
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const cloud=Math.cos(x*Math.PI/64)*Math.sin(y*Math.PI/128)*11+Math.cos((x+y)*Math.PI/32)*6
    const grain=(random()-0.5)*(surface==='gravel'?63:30)
    const brightness=221+cloud+grain-(random()<0.043?34:0)
    const i=(y*size+x)*4
    colors.data.set([brightness,brightness,brightness,255],i)
  }
  ctx.putImageData(colors,0,0)
  if (surface==='belt') {
    for (let y=0;y<size;y+=32) {
      ctx.fillStyle='rgba(15,20,26,.36)';ctx.fillRect(0,y,size,3)
      ctx.fillStyle='rgba(255,255,255,.20)';ctx.fillRect(0,y+4,size,1)
      for (let x=8;x<size;x+=16) {
        ctx.fillStyle='rgba(30,31,39,.26)';ctx.fillRect(x,y+9,7,14)
      }
    }
  } else {
    const count=surface==='gravel'?920:380
    for (let i=0;i<count;i++) {
      const x=random()*size,y=random()*size
      const radius=(0.32+random()*1.8)*(surface==='gravel'?2.0:0.91)
      ctx.fillStyle=i%2?'rgba(34,35,37,.24)':'rgba(255,255,255,.22)'
      ctx.beginPath();ctx.ellipse(x,y,radius,radius*(0.35+random()*0.65),random()*Math.PI,0,Math.PI*2);ctx.fill()
    }
    if (surface==='wet') {
      for (let i=0;i<10;i++) {
        ctx.fillStyle=i%2?'rgba(245,255,255,.08)':'rgba(23,35,47,.13)'
        ctx.beginPath();ctx.ellipse(35+random()*185,16+random()*220,9+random()*31,1.5+random()*3,0.19,0,Math.PI*2);ctx.fill()
      }
    }
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.wrapS=T.RepeatWrapping;texture.wrapT=T.RepeatWrapping
  texture.anisotropy=4
  return texture
}

function makeWorld(course:Course) {
  const scene=new T.Scene(), track=buildTrack(course)
  scene.background=new T.Color(course.look.sky)
  scene.fog=new T.FogExp2(course.look.fog,course.id==='quarry'?0.0035:0.005)
  const ambient=new T.HemisphereLight(course.look.light,course.look.land,1.8)
  scene.add(ambient)
  const sun=new T.DirectionalLight(course.look.light,2.85)
  sun.position.set(-18,35,-21);sun.target.position.set(0,0,0)
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.camera.left=-20;sun.shadow.camera.right=20;sun.shadow.camera.top=20;sun.shadow.camera.bottom=-20
  sun.shadow.camera.far=95;sun.shadow.normalBias=0.032
  const rim=new T.DirectionalLight(0x9ecaff,0.65)
  rim.position.set(30,12,40)
  scene.add(sun,sun.target,rim)
  const roadMeshes:T.Mesh[]=[]
  const roadTextures=new Map<Surface,T.Texture>()
  for (const terrain of track.terrains) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(terrain.vertices,3))
    geo.setIndex(new T.BufferAttribute(terrain.indices,1))
    const uv=new Float32Array(terrain.vertices.length/3*2)
    for (let i=0;i<terrain.vertices.length/3;i++) {
      uv[i*2]=terrain.vertices[i*3]/5.1
      uv[i*2+1]=terrain.vertices[i*3+2]/5.1
    }
    geo.setAttribute('uv',new T.BufferAttribute(uv,2))
    geo.computeVertexNormals()
    let base=SURFACES[terrain.surface].color
    if (terrain.surface==='dry') {
      if (course.id==='quarry') base=0x6a5b54
      if (course.id==='market') base=0x534356
      if (course.id==='amusement') base=0x60536c
    }
    if (terrain.zone.jump) base=0xe49b65
    const material=solid(base,terrain.surface==='wet'?0.36:0.13,terrain.surface==='wet'?0.27:0.85)
    if (!roadTextures.has(terrain.surface)) roadTextures.set(terrain.surface,surfaceTexture(terrain.surface))
    material.side=T.DoubleSide;material.map=roadTextures.get(terrain.surface)!
    material.bumpMap=material.map;material.bumpScale=terrain.surface==='wet'?0.012:0.035
    const mesh=new T.Mesh(geo,material);mesh.receiveShadow=true;scene.add(mesh);roadMeshes.push(mesh)
  }
  worldDecorations(scene,course,track)
  gateDecoration(scene,track.start,'START',course.look.accent)
  track.gates.forEach((gate,index)=>gateDecoration(scene,gate,`CHECKPOINT 0${index+1}`,course.look.accent))
  gateDecoration(scene,track.finish,'FINISH',course.look.accent,true)

  const wind:T.Mesh[]=[]
  if (course.id==='rooftop') {
    for (const d of [0.33,0.45,0.52]) {
      const s=sampleAtDistance(track,track.distance*d)
      const p=across(s.p,s.heading,-s.width/2-0.38,3.45)
      block(scene,{...p,y:p.y-1.65},{x:0.12,y:3.45,z:0.12},steel)
      const sock=new T.Mesh(new T.ConeGeometry(0.29,1.55,12,1,true),new T.MeshStandardMaterial({color:0xffa888,side:T.DoubleSide}))
      sock.position.copy(p);sock.rotation.z=-Math.PI/2;scene.add(sock);wind.push(sock)
    }
  }

  const deck=track.platform
  const platform=new T.Group()
  const railMaterial=solid(0xeda65c)
  const endRail=new T.Group();platform.add(endRail);scene.add(platform)
  const beacon=new T.Mesh(ball,glow(0xffb065))
  if (deck) {
    block(platform,{x:0,y:0,z:0},{x:deck.width,y:0.64,z:deck.length},solid(0x527478,0.35))
    for (const side of [-1,1]) {
      block(platform,{x:side*(deck.width/2-0.14),y:0.62,z:0},{x:0.36,y:1.17,z:deck.length},railMaterial)
      block(platform,{x:side*(deck.width/2-0.40),y:0.36,z:0},{x:0.15,y:0.055,z:deck.length},glow(0x6fffe1))
    }
    for (let z=-10;z<=11;z+=1.45) block(platform,{x:0,y:0.341,z},{x:deck.width-0.70,y:0.035,z:0.09},darkSteel)
    block(endRail,{x:0,y:0.63,z:deck.length/2-0.15},{x:deck.width,y:1.06,z:0.32},railMaterial)
    beacon.position.set(deck.width/2-0.28,1.48,deck.length/2-0.5);beacon.scale.setScalar(0.22);platform.add(beacon)
    const sign=billboard('WAIT FOR TEAM',0xffc778,5.1);sign.position.set(0,1.12,deck.length/2-0.33);sign.rotation.y=Math.PI
    endRail.add(sign)
  }
  const paper=new T.InstancedMesh(new T.PlaneGeometry(0.29,0.19),new T.MeshBasicMaterial({color:0xe2e0d4,side:T.DoubleSide}),64)
  paper.visible=false
  if (course.id==='rooftop') {paper.frustumCulled=false;scene.add(paper)}
  const beltIndicators:T.Mesh[]=[]
  if (course.id==='sorting') {
    for (const zone of course.zones.filter(z=>z.belt)) {
      const segment=track.samples.filter(s=>s.segment===zone.from)
      for (let i=3;i<segment.length;i+=3) {
        const s=segment[i]
        for (const side of [-1,1]) {
          const lamp=block(scene,across(s.p,s.heading,side*s.width*0.285,0.117),{x:0.22,y:0.08,z:0.44},glow(zone.belt!>0?0xf6be6d:0xa2d9f8),s.heading)
          lamp.userData.origin=lamp.position.clone();lamp.userData.speed=zone.belt
          beltIndicators.push(lamp)
        }
      }
    }
  }
  function devices(device:DeviceState,time:number,graphics:Graphics='balanced',cart?:CartState) {
    if (deck) {
      const offset=deck.length*(0.5-device.platform)
      platform.position.lerpVectors(vector(deck.a),vector(deck.b),device.platform)
      platform.position.add(new T.Vector3(Math.sin(deck.yaw)*offset,-0.32,Math.cos(deck.yaw)*offset))
      platform.rotation.y=deck.yaw
      endRail.visible=device.mode!=='landed'
      beacon.visible=device.mode!=='warning' || Math.floor(time*5)%2===0
    }
    wind.forEach((sock,i)=>{
      sock.rotation.z=-1.37-Math.sin(time*2.6+i)*0.19
      sock.rotation.x=Math.sin(time*1.8+i)*0.28
    })
    if (course.id==='rooftop') {
      const z=cart?.p.z??520
      paper.visible=graphics!=='low' && z>380 && z<680
      if (paper.visible) {
        paper.count=graphics==='high'?64:24
        for (let i=0;i<paper.count;i++) {
          const cycle=(time*(3+(i%5)*0.6)+i*2.38)%30
          const span=(i*17.43)%47-18
          const row=closestSample(track,{x:34,y:59,z:clamp(z+span,406,642)})
          temp.position.set(row.p.x-15+cycle,row.p.y+0.36+(i%6)*0.25+Math.sin(time*1.9+i)*0.21,row.p.z)
          temp.scale.setScalar(0.47+(i%7)*0.088)
          temp.rotation.set(time*1.3+i,0.6*i,time*0.8-i);temp.updateMatrix()
          paper.setMatrixAt(i,temp.matrix)
        }
        paper.instanceMatrix.needsUpdate=true
      }
    }
    beltIndicators.forEach((lamp,i)=>{
      const origin=lamp.userData.origin as T.Vector3
      lamp.position.copy(origin)
      lamp.position.x+=((time*lamp.userData.speed+i*0.23)%2)
    })
  }
  devices({platform:0,mode:'waiting'},0)
  return {scene,track,sun,roadMeshes,devices}
}

// Keep each animated pivot independent while drawing its rigid pieces together.
const mobileSphere=new T.SphereGeometry(1,10,7)
const mobileLink=new T.TorusGeometry(0.115,0.024,4,7)
function simplifyCart(groups:T.Group[],mouth:T.Mesh,cursor:T.Mesh) {
  const paint=new T.MeshLambertMaterial({vertexColors:true})
  for (const group of groups) {
    const parts=group.children.filter((m):m is T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>=>
      m instanceof T.Mesh && !(m instanceof T.InstancedMesh) && m!==mouth && m!==cursor &&
      m.material instanceof T.MeshStandardMaterial)
    if (parts.length<2) continue
    const pieces=parts.map(m=>{
      m.updateMatrix()
      const geo=(m.geometry===smoothSphere?mobileSphere:m.geometry).clone().applyMatrix4(m.matrix)
      const colors=new Float32Array(geo.attributes.position.count*3)
      for (let i=0;i<colors.length;i+=3) m.material.color.toArray(colors,i)
      geo.setAttribute('color',new T.BufferAttribute(colors,3))
      return geo
    })
    const merged=mergeGeometries(pieces)
    pieces.forEach(g=>g.dispose())
    if (!merged) continue
    group.remove(...parts)
    group.add(shadowState(new T.Mesh(merged,paint)))
  }
}

function cartModel(color:string,compact=false) {
  const root=new T.Group()
  const accent=solid(color,0.12)
  const sides=[-1,1]
  const front=0.76, back=-0.64
  for (const side of sides) {
    tube(root,{x:side*0.47,y:-0.20,z:-0.85},{x:side*0.49,y:-0.20,z:0.91},0.045,darkSteel)
    for (const y of [0.03,0.22,0.40,0.58]) {
      const factor=(y-0.03)/0.55
      const sideWidth=0.43+factor*0.12
      const a={x:side*sideWidth,y,z:back-factor*0.12}
      const b={x:side*sideWidth,y,z:front+factor*0.04}
      tube(root,a,b,y>0.54?0.032:0.016,steel)
      if (side===-1) tube(root,{...a,x:-sideWidth},{...a,x:sideWidth},y>0.54?0.030:0.017,steel)
      if (side===1) tube(root,{...b,x:-sideWidth},{...b,x:sideWidth},y>0.54?0.030:0.016,steel)
    }
    for (let i=0;i<=9;i++) {
      const z=lerp(back,front,i/9)
      tube(root,{x:side*0.43,y:0.02,z},{x:side*0.55,y:0.58,z:z+(i/9-0.6)*0.12},0.018,steel)
    }
    for (let i=1;i<=6;i++) {
      const x=lerp(-0.46,0.46,i/7)
      tube(root,{x:x*0.85,y:0.02,z:side===1?front:back},{x,y:0.58,z:side===1?front+0.04:back-0.12},0.018,steel)
    }
    tube(root,{x:side*0.49,y:-0.19,z:-0.54},{x:side*0.57,y:0.64,z:-1.02},0.042,steel)
  }
  block(root,{x:0,y:0.018,z:0.055},{x:0.85,y:0.071,z:1.37},darkSteel)
  tube(root,{x:-0.63,y:0.64,z:-1.02},{x:0.63,y:0.64,z:-1.02},0.054,accent)
  tube(root,{x:-0.47,y:-0.19,z:0.91},{x:0.47,y:-0.19,z:0.91},0.041,accent)
  block(root,{x:0,y:0.38,z:0.82},{x:0.45,y:0.17,z:0.065},accent)
  tube(root,{x:-0.49,y:-0.20,z:-0.91},{x:0.49,y:-0.20,z:-0.91},0.048,darkSteel)
  block(root,{x:0,y:-0.29,z:-0.93},{x:0.32,y:0.19,z:0.14},steel)
  const hook=new T.Mesh(ring,steel)
  hook.position.copy(CART_REAR_HOOK);hook.rotation.y=Math.PI/2;hook.scale.setScalar(0.74);root.add(hook)
  // The basket bars share geometry and never move relative to the chassis.
  for (const material of [steel,darkSteel,accent]) {
    const bars=root.children.filter(o=>o instanceof T.Mesh && o.geometry===rod && o.material===material)
    if (bars.length<2) continue
    const batch=new T.InstancedMesh(rod,material,bars.length)
    bars.forEach((bar,i)=>{bar.updateMatrix();batch.setMatrixAt(i,bar.matrix)})
    root.remove(...bars)
    root.add(batch)
  }
  const wheels:T.Group[]=[]
  const tires:T.Group[]=[]
  for (const z of [0.70,-0.69]) for (const x of [-0.54,0.54]) {
    const fork=new T.Group(), tire=new T.Group()
    fork.position.set(x,-0.61,z);fork.add(tire);root.add(fork);wheels.push(fork);tires.push(tire)
    for (const side of sides) block(fork,{x:side*0.086,y:0.11,z:0},{x:0.031,y:0.26,z:0.12},steel)
    const wheel=block(tire,{x:0,y:0,z:0},{x:0.30,y:0.13,z:0.30},rubber,0,tireCylinder);wheel.rotation.z=Math.PI/2
    const treads=new T.InstancedMesh(box,rubber,10)
    for (let i=0;i<10;i++) {
      const angle=i*Math.PI/5
      temp.position.set(0,Math.cos(angle)*0.147,Math.sin(angle)*0.147)
      temp.rotation.set(angle,0,0)
      temp.scale.set(0.132,0.018,0.042)
      temp.updateMatrix()
      treads.setMatrixAt(i,temp.matrix)
    }
    tire.add(treads)
    for (const side of sides) {
      const rim=block(tire,{x:side*0.069,y:0,z:0},{x:0.173,y:0.020,z:0.173},steel,0,tireCylinder);rim.rotation.z=Math.PI/2
      block(tire,{x:side*0.083,y:0.049,z:0},{x:0.021,y:0.041,z:0.024},black)
    }
  }

  const rider=new T.Group();rider.position.set(0,0.24,-0.20);root.add(rider)
  const skin=solid(0xe3a178), pants=solid(0x243040), shoe=solid(0x172231)
  const helmet=solid(color,0.24,0.26), seam=solid(0x27363e), trim=solid(0xf4e4bb,0.12,0.52)
  const jacket=solid(new T.Color(color).multiplyScalar(0.46),0.05,0.9)
  const glass=solid(0x183c54,0.35,0.21)
  block(rider,{x:0,y:0.30,z:-0.095},{x:0.31,y:0.29,z:0.195},jacket,0,smoothSphere)
  block(rider,{x:0,y:0.535,z:-0.092},{x:0.15,y:0.09,z:0.15},seam,0,tireCylinder)
  block(rider,{x:0,y:0.36,z:-0.279},{x:0.36,y:0.32,z:0.115},seam)
  block(rider,{x:0,y:0.39,z:-0.346},{x:0.24,y:0.18,z:0.048},accent)
  block(rider,{x:0,y:0.39,z:-0.374},{x:0.14,y:0.028,z:0.011},trim)
  block(rider,{x:0,y:0.19,z:-0.321},{x:0.26,y:0.055,z:0.048},trim)
  const head=new T.Group();head.position.set(0,0.80,-0.10);rider.add(head)
  block(head,{x:0,y:-0.012,z:0.022},{x:0.215,y:0.205,z:0.207},skin,0,smoothSphere)
  block(head,{x:0,y:0.097,z:-0.056},{x:0.274,y:0.239,z:0.243},helmet,0,smoothSphere)
  block(head,{x:0,y:-0.038,z:-0.137},{x:0.235,y:0.183,z:0.172},helmet,0,smoothSphere)
  block(head,{x:0,y:0.109,z:-0.264},{x:0.086,y:0.088,z:0.031},trim,0,smoothSphere)
  block(head,{x:0,y:0.132,z:0.14},{x:0.25,y:0.071,z:0.207},helmet,0,smoothSphere)
  block(head,{x:0,y:0.044,z:0.178},{x:0.23,y:0.109,z:0.103},seam,0,smoothSphere)
  block(head,{x:0,y:0.046,z:0.20},{x:0.206,y:0.083,z:0.107},glass,0,smoothSphere)
  block(head,{x:0.045,y:0.078,z:0.294},{x:0.099,y:0.015,z:0.010},steel,0,smoothSphere)
  block(head,{x:0,y:-0.072,z:0.216},{x:0.046,y:0.045,z:0.046},skin,0,smoothSphere)
  const mouth=block(head,{x:0,y:-0.129,z:0.193},{x:0.055,y:0.035,z:0.018},black,0,smoothSphere)
  const legs:T.Group[]=[]
  for (const side of sides) {
    block(head,{x:side*0.246,y:0.011,z:-0.048},{x:0.057,y:0.104,z:0.102},seam,0,smoothSphere)
    block(head,{x:side*0.277,y:0.011,z:-0.048},{x:0.026,y:0.066,z:0.066},trim,0,smoothSphere)
    const leg=new T.Group();leg.position.set(side*0.112,0.07,0.03);rider.add(leg);legs.push(leg)
    tube(leg,{x:0,y:0,z:0},{x:side*0.045,y:0.13,z:0.30},0.108,pants)
    block(leg,{x:side*0.045,y:0.13,z:0.30},{x:0.101,y:0.11,z:0.114},pants,0,smoothSphere)
    tube(leg,{x:side*0.045,y:0.13,z:0.30},{x:side*0.045,y:-0.11,z:0.44},0.077,pants)
    block(leg,{x:side*0.045,y:-0.105,z:0.49},{x:0.098,y:0.077,z:0.147},shoe,0,smoothSphere)
    block(leg,{x:side*0.045,y:-0.159,z:0.50},{x:0.090,y:0.023,z:0.132},trim,0,smoothSphere)
    block(rider,{x:side*0.237,y:0.399,z:-0.105},{x:0.122,y:0.137,z:0.125},accent,0,smoothSphere)
    tube(rider,{x:side*0.21,y:0.40,z:-0.09},{x:side*0.37,y:0.20,z:0.13},0.093,jacket)
    tube(rider,{x:side*0.37,y:0.20,z:0.13},{x:side*0.48,y:0.30,z:0.33},0.077,accent)
    block(rider,{x:side*0.49,y:0.32,z:0.355},{x:0.065,y:0.069,z:0.092},seam,0,smoothSphere)
    block(rider,{x:side*0.481,y:0.363,z:0.353},{x:0.044,y:0.03,z:0.057},trim,0,smoothSphere)
  }
  const cursor=new T.Mesh(new T.ConeGeometry(0.13,0.23,3),glow(color))
  cursor.position.y=1.51;cursor.rotation.z=Math.PI;root.add(cursor)
  if (compact) simplifyCart([root,rider,head,...legs,...wheels,...tires],mouth,cursor)
  return {root,wheels,tires,rider,head,mouth,legs,cursor}
}
type Vehicle = ReturnType<typeof cartModel>

const metalLink=solid(0x8b9da7,0.54,0.37)
const tenseLink=solid(0xffcb80,0.41,0.47)
const strongLink=solid(0xff8c79,0.37,0.50)
function chainModel(compact=false) {
  const mesh=new T.InstancedMesh(compact?mobileLink:ring,metalLink,CHAIN_SEGMENTS*3)
  mesh.frustumCulled=false
  return mesh
}
function updateChain(mesh:T.InstancedMesh,points:Vec[],tension:number) {
  mesh.material=tension>0.76?strongLink:tension>0.44?tenseLink:metalLink
  let n=0
  const delta=new T.Vector3(),dir=new T.Vector3()
  for (let i=1;i<points.length;i++) {
    const a=points[i-1]
    delta.copy(points[i]).sub(a)
    const length=delta.length()
    dir.copy(delta).divideScalar(length||1)
    for (let j=0;j<3;j++) {
      temp.position.copy(a).addScaledVector(delta,(j+0.5)/3)
      temp.quaternion.setFromUnitVectors(up,dir)
      temp.rotateY((n%2)*Math.PI/2)
      temp.scale.set(0.53,Math.max(0.30,length*2.85),0.59)
      temp.updateMatrix();mesh.setMatrixAt(n++,temp.matrix)
    }
  }
  mesh.count=n;mesh.instanceMatrix.needsUpdate=true
}

function contactShadowMaterial() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')!
  const falloff=ctx.createRadialGradient(32,32,2,32,32,32)
  falloff.addColorStop(0,'rgba(10,15,21,.58)')
  falloff.addColorStop(0.45,'rgba(10,15,21,.36)')
  falloff.addColorStop(1,'rgba(10,15,21,0)')
  ctx.fillStyle=falloff;ctx.fillRect(0,0,64,64)
  return new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2})
}

type Frame = {state:Snapshot; t:number}
export class RaceView {
  readonly renderer:T.WebGLRenderer
  readonly camera=new T.PerspectiveCamera(64,1,0.08,460)
  private readonly world:ReturnType<typeof makeWorld>|ReturnType<typeof makeTowerWorld>
  private cameraRoll=0
  private readonly vehicles=new Map<string,Vehicle>()
  private readonly chains:T.InstancedMesh[]=[]
  private readonly links:T.Vector3[][]=[]
  private readonly velocities:T.Vector3[]=[]
  private readonly rotation=new T.Quaternion()
  private readonly velocity=new T.Vector3()
  private readonly hits:T.Intersection[]=[]
  private readonly obstacleRay=new T.Ray()
  private readonly obstacleBox=new T.Box3()
  private readonly hitPoint=new T.Vector3()
  private readonly shadows=new Map<string,T.Mesh>()
  private readonly shadowRay=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,2.2)
  private readonly buffer:Frame[]=[]
  private readonly clock=new T.Clock()
  private observer:ResizeObserver
  private animation=0
  private graphics:Graphics
  private resetCamera=true
  private ray=new T.Raycaster()
  private cameraFocus=new T.Vector3()
  private readonly playerId:string
  private readonly canvas:HTMLCanvasElement
  private readonly tabletProbe?:TabletProbe
  private readonly onFrame:(state:Snapshot,markers:{id:string;x:number;y:number;edge:boolean;angle:number}[])=>void
  private latest?:Snapshot
  private readonly collisionProps:Prop[]
  private aimTrack?:ReturnType<typeof closestSample>
  private readonly touchDevice=coarsePointer()||navigator.maxTouchPoints>0
  private resolutionScale=1
  private sampleTime=0
  private sampleFrames=0
  private localSteer=0
  setSteering(value:number) {this.localSteer=value}
  private qualityBounds={width:0,height:0}

  constructor(canvas:HTMLCanvasElement,course:Course,players:Player[],id:string,graphics:Graphics,
    onFrame:RaceView['onFrame'],probeLocal?:boolean) {
    this.canvas=canvas;this.playerId=id;this.graphics=graphics;this.onFrame=onFrame
    if(probeLocal!==undefined)this.tabletProbe=new TabletProbe(canvas,probeLocal)
    this.renderer=new T.WebGLRenderer({canvas,antialias:graphics!=='low' && !this.touchDevice,powerPreference:'high-performance'})
    this.renderer.outputColorSpace=T.SRGBColorSpace
    this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.22
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.world=course.id==='endless'?makeTowerWorld():makeWorld(course)
    this.collisionProps='nearby' in this.world?this.world.nearby:this.world.track.props
    const shadowMaterial=contactShadowMaterial()
    for (const player of players) {
      this.velocities.push(new T.Vector3())
      const shadow=new T.Mesh(shadowPlane,shadowMaterial)
      shadow.visible=false
      this.world.scene.add(shadow);this.shadows.set(player.id,shadow)
      const model=cartModel(player.color,this.touchDevice);this.vehicles.set(player.id,model);this.world.scene.add(model.root)
      model.root.visible=false
    }
    for (let i=1;i<players.length;i++) {
      this.links.push(Array.from({length:CHAIN_SEGMENTS+1},()=>new T.Vector3()))
      const chain=chainModel(this.touchDevice);chain.visible=false;this.chains.push(chain);this.world.scene.add(chain)
    }
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas)
    this.resize()
    this.animation=requestAnimationFrame(this.frame)
  }

  private resize() {
    const width=this.canvas.clientWidth,height=this.canvas.clientHeight
    if (!width||!height) return
    const ratio=this.graphics==='low'?Math.min(0.72,Math.sqrt(720000/(width*height))):this.graphics==='balanced'?Math.min(1.2,devicePixelRatio):Math.min(1.65,devicePixelRatio)
    const budget=this.graphics==='low'?520000:this.graphics==='balanced'?780000:1300000
    const mobileRatio=Math.min(ratio,Math.sqrt(budget/(width*height)))*this.resolutionScale
    this.renderer.setDrawingBufferSize(width,height,this.touchDevice?mobileRatio:ratio)
    const shadows=this.graphics==='high'
    this.renderer.shadowMap.enabled=shadows;this.world.sun.castShadow=shadows
    this.camera.far=this.graphics==='low'?220:460
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix()
    this.qualityBounds={width,height}
  }

  setGraphics(graphics:Graphics) {if (this.graphics!==graphics) {this.graphics=graphics;this.resolutionScale=1;this.resize()}}
  update(state:Snapshot) {
    if (this.latest && state.run===this.latest.run && state.seq<=this.latest.seq) return
    if (state.run!==this.latest?.run || state.epoch!==this.latest?.epoch) {
      this.buffer.length=0
      this.resetCamera=true
    }
    this.latest=state
    const now=performance.now(), prior=this.buffer.at(-1)
    let t=now
    if (prior && state.carts.length>1 && state.phase==='racing' && prior.state.phase==='racing') {
      // Space snapshots by simulation time even when packets arrive in bursts.
      const expected=prior.t+(state.time-prior.state.time)*1000
      if (Math.abs(expected-now)<100) t=Math.max(prior.t,lerp(expected,now,0.12))
      else this.buffer.length=0
    }
    this.buffer.push({state,t})
    if (this.buffer.length>12) this.buffer.shift()
  }

  private positionCart(model:Vehicle, a:CartState, b:CartState, f:number,dt:number,self:boolean) {
    model.root.visible=true
    model.root.position.copy(a.p).lerp(b.p,f)
    model.root.quaternion.copy(a.q).slerp(this.rotation.copy(b.q),f)
    const lean=lerp(a.lean,b.lean,f)
    model.rider.rotation.z=-lean*0.34
    model.head.rotation.z=-lean*0.17
    model.mouth.scale.y=0.025+Math.min(0.08,magnitude(b.v)*0.002+b.impact*0.06+(b.tipped?0.05:0))
    const velocity=this.velocity.copy(b.v).applyQuaternion(this.rotation.copy(model.root.quaternion).invert())
    model.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(performance.now()/108+i*Math.PI)*clamp(Math.abs(velocity.z)*0.027,0,0.30)})
    model.wheels.forEach((wheel,i)=>{
      wheel.position.y=-0.30-lerp(a.wheels[i],b.wheels[i],f)+0.15
      if (i<2) wheel.rotation.y=(self && this.latest?.phase==='racing'?this.localSteer:lerp(a.steer,b.steer,f))*0.43
      model.tires[i].rotation.x+=velocity.z*dt/0.15
    })
    model.cursor.visible=!self
  }

  private cameraCollision(target:T.Vector3,wanted:T.Vector3) {
    const offset=wanted.clone().sub(target), length=offset.length()
    let limit=length
    this.ray.set(target,offset.normalize());this.ray.far=length
    this.hits.length=0
    const roadHit=this.ray.intersectObjects(this.world.roadMeshes,false,this.hits)[0]
    if (roadHit) limit=Math.min(limit,Math.max(0.8,roadHit.distance-0.27))
    const inverse=this.rotation
    const ray=this.obstacleRay, bounds=this.obstacleBox, result=this.hitPoint
    for (const p of this.collisionProps) {
      if (Math.abs(p.p.x-target.x)>length+p.size.x/2+3 || Math.abs(p.p.z-target.z)>length+p.size.z/2+3) continue
      inverse.setFromAxisAngle(up,-p.yaw)
      ray.origin.copy(target).sub(p.p).applyQuaternion(inverse)
      ray.direction.copy(offset).applyQuaternion(inverse)
      bounds.min.set(-p.size.x/2-0.18,-p.size.y/2-0.16,-p.size.z/2-0.18)
      bounds.max.copy(bounds.min).negate()
      if (ray.intersectBox(bounds,result)) limit=Math.min(limit,Math.max(0.95,result.distanceTo(ray.origin)-0.24))
    }
    return target.clone().addScaledVector(offset,limit)
  }

  private follow(model:Vehicle,cart:CartState,dt:number) {
    const direction=new T.Vector3(0,0,1).applyQuaternion(model.root.quaternion)
    if (Math.abs(direction.x)+Math.abs(direction.z)<0.16 || cart.tipped) {
      this.aimTrack=closestSample(this.world.track,model.root.position)
      direction.set(Math.sin(this.aimTrack.heading),0,Math.cos(this.aimTrack.heading))
    }
    direction.y=0;direction.normalize()
    const speed=magnitude(cart.v)
    const base=model.root.position.clone().add(new T.Vector3(0,0.79,0))
    const focus=base.clone().addScaledVector(direction,1.45+Math.min(2.5,speed*0.17))
    const wanted=base.clone().addScaledVector(direction,-(4.65+Math.min(1.6,speed*0.11)))
    wanted.y+=2.6
    const safe=this.cameraCollision(base,wanted)
    const snap=this.resetCamera||this.camera.position.distanceTo(safe)>6
    const factor=snap?1:1-Math.exp(-dt*8.5)
    this.camera.position.lerp(safe,factor)
    this.camera.position.copy(this.cameraCollision(base,this.camera.position))
    this.cameraFocus.lerp(focus,snap?1:1-Math.exp(-dt*10))
    this.camera.lookAt(this.cameraFocus)
    if(this.cameraRoll)this.camera.rotateZ(-this.cameraRoll)
    this.camera.fov=lerp(this.camera.fov,61+Math.min(7,speed*0.54),factor)
    this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld()
    this.resetCamera=false
    if (this.graphics==='high') {
      this.world.sun.position.copy(base).add(new T.Vector3(-18,35,-21))
      this.world.sun.target.position.copy(base);this.world.sun.target.updateMatrixWorld()
    }
  }

  private frame=()=>{
    this.animation=requestAnimationFrame(this.frame)
    const frameSeconds=this.clock.getDelta()
    const dt=Math.min(frameSeconds,0.075)
    if (!this.latest || document.hidden) return
    // Adapt only the 3D canvas. HUD, controls and physics keep their resolution and timing.
    if (this.touchDevice && dt>0) {
      this.sampleFrames++
      this.sampleTime+=frameSeconds
      if (this.sampleTime>=2) {
        const fps=this.sampleFrames/this.sampleTime
        const next=clamp(this.resolutionScale+(fps<29?-0.1:fps>54?0.05:0),0.65,1)
        this.sampleFrames=0
        this.sampleTime=0
        if (next!==this.resolutionScale) {this.resolutionScale=next;this.resize()}
      }
    }
    const target=performance.now()-(this.latest.carts.length===1?0:24)
    while (this.buffer.length>2 && this.buffer[1].t<=target) this.buffer.shift()
    const first=this.buffer[0],second=this.buffer[1]??first
    const a=first.state,b=second.state
    const f=first===second || second.t<=first.t?1:clamp((target-first.t)/(second.t-first.t),0,1)
    // Brief visual coasting only. Never extrapolate across a reset, impact or finish.
    const coast=b.carts.length>1 && b.phase==='racing' && !b.carts.some(c=>c.impact>0.25 || c.tipped)
      ?clamp((target-second.t)/1000,0,0.045):0
    if('visit' in this.world){
      const focus=b.carts.find(c=>c.id===this.playerId)??b.carts[0]
      this.cameraRoll=this.world.visit(b,focus.p,this.graphics==='low'||this.touchDevice,dt,this.touchDevice && this.graphics==='low')
    }
    const velocities=this.velocities
    b.carts.forEach((cart,i)=>{
      const model=this.vehicles.get(cart.id)
      if (!model) return
      this.positionCart(model,a.carts[i]??cart,cart,f,dt,cart.id===this.playerId)
      if (coast) model.root.position.addScaledVector(velocities[i].copy(cart.v),coast)
      const shadow=this.shadows.get(cart.id)!
      this.shadowRay.ray.origin.copy(model.root.position)
      const drawShadow=cart.id===this.playerId || !(this.touchDevice && this.graphics==='low')
      this.hits.length=0
      const ground=drawShadow && cart.grounded>0 ? this.shadowRay.intersectObjects(this.world.roadMeshes,false,this.hits)[0] : undefined
      shadow.visible=Boolean(ground)
      if (ground?.face) {
        shadow.quaternion.setFromUnitVectors(up,ground.face.normal)
        const heading=new T.Euler().setFromQuaternion(model.root.quaternion,'YXZ').y
        shadow.rotateY(heading)
        shadow.position.copy(ground.point).addScaledVector(ground.face.normal,0.025)
      }
    })
    const self=b.carts.find(cart=>cart.id===this.playerId)
    const model=this.vehicles.get(this.playerId)
    if (model && self) this.follow(model,self,dt)
    b.chains.forEach((chain,index)=>{
      const mesh=this.chains[index]
      if (!mesh) return
      mesh.visible=!(b.tower && b.phase==='finished')
      const before=a.chains[index]?.points??chain.points
      const points=this.links[index]
      for(let i=0;i<chain.points.length;i++){
        const p=chain.points[i]
        const point=points[i].copy(before[i]??p).lerp(p,f)
        if (coast) {
          const u=i/(chain.points.length-1)
          point.addScaledVector(velocities[index],coast*(1-u)).addScaledVector(velocities[index+1],coast*u)
        }
      }
      updateChain(mesh,points,lerp(a.chains[index]?.tension??0,chain.tension,f))
    })
    this.world.devices({...b.device,platform:lerp(a.device.platform,b.device.platform,f)},b.time,this.graphics,self)
    const {width,height}=this.qualityBounds
    const markers=b.carts.filter(cart=>cart.id!==this.playerId).map(cart=>{
      const other=this.vehicles.get(cart.id)?.root.position??vector(cart.p)
      const point=other.clone().add(new T.Vector3(0,1.67,0))
      const cameraSpace=point.clone().applyMatrix4(this.camera.matrixWorldInverse)
      point.project(this.camera)
      const behind=cameraSpace.z>0
      const px=behind?-point.x:point.x,py=behind?-point.y:point.y
      const edge=behind||Math.abs(px)>0.89||Math.abs(py)>0.78
      const ratio=edge?Math.min(0.88/(Math.abs(px)||0.0001),0.71/(Math.abs(py)||0.0001)):1
      return {id:cart.id,x:width*(0.5+px*ratio/2),y:height*(0.5-py*ratio/2),edge,angle:Math.atan2(-py,px)}
    })
    this.onFrame(this.latest,markers)
    this.renderer.render(this.world.scene,this.camera)
    this.tabletProbe?.frame(performance.now(),this.latest,this.renderer.info.render.calls,this.graphics,this.playerId)
  }

  dispose() {
    cancelAnimationFrame(this.animation);this.observer.disconnect()
    this.renderer.dispose()
    const shared=new Set<T.BufferGeometry>([box,ball,pole,ring,mobileLink,rod,smoothSphere,tireCylinder,shadowPlane])
    const sharedMats=new Set<T.Material>([steel,darkSteel,rubber,white,black,metalLink,tenseLink,strongLink])
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>()
    this.world.scene.traverse(object=>{
      if (object instanceof T.Mesh) {
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material)?object.material:[object.material]) materials.add(material)
      }
      if (object instanceof T.InstancedMesh) object.dispose()
    })
    geometries.forEach(g=>{if (!shared.has(g)) g.dispose()})
    materials.forEach(m=>{if (!sharedMats.has(m)) {if ('map' in m && m.map instanceof T.Texture) m.map.dispose();m.dispose()}})
    this.world.sun.shadow.dispose()
  }
}

const highlights:Record<string,[number,number,number]>={
  delivery:[0.274,-1,1.48], quarry:[0.29,-1,1.48], market:[0.352,-1,1.0], waterpark:[0.558,1,0.98],
  sorting:[0.421,1,0.93], rooftop:[0.446,-1,1.0], harbor:[0.567,1,0.85], amusement:[0.972,1,0.94],
}
export function renderCoursePreview(canvas:HTMLCanvasElement,course:Course) {
  if(course.id==='endless'){
    const world=makeTowerWorld()
    const s=world.track.samples.find(s=>s.segment===45&&s.t>=.44)!
    const tower={time:13,section:s.segment,parked:0}
    world.visit({tower} as Snapshot,s.p,false,1)
    const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
    renderer.setSize(canvas.width,canvas.height,false)
    renderer.toneMapping=T.ACESFilmicToneMapping
    const camera=new T.PerspectiveCamera(55,canvas.width/canvas.height,0.1,310)
    camera.position.copy(across(s.p,s.heading,25,13))
    camera.position.addScaledVector(new T.Vector3(Math.sin(s.heading),0,Math.cos(s.heading)),-24)
    camera.lookAt(vector(s.p))
    const model=cartModel('#74eaba')
    model.root.position.copy(s.p).addScaledVector(up,.7)
    model.root.rotation.y=s.heading
    model.cursor.visible=false
    world.scene.add(model.root)
    renderer.render(world.scene,camera)
    renderer.dispose()
    return
  }
  const {scene,track}=makeWorld(course)
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(canvas.width,canvas.height,false)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.36
  const [fraction,side,height]=highlights[course.id]
  const s=sampleAtDistance(track,track.distance*fraction)
  const destination=sampleAtDistance(track,track.distance*fraction+(course.id==='amusement'?-20:20))
  const camera=new T.PerspectiveCamera(55,canvas.width/canvas.height,0.1,550)
  const width=s.width+8
  const target=vector(s.p).lerp(destination.p,0.42)
  if (course.id==='amusement') target.add(new T.Vector3(-5,7,-2))
  camera.position.copy(across(s.p,s.heading,side*width*0.78,width*height))
  camera.position.addScaledVector(new T.Vector3(Math.sin(s.heading),0,Math.cos(s.heading)),-width*0.66)
  camera.lookAt(target)
  if (course.id!=='harbor') {
    const skin=cartModel('#7cf4b5'), teammate=cartModel('#ffc078')
    const d=track.distance*fraction+3
    const active=sampleAtDistance(track,d), trailing=sampleAtDistance(track,d-3.65)
    for (const [cart,row] of [[skin,active],[teammate,trailing]] as const) {
      cart.root.position.copy(across(row.p,row.heading,course.id==='market'?3.2:0,0.68))
      cart.root.rotateY(row.heading)
      cart.cursor.visible=false
      scene.add(cart.root)
    }
    const chain=chainModel()
    const front=skin.root.position.clone().add(vector(CART_REAR_HOOK).applyQuaternion(skin.root.quaternion))
    const rear=teammate.root.position.clone().add(vector(CART_REAR_HOOK).applyQuaternion(teammate.root.quaternion))
    updateChain(chain,Array.from({length:CHAIN_SEGMENTS+1},(_,i)=>front.clone().lerp(rear,i/CHAIN_SEGMENTS).add(new T.Vector3(0,-Math.sin(i/CHAIN_SEGMENTS*Math.PI)*0.12,0))),0.2)
    scene.add(chain)
  }
  renderer.render(scene,camera)
  renderer.dispose()
}
