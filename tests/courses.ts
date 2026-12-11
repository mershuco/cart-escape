import assert from 'node:assert/strict'
import { COURSES } from '../shared/courses'
import { Race, initPhysics } from '../server/physics'
import { followCourse } from './pilot'

await initPhysics()
for (const course of COURSES) {
  const counts=process.argv[2]==='4'?[4]:course.id==='delivery'||course.id==='harbor'?[1,4]:[1]
  for (const count of counts) {
    const race=new Race(course,Array.from({length:count},(_,i)=>String(i)),1)
    try {
      let state=race.snapshot()
      for (let i=0;i<32_000 && race.phase!=='finished';i++) {
        race.step(followCourse(course.id,race.track,state))
        state=race.snapshot()
      }
      assert.equal(state.phase,'finished',`${course.name} / ${count}인`)
      assert.equal(state.checkpoint,race.track.gates.length)
      assert.equal(state.finish,count)
      assert.equal(state.resets,0)
      console.log(`${course.name} / ${count}인 / ${state.time.toFixed(2)}초 / 체크포인트 ${state.checkpoint}`)
    } finally {race.dispose()}
  }
}
