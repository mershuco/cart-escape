import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Race, initPhysics } from '../server/physics'
import { across, closestSample, COURSES, courseById, spawnAt, type Course } from '../shared/courses'
import { add, CHAIN_LENGTH, CHAIN_SEGMENTS, CART_REAR_HOOK, magnitude, mix, NEUTRAL, rotate, sub, type Vec } from '../shared/model'

before(initPhysics)
const straight:Course={
  ...COURSES[0],id:'test-straight',
  nodes:[[0,0,0,12],[0,0,45,12],[0,0,115,12],[0,0,185,12]],
  zones:[{from:0,to:3,rail:'both'}],obstacles:[],checkpoints:[[1,0.7,'테스트']],
}
const steps=(race:Race,count:number,inputs=new Map())=>{for (let i=0;i<count;i++) race.step(inputs)}
const translateTrain=(race:Race,offset:Vec)=>{
  const bodies=[...race.carts.map(cart=>cart.body),...race.chains.flatMap(chain=>chain.bodies)]
  for (const body of bodies) {
    body.setTranslation(add(body.translation(),offset),true)
    body.setLinvel({x:0,y:0,z:0},true)
    body.setAngvel({x:0,y:0,z:0},true)
  }
}

test('all starting grids hold through countdown then coast downhill with no input',()=>{
  for (const course of COURSES) {
    const race=new Race(course,['a','b','c','d'],1)
    try {
      const grid=race.snapshot().carts
      assert.ok(grid.every(c=>Math.abs((c.p.z-grid[0].p.z)*Math.cos(race.track.start.heading)+(c.p.x-grid[0].p.x)*Math.sin(race.track.start.heading))<0.03))
      assert.ok(grid.slice(1).every((c,i)=>grid[i].p.x-c.p.x>1.5))
      steps(race,179)
      assert.equal(race.phase,'countdown')
      assert.deepEqual(race.snapshot().carts.map(cart=>cart.p),grid.map(cart=>cart.p))
      steps(race,181)
      const state=race.snapshot()
      assert.equal(state.phase,'racing')
      assert.equal(state.resets,0)
      for (const [i,cart] of state.carts.entries()) {
        assert.ok(grid[i].p.y-cart.p.y>2 && magnitude(cart.v)>5,course.name)
        assert.ok(cart.grounded>=2 && !cart.tipped,course.name)
      }
      for (const chain of state.chains) {
        assert.ok(chain.points.slice(1).every((p,i)=>magnitude(sub(p,chain.points[i]))<0.37),course.name)
      }
    } finally {race.dispose()}
  }
})

test('foot pushes, steering and brakes use loaded wheel contacts',()=>{
  const race=new Race(straight,['a'],1)
  try {
    steps(race,183)
    const initial=race.snapshot().carts[0]
    const push=new Map([['a',{...NEUTRAL,push:1}]])
    steps(race,194,push)
    const rolling=race.snapshot().carts[0]
    assert.ok(rolling.p.z-initial.p.z>7)
    assert.ok(rolling.wheels.every(distance=>distance<0.45))
    steps(race,30,new Map([['a',{...NEUTRAL,push:0.8,steer:0.75,lean:0.6}]]))
    const steering=race.snapshot().carts[0]
    assert.ok(steering.q.y>0.09)
    steps(race,60,new Map([['a',{...NEUTRAL,brake:1}]]))
    assert.ok(magnitude(race.snapshot().carts[0].v)<magnitude(steering.v)*0.35)
  } finally {race.dispose()}
})

test('holding the push input accelerates a grounded cart past the old speed cutoff',()=>{
  const course:Course={...straight,id:'test-long-straight',
    nodes:[[0,0,0,12],[0,0,45,12],[0,0,390,12],[0,0,700,12]],checkpoints:[]}
  const race=new Race(course,['a'],1)
  try {
    steps(race,180)
    const push=new Map([['a',{...NEUTRAL,push:1}]])
    let speed=0
    for (let second=2;second<=10;second+=2) {
      steps(race,120,push)
      const cart=race.snapshot().carts[0]
      assert.equal(cart.grounded,4)
      assert.ok(cart.v.z>speed+1)
      speed=cart.v.z
    }
    assert.ok(speed*3.6>76)
    steps(race,120)
    assert.ok(race.snapshot().carts[0].v.z<speed)
  } finally {race.dispose()}
})

test('steering after a frontal rail crash backs the cart clear and turns it',()=>{
  for (const steer of [-1,1]) {
    const race=new Race(straight,['a'],1)
    try {
      steps(race,183)
      const cart=race.carts[0].body
      cart.setTranslation({x:2.5,y:0.7,z:35},true)
      cart.setRotation({x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2},true)
      cart.setLinvel({x:9,y:0,z:0},true)
      steps(race,55,new Map([['a',{...NEUTRAL,push:1}]]))
      const stalled=cart.translation()
      assert.ok(stalled.x>4.3 && magnitude(cart.linvel())<0.1)
      steps(race,60,new Map([['a',{...NEUTRAL,steer}]]))
      const facing=rotate({x:0,y:0,z:1},cart.rotation())
      assert.ok(cart.translation().x<stalled.x-0.45)
      assert.ok(-steer*facing.z>0.65)
    } finally {race.dispose()}
  }
})

test('a flipped cart can get back onto its wheels only with matching steering while chained to a teammate',()=>{
  for (const steer of [-1,1]) {
    for (const angle of [-Math.PI/2,Math.PI/2,Math.PI]) {
      const race=new Race(straight,['a','b'],1)
      try {
        steps(race,183)
        const cart=race.carts[1].body
        cart.setRotation({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)},true)
        cart.setTranslation({...cart.translation(),y:Math.abs(angle)>2?0.72:0.68},true)
        steps(race,36)
        const before=race.snapshot()
        assert.ok(before.carts[1].tipped)
        if (angle!==Math.PI) {
          assert.equal(before.carts[1].recoverSide,Math.sign(angle))
          steps(race,45,new Map([['b',{...NEUTRAL,steer:-Math.sign(angle),lean:Math.sign(angle)}]]))
          assert.ok(race.snapshot().carts[1].tipped)
          if (steer!==Math.sign(angle)) continue
        }
        steps(race,75,new Map([['b',{...NEUTRAL,steer}]]))
        const after=race.snapshot()
        assert.ok(!after.carts[1].tipped && after.carts[1].grounded>=2)
        assert.ok(steer*(after.carts[1].p.x-before.carts[1].p.x)>0.05)
        assert.equal(after.resets,0)
        assert.equal(after.chains.length,1)
        const points=after.chains[0].points
        assert.ok(points.slice(1).every((point,i)=>magnitude(sub(point,points[i]))<0.34))
      } finally {race.dispose()}
    }
  }
})

test('a cart against the rail can use the open side to recover',()=>{
  const race=new Race(straight,['a','b'],1)
  try {
    steps(race,183)
    translateTrain(race,{x:4.55-race.carts[0].body.translation().x,y:0,z:0})
    const cart=race.carts[0].body
    cart.setRotation({x:0,y:0,z:1,w:0},true)
    cart.setTranslation({...cart.translation(),y:0.72},true)
    steps(race,36)
    const before=race.snapshot().carts[0]
    assert.ok(before.tipped)
    steps(race,75,new Map([['a',{...NEUTRAL,steer:-1}]]))
    const state=race.snapshot()
    const after=state.carts[0]
    assert.ok(!after.tipped && after.grounded>=2 && after.p.x<before.p.x-0.5)
    assert.equal(state.resets,0)
  } finally {race.dispose()}
})

test('surface friction changes stopping distance at the same speed',()=>{
  const distances=['dry','wet','gravel'].map(surface=>{
    const course:Course={...straight,id:`test-${surface}`,zones:[{from:0,to:3,surface:surface as 'dry'|'wet'|'gravel'}]}
    const race=new Race(course,['a'],1)
    try {
      steps(race,182)
      const cart=race.carts[0].body
      const start=cart.translation().z
      cart.setLinvel({x:0,y:0,z:5},true)
      steps(race,68,new Map([['a',{...NEUTRAL,brake:1}]]))
      return cart.translation().z-start
    } finally {race.dispose()}
  })
  assert.ok(distances[1]>distances[0]+0.65,JSON.stringify(distances))
  assert.ok(Math.abs(distances[2]-distances[0])>0.06,JSON.stringify(distances))
})

test('four carts transmit tension, preserve their attachment points and reset together after a deep fall',()=>{
  const ids=['front','middle-a','middle-b','rear']
  const race=new Race(straight,ids,1)
  try {
    steps(race,185)
    const quiet=race.snapshot()
    let highest=0
    const brake=new Map(ids.map((id,index)=>[id,{...NEUTRAL,push:index===0?1:0,brake:index===3?1:0}]))
    for (let frame=0;frame<600;frame++) {
      race.step(brake)
      if (frame%5===0) highest=Math.max(highest,...race.snapshot().chains.map(chain=>chain.tension))
    }
    const pulling=race.snapshot()
    assert.ok(highest>quiet.chains[0].tension+0.32)
    assert.ok(magnitude(sub(pulling.carts[3].p,quiet.carts[3].p))>0.10)
    for (const [i,chain] of pulling.chains.entries()) {
      const front=pulling.carts[i], rear=pulling.carts[i+1]
      assert.ok(magnitude(sub(chain.points[0],add(front.p,rotate(CART_REAR_HOOK,front.q))))<0.001)
      assert.ok(magnitude(sub(chain.points.at(-1)!,add(rear.p,rotate(CART_REAR_HOOK,rear.q))))<0.001)
      assert.equal(chain.points.length,CHAIN_SEGMENTS+1)
      assert.ok(chain.points.slice(1).every((p,i)=>magnitude(sub(p,chain.points[i]))<0.37))
    }
    translateTrain(race,{x:10,y:-12,z:0})
    for (let i=0;i<37 && race.epoch===0;i++) race.step(new Map())
    const reset=race.snapshot()
    assert.equal(reset.resets,1)
    assert.equal(reset.epoch,1)
    assert.ok(reset.time>pulling.time)
    assert.deepEqual(reset.carts.map(c=>c.id),ids)
    reset.carts.forEach((cart,index)=>{
      const expected=spawnAt(race.track,race.track.start,index,ids.length)
      assert.ok(magnitude(sub(cart.p,expected.p))<0.0001,JSON.stringify(cart.p))
      assert.equal(magnitude(cart.v),0)
    })
  } finally {race.dispose()}
})

test('checkpoints and finish require every cart',()=>{
  const race=new Race(straight,['a','b'],3)
  try {
    steps(race,183)
    const advance=(index:number,z:number)=>race.carts[index].body.setTranslation({x:0,y:0.70,z},true)
    const gate=race.track.gates[0]
    translateTrain(race,{x:0,y:0,z:gate.p.z+0.24-race.carts[0].body.translation().z})
    advance(0,gate.p.z+0.24);advance(1,gate.p.z-2.69)
    steps(race,2)
    assert.equal(race.snapshot().checkpoint,0)
    advance(1,gate.p.z+0.2);advance(0,gate.p.z+2.8)
    steps(race,2)
    assert.equal(race.snapshot().checkpoint,1)
    const finish=race.track.finish.p.z
    translateTrain(race,{x:0,y:0,z:finish+0.25-race.carts[0].body.translation().z})
    advance(0,finish+0.25);advance(1,finish-2.74)
    steps(race,2)
    assert.equal(race.snapshot().phase,'racing')
    advance(1,finish+0.22);advance(0,finish+2.9)
    steps(race,2)
    assert.equal(race.snapshot().phase,'finished')
  } finally {race.dispose()}
})

test('work platform waits for every cart and lowers its exit barrier at the far dock',()=>{
  const race=new Race(courseById('harbor')!,['a','b','c','d'],4)
  try {
    steps(race,184)
    const {a,b}=race.track.platform!
    const ids=race.carts.map(c=>c.id)
    const parked=new Map(ids.map(id=>[id,{...NEUTRAL,brake:1}]))
    const position=race.carts[0].body.translation()
    translateTrain(race,sub({x:a.x+3.075,y:a.y+0.70,z:a.z+0.25},position))
    steps(race,110,parked)
    assert.equal(race.snapshot().device.mode,'waiting')
    translateTrain(race,{x:0,y:0,z:6.2})
    steps(race,115,parked)
    assert.notEqual(race.snapshot().device.mode,'waiting')
    steps(race,1060,parked)
    const landed=race.snapshot()
    assert.equal(landed.device.mode,'landed')
    assert.ok(landed.carts.every(cart=>cart.p.z>b.z-24))
    steps(race,435,new Map(ids.map(id=>[id,{...NEUTRAL,push:1}])))
    const ashore=race.snapshot()
    assert.ok(ashore.carts.every(cart=>cart.p.z>b.z+2),JSON.stringify(ashore.carts.map(c=>c.p.z)))
  } finally {race.dispose()}
})

function placePair(race: Race, first: Vec, second: Vec, yaw:number, lateral:number) {
  const q={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
  const positions=[first,second]
  positions.forEach((p,i)=>{
    const body=race.carts[i].body
    body.setTranslation(p,true);body.setRotation(q,true)
    body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true)
  })
  const start=add(first,rotate(CART_REAR_HOOK,q)),end=add(second,rotate(CART_REAR_HOOK,q))
  race.chains[0].bodies.forEach((body,i)=>{
    const t=(i+1)/(race.chains[0].bodies.length+1),sag=Math.sin(t*Math.PI)
    body.setTranslation(add(mix(start,end,t),{x:lateral*sag,y:-0.30*sag,z:0}),true)
    body.setLinvel({x:0,y:0,z:0},true)
  })
}
const pair=(front:Partial<typeof NEUTRAL>,tail:Partial<typeof NEUTRAL>)=>
  new Map([['a',{...NEUTRAL,...front}],['b',{...NEUTRAL,...tail}]])

test('a loaded chain bends around a post and releases when the carts steer to the same side',()=>{
  const course:Course={...straight,id:'test-post',obstacles:[{kind:'post',segment:1,fraction:0.35,side:0}]}
  const race=new Race(course,['a','b'],1)
  try {
    steps(race,182)
    const post=race.track.props.find(p=>p.kind==='post')!
    const touchesPost=()=>{
      let touching=false
      for (const link of race.chains[0].bodies) {
        race.world.contactPairsWith(link.collider(0),other=>{
          if (magnitude(sub(other.translation(),post.p))<0.01) touching=true
        })
      }
      return touching
    }
    placePair(race,{x:0.1,y:0.68,z:post.p.z+2.96},{x:0.14,y:0.68,z:post.p.z-1.04},-0.2,-0.85)
    let state=race.snapshot()
    for (let i=0;i<10;i++) {
      steps(race,24,pair({push:1},{brake:1}))
      state=race.snapshot()
    }
    assert.ok(touchesPost()&&state.chains[0].tension>0.86)
    assert.ok(Math.min(...state.chains[0].points.map(p=>p.x)) < -0.43)
    const loadedPoints=state.chains[0].points
    const loadedLength=loadedPoints.slice(1).reduce((length,p,i)=>length+magnitude(sub(p,loadedPoints[i])),0)
    assert.ok(Math.abs(loadedLength-CHAIN_LENGTH)<0.10)
    steps(race,126,pair({push:0.9,steer:-1},{push:1,steer:-1}))
    state=race.snapshot()
    assert.equal(touchesPost(),false)
    assert.ok(state.carts.every(c=>c.p.x< -0.55))
    assert.equal(state.resets,0)
  } finally {race.dispose()}
})

test('a team can tow a cart off the shallow quarry shelf without resetting',()=>{
  const race=new Race(courseById('quarry')!,['a','b'],1)
  try {
    steps(race,182)
    const row=race.track.samples.find(sample=>sample.segment===11&&sample.t>0.84)!
    const yaw=row.heading-Math.PI/3
    const lower=across(row.p,row.heading,row.width/2+1.15,0.15)
    const upper={x:lower.x+Math.sin(yaw)*3.15,y:row.p.y+0.68,z:lower.z+Math.cos(yaw)*3.15}
    placePair(race,upper,lower,yaw,0)
    let state=race.snapshot()
    for (let i=0;i<14;i++) {
      const steer=i>3?0.6:0
      steps(race,20,pair({push:0.65,steer},{push:0.25,steer:steer*0.7}))
      state=race.snapshot()
    }
    const cart=state.carts[1]
    const road=closestSample(race.track,cart.p)
    assert.ok(cart.p.y-road.p.y>0.55)
    assert.ok(Math.hypot(cart.p.x-road.p.x,cart.p.z-road.p.z)<road.width/2)
    assert.equal(state.resets,0)
  } finally {race.dispose()}
})

test('fast four-cart braking against the rail keeps the train on the road',()=>{
  const ids=['a','b','c','d']
  const race=new Race(straight,ids,1)
  try {
    steps(race,190)
    for (const cart of race.carts) cart.body.setLinvel({x:15,y:0,z:7},true)
    const braking=new Map(ids.map(id=>[id,{...NEUTRAL,brake:1}]))
    let peakLink=0
    for (let i=0;i<174;i++) {
      race.step(braking)
      const state=race.snapshot()
      assert.ok(state.carts.every(cart=>Math.abs(cart.p.x)<6.2 && Number.isFinite(cart.p.y)))
      peakLink=Math.max(peakLink,...state.chains.flatMap(chain=>chain.points.slice(1).map((p,j)=>magnitude(sub(p,chain.points[j])))))
    }
    assert.ok(peakLink<0.55)
    assert.equal(race.snapshot().resets,0)
  } finally {race.dispose()}
})

test('opposing conveyor sections move a grounded cart in opposite directions',()=>{
  const speed=[4,5].map(segment=>{
    const race=new Race(courseById('sorting')!,['a'],1)
    try {
      steps(race,185)
      const row=race.track.samples.find(sample=>sample.segment===segment&&sample.t>0.4)!
      const body=race.carts[0].body
      body.setTranslation({...row.p,y:row.p.y+0.69},true)
      steps(race,56,new Map([['a',{...NEUTRAL,brake:0.7}]]))
      return body.linvel().x
    } finally {race.dispose()}
  })
  assert.ok(speed[0]>0.6&&speed[1]<-0.6,JSON.stringify(speed))
})
