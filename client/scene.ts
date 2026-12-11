import * as T from 'three'
import { across, buildTrack, closestSample, sampleAtDistance, SURFACES, type Course, type Gate, type Prop, type Track } from '../shared/courses'
import { CART_ANCHORS, clamp, lerp, magnitude, type CartState, type DeviceState, type Player, type Snapshot, type Vec } from '../shared/model'

export type Graphics = 'high' | 'balanced' | 'low'
const up=new T.Vector3(0,1,0)
const box=new T.BoxGeometry(1,1,1)
const ball=new T.IcosahedronGeometry(1,1)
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
  place(root:T.Scene,material:T.Material,geometry:T.BufferGeometry=box,cast=false) {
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
  const supports=new Batch(), buildings=new Batch(), windows=new Batch(), lamps=new Batch(), lampLights=new Batch(), underDeck=new Batch(), parking=new Batch()
  for (const p of track.props) {
    if (p.kind==='rail') {
      rails.add(p.p,p.size,p.yaw,0x64757e)
      railTops.add({...p.p,y:p.p.y+p.size.y/2-0.055},{x:p.size.x+0.055,y:0.10,z:p.size.z},p.yaw,accent)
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
  ledges.place(scene,mat);lines.place(scene,mat);marks.place(scene,glow(0xffffff),arrowGeometry)
  supports.place(scene,mat);underDeck.place(scene,mat);parking.place(scene,mat);buildings.place(scene,mat);windows.place(scene,glow(0xffffff))
  lamps.place(scene,mat);lampLights.place(scene,glow(0xffffff))
  if (course.id==='delivery') {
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

function aggregateTexture() {
  const size=128, bytes=new Uint8Array(size*size*4), random=seeded(31421)
  for (let i=0;i<size*size;i++) {
    const x=i%size,y=Math.floor(i/size)
    const cloud=Math.sin(x/15)*Math.cos(y/27)*6+Math.sin((x+y)/9)*3
    const value=Math.round(217+cloud+random()*30-(random()<0.035?38:0))
    bytes.set([value,value,value,255],i*4)
  }
  const texture=new T.DataTexture(bytes,size,size)
  texture.wrapS=T.RepeatWrapping;texture.wrapT=T.RepeatWrapping
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true;texture.needsUpdate=true
  return texture
}

function makeWorld(course:Course) {
  const scene=new T.Scene(), track=buildTrack(course)
  scene.background=new T.Color(course.look.sky)
  scene.fog=new T.FogExp2(course.look.fog,course.id==='quarry'?0.0035:0.005)
  const ambient=new T.HemisphereLight(course.look.light,course.look.land,2.05)
  scene.add(ambient)
  const sun=new T.DirectionalLight(course.look.light,2.5)
  sun.position.set(-18,35,-21);sun.target.position.set(0,0,0)
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.camera.left=-20;sun.shadow.camera.right=20;sun.shadow.camera.top=20;sun.shadow.camera.bottom=-20
  sun.shadow.camera.far=95;sun.shadow.normalBias=0.032
  scene.add(sun,sun.target)
  const roadMeshes:T.Mesh[]=[]
  const roadTexture=aggregateTexture()
  for (const terrain of track.terrains) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(terrain.vertices,3))
    geo.setIndex(new T.BufferAttribute(terrain.indices,1))
    const uv=new Float32Array(terrain.vertices.length/3*2)
    for (let i=0;i<terrain.vertices.length/3;i++) {
      uv[i*2]=terrain.vertices[i*3]/3.7
      uv[i*2+1]=terrain.vertices[i*3+2]/3.7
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
    material.side=T.DoubleSide;material.map=roadTexture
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

function cartModel(color:string) {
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
  for (const anchor of Object.values(CART_ANCHORS)) {
    const hook=new T.Mesh(ring,steel);hook.position.copy(anchor);hook.rotation.y=Math.PI/2;root.add(hook)
  }
  const wheels:T.Group[]=[]
  const tires:T.Group[]=[]
  for (const z of [0.70,-0.69]) for (const x of [-0.54,0.54]) {
    const fork=new T.Group(), tire=new T.Group()
    fork.position.set(x,-0.61,z);fork.add(tire);root.add(fork);wheels.push(fork);tires.push(tire)
    for (const side of sides) block(fork,{x:side*0.086,y:0.11,z:0},{x:0.031,y:0.26,z:0.12},steel)
    const wheel=block(tire,{x:0,y:0,z:0},{x:0.30,y:0.13,z:0.30},rubber,0,pole);wheel.rotation.z=Math.PI/2
    for (const side of sides) {
      const rim=block(tire,{x:side*0.069,y:0,z:0},{x:0.173,y:0.020,z:0.173},steel,0,pole);rim.rotation.z=Math.PI/2
      block(tire,{x:side*0.083,y:0.049,z:0},{x:0.021,y:0.041,z:0.024},black)
    }
  }

  const rider=new T.Group();rider.position.set(0,0.24,-0.20);root.add(rider)
  const skin=solid(0xeeb68d), pants=solid(0x2d3545), shoe=solid(0x1e2834)
  block(rider,{x:0,y:0.32,z:-0.10},{x:0.40,y:0.47,z:0.31},accent,0,ball)
  block(rider,{x:0,y:0.54,z:-0.09},{x:0.14,y:0.21,z:0.14},skin,0,pole)
  const head=new T.Group();head.position.set(0,0.76,-0.09);rider.add(head)
  block(head,{x:0,y:0,z:0},{x:0.211,y:0.228,z:0.199},skin,0,ball)
  block(head,{x:0,y:0.13,z:-0.038},{x:0.24,y:0.164,z:0.23},accent,0,ball)
  block(head,{x:0,y:0.066,z:0.08},{x:0.41,y:0.058,z:0.36},accent)
  const mouth=block(head,{x:0,y:-0.105,z:0.176},{x:0.067,y:0.045,z:0.027},black,0,ball)
  const legs:T.Group[]=[]
  for (const side of sides) {
    block(head,{x:side*0.089,y:0.012,z:0.169},{x:0.139,y:0.10,z:0.04},black)
    block(head,{x:side*0.090,y:0.014,z:0.195},{x:0.104,y:0.069,z:0.021},glow(0xc8eedc))
    block(head,{x:side*0.087,y:0.010,z:0.209},{x:0.025,y:0.047,z:0.012},black)
    const leg=new T.Group();leg.position.set(side*0.112,0.07,0.03);rider.add(leg);legs.push(leg)
    tube(leg,{x:0,y:0,z:0},{x:side*0.045,y:0.13,z:0.30},0.093,pants)
    tube(leg,{x:side*0.045,y:0.13,z:0.30},{x:side*0.045,y:-0.11,z:0.44},0.075,pants)
    block(leg,{x:side*0.045,y:-0.10,z:0.49},{x:0.145,y:0.105,z:0.225},shoe)
    tube(rider,{x:side*0.17,y:0.42,z:-0.09},{x:side*0.37,y:0.20,z:0.13},0.083,accent)
    tube(rider,{x:side*0.37,y:0.20,z:0.13},{x:side*0.48,y:0.30,z:0.33},0.058,skin)
    block(rider,{x:side*0.49,y:0.30,z:0.34},{x:0.075,y:0.09,z:0.11},black,0,ball)
  }
  const cursor=new T.Mesh(new T.ConeGeometry(0.13,0.23,3),glow(color))
  cursor.position.y=1.51;cursor.rotation.z=Math.PI;root.add(cursor)
  return {root,wheels,tires,rider,head,mouth,legs,cursor}
}
type Vehicle = ReturnType<typeof cartModel>

const metalLink=solid(0x8b9da7,0.54,0.37)
const tenseLink=solid(0xffcb80,0.41,0.47)
const strongLink=solid(0xff8c79,0.37,0.50)
function chainModel() {
  const mesh=new T.InstancedMesh(ring,metalLink,27)
  mesh.frustumCulled=false
  return mesh
}
function updateChain(mesh:T.InstancedMesh,points:Vec[],tension:number) {
  mesh.material=tension>0.76?strongLink:tension>0.44?tenseLink:metalLink
  let n=0
  const axis=new T.Vector3(0,1,0)
  for (let i=1;i<points.length;i++) {
    const a=vector(points[i-1]),b=vector(points[i]),delta=b.clone().sub(a)
    const dir=delta.clone().normalize()
    for (let j=0;j<3;j++) {
      temp.position.copy(a).addScaledVector(delta,(j+0.5)/3)
      temp.quaternion.setFromUnitVectors(axis,dir)
      temp.rotateY((n%2)*Math.PI/2)
      temp.scale.set(0.53,Math.max(0.30,delta.length()*2.85),0.59)
      temp.updateMatrix();mesh.setMatrixAt(n++,temp.matrix)
    }
  }
  mesh.count=n;mesh.instanceMatrix.needsUpdate=true
}

type Frame = {state:Snapshot; t:number}
export class RaceView {
  readonly renderer:T.WebGLRenderer
  readonly camera=new T.PerspectiveCamera(64,1,0.08,460)
  private readonly world:ReturnType<typeof makeWorld>
  private readonly vehicles=new Map<string,Vehicle>()
  private readonly chains:T.InstancedMesh[]=[]
  private readonly buffer:Frame[]=[]
  private readonly clock=new T.Clock()
  private observer:ResizeObserver
  private animation=0
  private graphics:Graphics
  private yaw=0
  private pitch=0
  private resetCamera=true
  private ray=new T.Raycaster()
  private cameraFocus=new T.Vector3()
  private readonly playerId:string
  private readonly canvas:HTMLCanvasElement
  private readonly onFrame:(state:Snapshot,markers:{id:string;x:number;y:number;edge:boolean;angle:number}[])=>void
  private latest?:Snapshot
  private readonly collisionProps:Prop[]
  private aimTrack?:ReturnType<typeof closestSample>
  private qualityBounds={width:0,height:0}

  constructor(canvas:HTMLCanvasElement,course:Course,players:Player[],id:string,graphics:Graphics,
    onFrame:RaceView['onFrame']) {
    this.canvas=canvas;this.playerId=id;this.graphics=graphics;this.onFrame=onFrame
    this.renderer=new T.WebGLRenderer({canvas,antialias:graphics!=='low',powerPreference:'high-performance'})
    this.renderer.outputColorSpace=T.SRGBColorSpace
    this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.22
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.world=makeWorld(course)
    this.collisionProps=this.world.track.props
    for (const player of players) {
      const model=cartModel(player.color);this.vehicles.set(player.id,model);this.world.scene.add(model.root)
      model.root.visible=false
    }
    for (let i=1;i<players.length;i++) {
      const chain=chainModel();chain.visible=false;this.chains.push(chain);this.world.scene.add(chain)
    }
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas)
    this.resize()
    this.animation=requestAnimationFrame(this.frame)
  }

  private resize() {
    const width=this.canvas.clientWidth,height=this.canvas.clientHeight
    if (!width||!height) return
    const ratio=this.graphics==='low'?0.72:this.graphics==='balanced'?Math.min(1.2,devicePixelRatio):Math.min(1.65,devicePixelRatio)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width,height,false)
    const shadows=this.graphics==='high'
    this.renderer.shadowMap.enabled=shadows;this.world.sun.castShadow=shadows
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix()
    this.qualityBounds={width,height}
  }

  setGraphics(graphics:Graphics) {if (this.graphics!==graphics) {this.graphics=graphics;this.resize()}}
  orbit(dx:number,dy:number) {this.yaw-=dx;this.pitch=clamp(this.pitch+dy,-0.23,0.55)}
  recenter() {this.yaw=0;this.pitch=0}
  update(state:Snapshot) {
    if (this.latest && state.run===this.latest.run && state.seq<=this.latest.seq) return
    if (state.run!==this.latest?.run || state.epoch!==this.latest?.epoch) {
      this.buffer.length=0
      this.resetCamera=true
    }
    this.latest=state
    this.buffer.push({state,t:performance.now()})
    if (this.buffer.length>12) this.buffer.shift()
  }

  private positionCart(model:Vehicle, a:CartState, b:CartState, f:number,dt:number,self:boolean) {
    model.root.visible=true
    model.root.position.lerpVectors(vector(a.p),vector(b.p),f)
    model.root.quaternion.copy(a.q).slerp(new T.Quaternion().copy(b.q),f)
    const lean=lerp(a.lean,b.lean,f)
    model.rider.rotation.z=-lean*0.34
    model.head.rotation.z=-lean*0.17
    model.mouth.scale.y=0.025+Math.min(0.08,magnitude(b.v)*0.002+b.impact*0.06+(b.tipped?0.05:0))
    const velocity=vector(b.v).applyQuaternion(model.root.quaternion.clone().invert())
    model.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(performance.now()/108+i*Math.PI)*clamp(Math.abs(velocity.z)*0.027,0,0.30)})
    model.wheels.forEach((wheel,i)=>{
      wheel.position.y=-0.30-lerp(a.wheels[i],b.wheels[i],f)+0.15
      if (i<2) wheel.rotation.y=lerp(a.steer,b.steer,f)*0.43
      model.tires[i].rotation.x+=velocity.z*dt/0.15
    })
    model.cursor.visible=!self
  }

  private cameraCollision(target:T.Vector3,wanted:T.Vector3) {
    const offset=wanted.clone().sub(target), length=offset.length()
    let limit=length
    this.ray.set(target,offset.normalize());this.ray.far=length
    const roadHit=this.ray.intersectObjects(this.world.roadMeshes,false)[0]
    if (roadHit) limit=Math.min(limit,Math.max(0.8,roadHit.distance-0.27))
    const q=new T.Quaternion(), inverse=new T.Quaternion()
    const ray=new T.Ray(), bounds=new T.Box3(), result=new T.Vector3()
    for (const p of this.collisionProps) {
      if (Math.abs(p.p.x-target.x)>length+p.size.x/2+3 || Math.abs(p.p.z-target.z)>length+p.size.z/2+3) continue
      q.setFromAxisAngle(up,p.yaw);inverse.copy(q).invert()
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
    const orbit=direction.clone().applyAxisAngle(up,this.yaw)
    const base=model.root.position.clone().add(new T.Vector3(0,0.79,0))
    const focus=base.clone().addScaledVector(direction,1.45+Math.min(2.5,speed*0.17))
    const wanted=base.clone().addScaledVector(orbit,-(5.1+Math.min(1.45,speed*0.11)))
    wanted.y+=2.6+this.pitch*4.2
    const safe=this.cameraCollision(base,wanted)
    const factor=this.resetCamera?1:1-Math.exp(-dt*8.5)
    this.camera.position.lerp(safe,factor)
    this.camera.position.copy(this.cameraCollision(base,this.camera.position))
    this.cameraFocus.lerp(focus,this.resetCamera?1:1-Math.exp(-dt*10))
    this.camera.lookAt(this.cameraFocus)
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
    const dt=Math.min(this.clock.getDelta(),0.075)
    if (!this.latest || document.hidden) return
    const target=performance.now()-105
    while (this.buffer.length>2 && this.buffer[1].t<=target) this.buffer.shift()
    const first=this.buffer[0],second=this.buffer[1]??first
    const a=first.state,b=second.state
    const f=first===second?1:clamp((target-first.t)/(second.t-first.t),0,1)
    b.carts.forEach((cart,i)=>{
      const model=this.vehicles.get(cart.id)
      if (model) this.positionCart(model,a.carts[i]??cart,cart,f,dt,cart.id===this.playerId)
    })
    const self=b.carts.find(cart=>cart.id===this.playerId)
    const model=this.vehicles.get(this.playerId)
    if (model && self) this.follow(model,self,dt)
    b.chains.forEach((chain,index)=>{
      const mesh=this.chains[index]
      if (!mesh) return
      mesh.visible=true
      const before=a.chains[index]?.points??chain.points
      updateChain(mesh,chain.points.map((p,i)=>vector(before[i]??p).lerp(p,f)),lerp(a.chains[index]?.tension??0,chain.tension,f))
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
  }

  dispose() {
    cancelAnimationFrame(this.animation);this.observer.disconnect()
    this.renderer.dispose()
    const shared=new Set<T.BufferGeometry>([box,ball,pole,ring,rod])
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
    const active=sampleAtDistance(track,d), trailing=sampleAtDistance(track,d-3.6)
    for (const [cart,row] of [[skin,active],[teammate,trailing]] as const) {
      cart.root.position.copy(across(row.p,row.heading,course.id==='market'?3.2:0,0.68))
      cart.root.rotateY(row.heading)
      cart.cursor.visible=false
      scene.add(cart.root)
    }
    const chain=chainModel()
    const front=skin.root.position.clone().add(vector(CART_ANCHORS.rear).applyQuaternion(skin.root.quaternion))
    const rear=teammate.root.position.clone().add(vector(CART_ANCHORS.front).applyQuaternion(teammate.root.quaternion))
    updateChain(chain,Array.from({length:10},(_,i)=>front.clone().lerp(rear,i/9).add(new T.Vector3(0,-Math.sin(i/9*Math.PI)*0.38,0))),0.2)
    scene.add(chain)
  }
  renderer.render(scene,camera)
  renderer.dispose()
}
