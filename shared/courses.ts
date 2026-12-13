import { CART_SPACING, CART_START_HEIGHT, clamp, lerp, magnitude, mix, sub, unit, type Vec } from './model'

export type Surface = 'dry' | 'wet' | 'gravel' | 'belt' | 'ice' | 'snow'
export const SURFACES: Record<Surface, { grip: number; roll: number; color: number }> = {
  ice:{grip:0.15,roll:0.025,color:0x77c6dc},
  snow:{grip:0.45,roll:0.25,color:0xe7f2fd},
  dry: { grip: 1, roll: 0.10, color: 0x49535c },
  wet: { grip: 0.32, roll: 0.065, color: 0x34798a },
  gravel: { grip: 0.60, roll: 0.23, color: 0x9d6d55 },
  belt: { grip: 0.92, roll: 0.12, color: 0x353643 },
}
type Node = [x: number, y: number, z: number, width?: number]
type Zone = {
  from: number; to: number; surface?: Surface; bank?: number; rail?: 'both' | 'left' | 'right' | 'none'
  belt?: number; wind?: number; gap?: boolean; jump?: boolean
}
type Obstacle = { kind: 'post' | 'stall' | 'cooler' | 'container' | 'press'; segment: number; fraction: number; side: number; size?: Vec }
type Look = { sky: number; fog: number; light: number; accent: number; land: number }
export type Course = {
  id: string; name: string; english: string; difficulty: string; level: number; target: string; description: string
  landmarks: string[]; nodes: Node[]; zones: Zone[]; obstacles: Obstacle[]; checkpoints: [number, number, string][]
  look: Look; rescue?: [number, number, number]; platform?: [number, number]; 
}
export const COURSES: Course[] = [
  {
    id: 'delivery', name: '폐점 후 배송로', english: 'AFTER HOURS', difficulty: '입문', level: 1, target: '5–6분',
    description: '마트 옥상에서 출발해 나선형 램프를 지나세요. 하역장의 노란 기둥에서는 팀원과 같은 쪽으로!',
    landmarks: ['옥상 주차장', '나선형 출차로', '젖은 하역장', '배송 출구'],
    nodes: [[0,49,0,13],[0,30,45,13],[0,18,125,11],[0,12,205,9],[19,8,231,8],[48,5,219,8],[50,1,187,8],[24,-3,175,8],[2,-7,198,9],[-10,-9,247,15],[-10,-9,322,15],[22,-9,403,13],[26,-13,506,12],[10,-17,640,12],[10,-17,830,13]],
    zones: [{from:0,to:9,rail:'both'},{from:9,to:12,surface:'wet',rail:'both'},{from:12,to:14,rail:'both'}],
    obstacles: [{kind:'post',segment:10,fraction:0.25,side:0},{kind:'post',segment:10,fraction:0.49,side:1.4},{kind:'post',segment:10,fraction:0.72,side:-1.3},{kind:'post',segment:11,fraction:0.42,side:2.1}],
    checkpoints: [[9,0.47,'하역 대기 구역'],[12,0.44,'배송 터널']],
    look: {sky:0x101c33,fog:0x233445,light:0xbcd8ff,accent:0x75ffc5,land:0x222f38},
  },
  {
    id:'quarry', name:'채석장 폐도로', english:'THE QUARRY', difficulty:'보통', level:2, target:'6–8분',
    description:'가파른 직선 끝의 연속 헤어핀. 자갈에 닿기 전에 속도를 맞추고, 낮은 정비 턱에서는 같이 당기세요.',
    landmarks:['산 위 계근소','연속 헤어핀','자갈 비탈','옛 검문소'],
    nodes:[[0,109,0,13],[0,90,48,13],[0,62,185,9],[14,56,225,9],[46,51,220,9],[55,48,186,9],[63,34,48,9],[79,29,8,10],[112,24,12,10],[127,20,50,9],[123,5,248,10],[100,-1,368,13],[100,-1,458,14],[137,-12,588,10],[154,-29,752,12],[154,-29,993,12]],
    zones:[{from:0,to:3,rail:'both'},{from:3,to:10,rail:'left'},{from:10,to:13,rail:'left',surface:'gravel'},{from:13,to:15,rail:'right'}],
    obstacles:[], checkpoints:[[5,0.54,'상단 회차로'],[11,0.52,'정비 대피소'],[14,0.43,'계곡 검문소']], rescue:[11,12,1],
    look:{sky:0x795864,fog:0xb87d72,light:0xffc499,accent:0xffbd72,land:0x624a44},
  },
  {
    id:'market',name:'새벽 야시장',english:'NIGHT MARKET',difficulty:'보통',level:2,target:'5–7분',
    description:'좁은 천막 사이를 가로지를까요, 불빛이 밝은 큰길로 돌까요? 팀이 다른 길로 가면 사슬이 가판대를 감쌉니다.',
    landmarks:['시장 위 골목','천막 갈림길','물류 경사로','시장 광장'],
    nodes:[[0,40,0,12],[0,21,45,12],[12,10,140,9],[33,6,210,10],[33,6,275,18],[33,6,364,18],[30,6,437,16],[-12,2,516,9],[-24,-7,604,9],[11,-12,715,11],[22,-12,804,14],[22,-12,966,16]],
    zones:[{from:0,to:11,rail:'both'}],
    obstacles:[{kind:'stall',segment:4,fraction:0.22,side:-2.05,size:{x:4.4,y:3,z:12}},{kind:'stall',segment:4,fraction:0.46,side:-1.8,size:{x:4.6,y:3,z:16}},{kind:'post',segment:4,fraction:0.63,side:-2.1},{kind:'stall',segment:4,fraction:0.8,side:-2.05,size:{x:4.1,y:3,z:13}},{kind:'post',segment:5,fraction:0.45,side:0.15}],
    checkpoints:[[3,0.64,'입구 정렬 구역'],[5,0.69,'가판대 뒤 광장'],[9,0.64,'시장 광장']],
    look:{sky:0x251a38,fog:0x382845,light:0xffcfe2,accent:0xff8fb6,land:0x262333},
  },
  {
    id:'waterpark',name:'물 빠진 워터파크',english:'DRY SPLASH',difficulty:'보통–어려움',level:3,target:'6–8분',
    description:'마찰이 낮은 슬라이드를 내려가고 큰 접시에서 팀 높이를 맞추세요. 밝은 부표가 배수로 방향을 안내합니다.',
    landmarks:['관리동 경사로','젖은 곡면 슬라이드','접시형 슬라이드','배수로 출구'],
    nodes:[[0,76,0,14],[0,57,49,14],[0,34,162,18],[21,21,232,25],[53,12,297,23],[43,6,364,20],[32,6,415,15],[31,6,477,15],[27,-5,536,32],[2,-8,588,35],[-33,-13,637,31],[-34,-18,721,19],[-3,-22,829,13],[24,-22,1004,15]],
    zones:[{from:0,to:2,rail:'both'},{from:2,to:5,surface:'wet',bank:2.5,rail:'both'},{from:5,to:7,rail:'both'},{from:7,to:12,surface:'wet',bank:3.8,rail:'both'},{from:12,to:13,rail:'both'}],
    obstacles:[],checkpoints:[[6,0.55,'접시 앞 점검 데크'],[11,0.75,'배수 점검로']],
    look:{sky:0x76a9b3,fog:0x8bb7be,light:0xffe2bc,accent:0xffa978,land:0x4b7b84},
  },
  {
    id:'sorting',name:'재활용 선별장',english:'SORTING SHIFT',difficulty:'어려움',level:4,target:'6–8분',
    description:'서로 반대 방향의 벨트가 카트를 비틀어요. 화살표를 보고 중앙을 건너거나 바깥쪽 정비로로 돌아가세요.',
    landmarks:['수거차 진입로','교차 컨베이어','압축기 정비 통로','출하장'],
    nodes:[[0,43,0,13],[0,24,45,13],[0,12,150,11],[22,6,230,13],[35,5,310,21],[35,5,382,21],[35,5,465,21],[35,5,535,21],[42,5,613,16],[80,0,703,12],[67,-8,830,12],[27,-8,936,15],[27,-8,1117,15]],
    zones:[{from:0,to:4,rail:'both'},{from:4,to:5,surface:'belt',belt:2.8,rail:'both'},{from:5,to:6,surface:'belt',belt:-3.35,rail:'both'},{from:6,to:7,surface:'belt',belt:3.2,rail:'both'},{from:7,to:12,rail:'both'}],
    obstacles:[{kind:'press',segment:8,fraction:0.47,side:2.4,size:{x:4,y:6,z:12}},{kind:'press',segment:9,fraction:0.38,side:-2.4,size:{x:4,y:6,z:9}}],
    checkpoints:[[3,0.68,'벨트 점검대'],[7,0.63,'정지 구역'],[10,0.6,'출하 대기장']],
    look:{sky:0x272f3c,fog:0x39414a,light:0xffe3a9,accent:0xffc661,land:0x292f38},
  },
  {
    id:'rooftop',name:'옥상 연결로',english:'CROSSWIND',difficulty:'어려움',level:4,target:'6–8분',
    description:'냉각기 뒤에서 숨을 고르고 바람자루를 확인하세요. 먼저 건넌 카트는 바람막이 뒤에서 브레이크를 잡으세요.',
    landmarks:['옥상 주차장','냉각기 통로','횡풍 연결교','외벽 하강 램프'],
    nodes:[[0,86,0,14],[0,67,54,14],[0,59,155,13],[31,59,250,14],[34,59,324,13],[34,59,399,10],[34,58,502,7],[34,58,579,7],[34,58,656,14],[56,58,733,13],[79,43,840,11],[54,25,951,11],[18,13,1057,13],[18,13,1221,13]],
    zones:[{from:0,to:5,rail:'both'},{from:5,to:6,rail:'left',wind:3},{from:6,to:7,rail:'none',wind:6},{from:7,to:8,rail:'left',wind:3},{from:8,to:13,rail:'both'}],
    obstacles:[{kind:'cooler',segment:2,fraction:0.61,side:3.4},{kind:'cooler',segment:3,fraction:0.35,side:-3.6},{kind:'cooler',segment:3,fraction:0.72,side:3.5},{kind:'cooler',segment:8,fraction:0.32,side:3.6}],
    checkpoints:[[4,0.47,'연결교 진입대'],[8,0.59,'바람막이 뒤'],[11,0.6,'하강 중간 데크']],rescue:[6,7,1],
    look:{sky:0x101429,fog:0x253153,light:0xaac3ff,accent:0xa4a3ff,land:0x192844},
  },
  {
    id:'harbor',name:'야간 화물항',english:'LAST FREIGHT',difficulty:'어려움',level:4,target:'7–9분',
    description:'카트를 모두 작업 발판에 올리고 브레이크를 유지하세요. 경고등이 들어오면 발판이 반대편 부두로 움직입니다.',
    landmarks:['컨테이너 야적장','부두 경사','이동식 작업 발판','해안 출구'],
    nodes:[[0,61,0,14],[0,42,49,14],[0,34,153,13],[31,31,269,15],[72,25,371,11],[92,13,506,11],[92,4,640,14],[92,4,719,14],[92,4,791,14],[92,4,874,14],[96,3,955,14],[131,0,1078,15],[131,0,1300,15]],
    zones:[{from:0,to:7,rail:'both'},{from:7,to:8,gap:true},{from:8,to:12,rail:'both'}],
    obstacles:[{kind:'container',segment:2,fraction:0.38,side:-3.7},{kind:'container',segment:2,fraction:0.69,side:3.7},{kind:'container',segment:3,fraction:0.4,side:3.8},{kind:'container',segment:3,fraction:0.74,side:-3.8}],
    checkpoints:[[4,0.59,'부두 상부'],[6,0.68,'발판 대기 구역'],[9,0.67,'건너편 부두']],platform:[7,8],
    look:{sky:0x0c2332,fog:0x193b4c,light:0xadf0eb,accent:0x5be0d9,land:0x173745},
  },
  {
    id:'amusement',name:'폐장한 놀이공원',english:'THE LAST RIDE',difficulty:'최상',level:5,target:'8–10분',
    description:'곡면 퍼레이드길과 연속 둔덕을 한 팀으로 넘으세요. 관람차 조명이 마지막 커브와 결승선을 비춥니다.',
    landmarks:['정문 광장','곡면 퍼레이드길','연속 둔덕','관람차 결승선'],
    nodes:[[0,75,0,16],[0,56,49,16],[4,41,152,17],[38,33,276,21],[7,26,417,22],[-26,20,525,22],[-9,13,622,16],[1,12,702,13],[5,12,739,13],[6.8,13.31,745,13],[9.7,10.8,752,13],[12,12.37,775,13],[15,9.7,782,13],[18,11.35,806,13],[21,7.95,814,13],[24,7,922,16],[39,6,1007,23],[95,1,1054,28],[160,-4,1016,26],[235,-9,1034,17],[318,-9,1135,19],[365,-9,1260,17]],
    zones:[{from:0,to:2,rail:'both'},{from:2,to:6,bank:1.1,rail:'both'},{from:6,to:15,rail:'both'},{from:15,to:19,bank:1.5,rail:'both'},{from:19,to:21,rail:'both'}],
    obstacles:[{kind:'stall',segment:17,fraction:0.57,side:-2.1,size:{x:5,y:3,z:9}}],
    checkpoints:[[6,0.52,'퍼레이드 쉼터'],[15,0.47,'둔덕 착지 광장'],[19,0.55,'관람차 진입대']],
    look:{sky:0x22193e,fog:0x362b57,light:0xffc9f2,accent:0xfbb06d,land:0x322b4b},
  },
]

export const endlessCourse:Course={
  id:'endless',name:'끝없는 장바구니',english:'ENDLESS CART',difficulty:'장편',level:5,target:'10개 챕터',
  description:'폐점한 마트에서 우주 엘리베이터까지, 사슬로 이어진 카트를 몰고 100원 동전을 되찾으세요.',
  landmarks:['폐점 후 대형마트','공중 철도','천공의 폐허','100원 반납소'],
  nodes:[],zones:[],obstacles:[],checkpoints:[],
  look:{sky:0x263344,fog:0x697783,light:0xffffff,accent:0xd94b3e,land:0x384153},
}
export const courseById = (id: string) => id==='endless'?endlessCourse:COURSES.find(course => course.id === id)

export type Sample = { p: Vec; heading: number; width: number; d: number; t: number; segment: number; bank: number; zone: Zone }
export type Terrain = { vertices: Float32Array; indices: Uint32Array; surface: Surface; zone: Zone }
export type Prop = { kind: Obstacle['kind'] | 'rail' | 'ledge'; p: Vec; yaw: number; size: Vec; surface?: Surface }
export type Gate = { p: Vec; heading: number; width: number; d: number; name: string }
export type Track = { sampleRanges?: {low:Vec;high:Vec;begin:number;end:number}[]; samples: Sample[]; terrains: Terrain[]; props: Prop[]; gates: Gate[]; start: Gate; finish: Gate; distance: number; platform?: { a: Vec; b: Vec; yaw: number; width: number; length: number } }
const cache = new Map<string, Track>()

function controlPoint(course: Course, idx: number): Vec {
  const [x,y,z] = course.nodes[clamp(idx,0,course.nodes.length-1)]
  return {x,y,z}
}
function curve(course: Course, i: number, t: number): Vec {
  const p0 = controlPoint(course,i-1), p1 = controlPoint(course,i)
  const p2 = controlPoint(course,i+1), p3 = controlPoint(course,i+2)
  const incoming = unit(sub(p2,p0)), outgoing = unit(sub(p3,p1))
  const length = magnitude(sub(p2,p1)) * 0.68
  if (course.platform && i === course.platform[0]) return mix(p1,p2,t)
  const point = (axis: keyof Vec) =>
    (2*t**3-3*t*t+1)*p1[axis] + (t**3-2*t*t+t)*incoming[axis]*length +
    (-2*t**3+3*t*t)*p2[axis] + (t**3-t*t)*outgoing[axis]*length
  return {x:point('x'),y:point('y'),z:point('z')}
}
export const across = (p: Vec, heading: number, side: number, height = 0): Vec =>
  ({ x:p.x+Math.cos(heading)*side, y:p.y+height, z:p.z-Math.sin(heading)*side })

function terrain(rows: Sample[], zone: Zone, belt = false): Terrain {
  const vertices: number[] = [], indices: number[] = []
  const offsets = belt ? [-0.272, 0.272] : zone.belt ? [-0.5,-0.272,0.272,0.5] : [-0.5,-0.375,-0.25,-0.125,0,0.125,0.25,0.375,0.5]
  for (const row of rows) {
    for (const offset of offsets) {
      const p = across(row.p,row.heading,row.width*offset,row.bank*(2*offset)**2+(belt ? 0.035 : 0))
      vertices.push(p.x,p.y,p.z)
    }
  }
  const columns = offsets.length
  for (let r=0; r<rows.length-1; r++) {
    for (let c=0; c<columns-1; c++) {
      const a=r*columns+c, b=a+columns
      indices.push(a,b,a+1,a+1,b,b+1)
    }
  }
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices),surface:zone.belt && !belt ? 'dry' : zone.surface ?? 'dry',zone}
}

export function buildTrack(course: Course): Track {
  const previous = cache.get(course.id)
  if (previous) return previous
  const samples: Sample[] = [], terrains: Terrain[] = [], props: Prop[] = []
  const segments: Sample[][] = []
  let d = 0
  for (let i=0;i<course.nodes.length-1;i++) {
    const zone = course.zones.find(z=>z.from<=i && z.to>i) ?? {from:i,to:i+1}
    const length = magnitude(sub(controlPoint(course,i+1),controlPoint(course,i)))
    const steps = Math.max(4,Math.ceil(length/3.2))
    const rows: Sample[] = []
    for (let j=0;j<=steps;j++) {
      const t=j/steps, p=curve(course,i,t)
      const v=sub(curve(course,i,Math.min(1,t+0.001)),curve(course,i,Math.max(0,t-0.001)))
      const heading=Math.atan2(v.x,v.z)
      const width=lerp(course.nodes[i][3]??12,course.nodes[i+1][3]??12,t)
      const rampIn=i===zone.from ? clamp(t*length/18,0,1) : 1
      const rampOut=i===zone.to-1 ? clamp((1-t)*length/18,0,1) : 1
      if (j>0) d+=magnitude(sub(p,rows[j-1].p))
      const row={p,heading,width,d,t,segment:i,bank:(zone.bank??0)*Math.min(rampIn,rampOut),zone}
      rows.push(row)
      if (i===0 || j>0) samples.push(row)
    }
    segments.push(rows)
    if (zone.gap) continue
    terrains.push(terrain(rows,zone))
    if (zone.belt) terrains.push(terrain(rows,zone,true))
    for (let j=1;j<rows.length;j++) {
      const a=rows[j-1], b=rows[j]
      for (const side of [-1,1]) {
        if (zone.rail!=='both' && zone.rail!==(side===1?'right':'left')) continue
        const pa=across(a.p,a.heading,side*(a.width/2-0.27),a.bank+0.44)
        const pb=across(b.p,b.heading,side*(b.width/2-0.27),b.bank+0.44)
        props.push({kind:'rail',p:mix(pa,pb,0.5),yaw:Math.atan2(pb.x-pa.x,pb.z-pa.z),size:{x:0.46,y:1.27+Math.abs(pa.y-pb.y),z:Math.hypot(pb.x-pa.x,pb.z-pa.z)+0.18}})
      }
    }
    if (course.rescue && i>=course.rescue[0] && i<course.rescue[1]) {
      for (let j=1;j<rows.length;j++) {
        const a=rows[j-1],b=rows[j],side=course.rescue[2]
        if (i===course.rescue[1]-1 && b.t>0.76) {
          const vertices=[across(a.p,a.heading,side*(a.width/2-0.16),0.025),
            across(a.p,a.heading,side*(a.width/2+1.45),-0.51),
            across(b.p,b.heading,side*(b.width/2-0.16),0.025),
            across(b.p,b.heading,side*(b.width/2+1.45),-0.51)]
          terrains.push({vertices:new Float32Array(vertices.flatMap(p=>[p.x,p.y,p.z])),
            indices:new Uint32Array(side>0?[0,2,1,1,2,3]:[0,1,2,1,3,2]),surface:'gravel',zone})
        }
        const pa=across(a.p,a.heading,side*(a.width/2+1.15),-0.71)
        const pb=across(b.p,b.heading,side*(b.width/2+1.15),-0.71)
        props.push({kind:'ledge',p:mix(pa,pb,0.5),yaw:Math.atan2(pb.x-pa.x,pb.z-pa.z),size:{x:2.4,y:0.38,z:Math.hypot(pb.x-pa.x,pb.z-pa.z)+0.13},surface:'gravel'})
      }
    }
  }
  if (course.id==='amusement') {
    for (const [index,height] of [[8,0.68],[10,0.73],[12,0.78]]) {
      const section=segments[index]
      const rows=[...segments[index-1].slice(0,-1),...section].filter(row=>row.d>=section.at(-1)!.d-13.0)
      const vertices:number[]=[],indices:number[]=[]
      rows.forEach((row,i)=>{
        const t=(row.d-rows[0].d)/(rows.at(-1)!.d-rows[0].d)
        for (const lane of [1.65,2.25,5.2,5.72]) {
          const edge=lane<2 || lane>5.5
          const p=across(row.p,row.heading,lane,edge?0.023:0.023+height*t**1.2)
          vertices.push(p.x,p.y,p.z)
        }
        if (i===0) return
        for (let col=0;col<3;col++) {
          const a=(i-1)*4+col,b=a+4
          indices.push(a,b,a+1,a+1,b,b+1)
        }
      })
      terrains.push({vertices:new Float32Array(vertices),indices:new Uint32Array(indices),surface:'dry',
        zone:{from:index,to:index+1,jump:true}})
    }
  }
  const at = (i: number,fraction: number) => segments[i][Math.round((segments[i].length-1)*fraction)]
  for (const obstacle of course.obstacles) {
    const s=at(obstacle.segment,obstacle.fraction)
    const defaults = obstacle.kind==='post' ? {x:0.75,y:1.75,z:0.75}
      : obstacle.kind==='container' ? {x:3.3,y:3.4,z:13}
      : {x:3.8,y:2.8,z:6}
    const size=obstacle.size??defaults
    props.push({kind:obstacle.kind,p:across(s.p,s.heading,obstacle.side,size.y/2),yaw:s.heading,size})
  }
  const gate = (row: Sample,name: string): Gate => ({p:row.p,heading:row.heading,width:row.width,d:row.d,name})
  const platform = course.platform && {
    a:at(course.platform[0],0).p,b:at(course.platform[1],0).p,yaw:at(course.platform[0],0).heading,length:24,width:11,
  }
  const result: Track = {
    samples,terrains,props,platform,distance:d,
    gates:course.checkpoints.map(([i,t,name])=>gate(at(i,t),name)),
    start:gate(at(0,0.64),'출발 구역'),
    finish:gate(at(course.nodes.length-2,0.88),'결승선'),
  }
  cache.set(course.id,result)
  return result
}

export function closestSample(track: Track, position: Vec): Sample {
  let bestIndex=0, distance = Infinity
  const {sampleRanges:ranges,samples}=track
  const {x,y,z}=position
  // Exact lower bound in the same weighted metric. Preserve traversal
  // order at shared endpoints, including samples on stacked decks.
  const scan=(begin:number,end:number)=>{
    for(let i=begin;i<end;i++){
      const s=samples[i]
      const d=(s.p.x-x)**2+(s.p.z-z)**2+1.25*(s.p.y-y)**2
      if(d<distance||(d===distance&&i<bestIndex)){bestIndex=i;distance=d}
    }
  }
  if(!ranges)scan(0,samples.length)
  else {
    let nearest=ranges[0],min=Infinity
    for(const range of ranges){
      const {low,high}=range
      const d=Math.max(0,low.x-x,x-high.x)**2+Math.max(0,low.z-z,z-high.z)**2+
        1.25*Math.max(0,low.y-y,y-high.y)**2
      if(d<min){min=d;nearest=range}
    }
    // A sample in the nearest box supplies a conservative upper bound.
    const p=samples[nearest.begin].p
    distance=(p.x-x)**2+(p.z-z)**2+1.25*(p.y-y)**2
    bestIndex=nearest.begin
    for(const {low,high,begin,end} of ranges){
      const bound=Math.max(0,low.x-x,x-high.x)**2+Math.max(0,low.z-z,z-high.z)**2+
        1.25*Math.max(0,low.y-y,y-high.y)**2
      if(bound<=distance)scan(begin,end)
    }
  }
  return samples[bestIndex]
}
export function sampleAtDistance(track: Track, d: number): Sample {
  const samples=track.samples
  let lo=0,hi=samples.length-1
  while (lo<hi) {
    const mid=(lo+hi)>>1
    if (samples[mid].d<d) lo=mid+1
    else hi=mid
  }
  const a=samples[Math.max(0,lo-1)],b=samples[lo]
  const blend=a===b ? 0 : clamp((d-a.d)/(b.d-a.d),0,1)
  const heading= a.heading + Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading))*blend
  return {...b,p:mix(a.p,b.p,blend),heading,width:lerp(a.width,b.width,blend),d:lerp(a.d,b.d,blend)}
}
export function spawnAt(track: Track, gate: Gate, slot: number, count=1) {
  const grid=gate===track.start
  const distance=gate.d-(grid?0:slot*CART_SPACING)-1
  const s=sampleAtDistance(track,distance)
  const tangent=sub(sampleAtDistance(track,distance+0.7).p,sampleAtDistance(track,distance-0.7).p)
  const pitch=Math.atan2(-tangent.y,Math.hypot(tangent.x,tangent.z))
  const spacing=Math.min(2.05,(s.width-3)/Math.max(1,count-1))
  const lateral=grid?((count-1)/2-slot)*spacing:0
  return { p:across(s.p,s.heading,lateral,CART_START_HEIGHT/Math.cos(pitch)), yaw:s.heading, pitch }
}
