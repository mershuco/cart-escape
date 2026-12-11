import { closestSample, sampleAtDistance, type Track } from '../shared/courses'
import { clamp, magnitude, rotate, type Drive, type Snapshot } from '../shared/model'

export function followCourse(course: string, track: Track, state: Snapshot) {
  const drives=new Map<string,Drive>()
  for (const [slot,cart] of state.carts.entries()) {
    const current=closestSample(track,cart.p), speed=magnitude(cart.v)
    const ahead=sampleAtDistance(track,current.d+4+speed*0.53)
    const forward=rotate({x:0,y:0,z:1},cart.q)
    let dx=ahead.p.x-cart.p.x, dz=ahead.p.z-cart.p.z
    const offset=(side:number)=>{
      dx+=Math.cos(ahead.heading)*side
      dz-=Math.sin(ahead.heading)*side
    }
    if (course==='delivery' && [10,11].includes(current.segment)) offset(-3.5)
    if (course==='market' && ([4,5].includes(current.segment) || ahead.segment===4)) offset(3)
    if (course==='amusement' && (current.segment===17 || ahead.segment===17)) offset(3)
    if (course==='sorting' && cart.p.z>=278 && cart.p.z<550) offset(7.8*clamp((ahead.p.z-278)/29,0,1))
    for (const prop of track.props) {
      if (!['cooler','container','press'].includes(prop.kind)) continue
      const distance=(prop.p.x-cart.p.x)*Math.sin(current.heading)+(prop.p.z-cart.p.z)*Math.cos(current.heading)
      if (distance< -prop.size.z/2-1 || distance>prop.size.z/2+14) continue
      const side=(prop.p.x-current.p.x)*Math.cos(current.heading)-(prop.p.z-current.p.z)*Math.sin(current.heading)
      offset(-Math.sign(side)*2.2)
    }
    const delta=Math.atan2(dx,dz)-Math.atan2(forward.x,forward.z)
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta))
    let target=Math.abs(turn)>0.45?3.4:current.zone.surface==='wet'?6:8.7
    if (course==='rooftop' && current.zone.wind) target=8.2
    if (track.platform && state.device.mode!=='landed') {
      const start=track.platform.a.z
      const stop=start+track.platform.length-3-slot*3.05
      if (state.device.mode==='warning' || state.device.mode==='moving') target=0
      else if (cart.p.z>start-5) target=clamp((stop-cart.p.z)*1.6,0,target)
    }
    const steer=clamp(turn*2.4,-1,1)
    drives.set(cart.id,{
      steer,push:speed<target?1:0,brake:speed>target+0.24?Math.min(1,(speed-target)*0.65):0,
      lean:cart.tipped?1:steer*0.48,
    })
  }
  return drives
}
