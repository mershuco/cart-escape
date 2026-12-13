import { clamp, NEUTRAL, type Drive } from '../shared/model'

export type InputMode = 'keyboard' | 'touch' | 'gamepad'
export type InputPreference = 'auto' | InputMode
const keys=new Set(['KeyA','KeyD','KeyW','KeyS','KeyQ','KeyE','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'])
const deadzone=(value=0,threshold=0.19)=>Math.abs(value)>threshold?Math.sign(value)*(Math.abs(value)-threshold)/(1-threshold):0
export const coarsePointer=()=>matchMedia('(pointer: coarse)').matches
export const defaultMode=():InputMode=>coarsePointer()?'touch':'keyboard'

export class Input {
  private keyState=new Set<string>()
  private pointerButtons=new Map<number,string>()
  private stick?:{id:number;x:number;y:number;radius:number}
  private stickValue={x:0,y:0}
  private gamepadEngaged=false
  private lastMode=defaultMode()
  private active=true
  private events=new AbortController()
  private preference:InputPreference
  private readonly modeChanged:(mode:InputMode)=>void
  private stickKnob:HTMLElement

  constructor(controls:HTMLElement, preference:InputPreference, modeChanged:(mode:InputMode)=>void, menu:()=>void) {
    this.preference=preference;this.modeChanged=modeChanged
    const signal=this.events.signal
    const stick=controls.querySelector<HTMLElement>('.stick')!
    this.stickKnob=stick.querySelector<HTMLElement>('i')!
    const activate=(mode:InputMode)=>{
      if (!this.active || mode===this.lastMode) return
      this.lastMode=mode
      this.modeChanged(this.mode)
    }

    window.addEventListener('keydown',event=>{
      if (event.code==='Escape') {event.preventDefault();menu();return}
      if (!this.active || event.ctrlKey || event.metaKey || event.altKey || !keys.has(event.code)) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      event.preventDefault()
      activate('keyboard')
      this.keyState.add(event.code)
    },{signal})
    window.addEventListener('keyup',event=>this.keyState.delete(event.code),{signal})
    window.addEventListener('blur',()=>this.clear(),{signal})
    document.addEventListener('visibilitychange',()=>this.clear(),{signal})
    window.addEventListener('gamepaddisconnected',()=>this.clear(),{signal})
    const moveStick=(event:PointerEvent)=>{
      if (this.stick?.id!==event.pointerId) return
      const x=(event.clientX-this.stick.x)/this.stick.radius,y=(event.clientY-this.stick.y)/this.stick.radius
      const distance=Math.max(1,Math.hypot(x,y))
      this.stickValue={x:x/distance,y:y/distance}
      this.stickKnob.style.translate=`${this.stickValue.x*36}px ${this.stickValue.y*36}px`
    }
    stick.addEventListener('pointerdown',event=>{
      if (!this.active || this.stick) return
      event.preventDefault();event.stopPropagation()
      activate('touch');stick.setPointerCapture(event.pointerId)
      const {left,top,width,height}=stick.getBoundingClientRect()
      this.stick={id:event.pointerId,x:left+width/2,y:top+height/2,radius:width*0.39}
      moveStick(event)
    },{signal})
    stick.addEventListener('pointermove',moveStick,{signal})
    for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) stick.addEventListener(type,event=>{
      if (this.stick?.id===event.pointerId) this.clearStick()
    },{signal})
    controls.querySelectorAll<HTMLElement>('[data-drive]').forEach(button=>{
      button.addEventListener('pointerdown',event=>{
        if (!this.active) return
        event.preventDefault();event.stopPropagation()
        activate('touch');button.setPointerCapture(event.pointerId)
        this.pointerButtons.set(event.pointerId,button.dataset.drive!)
        button.classList.add('pressed')
      },{signal})
      for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) button.addEventListener(type,event=>{
        this.pointerButtons.delete(event.pointerId)
        if (![...this.pointerButtons.values()].includes(button.dataset.drive!)) button.classList.remove('pressed')
      },{signal})
    })
    this.modeChanged(this.mode)
  }

  get mode() {return this.preference==='auto'?this.lastMode:this.preference}
  setPreference(preference:InputPreference) {this.preference=preference;this.modeChanged(this.mode)}
  setActive(active:boolean) {this.active=active;if (!active) this.clear()}
  private clearStick() {this.stick=undefined;this.stickValue={x:0,y:0};this.stickKnob.style.translate=''}
  clear() {
    this.keyState.clear();this.pointerButtons.clear();this.clearStick()
    this.eventsSignalButtons().forEach(button=>button.classList.remove('pressed'))
    this.gamepadEngaged=false
  }
  private eventsSignalButtons() {return this.stickKnob.closest('.touch-controls')?.querySelectorAll('.pressed')??[]}
  private down(...codes:string[]) {return codes.some(code=>this.keyState.has(code))?1:0}

  read():Drive {
    if (!this.active || document.hidden || !document.hasFocus()) return NEUTRAL
    const stick=this.stickValue
    const pressed=new Set(this.pointerButtons.values())
    const buttons=navigator.getGamepads?.()??[]
    const pad=Array.from(buttons).find(item=>item?.connected)
    let steer=0,push=0,brake=0,lean=0
    if (pad && pad.mapping==='standard') {
      steer=deadzone(pad.axes[0])
      push=pad.buttons[7]?.value??0;brake=pad.buttons[6]?.value??0
      lean=Number(Boolean(pad.buttons[4]?.pressed))-Number(Boolean(pad.buttons[5]?.pressed))
      const active=Math.max(Math.abs(steer),push,brake,Math.abs(lean))>0.18
      if (active&&!this.gamepadEngaged && this.lastMode!=='gamepad') {
        this.lastMode='gamepad';this.modeChanged(this.mode)
      }
      this.gamepadEngaged=active
    } else this.gamepadEngaged=false
    return {
      steer:clamp(-steer-deadzone(stick.x,0.1)+this.down('KeyA','ArrowLeft')-this.down('KeyD','ArrowRight'),-1,1),
      push:Math.max(push,-stick.y,this.down('KeyW','ArrowUp')),
      brake:Math.max(brake,Number(pressed.has('brake')),this.down('KeyS','ArrowDown','Space')),
      lean:clamp(lean+Number(pressed.has('left'))-Number(pressed.has('right'))+this.down('KeyQ')-this.down('KeyE'),-1,1),
    }
  }
  dispose() {this.clear();this.events.abort()}
}
