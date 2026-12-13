import { sections, slabs, parking } from './endless'
import type {Gate,Sample,Track} from './courses'
import type {Pose,Slab} from './tower'
import {add,scale,rotate,sub,magnitude,type Vec} from './model'
import {names} from './towerNames'

export function orientation(p:Pose) {
  const a=Math.sin(p.pitch/2),b=Math.cos(p.pitch/2),c=Math.sin(p.yaw/2),d=Math.cos(p.yaw/2),e=Math.sin(p.roll/2),f=Math.cos(p.roll/2)
  return {x:a*d*f+b*c*e,y:b*c*f-a*d*e,z:b*d*e-a*c*f,w:b*d*f+a*c*e}
}
export function corner(s:Slab,x:number,z:number) {
  return add(s.pose,rotate({x:x*s.w/2,y:0,z:z*s.l/2},orientation(s.pose)))
}
export function top(s:Slab):[Vec,Vec,Vec,Vec] {
  return s.quad??[corner(s,1,-1),corner(s,-1,-1),corner(s,1,1),corner(s,-1,1)]
}
export function edges(s:Slab) {
  const points=top(s)
  return [0,1].map(i=>{
    const a=points[i],b=points[i+2],delta=sub(b,a)
    const p=scale(add(a,b),0.5)
    return {a,b,l:magnitude(delta),rail:Boolean((s.rails??0)&(1<<i)),pose:{...p,y:p.y+0.5,yaw:Math.atan2(delta.x,delta.z),pitch:-Math.atan2(delta.y,Math.hypot(delta.x,delta.z)),roll:0}}
  })
}

export const sectionBases:number[]=[]
let length=0
const samples:Sample[]=[]
const bounds=sections.map(s=>{
  const begin=samples.length
  sectionBases.push(length)
  const low={x:Infinity,y:Infinity,z:Infinity},high={x:-Infinity,y:-Infinity,z:-Infinity}
  const count=Math.ceil(s.length/4)
  const zone={from:s.index,to:s.index+1}
  for(let j=0;j<=count;j++){
    const t=j/count,d=t*s.length,p=s.at(d)
    for(const k of ['x','y','z'] as const){low[k]=Math.min(low[k],p[k]);high[k]=Math.max(high[k],p[k])}
    samples.push({p,heading:p.yaw,d:length+d,width:s.width(d),segment:s.index,t,bank:p.roll,zone})
  }
  length+=s.length
  return {low,high,begin,end:samples.length}
})
export function distanceToSection(i:number,p:Vec){
  const {low,high}=bounds[i]
  return Math.hypot(Math.max(0,low.x-p.x,p.x-high.x),Math.max(0,low.y-p.y,p.y-high.y),Math.max(0,low.z-p.z,p.z-high.z))
}
export function entry(i:number):Gate {
  const s=sections[i],p=s.at(10)
  return {p,heading:p.yaw,width:s.width(10),d:sectionBases[i]+10,name:names[i]}
}
export const towerTrack:Track={samples,sampleRanges:bounds,terrains:[],props:[],distance:length,
  start:entry(0),gates:Array.from({length:9},(_,i)=>entry((i+1)*10)),
  finish:{...entry(99),p:parking[1],heading:parking[1].yaw,d:length}}
export const groups=sections.map(s=>slabs.filter(k=>k.section===s.index))
