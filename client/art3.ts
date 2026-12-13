/** Art direction for the ascent from the clock tower to the return dock.
 * Structures share profiles, but never include invisible obstacles. Local +Z is forward.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const pi=Math.PI, tau=2*pi, sin=Math.sin, cos=Math.cos, sides=[-1,1]
const walnut=0x493225, oak=0x804324, brass=0xb7813b, bronze=0x926034, gold=0xf3d78a, oil=0x231d1a,
      patina=0x478581, enamel=0xfff0d8, rust=0x7c3933, red=0xd94b3e, black=0x151b25,
      steel=0x9faebb, iron=0x343848, snow=0xddeaf2, glacier=0x587891, frost=0xf5fcff,
      ice=0x69d9ed, orange=0xf17a36, ivory=0xd8cdb1, jade=0x668875, amber=0xe8b958,
      moss=0x45703d, lichen=0x86af59, stone=0x94856f, white=0xe6edf4, navy=0x263041,
      cyan=0x54ddf4, mint=0x49b9a1, signal=0x368bff
type Point=[number,number,number]
const circle=(n:number,fn:(a:number,i:number)=>void)=>{for(let i=0;i<n;i++) fn(i*tau/n,i)}
const sweep=(n:number,fn:(u:number,i:number)=>void)=>{for(let i=0;i<n;i++) fn(n===1?0:i/(n-1)-0.5,i)}
import type { Device, Section, TowerState } from '../shared/tower'

const profiles={
  paint:[0,0.52], steel:[0.9,0.32], brass:[0.85,0.38], stone:[0,0.85],
  rubber:[0,0.90], wet:[0,0.18], ice:[0,0.22], light:[0,0], veil:[0,0.18],
}
type Finish=keyof typeof profiles
const finishes=new Map<Finish,T.Material>()
const forms=new Map<string,T.BufferGeometry>()
const Y=new T.Vector3(0,1,0)
function form(key:string,create:()=>T.BufferGeometry) {
  if (!forms.has(key)) forms.set(key,create())
  return forms.get(key)!
}
function finishFor(c:number):Finish {
  if (c===gold||c===brass||c===bronze||c===amber) return 'brass'
  if (c===steel||c===iron) return 'steel'
  if (c===stone||c===ivory||c===snow||c===glacier||c===moss||c===lichen) return 'stone'
  if (c===oil) return 'wet'
  if (c===black) return 'rubber'
  if (c===ice) return 'ice'
  return 'paint'
}
// Light grain, grit and scratches. UV offsets differ on every panel. No external
// textures to download; the same 64 KiB surface is shared across the chapter set.
let flecks:T.DataTexture|undefined
function grain() {
  if (flecks) return flecks
  const data=new Uint8Array(128*128*4)
  let seed=7301
  const rand=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)
  for(let i=0;i<data.length;i+=4) {
    const v=235+rand()*20
    data[i]=data[i+1]=data[i+2]=v;data[i+3]=255
  }
  for(let i=0;i<145;i++) {
    const x=rand()*128,y=rand()*128,n=i<22?10+rand()*21:rand()*4
    for(let j=0;j<n;j++) {
      const k=(((Math.floor(x+j))&127)+128*(Math.floor(y+j*0.21)&127))*4
      data[k]=data[k+1]=data[k+2]=rand()*55+139
    }
  }
  flecks=new T.DataTexture(data,128,128)
  flecks.wrapS=flecks.wrapT=T.RepeatWrapping;flecks.generateMipmaps=true
  flecks.minFilter=T.LinearMipMapLinearFilter;flecks.magFilter=T.LinearFilter
  flecks.needsUpdate=true
  return flecks
}
function material(name:Finish) {
  if(!finishes.has(name)){
    const [metalness,roughness]=profiles[name]
    const mat=name==='light'?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}):
      new T.MeshStandardMaterial({metalness,roughness,vertexColors:true,map:grain(),flatShading:false,
        transparent:name==='veil',opacity:name==='veil'?0.42:1,depthWrite:name!=='veil',side:name==='veil'?T.DoubleSide:T.FrontSide})
    mat.userData.shared=true
    finishes.set(name,mat)
  }
  return finishes.get(name)!
}

type Part={shape:T.BufferGeometry,color:number,finish:Finish,object:T.Object3D}
// Batch the individual panels and fasteners by finish instead of issuing a
// separate draw call per rivet. Animation pivots get independent batches.
class Workshop {
  parts:Part[]=[]
  frame=new T.Matrix4()
  place(x:number,y:number,z:number,ry=0,rx=0,rz=0){
    this.frame.makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)
  }
  piece(shape:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,l:number,c:number,finish=finishFor(c)) {
    const object=new T.Object3D()
    object.position.set(x,y,z);object.scale.set(w,h,l)
    // Parent matrix is stored separately so callers can rotate local parts.
    object.matrixWorld.copy(this.frame)
    this.parts.push({shape,color:c,finish,object})
    return object
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,c:number,f?:Finish,rounded=false) {
    return this.piece(rounded?form('bevel',()=>new RoundedBoxGeometry(1,1,1,1,0.09)):form('box',()=>new T.BoxGeometry()),x,y,z,w,h,l,c,f)
  }
  cyl(x:number,y:number,z:number,r:number,h:number,c:number,top=1,n=16,f?:Finish) {
    return this.piece(form('c'+n+'_'+top,()=>new T.CylinderGeometry(top,1,1,n)),x,y,z,r,h,r,c,f)
  }
  orb(x:number,y:number,z:number,w:number,h:number,l:number,c:number,f?:Finish) {
    return this.piece(form('orb',()=>new T.SphereGeometry(1,12,8)),x,y,z,w,h,l,c,f)
  }
  crag(x:number,y:number,z:number,w:number,h:number,l:number,c:number,seed=0) {
    const mesh=this.piece(form('crag',()=>new T.IcosahedronGeometry(1,0)),x,y,z,w,h,l,c)
    mesh.rotation.set(0.18*sin(seed),seed*2.4,0.29*cos(seed));return mesh
  }
  ring(x:number,y:number,z:number,r:number,t:number,c:number,vertical=false,f?:Finish) {
    const q=Math.max(1,Math.round(t/r*100))
    const part=this.piece(form('r'+q,()=>new T.TorusGeometry(1,q/100,5,28)),x,y,z,r,r,r,c,f)
    if (!vertical) part.rotation.x=pi/2
    return part
  }
  bar(a:Point,b:Point,r:number,c:number,f?:Finish) {
    const diff=new T.Vector3(...b).sub(new T.Vector3(...a))
    const rod=this.cyl((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,diff.length(),c,1,7,f)
    rod.quaternion.setFromUnitVectors(Y,diff.normalize())
    return rod
  }
  make(name:string) {
    const group=new T.Group();group.name=name
    const col=new T.Color(),v=new T.Vector3(),normal=new T.Matrix3()
    for(const key of Object.keys(profiles) as Finish[]){
      const batch=this.parts.filter(p=>p.finish===key)
      if(!batch.length)continue
      const length=batch.reduce((n,p)=>n+p.shape.attributes.position.count,0)
      const positions=new Float32Array(length*3),normals=new Float32Array(length*3)
      const uv=new Float32Array(length*2),colors=new Float32Array(length*3)
      const idx:number[]=[]
      let cursor=0
      for(const {object:o,color,shape:g} of batch){
        o.updateMatrix()
        const mat=o.matrixWorld.multiply(o.matrix)
        normal.getNormalMatrix(mat)
        col.setHex(color)
        const {position:p,normal:n,uv:u}=g.attributes
        const s=Math.min(4,Math.max(0.6,o.scale.x/2)),t=Math.min(4,Math.max(0.6,o.scale.y/2,o.scale.z/2))
        for(let i=0;i<p.count;i++){
          const k=cursor+i
          v.fromBufferAttribute(p,i).applyMatrix4(mat).toArray(positions,k*3)
          v.fromBufferAttribute(n,i).applyNormalMatrix(normal).toArray(normals,k*3)
          col.toArray(colors,k*3)
          uv[2*k]=u.getX(i)*s+cursor*.007;uv[2*k+1]=u.getY(i)*t+cursor*.047
        }
        if(g.index)for(let i=0;i<g.index.count;i++)idx.push(cursor+g.index.getX(i))
        else for(let i=0;i<p.count;i++)idx.push(cursor+i)
        cursor+=p.count
      }
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.BufferAttribute(positions,3))
      geo.setAttribute('normal',new T.BufferAttribute(normals,3))
      geo.setAttribute('uv',new T.BufferAttribute(uv,2))
      geo.setAttribute('color',new T.BufferAttribute(colors,3))
      geo.setIndex(idx)
      const mesh=new T.Mesh(geo,material(key));mesh.receiveShadow=key!=='light'&&key!=='veil'
      mesh.name=name+' • '+key; group.add(mesh)
    }
    return group
  }
}

function gear(m:Workshop,r:number,h:number) {
  m.cyl(0,0,0,r*.89,h,bronze,1,32)
  m.cyl(0,h*.36,0,r*.79,h*.19,oil,1,28)
  m.cyl(0,h*.40,0,r*.33,h*.21,brass)
  m.cyl(0,h*.47,0,r*.14,h*.1,steel,1,8)
  m.ring(0,h*.43,0,r*.743,r*.013,gold)
  circle(24,(a,i)=>{
    m.box(r*.91*sin(a),0,r*.91*cos(a),r*.14,h*.97,r*.18,i%5?brass:gold).rotation.y=a
    m.box(r*.989*sin(a),h*.37,r*.989*cos(a),r*.13,h*.18,r*.025,gold).rotation.y=a
    if(i%3===0) {
      m.box(r*.533*sin(a),h*.4,r*.533*cos(a),r*.14,h*.19,r*.46,brass).rotation.y=a
      m.box(r*.565*sin(a),h*.51,r*.565*cos(a),.051,.018,r*.39,enamel).rotation.y=a
      m.cyl(r*.27*sin(a),h*.51,r*.27*cos(a),r*.024,.04,steel,1,6)
    }
  })
}
function panel(m:Workshop,w:number,h:number,l:number,c:number,trim:number) {
  m.box(0,0,0,w,h,l,c,undefined,true)
  for(const side of sides) {
    m.box(side*(w*.5-.10),h*.44,0,.12,h*.13,l*.93,trim)
    m.box(0,h*.44,side*(l*.5-.12),w*.87,h*.13,.115,trim)
    for(const edge of sides)m.cyl(side*w*.43,h*.505,edge*l*.405,.067,.021,steel,1,6)
  }
}
function fault(m:Workshop,w:number,y:number,l:number,c:number,k:number) {
  circle(6,(phi,i)=>{
    const a=phi+sin(k*3.7)*.55, q=a+cos(k+i)*.55
    const p:Point=[.06*w,y,-.09*l],mid:Point=[w*.17*sin(q),y,l*.19*cos(q)]
    const tip:Point=[w*.36*sin(a),y,l*.39*cos(a)]
    m.bar(p,mid,.036,c,'light');m.bar(mid,tip,.022,c,'light')
    m.bar(mid,[w*.27*sin(a+.5),y,l*.30*cos(a+.5)],.017,c,'light')
  })
}
function clockwork(m:Workshop,d:Device) {
  const {w,h,l,kind}=d, r=Math.min(w,l)/2
  switch(kind) {
    case 'revolving':
      m.box(0,0,0,w,h,l*.89,walnut,undefined,true)
      sweep(7,(u,i)=>{
        m.box(u*w*.845,0,0,w*.113,h*.88,l*.95,i%2?oak:0x6c3724)
        m.box(u*w*.845+.014,h*.15,0,.015,h*.56,l*.96,walnut)
      })
      for(const s of sides) {
        m.box(0,s*h*.445,0,w,h*.1,l,brass)
        m.box(s*w*.485,0,0,w*.03,h,l,gold)
        sweep(8,u=>m.orb(u*w*.93,s*h*.446,0,.062,.062,l*.54,gold))
      }
      m.cyl(-w*.48,0,0,l*.73,h*1.12,brass)
      break
    case 'gear':gear(m,r,h);break
    case 'cross':
      m.cyl(0,-.028,0,r,h,0x47392f,1,32,'steel')
      m.ring(0,h*.49,0,r*.97,.073,brass)
      circle(36,a=>m.box(r*.91*cos(a),h*.49,r*.91*sin(a),.19,.026,.11,gold).rotation.y=-a)
      for(const a of [0,pi*.5]) {
        const len=Math.max(w,l),width=Math.min(Math.min(w,l),len*.23)
        m.box(0,0,0,width,h,len,brass,undefined,true).rotation.y=a
        sweep(25,u=>m.box(u*len*.94*sin(a),h/2+.01,u*len*.94*cos(a),width*.8,.025,.072,oil).rotation.y=a)
        if(w!==l)break
      }
      m.cyl(0,h*.42,0,Math.min(1.4,r*.6),h*.19,gold,1,12)
      break
    case 'pendulum':
      m.cyl(0,2.5,0,.12,5,black)
      for(const y of [h*.48,h*.6,4.7])m.cyl(0,y,0,.19,.14,brass)
      m.orb(0,0,0,w*.5,h*.5,l*.47,brass)
      for(const s of sides){
        m.ring(0,0,s*l*.24,w*.41,.065,gold,true)
        m.orb(0,0,s*l*.445,w*.18,h*.18,l*.052,oil)
        m.orb(0,0,s*l*.483,w*.121,h*.121,l*.03,gold)
      }
      break
    case 'piston':
      panel(m,w,h,l,brass,oil)
      m.cyl(0,-h/2-2,0,r*.49,4,steel)
      m.cyl(0,-h/2-4.7,0,r*.78,3,black)
      for(let i=0;i<4;i++)m.cyl(0,-h/2-3.3-i*.69,0,r*.83,.18,brass)
      for(const side of sides)m.box(side*w*.43,-h/2-1.55,0,.2,3.1,l*.83,iron)
      break
    case 'lift':case 'basket':
      panel(m,w,h,l,kind==='basket'?oak:iron,gold)
      for(const side of sides) {
        m.box(side*w*.43,h*.514,0,.12,.025,l*.76,gold,'light')
        for(const z of [-l*.42,l*.42]) {
          const x=side*(w/2+.08)
          m.cyl(x,3,z,.062,6,black)
          for(let i=0;i<12;i++)m.ring(x,.3+i*.48,z,.15,.04,brass,true).rotation.y=i%2*pi*.5
          m.bar([x,0,z],[x-side*.71,-h,z],.13,bronze)
        }
      }
      break
    case 'drum':
      for(const z of [-l*.48,0,l*.48])m.ring(0,0,z,w*.5,.19,brass,true)
      circle(24,(a,i)=>{
        const x=w*.5*cos(a),y=h*.5*sin(a)
        m.box(x,y,0,.13,w*pi/24,l,i%2?iron:navy).rotation.z=a
        m.box(x*.987,y*.987,0,.13,.078,l*.96,i%3===0?enamel:oil).rotation.z=a
        for(const z of [-l*.42,l*.42])m.orb(x*.98,y*.98,z,.11,.11,.11,gold)
      })
      break
    case 'minute':case 'second': {
      const isRed=kind==='second', long=l>w, len=long?l:w, narrow=long?w:l
      const a=long?0:pi*.5
      m.box(0,0,0,narrow,h,len,isRed?red:brass,undefined,true).rotation.y=a
      m.box(0,h*.49,0,narrow*.13,.025,len*.95,isRed?rust:gold).rotation.y=a
      const x=len*.4*sin(a),z=len*.4*cos(a)
      if(isRed) m.cyl(x,0,z,narrow*1.47,h*.97,red)
      else for(const side of sides) m.box(x+side*w*.19*cos(a),h*.5,z-side*l*.19*sin(a),.145,.024,narrow*.86,gold).rotation.y=a-side*.44
      m.cyl(-x,h*.48,-z,narrow*.41,.043,oil,1,12);m.cyl(-x,h*.5,-z,narrow*.32,.045,gold,1,8)
      break
    }
    case 'post':
      m.cyl(0,0,0,r*.85,h,walnut,1,8)
      for (const y of [-.42,-.34,.35,.42])m.cyl(0,h*y,0,r,h*.055,brass)
      m.box(0,0,-r*.85,.12,h*.58,.12,gold)
      break
    case 'bell':bell(m,r,h);break
    default:panel(m,w,h,l,walnut,brass)
  }
}
function bell(m:Workshop,r:number,h:number){
  const profile=[new T.Vector2(.01,.325),new T.Vector2(.46,.228),new T.Vector2(.66,-.245),new T.Vector2(.94,-.405),new T.Vector2(1,-.38),new T.Vector2(.76,-.19),new T.Vector2(.57,.28),new T.Vector2(.37,.4),new T.Vector2(.01,.405)]
  m.piece(form('bell',()=>new T.LatheGeometry(profile,28)),0,0,0,r,h,r,patina,'brass')
  for(const [y,t] of [[-.36,.968],[-.21,.78],[.15,.624],[.25,.59]])m.ring(0,h*y,0,r*t,.045*r,brass)
  circle(12,(a,i)=>m.box(r*.704*sin(a),0,r*.704*cos(a),r*.14,h*.11,.10,i%2?brass:bronze).rotation.set(.3,a,pi/4,'YXZ'))
  m.cyl(0,.44*h,0,r*.22,h*.1,bronze)
  m.cyl(0,-.05*h,0,r*.06,h*.66,oil)
  m.orb(0,-h*.39,0,r*.18,h*.11,r*.18,brass)
}
type Animate=(t:number,state:TowerState)=>void
function sceneryRig(s:Section) {
  const m=new Workshop(),root=new T.Group(),animations:Animate[]=[]
  root.name=s.id
  function at(f:number,side=0,dy=0,base=m,yaw=0,along=false) {
    const d=Math.min(s.length,Math.max(0,f*s.length)),p=s.at(d,side,dy)
    base.place(p.x,p.y,p.z,p.yaw+yaw,along?p.pitch:0,along?p.roll:0)
    return p
  }
  function animated(name:string,part:Workshop,f:number,side:number,dy:number,fn:(g:T.Group,t:number,state:TowerState)=>void){
    const g=part.make(name),p=s.at(s.length*f,side,dy)
    const pivot=new T.Group();pivot.position.copy(p);pivot.rotation.y=p.yaw;pivot.add(g);root.add(pivot)
    animations.push((t,state)=>fn(g,t,state))
    return g
  }
  const edge=(f:number,extra=0)=>s.width(s.length*f)*.5+extra
  return {s,m,root,animations,at,animated,edge}
}
type Rig=ReturnType<typeof sceneryRig>

function clockScene({s,m,at,edge,animated}:Rig) {
  const n=s.index%10
  sweep(6,(u,i)=>{
    const f=.51+u*.81,side=i%2?1:-1
    at(f,side*edge(f,1.65))
    m.cyl(0,-2,0,.58,17,walnut,1,8)
    for(const y of [-3,0,3,5])m.cyl(0,y,0,.67,.34,brass,1,8)
    m.bar([0,3,0],[-side*.92,3.5,0],.1,bronze)
    m.cyl(-side*.85,2.82,0,.27,1,enamel,.84,8,'light')
    m.cyl(-side*.85,3.4,0,.42,.29,brass,.35,8)
    m.cyl(-side*.85,2.27,0,.36,.18,oil)
    at(f,side*edge(f,-.7),.022,m,0,true)
    m.orb(0,0,0,.44,.012,1.16,oil)
    m.orb(-.12,0,1.22,.12,.009,.13,oil)
  })
  if(n===0||n===1||n===5){
    for(const side of sides){
      const g=new Workshop(), f=side===1?.41:.69, r=n===5?11:6
      gear(g,r,1.12)
      animated('Escapement',g,f,side*edge(f,r+1),4,(node,t)=>node.rotation.set(pi/2,side*.32,t*.24*side,'YXZ'))
      at(f,side*edge(f,r+1),4); m.bar([0,0,-5],[0,0,5],.8,bronze)
    }
  }
  if(n===2)for(let i=0;i<3;i++){
    const f=.34+.22*i
    at(f,0,.05,m,0,true)
    sweep(15,(u,j)=>m.box(u*9,.01,-u*u*2,.069,.02,j%3===1?1.3:.65,gold).rotation.y=u*.45)
    m.bar([-8,7,0],[8,7,0],.27,brass)
    for(const side of sides)m.bar([side*7,-5,0],[side*7,7,0],.28,walnut)
  }
  if(n===3||n===4){
    for(const side of sides){
      const f=.59, x=side*edge(f,3)
      at(f,x,2)
      for (const j of sides)m.cyl(j*1.6,0,0,.14,26,bronze)
      m.cyl(0,10,0,1.8,.65,brass,1,24).rotation.x=pi/2
      m.ring(0,10,-.37,1.41,.13,gold,true)
      const wt=new Workshop()
      for(let i=0;i<7;i++)wt.box(0,i*.61,0,2.6,.57,2,i===5?bronze:iron,undefined,true)
      animated('Counterweight',wt,f,x,-3,(g,t)=>g.position.y=4.5*sin(t*.45)*side)
    }
  }
  if(n===6){
    const p1=s.at(30),p2=s.at(30+Math.min(220,s.length-30)*.25)
    m.place((p1.x+p2.x)/2,p1.y,(p1.z+p2.z)/2)
    m.cyl(0,2,0,1.3,36,navy,1,14)
    for(let i=0;i<8;i++)m.cyl(0,-14+i*4.5,0,1.56,.5,brass)
  }
  if(n===7||n===8){
    at(.55,0,-3.5)
    m.cyl(0,0,0,16,.54,enamel,1,48)
    m.ring(0,.3,0,15.7,.31,brass)
    circle(60,(a,i)=>m.box(14*sin(a),.31,14*cos(a),i%5?.105:.33,.04,i%5?.9:2.4,oil).rotation.y=a)
    m.cyl(0,.36,0,1.26,.32,brass)
    m.ring(0,.49,0,1.05,.08,oil)
  }
  if(n===9){
    at(.65,0,11)
    m.box(0,0,0,17,.56,.71,walnut)
    for(const side of sides) m.bar([side*7,-14,0],[side*7,0,0],.35,walnut)
    const wave=new Workshop()
    wave.ring(0,0,0,1,.023,gold,false,'light')
    animated('Chime wave',wave,.65,0,.14,(g,t)=>{g.scale.setScalar(.01+((t+1)%2)*6);g.visible=t%10<6})
  }
  const motes=new Workshop()
  circle(50,(a,i)=>motes.orb(sin(a)*7,2+sin(i*.63)*2,cos(a)*24,.022,.022,.022,gold,'light'))
  animated('Amber dust',motes,.47,0,.74,(g,t)=>{g.position.y=.45*sin(t*.53);g.rotation.y=t*.032})
}

export function model(d:Device):T.Object3D{
  const m=new Workshop()
  if(d.kind==='boost')orbitalModel(m,d)
  else if(d.section<70)clockwork(m,d)
  else if(d.section<80)mountain(m,d)
  else if(d.section<90)ruins(m,d)
  else orbitalModel(m,d)
  return m.make(d.id+' '+d.kind)
}
export function scenery(s:Section):T.Object3D{
  const rig=sceneryRig(s)
  if(s.index<70)clockScene(rig)
  else if(s.index<80)snowScene(rig)
  else if(s.index<90)ruinScene(rig)
  else orbitalScene(rig)
  rig.root.add(rig.m.make(s.id+' stationary'))
  rig.root.userData.animate=(t:number,state:TowerState)=>rig.animations.forEach(fn=>fn(t,state))
  return rig.root
}
function mountain(m:Workshop,d:Device) {
  const {w,h,l,kind}=d
  if(kind==='ice'||kind==='glass'){
    panel(m,w,h,l,kind==='ice'?0x2b9eaf:0x618fcb,frost)
    m.box(0,h*.49,0,w*.987,.04,l*.97,ice,'veil')
    for(const side of sides) sweep(6,(u,i)=>{
      m.crag(side*w*.46,.506*h,u*l*.87,.16,.037,.28,i%2?snow:frost,i)
    })
    fault(m,w,h*.5+.036,l,frost,d.i)
  }else if(kind==='cablecar'){
    panel(m,w,h,l,frost,red)
    m.box(0,-2.45,0,w*.96,4.58,l*.955,red,undefined,true)
    m.box(0,-2,0,w*.97,2.25,l*.968,0x234455,'wet',true)
    for(const side of sides) {
      for(const y of [-3.36,-.64])m.box(0,y,0,w*.984,.12,l*.977,steel)
      sweep(6,u=>m.box(side*w*.485,-2,u*l*.85,.15,2.5,.2,black))
      sweep(5,u=>m.box(u*w*.88,-2,side*l*.48,.17,2.5,.13,red))
      m.bar([side*w*.44,-1.2,0],[side*(w*.5+.8),1.5,0],.22,iron)
      m.bar([side*(w*.5+.8),1.5,0],[side*(w*.5+.8),7,0],.20,black)
      m.cyl(side*(w*.5+.8),7,0,.44,.41,iron).rotation.z=pi/2
      for(const x of sides)m.orb(x*w*.36,-3.66,side*l*.48,.29,.19,.13,enamel,'light')
    }
  }else if(kind==='snowball'){
    m.piece(form('boulder',()=>new T.IcosahedronGeometry(1,1)),0,0,0,w*.489,h*.489,l*.489,snow)
    circle(22,(a,i)=>{
      const y=.8*sin(i*2.73),rad=Math.sqrt(1-y*y)*.445
      m.crag(w*rad*sin(a),h*y*.44,l*rad*cos(a),.27,.24,.24,i%3===0?0xaec8d2:frost,i)
    })
  }else if(kind==='icicle'){
    m.cyl(0,0,0,w*.48,h,ice,.016,6).rotation.x=pi
    m.cyl(0,-h*.385,0,w*.128,h*.23,frost,.012,6).rotation.x=pi
    m.cyl(-.08,h*.29,.12,w*.29,h*.46,frost,.013,5,'veil').rotation.x=pi+.095
  }else if(kind==='wind'){
    for(const side of sides){
      const x=side*(d.section===74?3.42:2.12)
      m.cyl(x,-.7,0,.061,4,iron)
      m.box(x,1.02,0,.12,.63,.91,orange)
      m.cyl(x,1.37,0,.14,.15,frost,1,10,'light')
      sweep(3,u=>m.bar([x,.9+u*.5,.4],[x+.84,.8+u*.4,1.5],.043,frost))
    }
  }else if(kind==='avalanche'){
    m.box(0,0,0,w*.9,h*.76,l*.86,snow,undefined,true)
    circle(32,(a,i)=>{
      m.crag(.424*w*sin(a),h*.32*sin(i*2),l*.36*cos(a),1.9,1.71,1.55,i%2?snow:frost,i)
      m.crag(.46*w*sin(a),h*.43*sin(i*2),l*.55+.66*cos(i*7),.22,.38,.54,frost,i)
    })
  }
}
function snowScene({s,m,at,edge,animated}:Rig) {
  const n=s.index%10
  const count=n===2?36:n===8?26:10
  sweep(count,(u,i)=>{
    const f=.5+.88*u,side=i%2?1:-1
    if(n!==4 && n!==6){
      const height=(n===8?13:6)+4*sin(i*1.2)
      at(f,side*edge(f,7))
      m.crag(0,-2,0,4.9,height,6,glacier,i)
      m.crag(0,height*.45-2,0,4.34,height*.62,5.89,snow,i)
      m.crag(1,height*.88-2,0,1.34,height*.4,2.2,frost,i)
    }
    at(f,side*edge(f,.42))
    m.cyl(0,.82,0,.087,2.33,orange)
    m.cyl(0,1.66,0,.09,.24,frost,1,8,'light')
    if(n===2){
      m.box(0,1.47,0,1.5,1.23,.097,frost)
      for(const a of sides)m.box(0,1.47+a*.228,-.056,.96,.23,.055,red).rotation.z=side*a*.55
    }
    if(n===7){
      m.box(side*.56,1.57,0,1.16,.74,.05,orange)
      m.box(side*.84,1.57,-.042,.13,.72,.04,frost)
    }
  })
  if(n===1){
    for(const side of sides) sweep(6,u=>{
      at(.5+u*.44,side*edge(.5,1.2))
      m.crag(0,-1.1,0,.88,3.44,1.87,ice,u*15)
      m.crag(0,1,0,.44,1.98,1,frost,u*15)
    })
  }
  if(n===3){
    at((s.length-12)/s.length)
    for(const x of [-3,0,3]){
      m.cyl(x,1.63,0,1.97,.92,glacier).rotation.x=pi/2
      m.cyl(x,1.63,-.48,1.75,.02,black).rotation.x=pi/2
      m.ring(x,1.63,-.5,1.68,.12,orange,true)
    }
  }
  if(n===4){
    for(let i=0;i<=15;i++){
      const f=(30+6*i)/s.length
      at(f)
      for(const side of sides) {
        const x=side*2.84
        m.cyl(x,.55,0,.116,2.5,oak)
        m.cyl(x,1.73,0,.14,.193,steel)
        if(i!==15) {
          const a=s.at(30+6*i,x,1.55),b=s.at(36+6*i,x,1.55)
          m.place(0,0,0)
          m.bar([a.x,a.y,a.z],[b.x,b.y,b.z],.092,black)
          at(f)
        }
      }
      if(i<15) {
        const a=s.at(30+6*i),b=s.at(36+6*i)
        m.place((a.x+b.x)/2,(a.y+b.y)/2-.045,(a.z+b.z)/2,a.yaw,-Math.atan2(b.y-a.y,6))
        sweep(9,(u,j)=>m.box(0,0,u*5.34,5.51,.12,.61,j%2?0x6a402d:0x8f5937,'wet'))
      }
    }
  }
  if(n===5) {
    sweep(10,(u,i)=>{
      const f=.51+u*.75
      at(f)
      m.ring(0,-.3,0,6.63,.94,ice,true,'veil')
      for (const side of sides){
        m.crag(side*5.42,1,0,2,5.4,3,glacier,i)
        m.cyl(side*3.6,4.54,0,.44,2.74+sin(i),frost,.011,6).rotation.x=pi
      }
    })
  }
  if (n===6) for(const side of sides){
    at(30/s.length,side*4.8)
    m.cyl(0,17,0,.23,45,iron)
    m.box(0,37,0,1.22,1.33,13.72,red)
    for(const z of [-6,6])m.orb(0,37.77,z,.22,.22,.22,red,'light')
  }
  if(n===9) {
    at(.41,edge(.41,10))
    for(const side of sides) m.bar([side*3,-8,0],[side*.69,8,0],.38,red)
    sweep(8,(u,i)=>m.bar([i%2?2:-2,u*14,0],[i%2?-2:2,u*14+2,0],.1,frost))
    m.cyl(0,9,0,1.3,1.61,iron)
    m.cyl(0,10.25,0,1.27,2.51,white,5,28)
    m.cyl(0,11.58,0,6.34,.15,frost,1,28)
    m.ring(0,11.74,0,6.37,.16,glacier)
    circle(12,a=>m.bar([0,11.71,0],[6.24*cos(a),11.71,6.24*sin(a)],.072,steel))
    for (const side of sides)m.bar([side*5.2,11.72,0],[0,14.9,0],.093,iron)
    m.orb(0,14.9,0,.39,.68,.39,red)
  }
  const flurry=new Workshop()
  circle(80,(a,i)=>flurry.box(9*sin(a),4*sin(i*2.4),s.length*.42*cos(a),n===7?.74:.094,.041,.046,frost,'light'))
  animated('Snow drift',flurry,.5,0,3,(g,t)=>{g.position.set(3*sin(t),1.5*cos(t*.85),t%6-3)})
}
function pillar(m:Workshop,x:number,y:number,z:number,r:number,h:number){
  m.cyl(x,y+h*.5,z,r,h,ivory,.82,12)
  circle(8,a=>m.cyl(x+.84*r*cos(a),y+h*.5,z+.84*r*sin(a),r*.15,h*.85,0xeee1c8,.64,6,'stone'))
  for(const t of [.05,.88,.97])m.cyl(x,y+h*t,z,r*1.23,h*.074,t===.88?amber:stone,1,10)
  for(let i=0;i<4;i++)m.crag(x+r*.65*sin(i*4),y+h*.925,z+r*.91*cos(i*4),r*.51,h*.091,r*.67,moss,i)
}
function floatingRoot(m:Workshop,w:number,l:number,h:number,cracked:boolean) {
  m.cyl(0,-h*.58,0,.13*w,h*.97,stone,3.1,7).scale.z*=l/w
  circle(7,(a,i)=>{
    const x=w*.3*cos(a),z=l*.31*sin(a)
    m.crag(x,-h*.32,z,w*.18,h*(.22+.18*cos(i)),l*.22,i%2?stone:ivory,i)
    m.crag(x*1.21,-.48,z*1.12,.77,.42,.81,i%2?lichen:moss,i)
    const tip:Point=[x*.95,-1.6-h*(.31+.28*sin(i)),z*.77]
    m.bar([x*1.19,-.58,z*1.23],tip,.081,moss)
    if(cracked)m.bar([x*1.31,-.38,z*1.32],[x,-h*.53,z],.063,amber,'light')
  })
}
function plate(m:Workshop,d:Device){
  const {w,h,l,i}=d
  panel(m,w,h,l,navy,orange)
  for(const side of sides){
    m.box(side*w*.47,h/2+.016,0,.087,.022,l*.98,orange,'light')
    m.box(side*w*.32,h/2+.022,0,.095,.017,l*.76,white)
  }
  if(d.section===96){
    // Seven segment number, facing a driver approaching along +Z.
    const digits=[[1,2],[0,1,6,4,3],[0,1,6,2,3],[5,6,1,2]]
    const segments=[[0,.54],[1,.27],[1,-.27],[0,-.54],[-1,-.27],[-1,.27],[0,0]]
    for(const k of digits[i]??digits[0]){
      const [x,z]=segments[k]
      m.box(-x*.23,h/2+.039,z,x===0?.46:.095,.014,x===0?.09:.53,frost,'light')
    }
  }else {
    m.ring(0,h/2+.025,0,.55,.047,amber)
    circle(6,a=>m.bar([0,h/2+.027,0],[.53*cos(a),h/2+.027,.53*sin(a)],.041,brass))
  }
}
function ruins(m:Workshop,d:Device){
  const {kind,w,l,h,i}=d
  const radius=Math.min(w,l)/2
  switch(kind){
    case 'rune':case 'slab':
      panel(m,w,h,l,i%2?ivory:0xbcb49a,jade)
      for(const side of sides){
        m.box(side*w*.375,h/2+.014,0,.15,.022,l*.72,amber)
        m.box(0,h/2+.014,side*l*.375,w*.72,.022,.15,amber)
        m.crag(side*w*.46,-h*.42,side*l*.44,.54,.31,.63,moss,i)
      }
      if(kind==='slab')fault(m,w,h*.5+.03,l,stone,i)
      break
    case 'temple':
      m.cyl(0,0,0,radius,h,ivory,1,36)
      for(const ratio of [.52,.77,.9])m.ring(0,h*.43,0,radius*ratio,.13,amber)
      circle(6,a=>{
        const x=10*cos(a),z=10*sin(a)
        pillar(m,x,h/2,z,.54,5)
        m.box(x,h/2+5,z,1.46,.58,4.38,ivory).rotation.y=-a
        m.box(x,h/2+5.35,z,1.52,.19,4.57,amber).rotation.y=-a
      })
      break
    case 'rock':
      panel(m,w,h,l,lichen,amber)
      floatingRoot(m,w,l,6,true)
      for(const side of sides) sweep(5,(u,j)=>m.crag(w*.47*side,-.19,l*u*.86,.56,.33,.61,j%2?moss:lichen,j+i))
      break
    case 'pillar':
      pillar(m,0,-7,0,radius*.67,7)
      m.cyl(0,0,0,radius,h,ivory,1,24)
      for(let j=0;j<6;j++)m.cyl(0,-j-1,0,radius*.74,.082,amber)
      m.ring(0,h*.44,0,radius*.91,.071,amber)
      break
    case 'spring':
      panel(m,w,h,l,0x36864e,amber)
      sweep(23,u=>m.box(0,h/2+.016,l*u*.88,w*.92,.028,.074,0x224c2a))
      for(const r of [1.7,2.6,3.65])m.ring(0,h/2+.066,0,r,.052,frost,false,'light')
      for(const side of sides)for(const edge of sides){
        const x=w*.37*side,z=l*.37*edge
        m.cyl(x,-2.11,z,.34,3.65,iron)
        for(let k=0;k<8;k++)m.cyl(x,-.5-k*.41,z,.7,.23,amber,.83)
      }
      break
    case 'plate':plate(m,d);break
    case 'bridge':
      panel(m,w,h,l,ivory,amber)
      sweep(8,u=>m.box(0,h/2+.021,u*l*.88,w*.92,.027,.093,stone))
      for(const side of sides) m.box(side*w*.43,h/2+.026,0,.12,.029,l*.98,mint,'light')
      break
    case 'hand':palm(m,1,w,l);break
  }
}
function palm(m:Workshop,side:number,w:number,l:number){
  m.box(0,-1.12,0,w,2.12,l,ivory,'stone',true)
  m.ring(0,-.01,0,w*.34,.14,amber)
  m.ring(0,-.02,0,w*.28,.1,gold)
  for(let j=0;j<4;j++){
    const x=(j-1.5)*w*.24,len=(4+sin(j))*.15*l
    m.box(x,-1.17,side*(l*.5+len*.38),w*.217,1.92,len,ivory,'stone',true)
    m.box(x,-1.18,side*(l*.5+len*.59),w*.221,1.99,.22,stone)
    m.box(x,-1.14,side*(l*.5+len*.86),w*.203,1.79,.21,amber)
  }
  m.box(-w*.5,-1.4,side*l*.26,w*.27,1.84,l*.63,ivory,'stone',true).rotation.y=-side*.67
}
function colossus({s,m,at}:Rig) {
  const f=100/s.length
  at(f,16,-12)
  m.crag(0,-26,0,23,38,30,ivory)
  m.cyl(0,-39,0,17,25,stone,1.2,9)
  for(const y of [-41,-38,-36])m.cyl(0,y,0,21,.82,amber,1,12)
  m.cyl(0,3,0,10,17,ivory,1,9)
  m.crag(0,18,0,14,17,15,ivory,1)
  m.cyl(0,28,0,13,4,amber,1,9)
  m.cyl(0,32,0,12,5,stone,.6,8)
  m.box(-10.6,17,0,3.65,8,3,stone,'stone',true)
  m.box(-9.55,11,0,3.45,1.58,9.5,stone)
  for (const side of sides){
    m.box(-10.74,20,side*5,2.46,1.67,7.51,amber).rotation.x=.26*side
    m.box(-11.05,18,side*5,2.31,.71,4.1,cyan,'light')
    m.bar([2,-49,side*9],[1,-68,side*15],11,ivory)
    m.bar([1,-68,side*15],[0,-130,side*17],8,stone)
    m.box(-5,-132,side*17,30,6,16,ivory,'stone',true)
    m.ring(-9,18,side*13,3,.6,gold,true).rotation.y=pi/2
    m.bar([0,-3,side*13],[-16,2.15,side*39],7.2,ivory)
    m.bar([-16,2.15,side*39],[-16,6,side*61],4.75,stone)
    for(let i=0;i<3;i++)m.cyl(-16,5.46,side*(52+2*i),5.1,.71,i===1?jade:amber).rotation.x=pi/2
    at((100+side*65)/s.length,0,-.22,m,0,true)
    palm(m,side,10,12)
    at(f,16,-12)
  }
}

function ruinScene(rig:Rig){
  const {s,m,at,animated,edge}=rig,n=s.index%10
  sweep(n===0?12:7,(u,i)=>{
    const f=.54+u*.81,side=i%2?1:-1
    at(f,side*edge(f,3.2),-1.1)
    floatingRoot(m,5.8+Math.sin(i)*2,7.8,6+(i%3)*3,true)
    m.crag(0,-.6,0,3.7,1.2,4.7,ivory,i)
    for(let k=0;k<5;k++)m.bar([k*.25,0,1],[k*.35,-1.8-k*.45,2.1],.061,lichen)
    if(n===2||n===7||i%3===0)pillar(m,0,-.9,0,.42,2.7+(i%4)*.55)
    m.box(0,.02,0,2.6,.32,2.26,jade,'stone',true)
  })
  if(n===4){
    for(let i=0;i<7;i++){
      const f=.36+i*.067
      at(f,edge(f,.7),-3)
      m.crag(.9,2,0,2.5,9,5,stone,i)
      const water=new Workshop()
      sweep(13,(u,k)=>water.box(-.22+k%3*.06,0,u*6,.112,11+sin(k)*2,.3,k%2?ice:cyan,'veil'))
      animated('Waterfall ribbons',water,f,edge(f,0.49),.8,(o,t)=>{o.position.y=-.45+.45*Math.sin(t*5+i)})
    }
  }
  if(n===5){
    const whorl=new Workshop()
    for(let j=0;j<25;j++){
      const a=j*.67
      whorl.orb(3*sin(a),j*.36,3*cos(a),.13,.21,.13,white,'light')
    }
    animated('Updraft',whorl,.54,0,1,(g,t)=>{g.rotation.y=t*.9;g.position.y=1.8*Math.sin(t*1.2)})
  }
  if(n===6)colossus(rig)
  if(n===7){
    for(const f of [.35,.72]){
      at(f)
      const span=edge(f,.5)
      for(const side of sides){
        pillar(m,side*span,-.8,0,.68,6)
        m.ring(side*span,4.6,-.77,.87,.12,brass,true)
      }
      m.box(0,5.8,0,span*2+1.3,.63,1.21,ivory,'stone',true)
      m.box(0,5.97,-.56,span*1.9,.14,.16,amber)
    }
  }
  if(n===9){
    at(.76,0,6)
    for(const r of [7,8.1])m.ring(0,0,0,r,.23,gold,true)
    circle(24,(a,i)=>m.crag(8*sin(a),8*cos(a),0,.36,.42,.17,i%3?amber:cyan,i))
    for(const side of sides)m.bar([side*8,-1,0],[side*9,-8,1],.46,stone)
  }
}

function orbitalModel(m:Workshop,d:Device){
  const {w,h,l,kind}=d
  if(kind==='plate'){plate(m,d);return}
  if(kind==='asteroid'){
    m.crag(0,-5.45,0,w*.49,5,l*.48,0x837a75,d.i)
    circle(13,(a,j)=>m.crag(.365*w*cos(a),-2-(j%4)*.66,.365*l*sin(a),.72,1.4,.72,j%2?steel:stone,j))
    m.cyl(0,0,0,w/2,h,white,1,24)
    m.ring(0,h/2+.016,0,w*.39,.075,cyan)
    return
  }
  if(kind==='boost'){
    panel(m,w,.06,l,navy,cyan)
    sweep(10,u=>m.box(w*.89*u,.038,0,.38,.032,l*.62,cyan,'light'))
    return
  }
  if(kind==='gravity'||kind==='turn')return
  if(kind==='bulkhead'){
    m.box(0,0,0,w,h,l,white,'paint',true)
    for(let i=0;i<6;i++){
      const x=(i-2.5)*w/6
      m.box(x,0,-l/2,w/6-.06,h*.83,.06,i%2?white:steel,'steel',true)
      m.box(x,h*.21,-l/2-.08,w/6-.2,.053,.023,cyan,'light')
    }
    for(const side of sides)m.bar([side*w*.39,-h*.48,l*.53],[side*w*.39,h*.46,l*.53],.14,navy)
    return
  }
  panel(m,w,h,l,kind==='solar'?0x14365e:white,cyan)
  if(kind==='solar') {
    for(let x=0;x<6;x++)for(let z=0;z<8;z++) {
      const c=(x+z)%3===0?0x255b92:0x173c65
      m.box(((x+.5)/6-.5)*w,h*.5+.012,((z+.5)/8-.5)*l,w*.151,.027,l*.112,c,'wet')
    }
    m.bar([-w*.57,-h*.6,0],[w*.57,-h*.6,0],.196,steel)
  } else for(const side of sides){
    m.box(side*w*.465,h*.5+.029,0,.09,.035,l*.94,cyan,'light')
    for(let i=0;i<8;i++) {
      const z=(i-3.5)*l/8
      m.box(side*w*.47,-h*.31,z,.30,.11,l/16,navy)
      m.cyl(side*w*.41,h*.5+.015,z,.071,.04,steel,1,8)
    }
    if(kind==='lift')m.box(side*w*.46,-h-1.7,0,.29,3.8,l*.64,navy,'steel',true)
    if(kind==='ramp')m.bar([side*w*.45,0,-l/2],[side*w*.45,-1,-l*.32],.13,navy)
  }
}

function orbitalScene({s,m,at,animated,edge,root}:Rig){
  const n=s.index%10
  const casing=(height:number,breadth:number)=>{
    m.box(0,height*.5,0,breadth,height,1.9,white,'paint',true)
    m.box(0,height*.47,-1.02,breadth*.69,height*.63,.11,navy,'paint',true)
    for(let i=0;i<8;i++)m.box(0,1.3+height*.09*i,-1.1,breadth*.55,.1,.051,i%3?cyan:amber,'light')
    for(const side of sides)m.bar([side*breadth*.31,0,.92],[side*breadth*.31,height,.92],.18,steel)
  }
  sweep(6,(u,i)=>{
    const f=.53+u*.83,side=i%2?1:-1
    at(f,side*edge(f,2.7),-1.3)
    casing(n===0?11:3.7,1.6)
    if(n===0)for(const x of [-.65,0,.65])
      m.bar([x,9,0],[x,42,.4],.22,navy)
    m.box(0,-.49,0,3.1,.45,3.5,navy,'steel',true)
    m.bar([-1.3,-.5,1.17],[0,1.8,.6],.09,steel)
  })
  if(n===2 || n===5 || n===8){
    const count=n===8?11:8
    sweep(count,(u,i)=>{
      const f=.47+u*.68,r=edge(f,1.5)
      at(f,0,r*.38)
      m.ring(0,0,0,r,.32,white,true)
      m.ring(0,0,-.117,r*.95,.081,cyan,true,'light')
      circle(16,(a,j)=>{
        if(n===5&&j>8) return
        m.box(r*sin(a),r*cos(a),.31,.93,.24,.87,j%4?steel:navy,'paint',true).rotation.z=-a
      })
    })
    if(n===2){
      const wheel=new Workshop()
      for(const radius of [45,48.5,50.2])wheel.ring(0,0,0,radius,.66,white,true)
      circle(16,(a,i)=>{
        const x=cos(a),y=sin(a)
        wheel.bar([x*38,y*38,-3],[x*51,y*51,-3],.47,navy)
        wheel.box(x*47,y*47,0,3.5,7.4,4.8,i%2?white:steel,'paint',true).rotation.z=a
      })
      animated('Station ring',wheel,.38,30,25,(o,t)=>{o.rotation.z=t*.09})
    }
  }
  if(n===1){
    sweep(6,(u,i)=>{
      at(.52+u*.75,0,-4.85)
      for(const side of sides)m.bar([side*7,0,-5],[-side*7,0,5],.086,cyan,'light')
      m.bar([-7,0,0],[7,0,0],.13,steel)
    })
  }
  if(n===3||n===4){
    sweep(9,(u,i)=>{
      const f=.52+u*.86,side=i%2?1:-1
      at(f,side*edge(f,6.8),-3+sin(i)*2)
      if(n===4)for(let j=0;j<4;j++)m.crag(2*sin(j),0,2*cos(j),2.7,2,3.5,0x837772,j+i)
      else for(let j=0;j<4;j++)for(let k=0;k<4;k++){
        const b=m.box((j-1.5)*1.14,0,(k-1.5)*1.3,1.08,.16,1.24,0x1b4974,'wet')
        b.rotation.z=.11*side
      }
    })
  }
  if(n===9){
    at(60/s.length,0,0)
    for(const side of sides){
      m.bar([side*11,0,6],[side*11,8.2,6],.33,navy)
      m.bar([side*11,8.2,6],[side*3.2,8.2,6],.24,white)
      m.box(side*6.2,6.37,6,6.8,2.5,.25,0xe9d5a5,'paint',true)
      m.box(side*6.2,6.05,5.84,6.55,.51,.09,red,'paint',true)
      for(let i=0;i<4;i++){
        const z=3+i*2.7
        m.bar([side*7.3,0,z],[side*7.3,1.04,z],.12,steel)
        m.bar([side*7.3,1.04,z],[side*7.3,1.04,z+2.7],.142,red)
      }
    }
    m.box(0,1.79,5.1,3.55,3.58,1.45,mint,'paint',true)
    m.box(0,2.27,4.33,2.92,1.93,.16,navy,'paint',true)
    m.box(0,.69,4.23,1.48,.32,.3,black,'rubber',true)
    m.ring(0,2.36,4.175,.69,.10,gold,true,'light')
    const label=document.createElement('canvas')
    label.width=256;label.height=256
    const ctx=label.getContext('2d')!
    ctx.font='900 103px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillStyle='#f9d78b';ctx.fillText('100',128,128)
    const inscription=new T.Mesh(new T.PlaneGeometry(1.7,1.7),
      new T.MeshBasicMaterial({map:new T.CanvasTexture(label),transparent:true,depthWrite:false,side:T.DoubleSide}))
    const end=s.at(60,0,2.36)
    inscription.position.set(end.x+4.14*Math.sin(end.yaw),end.y,end.z+4.14*Math.cos(end.yaw))
    inscription.rotation.y=end.yaw+pi
    root.add(inscription)
    const coin=new Workshop()
    coin.cyl(0,0,0,.34,.069,gold,1,22).rotation.x=pi/2
    coin.ring(0,0,-.039,.285,.025,amber,true)
    animated('100 won coin',coin,60/s.length,0,2.36,(g,t,state)=>{
      g.visible=state.parked>=state.players
      g.position.set(0,-Math.min(1.66,(t%2)**2*2.2),4.08);g.rotation.y=t*3
    })
  }
}
