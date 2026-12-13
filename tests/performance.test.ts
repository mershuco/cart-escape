import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {visibilityBatches} from '../client/visibility'
import {towerTrack} from '../shared/towerTrack'
import {closestSample} from '../shared/courses'

test('tower range search agrees with exhaustive search on decks and during falls',()=>{
  const linear={...towerTrack,sampleRanges:undefined}
  for(const [i,{p}] of towerTrack.samples.entries()){
    const fallen={x:p.x+Math.sin(i)*16,y:p.y-i%85,z:p.z+Math.cos(i)*21}
    for(const pos of [p,fallen]){
      assert.equal(closestSample(towerTrack,pos),closestSample(linear,pos))
    }
  }
})

test('visibility switches batches and restores offscreen shadow casters',()=>{
  const g=new T.BufferGeometry()
  const vertices=new Float32Array(2304*3)
  for(let i=1152;i<2304;i++)vertices[i*3]=10
  g.setAttribute('position',new T.BufferAttribute(vertices,3))
  const mesh=new T.Mesh(g)
  mesh.castShadow=true
  const update=visibilityBatches(mesh)
  const camera=new T.Matrix4()
  update(camera,false)
  assert.equal(g.drawRange.count,1152)
  assert.equal(g.index!.getX(0),0)
  update(camera.makeTranslation(-10,0,0),false)
  assert.equal(g.index!.getX(0),1152)
  update(camera,true)
  assert.equal(g.drawRange.count,2304)
  assert.equal(g.index!.getX(0),0)
})

test('instance colors stay paired after leaving and returning to view',()=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),96)
  for(let i=0;i<96;i++){
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(i<48?0:10,0,0))
    mesh.setColorAt(i,new T.Color(i,0,0))
  }
  const update=visibilityBatches(mesh)
  for(const x of [10,0,10]){
    update(new T.Matrix4().makeTranslation(-x,0,0),false)
    assert.equal(mesh.count,48)
    assert.equal(mesh.instanceColor!.getX(0),x?48:0)
    assert.equal(mesh.instanceMatrix.array[12],x)
  }
})
