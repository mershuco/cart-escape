import assert from 'node:assert/strict'
import {before,test} from 'node:test'
import {Race,initPhysics} from '../server/physics'
import {endlessCourse,COURSES} from '../shared/courses'
import {devices,liftTiming,minimumLiftRiders,poseAt} from '../shared/devices'
import {sections,parking,jumps,lowerLandings,slabs} from '../shared/endless'
import {entry} from '../shared/towerTrack'
import {add,CART_REAR_HOOK,clamp,dot,magnitude,mix,NEUTRAL,rotate,sub} from '../shared/model'

before(initPhysics)
test('all 100 sections share consecutive endpoints and leave room for a four-cart start',()=>{
  assert.equal(COURSES.length,8)
  assert.equal(sections.length,100)
  sections.forEach((section,i)=>{
    if(i>0)assert.ok(magnitude(sub(section.at(0),sections[i-1].at(sections[i-1].length)))<0.001,section.id)
    assert.ok(section.width(10)>=14,section.id)
    assert.ok(slabs.some(s=>s.section===i&&s.kind==='yard'),section.id)
  })
  assert.ok(jumps.some(j=>j.id==='10-09'&&j.gap===30))
  assert.equal(parking.length,4)
})

test('easy catch decks are removed and a difficult catch deck still supports a cart',()=>{
  assert.equal(lowerLandings['01-07'].length,0)
  assert.equal(lowerLandings['02-04'].length,0)
  assert.ok(lowerLandings['05-07'].length>0)
  const section=sections.find(s=>s.id==='05-10')!
  const race=new Race(endlessCourse,['a'],1,section.index)
  try {
    race.phase='racing'
    const body=race.carts[0].body
    const landing=lowerLandings[section.id][0]
    body.setTranslation({x:landing.x+Math.cos(landing.yaw)*5,y:landing.y+2.6,z:landing.z-Math.sin(landing.yaw)*5},true)
    for(let i=0;i<110;i++)race.step(new Map())
    assert.equal(race.resets,0)
    assert.ok(race.carts[0].grounded>=2)
    assert.ok(body.translation().y<landing.y+1.1)
  } finally {race.dispose()}
})

test('every cart must reach the chapter checkpoint and park in its own bay',()=>{
  for(const count of [1,2,3,4]){
    const ids=Array.from({length:count},(_,i)=>String(i))
    const race=new Race(endlessCourse,ids,1)
    const controls=new Map(ids.map(id=>[id,{...NEUTRAL,brake:1}]))
    const steps=(ticks:number)=>{for(let i=0;i<ticks;i++)race.step(controls)}
    const line=(positions:typeof parking,n:number)=>{
      race.carts.slice(0,n).forEach(({body},i)=>{
        const p=positions[i]
        body.setTranslation({...p,y:p.y+0.7},true)
        body.setRotation({x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)},true)
        body.setLinvel({x:0,y:0,z:0},true)
        body.setAngvel({x:0,y:0,z:0},true)
      })
      for(const [i,chain] of race.chains.entries()){
        const a=race.carts[i].body.translation(),b=race.carts[i+1].body.translation()
        if(magnitude(sub(a,b))>10)continue
        for(const [j,link] of chain.bodies.entries()){
          const t=(j+1)/(chain.bodies.length+1),yaw=positions[i].yaw
          link.setTranslation({x:a.x+(b.x-a.x)*t-.97*Math.sin(yaw),y:a.y-.36,z:a.z+(b.z-a.z)*t-.97*Math.cos(yaw)},true)
          link.setLinvel({x:0,y:0,z:0},true)
        }
      }
    }
    try {
      assert.equal(race.chains.length,count-1)
      race.phase='racing'
      const gate=entry(10)
      const row=ids.map((_,i)=>sections[10].at(10,(i-(count-1)/2)*2.05))
      assert.equal(row[0].y,gate.p.y)
      // Test partial occupancy before the chains can pull a misplaced cart.
      const far=race.carts.at(-1)!.body.translation()
      line(row,count-1)
      race.carts.forEach(c=>{c.grounded=4})
      assert.equal(race.tower!.status(race.carts,0,1).save,false)
      race.carts.at(-1)!.body.setTranslation(far,true)
      line(row,count)
      steps(24)
      assert.equal(race.checkpoint,1)
      race.reset()
      assert.equal(race.snapshot().tower?.section,10)

      race.checkpoint=9
      line(parking,count-1)
      assert.equal(race.tower!.status(race.carts,9,1).done,false)
      line(parking,count)
      steps(90)
      assert.equal(race.phase,'finished','team of '+count)
      assert.equal(race.snapshot().finish,count)
    } finally {race.dispose()}
  }
})

test('a lift stop follows the deck and clears the exit after docking',()=>{
  const stop=devices.find(d=>d.kind==='stop'&&d.code==='04-03')!
  const lift=stop.parentDeck
  const {wait,duration}=liftTiming(lift)
  const state={time:20,section:32,parked:0,players:4,events:{[lift.id]:20}}
  assert.equal(poseAt(stop,state).visible,true)
  state.time+=wait+duration+1
  assert.equal(poseAt(stop,state).visible,false)
  assert.equal(poseAt(lift,state).y-lift.pose.y,lift.rise)
})

test('the 04-03 lift waits for two of four riders and carries four chained carts',()=>{
  const race=new Race(endlessCourse,['a','b','c','d'],1)
  const device=devices.find(d=>d.code==='04-03'&&d.motion==='lift')!
  const section=sections[device.section]
  // Move the intact group as a unit before putting one cart outside the loading zone.
  const middle=section.at(device.d)
  middle.y=device.pose.y+device.h/2
  const initial=entry(0).p
  const rotateY=middle.yaw-entry(0).heading
  const cos=Math.cos(rotateY),sin=Math.sin(rotateY)
  for(const body of [...race.carts.map(c=>c.body),...race.chains.flatMap(c=>c.bodies)]){
    const p=sub(body.translation(),initial)
    body.setTranslation({x:middle.x+p.x*cos+p.z*sin,y:middle.y+p.y,z:middle.z+p.z*cos-p.x*sin},true)
    body.setRotation({x:0,y:Math.sin(middle.yaw/2),z:0,w:Math.cos(middle.yaw/2)},true)
  }
  const brakes=new Map(race.playerIds.map(id=>[id,{...NEUTRAL,brake:1}]))
  const bodies=race.carts.map(c=>c.body)
  const links=race.chains.flatMap(c=>c.bodies)
  assert.deepEqual([1,2,3,4].map(minimumLiftRiders),[1,1,2,2])
  const mounted=bodies.map(body=>body.translation())
  const dockStart=device.d-device.l/2-3
  const offDeck=(index:number)=>section.at(dockStart,10+index*2,0.7)
  const tick=()=>race.tower!.machinery.step(bodies,links,1/60)
  try {
    for(let i=1;i<4;i++)bodies[i].setTranslation(offDeck(i),true)
    for(let i=0;i<120;i++)tick()
    assert.equal(race.tower!.snapshot().events[device.id],undefined)
    bodies[1].setTranslation(mounted[1],true)
    tick()
    const start=race.tower!.snapshot()
    assert.equal(start.events[device.id],start.time)
    assert.equal(start.liftCountdown,5)
    const {wait,duration}=liftTiming(device)
    assert.equal(wait,5)
    for(let i=0;i<60*4;i++)tick()
    assert.equal(poseAt(device,race.tower!.snapshot()).y,device.pose.y)
    assert.equal(race.tower!.snapshot().liftCountdown,1)
    bodies[1].setTranslation(offDeck(1),true)
    tick()
    assert.equal(race.tower!.snapshot().liftCountdown,undefined)
    assert.equal(race.tower!.snapshot().events[device.id],undefined)
    bodies[1].setTranslation(mounted[1],true)
    tick()
    assert.equal(race.tower!.snapshot().liftCountdown,5)
    for(let i=0;i<330;i++)tick()
    assert.ok(poseAt(device,race.tower!.snapshot()).y>device.pose.y)
    race.tower!.machinery.reset()
    for(let i=0;i<4;i++)bodies[i].setTranslation(mounted[i],true)
    race.phase='racing'
    for(let i=0;i<Math.ceil((wait+duration+1)*60);i++)race.step(brakes)
    assert.equal(poseAt(device,race.tower!.snapshot()).active,true)
    for(const cart of race.carts){
      assert.ok(cart.grounded>=2)
      assert.ok(cart.body.translation().y>middle.y+device.rise)
    }
  } finally {race.dispose()}
})


test('2–4 chained carts can drive single file across the 05-09 beam',()=>{
  const section=sections[48]
  const front=section.at(23)
  const direction={x:Math.sin(front.yaw),y:0,z:Math.cos(front.yaw)}
  const station=(position:typeof direction)=>23+dot(sub(position,front),direction)
  for(const count of [2,3,4]){
    const ids=Array.from({length:count},(_,i)=>String(i))
    const race=new Race(endlessCourse,ids,1)
    try{
      for(const [i,cart] of race.carts.entries()){
        const p=section.at(23-i*3,0,.7)
        cart.body.setTranslation(p,true)
        cart.body.setRotation({x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)},true)
      }
      const anchors=race.carts.map(({body})=>add(body.translation(),rotate(CART_REAR_HOOK,body.rotation())))
      race.chains.forEach((chain,i)=>chain.bodies.forEach((body,j)=>
        body.setTranslation(mix(anchors[i],anchors[i+1],(j+1)/(chain.bodies.length+1)),true)))
      race.phase='racing'
      let cleared=false
      for(let tick=0;tick<2000;tick++){
        const drives=new Map(race.carts.map(cart=>{
          const p=cart.body.translation()
          const target=section.at(station(p)+4)
          const forward=rotate({x:0,y:0,z:1},cart.body.rotation())
          const angle=Math.atan2(target.x-p.x,target.z-p.z)-Math.atan2(forward.x,forward.z)
          const steer=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*.95,-1,1)
          const speed=magnitude(cart.body.linvel())
          return [cart.id,{...NEUTRAL,steer,push:speed<3.8?1:0,brake:speed>4.2?.48:0}]
        }))
        race.step(drives)
        if(race.carts.every(cart=>station(cart.body.translation())>115&&cart.grounded>=2&&
          cart.body.translation().y>section.at(115).y-.5)){
          cleared=true
          break
        }
      }
      assert.equal(race.resets,0)
      assert.equal(cleared,true,'team of '+count)
    } finally {race.dispose()}
  }
})

test('falling icicle breaks against the cart before it can crush it through glass',()=>{
  const ice=devices.find(d=>d.code==='08-06'&&d.kind==='icicle'&&d.i===0)!
  const race=new Race(endlessCourse,['a'],1,ice.section)
  try{
    const cart=race.carts[0].body
    const p=sections[ice.section].at(ice.d,0,.7)
    cart.setTranslation(p,true)
    race.phase='racing'
    const brakes=new Map([['a',{...NEUTRAL,brake:1}]])
    let broke=false
    for(let tick=0;tick<117;tick++){
      race.step(brakes)
      const state=race.tower!.snapshot()
      if(state.events?.[ice.id]!==undefined){
        assert.equal(poseAt(ice,state).visible,false)
        broke=true
      }
      assert.ok(cart.translation().y>p.y-.25)
    }
    assert.ok(broke)
  }finally{race.dispose()}
})
