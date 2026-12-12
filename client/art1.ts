import * as T from 'three'

// Shared industrial finishes for the supermarket, garage and expressway.
const steel=0xaab7bd, chrome=0xd6e2e3, ink=0x15212a, tire=0x1d252b, soot=0x363a40
const white=0xf7f7e9, cream=0xe4e7dd, mint=0x79cdb0, green=0x467467, red=0xd94b3e
const amber=0xf7b52f, orange=0xff8b34, blue=0x368bff, navy=0x263344, aqua=0x8ad6ea
const rust=0x985537, oak=0xc49258, darkOak=0x825233, sand=0xe4be89
const sides=[-1,1], pi=Math.PI
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type {Device,Pose,Section,TowerState} from '../shared/tower'

type P=[number,number,number]
type Animate=(t:number,state:TowerState)=>void
const paint=0, metal=1, rubber=2, concrete=3, gloss=4, glow=5, glass=6
const finishes=[[0,.52],[.9,.32],[0,.9],[0,.85],[0,.18]]
const materials:T.Material[]=finishes.map(([metalness,roughness])=>
  new T.MeshStandardMaterial({vertexColors:true,metalness,roughness}))
materials.push(new T.MeshBasicMaterial({vertexColors:true}),
  new T.MeshStandardMaterial({vertexColors:true,roughness:.12,transparent:true,opacity:.46,depthWrite:false}))
materials.forEach(m=>{m.userData.shared=true})
const cube=new T.BoxGeometry(), cylinder=new T.CylinderGeometry(.5,.5,1,12)
const torus=new T.TorusGeometry(.393,.107,6,18), pebble=new T.IcosahedronGeometry(.5,0)
const round=new RoundedBoxGeometry(1,1,1,1,.099)
const up=new T.Vector3(0,1,0)
const scratch=new T.Object3D(), base=new T.Matrix4(), normal=new T.Matrix3(), v=new T.Vector3(), c=new T.Color()

// Bake rigid industrial assemblies to one indexed draw per finish. Articulated
// parts have their own local coordinate system. No per-frame geometry allocation.
class Kit {
  root=new T.Group()
  axes=new T.Matrix4()
  buffers=new Map<number,{p:number[],n:number[],c:number[],i:number[]}>()
  anim:Animate[]=[]
  frame(p:Pose,turn=0) {
    this.axes.makeRotationFromEuler(new T.Euler(p.pitch,p.yaw,p.roll,'YXZ')).setPosition(p.x,p.y,p.z)
    if(turn) this.axes.multiply(base.makeRotationY(turn))
    return this
  }
  add(g:T.BufferGeometry,color:number,f:number) {
    scratch.updateMatrix()
    base.multiplyMatrices(this.axes,scratch.matrix)
    normal.getNormalMatrix(base)
    c.setHex(color)
    if(!this.buffers.has(f))this.buffers.set(f,{p:[],n:[],c:[],i:[]})
    const b=this.buffers.get(f)!,off=b.p.length/3
    const pos=g.attributes.position,n=g.attributes.normal
    for(let i=0;i<pos.count;i++) {
      v.fromBufferAttribute(pos,i).applyMatrix4(base);b.p.push(v.x,v.y,v.z)
      // Deterministic sun bleaching along the panel and darker bottoms.
      const k=f===glow?1:1+.09*pos.getY(i)+.039*Math.sin(v.x*9+v.z*19+v.y*5)
      b.c.push(c.r*k,c.g*k,c.b*k)
      v.fromBufferAttribute(n,i).applyNormalMatrix(normal);b.n.push(v.x,v.y,v.z)
    }
    if(g.index)for(let i=0;i<g.index.count;i++)b.i.push(off+g.index.getX(i))
    else for(let i=0;i<pos.count;i++)b.i.push(off+i)
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,color:number,f=paint,
    rz=0,rx=0,ry=0,g:T.BufferGeometry=cube) {
    scratch.position.set(x,y,z);scratch.rotation.set(rx,ry,rz,'YXZ');scratch.scale.set(w,h,l)
    this.add(g,color,f)
  }
  rod(a:P,b:P,r:number,color:number,f=metal) {
    const dir=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    scratch.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
    scratch.scale.set(2*r,dir.length(),2*r)
    scratch.quaternion.setFromUnitVectors(up,dir.normalize())
    this.add(cylinder,color,f)
  }
  child(x:number,y:number,z:number,draw:(k:Kit)=>void,update?:(o:T.Group,t:number,state:TowerState)=>void){
    const k=new Kit()
    draw(k)
    const o=k.done()
    o.position.set(x,y,z);o.applyMatrix4(this.axes);this.root.add(o)
    if(update || k.anim.length)this.anim.push((t,state)=>{update?.(o,t,state);o.userData.animate?.(t,state)})
  }
  done(){
    for(const [f,b] of this.buffers){
      const g=new T.BufferGeometry()
      for(const [name,a] of [['position',b.p],['normal',b.n],['color',b.c]] as const)
        g.setAttribute(name,new T.Float32BufferAttribute(a,3))
      g.setIndex(b.i)
      const m=new T.Mesh(g,materials[f])
      m.receiveShadow=f!==glow;m.castShadow=f!==glow && f!==glass
      this.root.add(m)
    }
    this.buffers.clear()
    const updates=this.anim
    if(updates.length)this.root.userData.animate=(t:number,s:TowerState)=>{for(const fn of updates)fn(t,s)}
    return this.root
  }
}
type B=Kit['box']
const colors=[0xb84333,0xffc557,0x447a8f,0x659358,0xf4903c]
function wheel(k:Kit,x:number,y:number,z:number,d:number,w:number) {
  k.rod([x-w/2,y,z],[x+w/2,y,z],d/2,tire,rubber)
  const s=Math.sign(x),h=x+s*w/2
  k.rod([h,y,z],[h+s*.03,y,z],d*.33,steel)
  k.rod([h+s*.03,y,z],[h+s*.044,y,z],d*.22,soot,paint)
  k.rod([h+s*.044,y,z],[h+s*.06,y,z],d*.1,chrome)
}
function pallet(k:Kit,y:number) {
  const b=k.box.bind(k)
  for(const i of [-1,0,1]){
    b(.45*i,y-.13,0,.12,.15,.99,darkOak)
    b(.45*i,y-.235,0,.17,.06,1,oak)
  }
  for(let i=-3;i<=3;i++) {
    b(0,y-.03,i*.148,1.13,.06,.115,i%2?oak:sand)
    for(const s of sides)b(.45*s,y+.003,i*.148,.021,.009,.023,soot)
  }
}
function car(k:Kit,body:number,damaged=false,reverse=false) {
  const b=k.box.bind(k)
  b(0,-.38,0,1.92,.47,4,body,gloss,0,0,0,round)
  b(0,-.073,.06,1.88,.29,3.84,body,gloss,0,0,0,round)
  b(0,.32,.14,1.74,.6,2.22,0x284253,gloss,0,0,0,round)
  b(0,.32,-1.09,1.7,.131,.88,0x456379,gloss,0,-.78)
  b(0,.34,1.36,1.67,.135,.85,0x304857,gloss,0,.88)
  b(0,.671,.15,1.78,.15,2.32,body,gloss,damaged?.085:0,0,0,round)
  b(0,-.274,-1.982,.93,.22,.075,tire,rubber)
  b(0,-.303,2,.46,.131,.025,white)
  for(const s of sides){
    for(const z of [-1.32,1.32])wheel(k,s*.864,-.435,z,.73,.24)
    b(.88*s,.334,.18,.065,.58,.123,body)
    b(.94*s,-.038,.05,.048,.04,3.43,steel)
    b(0,-.46,s*1.986,1.78,.151,.073,soot,rubber)
    b(.698*s,-.17,-1.955,.47,.183,.1,0xfff3cb,glow)
    b(.701*s,-.16,1.949,.49,.19,.124,red,glow)
    b(.57*s,-.16,2.02,.133,.111,.025,reverse?white:amber,glow)
    b(.966*s,.139,-.813,.215,.142,.178,body,gloss)
    for(const z of [-.986,1.267])b(.85*s,.315,z,.091,.82,.093,body,paint,0,z<0?.76:-.65)
    if(damaged)for(let i=0;i<4;i++)b(.29*s+i*.1,.754,.29*i,.034,.02,.49,soot,paint,0,0,s*.6)
  }
}
function cargo(k:Kit,bus:boolean,body:number) {
  const b=k.box.bind(k), w=bus?4:5, len=bus?12:14
  b(0,-.82,0,w-.35,.64,len-.1,ink,rubber)
  b(0,.29,0,w,2.37,len,body,paint,0,0,0,round)
  b(0,1.469,0,w,.063,len,steel)
  for(const s of sides){
    for(const z of [-.343*len,.254*len,.361*len])wheel(k,s*(w/2-.26),-.976,z,1.05,.5)
    b(s*(w/2-.06),1.482,0,.11,.045,len,chrome)
    b(s*w/2,-.47,0,.091,.11,len,bus?cream:orange)
    for(let i=0;i<19;i++)b(s*w/2,-.641,-.45*len+len*.05*i,.078,.087,.34,i%2?red:white)
    if(bus){
      for(let i=-3;i<=3;i++)b(s*2,.527,i*1.64,.077,1.16,1.49,0x233a47,gloss)
      for(let i=-1;i<=1;i++){
        b(0,1.503,i*3.22,1.76,.034,1.2,chrome)
        for(let j=-3;j<=3;j++) b(0,1.525,i*3.22+j*.13,1.52,.018,.061,ink)
      }
      for(let j=0;j<6;j++)k.rod([s*2.05,.615,0],[s*2.05,.615+.46*Math.cos(j),.54*Math.sin(j)],.011,aqua,paint)
    } else {
      for(let j=0;j<31;j++)b(s*w/2,.46,-6.43+j*.427,.073,1.93,.078,cream)
      b(s*1.14,.27,-7,2.15,2.15,.081,body)
      b(s*.32,.27,-7.08,.088,2.12,.091,chrome,metal)
      for(const j of [-1,0,1]) b(s*2.136,.265+j*.881,-7.14,.32,.109,.081,steel,metal)
    }
    b(s*(w/2-.42),-.82,-len/2,.472,.23,.132,red,glow)
    b(s*(w/2-.42),-.82,len/2,.472,.23,.132,white,glow)
  }
  if(bus)b(0,.55,-6,3.54,1.154,.12,0x224056,gloss)
}

function catalog(k:Kit,d:Device) {
  const b=k.box.bind(k)
  const side=Math.sin((d.pose?.x??0)+(d.pose?.z??0)),flip=side>0?1:-1
  switch(d.kind){
    case 'autoDoor':
      b(0,0,0,4.95,2.91,.123,0xcbeefa,glass)
      for(const s of sides){
        b(s*2.437,0,0,.122,3,.24,cream)
        b(0,s*1.401,0,4.93,.159,.24,steel)
        b(s*.19,.02,-.132,.58,.09,.03,white,paint,s*.68)
      }
      b(0,-1.1,0,4.9,.55,.16,cream)
      b(0,-.129,0,4.94,.175,.163,green)
      break
    case 'shelf':
      b(0,0,0,.24,3,5,cream)
      b(0,-1.4,0,3,.2,5,green)
      for(const s of sides) {
        b(0,.013,s*2.43,2.92,2.96,.12,cream)
        b(0,.99,s*2.499,2.5,.55,.051,green)
        b(0,.45,s*2.501,1.48,.19,.05,sand)
        for(let j=-3;j<=3;j++)for(let i=0;i<3;i++)b(.342*j,-.16-.32*i,s*2.5,.057,.13,.023,0xa59473)
        for(let j=0;j<4;j++){
          const y=-1.26+j*.689
          b(s*.736,y,0,1.46,.078,4.87,cream)
          b(s*1.46,y,0,.064,.12,4.84,red)
          for(let i=-2;i<=2;i++){
            const z=i*.861
            b(s*1.497,y,z,.022,.1,.311,white)
            if(j%2===0){
              b(s*.991,y+.31,z,.843,.534,.774,j?oak:sand)
              b(s*1.414,y+.31,z,.018,.533,.132,0xe7c99b)
              b(s*1.426,y+.271,z+.19,.011,.18,.205,white)
            }else{
              const hue=colors[(i+2+j+(flip>0?1:0))%5]
              for(const t of sides){
                const a=[s*1.167,y+.04,z+t*.2] as P
                k.rod(a,[a[0],y+.544,a[2]],.181,hue,paint)
                k.rod([a[0],y+.534,a[2]],[a[0],y+.563,a[2]],.19,chrome)
                b(s*1.341,y+.31,a[2],.025,.129,.183,cream)
              }
            }
          }
        }
      }
      b(0,1.381,0,3,.235,5,cream)
      b(0,1.361,0,3.019,.065,4.95,green)
      break
    case 'fruitCrate':
    case 'cardboard':
      if(d.kind==='fruitCrate'){
        for(const s of sides){
          for(const t of sides)b(s*.45,-.103,t*.35,.088,.686,.098,darkOak)
          for(let i=-1;i<=1;i++){
            b(0,-.097+i*.23,s*.392,.994,.175,.039,oak)
            b(s*.481,-.097+i*.23,0,.042,.175,.746,sand)
          }
        }
        for(let i=-1;i<=1;i++)for(const s of sides)b(i*.307,.268,s*.173,.295,.332,.338,i===s?red:amber,paint,0,0,0,pebble)
        b(0,-.123,-.426,.422,.168,.034,green)
      }else{
        b(0,0,0,.8,.69,.69,oak,paint,0,0,0,round)
        b(0,0,0,.149,.707,.716,sand)
        b(-.229,.096,-.349,.251,.193,.02,cream)
        for(let i=0;i<6;i++)b(-.31+i*.031,.107,-.366,.009+i%2*.012,.116,.013,ink)
      }
      break
    case 'checkout':
      b(0,-.29,0,1,.724,2.29,mint,paint,0,0,0,round)
      b(0,-.555,0,1.075,.18,2.342,green)
      b(0,.095,0,1.069,.132,2.38,tire,rubber)
      for(const s of sides)b(s*.519,.17,0,.075,.11,2.37,steel,metal)
      for(let j=0;j<9;j++)b(0,.165,-1.1+j*.211,.897,.012,.019,soot,rubber)
      b(0,.28,.7,.12,.37,.125,green)
      b(0,.447,.7,.799,.469,.18,mint,paint,0,-.23)
      b(0,.451,.598,.656,.341,.035,ink,gloss,0,-.23)
      b(0,.493,.561,.442,.047,.022,aqua,glow,0,-.23)
      b(0,.178,-.417,.782,.026,.173,red,glow)
      break
    case 'barrier':
    case 'parkingBarrier':
      b(0,0,0,3.99,.228,.173,cream)
      for(let i=-4;i<=4;i++)b(i*.425,0,0,.202,.215,.188,d.kind==='barrier'?red:orange,paint,.24)
      for(const s of sides)b(s*1.926,0,0,.132,.23,.219,soot,rubber)
      break
    case 'forklift':
      b(-.619,-.744,0,2.35,.84,1.606,amber,paint,0,0,0,round)
      b(-1.498,-.212,0,.612,.56,1.525,amber,paint,0,0,0,round)
      b(-.592,.031,0,.188,.654,.795,tire,rubber,-.119)
      b(-.367,-.18,0,.654,.17,.77,tire,rubber)
      b(-.49,1.106,0,1.56,.143,1.48,amber)
      k.rod([-.963,1.181,0],[-.963,1.417,0],.13,orange,glow)
      for(const s of sides){
        for(const x of [-1.228,.191]){
          b(x,.396,s*.677,.082,1.425,.08,ink)
          k.rod([x,-1.04,s*.562],[x,-1.04,s*.861],.401,tire,rubber)
          k.rod([x,-1.04,s*.861],[x,-1.04,s*.879],.218,steel)
        }
        b(.52,.14,s*.539,.162,2.589,.142,ink)
        b(.615,-.19,s*.538,.087,1.932,.079,steel,metal)
        b(1.167,-1.22,s*.508,1.346,.092,.19,steel,metal)
        b(1.1,-1.169,s*.517,.517,.014,.041,rust)
        b(-1.807,-.185,s*.554,.072,.156,.263,white,glow)
      }
      for(let i=0;i<4;i++)b(-1.804,-.308+i*.087,0,.042,.039,.715,ink)
      break
    case 'emptyCart':
      for(const s of sides){
        for(const t of sides){
          wheel(k,.51*s,-.527,.721*t,.278,.123)
          k.rod([s*.49,-.453,t*.697],[s*.57,.52,t*.867],.036,steel)
        }
        k.rod([s*.49,-.409,-.737],[s*.49,-.409,.737],.052,steel)
        for(let j=-3;j<=3;j++)k.rod([s*.474,-.187,j*.201],[s*.562,.51,j*.236],.019,steel)
        for(let j=0;j<=3;j++){
          const h=-.187+j*.23
          k.rod([.55*s,h,-.83],[.55*s,h,.83],.029,steel)
          k.rod([-.55,h,s*.83],[.55,h,s*.83],.029,steel)
        }
        k.rod([s*.542,.478,-.8],[s*.564,.604,-.959],.039,steel)
      }
      k.rod([-.589,.6,-.94],[.589,.6,-.94],.072,red,paint)
      break
    case 'shutter':
      b(0,0,0,10,3,.266,0x838d91)
      for(let i=-5;i<=5;i++)b(0,i*.266,0,9.97,.061,.347,steel,metal)
      b(0,-1.417,0,10,.17,.392,ink,rubber)
      b(0,0,-.209,2.676,.94,.091,green)
      for(const s of sides)b(s*.63,.05,-.271,.34,.65,.046,cream,glow,.502)
      break
    default:return false
  }
  return true
}

// Seven segment numerals survive mip reduction and need no font or per-sign texture.
function digit(b:B,n:number,x:number,y:number,z:number,scale:number,light:number) {
  const mask=[63,6,91,79,102,109,125,7,127,111][n%10]
  for(let j=0;j<7;j++){
    if(!(mask&(1<<j)))continue
    const h=j===0||j===3||j===6
    // Facing the player approaching along +Z, so screen-right is -X.
    b(x+[0,-.3,-.3,0,.3,.3,0][j]*scale,y+[.54,.27,-.27,-.54,-.27,.27,0][j]*scale,z,
      (h?.61:.11)*scale,(h?.11:.54)*scale,.045,light,glow)
  }
}
function supermarket(k:Kit,s:Section){
  const b=k.box.bind(k)
  for(let d=5;d<s.length;d+=10){
    const half=s.width(d)/2+([1,2,4].includes(s.index)?3.7:1)
    k.frame(s.at(d))
    for(const t of sides) {
      const x=half*t
      b(x,3.1,0,.28,6.2,.29,steel,metal)
      b(x,.5,0,.392,1,.397,green)
      b(x,.85,0,.406,.12,.41,amber)
      k.rod([x,4.6,0],[x-1.5*t,6,0],.081,steel)
      if(s.index<5){
        b(x+t*.42,3.09,0,.135,6.2,9.95,cream)
        b(x+t*.31,1.94,0,.09,.41,9.92,green)
        b(x+t*.31,1.59,0,.09,.097,9.92,red)
      }
    }
    b(0,6.062,0,half*2,.22,.21,green)
    if(s.index<7)b(0,6.45,0,2*half+.6,.137,9.99,0x91a39f)
    for(const t of sides){
      b(t*half*.51,5.741,0,.58,.195,4.2,0x394347)
      k.child(t*half*.51,5.618,0,part=>{
        for(const r of sides)part.box(r*.121,0,0,.165,.091,3.93,s.index<4?0xfffadc:0x9edbff,glow)
      },(o,time)=>{o.visible=(time+24-d*.087)%24<21})
    }
  }
  k.frame(s.at(20))
  b(0,4.88,0,3.22,1.78,.155,green)
  b(0,4.056,0,3.24,.153,.196,red)
  for(const i of sides)k.rod([i*1.3,5.72,0],[i*1.3,6.41,0],.03,steel)
  digit(b,Math.floor((s.index+1)/10),.55,4.92,-.102,1.11,white)
  digit(b,s.index+1,-.55,4.92,-.102,1.11,white)
  switch(s.index){
    case 0:
      for(const t of sides)for(let j=0;j<3;j++){
        k.frame(s.at(9+6*j,t*(s.width(9+6*j)/2-.71)))
        for(const z of [-2.2,2.2])k.rod([0,0,z],[0,1.12,z],.068,steel)
        k.rod([0,1.12,-2.2],[0,1.12,2.2],.068,chrome)
        k.rod([0,1.12,-.941],[0,1.12,.941],.102,red,paint)
        for(let i=0;i<3;i++)k.child(t*.9,.682,-1.16+i*.95,m=>catalog(m,{kind:'emptyCart'} as Device))
      }
      break

    case 4:
      for(let i=0;i<8;i++){
        const d=26+i*(s.length-30)/8
        k.frame(s.at(d,(i%2?1:-1)*(s.width(d)/2+1.79)))
        for(let j=1;j<=4;j++)pallet(k,j*.27)
        b(0,1.535,0,1.08,.864,.98,oak)
        b(0,1.539,0,.223,.892,.99,sand)
        b(.27,1.616,-.496,.315,.244,.019,white)
      }
      break
    case 2:
      for(let i=0;i<24;i++){
        const d=28+i*.81
        k.frame(s.at(d,Math.sin(i*8)*s.width(d)*.361,.028))
        b(0,0,0,1.32,.013,.022,0xbceef9,gloss,0,0,i*.729)
      }
      break
    case 3:
      for(let i=0;i<4;i++){
        k.frame(s.at(29,7.5-5*i))
        b(0,3.65,0,1.72,1.341,.131,ink)
        digit(b,i+1,0,3.68,-.077,.85,0x81ffbd)
        b(0,4.929,0,.103,1.21,.115,steel,metal)
      }
      break
    case 5:
    case 7:
      for(let d=30;d<Math.min(s.length,s.index===5?90:100);d+=2){
        const half=s.width(d)*.5
        k.frame(s.at(d+1))
        for(const t of sides){
          k.rod([t*(half-.31),-.124,0],[t*(half+.13),-.124,0],.158,chrome)
          b(t*(half+.129),-.038,0,.142,.31,2.066,steel,metal)
          if(s.index===7 && d<67){
            b(t*half,.435,0,.104,.856,2.052,steel)
            b(t*half,.89,0,.17,.11,2.059,ink,rubber)
            b(t*half,.74,0,.129,.091,2.06,amber)
          }
        }
        if(s.index===7 && (d===30||d===98))for(let i=-10;i<=10;i++)b(i*half*.089,.03,0,.11,.042,.682,amber)
      }
      break
    case 6:
      for(let d=30;d<78;d+=3){
        k.frame(s.at(d+1.5))
        for(const t of sides){
          b(t*2.257,-.295,0,.092,.431,3.04,rust)
          b(t*2.211,-.11,0,.245,.091,3.03,oak)
          b(t*2.258,-.285,-.84,.147,.106,.145,steel,metal)
        }
        for(let i=0;i<5;i++)b(0,.018,-1.22+i*.61,4.465,.022,.59,(i+d)%2?sand:oak)
        for(const t of sides)b(t*1.863,.034,0,.126,.015,3,amber)
        if(d%6===0)for(const t of sides)b(t*5.21,-.685,0,2.1,.69,2.2,0x686960,concrete,.24*t,.51,.29,pebble)
      }
      break
    case 8:
      for(const t of sides)for(const d of [30,51]) {
        k.frame(s.at(d,t*(s.width(d)/2+2.69),1.48))
        cargo(k,false,white)
      }
      break
    case 9:
      k.frame(s.at(s.length-15))
      b(0,3.86,0,4.642,1.423,.235,0x149755)
      b(.74,3.88,-.135,1.427,.229,.042,white,glow)
      for(const t of sides)b(1.195,3.88+t*.21,-.135,.669,.193,.043,white,glow,-t*.764)
      k.rod([-1.003,4.239,-.148],[-1.003,4.239,-.193],.142,white,glow)
      for(const [a,e] of [[[-1,4.1],[-.813,3.744]],[[-.813,3.744],[-1.293,3.386]],[[-.813,3.744],[-.419,3.386]],[[-1,3.967],[-.509,4.12]],[[-1,3.967],[-1.486,3.924]]])
        k.rod([a[0],a[1],-.17],[e[0],e[1],-.17],.084,white,glow)
      for(const t of sides)k.child(t*2.739,3.83,0,part=>part.box(0,0,0,.49,.431,.49,red,glow,0,0,0,cylinder),
        (o,time)=>o.visible=Math.sin(time*8)*t>0)
      break
  }
}

export function scenery(s:Section) {
  const k=new Kit()
  if(s.index<10)supermarket(k,s)
  else if(s.index<20)garage(k,s)
  else freeway(k,s)
  const root=k.done()
  root.name=s.id
  return root
}

export function model(d:Device) {
  const k=new Kit()
  if(!catalog(k,d))traffic(k,d)
  const root=k.done()
  root.name=d.id
  return root
}

function traffic(k:Kit,d:Device) {
  const b=k.box.bind(k), {w,h,l}=d
  const half=w*.5, top=h*.5, end=l*.5
  switch(d.kind){
    case 'freezer':
      b(0,0,0,1.72,1.98,4,0x7cb5c3)
      b(0,-.718,0,2,.568,4,cream)
      for(const t of sides){
        b(t*.987,.252,0,.039,1.383,3.96,aqua,glass)
        b(t*.981,.964,0,.038,.039,3.89,0xbaf3ff,glow)
        for(let i=0;i<4;i++){
          b(t*.987,.241,i-1.5,.049,1.416,.059,chrome,metal)
          b(t*.895,.231,i-1.042,.053,1.238,.793,0x387089,gloss)
        }
        for(let i=0;i<17;i++){
          b(t*1.006,-.561,-1.833+i*.222,.018,.13,.069,soot)
          b(t*.958,-.344,-1.833+i*.221,.109,.225+.26*Math.sin(i*d.pose.x)**2,.262,0xdcffff,paint,0,0,0,pebble)
        }
      }
      break
    case 'booth':
      b(0,-.876,0,1.58,1.222,1.97,orange,paint,0,0,0,round)
      b(0,-1.382,0,1.593,.142,2,ink,rubber)
      b(0,.463,0,1.38,1.46,1.77,0x759eaa,gloss)
      for(const t of sides)for(const r of sides)b(t*.714,.471,r*.932,.116,1.51,.091,steel)
      b(0,1.342,0,1.6,.307,2,orange)
      b(0,1.215,0,1.631,.084,2.027,amber,glow)
      b(0,-.7,-.99,1.256,.62,.085,navy)
      digit(b,d.i+2,0,-.69,-1.048,.455,amber)
      break
    case 'post':
      k.rod([0,-2.5,0],[0,2.5,0],.482,amber,paint)
      k.rod([0,-2.5,0],[0,-1.612,0],.51,tire,rubber)
      for(const y of [-.55,1.941]) k.rod([0,y,0],[0,y+.171,0],.496,cream,glow)
      for(let i=0;i<4;i++)b(.24*Math.sin(i),-.986+i*.143,-.437,.24,.042,.027,rust,paint,.18)
      break
    case 'sedan':
    case 'oncoming':
      car(k,d.i%2?navy:white,false,!!d.motion && d.kind==='sedan')
      break
    case 'carRoof':
      k.child(0,-.033,0,m=>car(m,d.i%2?navy:0xb67053,true))
      k.root.children[0].scale.set(w/2,h/1.6,l/4)
      b(0,top-.084,0,w,.167,l,0x7f8a8e,concrete)
      for(let i=-3;i<=3;i++)b(i*.906,top+.015,i*.826,.087,.053,1.349,ink,paint,0,0,i*.722)
      break
    case 'bus':
      cargo(k,true,0x388a83)
      k.root.scale.set(w/4,h/3,l/12)
      break
    case 'truck':
      for(const t of sides){
        k.child(t*w*.294,0,0,m=>cargo(m,false,t<0?orange:white))
        k.root.children.at(-1)!.scale.set(w*.412/5,h/3,l/14)
        for(let i=0;i<8;i++){
          b(t*half,0,-end*.89+l*i*.126,.126,h*.95,.176,ink,rubber)
          b(t*(half-.265),top+.013,-end*.89+l*i*.126,.365,.026,.171,tire,rubber)
        }
      }
      b(0,top-.113,0,w*.19,.215,l,steel)
      for(let i=-8;i<=8;i++)b(0,top-.009,i*l*.056,w*.2,.021,.072,chrome)
      break
    case 'tiltDeck':
    case 'lift':
    case 'drawbridge':{
      const lift=d.kind==='lift',draw=d.kind==='drawbridge'
      b(0,0,0,w,h,l,lift?amber:draw?0x658292:steel)
      for(const t of sides){
        b(t*(half-.25),top+.006,0,.37,.027,l,soot,rubber)
        for(let j=0;j<10;j++)b(t*(half-.25),top+.03,-end*.9+j*.1*l,.35,.024,.513,amber,paint,0,0,.237*t)
        if(lift){
          for(const q of sides)k.rod([t*(half-.31),-.144,q*end*.8],[t*(half-.31),-4.28,-q*end*.8],.213,steel)
          b(t*(half-.351),.62,-end+.47,.572,1.241,.396,navy)
          digit(b,d.i+1,t*(half-.351),.679,-end+.238,.71,white)
        }
      }
      k.rod([-half,-.11,draw?-end:0],[half,-.11,draw?-end:0],.296,draw?red:orange,paint)
      if(draw){
        b(0,-2,-end+.931,w*.81,2,1.431,soot)
        for(const t of sides)b(t*.82,-1.51,-end+.798,.134,2.75,.372,steel)
      }
      for(let i=-4;i<=4;i++)b(0,top+.005,i*l*.1,w*.789,.016,.022,soot)
      break
    }
    case 'tire':
      b(0,0,0,2,2,2,tire,rubber,0,0,pi/2,torus)
      for(let i=0;i<20;i++) {
        const a=i*pi/10
        b(0,.93*Math.cos(a),.93*Math.sin(a),.79,.129,.155,soot,rubber,0,a)
      }
      break
    case 'reel':
      k.rod([-1.352,0,0],[1.352,0,0],1.591,tire,rubber)
      for(let i=-7;i<=7;i++)b(i*.166,0,0,3.372,3.372,.78,soot,rubber,0,0,pi/2,torus)
      for(const t of sides){
        k.rod([t*1.318,0,0],[t*1.501,0,0],2,oak,paint)
        k.rod([t*1.502,0,0],[t*1.51,0,0],.452,ink,metal)
        for(let i=0;i<10;i++){
          const a=i*pi/5,y=Math.cos(a),z=Math.sin(a)
          k.rod([t*1.513,.46*y,.46*z],[t*1.513,1.915*y,1.915*z],.016,darkOak,paint)
          k.rod([t*1.51,1.536*y,1.536*z],[t*1.558,1.536*y,1.536*z],.082,steel)
        }
      }
      break
    case 'slab':
      b(0,0,0,w,h,l,0x666e76,concrete)
      for(const t of sides){
        b(t*(half-.361),top+.017,0,.211,.032,l,cream)
        for(let j=0;j<5;j++)k.rod([t*half,-.111,j*1.51-3],[t*(half+.736),-.211,j*1.51-3],.042,rust,paint)
        for(let j=0;j<2;j++)b(t*(half-.646),top+.047,-end+.869,.941,.027,.281,amber,glow,0,0,j?.81:-.81)
      }
      for(let i=0;i<8;i++)b(half-i*.846,top+.019,-end+1.44+Math.sin(i+d.i)*.622,.07,.021,1.269,ink,paint,0,0,.84+Math.sin(i+d.i))
      break
    case 'fan':
      k.rod([0,0,.2],[0,0,.258],2,ink,rubber)
      b(0,0,-.026,4,4,1.68,tire,rubber,0,0,0,torus)
      for(let i=-4;i<=4;i++){
        const h=Math.sqrt(3.8-i*i*.16)
        k.rod([i*.4,-h,-.245],[i*.4,h,-.245],.024,steel)
      }
      k.rod([0,0,-.244],[0,0,0],.312,orange,paint)
      k.child(0,0,0,m=>{
        for(let i=0;i<6;i++) {
          const a=i*pi/3
          m.box(.921*Math.cos(a),.921*Math.sin(a),0,1.331,.361,.161,steel,metal,a+.166,0,0,round)
        }
      },(o,t)=>o.rotation.z=t*4+Math.sin(t*.899)*3)
      break
    case 'glass':
      b(0,0,0,w,h,.092,0x4ca8d8,glass)
      for(let i=-3;i<=3;i++)b(w*i/6,0,0,.079,h,.237,0x377191)
      for(let i=-2;i<=2;i++)b(0,h*i/4,0,w,.071,.234,0x5d9cb5)
      for(let i=0;i<12;i++)b(Math.sin(i*2)*4.98,Math.sin(i*5)*2.33,-.076,.048,.691,.023,aqua,gloss,-.441)
      break
  }
}

function garage(k:Kit,s:Section){
  const b=k.box.bind(k)
  for(let d=7;d<s.length-3;d+=s.index===11?36:19){
    const side=d%2?1:-1
    const x=side*(s.width(d)/2+(s.index===12?16:1.1))
    k.frame(s.at(d,x))
    b(0,2.29,0,1.04,4.8,1.18,0x626b76,concrete)
    b(0,1.043,0,1.064,2.1,1.21,navy)
    for(let j=0;j<3;j++)b(0,.35+j*.721,0,1.093,.241,1.24,amber)
    b(0,3.416,0,1.99,2.355,1.41,navy)
    digit(b,s.index===11?1+Math.floor(d/88):s.index-9,0,3.406,-.741,1.58,white)
    b(-side*1.45,4.735,0,4.361,.343,.542,steel,metal)
    b(-side*2.391,4.544,0,2.251,.1,.452,0xffc44f,glow)
    b(side*.54,3.61,0,.081,1.604,1.28,blue,glow)
  }
  switch(s.index){
    case 10:
      for(let i=-1;i<=1;i++){
        k.frame(s.at(35,i*5.6))
        b(0,3.89,0,5.588,.349,4.031,navy)
        b(0,3.478,-1.749,1.129,.512,.47,tire)
        for(const t of sides)b(t*.17,3.473,-2.014,.39,.119,.036,0x6deaad,glow,-t*.59)
        b(2.786,3.362,0,.175,.683,.251,steel)
      }
      for(let i=0;i<4;i++){
        k.frame(s.at(31.51+i*4))
        for(let j=-6;j<=6;j++)b(j,0.027,0,.624,.025,.344,amber,paint,0,0,.518)
      }
      break
    case 11:
      for(let d=34;d<251;d+=5){
        k.frame(s.at(d,5.238))
        b(0,.049,0,.436,.109,3.263,0x31343b,rubber)
        b(0,.102,0,.42,.018,1.373,0xa18f63)
      }
      k.frame(s.at(35,14))
      k.rod([0,-4,0],[0,27,0],3.087,navy,concrete)
      for(let i=0;i<5;i++)k.rod([0,i*5.4,0],[0,i*5.4+.586,0],3.123,amber)
      break
    case 12:
      for(let i=0;i<15;i++){
        k.frame(s.at(30+5*i))
        for(const t of sides)b(t*5.292,.017,2.09,3.149,.025,.149,cream)
      }
      break
    case 13:
      for(let i=0;i<10;i++){
        k.frame(s.at(31+i*4,Math.cos(i*2.3)*2.3))
        for(let j=0;j<5;j++)b(.452*j-1,.03,0,.341,.042,2.611,[0x38537e,0x44736b,0x775a71,0x405977,0x29293e][j],gloss,0,0,.362)
        k.frame(s.at(31+i*4,10,-4.96))
        b(0,0,0,9.87,.048,2.99,orange)
        for(let j=-4;j<=4;j++) b(j,.029,0,.069,.012,2.942,cream)
      }
      k.frame(s.at(32,-4.713,.657))
      k.rod([0,-.6,0],[0,.605,0],.455,ink,gloss)
      for(const t of sides)k.rod([0,t*.342,0],[0,t*.342+.061,0],.469,amber,paint)
      break
    case 14:
      for(const t of sides)for(let i=0;i<3;i++){
        k.frame(s.at(40+i*20,6.576*t))
        b(0,0,0,.372,16,.672,steel,metal)
        for(let j=-5;j<=5;j++)b(-t*.209,j*.82,0,.051,.192,.396,amber)
      }
      break
    case 15:
      for(let i=0;i<4;i++){
        k.frame(s.at(36+i*27.42,2.486))
        k.rod([0,.469,-5.51],[0,.469,5.51],.182,rust,paint)
        for(let j=-2;j<=2;j++){
          k.rod([0,.469,2.2*j-.051],[0,.469,2.2*j+.051],.243,steel)
          k.rod([0,-2,2.2*j],[0,.369,2.2*j],.088,steel)
          k.rod([0,-2,2.2*j],[-3,-.396,2.2*j],.101,rust,paint)
        }
      }
      break
    case 16:
      for(let i=-1;i<=1;i++){
        k.frame(s.at(s.length-10,i*3))
        b(0,3.34,0,2.722,.152,3,amber)
        for(const t of sides)b(t*1.322,3.83,0,.136,1.077,3,amber)
        b(0,3.17,-1.467,2.634,.259,.137,tire)
        k.child(0,3.169,-1.561,m=>m.box(0,0,0,2.51,.214,.092,orange,glow),
          (o,t)=>o.visible=(t+4*(i+1))%12>9.8 && Math.sin(t*13)>0)
      }
      break
    case 17:
      for(let i=0;i<22;i++){
        const d=32+i*1.291
        k.frame(s.at(d,(i%2?-1:1)*(4.46+1.155*Math.sin(i*2.3)),-1.56))
        b(0,0,0,1.86,1.579,2.628,0x828487,concrete,i*.321,i*.27,i*.908,pebble)
      }
      break
    case 18:
      for(let i=0;i<18;i++){
        k.frame(s.at(31+5*i))
        for(const t of sides){
          b(t*3.64,.032,0,.231,.023,3.829,white)
          b(t*5.323,.054,0,.379,.081,.85,blue,glow)
        }
      }
      break
    case 19:
      k.frame(s.at(40,10))
      b(0,2.286,0,9.394,12.442,.827,0x1555b5,paint,0,0,0,round)
      for(const t of sides){
        b(2.051,2.342,t*.456,1.467,8.38,.164,white,glow)
        for(const y of [2.655,5.9])b(-.02,y,t*.456,4.681,1.369,.165,white,glow)
        b(-2.07,4.219,t*.456,1.386,3.429,.167,white,glow)
        k.rod([3.765*t,-8,.814],[3.765*t,8,.814],.156,steel)
        for(let j=-2;j<=1;j++)k.rod([3.765*t,j*4,.817],[-3.765*t,j*4+4,.814],.13,steel)
      }
      break
  }
}

function freeway(k:Kit,s:Section){
  const b=k.box.bind(k)
  for(let d=12;d<s.length;d+=23){
    const t=d%2?-1:1
    k.frame(s.at(d,t*(s.width(d)/2+1.151)))
    k.rod([0,-.42,0],[0,5.476,0],.111,steel)
    k.rod([0,5.476,0],[-1.68*t,5.89,0],.111,steel)
    b(-1.689*t,5.861,0,1.111,.24,.56,ink)
    b(-1.689*t,5.712,0,1.096,.094,.501,0xffc267,glow)
    for(let i=0;i<3;i++)b(0,.6+i*.306,0,.272,.164,.271,orange)
    k.child(0,1.897,0,m=>m.box(0,0,0,.435,.29,.435,orange,glow,0,0,0,cylinder),(o,t)=>o.visible=Math.sin(t*5+d)>-.2)
  }
  switch(s.index){
    case 20:
      for(let i=0;i<15;i++){
        k.frame(s.at(31+5.56*i))
        for(let j=-2;j<=2;j++) b(3*j,.019,0,.156,.024,3.11,cream)
        for(const t of sides)b(t*9,.021,0,.166,.019,5.581,amber)
      }
      break
    case 21:
      for(let i=0;i<15;i++){
        const d=31.5+i*3
        k.frame(s.at(d))
        for(const t of sides) {
          b(1.63*t,-.68,0,.413,1.513,3.015,0x929394,concrete,.411*t)
          b(t*.956,.024,0,.115,.016,1.834,ink,rubber,0,0,.07*Math.sin(i))
        }
      }
      break
    case 22:
      for(let i=0;i<2;i++){
        k.frame(s.at(46.5+13*i,0,-1.523))
        k.child(0,0,0,m=>cargo(m,true,0x2c9589))
        k.root.children.at(-1)!.scale.set(2,1,1.08)
      }
      break
    case 23:
      for(let i=0;i<8;i++){
        k.frame(s.at(33+i*12,(i%2?-1:1)*7.138,-3.513))
        b(0,0,0,1.412,5.433,1.888,0x858785,concrete)
        for(let j=-2;j<=2;j++)k.rod([j*.241,2.664,.11],[j*.26,3.123+.186*Math.sin(j),.21],.058,rust,paint)
      }
      break
    case 24:
      k.frame(s.at(22))
      for(const t of sides){
        k.rod([t*9,-.591,0],[t*9,7,0],.152,steel)
        k.rod([-9,5.761+t*.656,0],[9,5.761+t*.656,0],.131,steel)
        b(t*3.376,5.884,-.286,6.031,2.671,.192,0x256441)
        const hue=t>0?blue:amber
        b(t*5.296,5.931,-.415,.323,1.71,.055,hue,glow,t*.676)
        for(const r of sides)b(t*5.73+r*.196,6.48-r*t*.183,-.418,.218,.831,.076,hue,glow,.774-.8*t+r*.751)
        const j=t>0?[1,8,0]:[0,6,5]
        for(let i=0;i<3;i++)digit(b,j[i],t*2.847+1.02-i,5.87,-.432,1.197,cream)
      }
      break
    case 25:
      for(const t of sides){
        k.frame(s.at(44,t*8.63,-2.28))
        k.rod([0,-5.86,0],[0,2.694,0],.518,0x6c7478,concrete)
        b(0,.492,0,.41,.55,24,steel)
        for(let i=0;i<7;i++)b(0,.529,-11+i*3.2,.439,.574,.511,orange)
      }
      break
    case 26:
      for(let i=0;i<15;i++){
        k.frame(s.at(33+i*6))
        b(0,6.633,0,15.238,.593,6,soot)
        b(0,6.294,0,5.792,.18,.32,white,glow)
        for(const t of sides) {
          b(t*6.986,5.198,0,2.61,.32,6.009,0xb9bec2,concrete,-t*.983)
          if(t<0&&i>4)continue
          b(t*7.832,2.477,0,.427,4.89,6,soot)
          for(let j=0;j<4;j++)b(t*7.591,.6+j*1.234,0,.117,1.197,5.959,j===1?0x4881a3:0xe1e7e6)
        }
      }
      break
    case 27:
      for(let d=39;d<s.length-4;d+=19){
        k.frame(s.at(d,-6.843))
        for(let i=0;i<5;i++)b(0,1.114-.138*i,.992*i,.34,.149,1.279,steel,metal,0,.124)
        b(0,.42,0,.276,.936,.243,ink)
        b(0,.783,-.16,.31,.266,.08,orange,glow)
      }
      break
    case 28:
      for(const t of sides){
        k.frame(s.at(s.length-10,3*t))
        for(const r of sides){
          b(r*1.954,3.608,0,.315,1.334,4.664,amber)
          b(r*1.88,2.744,0,.385,.448,4.58,ink)
        }
        b(0,2.92,0,4,.263,4.655,steel,metal)
        k.child(0,2.91,-2.36,m=>m.box(0,0,0,3.55,.248,.102,orange,glow),(o,time)=>o.visible=(time+(t>0?0:5))%10>8.26)
      }
      break
    case 29:
      k.frame(s.at(s.length-22))
      for(const t of sides){
        b(t*6.168,3.003,0,.385,6,.41,0x5389ac)
        for(let j=0;j<6;j++)b(t*6.622,.35,j*1.11,1.512,.831,1.011,cream,concrete,.121*j,0,0,round)
      }
      b(0,6.22,0,13,.442,.475,0x5389ac)
      b(0,.097,0,7,7,.426,red,paint,0,pi/2,0,torus)
      break
  }
}
