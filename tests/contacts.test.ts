import { describe, it, expect, vi, afterEach } from 'vitest'
import { createQualtricsConnection } from '../src/index.js'

const counts = {
  contacts: { count: { added: 2, updated: 0, failed: 0 } },
  transactions: { count: { created: 0 } },
}

type Step = 'mailingList' | 'start' | 'distribution' | 'reminder'

/** A Qualtrics 400 error body. */
function badRequest(errorMessage: string) {
  return Response.json(
    { meta: { error: { errorCode: 'X', errorMessage } } },
    { status: 400 }
  )
}

/**
 * Fake distribution pipeline: mailing list → import start → status (N polls)
 * → distribution → reminder. `failAt` makes that step answer 400. The
 * summary endpoint 404s.
 */
function stubImport(
  options: {
    polls?: number
    status?: string
    invalidEmails?: string[]
    failAt?: Step
  } = {}
) {
  const seen: string[] = []
  const bodies: unknown[] = []
  let statusCalls = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL, init: RequestInit) => {
      seen.push(`${init.method} ${url.pathname}`)
      if (typeof init.body === 'string') bodies.push(JSON.parse(init.body))
      const path = url.pathname
      if (path.endsWith('/mailinglists'))
        return options.failAt === 'mailingList'
          ? badRequest('bad list')
          : Response.json({ result: { id: 'CG_new' } })
      if (path.endsWith('/transactioncontacts'))
        return options.failAt === 'start'
          ? badRequest('bad contacts')
          : Response.json(
              {
                result: {
                  id: 'PGRS_1',
                  contacts: [],
                  tracking: {},
                  status: 'queued',
                },
              },
              { status: 202 }
            )
      if (path.endsWith('/transactioncontacts/PGRS_1')) {
        statusCalls++
        const done = statusCalls >= (options.polls ?? 1)
        return Response.json({
          result: {
            percentComplete: done ? 100 : 40,
            status: done ? (options.status ?? 'complete') : 'inProgress',
            ...counts,
            ...(options.invalidEmails
              ? { invalidEmails: options.invalidEmails }
              : {}),
          },
        })
      }
      if (path === '/API/v3/distributions')
        return options.failAt === 'distribution'
          ? badRequest('bad message')
          : Response.json({ result: { id: 'EMD_1' } })
      if (path.endsWith('/reminders'))
        return options.failAt === 'reminder'
          ? badRequest('bad reminder')
          : Response.json({ result: { distributionId: 'EMD_2' } })
      return new Response('not found', { status: 404 })
    })
  )
  return { seen, bodies }
}

const options = {
  directoryId: 'POOL_1',
  mailingListId: 'CG_1',
  contacts: [
    { email: 'a@example.com' },
    { phone: '+15555550100', id: 'CID_1' },
  ],
}

const distributionOptions = {
  libraryId: 'UR_1',
  messageId: 'MS_1',
  transactionBatchId: 'BT_1',
  directoryId: 'POOL_1',
  fromEmail: 'a@example.com',
  fromName: 'A',
  subject: 'S',
  surveyId: 'SV_1',
  expirationDate: new Date('2026-02-01T00:00:00Z'),
  type: 'Individual' as const,
  sendDate: new Date('2026-01-01T00:00:00Z'),
}

const distributeOptions = {
  directoryId: 'POOL_1',
  mailingListName: 'List',
  contacts: options.contacts,
  libraryId: 'UR_1',
  distributionMessageId: 'MS_1',
  reminderMessageId: 'MS_2',
  fromEmail: 'a@example.com',
  fromName: 'A',
  distributionSubject: 'S',
  reminderSubject: 'R',
  surveyId: 'SV_1',
  expirationDate: new Date('2026-03-01T00:00:00Z'),
  type: 'Individual' as const,
  distributionSendDate: new Date('2026-01-01T00:00:00Z'),
  reminderSendDate: new Date('2026-01-08T00:00:00Z'),
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('importContacts', () => {
  it('starts, polls the status endpoint and returns the final status (never the summary)', async () => {
    const { seen, bodies } = stubImport({ invalidEmails: ['bad@'] })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.importContacts(options)
    expect(res).toStrictEqual({
      success: true,
      data: {
        percentComplete: 100,
        status: 'complete',
        ...counts,
        invalidEmails: ['bad@'],
      },
    })
    expect(seen).toStrictEqual([
      'POST /API/v3/directories/POOL_1/mailinglists/CG_1/transactioncontacts',
      'GET /API/v3/directories/POOL_1/mailinglists/CG_1/transactioncontacts/PGRS_1',
    ])
    expect(bodies[0]).toStrictEqual({ contacts: options.contacts })
  })

  it('defaults invalidEmails to an empty array', async () => {
    stubImport()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.importContacts(options)
    expect(res.success && res.data.invalidEmails).toStrictEqual([])
  })

  it('polls at the requested cadence and times out after maxAttempts', async () => {
    vi.useFakeTimers()
    const { seen } = stubImport({ polls: 10 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pending = connection.importContacts({
      ...options,
      poll: { intervalMs: 50, maxAttempts: 4 },
    })
    await vi.advanceTimersByTimeAsync(500)
    const res = await pending
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('POLL_EXHAUSTED')
      expect(res.error).toMatch(/did not complete within 0.2 seconds/)
    }
    expect(seen.filter((s) => s.endsWith('/PGRS_1'))).toHaveLength(4)
  })

  it('fails with JOB_FAILED when the import failed', async () => {
    stubImport({ status: 'failed' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.importContacts(options)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('JOB_FAILED')
      expect(res.error).toBe(
        "Error in importContacts: import failed with status 'failed'"
      )
    }
  })

  it('returns the start failure unchanged and never polls', async () => {
    const { seen } = stubImport({ failAt: 'start' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.importContacts(options)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(400)
      expect(res.error).toBe(
        'Error in startContactsImport: HTTP 400: X: bad contacts'
      )
    }
    expect(seen).toStrictEqual([
      'POST /API/v3/directories/POOL_1/mailinglists/CG_1/transactioncontacts',
    ])
  })
})

describe('createMailingList', () => {
  it('fails with HTTP on a 4xx', async () => {
    stubImport({ failAt: 'mailingList' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.createMailingList({
      directoryId: 'POOL_1',
      name: 'List',
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(400)
      expect(res.error).toBe(
        'Error in createMailingList: HTTP 400: X: bad list'
      )
    }
  })
})

describe('listDistributions', () => {
  it('omits the date range when not given', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => {
        urls.push(url.search)
        return Response.json({ result: { elements: [], nextPage: null } })
      })
    )
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    await connection.listDistributions({ surveyId: 'SV_1' })
    await connection.listDistributions({
      surveyId: 'SV_1',
      sendStartDate: new Date('2026-01-01T00:00:00Z'),
    })
    expect(urls).toStrictEqual([
      '?surveyId=SV_1',
      '?surveyId=SV_1&sendStartDate=2026-01-01T00%3A00%3A00.000Z',
    ])
  })
})

describe('createDistribution', () => {
  it('accepts a transaction batch without a mailing list and passes directoryId', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: URL, init: RequestInit) => {
        bodies.push(JSON.parse(init.body as string))
        return Response.json({ result: { id: 'EMD_1' } })
      })
    )
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.createDistribution(distributionOptions)
    expect(res).toStrictEqual({ success: true, data: 'EMD_1' })
    expect((bodies[0] as { recipients: unknown }).recipients).toStrictEqual({
      transactionBatchId: 'BT_1',
      directoryId: 'POOL_1',
    })
  })

  it('fails with HTTP on a 4xx', async () => {
    stubImport({ failAt: 'distribution' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.createDistribution(distributionOptions)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(400)
      expect(res.error).toBe(
        'Error in createDistribution: HTTP 400: X: bad message'
      )
    }
  })
})

describe('createReminder', () => {
  it('fails with HTTP on a 4xx', async () => {
    stubImport({ failAt: 'reminder' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.createReminder({
      distributionId: 'EMD_1',
      libraryId: 'UR_1',
      messageId: 'MS_2',
      fromEmail: 'a@example.com',
      fromName: 'A',
      subject: 'R',
      sendDate: new Date('2026-01-08T00:00:00Z'),
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(400)
      expect(res.error).toBe(
        'Error in createReminder: HTTP 400: X: bad reminder'
      )
    }
  })
})

describe('distributeSurveys', () => {
  it('returns every id it created and the import status', async () => {
    const { seen } = stubImport()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.distributeSurveys(distributeOptions)
    expect(res).toStrictEqual({
      success: true,
      data: {
        mailingListId: 'CG_new',
        import: {
          percentComplete: 100,
          status: 'complete',
          ...counts,
          invalidEmails: [],
        },
        distributionId: 'EMD_1',
        reminderId: 'EMD_2',
      },
    })
    expect(seen).toStrictEqual([
      'POST /API/v3/directories/POOL_1/mailinglists',
      'POST /API/v3/directories/POOL_1/mailinglists/CG_new/transactioncontacts',
      'GET /API/v3/directories/POOL_1/mailinglists/CG_new/transactioncontacts/PGRS_1',
      'POST /API/v3/distributions',
      'POST /API/v3/distributions/EMD_1/reminders',
    ])
  })

  it('returns the failing step unchanged and makes no further requests', async () => {
    const { seen } = stubImport({ failAt: 'distribution' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.distributeSurveys(distributeOptions)
    expect(res).toStrictEqual({
      success: false,
      code: 'HTTP',
      status: 400,
      error: 'Error in createDistribution: HTTP 400: X: bad message',
      details: { errorCode: 'X', errorMessage: 'bad message' },
    })
    expect(seen).toStrictEqual([
      'POST /API/v3/directories/POOL_1/mailinglists',
      'POST /API/v3/directories/POOL_1/mailinglists/CG_new/transactioncontacts',
      'GET /API/v3/directories/POOL_1/mailinglists/CG_new/transactioncontacts/PGRS_1',
      'POST /API/v3/distributions',
    ])
  })

  it('sends the reminder as a library message and ignores reminderMessageText', async () => {
    const { seen, bodies } = stubImport()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.distributeSurveys({
      ...distributeOptions,
      reminderMessageText: 'Please take the survey',
    })
    expect(res.success).toBe(true)
    expect(seen.at(-1)).toBe('POST /API/v3/distributions/EMD_1/reminders')
    const reminder = bodies.at(-1) as { message: unknown }
    expect(reminder.message).toStrictEqual({
      libraryId: 'UR_1',
      messageId: 'MS_2',
    })
  })
})

describe('testConnection', () => {
  it('resolves to the whoami payload', async () => {
    const me = { userId: 'UR_1', brandId: 'acme', userName: 'me@acme.com' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ result: me }))
    )
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    expect(await connection.testConnection()).toStrictEqual({
      success: true,
      data: me,
    })
  })
})
