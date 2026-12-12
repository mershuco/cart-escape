import { randomBytes } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import type { Server } from 'node:http'
import { courseById, COURSES } from '../shared/courses'
import { clamp, COLORS, MAX_PLAYERS, NEUTRAL, PHYSICS_HZ, SNAPSHOT_HZ, type ClientMessage, type Drive, type Player, type Room, type ServerMessage } from '../shared/model'
import { Race } from './physics'

type Member = Player & {token:string; socket?:WebSocket; lost:number; drive:Drive; inputAt:number; inputSeq:number; inputEpoch:number}
type GameRoom = {code:string; members:Member[]; host:string; solo:boolean; course:string; run:number; votes:Set<string>; race?:Race; expired:boolean}
const GRACE = Math.max(1,Number(process.env.RECONNECT_SECONDS)||90)*1000
const INPUT_TIMEOUT = 330
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const STALE = '저장된 연결이 만료되었습니다. 방에 다시 참가하세요.'

function send(socket: WebSocket | undefined, message: ServerMessage) {
  if (socket?.readyState===WebSocket.OPEN && socket.bufferedAmount<256_000) socket.send(JSON.stringify(message))
}
function view(room: GameRoom): Room {
  const {code,host,solo,course,run,expired}=room
  return {code,host,solo,course,run,expired,phase:room.race?.phase??'lobby',votes:room.votes.size,
    players:room.members.map(({id,name,ready,connected,color})=>({id,name,ready,connected,color})),
  }
}
function broadcast(room: GameRoom, message: ServerMessage, replaceable=false) {
  // Quantize only the wire representation. Keep full precision in Rapier.
  const state=message.type==='state'
  const payload=state ? JSON.stringify(message,(_,v)=>
    typeof v==='number' && !Number.isInteger(v)?Math.round(v*10000)/10000:v) : JSON.stringify(message)
  for (const {socket} of room.members) {
    if (socket?.readyState!==WebSocket.OPEN) continue
    // Skip stale motion updates for slow peers, never transitions or resets.
    if (replaceable && socket.bufferedAmount>16_384) continue
    socket.send(payload)
  }
}
function publish(room: GameRoom) { broadcast(room,{type:'room',room:view(room)}) }
function nameOf(input: unknown) {
  return typeof input==='string' ? input.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,20)||'카트 라이더' : '카트 라이더'
}
function inputValue(value: unknown, signed = false) {
  return typeof value==='number' && Number.isFinite(value) ? clamp(value,signed?-1:0,1) : 0
}
function focusHost(room: GameRoom) {
  if (!room.members.some(member=>member.id===room.host && member.connected)) {
    room.host=(room.members.find(member=>member.connected)??room.members[0])?.id??''
  }
}
function clearInputs(room: GameRoom) {
  for (const member of room.members) {
    member.drive=NEUTRAL
    member.inputAt=0
    member.inputSeq=0
    member.inputEpoch=-1
  }
}
function backToLobby(room: GameRoom) {
  room.race?.dispose()
  room.race=undefined
  room.expired=false
  room.votes.clear()
  room.members=room.members.filter(member=>member.connected)
  for (const member of room.members) member.ready=false
  focusHost(room)
  clearInputs(room)
  publish(room)
}
function start(room: GameRoom) {
  room.race?.dispose()
  room.votes.clear()
  room.expired=false
  clearInputs(room)
  room.race=new Race(courseById(room.course)!,room.members.map(member=>member.id),++room.run)
  publish(room)
  broadcast(room,{type:'state',state:room.race.snapshot()})
}

export function attachRooms(server: Server) {
  const rooms=new Map<string,GameRoom>()
  const sockets=new WebSocketServer({noServer:true,maxPayload:4096})
  server.on('upgrade',(request,socket,head)=>{
    if (request.url?.split('?')[0]!=='/ws') return
    sockets.handleUpgrade(request,socket,head,ws=>sockets.emit('connection',ws))
  })
  sockets.on('connection',(socket:WebSocket)=>{
    let room:GameRoom|undefined
    let member:Member|undefined
    let recent=0, messages=0
    let alive=true
    socket.on('pong',()=>{alive=true})
    const heartbeat=setInterval(()=>{
      if (!alive) {socket.terminate();return}
      alive=false
      socket.ping()
    },15_000)
    const error=(message:string,code?:string)=>send(socket,{type:'error',message,code})
    send(socket,{type:'hello',version:1,features:['endless']})

    const detach=(explicit:boolean)=>{
      if (!room || !member || member.socket!==socket) return
      member.socket=undefined
      member.lost=Date.now()-(explicit?GRACE:0)
      member.connected=false
      member.drive=NEUTRAL
      member.inputAt=0
      room.votes.delete(member.id)
      if (room.race && explicit) room.expired=true
      if (!room.race && explicit) room.members=room.members.filter(player=>player!==member)
      if (!room.race || room.expired) focusHost(room)
      if (!room.members.length || (explicit && room.solo)) {
        room.race?.dispose()
        rooms.delete(room.code)
      } else publish(room)
      room=undefined
      member=undefined
    }

    socket.on('close',()=>{clearInterval(heartbeat);detach(false)})
    socket.on('error',()=>socket.terminate())
    socket.on('message',raw=>{
      const now=Date.now()
      if (now-recent>=1000) {recent=now;messages=0}
      if (++messages>120) return
      let msg: ClientMessage
      try { msg=JSON.parse(raw.toString()) } catch { return }
      if (!msg || typeof msg!=='object') return
      if (msg.type==='resume' || msg.type==='join' || msg.type==='create') {
        if (room) return error('이미 방에 연결되어 있습니다.')
        if (msg.type==='resume') {
          const existing=rooms.get(String(msg.code).toUpperCase())
          const player=existing?.members.find(item=>item.token===msg.token)
          if (!existing || !player || (player.lost>0 && now-player.lost>=GRACE))
            return error(STALE,'resume')
          if (player.socket?.readyState===WebSocket.OPEN) return error('이 슬롯이 다른 화면에서 연결 중입니다. 잠시 후 다시 시도합니다.','occupied')
          room=existing
          member=player
          player.socket=socket
          player.lost=0
          player.connected=true
          player.inputSeq=0
        } else {
          if (msg.type==='join') {
            const existing=rooms.get(String(msg.code).trim().toUpperCase())
            if (!existing || existing.solo) return error('방을 찾을 수 없습니다. 방 코드를 확인하세요.','join')
            if (existing.race) return error('주행 중입니다. 팀이 대기실로 돌아오면 참가할 수 있어요.','join')
            if (existing.members.length>=MAX_PLAYERS) return error('4명이 모두 찼습니다.','join')
            room=existing
          } else {
            let code:string
            do {
              code=Array.from(randomBytes(5),n=>CODE_ALPHABET[n%CODE_ALPHABET.length]).join('')
            } while (rooms.has(code))
            room={code,members:[],host:'',solo:msg.solo===true,course:courseById(msg.course??'')?.id??COURSES[0].id,run:0,votes:new Set(),expired:false}
            rooms.set(code,room)
          }
          member={
            id:randomBytes(7).toString('hex'),token:randomBytes(24).toString('hex'),name:nameOf(msg.name),
            ready:false,connected:true,color:COLORS.find(color=>!room!.members.some(item=>item.color===color))!,
            socket,lost:0,drive:NEUTRAL,inputAt:0,inputSeq:0,inputEpoch:-1,
          }
          room.members.push(member)
          if (!room.host) room.host=member.id
        }
        send(socket,{type:'joined',id:member.id,token:member.token,room:view(room)})
        publish(room)
        if (room.race) send(socket,{type:'state',state:room.race.snapshot()})
        return
      }
      if (!room || !member) return
      const currentRoom=room, player=member
      const host=player.id===currentRoom.host
      const race=currentRoom.race
      if (msg.type==='leave') return detach(true)
      if (msg.type==='input' && race?.phase==='racing') {
        if (msg.run!==race.run || msg.epoch!==race.epoch || !Number.isSafeInteger(msg.seq)) return
        if (player.inputEpoch!==race.epoch) {player.inputEpoch=race.epoch;player.inputSeq=0}
        if (msg.seq<=player.inputSeq || !msg.drive || typeof msg.drive!=='object') return
        player.inputSeq=msg.seq
        player.inputAt=now
        player.drive={steer:inputValue(msg.drive.steer,true),push:inputValue(msg.drive.push),brake:inputValue(msg.drive.brake),lean:inputValue(msg.drive.lean,true)}
        return
      }
      if (msg.type==='lobby') {
        if (race && (host || currentRoom.expired || race.phase==='finished')) backToLobby(currentRoom)
        return
      }
      if (msg.type==='vote' && race?.phase==='racing') {
        if (currentRoom.votes.has(player.id)) currentRoom.votes.delete(player.id)
        else currentRoom.votes.add(player.id)
        if (currentRoom.votes.size>currentRoom.members.length/2) {
          race.reset()
          clearInputs(currentRoom)
          currentRoom.votes.clear()
        }
        publish(currentRoom)
        return
      }
      if (msg.type==='retry' && host && race?.phase==='finished' && currentRoom.members.every(item=>item.connected)) {
        start(currentRoom)
        return
      }
      if (race) return
      if (msg.type==='course' && host && courseById(msg.course)) {
        currentRoom.course=msg.course
        for (const item of currentRoom.members) item.ready=false
      } else if (msg.type==='ready') player.ready=!player.ready
      else if (msg.type==='reorder' && host && (msg.by===-1 || msg.by===1)) {
        const index=currentRoom.members.findIndex(item=>item.id===msg.player), next=index+msg.by
        if (index>=0 && next>=0 && next<currentRoom.members.length) {
          const [item]=currentRoom.members.splice(index,1)
          currentRoom.members.splice(next,0,item)
          for (const item of currentRoom.members) item.ready=false
        }
      } else if (msg.type==='start' && host) {
        const allowed=currentRoom.solo || (currentRoom.members.length>=2 && currentRoom.members.every(item=>item.ready&&item.connected))
        if (!allowed) return error('모든 팀원이 준비해야 출발할 수 있습니다.')
        start(currentRoom)
        return
      }
      publish(currentRoom)
    })
  })

  let last=performance.now(), accumulator=0, tick=0, cleanupAt=0
  const timer=setInterval(()=>{
    const now=performance.now()
    accumulator+=Math.min(now-last,150)
    last=now
    const wall=Date.now()
    while (accumulator>=1000/PHYSICS_HZ) {
      accumulator-=1000/PHYSICS_HZ
      tick++
      for (const room of rooms.values()) {
        const race=room.race
        if (!race || race.phase==='finished') continue
        const phase=race.phase, epoch=race.epoch
        const drives=new Map(room.members.map(member=>[member.id,
          member.connected && wall-member.inputAt<INPUT_TIMEOUT ? member.drive : NEUTRAL]))
        race.step(drives)
        if (race.epoch!==epoch) {
          clearInputs(room)
          room.votes.clear()
          publish(room)
        }
        if (race.phase!==phase) publish(room)
        if (tick%(PHYSICS_HZ/SNAPSHOT_HZ)===0 || race.phase!==phase || race.epoch!==epoch) {
          broadcast(room,{type:'state',state:race.snapshot()},race.phase===phase && race.epoch===epoch)
        }
      }
    }
    if (wall<cleanupAt) return
    cleanupAt=wall+1000
    for (const room of rooms.values()) {
      const expired=room.members.filter(member=>!member.connected && member.lost && wall-member.lost>=GRACE)
      if (!expired.length) continue
      if (room.members.every(member=>expired.includes(member))) {
        room.race?.dispose()
        rooms.delete(room.code)
      } else if (!room.race) {
        room.members=room.members.filter(member=>!expired.includes(member))
        focusHost(room)
        publish(room)
      } else if (!room.expired) {
        room.expired=true
        focusHost(room)
        publish(room)
      }
    }
  },7)
  server.on('close',()=>{
    clearInterval(timer)
    for (const socket of sockets.clients) socket.close(1001)
    for (const room of rooms.values()) room.race?.dispose()
    sockets.close()
  })
}
