import {readFileSync} from 'node:fs'
import {NEUTRAL,PHYSICS_HZ,SNAPSHOT_HZ,type Drive,type Snapshot} from '../shared/model'

export type FrameTrace={frameMs:number[];engine?:string;probe?:{fps:number;frameP95Ms:number}}

export function readFrameTrace(file:string):FrameTrace {
  const trace=JSON.parse(readFileSync(file,'utf8')) as FrameTrace
  if(!Array.isArray(trace.frameMs)||trace.frameMs.length<30||
    trace.frameMs.some(ms=>typeof ms!=='number'||!Number.isFinite(ms)||ms<=0)){
    throw new Error('Expected a recorded frameMs array with at least 30 positive frame intervals')
  }
  return trace
}

const snapshotEvery=PHYSICS_HZ/SNAPSHOT_HZ
const inputTimeoutMs=330
const tickMs=1000/PHYSICS_HZ

// A deterministic replay of client frame callbacks and packet timing. The room's
// authoritative world keeps advancing even when none of the bots get a frame.
export class PilotLink {
  private snapshots=new Map<number,Snapshot>()
  private seen?:Snapshot
  private sent:Drive[]=[]
  private lastSend:number[]=[]
  private nextFrame:number[]=[]
  private frameIndex:number[]=[]
  private queue:{at:number;id:string;drive:Drive;epoch:number}[]=[]
  private applied=new Map<string,{drive:Drive;at:number}>()
  private epoch=-1
  public sentCount=0
  public timedOut=0

  constructor(private ids:string[],private trace?:FrameTrace,private oneWayMs=0){
    this.nextFrame=ids.map((_,i)=>i*tickMs)
    this.frameIndex=ids.map((_,i)=>Math.floor(i*(trace?.frameMs.length??0)/ids.length))
  }

  step(tick:number,epoch:number,snapshot:()=>Snapshot,decide:(state:Snapshot)=>Drive[]) {
    const now=tick*tickMs
    if(epoch!==this.epoch){
      this.epoch=epoch
      this.applied.clear()
      this.queue=[]
      this.snapshots.clear()
      this.seen=undefined
      this.sent=[];this.lastSend=[]
    }
    if(tick%snapshotEvery===0)this.snapshots.set(tick,snapshot())
    const dueTick=tick-Math.ceil(this.oneWayMs/tickMs)
    const arrival=this.snapshots.get(dueTick)
    if(arrival){
      this.seen=arrival
      this.snapshots.delete(dueTick)
    }

    const state=this.seen
    if(state?.phase==='racing'){
      const frames=this.ids.map((_,i)=>!this.trace||now>=this.nextFrame[i])
      if(frames.some(Boolean)){
        const drives=decide(state)
        for(let i=0;i<this.ids.length;i++){
          if(!frames[i])continue
          if(this.trace){
            this.nextFrame[i]+=this.trace.frameMs[this.frameIndex[i]++%this.trace.frameMs.length]
            this.nextFrame[i]=Math.max(now+1,this.nextFrame[i])
          }
          const drive=drives[i],previous=this.sent[i]??NEUTRAL
          const changed=Math.sign(drive.steer)!==Math.sign(previous.steer)||
            Math.sign(drive.lean)!==Math.sign(previous.lean)||
            Boolean(drive.push)!==Boolean(previous.push)||Boolean(drive.brake)!==Boolean(previous.brake)
          const same=drive.steer===previous.steer&&drive.lean===previous.lean&&
            drive.push===previous.push&&drive.brake===previous.brake
          if(now-(this.lastSend[i]??-Infinity)<(changed?10:same?85:24))continue
          this.sent[i]=drive
          this.lastSend[i]=now
          this.sentCount++
          this.queue.push({at:now+this.oneWayMs,id:this.ids[i],drive,epoch:state.epoch})
        }
      }
    }
    while(this.queue.length&&this.queue[0].at<=now){
      const packet=this.queue.shift()!
      if(packet.epoch===epoch)this.applied.set(packet.id,{drive:packet.drive,at:packet.at})
    }
    return new Map(this.ids.map(id=>{
      const current=this.applied.get(id)
      if(current&&now-current.at>=inputTimeoutMs){
        this.timedOut++
        this.applied.delete(id)
        return [id,NEUTRAL]
      }
      return [id,current?.drive??NEUTRAL]
    }))
  }
}
