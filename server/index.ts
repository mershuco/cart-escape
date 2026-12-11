import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initPhysics } from './physics'
import { attachRooms } from './rooms'

await initPhysics()
const port=Number(process.env.PORT)||3000
const root=fileURLToPath(new URL('.',import.meta.url))
const contentTypes: Record<string,string> = {
  '.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.webp':'image/webp',
  '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon',
}
const server=createServer((request,response)=>{
  if (request.method!=='GET' && request.method!=='HEAD') {response.writeHead(405).end();return}
  try {
    const pathname=decodeURIComponent(new URL(request.url??'/','http://localhost').pathname)
    const relative=pathname==='/' ? 'index.html' : pathname.slice(1)
    const file=resolve(root,relative)
    const type=contentTypes[extname(file)]
    if (!file.startsWith(resolve(root)+sep) || !type || !statSync(file).isFile()) {response.writeHead(404).end();return}
    response.writeHead(200,{'Content-Type':type,'Cache-Control':relative.startsWith('assets/')?'public, max-age=31536000, immutable':'no-cache'})
    if (request.method==='HEAD') response.end()
    else createReadStream(file).pipe(response)
  } catch {response.writeHead(404).end()}
})
attachRooms(server)
server.listen(port,'0.0.0.0',()=>console.log(`카트 탈주 · http://localhost:${port}`))
