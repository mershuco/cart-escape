// Industrial components for the warehouse, construction site and railway.
// Unit meshes and their colours are baked once per rigid assembly.
import * as T from 'three'
import { poseAt } from '../shared/devices'
import type { Pose, Section, Device, TowerState } from '../shared/tower'

type Point=[number,number,number]
const silver=0x9eb3c2, bare=0xdce3dd, steel=0x536273, ink=0x152235, rubber=0x18191e,
  white=0xf3f4ec, amber=0xffa225, safety=0xffbe26, red=0xe54a37, cyan=0x53dcf0,
  navy=0x233a54, blue=0x2279b4, oxide=0xa5482c, teal=0x287865
const sides=[-1,1]
const tau=2*Math.PI
const unitCube=new T.BoxGeometry()
const broadDisc=new T.CylinderGeometry(1,1,1,40)
const drum=new T.CylinderGeometry(1,1,1,12)
const bolt=new T.CylinderGeometry(1,1,1,6)
const hoop=new T.TorusGeometry(1,.085,5,18)
const up=new T.Vector3(0,1,0)
const v=(p:Point)=>new T.Vector3(...p)
const bareStyle=[.90,.32], paintStyle=[0,.52], rubberStyle=[0,.90], cementStyle=[0,.85], brassStyle=[.85,.38]
type Finish='paint'|'steel'|'rubber'|'cement'|'brass'|'light'|'glass'
const styles={paint:paintStyle,steel:bareStyle,rubber:rubberStyle,cement:cementStyle,brass:brassStyle,light:paintStyle,glass:[0,.18]}
const steelTint=0x8496a4
// Jewellery-scale facets on pipes and chamfered edges. Joining indexed buffers
// preserves hard normals at panel seams and smooth shading on roller barrels.
class Fabricator {
  readonly surfaces=new Map<Finish,{position:number[], normal:number[], color:number[], index:number[]}>()
  readonly origin=new T.Matrix4()
  place(p:Pose){
    this.origin.makeRotationFromEuler(new T.Euler(p.pitch,p.yaw,p.roll,"YXZ")).setPosition(p.x,p.y,p.z)
  }
  readonly matrix=new T.Matrix4()
  readonly normal=new T.Matrix3()
  readonly pos=new T.Vector3()
  readonly col=new T.Color()
  readonly size=new T.Vector3()
  readonly axis=new T.Quaternion()
  readonly orient=new T.Euler()
  part(geo:T.BufferGeometry,at:Point,size:Point,tint:number,finish:Finish,orientation:Point|T.Quaternion=[0,0,0]) {
    const q=orientation instanceof T.Quaternion?orientation:this.axis.setFromEuler(this.orient.set(...orientation))
    this.matrix.compose(this.pos.set(...at),q,this.size.set(...size)).premultiply(this.origin)
    this.normal.getNormalMatrix(this.matrix)
    this.col.setHex(tint)
    let batch=this.surfaces.get(finish)
    if (!batch) this.surfaces.set(finish,batch={position:[],normal:[],color:[],index:[]})
    const base=batch.position.length/3
    const {position,normal}=geo.attributes
    for (let i=0;i<position.count;i++) {
      const p=this.pos.fromBufferAttribute(position,i).applyMatrix4(this.matrix)
      batch.position.push(p.x,p.y,p.z)
      const n=this.pos.fromBufferAttribute(normal,i).applyNormalMatrix(this.normal)
      batch.normal.push(n.x,n.y,n.z)
      batch.color.push(this.col.r,this.col.g,this.col.b)
    }
    if (geo.index) for (let i=0;i<geo.index.count;i++) batch.index.push(base+geo.index.getX(i))
    else for (let i=0;i<position.count;i++) batch.index.push(base+i)
  }
  panel(x:number,y:number,z:number,w:number,h:number,d:number,c:number,f:Finish='paint',rot:Point=[0,0,0]){
    this.part(unitCube,[x,y,z],[w,h,d],c,f,rot)
  }
  pipe(a:Point,b:Point,r:number,c:number,f:Finish='steel',profile:T.BufferGeometry=drum){
    const delta=v(b).sub(v(a)),length=delta.length()
    if (length<.0001) return
    this.part(profile,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[r,length,r],c,f,this.axis.setFromUnitVectors(up,delta.normalize()))
  }
  bar(a:Point,b:Point,w:number,c:number,f:Finish='paint'){
    this.pipe(a,b,w,c,f,unitCube)
  }
  rim(x:number,y:number,z:number,r:number,c:number,rot:Point=[0,0,0],f:Finish='steel') {
    this.part(hoop,[x,y,z],[r,r,r],c,f,rot)
  }
  // Cut the four vertical corners; use a contrasting skirt for the rolled lip.
  casing(w:number,h:number,d:number,c:number,at:Point=[0,0,0],f:Finish='paint'){
    const [x,y,z]=at, b=Math.min(w*.09,d*.09,.21)
    this.panel(x,y,z,w-2*b,h,d,c,f)
    for (const s of sides) {
      this.panel(x+s*(w-b)/2,y,z,b,h,d-2*b,c,f)
      for (const t of sides) this.panel(x+s*(w/2-b*.52),y,z+t*(d/2-b*.52),b*Math.SQRT2,h,.024,c,f,[0,s*t*Math.PI/4,0])
    }
  }
  bake(group:T.Object3D){
    for (const [style,b] of this.surfaces) {
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(b.position,3))
      geo.setAttribute('normal',new T.Float32BufferAttribute(b.normal,3))
      geo.setAttribute('color',new T.Float32BufferAttribute(b.color,3))
      geo.setIndex(b.index)
      const [metalness,roughness]=styles[style]
      const mat=style==='light'?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}):
        new T.MeshStandardMaterial({vertexColors:true,metalness,roughness,transparent:style==='glass',opacity:style==='glass'?.49:1,depthWrite:style!=='glass'})
      const mesh=new T.Mesh(geo,mat)
      mesh.receiveShadow=style!=='light'
      mesh.name='mill-'+style
      group.add(mesh)
    }
  }
}

type Animator=(time:number,state:TowerState)=>void
const spread=(n:number,len:number,fn:(distance:number,i:number)=>void)=>{
  for(let i=0;i<n;i++) fn(((i+.5)/n-.5)*len,i)
}
const ringSet=(n:number,fn:(a:number,i:number)=>void)=>{for(let i=0;i<n;i++) fn(tau*i/n,i)}
const hash=(n:number)=>Math.abs(Math.sin(n*7.23+3.5)*9556.19)%1
function scuff(m:Fabricator,w:number,d:number,y:number,seed:number,c=bare){
  for(let i=1;i<=9;i++){
    const z=(hash(i-seed)-.5)*.94*d
    const x=(hash(i+seed)-.5)*.91*w
    m.panel(x,y+.008,z,Math.min(.082,w*.023),.01,Math.min(.68,d*.09)*hash(i*5),i%4===0?ink:c,'paint',[0,(hash(i)-.5)*.95,0])
  }
}
function frame(m:Fabricator,w:number,h:number,d:number,c:number){
  m.casing(w,h*.56,d,c,[0,h*.22,0])
  m.casing(w*.98,h*.44,d*.98,steel,[0,-h*.28,0],'steel')
  for(const s of sides) {
    m.panel(s*(w/2-.065),h*.5+.01,0,.105,.022,d-.16,c===amber?ink:amber)
    m.panel(s*(w/2-.011),h*.2,0,.04,h*.24,d*.82,ink)
    spread(4,d*.8,z=>m.panel(s*w/2,h*.2,z,.064,h*.16,.33,white,'light'))
    for (const t of sides) {
      m.panel(s*(w/2-.26),h*.51,t*(d/2-.24),.4,.026,.36,safety)
      m.pipe([s*(w/2-.26),h*.51,t*(d/2-.24)],[s*(w/2-.26),h*.51+.04,t*(d/2-.24)],.073,steel,'steel',bolt)
    }
  }
}
function parcel(m:Fabricator,w:number,h:number,d:number,weak:boolean,seed:number){
  const paper=weak?0xe1dcc7:0xbd874e
  m.casing(w,h,d,paper)
  const y=h*.5+.008
  m.panel(0,y,0,w*.15,.018,d,weak?0xc0af85:0xdfaf71)
  m.panel(0,y+.009,0,.022,.008,d,0x76533c)
  for (const s of sides) {
    m.panel(0,0,d*s*.5,w*.15,h,.018,0xc89a5d)
    m.panel(-.28*w,y,s*.27*d,w*.29,.024,d*.08,0xf3efe7)
    spread(13,w*.23,(x,i)=>m.panel(x-w*.28,y+.017,s*.27*d,w*.009*(1+i%2),.014,d*.063,ink))
    if(weak) for (let i=0;i<4;i++){
      const a:Point=[s*w*(.48-.045*i),y+.012,-d*(.49-.04*i-.05*(i%2))]
      const b:Point=[s*w*(.435-.045*i),y+.012,-d*(.45-.04*i-.05*((i+1)%2))]
      m.bar(a,b,.041,0x776b5e)
    }
  }
  scuff(m,w,d,y,seed,0x967554)
}
function suspension(m:Fabricator,w:number,d:number,h:number,length:number){
  for(const s of sides) for(const t of sides){
    const x=s*(w/2-.2),z=t*(d/2-.2)
    m.panel(x,h/2+.04,z,.39,.08,.41,silver,'steel')
    m.rim(x,h/2+.19,z,.23,bare)
    m.pipe([x,h/2+.36,z],[x*.85,length,z*.86],.046,rubber,'rubber')
    m.pipe([x,h/2+.3,z],[x,h/2+.72,z],.088,safety,'paint')
  }
}
function gantry(m:Fabricator,w:number,h:number,d:number,c:number){
  const bays=Math.max(3,Math.ceil(d/3.4))
  for(const s of sides) {
    const x=s*w*.46
    m.panel(x,-h*.5,0,.24,.26,d,c)
    m.panel(x,-h*.5-1.6,0,.2,.2,d,c)
    spread(bays,d,(z,i)=>{
      m.bar([x,-h*.5-.1,z-d/bays*.5],[x,-h*.5-1.6,z+d/bays*.5],.17,c)
      m.bar([x,-h*.5-.1,z+d/bays*.5],[x,-h*.5-1.6,z-d/bays*.5],.14,c)
      if (i%3===0) m.panel(0,-h*.5-.4,z,w,.22,.36,steel)
    })
  }
}
function cylinder(m:Fabricator,w:number,h:number,d:number,isPress:boolean){
  const r=Math.min(h,d)*.35
  m.pipe([-.43*w,0,0],[.08*w,0,0],r*.66,bare)
  m.pipe([-.05*w,0,0],[.48*w,0,0],r,amber,'paint')
  for(const x of [-.045,.026,.41,.46]) m.pipe([x*w,0,0],[x*w+.1,0,0],r*1.13,steel)
  for(const t of sides) for(const s of sides)
    m.pipe([-.06*w,s*r*.8,t*r*.8],[.46*w,s*r*.8,t*r*.8],.045,silver,'steel',bolt)
  m.casing(w*.12,h,d,ink,[-.44*w,0,0],'rubber')
  m.panel(-.368*w,0,0,.14,h*.88,d*.89,amber)
  spread(5,d*.83,z=>m.panel(-w*.50,0,z,.03,h*.86,d*.074,isPress?0x454348:0x30323a,'rubber'))
  const hose:Point[]=[[.4*w,r,0],[.32*w,r*1.38,.12],[.1*w,r*1.46,.2],[0,r,.1]]
  for(let i=1;i<hose.length;i++)m.pipe(hose[i-1],hose[i],.052,rubber,'rubber',bolt)
}
function warehouse(m:Fabricator,dv:Device){
  const {w,h,l:d,kind}=dv,y=h/2,n=dv.i??0
  switch(kind) {
    case 'package':
    case 'parcel':
      parcel(m,w,h,d,kind==='parcel'?dv.motion==='collapse':!!(n%2),n)
      break
    case 'pusher':
    case 'press':
      cylinder(m,w,h,d,kind==='press')
      break
    case 'limbo':
      m.pipe([-w/2,0,0],[w/2,0,0],Math.min(h,d)/2,safety,'paint')
      spread(8,w,x=>m.pipe([x-.049,0,0],[x+.049,0,0],Math.min(h,d)*.513,rubber,'rubber'))
      for (const s of sides) m.pipe([s*w*.47,0,0],[s*w*.505,0,0],h*.54,silver)
      break
    case 'lift':
      frame(m,w,h,d,steelTint)
      for(const s of sides) {
        m.panel(0,y+.018,s*(d/2-.42),w-.2,.03,.6,safety)
        spread(14,w*.94,x=>m.panel(x,y+.038,s*(d/2-.42),w/34,.018,.63,ink,'paint',[0,.33,0]))
      }
      spread(24,d*.86,z=>m.panel(0,y+.012,z,w*.98,.026,.044,ink))
      spread(12,w,x=>m.panel(x,y+.009,0,.036,.023,d*.89,ink))
      if(dv.section===39) for(const s of sides) for(const t of sides) {
        const x=s*(w/2-.22),z=t*(d/2-.41)
        m.panel(x,2.6,z,.35,5.2,.35,safety)
        m.panel(x,4.75,z,.41,.16,.4,cyan,'light')
        spread(8,4,dy=>m.panel(x,dy+2.42,z,.36,.07,.36,ink))
      }
      break
    case 'sorter': {
      const radius=Math.min(w,d)/2
      const face=broadDisc
      m.pipe([0,-y,0],[0,y,0],radius,steelTint,'paint',face)
      m.pipe([0,-y*.77,0],[0,-.1*y,0],radius+.036,silver,'steel',face)
      m.pipe([0,y,0],[0,y+.031,0],radius*.14,ink,'paint',face)
      m.rim(0,y+.013,0,radius*.108,amber,[Math.PI/2,0,0],'paint')
      ringSet(24,(a,i)=>{
        const point=(r:number,da=0):Point=>[radius*r*Math.cos(a+da),y+.02,radius*r*Math.sin(a+da)]
        m.bar(point(.19),point(.96),.054,i%3===0?white:steel)
        m.bar(point(.89),point(.89,.21),.095,i%3===0?amber:bare)
        if(i%3===0) m.bar(point(.89,.21),point(.83,.155),.1,amber)
      })
      scuff(m,w*.63,d*.63,y,n,silver)
      break
    }
    case 'wrapper':
      m.casing(w*.94,h*.58,d*.78,amber)
      for (const s of sides) {
        const x=s*(w/2-d*.35)
        m.pipe([x,-y,0],[x,y,0],d*.32,white,'paint')
        m.pipe([x,-y*1.07,0],[x,y*1.07,0],d*.15,navy)
        for (const t of sides) m.panel(0,y*.19,t*d*.395,w*.61,.08,.028,ink)
      }
      break
    case 'beam':
      hSection(m,w,h,d,safety)
      break
    case 'wall':
      m.casing(w,h,d,navy)
      for (const s of sides) {
        m.panel(s*w*.5,0,0,.12,h*.94,d*.94,rubber,'rubber')
        for (const t of sides) m.bar([s*(w*.5+.075),0,-d*.26],[s*(w*.5+.075),t*h*.31,d*.1],.15,white)
        m.panel(0,s*h*.43,0,w*1.04,.12,d*.99,amber)
      }
      break
    case 'pallet': {
      const boards=Math.max(8,Math.floor(d/.75))
      spread(boards,d,(z,i)=>{
        const wood=i%2?0x92633f:0xb38458
        m.panel(0,.3*h,z,w,h*.4,d/boards-.032,wood)
        m.panel(w*(hash(i+2)-.5)*.55,y+.009,z+.1,w*.25,.012,.026,0x69391c)
        for(const s of sides) m.panel(s*(w/2-.41),y+.015,z,.1,.02,.11,steel)
      })
      for(const s of [-1,0,1]) m.panel(s*w*.398,-h*.2,0,w*.09,h*.6,d,0x624834)
      suspension(m,w,d,h,10)
      break
    }
    default: frame(m,w,h,d,steelTint)
  }
}

type Decor={s:Section;m:Fabricator;root:T.Group;animate:Animator[]}
function attach(root:T.Group,p:Pose){
  const obj=new T.Group()
  obj.position.set(p.x,p.y,p.z)
  obj.rotation.set(p.pitch,p.yaw,p.roll,'YXZ')
  root.add(obj)
  return obj
}
function warehouseScenery({s,m,root,animate}:Decor){
  const index=s.index-30
  // Open storage stacks around a vertical void. A moving laser reads the barcode.
  for(const sign of sides){
    const distance=s.length*(sign===1?.31:.68), off=sign*(s.width(distance)/2+9)
    const p=s.at(distance,off)
    p.pitch=0
    m.place(p)
    for(const a of sides) {
      m.panel(0,0,a*7,.5,32,.48,navy)
      m.panel(-sign*.28,3,a*7,.072,14,.15,cyan,'light')
    }
    for(let j=-3;j<=3;j++){
      const h=j*4.3
      m.panel(0,h,0,4,.34,14,steelTint)
      m.panel(-sign*2,h,0,.13,.25,14,amber)
      spread(4,14,(z,k)=>{
        const size=1.35+hash(k+index*j)*2
        m.panel(0,h+size/2+.17,z,3.7,size,3.2,[0xb57b46,0xc49a75,0x895031,0x666f80][Math.abs(j+k)%4])
        m.panel(-sign*1.86,h+size*.5+.17,z,.04,size,.4,0xe7bc80)
      })
    }
    m.panel(-sign*2.19,6,0,.12,3.1,8,navy)
    spread(30,7,(z,i)=>m.panel(-sign*2.27,6,z,.12,2.5,.05+hash(i)*.14,white,'light'))
    const reader=attach(root,p),scan=new Fabricator()
    scan.panel(-sign*2.38,6,0,.11,.1,7.5,cyan,'light')
    scan.bake(reader)
    animate.push(time=>reader.position.y=p.y+Math.sin(time*2+sign)*1.3)
  }
  switch(index){
    case 0:
    case 5:{
      const split=index===5
      for(let lane=0;lane<(split?2:5);lane++){
        const x=split?(lane-.5)*3.2:(lane-2)*3
        const w=split?2.5:3
        for(const side of sides){
          const start=30,end=split?105:110
          for(let i=start;i<end;i+=5) {
            const e=Math.min(i+5,end),a=s.at(i,x+side*(w/2-.07)),b=s.at(e,x+side*(w/2-.07))
            m.origin.identity()
            m.bar([a.x,a.y+.025,a.z],[b.x,b.y+.025,b.z],.062,split?(lane?amber:blue):silver,'steel')
          }
          m.place(s.at(side>0?end:start,x,-.18))
          m.pipe([-w/2,0,0],[w/2,0,0],.185,bare)
          spread(8,w,u=>m.pipe([u-.024,0,0],[u+.024,0,0],.19,ink,'rubber'))
        }
      }
      break
    }
    case 1:
      for(let i=0;i<8;i++){
        const t=30+(i+.5)*(s.length-45)/8,sign=i%2?-1:1
        m.place(s.at(t,sign*(s.width(t)/2+1)))
        m.casing(2,3,2.1,navy,[0,.22,0])
        m.panel(0,1.74,0,2.12,.16,2.1,amber)
        m.pipe([0,1.78,0],[0,2.05,0],.21,amber,'light')
        spread(4,1.4,y=>m.panel(0,y+.52,-1.07,1.19,.1,.05,ink))
      }
      break
    case 2:case 9:
      const rise=index===9?30:28
      for(const t of [30,index===9?55:50]) for(const a of sides){
        const p=s.at(t,a*((index===9?12.5:6)+.7))
        p.pitch=0;p.y=s.at(30).y+rise*.5
        m.place(p)
        const length=rise+8
        m.casing(.96,length,.92,index===9?safety:steelTint)
        m.panel(0,0,-.48,.73,length,.068,ink)
        for(let i=0;i<23;i++){
          const y=i-11
          if(index===2) {
            m.rim(0,y,-.55,.31,silver)
            m.pipe([0,y+.21,-.57],[0,y+.79,-.57],.068,bare)
          }else m.panel(0,y,-.54,i%5===0?.6:.26,.09,.02,i%5===0?cyan:white,'light')
        }
      }
      break
    case 3:
      for(const a of sides) {
        m.place(s.at(26,a*8.5,1.3))
        m.pipe([0,-2,0],[0,3,0],.28,steelTint)
        m.rim(0,1.5,0,1.72,silver)
        ringSet(12,(u,i)=>m.bar([Math.sin(u)*.38,1.5+Math.cos(u)*.38,0],[Math.sin(u)*1.54,1.5+Math.cos(u)*1.54,0],.072,i%3?amber:cyan))
      }
      break
    case 4:
      for(let i=0;i<8;i++){
        m.place(s.at(26+i*(s.length-45)/8,(i%2?1:-1)*8,1))
        parcel(m,3,2.5,3.5,i%3===1,i)
      }
      break
    case 6:
      for(const a of sides){
        const z=s.length*.43
        m.place(s.at(z,a*(s.width(z)/2+.75)))
        m.panel(0,2.7,0,.63,6.52,.8,amber)
        m.pipe([0,.1,-.99],[0,5.2,-.99],.62,white,'paint')
        m.pipe([0,-.12,-.99],[0,5.42,-.99],.32,silver)
        for (const y of [0,5.25])m.panel(0,y,-.45,.84,.21,2.2,navy)
        m.panel(-a*(s.width(z)/4+.39),5.89,0,s.width(z)/2+.82,.55,.86,amber)
      }
      break
    case 7:
      for(const a of sides) {
        m.place(s.at(s.length*.46,a*(s.width(s.length*.46)/2+1),10))
        m.panel(0,0,0,.35,.44,s.length*.63,steel)
        spread(6,s.length*.61,z=>m.pipe([-.35,0,z],[.35,0,z],.58,amber,'paint'))
      }
      break
    case 8:
      for(const a of sides){
        m.place(s.at(32,a*(s.width(32)/2+.71),1.97))
        m.casing(3.2,3.15,.23,steelTint)
        ringSet(3,u=>{
          const A=(r:number,t:number):Point=>[r*Math.sin(t),r*Math.cos(t),-.15]
          m.bar(A(1.21,u),A(1.21,u+1.94),.22,red)
          m.bar(A(1.21,u+1.94),A(.67,u+1.57),.17,red)
        })
      }
  }
}

export function scenery(s:Section):T.Object3D{
  const root=new T.Group(),m=new Fabricator(),animate:Animator[]=[]
  const ctx={s,m,root,animate}
  if(s.index<40)warehouseScenery(ctx)
  else if(s.index<50)constructionScenery(ctx)
  else railwayScenery(ctx)
  m.bake(root)
  if(animate.length)root.userData.animate=(t:number,state:TowerState)=>{for(const step of animate)step(t,state)}
  root.name='district-'+s.id
  return root
}
export function model(d:Device):T.Object3D{
  const root=new T.Group(),m=new Fabricator()
  if(d.kind==='stop'){
    m.casing(d.w,d.h,d.l,ink)
    const repeat=Math.max(3,Math.floor(d.w/.68))
    spread(repeat,d.w,(x,i)=>{
      m.panel(x,0,0,d.w/repeat*.48,d.h*.85,d.l+.025,safety,'paint',[0,0,-.47])
      if(i%3===1)m.panel(x,d.h*.45,0,.2,.12,d.l+.044,red,'light')
    })
    for (const a of sides)m.panel(a*(d.w/2-.13),0,0,.25,d.h*1.06,d.l+.051,silver,'steel')
  } else if (d.section<40) warehouse(m,d)
  else if (d.section<50) construction(m,d)
  else railway(m,d)
  m.bake(root)
  root.name=d.id+'-'+d.kind
  if(['lift','push','press','limbo','pressure','door','train','transfer','unlock','dock','collapse','slide','roll'].includes(d.motion??'')){
    const light=new Fabricator(),bar=new T.Group()
    const y=d.h/2+.048,z=-d.l/2+.11
    const progress=d.motion==='lift'||d.motion==='transfer'
    const count=progress?10:2
    if(d.kind==='plate')light.rim(0,y,0,.63,white,[Math.PI/2,0,0],'light')
    else if(d.kind==='lever') {
      for(const a of sides)light.panel(a*3.08,y+.11,d.l/2-.84,.47,.07,1.26,white,'light')
    } else {
      spread(count,d.w*.87,x=>light.panel(x,y,z,Math.min(.43,d.w/count*.64),.08,.18,white,'light'))
    }
    light.bake(bar)
    const led=bar.children[0] as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>
    root.add(bar)
    root.userData.animate=(time:number,state:TowerState)=>{
      const p=poseAt(d,state)
      const transfer=d.motion==='transfer'
      const moving=p.active && ['push','limbo','press','collapse'].includes(d.motion??'')
      const blink=p.alarm || (transfer && p.active && p.progress<8/15)
      led.material.color.setHex(blink?(Math.floor(time*6)%2?0xffbd2d:0xb02114):moving?red:p.active?0x44ff9b:cyan)
      if(progress) {
        const fill=transfer?p.progress:p.active?1:1-p.progress
        led.geometry.setDrawRange(0,36*Math.ceil(fill*count))
      }else if(d.kind==='lever'){
        const side=Math.sin(((time+(d.offset??d.i*1.8))%14)*tau/14)
        led.geometry.setDrawRange(side<0?0:36,36)
        led.material.color.setHex(Math.abs(side)>.6?0x56fd8b:amber)
      }
    }
  }
  return root
}

function hSection(m:Fabricator,w:number,h:number,d:number,c:number) {
  for(const t of sides) {
    m.panel(0,t*h*.42,0,w,h*.16,d,c)
    for(const s of sides) m.panel(s*(w*.5-.02),t*h*.42,0,.05,h*.185,d,silver,'steel')
  }
  m.panel(0,0,0,w*.13,.76*h,d,c)
  spread(Math.max(2,Math.ceil(d/4)),d,z=>m.panel(0,0,z,w*.93,h*.7,.14,c))
}
function fractured(m:Fabricator,w:number,y:number,d:number,i:number){
  for(const s of sides) {
    const z=(hash(i+s)-.5)*d*.55
    let from:Point=[s*w/2,y+.018,z]
    for(let j=1;j<=5;j++){
      const to:Point=[s*w*(.5-.074*j),y+.018,z+(hash(i+j*s)-.5)*d*.3]
      m.bar(from,to,.046,0x43454c)
      if(j===3)m.bar(from,[to[0],y+.018,to[2]+.83],.031,0x57575b)
      from=to
    }
    spread(6,d*.92,(p,k)=>m.pipe([s*(w/2-.15),0,p],[s*(w/2+.3+hash(k)*.56),0,p+.2],.054,oxide,'steel',bolt))
  }
}
function construction(m:Fabricator,dv:Device){
  const {w,h,l:d,kind}=dv,y=h*.5,n=dv.i??0
  switch(kind) {
    case 'beam':
      hSection(m,w,h,d,oxide)
      break
    case 'slab':
    case 'concrete':
      if(dv.section===40){
        spread(8,d,(z,i)=>m.panel(0,0,z,w,h,d/8-.018,i%2?0xad7746:0x845639))
        m.pipe([-w*.56,0,0],[w*.56,0,0],h*.51,silver)
        break
      }
      m.casing(w,h,d,n%2?0x9b9a92:0xadaea5,[0,0,0],'cement')
      spread(3,d,z=>m.panel(0,y+.006,z,w-.06,.015,.044,0x74726f))
      if(kind==='slab') fractured(m,w,y,d,n)
      else {
        suspension(m,w,d,h,10)
        for(const s of sides) for(const t of sides)
          m.panel(s*(w*.5-.62),y+.018,t*(d*.5-.62),.12,.04,1.32,safety,'paint',[0,-s*t*.785,0])
      }
      scuff(m,w,d,y,n,steel)
      break
    case 'container': {
      const tint=n%2?oxide:blue
      m.casing(w,h,d,tint)
      for(const s of sides){
        spread(25,d*.95,z=>m.panel(s*w*.5,0,z,.16,h*.9,.24,tint))
        for(const t of sides){
          m.panel(s*w*.5,t*h*.46,0,.22,.21,d,bare,'steel')
          m.panel(s*w*.248,0,t*d*.5,w*.48,h*.88,.15,tint)
          for(const f of [1,3])m.pipe([f*s*w*.13,-h*.47,t*(d/2+.174)],[f*s*w*.13,h*.47,t*(d/2+.174)],.064,silver)
          m.panel(s*w*.27,-h*.16,t*(d/2+.18),w*.29,.11,.126,steel)
          m.panel(s*w*.34,h*.19,t*(d/2+.17),w*.11,.21,.02,bare)
          m.panel(s*w*.494,t*h*.46,d*.46,.32,.23,.48,safety)
        }
      }
      break
    }
    case 'seesaw':
      frame(m,w,h,d,0x818990)
      m.pipe([-w*.6,-y-.22,0],[w*.6,-y-.22,0],.48,amber,'paint')
      for(const s of sides) {
        m.pipe([s*w*.56,-y-.22,0],[s*w*.61,-y-.22,0],.57,ink)
        m.rim(s*w*.61,-y-.22,0,.39,silver,[0,Math.PI/2,0])
        spread(27,d*.95,(z,i)=>m.panel(s*(w/2-.74),y+.015,z,i%3?.6:1.16,.024,.11,ink))
      }
      spread(10,w*.53,(x,i)=>spread(16,d*.89,(z,j)=>m.panel(x,y+.014,z,.11,.024,.39,steel,'steel',[0,(i+j)%2?.65:-.65,0])))
      break
    case 'gondola':
      frame(m,w,h,d,silver)
      for(const s of sides){
        const x=s*w*.499
        m.pipe([x,y+1.1,-d*.49],[x,y+1.1,d*.49],.075,silver)
        spread(7,d,z=>m.pipe([x,0,z],[x,y+1.1,z],.064,bare))
        for(const t of sides) {
          m.pipe([x*1.048,-.45,t*d*.42],[x*1.048,.18,t*d*.42],.39,rubber,'rubber')
          m.pipe([x,0,t*d*.42],[x,11,t*d*.42],.044,ink)
        }
      }
      break
    case 'crane':
      frame(m,w,h,d,safety)
      gantry(m,w,h,d,safety)
      for(const s of sides){
        m.panel(s*w*.48,y+.038,0,.17,.075,d,ink)
        spread(13,d,(z,i)=>{
          const x=s*w*.497
          m.bar([x,0,z-d/26],[x,2.37,z],.19,safety)
          m.bar([x,2.37,z],[x,0,z+d/26],.19,safety)
          if (i%3===0)m.pipe([x,2.31,z],[x,2.67,z],.135,red,'light')
        })
        m.panel(s*w*.497,2.36,0,.18,.21,d,safety)
      }
      m.pipe([0,-2.3,0],[0,-.25,0],w*.4,ink)
      m.pipe([0,-2,0],[0,-1.63,0],w*.408,amber,'paint')
      break
    case 'plate':
      m.casing(w,h,d,amber)
      for(const s of sides){
        m.panel(s*w*.34,y+.021,0,w*.17,.032,d*.74,white)
        spread(5,d*.68,z=>m.panel(s*w*.34,y+.045,z,w*.19,.023,d*.05,amber))
      }
      m.rim(0,y+.015,0,Math.min(w,d)*.2,teal,[Math.PI/2,0,0],'paint')
      break
    case 'bridge':
      frame(m,w,h,d,teal)
      for(const s of sides) {
        m.pipe([s*w*.42,-y,-d*.51],[s*w*.42,-y,d*.51],.21,silver)
        spread(5,d*.84,z=>m.bar([s*w*.3,y+.04,z-.7],[0,y+.04,z+.4],.111,white))
      }
      break
    default: frame(m,w,h,d,oxide)
  }
}
function towerCrane(m:Fabricator,p:Pose,sign:number){
  m.place({...p,pitch:0})
  for (const s of sides) {
    m.panel(s*1.36,-2,0,.37,44,.42,safety)
    spread(11,44,(y,i)=>m.bar([s*1.36,y-2,0],[-s*1.36,y+1.91,0],.19,i%2?safety:amber))
    m.panel(0,19+s*1.4,0,2,.26,35,safety)
    spread(10,35,z=>m.bar([s*.86,17.6,z-1.75],[s*.86,20.4,z+1.75],.19,safety))
    for(const t of sides)m.pipe([s*.86,19,t*17],[0,27,0],.064,ink)
  }
  m.panel(0,23,0,.4,8,.46,safety)
  m.panel(0,27.32,0,.27,.45,.24,red,'light')
  m.panel(0,17.7,14.5,2,2.2,4.2,steel,'cement')
  m.casing(2,2.3,3,amber,[-sign*1.4,15,2])
  m.panel(-sign*2.41,15.32,2,.04,1.35,2.54,navy)
  m.pipe([0,17.4,-14],[0,8,-14],.06,ink)
  m.rim(0,7.63,-14,.42,safety)
}
function constructionScenery({s,m,root,animate}:Decor){
  const k=s.index-40
  const mid=s.length*.55, far=s.width(mid)/2+14
  if(k!==0 && k!==1) towerCrane(m,s.at(mid,far),1)
  if (k===0 || k===1 || k===8){
    const end=k===8?110:s.length-18
    for(let i=k===0?38:30;i<end;i+=4){
      const len=Math.min(4,end-i), t=i+len*.5,width=s.width(t)
      m.place(s.at(t))
      if(k===0){
        spread(6,width,(x,j)=>m.panel(x,.014,0,width/6-.032,.027,len,j%2?0x935834:0xbd7f4d))
        for (const a of sides) {
          const x=a*(width/2+.12)
          m.pipe([x,-3.5,0],[x,.26,0],.071,silver)
          m.pipe([x,-.35,-len*.5],[x,-.35,len*.5],.109,bare)
          m.pipe([x,-.4,-len*.5],[x,-2.5,len*.5],.067,silver)
          if(i%12===2) {
            spread(6,len,z=>m.bar([x,-.45,z],[x,-2.1,z],.049,amber))
            spread(4,1.63,y=>m.bar([x,y-1.25,-len/2],[x,y-1.25,len/2],.049,amber))
          }
        }
      } else {
        m.place(s.at(t,0,-.5))
        hSection(m,width,1,len,oxide)
        m.panel(0,.529,0,.083,.028,len,white)
        scuff(m,width,len,.525,i,silver)
        if(k===8 && t>=50 && t<95)for(const x of [-4.5,-8]){
          m.place(s.at(t,x,-.5))
          hSection(m,2.3,1,len,x===-8?blue:oxide)
          m.panel(0,.523,0,.081,.024,len,white)
        }
      }
    }
  } else if(k===2 || k===5){
    m.place(s.at(28,0,11))
    m.panel(0,0,0,18,.48,1.22,safety)
    for(const a of sides) {
      m.panel(a*8.5,-5.4,0,.55,11,.78,safety)
      m.bar([a*8.5,-3,0],[a*5,0,0],.27,amber)
    }
  } else if (k===3) {
    m.place(s.at(44,0,-2.45))
    for(const a of sides){
      m.bar([a*4.5,1,0],[a*4.5,-7,4],.51,amber)
      m.bar([a*4.5,1,0],[a*4.5,-7,-4],.51,amber)
    }
  } else if(k===4){
    const p=s.at(51,-8.5,12);p.pitch=0
    m.place(p)
    m.panel(0,0,0,1,70,55,navy)
    spread(10,52,z=>spread(12,66,(y,i)=>m.panel(.55,y,z,.12,5.19,4.95,i%3?0x325684:0x437395)))
    spread(12,66,y=>m.panel(.59,y-2.7,0,.13,.18,54,bare,'steel'))
  } else if(k===6){
    for(const a of sides){
      m.place(s.at(47,a*(s.width(47)/2+1),1))
      m.casing(1.4,1.4,.24,teal)
      m.rim(0,0,-.17,.48,white,[0,0,0],'paint')
      m.bar([-.32,0,-.22],[.32,0,-.22],.14,white)
      m.bar([0,-.32,-.22],[0,.32,-.22],.14,white)
    }
  } else if(k===7){
    const cloud=attach(root,s.at(75,0,-2.2)),dust=new Fabricator()
    spread(23,61,(z,i)=>dust.panel(hash(i)*10-5,hash(i+42),z,.12,.1,.13,0xdddbcc))
    dust.bake(cloud)
    animate.push(time=>{cloud.position.y=s.at(75).y-1.2-(time*2)%6;cloud.rotation.y=.035*Math.sin(time*1.3)})
  } else if(k===9){
    for(let t=32;t<190;t+=5) {
      m.place(s.at(t))
      for (const a of sides) {
        const x=a*(s.width(t)/2-.27)
        m.panel(x,.037,0,.23,.04,4.94,safety)
        m.bar([x*.68,.038,-1.21],[x*.25,.038,.85],.13,white)
      }
    }
  }
}

// Single car shell with nested glazing, bogies and a flush inspection vent.
function coach(m:Fabricator,w:number,h:number,d:number,band:number,highSpeed=false){
  const y=h*.5
  m.casing(w*.96,h*.82,d*.976,silver,[0,.055*h,0])
  m.casing(w*.89,h*.1,d*.958,bare,[0,.45*h,0])
  m.casing(w*.8,h*.18,d*.89,ink,[0,-.41*h,0])
  for(const s of sides){
    const x=w*.481*s
    m.panel(x,y*.26,0,.07,h*.39,d*.89,navy)
    m.panel(x,-y*.29,0,.095,h*.13,d*.95,band)
    m.panel(x,-y*.43,0,.1,h*.028,d*.94,white)
    spread(Math.max(6,Math.floor(d/2)),d*.81,(z,i)=>{
      const wid=d*.81/Math.max(6,Math.floor(d/2))
      m.panel(x+s*.043,y*.27,z,.073,h*.33,wid*.87,i%4===0?0x9ed7dc:0x294059)
      m.panel(x+s*.085,y*.49,z,.037,.052,wid*.84,cyan,'light')
    })
    for(const t of sides){
      m.panel(x+s*.077,-y*.09,t*d*.246,.1,h*.67,1.48,band)
      m.panel(x+s*.141,y*.21,t*d*.246,.04,h*.29,1.17,ink)
      m.panel(x+s*.167,.01,t*d*.246,.028,h*.68,.064,bare)
      m.pipe([s*w*.31,-y*.76,t*d*.36],[s*w*.446,-y*.76,t*d*.36],h*.128,rubber,'rubber')
      m.pipe([s*w*.44,-y*.76,t*d*.36],[s*w*.45,-y*.76,t*d*.36],h*.072,steel)
      m.panel(w*s*.31,-.13*h,t*d*.49,.34,.19,.074,t===1?white:red,'light')
    }
    m.panel(0,y*.33,s*d*.49,w*.77,h*.35,.088,ink)
    m.panel(0,y*.68,s*d*.494,w*.46,.09,.056,cyan,'light')
    m.panel(w*.412*s,y+.008,0,.096,.014,d*.933,band)
  }
  m.panel(0,y+.018,0,1.54,.035,2.11,steel)
  spread(7,2,z=>m.panel(0,y+.044,z,1.45,.041,.118,silver))
  if(highSpeed) {
    m.panel(0,.18,d*.458,w*.9,.84,1.69,navy,'paint',[.47,0,0])
    m.casing(w*.85,.71,1.8,white,[0,-.62,d*.451])
    for(const s of sides){
      m.pipe([s*w*.29,-.36,d*.49],[s*w*.29,-.36,d*.516],.239,white,'light')
      m.rim(s*w*.29,-.36,d*.516,.285,silver)
      m.bar([s*w*.455,.29,d*.34],[s*w*.326,-.45,d*.49],.13,cyan)
    }
  }
}

function railway(m:Fabricator,dv:Device){
  const {w,h,l:d,kind}=dv,y=h/2
  switch (kind) {
    case 'platformDoor':
      m.panel(0,0,0,w-.18,h-.12,d*.42,0x78ceea,'glass')
      for(const s of sides) {
        m.panel(s*(w/2-.07),0,0,.14,h,d,bare,'steel')
        m.panel(0,s*(y-.12),0,w,.24,d,navy)
        m.panel(0,.4*s,0,w,.048,d*.77,cyan,'light')
        m.panel(s*w*.25,0,0,.1,h,.12,silver)
      }
      m.panel(0,-h*.37,0,w,.34,d*.88,silver)
      m.panel(0,.12,0,.11,h*.88,d,navy)
      break
    case 'train':
    case 'express':
      coach(m,w,h,d,dv.side===1?blue:amber,kind==='express')
      break
    case 'signal':
      m.casing(w,h,d,ink)
      m.casing(.92,h*.92,d*.9,steel,[0,0,-d*.22])
      for (const u of sides) {
        m.pipe([0,h*.21*u,-d*.66],[0,h*.21*u,-d*.76],.304,u===1?red:0x325565,u===1?'light':'paint')
        m.rim(0,h*.21*u,-d*.76,.346,rubber,[0,0,0],'rubber')
        m.panel(0,h*.21*u+.346,-d*.72,.79,.08,.42,rubber,'rubber',[.18,0,0])
        m.panel(u*w*.345,0,-d*.51,.24,h*.93,.052,white)
        spread(3,h*.73,z=>m.panel(u*w*.345,z,-d*.55,.29,.2,.06,amber,'paint',[0,0,.53]))
      }
      break
    case 'hammer':
      m.pipe([0,-y,0],[0,y,0],.41,ink)
      m.pipe([0,y,0],[0,y+.04,0],.29,amber,'paint')
      for (const a of sides) {
        m.panel(a*w*.21,0,0,w*.44,h*.52,d*.65,blue)
        m.panel(a*w*.22,0,-d*.33,w*.37,.11,.06,white)
        m.casing(w*.14,h,d,safety,[a*w*.43,0,0],'rubber')
        m.panel(a*w*.43,0,0,.21,h*1.02,d*1.01,ink,'rubber')
      }
      break
    case 'transfer':
      frame(m,w,h,d,silver)
      m.panel(0,y+.017,0,w*.54,.037,d,safety)
      for(const a of sides) {
        m.panel(a*w*.36,y+.03,0,w*.172,.046,d*.98,a===1?blue:amber)
        m.pipe([a*w*.256,y,-d*.49],[a*w*.256,y,d*.49],.09,ink)
        spread(19,d*.91,z=>m.panel(a*w*.259,y+.05,z,.64,.03,.145,steel))
        spread(9,d*.78,z=>m.bar([a*w*.17,y+.06,z-.39],[0,y+.06,z+.24],.117,ink))
      }
      break
    case 'lever':
      frame(m,w,h,d,0x684634)
      spread(14,d,z=>m.panel(0,y+.017,z,w*.97,.046,d*.045,0x886044))
      for (const a of sides) {
        for(const t of sides) m.bar([t*1.2,y+.09,-d*.5],[t*1.2+a*2.26,y+.09,d*.5],.12,silver,'steel')
      }
      m.pipe([w*.435,y,0],[w*.435,1.1,0],.22,ink)
      m.pipe([w*.435,1,0],[w*.39,2,.43],.11,red,'paint')
      m.pipe([w*.39-.31,2,.43],[w*.39+.31,2,.43],.15,red,'paint')
      break
    default: frame(m,w,h,d,silver)
  }
}

function clock(m:Fabricator) {
  m.pipe([0,0,0],[0,0,.32],1.65,0xe5e2d2,'paint',broadDisc)
  m.rim(0,0,0,1.64,0xb78a47,[0,0,0],'brass')
  ringSet(12,u=>m.bar([Math.sin(u)*1.23,Math.cos(u)*1.23,-.04],[Math.sin(u)*1.5,Math.cos(u)*1.5,-.04],.088,ink))
  m.bar([0,0,-.11],[.72,.32,-.11],.11,ink)
  m.bar([0,0,-.13],[-.87,.77,-.13],.084,ink)
  m.pipe([0,0,-.07],[0,0,-.16],.14,red,'paint')
}
function railSign(m:Fabricator,num:number){
  const symbols=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
  const lines:Point[]=[[0,.65,0],[.38,.33,1],[.38,-.33,1],[0,-.65,0],[-.38,-.33,1],[-.38,.33,1],[0,0,0]]
  m.casing(1.42,1.84,.21,navy)
  for(const letter of symbols[num%10]){
    const [x,y,vertical]=lines[letter.charCodeAt(0)-97]
    m.panel(x,y,-.13,vertical?.1:.74,vertical?.62:.1,.06,white,'light')
  }
}

function railwayScenery({s,m,root,animate}:Decor){
  const k=s.index-50
  if(k!==6) for(const side of sides) {
    const z=Math.min(s.length-10,28),x=side*(s.width(z)/2+.62)
    m.place(s.at(z,x))
    m.pipe([0,-1,0],[0,4.6,0],.13,steel)
    m.panel(0,4.53,0,.48,.15,.45,cyan,'light')
    m.place(s.at(z,x,3.27))
    railSign(m,k+1)
  }
  switch(k) {
    case 0:
      for(const a of sides){
        m.place(s.at(34,a*6.42))
        m.panel(0,1.94,0,.68,4,.69,navy)
        m.panel(0,2.9,-.38,.25,1.87,.11,cyan,'light')
        m.panel(0,.12,0,1.02,.32,1.05,bare,'steel')
        m.panel(-a*3.21,3.72,0,6.55,.42,.72,silver)
      }
      m.place(s.at(31))
      m.panel(0,.017,0,12,.035,.7,safety)
      spread(45,11.83,x=>{for(const t of sides)m.panel(x,.047,t*.17,.121,.026,.117,0xffdc7c)})
      break
    case 1:
      for (let i=0;i<8;i++) {
        m.place(s.at(37.5+i*15,0,-1.56))
        coach(m,5,3.1,14.74,blue)
        if(i<7) {
          m.place(s.at(45+i*15,0,-1.45))
          m.panel(0,0,0,4.75,2.887,.58,rubber,'rubber')
          spread(4,.55,z=>m.panel(0,0,z,4.91,2.94,.07,ink))
        }
      }
      break
    case 2:
      for(let i=0;i<6;i++){
        const pos=30+(s.length-45)*(i+.5)/6,sign=i%2===0?1:-1
        m.place(s.at(pos-6))
        for(const t of sides)m.bar([0,.056,t*.85],[-sign*2,.056,0],.143,cyan,'light')
      }
      m.place(s.at(s.length-13,3,.026))
      ringSet(32,a=>m.bar([3*Math.sin(a),0,3*Math.cos(a)],[3*Math.sin(a+.13),0,3*Math.cos(a+.13)],.067,white))
      break
    case 3:
      m.place(s.at(28))
      for(const side of sides){
        m.panel(side*6,1.38,0,.21,3,.28,navy)
        m.panel(side*6,2.89,0,.5,.16,.47,side>0?cyan:amber,'light')
      }
      break
    case 4:
      for(let j=0;j<7;j++){
        m.place(s.at(32+j*(s.length-52)/7,7.3,-.61))
        for(let i=0;i<12;i++){
          const a=i*Math.PI/12,b=(i+1)*Math.PI/12
          m.bar([5*Math.cos(a),5*Math.sin(a),0],[5*Math.cos(b),5*Math.sin(b),0],.57,ink)
        }
        m.panel(-5,.6,0,.43,4,.48,steel)
        m.panel(-5.2,2.06,0,.31,.3,.72,amber,'light')
        m.panel(-4.84,1.23,0,.46,.31,(s.length-52)/7,steel)
      }
      break
    case 5:
      m.place(s.at(48))
      for(const sign of sides){
        m.casing(1.01,1.3,.7,ink,[sign*3.77,.6,0])
        m.pipe([sign*3.77,.68,-.36],[sign*3.77,.68,-.44],.29,0x4f746a)
      }
      break
    case 6:
      for(let i=0;i<54;i++){
        const t=30+(i+.5)*tau*30/18
        m.place(s.at(t))
        for(const a of sides){
          const x=a*3.91
          m.panel(x,-1.39,0,.28,.23,10.75,blue)
          m.bar([x,-.24,-5.4],[x,-1.41,0],.22,blue)
          m.bar([x,-1.41,0],[x,-.24,5.4],.22,blue)
          m.panel(x,-.15,0,.062,.094,8.14,cyan,'light')
        }
        if(i%6===0){
          m.place(s.at(t,-4.62))
          m.panel(0,1.31,0,.24,3.08,.2,steel)
          m.place(s.at(t,-4.62,2.33))
          railSign(m,1+Math.floor(i/18))
        }
      }
      break
    case 7:
      for(let j=0;j<8;j++){
        const t=30+(j+.5)*52/8
        const d=Math.hypot(52,14)/8
        m.place(s.at(t))
        for(const sign of sides){
          const x=sign*2.51
          m.panel(x,.51,0,.2,1.25,d,navy)
          m.panel(x,1.07,0,.22,.073,d,silver)
          m.panel(x,1.89,d*.42,.2,2,.36,navy)
          if((j+(sign===1?1:0))%4!==0) m.panel(x,2,0,.056,1.7,d*.76,0x77bfd4,'glass')
          for(const q of sides){
            const z=q*d*.22
            m.panel(x*.89,.43,z,.45,.28,d*.34,j%2?0x834d3e:0x965c49)
            m.panel(x*.954,.77,z,.17,.65,d*.34,0x774535)
          }
          m.panel(x,2.91,0,.29,.24,d,ink)
          const hit=j%3===0
          m.bar([x,2.83,0],[x*.85,hit?1.4:2.26,.32],.06,rubber)
          if(hit) m.bar([x*.85,1.4,.32],[x*.81,1.27,.57],.036,oxide)
        }
      }
      break
    case 8:
      for(let i=0;i<12;i++){
        const z=36+(s.length-61)*i/12
        m.place(s.at(z,2))
        for(const a of sides){
          m.panel(a*1.36,.039,0,.097,.058,(s.length-61)/12,silver,'steel')
          m.bar([a*1.06,.062,-.57],[0,.062,.44],.112,amber)
        }
      }
      break
    case 9:
      for(const a of sides) {
        m.place(s.at(130,a*(s.width(130)/2+1)))
        m.panel(0,1.93,0,.45,4.43,.42,ink)
        m.panel(0,.48,0,1.15,.88,1.22,amber)
        m.pipe([0,.51,-.32],[0,.51,-1.16],.28,steel)
        m.pipe([0,.51,-1.16],[0,.51,-1.36],.44,rubber,'rubber')
        m.place(s.at(130,a*(s.width(130)/2+1),4.25))
        clock(m)
      }
      break
  }
}
