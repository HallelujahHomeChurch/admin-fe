import type {TransferPost} from '@hallelujahhomechurch/operations-client/secure-transfer';

export function transferPost(token: () => string | null | Promise<string | null>): TransferPost {
  return async (path, body, signal) => {
    if (!/^\/api\/admin\/operations\/secure-transfer\/(?:devices|count|inbox|challenge|register|approve|revoke|claim)$/.test(path)) throw Error();
    const access = await token();
    if (!access || signal?.aborted) throw Error();
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(path, {
      method: 'POST', mode: 'same-origin', cache: 'no-store', redirect: 'error',
      credentials: 'omit', referrerPolicy: 'strict-origin',
      headers: {'Content-Type':'application/json', Authorization:'Bearer '+access},
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (!response.ok) throw Object.assign(new Error('Transfer failed'), {status:response.status});
    return response.status === 204 ? undefined : response.json();
  };
}
