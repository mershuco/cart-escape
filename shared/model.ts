export const PHYSICS_HZ = 60
export const SNAPSHOT_HZ = 30
export const MAX_PLAYERS = 4
export const COLORS = ['#72f8b7', '#ffc267', '#f988aa', '#8ba8ff']
export const CHAIN_SEGMENTS = 15
export const CHAIN_LENGTH = 9 * 0.275 * 1.7
export const CART_SPACING = 3.42
export const CART_START_HEIGHT = 0.70
export const CART_REAR_HOOK = { x: 0, y: -0.32, z: -0.97 }

export type Vec = { x: number; y: number; z: number }
export type Quat = Vec & { w: number }
export type Drive = { steer: number; push: number; brake: number; lean: number }
export type Controls = Drive & { cameraX: number; cameraY: number }
export const NEUTRAL: Drive = { steer: 0, push: 0, brake: 0, lean: 0 }
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale = (a: Vec, n: number): Vec => ({ x: a.x * n, y: a.y * n, z: a.z * n })
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: Vec, b: Vec): Vec => ({ x: a.y*b.z-a.z*b.y, y: a.z*b.x-a.x*b.z, z: a.x*b.y-a.y*b.x })
export const magnitude = (a: Vec) => Math.hypot(a.x, a.y, a.z)
export const unit = (a: Vec) => scale(a, 1 / (magnitude(a) || 1))
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f
export const mix = (a: Vec, b: Vec, f: number) => add(a, scale(sub(b, a), f))
export const rotate = (a: Vec, q: Quat): Vec => {
  const t = scale(cross(q, a), 2)
  return add(a, add(scale(t, q.w), cross(q, t)))
}

export type Phase = 'lobby' | 'countdown' | 'racing' | 'finished'
export type Player = { id: string; name: string; ready: boolean; connected: boolean; color: string }
export type Room = { code: string; host: string; solo: boolean; course: string; phase: Phase; players: Player[]; run: number; votes: number; expired: boolean }
export type CartState = { id: string; p: Vec; q: Quat; v: Vec; steer: number; lean: number; wheels: number[]; grounded: number; tipped: boolean; recoverSide?: number; impact: number }
export type ChainState = { points: Vec[]; tension: number; contact: boolean }
export type DeviceState = { platform: number; mode: 'waiting' | 'warning' | 'moving' | 'landed' }
export type Snapshot = { tower?:import("./tower").TowerState; run: number; seq: number; epoch: number; phase: Phase; time: number; countdown: number; checkpoint: number; resets: number; finish: number; carts: CartState[]; chains: ChainState[]; device: DeviceState }
export type ClientMessage =
  | { type: 'create'; name: string; solo?: boolean; course?: string }
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'course'; course: string }
  | { type: 'reorder'; player: string; by: number }
  | { type: 'ready' }
  | { type: 'start' | 'retry' | 'lobby' | 'vote' | 'leave' }
  | { type: 'input'; run: number; epoch: number; seq: number; drive: Drive }
export type ServerMessage =
  | { type: 'hello'; version: number; features?:string[] }
  | { type: 'joined'; id: string; token: string; room: Room }
  | { type: 'room'; room: Room }
  | { type: 'state'; state: Snapshot }
  | { type: 'error'; message: string; code?: string }
