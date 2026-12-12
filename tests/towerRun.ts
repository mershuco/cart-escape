import {Race,initPhysics} from '../server/physics'
import {sections,slabs,lowerLandings,jumps,parking} from '../shared/endless'
import {endlessCourse} from '../shared/courses'
import {towerTrack} from '../shared/towerTrack'
import {devices} from '../shared/devices'
import {NEUTRAL,sub,dot,magnitude} from '../shared/model'
await initPhysics()
console.log('sections',sections.length,'slabs',slabs.length,'length',towerTrack.distance,'devices',devices.length)
const drive=(push=0,brake=0,steer=0)=>new Map([['a',{...NEUTRAL,push,brake,steer}]])
const ids=process.argv.slice(2)
const race=new Race(endlessCourse,['a'],1)
race.phase='racing'
const start=performance.now()
for(const s of (ids.length?ids.map(id=>sections.find(s=>s.id===id)!):sections)){
  const p=s.at(10)
  const b=race.carts[0].body
  const set=(at:typeof p,dy:number,speed=0)=>{
    b.setTranslation({...at,y:at.y+dy},true)
    b.setRotation({x:0,y:Math.sin(at.yaw/2),z:0,w:Math.cos(at.yaw/2)},true)
    b.setLinvel({x:speed*Math.sin(at.yaw),y:0,z:speed*Math.cos(at.yaw)},true)
    b.setAngvel({x:0,y:0,z:0},true)
  }
  set(p,.70)
  const tick=(count:number,push=0,brake=0)=>{
    const dr=drive(push,brake)
    for(let i=0;i<count;i++)race.step(dr)
  }
  tick(30,0,1)
  const wheels=race.carts[0].grounded
  tick(138,1)
  const distance=dot(sub(b.translation(),p),{x:Math.sin(p.yaw),y:0,z:Math.cos(p.yaw)})
  let fall='-'
  const land=lowerLandings[s.id][0]
  if(land){
    set(land,2.6)
    tick(90,0,1)
    fall=(b.translation().y-land.y).toFixed(2)
  }
  console.log(s.id,'loaded',wheels,'drive',distance.toFixed(2),'drop',fall, wheels<2||distance<6||Number(fall)<-1?'CHECK':'')
  for(const j of jumps.filter(j=>j.id===s.id)){
    set(s.at(j.launch-24),.71,20)
    const launch=s.at(j.launch)
    let speed=0,air=0
    for(let n=0;n<300;n++){
      tick(1,1)
      const delta=dot(sub(b.translation(),launch),{x:Math.sin(launch.yaw),y:0,z:Math.cos(launch.yaw)})
      if(delta>0){
        if(!speed)speed=magnitude(b.linvel())
        if(!race.carts[0].grounded)air++
        if(air>4&&race.carts[0].grounded){
          console.log('  jump',j.gap,'speed',speed.toFixed(1),'landing',delta.toFixed(1),'height', (b.translation().y-launch.y).toFixed(1))
          break
        }
      }
      if(n===299)console.log('  jump not landed',j.gap,speed)
    }
  }
}
console.log('elapsed',performance.now()-start)
race.dispose()
