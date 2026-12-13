import { magnitude, type Snapshot } from '../shared/model'

export class GameAudio {
  private context?:AudioContext
  private master?:GainNode
  private rolling?:GainNode
  private chain?:GainNode
  private wind?:GainNode
  private rollFilter?:BiquadFilterNode
  private lastImpact=0
  private lastCue=''
  private lastTick=-1
  private lastParked=0
  private volume=0.64

  enable() {
    try {
      if (!this.context) {
        const context=new AudioContext()
        this.context=context
        this.master=context.createGain();this.master.gain.value=this.volume;this.master.connect(context.destination)
        const data=context.createBuffer(1,context.sampleRate*2,context.sampleRate)
        const samples=data.getChannelData(0)
        for (let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
        const noise=context.createBufferSource();noise.buffer=data;noise.loop=true
        this.rollFilter=context.createBiquadFilter();this.rollFilter.type='lowpass';this.rollFilter.frequency.value=205
        this.rolling=context.createGain();this.rolling.gain.value=0
        noise.connect(this.rollFilter).connect(this.rolling).connect(this.master)
        const chainFilter=context.createBiquadFilter();chainFilter.type='bandpass';chainFilter.frequency.value=2500;chainFilter.Q.value=1.9
        this.chain=context.createGain();this.chain.gain.value=0
        noise.connect(chainFilter).connect(this.chain).connect(this.master)
        const windFilter=context.createBiquadFilter();windFilter.type='bandpass';windFilter.frequency.value=520;windFilter.Q.value=0.45
        this.wind=context.createGain();this.wind.gain.value=0
        noise.connect(windFilter).connect(this.wind).connect(this.master)
        noise.start()
      }
      void this.context.resume().catch(()=>{})
    } catch {}
  }
  setVolume(value:number) {
    this.volume=value
    if (this.master && this.context) this.master.gain.setTargetAtTime(value,this.context.currentTime,0.07)
  }
  private tone(frequency:number,duration:number,gain:number,type:OscillatorType='sine',at=0) {
    if (!this.context||!this.master) return
    const c=this.context,start=c.currentTime+at
    const o=c.createOscillator(),v=c.createGain()
    o.type=type;o.frequency.value=frequency;o.frequency.setTargetAtTime(frequency*0.75,start,duration*0.8)
    v.gain.value=0.0001;v.gain.setValueAtTime(0.0001,start);v.gain.exponentialRampToValueAtTime(gain,start+0.016)
    v.gain.exponentialRampToValueAtTime(0.0001,start+duration)
    o.connect(v).connect(this.master);o.start(start);o.stop(start+duration+0.02)
  }

  private machinery(tower:NonNullable<Snapshot['tower']>) {
    const {section,parked,time}=tower
    if (parked>this.lastParked) {
      this.tone(682,0.12,0.078,'triangle')
      this.tone(912,0.16,0.072,'triangle',0.105)
    }
    this.lastParked=parked
    // One short tick per half-second in the clockwork, no catch-up after tab suspension.
    if (section>=60 && section<70 && this.lastTick!==Math.floor(time*2)) {
      this.lastTick=Math.floor(time*2)
      this.tone(this.lastTick%2?680:480,0.06,0.037,'triangle')
      this.tone(110,0.075,0.023,'triangle')
    }
  }

  update(state:Snapshot,id:string) {
    const c=this.context
    if (!c || !this.rolling || !this.chain || !this.wind || !this.rollFilter) return
    const index=state.carts.findIndex(cart=>cart.id===id)
    const cart=state.carts[index]
    if (!cart) return
    const speed=state.phase==='finished'?0:magnitude(cart.v)
    const neighbors=[state.chains[index-1],state.chains[index]].filter(Boolean)
    const now=c.currentTime
    this.rolling.gain.setTargetAtTime(cart.grounded>0?Math.min(0.21,speed*0.018):0,now,0.12)
    this.rollFilter.frequency.setTargetAtTime(165+speed*57,now,0.12)
    this.chain.gain.setTargetAtTime(neighbors.some(chain=>chain.contact)?Math.min(0.14,speed*0.012):0,now,0.14)
    this.wind.gain.setTargetAtTime(Math.min(0.075,speed*0.005),now,0.15)
    if (state.tower && state.phase==='racing') this.machinery(state.tower)
    if (cart.impact>0.30 && now-this.lastImpact>0.26) {
      this.tone(98,0.26,cart.impact*0.17,'triangle')
      this.tone(327,0.13,cart.impact*0.075,'square')
      this.lastImpact=now
    }
    const cue=state.phase==='countdown'?`count${Math.ceil(state.countdown)}`:state.phase==='finished'?'finish':
      state.time<0.4?'go':`cp${state.checkpoint}`
    if (cue===this.lastCue) return
    this.lastCue=cue
    if (cue.startsWith('count')) this.tone(535,0.18,0.12,'triangle')
    else if (cue==='go') this.tone(880,0.36,0.15,'triangle')
    else if (cue==='finish' && state.tower) {
      this.tone(268,0.19,0.12,'triangle')
      this.tone(545,0.12,0.06,'square',0.15)
      for (const delay of [1.14,1.49]) {
        this.tone(1380,0.28,0.08,'sine',delay)
        this.tone(1830,0.22,0.045,'sine',delay+0.04)
      }
    }
    else if (cue==='finish'||(cue.startsWith('cp')&&state.checkpoint>0)) {
      for (const [i,note] of [523,659,784,1047].entries()) this.tone(note,0.40,0.13,'triangle',i*0.11)
    }
  }
  quiet() {
    const now=this.context?.currentTime??0
    for (const gain of [this.rolling,this.chain,this.wind]) gain?.gain.setTargetAtTime(0,now,0.10)
    this.lastCue=''
    this.lastTick=-1
    this.lastParked=0
  }
}
