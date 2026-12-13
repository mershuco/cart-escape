import type {Section,Slab,Pose} from './tower'
import type {Surface} from './courses'
import {clamp,lerp,magnitude,sub,mix,type Vec} from './model'

/** Road stations are horizontal arc lengths in metres. */
type Deck={from:number;to:number;rise:number;width:number;side:number}
export const decks:Record<string,Deck[]>={}
function deck(id:string,count:number,length:number,width:number,rise=0,start=30) {
  const list=decks[id]??=[]
  const begin=list.at(-1)?.to??start
  for(let i=0;i<count;i++) list.push({from:begin+i*length,to:begin+(i+1)*length,rise,width,side:0})
}
deck('01-09',1,12,10)
deck('02-05',3,20,12,4)
deck('02-08',3,10,7)
deck('03-03',1,18,8,0,66)
deck('03-04',10,10,12)
deck('03-05',1,20,3,0,56)
deck('03-06',1,24,14)
deck('04-03',1,20,12,28)
deck('04-04',3,20,20)
deck('04-05',24,4,9)
deck('04-08',6,10,10)
deck('04-10',1,25,25,30)
deck('05-01',1,8,3.5)
deck('05-03',5,20,12)
deck('05-04',1,28,9,2)
deck('05-05',2,20,12,20)
deck('05-06',1,65,10)
deck('05-07',1,12,6,0,50)
deck('05-08',12,10,10)
deck('06-04',1,24,14)
deck('06-06',1,16,9)
deck('07-02',5,20,20)
deck('07-02',1,24,24)
deck('07-04',8,8,12,1)
deck('07-05',1,20,12,25)
deck('07-06',1,12,12,25)
deck('07-08',1,25,3.5)
deck('08-02',6,12,12)
deck('08-06',4,5,5)
deck('08-07',1,12,8,30)
deck('09-02',20,8,8)
deck('09-03',1,24,24)
deck('09-04',5,10,9)
deck('09-04',1,8,8,6)
deck('09-06',1,14,12,12)
deck('09-08',1,14,12)
deck('09-09',18,8,8)
deck('10-01',4,20,12,30)
deck('10-02',1,12,12)
deck('10-04',4,14,6)
deck('10-05',10,10,10)
deck('10-07',1,20,16,15)

const palettes=[
  [0xE4E7DD,0x467467,0xD94B3E], [0x626B76,0x263344,0xF7B52F],
  [0x393E46,0x89939C,0xFF8B34], [0x233A54,0x8496A4,0xFFA225],
  [0x495461,0xB76A34,0xFFBE26], [0x30354D,0xA6B5C8,0x53DCF0],
  [0x493225,0xB7813B,0xF3D78A], [0xDDEAF2,0x587891,0xF17A36],
  [0xD8CDB1,0x668875,0xE8B958], [0xE6EDF4,0x263041,0x54DDF4]
]
export const slabs:Slab[]=[]
export const sections:Section[]=[]
// Keep recovery decks at long jumps, narrow exposed routes and the pressure switch.
const recoverySections=new Set([
  '02-09','03-04','03-10','04-02','05-07','05-10','06-10','08-09','08-10','09-07','09-10','10-09',
])
export const lowerLandings:Record<string,Pose[]>={}
export const jumps:{id:string;launch:number;gap:number;angle:number;landing:number}[]=[]
export const parking:Pose[]=[]
const rad=Math.PI/180
const tangent=(yaw:number,f:number,side=0)=>({x:Math.sin(yaw)*f+Math.cos(yaw)*side,y:0,z:Math.cos(yaw)*f-Math.sin(yaw)*side})
export function offset(p:Pose,f:number,side=0,height=0):Pose {
  const v=tangent(p.yaw,f,side)
  return {...p,x:p.x+v.x,y:p.y+height,z:p.z+v.z}
}
type Knot={d:number;pose:Pose;w:number}
const origin:Pose={x:-250,y:-30,z:-250,pitch:0,roll:0,yaw:0}
const pad=(n:number)=>String(n).padStart(2,'0')
type Lane={width:number;side:number;surface?:Surface;kind?:string;speed?:number;cross?:number;rails?:number;lift?:number}
function tile(index:number,a:Pose,b:Pose,w0:number,w1:number,kind:string,surface:Surface,rails=0,belt?:Vec) {
  const l=magnitude(sub(a,b))
  if(l<0.001) return
  const yaw=Math.atan2(b.x-a.x,b.z-a.z),pitch=-Math.asin(clamp((b.y-a.y)/l,-1,1))
  const corner=(p:Pose,s:number)=>offset(p,0,s*Math.cos(p.roll),s*Math.sin(p.roll))
  const quad:[Vec,Vec,Vec,Vec]=[corner(a,w0/2),corner(a,-w0/2),corner(b,w1/2),corner(b,-w1/2)]
  const pose={...mix(a,b,0.5),yaw,pitch,roll:(a.roll+b.roll)*0.5}
  slabs.push({pose,w:(w0+w1)/2,l,h:kind==='lower'?0.42:0.32,section:index,kind,surface,rails,belt,quad})
}

// Elevation of each section's exit. Transitions share the very same end point.
const heights=[
  [-30,-30,-30,-30,-26,-22,-18,-3,-1,0],
  [1,28,29,30,42,43,49,50,50,50],
  [58,61,65,68,70,75,78,104,115,120],
  [127,134,162,167,175,182,188,193,190,220],
  [235,260,270,272,312,328,338,360,390,400],
  [405,415,420,425,430,435,525,539,549,550],
  [562,570,581,594,619,644,684,690,699,700],
  [723,728,793,808,815,822,852,864,896,900],
  [941,971,993,1020,1040,1070,1110,1130,1196,1200],
  [1320,1330,1380,1400,1420,1440,1455,1498,1500,1500]
]
const widths=[
  [30,5,10,20,14,12,4.5,10,10,14],
  [18,11,14,11,12,5,14,7,12,4],
  [22,3,8,12,3,14,12,12,14,12],
  [15,12,12,12,9,5.7,12,10,12,25],
  [3.5,2.8,12,9,12,10,6,10,2.3,12],
  [14,5,9,14,4,9,8,5,14,12],
  [12,12,12,12,12,12,6,3.5,9,14],
  [10,12,10,14,5.5,5,8,2.8,14,15],
  [10,8,12,9,3,12,10,16,8,15],
  [12,12,6,6,10,12,16,2,14,30]
]
// Quarter-turns chosen to keep the stacked route compact with clear approach corridors.
const stationTurns=[
  [0,0,0,0,0,0,0,-1,-1,0],
  [0,1,0,1,0,0,0,1,-1,0],
  [0,1,0,1,-1,-1,0,0,0,0],
  [-1,-1,0,0,0,-1,0,0,0,-1],
  [0,0,0,-1,0,0,0,-1,0,-1],
  [0,0,-1,0,0,0,0,-1,0,-1],
  [0,0,-1,0,0,0,0,0,-1,0],
  [0,0,-1,0,0,0,-1,0,0,1],
  [0,1,0,0,1,0,1,0,0,1],
  [0,0,0,1,0,0,1,0,1,0]
]
type Options={kind?:string;surface?:Surface;rails?:number;turn?:number;gap?:boolean;lanes?:Lane[];roll?:number}
class Route implements Section {
  nodes:Knot[]
  id:string
  palette:number[]
  goal:number
  w:number
  lower:Pose[]=[]
  get end(){return this.nodes[this.nodes.length-1]}
  get length(){return this.end.d}
  get y(){return this.end.pose.y}
  get remain(){return this.goal-this.y}
  constructor(readonly index:number,start:Pose) {
    const chapter=Math.floor(index/10),n=index%10
    this.id=pad(chapter+1)+'-'+pad(n+1)
    this.palette=palettes[chapter]
    this.goal=heights[chapter][n]
    this.w=widths[chapter][n]
    this.nodes=[{d:0,w:index===0?30:16,pose:{...start,pitch:0,roll:0}}]
    lowerLandings[this.id]=this.lower
    this.run(24,0,this.end.w,{kind:'yard'})
    this.run(6,0,this.w,{kind:'turn'})
  }
  private locate(d:number) {
    let l=0,r=this.nodes.length-1
    while(r-l>1){const m=(r+l)>>1;if(this.nodes[m].d<=d)l=m;else r=m}
    const a=this.nodes[l],b=this.nodes[r]
    return {a,b,t:clamp((d-a.d)/(b.d-a.d),0,1)}
  }
  at=(d:number,side=0,height=0)=>{
    const {a,b,t}=this.locate(d)
    const p=mix(a.pose,b.pose,t)
    const roll=lerp(a.pose.roll,b.pose.roll,t)
    const pitch=-Math.atan2(b.pose.y-a.pose.y,b.d-a.d)
    return offset({...p,pitch,roll,yaw:lerp(a.pose.yaw,b.pose.yaw,t)},0,side*Math.cos(roll),height+side*Math.sin(roll))
  }
  width=(d:number)=>{const {a,b,t}=this.locate(d);return lerp(a.w,b.w,t)}
  run(distance:number,rise=0,width=this.end.w,opt:Options={}) {
    if (distance<1e-5) return
    const a=this.end,turn=(opt.turn??0)*rad,r=turn?distance/turn:0
    const steps=Math.ceil(Math.max(1,Math.abs(turn)/(rad*10),distance/19))
    for(let j=1;j<=steps;j++){
      const t=j/steps,angle=turn*t
      const p=offset(a.pose,turn?r*Math.sin(angle):distance*t,r*(1-Math.cos(angle)),rise*t)
      p.yaw+=angle;p.roll=lerp(a.pose.roll,opt.roll??0,t)
      const b={d:a.d+distance*t,pose:p,w:lerp(a.w,width,t)}
      const prev=this.end
      this.nodes.push(b)
      if(opt.gap)continue
      const {kind='road',surface='dry',rails=0}=opt
      if(opt.lanes) {
        for(const lane of opt.lanes) {
          const shift=(point:Pose)=>offset(point,0,lane.side,lane.lift)
          const belt=lane.speed||lane.cross?tangent(p.yaw,lane.speed??0,lane.cross):undefined
          tile(this.index,shift(prev.pose),shift(p),lane.width,lane.width,lane.kind??kind,lane.surface??surface,lane.rails??rails,belt)
        }
      } else tile(this.index,prev.pose,p,prev.w,b.w,kind,surface,rails)
    }
  }
  arc(radius:number,turn:number,rise=0,width=this.end.w,opt:Options={}) {
    this.run(radius*Math.abs(turn)*rad,rise,width,{...opt,turn})
  }
  stages() {
    for(const gap of decks[this.id]) {
      if(this.length<gap.from) this.run(gap.from-this.length)
      this.run(gap.to-gap.from,gap.rise,this.end.w,{gap:true})
      if(this.id==='07-02'||this.id==='04-04'||this.id==='09-03'){
        const flank=Math.min(3,gap.width*.18)
        for(const d of [gap.from,gap.to]){
          const width=this.id==='07-02'&&gap.width>20?13:flank
          this.path([[d-1.55,0,-.017,width],[d+1.55,0,-.017,width]],'bridge')
        }
      }
    }
  }
  // Auxiliary ribbons may lie on either side of the route or below it.
  path(path:[number,number,number,number][],kind='bridge',surface:Surface='dry',rails=0) {
    if(kind==='lower'&&!recoverySections.has(this.id))return
    for(let i=1;i<path.length;i++) {
      const [d,x,h,w]=path[i-1],[dd,xx,hh,ww]=path[i]
      const a=this.at(d,x,h),b=this.at(dd,xx,hh)
      if(kind==='lower')this.lower.push({...a,...mix(a,b,0.5)})
      tile(this.index,a,b,w,ww,kind,surface,rails)
    }
  }
  // Full catch-basin, then a rising outside shoulder merging at the exit.
  catch(from:number,to:number,depth=5,side=1,reach=14) {
    const w=Math.max(reach,Math.max(this.width(to),this.width(to-3))/2+6)
    const flatEnd=to-depth*3.1
    if(flatEnd<=from+3) return
    const sx=side*(w-3)
    this.path([[from,0,-depth,2*w],[flatEnd,0,-depth,2*w]],'lower')
    this.path([[flatEnd,sx,-depth,6],[to,sx,0,6]],'lower')
    this.path([[to,sx,0,6],[to+5,sx/2,0,w+2],[to+10,0,0,Math.min(this.width(to+10),8)]],'lower')
  }
  jump(gap:number,angle=16,landing=38,fall=1) {
    const grad=Math.tan(angle*rad)
    for(let i=0;i<8;i++)this.run(1,grad*(i+0.5)/8,this.end.w,{kind:'jump'})
    this.run(2,2*grad,this.end.w,{kind:'jump'})
    const launch=this.length
    jumps.push({id:this.id,launch,gap,angle,landing})
    this.run(gap,-fall,16,{gap:true})
    this.run(10,-1.1,16,{kind:'land',rails:3})
    this.run(landing-10,0,16,{kind:'land',rails:3})
    this.catch(launch-2,launch+gap+landing-10,Math.min(this.id==='02-09'?12:6,(landing-14)/3.2),-1,15)
  }
  finish() {
    const turn=stationTurns[Math.floor(this.index/10)][this.index%10]*90
    const length=Math.max(12,Math.abs(this.remain)/0.26)
    const arc=Math.abs(turn)*rad*19
    const total=Math.max(length,12+arc)
    const before=total-arc
    const up=this.remain/total
    this.run(before,up*before,16,{kind:'turn',rails:turn?3:0})
    if(turn)this.run(arc,this.remain,16,{turn,rails:3})
  }
}

function mall(s:Route,n:number) {
  switch(n) {
  case 1: s.run(12,0,12,{rails:3}); break
  case 2:
    for(const angle of [38,-38,-38,38])s.arc(18,angle,0,5,{kind:'road'})
    break
  case 3:
    s.run(20,0,10,{surface:'wet'})
    s.arc(16,90,0,10,{rails:3,surface:'wet'})
    break
  case 4: s.run(22);break
  case 5: s.run(40,4,14,{rails:3});break
  case 6:
    s.run(50,0,12,{surface:'belt',kind:'belt',lanes:[-1,0,1].map(i=>({side:i*4,width:4,speed:i===1?-2.5:3.6}))})
    s.run(10,0,12,{surface:'belt',kind:'belt',lanes:[{side:0,width:12,cross:-2.2}]})
    break
  case 7:
    s.run(48,0,4.5,{kind:'bridge'})
    s.run(14,0,16,{kind:'yard'})
    s.catch(27,80,5)
    break
  case 8:
    for(let i=0;i<2;i++)s.run(35,35*Math.tan(rad*12),10,{kind:'belt',surface:'belt',lanes:[{width:10,side:0,speed:-1.7,rails:i===0?3:1}]})
    break
  case 9:
    s.stages()
    s.run(24,0,10,{kind:'bridge'})
    s.jump(2,12,28)
    break
  case 10:s.run(34,0,12,{surface:'wet',rails:3});break
  }
}

function parkingLot(s:Route,n:number) {
  switch(n) {
  case 1:
    for(let i=0;i<4;i++){
      for(let j=0;j<4;j++) s.run(.75,[.045,.045,-.045,-.045][j])
      s.run(1)
    }
    s.arc(20,-90,1,12,{rails:3})
    break
  case 2:
    s.run(4)
    for(let i=0;i<5;i++) s.arc(14,180,5.4,11,{rails:i<2?3:i<4?2:0})
    break
  case 3:
    s.run(84,0,14)
    s.path([[23,5,0,6],[30,14,0,14],[100,14,0,14],[110,5,0,6]],'bridge')
    s.path([[30,-2.5,.02,3.4],[46,-5.2,1.82,3.4],[92,-5.2,1.82,3.4],[108,-2.5,.02,3.4]],'bridge')
    break
  case 4:
    s.arc(21,135,0,11,{surface:'wet',rails:1})
    s.arc(21,-45,0,11,{surface:'wet'})
    // Awnings follow the outside of the bend, then slope into the apron.
    for(let i=0;i<9;i++)s.path([[30+i*5,10,-5,10],[35+i*5,10,-5,10]],'lower')
    s.path([[75,10,-5,10],[93,8,0,7],[96,4,0,6]],'lower')
    break
  case 5:s.stages();break
  case 6:
    for(const a of [-90,90,90,-90]){
      s.run(12,0,3.5,{kind:'bridge',rails:1})
      s.run(3,0,7,{kind:'turn'})
      s.arc(6,a,0,7,{kind:'turn'})
      s.run(3,0,3.5,{kind:'turn'})
    }
    break
  case 7:
    for(let i=0;i<3;i++){
      s.run(15,1,14,{rails:3})
      s.run(4,.5,20,{kind:'turn'})
      s.run(8,.5,14,{kind:'turn'})
    }
    break
  case 8:s.stages();s.run(25,0,14);s.catch(29,74,6);break
  case 9:s.run(80,0,12,{rails:3});s.jump(4,14,58);break
  case 10:
    s.run(10,0,4,{kind:'bridge'})
    s.arc(10,180,0,4,{kind:'bridge',rails:2})
    s.run(16,0,4,{kind:'bridge'})
    break
  }
}

// A long, gently curving bypass beside the straight drawbridge.
function bypass(s:Route) {
  const points:Pose[]=[]
  let p=s.at(24,4)
  points.push(p)
  for(const a of [90,0,-90,0,-90,0,90]) {
    const count=a?9:1,r=a?12*Math.sign(a):0
    const length=points.length===21?29:40
    const entry=p
    for(let i=1;i<=count;i++){
      const t=i/count,angle=a*rad*t
      p=offset(entry,a?r*Math.sin(angle):length,r*(1-Math.cos(angle)))
      p.yaw+=angle
      points.push(p)
    }
  }
  for(let i=1;i<points.length;i++)tile(s.index,points[i-1],points[i],7,7,'bridge','dry',3)
}
function freeway(s:Route,n:number) {
  switch(n) {
  case 1:
    s.run(86,8,22,{surface:'wet',rails:3})
    break
  case 2:
    for(let i=0;i<3;i++){
      s.run(15,1,3,{kind:'bridge'})
      if(i<2){s.run(3,0,9,{kind:'turn'});s.run(6,0,9,{kind:'turn'});s.run(3,0,3,{kind:'turn'})}
    }
    s.run(14,0,16)
    s.catch(28,101,5)
    break
  case 3:
    s.run(10,2.8,8,{kind:'bridge'})
    s.run(26,0,8,{kind:'bridge'})
    s.stages()
    break
  case 4:s.stages();s.run(34,0,16,{kind:'yard'});s.catch(30,153,5);break
  case 5:s.stages();s.run(19);s.run(13,0,16,{kind:'yard'});bypass(s);break
  case 6:s.stages();s.run(35,5,14,{rails:3});s.catch(29,78,6);break
  case 7:s.run(90,3,12,{surface:'wet',rails:1});break
  case 8:
    for(let i=0;i<3;i++){
      s.arc(23,90,8,12,{rails:1,surface:'wet'})
      s.run(26,0,12,{rails:3})
      s.jump(2+i,14,33)
      s.run(6,0,12)
    }
    break
  case 9:s.run(85,11,14,{rails:3});break
  case 10:s.run(95,0,12,{rails:3});s.jump(12,18,46);break
  }
}

function warehouse(s:Route,n:number) {
  switch(n) {
  case 1:
    s.run(80,0,15,{kind:'belt',surface:'belt',lanes:[2.5,-1,3,-2,4].map((speed,i)=>({width:3,side:(i-2)*3,speed}))})
    break
  case 2:
    s.run(90,0,12)
    s.run(32,0,15)
    s.catch(25,140,5)
    // Perimeter return belt leads back to the launch apron.
    tile(s.index,s.at(28,-11,-5),s.at(122,-11,-5),4,4,'belt','belt',0,tangent(s.at(28).yaw,-3))
    break
  case 3: case 4: case 5: case 8:case 10:
    s.stages()
    if([4,5,8].includes(n)){s.run(40,0,15);s.catch(27,s.length-12,5)}
    break
  case 6:
    for(let k=0;k<2;k++){
      for(let i=0;i<4;i++){
        const u=Math.sin(Math.PI*(i+.5)/4)*(k?-1:1)
        s.run(8,0,5.7,{kind:'belt',surface:'belt',lanes:[{width:2.5,side:-1.6,speed:2-u},{width:2.5,side:1.6,speed:2+u}]})
      }
      s.run(k?10:11,0,k?15:5.7,{kind:k?'turn':'yard'})
    }
    break
  case 7:s.run(60,0,12,{rails:3});break
  case 9:
    for(let i=0;i<3;i++)s.run(4,-Math.tan((i+.5)*rad*8)*4,12,{kind:'slide',surface:'wet'})
    const start=s.length
    s.run(22,-22*Math.tan(25*rad),12,{kind:'slide',surface:'wet'})
    s.run(6,-1.2,12,{kind:'slide',surface:'wet'})
    for(let i=0;i<2;i++){
      const a=s.at(start+i*11),b=s.at(start+(i+1)*11)
      for(const side of [-1,1])for(let c=0;c<3;c++){
        const edge=(p:Pose,j:number)=>offset(p,0,side*(6+j*.95),j*j*.25)
        const first=side===1?c+1:c,last=side===1?c:c+1
        const quad=[edge(a,first),edge(a,last),edge(b,first),edge(b,last)] as [Vec,Vec,Vec,Vec]
        const pose={...a,...mix(quad[0],quad[3],.5),roll:side*Math.atan2((2*c+1)*.25,.95)}
        slabs.push({section:s.index,pose,quad,w:1,l:magnitude(sub(a,b)),h:.3,kind:'slide',surface:'wet'})
      }
    }
    s.run(28)
    s.jump(7,17,42)
    break
  }
}
function construction(s:Route,n:number) {
  switch(n) {
  case 1:
    s.stages()
    for(const a of [90,-90,-90,90,90,-90]){
      s.run(8,1.5,3.5,{kind:'bridge'})
      s.run(3,.5,7,{kind:'turn'})
      s.arc(6,a,0,7,{kind:'turn'})
      s.run(3,.5,3.5,{kind:'turn'})
    }
    break
  case 2:
    for(let i=0;i<5;i++){
      s.run(18,5,2.8,{kind:'bridge'})
      s.run(2,0,7,{kind:'turn'})
      s.run(8,0,7,{kind:'turn'})
      s.run(2,0,2.8,{kind:'turn'})
      const center=s.at(s.length-6)
      for(const side of i%2===0?[1,-1]:[i===1?-1:1]){
        const p={...center,yaw:center.yaw+side*Math.PI/2}
        tile(s.index,offset(p,3.5),offset(p,17),2.5,2.5,'bridge','dry')
        tile(s.index,offset(p,17),offset(p,25),8,8,'turn','dry',3)
      }
    }
    break
  case 3:case 4:case 5:case 6:s.stages();break
  case 7:
    s.stages()
    s.run(12)
    s.run(10,0,16)
    s.path([[18,6,0,6],[24,6,0,6],[35,6,-2,6],[53,6,-2,6],[62,6,0,6],[72,6,0,6],[82,0,0,8]],'lower', 'dry', 1)
    break
  case 8:
    s.stages()
    s.arc(16,90,4,10,{rails:2})
    s.arc(16,-90,4,10,{rails:1})
    s.run(38,2,10)
    s.jump(4,15,36)
    break
  case 9:
    for(let i=0;i<4;i++){
      s.run(16,3,2.3,{kind:'bridge'})
      s.run(1,0,7,{kind:'turn'})
      s.run(2,0,7,{kind:'turn'})
      s.run(1,0,2.3,{kind:'turn'})
    }
    for(const x of [-4.5,-8]){
      for(let i=0;i<3;i++){
        const d=50+i*15
        const path:[number,number,number,number][]=[]
        for(let k=0;k<=15;k++)path.push([d+k,x,0,2.3])
        s.path(path)
      }
    }
    for(const d of [50,73,95])s.path([[d-3,-5.7,.03,9.3],[d+3,-5.7,.03,9.3]],'turn')
    break
  case 10:
    s.run(150,8,12,{rails:3})
    s.jump(17,20,48)
    break
  }
}
function railroad(s:Route,n:number) {
  switch(n) {
  case 1:s.run(51,0,14,{rails:3});break
  case 2:
    for(let i=0;i<8;i++){
      s.run(14,1.25,5,{kind:'bridge'})
      s.run(1,0,5,{kind:'bridge'})
    }
    break
  case 3:s.run(76,5,9);s.catch(24,88,7);break
  case 4:case 6:s.stages();s.run(36);s.catch(25,s.length-11,6);break
  case 5:
    s.run(8,-2,4,{kind:'bridge'})
    s.arc(16,45,0,4,{kind:'bridge'})
    s.arc(16,-45,0,4,{kind:'bridge'})
    s.run(42,7,4,{kind:'bridge',rails:2})
    break
  case 7:
    for(let j=0;j<3;j++)s.arc(30,-360,30,8,{kind:'bridge',rails:2})
    break
  case 8:s.run(52,14,5,{kind:'bridge',rails:3});break
  case 9:
    for(let i=0;i<3;i++){
      s.run(24,2,9,{kind:'bridge'})
      s.run(6,.5,18,{kind:'turn'})
      s.run(12,.5,18,{kind:'yard'})
    }
    break
  case 10:s.run(100,0,12,{rails:3});s.jump(17,20,58);break
  }
}

function clock(s:Route,n:number) {
  switch(n) {
  case 1:
    s.run(20,0,12,{rails:3})
    s.run(43,12,12,{rails:3})
    break
  case 2:
    s.stages()
    s.run(.9,0,24,{kind:'turn'})
    s.run(19.1,0,24,{kind:'yard',rails:3})
    break
  case 4:case 5:case 6:case 8:s.stages();break
  case 3:
    for(let i=0;i<3;i++){
      s.run(18,3,12,{rails:3})
      s.run(8,.5,16,{kind:'turn',rails:3})
      s.run(7,0,12,{kind:'turn',rails:3})
    }
    break
  case 7:
    s.arc(17.5,720,40,3,{kind:'bridge'})
    break
  case 9:
    s.arc(19,140,3,9,{kind:'bridge',rails:2})
    s.arc(19,35,1,14,{kind:'turn'})
    s.arc(19,35,1,9,{kind:'turn'})
    s.arc(19,150,4,9,{kind:'bridge',rails:2})
    break
  case 10:s.run(42,0,14);break
  }
}
function snow(s:Route,n:number) {
  switch(n) {
  case 1:
    for(let i=0;i<10;i++)s.run(11,2.3,10,{surface:i%2?'snow':'gravel'})
    break
  case 2:
    s.stages()
    s.run(37,0,16,{surface:'ice'})
    s.catch(26,118,6)
    break
  case 3:
    for(const angle of [180,-180,180,-180]){
      s.run(18,1.25,13,{surface:'snow'})
      s.arc(26,angle,15,10,{surface:'ice',rails:angle>0?1:2})
    }
    break
  case 4:
    for(let i=0;i<3;i++){
      s.run(23,4,16,{surface:'snow',rails:3})
      s.run(6,.5,21,{kind:'turn',surface:'snow',rails:3})
      s.run(7,.5,16,{kind:'turn',surface:'snow',rails:3})
    }
    break
  case 5:
    for(let i=0;i<15;i++){
      const h=(j:number)=>-8*Math.sin(Math.PI*j/15)
      s.run(6,h(i+1)-h(i),5.5,{kind:'bridge',surface:'wet'})
    }
    break
  case 6:s.stages();s.run(64,7,5,{surface:'ice'});s.catch(26,78,6);break
  case 7:s.stages();break
  case 8:
    for(let i=0;i<2;i++){
      s.run(30,6,2.8,{kind:'bridge',surface:'gravel'})
      s.run(6,0,14,{kind:'turn'})
      s.run(18,0,14,{kind:'yard'})
      s.run(6,0,2.8,{kind:'turn'})
    }
    break
  case 9:
    for(const a of [-45,90,-45])s.run(100,10,14,{turn:a,surface:'snow'})
    for(let j=0;j<3;j++){
      const side=j%2?1:-1
      for(let k=0;k<10;k++)s.path([[30+j*100+k*10,side*12,-7,12],[40+j*100+k*10,side*12,-7,12]],'lower','snow')
    }
    break
  case 10:
    s.arc(20,180,-4,15,{roll:-.12,surface:'snow'})
    s.run(12,0,15)
    s.run(128,5,15,{rails:3})
    s.jump(23,20,68,2)
    break
  }
}
function ruins(s:Route,n:number) {
  switch(n) {
  case 1:
    for(let i=0;i<12;i++){
      s.run(6,0,10)
      s.run(11,41/12,6,{kind:'bridge'})
    }
    s.catch(28,71,6)
    break
  case 2:case 3:case 4:case 6:case 8:s.stages();break
  case 5:
    s.arc(23,90,6,3,{kind:'bridge',surface:'wet',rails:1})
    s.run(46,8,3,{kind:'bridge',surface:'wet',rails:1})
    s.arc(23,-90,6,3,{kind:'bridge',surface:'wet',rails:1})
    break
  case 7:
    s.run(12,0,16,{kind:'turn'})
    s.run(46,11,8,{kind:'bridge'})
    s.arc(13,45,3,10,{kind:'bridge'})
    s.arc(13,-90,5,10,{kind:'bridge'})
    s.arc(13,45,3,10,{kind:'bridge'})
    s.run(46,-8,8,{kind:'bridge'})
    s.run(12,0,16,{kind:'turn'})
    for(const drop of [75,145])s.path([[67,0,-drop,37],[97,0,-drop,37],[135,0,-drop,37]],'lower')
    break
  case 9:
    for(const d of decks[s.id])s.run(d.to-d.from,1.12,8,{gap:true,turn:20})
    break
  case 10:s.run(135,1,15,{rails:3});s.jump(23,20,68,2);break
  }
}
function orbit(s:Route,n:number) {
  switch(n) {
  case 1:case 4:case 7:s.stages();break
  case 2:
    s.stages()
    s.run(76,0,12)
    s.catch(27,87,6)
    break
  case 3:s.arc(50,360,50,6,{kind:'bridge',rails:3});break
  case 5:s.stages();s.run(39);s.catch(111,145,7);break
  case 6:
    for(let i=0;i<20;i++)s.run(8,1,12,{roll:rad*20*Math.sin(Math.PI*(i+1)/20)**2,rails:3})
    break
  case 8:
    for(let i=0;i<4;i++){
      s.run(21,5,2,{kind:'bridge'})
      s.run(1,0,7,{kind:'turn'})
      s.run(7,0,7,{kind:'turn'})
      s.run(1,0,2,{kind:'turn'})
    }
    break
  case 9:
    s.run(140,1,14,{rails:3})
    s.jump(30,20,83,2)
    break
  case 10:
    // A chord fan with a flat, broad centre for the four numbered return slots.
    for(let i=0;i<30;i++){
      const z=2*(i+1)-30
      s.run(2,0,Math.max(1,2*Math.sqrt(900-z*z)),{kind:'return'})
    }
    for(let i=0;i<4;i++)parking.push(s.at(60,(1.5-i)*2.6))
    break
  }
}
const chapters=[mall,parkingLot,freeway,warehouse,construction,railroad,clock,snow,ruins,orbit]
for(let index=0;index<100;index++){
  const prev=sections.at(-1)
  const s=new Route(index,prev?prev.at(prev.length):origin)
  chapters[Math.floor(index/10)](s,index%10+1)
  if(index<99)s.finish()
  sections.push(s)
}
