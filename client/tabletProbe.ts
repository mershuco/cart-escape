import type {Snapshot} from '../shared/model'
import {sectionId} from './journey'

const sampleDurationMs=30_000
function percentile(values:number[],fraction:number) {
  const ordered=[...values].sort((a,b)=>a-b)
  return ordered[Math.max(0,Math.ceil(ordered.length*fraction)-1)]
}

export class TabletProbe {
  private start=0
  private previousFrame=0
  private intervals:number[]=[]
  private resolutions=new Set<string>()
  private sections=new Set<string>()
  private draws:number[]=[]
  private snapshotCount=0
  private lastSequence=-1
  private elapsedGameTime=0
  private gameStart=0
  private result=false
  private maxSpeed=0
  private readonly output=document.createElement('output')
  private readonly button=document.createElement('button')
  private readonly panel=document.createElement('details')
  private readonly summary=document.createElement('summary')
  private readonly data=document.createElement('textarea')
  private readonly notice=document.createElement('div')

  constructor(private canvas:HTMLCanvasElement,private local:boolean) {
    this.panel.className='tablet-probe'
    this.summary.textContent='태블릿 검수'
    this.button.type='button'
    this.button.textContent='30초 측정'
    this.button.addEventListener('click',()=>this.begin())
    this.data.readOnly=true
    this.data.hidden=true
    this.data.setAttribute('aria-label','측정 결과')
    this.notice.textContent='출발 후 측정을 시작하고 30초 동안 주행하세요.'
    this.panel.append(this.summary,this.notice,this.button,this.output,this.data)
    this.panel.open=true
    this.canvas.parentElement?.append(this.panel)
  }

  private begin() {
    if(this.result) {
      this.data.focus()
      this.data.select()
      if(!navigator.clipboard){
        this.output.textContent='선택된 결과를 복사해 주세요.'
        return
      }
      navigator.clipboard.writeText(this.data.value).then(()=>{
        this.output.textContent='복사했어요. 채팅에 붙여 넣어 주세요.'
      }).catch(()=>{
        this.output.textContent='선택된 결과를 복사해 주세요.'
      })
      return
    }
    this.start=-1
    this.previousFrame=0
    this.intervals=[]
    this.draws=[]
    this.snapshotCount=0
    this.lastSequence=-1
    this.maxSpeed=0
    this.resolutions.clear()
    this.sections.clear()
    this.result=false
    this.data.hidden=true
    this.button.disabled=true
    this.output.textContent='주행 상태를 기다리는 중'
  }

  frame(now:number,state:Snapshot,drawCalls:number,graphics:string,playerId:string) {
    if(!this.start || this.result)return
    if(state.phase!=='racing' || document.visibilityState!=='visible') {
      if(this.start>0)this.cancel('측정 중 화면이 바뀌었어요. 다시 측정해 주세요.')
      return
    }
    if(this.start<0) {
      this.start=now
      this.gameStart=state.time
    }
    const elapsed=now-this.start
    if(this.previousFrame&&now-this.previousFrame>3000){
      this.cancel('3초 넘게 화면 갱신이 멈췄어요. 다시 측정해 주세요.')
      return
    }
    if(this.previousFrame)this.intervals.push(now-this.previousFrame)
    this.previousFrame=now
    if(this.lastSequence!==state.seq) {
      this.lastSequence=state.seq
      this.snapshotCount++
    }
    if(state.tower)this.sections.add(sectionId(state.tower.section))
    const cart=state.carts.find(item=>item.id===playerId)
    if(cart)this.maxSpeed=Math.max(this.maxSpeed,Math.hypot(cart.v.x,cart.v.y,cart.v.z))
    this.draws.push(drawCalls)
    this.resolutions.add(this.canvas.width+'×'+this.canvas.height)
    this.elapsedGameTime=state.time-this.gameStart
    const seconds=Math.max(0,Math.ceil((sampleDurationMs-elapsed)/1000))
    const status='태블릿 검수 · '+seconds+'초 남음'
    if(this.summary.textContent!==status)this.summary.textContent=status
    if(elapsed<sampleDurationMs)return

    const sec=elapsed/1000
    const fps=this.intervals.length/sec
    const report={
      mode:this.local?'solo':'online',
      cartCount:state.carts.length,
      measuredSeconds:Number(sec.toFixed(1)),
      simulationSeconds:Number(this.elapsedGameTime.toFixed(1)),
      fps:Number(fps.toFixed(1)),
      frameP95Ms:Number(percentile(this.intervals,.95).toFixed(1)),
      frameMs:this.intervals.map(ms=>Math.max(0.1,Math.round(ms*10)/10)),
      framesOver50Ms:this.intervals.filter(value=>value>50).length,
      seenSnapshotsHz:this.local?undefined:Number((this.snapshotCount/sec).toFixed(1)),
      maxDrawCalls:Math.max(...this.draws),
      renderResolutions:[...this.resolutions],
      viewport:[window.innerWidth,window.innerHeight],
      graphics,
      sections:[...this.sections],
      maxSpeedKmh:Number((this.maxSpeed*3.6).toFixed(1))
    }
    this.result=true
    this.summary.textContent='태블릿 검수 · 측정 완료'
    this.output.textContent=fps.toFixed(1)+' FPS'
    this.button.disabled=false
    this.button.textContent='측정 결과 복사'
    this.data.value=JSON.stringify(report,null,2)
    this.data.hidden=false
  }

  cancel(message:string) {
    this.start=0
    this.button.disabled=false
    this.summary.textContent='태블릿 검수'
    this.output.textContent=message
  }
}
