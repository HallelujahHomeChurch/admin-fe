import {expect, it} from 'vitest'
import {CmsApi} from './cms-api'

it('uses admin chat contracts with bearer authorization, cursor and stable client message ID', async () => {
  const requests: Request[] = []
  const api = new CmsApi({
    baseUrl:'https://admin.example/api', getAccessToken:() => 'test-session',
    fetcher: async request => {
      requests.push(request as Request)
      return Response.json({data:{enabled:false}})
    },
  })
  const signal = new AbortController().signal
  expect(await api.broadcastChatSetting(null,signal)).toBe(false)
  await api.broadcastChatSetting('room',signal,false)
  await api.broadcastChatEvents('room','room:17',signal)
  await api.postBroadcastChat('room','Testing','operation',signal)
  expect(requests.map(req => [req.method,new URL(req.url).pathname])).toEqual([
    ['GET','/api/admin/broadcast-defaults/chat'],['PUT','/api/admin/broadcasts/room/chat'],
    ['GET','/api/admin/broadcasts/room/chat/events'],['POST','/api/admin/broadcasts/room/chat/messages'],
  ])
  expect(requests.every(req => req.headers.get('Authorization') === 'Bearer test-session' && req.cache === 'no-store')).toBe(true)
  expect(requests[2].headers.get('Last-Event-ID')).toBe('room:17')
  expect(await requests[1].json()).toEqual({enabled:false})
  expect(await requests[3].json()).toEqual({text:'Testing',clientMessageId:'operation'})
})
