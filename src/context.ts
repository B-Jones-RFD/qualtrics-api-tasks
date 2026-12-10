import type {
  ConnectionContext,
  ConnectionOptions,
  Failure,
  Result,
  TokenCache,
} from './types.js'
import { requestBearerToken } from './methods/getBearerToken.js'
import { success } from './utils/index.js'

/** Refresh the token this long before Qualtrics says it expires. */
const REFRESH_MARGIN_MS = 60_000

function createTokenCache(options: ConnectionOptions): TokenCache {
  const oauth = options.oauth
  let value: string | undefined
  let expiresAt = 0
  let inflight: Promise<Result<string>> | undefined

  return {
    get(request) {
      if (value !== undefined && Date.now() < expiresAt) {
        return Promise.resolve(success(value))
      }
      if (!oauth)
        return Promise.resolve({
          success: false,
          error: 'ConnectionOptions.oauth is not configured',
          code: 'AUTH',
        })
      // Shared by every concurrent caller, so it must not carry one caller's
      // signal; each caller stops waiting on its own signal instead.
      inflight ??= requestBearerToken(options)({
        ...oauth,
        timeout: request?.timeout,
      })
        .then((res) => {
          if (!res.success) return res
          const lifetime = res.data.expiresIn * 1000
          // For very short lifetimes keep at least half of it.
          const margin = Math.min(REFRESH_MARGIN_MS, lifetime / 2)
          value = res.data.accessToken
          expiresAt = Date.now() + lifetime - margin
          return success(value)
        })
        .finally(() => {
          inflight = undefined
        })
      return untilAborted(inflight, request?.signal)
    },
    invalidate() {
      value = undefined
      expiresAt = 0
    },
  }
}

/** Resolves with `promise`, or with an ABORTED failure as soon as `signal` aborts. */
function untilAborted(
  promise: Promise<Result<string>>,
  signal: AbortSignal | undefined
): Promise<Result<string>> {
  if (!signal) return promise
  const aborted: Failure = {
    success: false,
    error: 'Bearer token request was aborted',
    code: 'ABORTED',
  }
  if (signal.aborted) return Promise.resolve(aborted)
  return new Promise((resolve) => {
    const onAbort = () => resolve(aborted)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then((result) => {
      signal.removeEventListener('abort', onAbort)
      resolve(result)
    })
  })
}

/**
 * Creates the shared per-connection caches. `createQualtricsConnection`
 * calls this for you; use it directly to share one managed bearer token
 * between standalone action factories.
 *
 * @param options - The connection options whose `oauth` credentials the token cache uses.
 * @returns A {@link ConnectionContext} holding the managed bearer-token cache.
 */
export function createConnectionContext(
  options: ConnectionOptions
): ConnectionContext {
  return {
    tokens: createTokenCache(options),
  }
}
