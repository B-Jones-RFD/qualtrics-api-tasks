import { describe, it, expect, vi, afterEach } from 'vitest'
import { getSurvey } from '../src/methods/surveys/getSurvey.js'

const connectionOptions = { datacenterId: 'ca1', apiToken: 'api' }

const survey = {
  id: 'SV_1',
  name: 'Staff survey',
  ownerId: 'UR_1',
  organizationId: 'org',
  isActive: true,
  creationDate: '2026-01-01T00:00:00Z',
  lastModifiedDate: '2026-01-02T00:00:00Z',
  questions: { QID1: {} },
}

/** Answers every request with `responses` in turn (the last one repeats). */
function stubFetch(...responses: Array<() => Response>) {
  let call = 0
  const fetchMock = vi.fn(async (_url: URL, _init: RequestInit) =>
    responses[Math.min(call++, responses.length - 1)]!()
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const ok = () => Response.json({ result: survey })

/** A fetch that never settles on its own and rejects with `init.signal.reason` when the signal aborts, as fetch does. */
function stubPendingFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: URL, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason)
          )
        })
    )
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getSurvey', () => {
  it('GETs the survey by id and resolves to its result', async () => {
    const fetchMock = stubFetch(ok)
    const res = await getSurvey(connectionOptions)({ surveyId: 'SV_1' })
    expect(res).toStrictEqual({ success: true, data: survey })
    if (res.success) expect(res.data.name).toBe('Staff survey')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(init.method).toBe('GET')
    expect(url.toString()).toBe('https://ca1.qualtrics.com/API/v3/surveys/SV_1')
  })

  it('encodes the survey id as one path segment', async () => {
    const fetchMock = stubFetch(ok)
    await getSurvey(connectionOptions)({ surveyId: 'SV 1/../x' })
    const [url] = fetchMock.mock.calls[0]!
    expect(url.pathname).toBe('/API/v3/surveys/SV%201%2F..%2Fx')
  })

  it('types data as the caller asks', async () => {
    stubFetch(ok)
    const res = await getSurvey(connectionOptions)<{
      questions: Record<string, unknown>
    }>({ surveyId: 'SV_1' })
    expect(res.success && Object.keys(res.data.questions)).toStrictEqual([
      'QID1',
    ])
  })

  it('fails with HTTP 404 and the Qualtrics error for an unknown id', async () => {
    stubFetch(() =>
      Response.json(
        {
          meta: {
            httpStatus: '404 - Not Found',
            error: { errorCode: 'QVAL_1', errorMessage: 'Survey not found' },
          },
        },
        { status: 404 }
      )
    )
    const res = await getSurvey(connectionOptions)({ surveyId: 'SV_x' })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('HTTP')
    expect(res.status).toBe(404)
    expect(res.details).toMatchObject({
      errorCode: 'QVAL_1',
      errorMessage: 'Survey not found',
    })
    expect(res.error).toMatch(/^Error in getSurvey: /)
  })

  it('fails with AUTH on a 401', async () => {
    stubFetch(() => new Response('nope', { status: 401 }))
    const res = await getSurvey(connectionOptions)({ surveyId: 'SV_1' })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('AUTH')
    expect(res.status).toBe(401)
  })

  it('fails with PARSE when the survey has no name', async () => {
    stubFetch(() => Response.json({ result: { id: 'SV_1' } }))
    const res = await getSurvey(connectionOptions)({ surveyId: 'SV_1' })
    expect(res).toStrictEqual({
      success: false,
      error:
        'Error in getSurvey: Get Survey response: name must be a string (got undefined)',
      code: 'PARSE',
    })
  })

  it('fails with NETWORK when fetch cannot connect', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed', {
          cause: new Error('getaddrinfo ENOTFOUND'),
        })
      })
    )
    const res = await getSurvey(connectionOptions)({ surveyId: 'SV_1' })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('NETWORK')
  })

  it('is retried under retry', async () => {
    const fetchMock = stubFetch(() => new Response('down', { status: 503 }), ok)
    const res = await getSurvey({
      ...connectionOptions,
      retry: { retries: 2, baseDelayMs: 0 },
    })({ surveyId: 'SV_1' })
    expect(res.success).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fails with TIMEOUT when the per-call timeout elapses', async () => {
    stubPendingFetch()
    const res = await getSurvey(connectionOptions)({
      surveyId: 'SV_1',
      timeout: 10,
    })
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('TIMEOUT')
  })

  it('fails with ABORTED when the signal aborts', async () => {
    stubPendingFetch()
    const controller = new AbortController()
    const pending = getSurvey(connectionOptions)({
      surveyId: 'SV_1',
      signal: controller.signal,
    })
    controller.abort()
    const res = await pending
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('ABORTED')
  })

  it('sends a per-call bearer token as Authorization: Bearer', async () => {
    const fetchMock = stubFetch(ok)
    await getSurvey(connectionOptions)({
      surveyId: 'SV_1',
      bearerToken: 'tok',
    })
    const [, init] = fetchMock.mock.calls[0]!
    expect((init.headers as Headers).get('authorization')).toBe('Bearer tok')
  })
})
