import { createOperationsClient } from '@hallelujahhomechurch/operations-client'
import { readRuntimeConfig } from '../../../../auth/runtime-config'
import { AdminApi } from '../../../../lib/api'
import { CmsApi } from '../../../../lib/cms-api'
import { OperationsApi } from '../../../../lib/operations-api'
import { createLineHarnessApi } from '../../../../lib/line-harness-api'
import type { Context } from './types'

// A confirmation is for this session only. Never refresh and replay a rejected write.
export function boundSession(ctx: Context, signal: AbortSignal, until: number): Context {
  if (!(ctx.api instanceof AdminApi)) return ctx
  const config = readRuntimeConfig()
  const token = ctx.getAccessToken()
  const getAccessToken = () => {
    if (!token || ctx.getAccessToken() !== token || signal.aborted || Date.now() >= until)
      throw new Error('session changed')
    return token
  }
  const fetcher: typeof fetch = (input, init) => {
    getAccessToken()
    return fetch(input, { ...init, redirect: 'error' })
  }
  const stop = async () => null
  return {
    ...ctx,
    api: new AdminApi({
      baseUrl: config.accountApiBaseUrl,
      getAccessToken,
      fetcher,
      refreshAfterUnauthorized: stop,
    }),
    cmsApi: new CmsApi({ baseUrl: config.hhcWebApiBaseUrl, getAccessToken, fetcher }),
    operationsApi: new OperationsApi(
      createOperationsClient({
        baseUrl: config.operationsApiBaseUrl,
        getAccessToken: async () => getAccessToken(),
        fetcher,
        refreshAfterUnauthorized: stop,
      }),
    ),
    line: createLineHarnessApi({ getAccessToken, fetcher, refreshAccessToken: stop }),
  }
}
