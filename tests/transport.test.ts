import { describe, it, expect, vi, afterEach } from 'vitest'
import { execute } from '../src/qualtrics/index.js'
import { testConnection } from '../src/methods/testConnection.js'
import { QualtricsApiError } from '../src/errors.js'
import { InvalidRequestError } from '../src/methods/callOptions.js'
import { isFailedStatus, segment } from '../src/utils/index.js'
import { safeParseFile } from '../src/utils/parsers.js'

const connectionOptions = { datacenterId: 'ca1', apiToken: 'api' }

// @types/node has no global BodyInit (a DOM type), so take it from Response.
type ResponseBody = ConstructorParameters<typeof Response>[0]

const stubFetch = (
  body: ResponseBody,
  init: ResponseInit & { headers?: Record<string, string> } = {}
) => {
  const fetchMock = vi.fn(async () => new Response(body, init))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** A fetch that never settles on its own and rejects with `init.signal.reason` when the signal aborts, as fetch does. */
const stubPendingFetch = () => {
  const fetchMock = vi.fn(
    (_url: URL, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason)
        )
      })
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Resolves with whatever the promise rejects with, typed for assertions. */
const rejectionOf = async (
  promise: Promise<unknown>
): Promise<QualtricsApiError & Error> => {
  try {
    await promise
  } catch (error) {
    return error as QualtricsApiError & Error
  }
  throw new Error('expected the promise to reject')
}

const callOf = (fetchMock: { mock: { calls: unknown[][] } }) =>
  fetchMock.mock.calls[0] as unknown as [URL, RequestInit]

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('execute', () => {
  it('builds the datacenter URL, defaults to GET and sends the api token', async () => {
    const fetchMock = stubFetch('{"result":1}', {
      headers: { 'content-type': 'application/json' },
    })
    await execute({ connectionOptions, route: '/API/v3/whoami' })
    const [url, init] = callOf(fetchMock)
    expect(url.toString()).toBe('https://ca1.qualtrics.com/API/v3/whoami')
    expect(init.method).toBe('GET')
    expect((init.headers as Headers).get('x-api-token')).toBe('api')
  })

  it('uses a per-call bearer token over the api token', async () => {
    const fetchMock = stubFetch('{}', {
      headers: { 'content-type': 'application/json' },
    })
    await execute({
      connectionOptions,
      request: { bearerToken: 'tok' },
      route: '/x',
    })
    const [, init] = callOf(fetchMock)
    expect((init.headers as Headers).get('authorization')).toBe('Bearer tok')
    expect((init.headers as Headers).get('x-api-token')).toBeNull()
  })

  it('parses JSON regardless of charset parameter', async () => {
    stubFetch('{"result":{"userId":"u1"}}', {
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
    const res = await execute({ connectionOptions, route: '/x' })
    expect(res).toStrictEqual({ result: { userId: 'u1' } })
  })

  it('returns text bodies as strings', async () => {
    stubFetch('a,b\n1,2', { headers: { 'content-type': 'text/csv' } })
    const res = await execute({ connectionOptions, route: '/x' })
    expect(res).toBe('a,b\n1,2')
  })

  it('returns binary bodies as a Buffer', async () => {
    stubFetch(new Uint8Array([0x50, 0x4b, 3, 4]), {
      headers: { 'content-type': 'application/zip' },
    })
    const res = await execute({ connectionOptions, route: '/x' })
    expect(Buffer.isBuffer(res)).toBe(true)
    expect((res as Buffer).subarray(0, 2).toString()).toBe('PK')
  })

  it('POSTs a JSON string body with the content type set', async () => {
    const fetchMock = stubFetch('{}', {
      headers: { 'content-type': 'application/json' },
    })
    await execute({ connectionOptions, route: '/x', body: '{"a":1}' })
    const [, init] = callOf(fetchMock)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"a":1}')
    expect((init.headers as Headers).get('content-type')).toBe(
      'application/json'
    )
  })

  it('fails with PARSE when a 2xx JSON body is not valid JSON', async () => {
    stubFetch('{"result":', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
    const res = await testConnection(connectionOptions)()
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('PARSE')
    expect(res.error).toMatch(
      /^Error in testConnection: Response body is not valid JSON: /
    )
  })

  it('throws a QualtricsApiError carrying status, details and Retry-After', async () => {
    stubFetch(
      JSON.stringify({
        meta: {
          httpStatus: '429 - Too Many Requests',
          requestId: 'r1',
          error: { errorCode: 'QE1', errorMessage: 'Slow down' },
        },
      }),
      {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '2' },
      }
    )
    const err = await rejectionOf(execute({ connectionOptions, route: '/x' }))
    expect(err).toBeInstanceOf(QualtricsApiError)
    expect(err.status).toBe(429)
    expect(err.message).toBe('QE1: Slow down')
    expect(err.details).toStrictEqual({
      errorCode: 'QE1',
      errorMessage: 'Slow down',
      requestId: 'r1',
    })
    expect(err.retryAfterMs).toBe(2000)
  })

  it('uses the raw body as the message when the error is not JSON', async () => {
    stubFetch('Gateway down', { status: 502, statusText: 'Bad Gateway' })
    const err = await rejectionOf(execute({ connectionOptions, route: '/x' }))
    expect(err).toBeInstanceOf(QualtricsApiError)
    expect(err.message).toBe('Gateway down')
    expect(err.details).toBeUndefined()
  })

  it('throws a TimeoutError when the request times out', async () => {
    stubPendingFetch()
    const err = await rejectionOf(
      execute({
        connectionOptions,
        route: '/x',
        request: { timeout: 10 },
      })
    )
    expect(err.name).toBe('TimeoutError')
    expect(err.message).toBe('Request timed out after 10 ms')
  })

  it('throws an AbortError when the caller aborts', async () => {
    stubPendingFetch()
    const controller = new AbortController()
    const pending = rejectionOf(
      execute({
        connectionOptions,
        route: '/x',
        request: { signal: controller.signal },
      })
    )
    controller.abort()
    const err = await pending
    expect(err.name).toBe('AbortError')
  })

  it('fails immediately when the signal is already aborted', async () => {
    const fetchMock = stubFetch('{}')
    const controller = new AbortController()
    controller.abort()
    const err = await rejectionOf(
      execute({
        connectionOptions,
        route: '/x',
        request: { signal: controller.signal },
      })
    )
    expect(err.name).toBe('AbortError')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fails with ABORTED when the caller aborts with their own reason during the request', async () => {
    stubPendingFetch()
    const controller = new AbortController()
    const pending = testConnection(connectionOptions)({
      signal: controller.signal,
    })
    controller.abort(new Error('user left'))
    const res = await pending
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('ABORTED')
    expect(res.error).toBe('Error in testConnection: user left')
  })

  it("fails with ABORTED when the signal was already aborted with the caller's own reason", async () => {
    const fetchMock = stubFetch('{}')
    const controller = new AbortController()
    controller.abort(new Error('user left'))
    const res = await testConnection(connectionOptions)({
      signal: controller.signal,
    })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('ABORTED')
    expect(res.error).toBe('Error in testConnection: user left')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("keeps the caller's reason as the cause of the AbortError", async () => {
    stubPendingFetch()
    const controller = new AbortController()
    const reason = new Error('user left')
    const pending = rejectionOf(
      execute({
        connectionOptions,
        route: '/x',
        request: { signal: controller.signal },
      })
    )
    controller.abort(reason)
    const err = await pending
    expect(err.name).toBe('AbortError')
    expect(err.cause).toBe(reason)
  })

  it('fails with TIMEOUT when the signal aborts with a TimeoutError reason', async () => {
    stubPendingFetch()
    const controller = new AbortController()
    const pending = testConnection(connectionOptions)({
      signal: controller.signal,
    })
    controller.abort(new DOMException('signal timed out', 'TimeoutError'))
    const res = await pending
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('TIMEOUT')
  })

  it('fails with TIMEOUT when the connection timeout elapses', async () => {
    stubPendingFetch()
    const res = await testConnection(connectionOptions)({ timeout: 10 })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('TIMEOUT')
  })

  it('fails with NETWORK when fetch cannot connect', async () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed', { cause })
      })
    )
    const res = await testConnection(connectionOptions)()
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('NETWORK')
    expect(res.error).toBe('Error in testConnection: connect ECONNREFUSED')
  })

  it('fails with UNKNOWN and sends nothing when no credential is configured', async () => {
    const fetchMock = stubFetch('{}')
    const res = await testConnection({ datacenterId: 'ca1' })()
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('UNKNOWN')
    expect(res.error).toMatch(
      /^Error in testConnection: Unable to authorize request/
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a route that resolves to another origin', async () => {
    const fetchMock = stubFetch('{}')
    const err = await rejectionOf(
      execute({ connectionOptions, route: '//evil.example/x' })
    )
    expect(err).toBeInstanceOf(InvalidRequestError)
    expect(err.message).toBe(
      "refusing to send a request to 'https://evil.example'; expected 'https://ca1.qualtrics.com'"
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('segment', () => {
  it('encodes path segments', () => {
    expect(segment('a b/c')).toBe('a%20b%2Fc')
  })
})

describe('isFailedStatus', () => {
  it('matches terminal failure statuses only', () => {
    expect(isFailedStatus('failed')).toBe(true)
    expect(isFailedStatus('Error')).toBe(true)
    expect(isFailedStatus('inProgress')).toBe(false)
    expect(isFailedStatus('complete')).toBe(false)
    expect(isFailedStatus(undefined)).toBe(false)
  })
})

describe('safeParseFile', () => {
  it('accepts a Buffer', () => {
    const buf = Buffer.from('x')
    expect(safeParseFile(buf)).toStrictEqual({ success: true, data: buf })
  })
  it('encodes a string body', () => {
    const res = safeParseFile('a,b')
    expect(res.success && res.data.toString()).toBe('a,b')
  })
  it('rejects anything else', () => {
    expect(safeParseFile({ result: 1 }).success).toBe(false)
  })
})
