import * as T from 'three'
import type { Slab, Section, Pose } from '../shared/tower'
import type { Vec } from '../shared/model'
import { add, mix, scale, sub, magnitude } from '../shared/model'
import { groups, top, edges } from '../shared/towerTrack'
import { names, chapters } from '../shared/towerNames'
import { parking } from '../shared/endless'

type Context=CanvasRenderingContext2D
const ink='#12222d'
const v=(p:Vec)=>new T.Vector3(p.x,p.y,p.z)
function canvas(w:number,h:number,draw:(ctx:Context)=>void) {
  const page=document.createElement('canvas')
  page.width=w;page.height=h;draw(page.getContext('2d')!)
  const map=new T.CanvasTexture(page)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}
function line(c:Context,x:number,y:number,a:number,b:number,width:number,color:string){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()
}
function cart(c:Context,x:number,y:number,s:number){
  c.save();c.translate(x,y);c.scale(s,s);c.lineCap='round'
  for(const [x,y,a,b] of [[10,15,23,15],[23,15,37,71],[37,71,79,71],[32,55,78,55],[78,55,90,28],[27,28,90,28],[45,29,48,55],[68,29,65,55]])line(c,x,y,a,b,6,'white')
  for(const x of [41,75]){c.fillStyle='white';c.beginPath();c.arc(x,85,7,0,2*Math.PI);c.fill()}
  line(c,5,14,23,14,11,'#ed3e36');c.restore()
}
function sign(s:Section,receipt:boolean){
  const map=canvas(1024,256,c=>{
    c.fillStyle=receipt?'#fff9ea':ink;c.fillRect(0,0,1024,256)
    c.fillStyle=receipt?'#187258':'#e94a42';c.fillRect(0,0,235,256)
    cart(c,44,10,1.45)
    c.fillStyle='white';c.font='bold 53px monospace';c.fillText(s.id,36,223)
    c.fillStyle=receipt?ink:'#fff';c.font='900 70px sans-serif'
    c.fillText(names[s.index],275,127,706)
    c.font='bold 37px sans-serif';c.fillStyle=receipt?'#136142':'#77d9ff'
    c.fillText(chapters[Math.floor(s.index/10)]+'   /   '+(receipt?'CHECK IN':'↑'),276,202,690)
    if(receipt)for(let i=0;i<100;i++){c.fillStyle=ink;c.fillRect(244+i*7,7,(i*17)%6+1,23)}
    else {c.fillStyle='#368bff';c.fillRect(233,0,791,11)}
  })
  return new T.MeshBasicMaterial({map,side:T.DoubleSide})
}
const pavement=[0xaeb7aa,0x626b76,0x393e46,0x516776,0x737576,0x58657d,0x624231,0xb9d6e7,0xcdbd99,0xcbd7e4]
function roadMap(kind:string,seed:number) {
  return canvas(512,512,c=>{
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    c.fillStyle='#fafaf9';c.fillRect(0,0,512,512)
    const belt=kind==='belt'
    for(let y=0;y<512;y+=belt?16:128){
      line(c,0,y,512,y,belt?6:2,'#16233155')
      line(c,0,y+3,512,y+3,1,'#fff')
      if(!belt)for(let x=0;x<512;x+=128){
        line(c,x,y,x,y+128,1,'#16233136')
        c.fillStyle='#19222866';c.fillRect(x+7,y+7,3,3)
      }
    }
    for(let i=0;i<1400;i++){
      c.fillStyle='rgba(21,25,32,'+rand()*.18+')'
      c.fillRect(rand()*512,rand()*512,rand()*4+1,rand()*2+1)
    }
    for(const x of [86,158,344,416]){
      for(let i=0;i<45;i++)line(c,x+rand()*15,rand()*512,x+rand()*15,rand()*512,1,'#111b240d')
    }
    if(kind==='ice'){
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6
        line(c,252,230,252+Math.cos(a)*rand()*235,230+Math.sin(a)*rand()*235,2,'white')
      }
    }
    if(belt)for(const y of [92,348])for(const side of [-1,1])
      line(c,256,y,256+side*133,y+69,32,'#8bc4ff')
  })
}
class Faces {
  xyz:number[]=[];uv:number[]=[];colors:number[]=[]
  quad(a:Vec,b:Vec,c:Vec,d:Vec,tint:number,wide=1,from=0,to=1) {
    const color=new T.Color(tint)
    for(const i of [0,1,2,1,3,2]){
      const p=[a,b,c,d][i];this.xyz.push(p.x,p.y,p.z)
      this.colors.push(color.r,color.g,color.b)
      this.uv.push((i%2)*wide,i<2?from:to)
    }
  }
  build(mat:T.Material){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.computeVertexNormals();g.computeBoundingSphere()
    const mesh=new T.Mesh(g,mat);mesh.receiveShadow=true;return mesh
  }
}
const cube=new T.BoxGeometry()
class Bars {
  pieces:{m:T.Matrix4;color:number}[]=[]
  add(p:Vec,x:number,y:number,z:number,color:number,yaw=0,pitch=0,roll=0){
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).scale(new T.Vector3(x,y,z)).setPosition(v(p))
    this.pieces.push({m,color})
  }
  span(a:Vec,b:Vec,width:number,height:number,col:number){
    const diff=sub(b,a)
    this.add(mix(a,b,.5),width,height,magnitude(diff),col,Math.atan2(diff.x,diff.z),-Math.atan2(diff.y,Math.hypot(diff.x,diff.z)))
  }
  build(root:T.Group,material:T.Material){
    if(!this.pieces.length)return
    const mesh=new T.InstancedMesh(cube,material,this.pieces.length)
    this.pieces.forEach(({m,color},i)=>{mesh.setColorAt(i,new T.Color(color));mesh.setMatrixAt(i,m)})
    mesh.receiveShadow=true;root.add(mesh)
  }
}
const yAdd=(p:Vec,y:number)=>({...p,y:p.y+y})
const at=(p:Pose,x:number,y:number,z:number)=>({x:p.x+Math.cos(p.yaw)*x+Math.sin(p.yaw)*z,y:p.y+y,z:p.z-Math.sin(p.yaw)*x+Math.cos(p.yaw)*z})
const steel=new T.MeshStandardMaterial({metalness:.72,roughness:.38})
const marker=new T.MeshBasicMaterial()
for(const item of [cube,steel,marker])item.userData.shared=true
const deckColor=(s:Slab)=>{
  if(s.kind==='yard'||s.kind==='lower')return 0x287865
  if(s.surface==='belt')return 0x364552
  if(s.surface==='ice')return 0x70cede
  if(s.surface==='snow')return 0xddeaf2
  if(s.surface==='gravel')return 0x887163
  if(s.kind==='jump')return 0x4567a0
  if(s.kind==='land')return 0x28827a
  if(s.section===6||s.section===74)return 0xb8865a
  return pavement[Math.floor(s.section/10)]
}

export function routeArt(s:Section){
  const root=new T.Group(),frame=new Bars(),light=new Bars()
  const roads:T.Mesh[]=[]
  const batches=new Map<string,{faces:Faces;material:T.MeshStandardMaterial;speed:number;cross:number}>()
  const [body,trim,accent]=s.palette
  const chapter=Math.floor(s.index/10)
  let distance=0,station=0
  for(const slab of groups[s.index]){
    const [a,b,c,d]=top(slab),{pose:p,l,w,surface}=slab
    const speed=slab.belt?slab.belt.z*Math.cos(p.yaw)+slab.belt.x*Math.sin(p.yaw):0
    const cross=slab.belt?slab.belt.x*Math.cos(p.yaw)-slab.belt.z*Math.sin(p.yaw):0
    const key=surface+':'+speed.toFixed(1)+':'+cross.toFixed(1)
    let batch=batches.get(key)
    if(!batch){
      const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,
        roughness:surface==='ice'?.22:surface==='wet'?.18:surface==='belt'?.9:.72,metalness:[3,5,6,9].includes(chapter)?.37:0,
        map:roadMap(surface,302+s.index*359)})
      batch={material,faces:new Faces(),speed,cross};batches.set(key,batch)
    }
    const dir=speed<0?-1:1
    batch.faces.quad(a,b,c,d,deckColor(slab),Math.max(.6,w/7),dir*distance/6,dir*(distance+l)/6)
    distance+=l
    const lower=slab.kind==='lower'
    for(const [i,e] of edges(slab).entries()){
      const {a:u,b:v,rail}=e
      const edgeColor=lower?0x59ffd6:rail?0xf8f6e8:0xffc443
      frame.span(yAdd(u,-.19),yAdd(v,-.19),.18,.34,trim)
      const inner=i===0?.017:.983
      light.span(yAdd(mix(a,b,inner),.013),yAdd(mix(c,d,inner),.013),.085,.018,edgeColor)
      if(rail){
        for(const h of [.47,.63,.87])frame.span(yAdd(u,h),yAdd(v,h),h===.63?.16:.21,.16,0x91a2ab)
        const count=Math.ceil(e.l/3.6)
        for(let j=0;j<count;j++){
          const mid=mix(u,v,j/count)
          frame.add(yAdd(mid,.37),.14,1.24,.17,trim,p.yaw)
          light.add(yAdd(mid,.98),.21,.12,.24,0xff7927,p.yaw)
        }
      }else if(e.l>0.8){
        for(let j=.45;j<e.l;j+=1.5)light.add(yAdd(mix(u,v,j/e.l),.021),.25,.024,.42,0x27282e,e.pose.yaw+.48,e.pose.pitch)
      }
    }
    if(station<=distance && !lower){
      station=distance+10
      const leg=chapter===0?1.6:3.1
      frame.span(yAdd(a,-.48),yAdd(b,-.48),.32,.44,trim)
      for(const [u,end] of [[a,c],[b,d]]){
        frame.span(yAdd(u,-leg),yAdd(u,-.33),.24,.24,trim)
        frame.span(yAdd(u,-leg),yAdd(end,-.28),.16,.16,accent)
        frame.add(yAdd(u,-leg),.63,.15,.66,body,p.yaw)
      }
      frame.span(yAdd(a,-leg),yAdd(b,-leg),.21,.21,trim)
    }
    if(slab.kind==='jump'||slab.kind==='land'){
      for(const f of [.28,.72])light.span(yAdd(mix(a,b,f),.02),yAdd(mix(c,d,(f-.5)*.85+.5),.02),.14,.015,0xf8f9fd)
    }
  }
  for(const {material,faces} of batches.values()){
    const road=faces.build(material);roads.push(road);root.add(road)
  }
  const p=s.at(17),half=s.width(17)/2,gate=s.index%10===0
  const signW=gate?9.4:6.8
  for(const side of [-1,1]){
    const x=side*(half+.24)
    frame.add(at(p,x,3.3,0),.26,6.6,.32,trim,p.yaw)
    frame.add(at(p,x,.28,0),.71,.56,.76,body,p.yaw)
    frame.span(at(p,x,4.3,0),at(p,x-side*1.84,6.16,0),.18,.19,accent)
    light.add(at(p,x,4.86,-.19),.09,2.3,.08,gate?0x6aff9f:accent,p.yaw)
  }
  frame.add(at(p,0,6.25,0),2*half+.8,.32,.36,trim,p.yaw)
  frame.add(at(p,0,6.23,-.24),signW+.21,signW/4+.18,.24,0x222f3c,p.yaw)
  const panel=new T.Mesh(new T.PlaneGeometry(signW,signW/4),sign(s,gate))
  panel.position.copy(at(p,0,6.23,-.38));panel.rotation.y=p.yaw+Math.PI;root.add(panel)
  function bay(q:Pose,side:number,width:number,col:number){
    for(const i of [-1,1])light.add(at(q,side+i*width/2,.022,0),.085,.015,4.5,col,q.yaw)
    light.add(at(q,side,.022,2.25),width,.015,.09,col,q.yaw)
  }
  for(const x of [-3.075,-1.025,1.025,3.075])bay(s.at(10),x,1.96,0xe2fff0)
  if(s.index===99)for(const q of parking)bay(q,0,2.27,0x79fff0)
  for(const d of [5,15,20]){
    const q=s.at(d)
    for(const side of [-1,1])light.span(at(q,side*.67,.035,-.48),at(q,0,.035,.21),.20,.02,0x368bff)
  }
  for(const d of [18,30,45]){
    if(s.length<d+18)continue
    const q=s.at(s.length-d)
    for(const k of [-1,1])for(let i=0;i<3;i++)
      light.add(at(q,k*(s.width(s.length-d)/2-.63),.03,i*.46),.82,.02,.18,0xffc443,q.yaw+k*.42,q.pitch)
  }
  frame.build(root,steel);light.build(root,marker)
  return {root,roads,animate(t:number){
    for(const {material,speed,cross} of batches.values())if(material.map){
      material.map.offset.y=-Math.abs(speed)*t/6
      material.map.offset.x=cross*t/7
    }
  }}
}
