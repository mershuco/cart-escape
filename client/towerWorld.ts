import {visibilityBatches} from './visibility'
import * as T from 'three'
import { sections,slabs } from '../shared/endless'
import { devices,poseAt } from '../shared/devices'
import { top,towerTrack,distanceToSection } from '../shared/towerTrack'
import { closestSample,type Prop } from '../shared/courses'
import { type Snapshot,type Vec } from '../shared/model'
import { routeArt } from './routeArt'
import * as city from './art1'
import * as industry from './art2'
import * as sky from './art3'

// Zenith, horizon, direct light, atmospheric density
const light=[
  [0x0f233d,0x839dab,0xe8ffff,.012],[0x1e2c59,0xba918d,0xffcb7a,.009],
  [0x253444,0x8b9fa7,0xffdebb,.008],[0x081732,0x4a7999,0xa7ddff,.011],
  [0x19255e,0xe49784,0xffcc91,.006],[0x43245f,0xa59ccc,0xd4eeff,.006],
  [0x321c22,0xb07541,0xffd485,.009],[0x687ac9,0xfac5cb,0xffedde,.007],
  [0x319bd1,0xffeac1,0xfff1cb,.005],[0x03071c,0x254980,0xc7edff,.004]
]
function panorama(){
  const mat=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{upper:{value:new T.Color()},lower:{value:new T.Color()},space:{value:0}},
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;}`,
    fragmentShader:`varying vec3 dir;
    uniform vec3 upper,lower;
    uniform float space;
    void main(){
      vec3 n=normalize(dir);
      float y=n.y+.19;
      float a=smoothstep(-.11,.52,y);
      vec3 c=mix(lower,upper,a);
      float glare=pow(max(0.,dot(n,normalize(vec3(.5,.16,.8)))),32.);
      c+=vec3(1.,.77,.45)*glare*.4*(1.-space);
      if(space>0.){
      vec3 grid=floor(n*310.);
      float noise=fract(sin(dot(grid,vec3(78.17,132.8,453.3)))*4387.2);
      c+=space*(vec3(.18,.48,.84)*exp(-abs(y+.1)*32.)+a*step(.999,noise)*.9);
      }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  })
  const mesh=new T.Mesh(new T.SphereGeometry(120,40,20),mat)
  // Draw after opaque surfaces so depth testing skips hidden sky pixels.
  mesh.renderOrder=10000
  return mesh
}
const lightweightMaterials=new WeakMap<T.MeshStandardMaterial,T.MeshLambertMaterial>()
function useLightweightMaterials(root:T.Object3D){
  root.traverse(object=>{
    if(!(object instanceof T.Mesh) || !(object.material instanceof T.MeshStandardMaterial))return
    const original=object.material
    let material=original.userData.shared?lightweightMaterials.get(original):undefined
    if(!material){
      material=new T.MeshLambertMaterial({
        color:original.color,map:original.map,vertexColors:original.vertexColors,
        side:original.side,transparent:original.transparent,opacity:original.opacity,
        depthWrite:original.depthWrite,alphaTest:original.alphaTest,
        emissive:original.emissive,emissiveIntensity:original.emissiveIntensity,
        fog:original.fog
      })
      if(original.userData.shared){
        material.userData.shared=true
        lightweightMaterials.set(original,material)
      }else original.dispose()
    }
    object.material=material
  })
}
function zone(index:number,lightweight:boolean){
  const s=sections[index],art=index<30?city:index<60?industry:sky
  const path=routeArt(s),decor=art.scenery(s)
  const group=path.root
  const bars=group.children.filter(c=>c instanceof T.InstancedMesh).map(c=>visibilityBatches(c))
  const scenery=visibilityBatches(decor)
  group.add(decor)
  const props=devices.filter(d=>d.section===index).map(d=>{
    const mesh=d.kind==='boost'?sky.model(d):d.kind==='stop'?industry.model(d):d.kind==='apron'?industry.model({...d,kind:'slab'}):art.model(d)
    group.add(mesh)
    return {d,mesh}
  })
  if(lightweight)useLightweightMaterials(group)
  group.name=s.id
  return {group,path,props,decor,bars,scenery}
}
function retire(group:T.Group){
  group.removeFromParent()
  group.traverse(o=>{
    if(o instanceof T.InstancedMesh)o.dispose()
    if(o instanceof T.Mesh){
      if(!o.geometry.userData.shared)o.geometry.dispose()
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m.userData.shared){m.map?.dispose();m.dispose()}
      }
    }
  })
}

export function makeTowerWorld(){
  const scene=new T.Scene(),track=towerTrack
  const sun=new T.DirectionalLight(0xffffff,2.1)
  const fill=new T.HemisphereLight(0xe1f6ff,0x857278,1.78)
  const fog=new T.FogExp2(0x819aad,.01)
  const dome=panorama()
  scene.fog=fog
  sun.position.set(-18,35,-21)
  Object.assign(sun.shadow.camera,{left:-17,right:17,top:17,bottom:-17,far:90})
  sun.shadow.normalBias=.06
  sun.shadow.mapSize.set(768,768)
  scene.add(sun,sun.target,fill,dome)
  const roadMeshes:T.Mesh[]=[]
  const nearby:Prop[]=[]
  const active=new Map<number,ReturnType<typeof zone>>()
  // Distant decks remain visible through openings. Only nearby sections need their full machinery.
  const xyz:number[]=[],color:number[]=[]
  for(const slab of slabs){
    const pts=top(slab),tone=new T.Color(slab.kind==='lower'?0x388a76:sections[slab.section].palette[1])
    for(const k of [0,1,2,1,3,2]){
      const p=pts[k];xyz.push(p.x,p.y-.08,p.z);color.push(tone.r,tone.g,tone.b)
    }
  }
  const far=new T.BufferGeometry()
  far.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  far.setAttribute('color',new T.Float32BufferAttribute(color,3))
  const distant=new T.Mesh(far,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}))
  scene.add(distant)
  const cullFar=visibilityBatches(distant,true)
  const vp=new T.Matrix4()
  scene.onBeforeRender=(renderer,_scene,camera)=>{
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    cullFar(vp,false)
    for(const z of active.values())if(z.group.visible){
      z.scenery(vp,renderer.shadowMap.enabled)
      for(const bars of z.bars)bars(vp,renderer.shadowMap.enabled)
    }
  }
  let last=-1,roll=0
  let closest=track.samples[0]
  let location=new T.Vector3(Infinity,Infinity,Infinity)
  let visibleSections:{index:number;d:number}[]=[]
  let previousLow:boolean|undefined
  let previousMaterial:boolean|undefined
  const temp=new T.Color()
  function visit(snap:Snapshot,position:Vec,low:boolean,dt:number,lightweight=false){
    const state=snap.tower
    if(!state)return 0
    const dx=location.x-position.x,dy=location.y-position.y,dz=location.z-position.z
    const limit=lightweight?62:low?78:135
    if(previousMaterial!==lightweight){
      for(const z of active.values())retire(z.group)
      active.clear()
      previousMaterial=lightweight
      previousLow=undefined
    }
    if(dx*dx+dy*dy+dz*dz>2.25 || previousLow!==low){
      location.copy(position)
      previousLow=low
      closest=closestSample(track,position)
      visibleSections=sections.map(s=>({index:s.index,d:distanceToSection(s.index,position)}))
        .filter(k=>k.d<limit||k.index===closest.segment)
        .sort((a,b)=>(a.index===closest.segment?-1:a.d)-(b.index===closest.segment?-1:b.d))
        .slice(0,lightweight?3:low?5:9)
    }
    const i=closest.segment,chapter=Math.floor(i/10),[upper,horizon,tint,density]=light[chapter]
    const transition=last<0||Math.abs(i-last)>1?1:1-Math.exp(-dt*2.8)
    last=i
    roll+=((i===95?closest.bank:0)-roll)*Math.min(1,dt*6)
    dome.position.copy(position)
    dome.material.uniforms.upper.value.lerp(temp.setHex(upper),transition)
    dome.material.uniforms.lower.value.lerp(temp.setHex(horizon),transition)
    dome.material.uniforms.space.value+=((chapter===9?1:0)-dome.material.uniforms.space.value)*transition
    sun.color.lerp(temp.setHex(tint),transition)
    fog.color.lerp(temp.setHex(horizon),transition)
    fog.density+=(Math.max(low?.011:.006,density)-fog.density)*transition
    nearby.length=0;roadMeshes.length=0
    const indices=visibleSections
    for(const [index,z] of active){
      z.group.visible=false
      if(distanceToSection(index,position)>limit+55 || (active.size>12 && !indices.some(k=>k.index===index))){
        retire(z.group);active.delete(index)
      }
    }
    let created=false
    for(const {index,d:dist} of indices){
      let z=active.get(index)
      if(!z){
        if(created&&dist>20)continue
        z=zone(index,lightweight);active.set(index,z);scene.add(z.group);created=true
      }
      z.group.visible=true
      if(dist<16)roadMeshes.push(...z.path.roads)
      z.path.animate(state.time)
      z.decor.userData.animate?.(state.time,state)
      for(const {mesh,d} of z.props){
        const p=poseAt(d,state)
        const distance=d.w+d.l+limit
        mesh.visible=p.visible!==false&&mesh.position.copy(p).distanceToSquared(position)<distance*distance
        if(!mesh.visible)continue
        mesh.rotation.set(p.pitch,p.yaw,p.roll,'YXZ')
        mesh.userData.animate?.(state.time,state)
        if(!d.sensor&&Math.abs(p.y-position.y)<d.h/2+6)
          nearby.push({kind:'rail',p,yaw:p.yaw,size:{x:d.w,y:d.h,z:d.l}})
      }
    }
    return roll
  }
  return {scene,track,sun,roadMeshes,nearby,visit,devices(..._args:unknown[]){}}
}
