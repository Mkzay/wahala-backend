import { afterEach, expect, it, vi } from 'vitest'
import { app } from './app'
afterEach(()=>vi.unstubAllEnvs())
it('identifies the deployed public revision without exposing environment secrets',async()=>{
  vi.stubEnv('RENDER_GIT_COMMIT','a'.repeat(40))
  const server=app.listen(0,'127.0.0.1')
  await new Promise<void>(resolve=>server.once('listening',resolve))
  try{
    const address=server.address()
    if(!address||typeof address==='string')throw Error('No test port')
    const response=await fetch('http://127.0.0.1:'+address.port+'/health')
    const body=await response.json()
    expect(response.status).toBe(200)
    expect(body.revision).toBe('a'.repeat(40))
    expect(Object.keys(body)).not.toContain('DATABASE_URL')
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
})
