import { createServer } from 'node:http'
import { createServer as createVite } from 'vite'
import { initPhysics } from './physics'
import { attachRooms } from './rooms'

await initPhysics()
const port=Number(process.env.PORT)||3000
const server=createServer()
const vite=await createVite({server:{middlewareMode:true,hmr:{server},allowedHosts:true},appType:'spa'})
server.on('request',vite.middlewares)
attachRooms(server)
server.listen(port,'0.0.0.0',()=>console.log(`카트 탈주 · http://localhost:${port}`))
