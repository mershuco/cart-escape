import RAPIER from '@dimforge/rapier3d-compat'
import { parking, slabs } from '../shared/endless'
import { edges, top, towerTrack } from '../shared/towerTrack'
import { closestSample, type Surface } from '../shared/courses'
import { magnitude, sub, type Vec } from '../shared/model'
import type {TowerState} from '../shared/tower'
import { Machinery } from './devices'

type Ground=Map<number,{surface:Surface;belt?:Vec}>
type Cart={body:RAPIER.RigidBody;id:string;grounded:number;tipped:boolean}
export class TowerRace {
  readonly machinery:Machinery
  section:number
  parked=new Set<string>()
  private stopped=0
  constructor(world:RAPIER.World,ground:Ground,count:number,readonly practice:number) {
    this.section=practice
    // Weld faces used by the same road material into one indexed mesh.
    // All levels stay physical even if the client unloads their detailed art.
    const batches=new Map<string,{points:number[];indices:number[];ids:Map<string,number>;surface:Surface;belt?:Vec}>()
    function face(surface:Surface,q:Vec[],belt?:Vec){
      const key=surface+JSON.stringify(belt??null)
      let b=batches.get(key)
      if(!b){b={points:[],indices:[],ids:new Map(),surface,belt};batches.set(key,b)}
      const [a,c,d,e]=q.map(p=>{
        const id=[p.x,p.y,p.z].map(n=>Math.round(n*10000)).join('/')
        let k=b!.ids.get(id)
        if(k===undefined){k=b!.points.length/3;b!.points.push(p.x,p.y,p.z);b!.ids.set(id,k)}
        return k
      })
      if(a!==c&&c!==d&&a!==d)b.indices.push(a,c,d)
      if(c!==e&&e!==d&&c!==d)b.indices.push(c,e,d)
    }
    for(const slab of slabs){
      const q=top(slab)
      face(slab.surface,q,slab.belt)
      for(const {a,b,rail} of edges(slab)){
        const shifted=(p:Vec,y:number)=>({...p,y:p.y+y})
        face('dry',[a,b,shifted(a,-slab.h),shifted(b,-slab.h)])
        if(rail) face('dry',[a,b,shifted(a,1),shifted(b,1)])
      }
    }
    for(const {points,indices,surface,belt} of batches.values()){
      if(!indices.length)continue
      const mesh=RAPIER.ColliderDesc.trimesh(new Float32Array(points),new Uint32Array(indices),RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      const c=world.createCollider(mesh.setCollisionGroups(0x10007).setFriction(0.76))
      ground.set(c.handle,{surface,belt})
    }
    this.machinery=new Machinery(world,ground,count)
  }
  reset(section:number){
    this.machinery.reset()
    this.section=section;this.parked.clear();this.stopped=0
  }
  status(carts:Cart[],checkpoint:number,tick:number){
    if(tick%6===0)this.section=closestSample(towerTrack,carts[0].body.translation()).segment
    const gate=towerTrack.gates[checkpoint]
    const inside=gate && carts.every(c=>{
      const p=sub(c.body.translation(),gate.p),cos=Math.cos(gate.heading),sin=Math.sin(gate.heading)
      return Math.abs(p.y-0.7)<1.4 && Math.abs(p.x*cos-p.z*sin)<gate.width/2 &&
        Math.abs(p.z*cos+p.x*sin)<10 && c.grounded>0
    })
    this.parked.clear()
    if(!gate){
      const taken=new Set<number>()
      for(const c of carts){
        if(c.grounded<2||c.tipped||magnitude(c.body.linvel())>0.38)continue
        const i=parking.findIndex((bay,i)=>{
          const p=sub(c.body.translation(),bay),cos=Math.cos(bay.yaw),sin=Math.sin(bay.yaw)
          return !taken.has(i)&&Math.abs(p.y-0.7)<0.65 && Math.abs(p.x*cos-p.z*sin)<1.15 && Math.abs(p.z*cos+p.x*sin)<2.25
        })
        if(i>=0){taken.add(i);this.parked.add(c.id)}
      }
    }
    this.stopped=this.parked.size===carts.length?this.stopped+1:0
    return {save:!!inside,done:this.stopped>=45,lost:carts.every(c=>c.body.translation().y< -85)}
  }
  snapshot():TowerState{
    return {...this.machinery.snapshot(),section:this.section,parked:this.parked.size}
  }
}
