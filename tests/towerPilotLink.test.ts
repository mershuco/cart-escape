import assert from 'node:assert/strict'
import test from 'node:test'
import {NEUTRAL,type Snapshot} from '../shared/model'
import {PilotLink} from './towerPilotLink'

const push={...NEUTRAL,push:1}
const state=(epoch:number):Snapshot=>({
  epoch,run:1,seq:0,phase:'racing',time:0,countdown:0,checkpoint:0,
  resets:0,finish:0,carts:[],chains:[],device:{platform:0,mode:'waiting'}
})

test('pilot observations and inputs each have their own one-way delay',()=>{
  const link=new PilotLink(['pilot'],undefined,33)
  const run=(tick:number,epoch=0)=>link.step(tick,epoch,()=>state(epoch),()=>[push]).get('pilot')
  for(let tick=0;tick<4;tick++)assert.deepEqual(run(tick),NEUTRAL)
  assert.deepEqual(run(4),push)
  assert.deepEqual(run(5,1),NEUTRAL)
  for(let tick=6;tick<10;tick++)assert.deepEqual(run(tick,1),NEUTRAL)
  assert.deepEqual(run(10,1),push)
})

test('a slow frame replay can exceed the online input timeout',()=>{
  const link=new PilotLink(['pilot'],{frameMs:[400]})
  const run=(tick:number)=>link.step(tick,0,()=>state(0),()=>[push]).get('pilot')
  assert.deepEqual(run(0),push)
  for(let tick=1;tick<20;tick++)assert.deepEqual(run(tick),push)
  assert.deepEqual(run(20),NEUTRAL)
  assert.equal(link.timedOut,1)
  for(let tick=21;tick<24;tick++)assert.deepEqual(run(tick),NEUTRAL)
  assert.deepEqual(run(24),push)
})
