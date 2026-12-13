import type {Vec} from './model'
import type {Surface} from './courses'
export type Pose={x:number;y:number;z:number;yaw:number;pitch:number;roll:number}
export type Section={id:string;index:number;length:number;palette:number[];at:(d:number,side?:number,height?:number)=>Pose;width:(d:number)=>number}
export type Slab={pose:Pose;w:number;l:number;h:number;surface:Surface;section:number;kind:string;rails?:number;belt?:Vec;quad?:[Vec,Vec,Vec,Vec]}
export type Device={id:string;section:number;kind:string;pose:Pose;w:number;h:number;l:number;motion?:string;[key:string]:any}
export type TowerState={time:number;section:number;parked:number;liftCountdown?:number;[key:string]:any}
