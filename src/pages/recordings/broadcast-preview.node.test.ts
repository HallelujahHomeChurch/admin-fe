import {expect,it} from 'vitest'
import {previewMediaUrls} from './broadcast-preview'
const id='12345678-1234-1234-1234-123456789abc',captureId='a'.repeat(32),scope='87654321-1234-1234-1234-123456789abc'
const grant={recordingId:id,captureId,epoch:2,purpose:'staff-preview' as const,playbackScopeId:scope,mediaUrl:`https://media.alive.org.tw/videos/${id}/captures/${captureId}/previews/${scope}/master.m3u8`,exchangeCredential:'secret',issuedAt:'',expiresAt:''}
it('keeps the master for Auto quality and exchanges through the exact staff cookie path',()=>{expect(previewMediaUrls(grant,id,{captureId,epoch:2})).toEqual({media:grant.mediaUrl,cookie:grant.mediaUrl.replace('master.m3u8','cookie')})})
it.each(['https://evil.example/path','https://media.alive.org.tw:4430/path',grant.mediaUrl.replace('/previews/','/sessions/'),`${grant.mediaUrl}?credential=secret`,grant.mediaUrl.replace(captureId,'b'.repeat(32))])('rejects noncanonical preview endpoint %s',mediaUrl=>{expect(()=>previewMediaUrls({...grant,mediaUrl},id,{captureId,epoch:2})).toThrow('Invalid media endpoint')})
it('rejects stale epoch and a member purpose',()=>{expect(()=>previewMediaUrls(grant,id,{captureId,epoch:3})).toThrow();expect(()=>previewMediaUrls({...grant,purpose:'member-live' as 'staff-preview'},id,{captureId,epoch:2})).toThrow()})

it('the pinned SDK serializes a renewal scope without replacing the transport',async()=>{
 const {createHhcWebClient}=await import('@hallelujahhomechurch/hhc-web-client')
 const requests:Request[]=[]
 const client=createHhcWebClient({baseUrl:'https://admin.example/api',getAccessToken:()=>null,fetcher:async value=>{requests.push(value as Request);return Response.json({data:grant})}})
 const input={captureId,epoch:2,playbackScopeId:scope}
 await client.getBroadcastPreviewAccess(id,input)
 expect(await requests[0].json()).toEqual(input)
 expect(requests[0].cache).toBe('no-store')
})
