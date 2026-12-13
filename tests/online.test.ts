import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms'
import { initPhysics } from '../server/physics'
import { type ClientMessage, type ServerMessage } from '../shared/model'

type Kind=ServerMessage['type']
type Message<K extends Kind>=Extract<ServerMessage,{type:K}>
class Connection {
  readonly socket:WebSocket
  readonly messages:ServerMessage[]=[]
  constructor(url:string) {
    this.socket=new WebSocket(url)
    this.socket.on('message',data=>this.messages.push(JSON.parse(data.toString())))
  }
  send(message:ClientMessage) {this.socket.send(JSON.stringify(message))}
  async get<K extends Kind>(type:K, match:(data:Message<K>)=>boolean=()=>true) {
    const until=Date.now()+6500
    while (Date.now()<until) {
      const index=this.messages.findIndex(item=>item.type===type&&match(item as Message<K>))
      if (index>=0) return this.messages.splice(index,1)[0] as Message<K>
      await new Promise(resolve=>setTimeout(resolve,12))
    }
    throw new Error('Timed out waiting for '+type)
  }
}

test('2–4 players share fixed slots, chain snapshots, reset votes and reconnect',async t=>{
  await initPhysics()
  const server=createServer()
  attachRooms(server)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const url=`ws://127.0.0.1:${address.port}/ws`
  const connections:Connection[]=[]
  const link=async()=>{
    const client=new Connection(url)
    connections.push(client)
    await client.get('hello')
    return client
  }
  t.after(async()=>{
    await Promise.all(connections.map(async client=>{
      if (client.socket.readyState===WebSocket.CLOSED) return
      const closed=once(client.socket,'close');client.socket.close();await closed
    }))
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  })
  for (const count of [2,3,4]) {
    const host=await link()
    host.send({type:'create',name:'방장'})
    const created=await host.get('joined')
    const clients=[host]
    const members=[created]
    for (let i=1;i<count;i++) {
      const player=await link()
      player.send({type:'join',code:created.room.code,name:`라이더 ${i+1}`})
      members.push(await player.get('joined'))
      clients.push(player)
    }
    if (count===4) {
      const rejected=await link()
      rejected.send({type:'join',code:created.room.code,name:'다섯째'})
      assert.match((await rejected.get('error')).message,/4명/)
    }
    host.send({type:'course',course:'market'})
    assert.match((await host.get('error')).message,/끝없는 장바구니/)
    host.send({type:'reorder',player:members.at(-1)!.id,by:-1})
    const ordered=await host.get('room',m=>m.room.players.at(-2)?.id===members.at(-1)!.id&&m.room.course==='endless')
    host.send({type:'start'})
    assert.match((await host.get('error')).message,/준비/)
    clients.forEach(client=>client.send({type:'ready'}))
    await host.get('room',m=>m.room.players.every(p=>p.ready))
    host.send({type:'start'})
    const states=await Promise.all(clients.map(client=>client.get('state')))
    for (const {state} of states) {
      assert.equal(state.carts.length,count)
      assert.equal(state.chains.length,count-1)
      assert.deepEqual(state.carts.map(p=>p.id),ordered.room.players.map(p=>p.id))
      assert.equal(state.run,1)
    }
    if (count!==4) continue
    const stranger=await link()
    stranger.send({type:'join',code:created.room.code,name:'중도 참가'})
    assert.match((await stranger.get('error')).message,/주행 중/)
    stranger.send({type:'resume',code:created.room.code,token:members[1].token})
    assert.equal((await stranger.get('error')).code,'occupied')
    const running=(await host.get('state',m=>m.state.phase==='racing')).state
    let seq=0
    const throttle=setInterval(()=>host.send({
      type:'input',run:running.run,epoch:running.epoch,seq:++seq,drive:{steer:0,push:1,brake:0,lean:1},
    }),32)
    try {
      await host.get('state',m=>m.state.carts.find(cart=>cart.id===created.id)!.lean>0.5)
    } finally {clearInterval(throttle)}
    const neutralized=(await host.get('state',m=>m.state.time>running.time+1.5&&m.state.epoch===0)).state
    assert.ok(Math.abs(neutralized.carts.find(cart=>cart.id===created.id)!.lean)<0.02)
    const disconnected=clients[1]
    disconnected.socket.close()
    await host.get('room',m=>m.room.players.find(p=>p.id===members[1].id)?.connected===false)
    const returning=await link()
    returning.send({type:'resume',code:created.room.code,token:members[1].token})
    const rejoined=await returning.get('joined')
    assert.equal(rejoined.id,members[1].id)
    assert.equal(rejoined.room.players.findIndex(p=>p.id===rejoined.id),ordered.room.players.findIndex(p=>p.id===rejoined.id))
    host.send({type:'vote'});returning.send({type:'vote'})
    await host.get('room',m=>m.room.votes===2)
    assert.equal((await host.get('state',m=>m.state.time>neutralized.time+0.25)).state.epoch,0)
    clients[2].send({type:'vote'})
    const resetStates=await Promise.all([host,returning,...clients.slice(2)].map(client=>client.get('state',m=>m.state.epoch===1)))
    assert.ok(resetStates.every(({state})=>state.resets===1&&state.time>neutralized.time))
    assert.equal(new Set(resetStates.map(({state})=>state.seq)).size,1)
    host.send({type:'lobby'})
    await Promise.all([host,returning,...clients.slice(2)].map(client=>client.get('room',m=>m.room.phase==='lobby'&&m.room.run===1)))
  }
})
