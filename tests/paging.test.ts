import { describe, it, expect, vi, afterEach } from 'vitest'
import { createQualtricsConnection } from '../src/index.js'
import type { ListAllOptions, ListDistributionsOptions } from '../src/index.js'

const base = 'https://ca1.qualtrics.com/API/v3/distributions'

/** Three pages of distributions; `nextPage` carries a skipToken. */
function stubPages(options: { failOn?: number } = {}) {
  const requested: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL) => {
      requested.push(url.pathname + url.search)
      const skip = Number(url.searchParams.get('skipToken') ?? '0')
      if (options.failOn === skip + 1)
        return new Response('down', { status: 503 })
      const nextPage =
        skip < 2 ? `${base}?surveyId=s1&skipToken=${skip + 1}` : null
      return Response.json({
        result: { elements: [{ id: `d${skip}` }], nextPage },
      })
    })
  )
  return requested
}

/** Two pages of library messages; `nextPage` carries an offset. */
function stubLibraryPages() {
  const requested: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL) => {
      requested.push(url.pathname + url.search)
      const offset = Number(url.searchParams.get('offset') ?? '0')
      return Response.json({
        result: {
          elements: [{ id: `m${offset}`, description: '', category: 'x' }],
          nextPage:
            offset === 0
              ? 'https://ca1.qualtrics.com/API/v3/libraries/L1/messages?offset=1'
              : null,
        },
      })
    })
  )
  return requested
}

const listOptions = {
  surveyId: 's1',
  sendStartDate: new Date('2026-01-01'),
  sendEndDate: new Date('2026-02-01'),
}

afterEach(() => vi.unstubAllGlobals())

describe('paging', () => {
  it('listAllDistributions collects every page', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions(listOptions)
    expect(res).toStrictEqual({
      success: true,
      data: [{ id: 'd0' }, { id: 'd1' }, { id: 'd2' }],
    })
    expect(requested).toHaveLength(3)
    expect(requested[1]).toBe('/API/v3/distributions?surveyId=s1&skipToken=1')
  })

  it('honours maxPages', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions({
      ...listOptions,
      maxPages: 2,
    })
    expect(res.success && res.data.map((d) => d.id)).toStrictEqual(['d0', 'd1'])
    expect(requested).toHaveLength(2)
  })

  it('a failed page fails the whole listAll call with the page number', async () => {
    stubPages({ failOn: 2 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions(listOptions)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(503)
      expect(res.error).toMatch(/page 2 failed after 1 items/)
    }
  })

  it('iterateDistributions yields pages and ends after a failure', async () => {
    stubPages({ failOn: 3 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const seen: boolean[] = []
    for await (const page of connection.iterateDistributions(listOptions)) {
      seen.push(page.success)
    }
    expect(seen).toStrictEqual([true, true, false])
  })

  it('iterateDistributions stops at maxPages', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const ids: string[] = []
    for await (const page of connection.iterateDistributions({
      ...listOptions,
      maxPages: 2,
    })) {
      expect(page.success).toBe(true)
      if (page.success) ids.push(...page.data.elements.map((d) => d.id))
    }
    expect(ids).toStrictEqual(['d0', 'd1'])
    expect(requested).toHaveLength(2)
  })

  it('maxPages: 0 yields nothing and makes no request', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pages: unknown[] = []
    for await (const page of connection.iterateDistributions({
      ...listOptions,
      maxPages: 0,
    })) {
      pages.push(page)
    }
    expect(pages).toStrictEqual([])
    expect(requested).toHaveLength(0)
  })

  it('getNextDistributionsPage refuses links to another host', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.getNextDistributionsPage({
      nextPage: 'https://evil.example.com/API/v3/distributions?skipToken=1',
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('INVALID_REQUEST')
      expect(res.error).toMatch(/refusing to follow nextPage/)
    }
    expect(requested).toHaveLength(0)

    const http = await connection.getNextDistributionsPage({
      nextPage: 'http://ca1.qualtrics.com/API/v3/distributions?skipToken=1',
    })
    expect(http).toMatchObject({ success: false, code: 'INVALID_REQUEST' })

    const relativeElsewhere = await connection.getNextDistributionsPage({
      nextPage: '//evil.example.com/API/v3/distributions?skipToken=1',
    })
    expect(relativeElsewhere).toMatchObject({
      success: false,
      code: 'INVALID_REQUEST',
    })

    const bad = await connection.getNextDistributionsPage({
      nextPage: 'https://',
    })
    expect(bad).toStrictEqual({
      success: false,
      error:
        "Error in getNextDistributionsPage: nextPage must be a URL (got 'https://')",
      code: 'INVALID_REQUEST',
    })
    expect(requested).toHaveLength(0)
  })

  it('getNextDistributionsPage resolves a relative link against the connection URL', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.getNextDistributionsPage({
      nextPage: '/API/v3/distributions?surveyId=s1&skipToken=1',
    })
    expect(res.success && res.data.elements).toStrictEqual([{ id: 'd1' }])
    expect(requested).toStrictEqual([
      '/API/v3/distributions?surveyId=s1&skipToken=1',
    ])
  })

  it.each([-1, 1.5, NaN, '2'])(
    'refuses a maxPages of %s before any request',
    async (maxPages) => {
      const requested = stubPages()
      const connection = createQualtricsConnection({
        datacenterId: 'ca1',
        apiToken: 'a',
      })
      const res = await connection.listAllDistributions({
        ...listOptions,
        maxPages: maxPages as number,
      })
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.code).toBe('INVALID_REQUEST')
      expect(res.error).toMatch(
        /^Error in listAllDistributions: maxPages must be a non-negative integer or Infinity/
      )
      expect(requested).toHaveLength(0)
    }
  )

  it('accepts maxPages: Infinity', async () => {
    stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions({
      ...listOptions,
      maxPages: Infinity,
    })
    expect(res.success && res.data).toHaveLength(3)
  })

  it('getNextDistributionsPage refuses a link that carries user info', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.getNextDistributionsPage({
      nextPage: 'https://me:pw@ca1.qualtrics.com/API/v3/distributions',
    })
    expect(res).toStrictEqual({
      success: false,
      error:
        'Error in getNextDistributionsPage: refusing to follow a nextPage that carries user info',
      code: 'INVALID_REQUEST',
    })
    expect(requested).toHaveLength(0)
  })

  it('iterateDistributions yields one INVALID_REQUEST failure for bad options', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pages = []
    for await (const page of connection.iterateDistributions(
      null as unknown as ListAllOptions<ListDistributionsOptions>
    ))
      pages.push(page)
    expect(pages).toStrictEqual([
      {
        success: false,
        error:
          'Error in iterateDistributions: surveyId must be a non-empty string (got undefined)',
        code: 'INVALID_REQUEST',
      },
    ])
    expect(requested).toHaveLength(0)
  })

  it('listAllDistributions names itself when its options are refused', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions({
      ...listOptions,
      timeout: 0,
    })
    expect(res).toStrictEqual({
      success: false,
      error:
        'Error in listAllDistributions: timeout must be a positive integer of milliseconds (got 0)',
      code: 'INVALID_REQUEST',
    })
    expect(requested).toHaveLength(0)
  })

  it('getNextDistributionsPage refuses a protocol-relative path that would leave the host', async () => {
    const requested = stubPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.getNextDistributionsPage({
      nextPage:
        'https://ca1.qualtrics.com//evil.example/API/v3/distributions?skipToken=x',
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('INVALID_REQUEST')
      expect(res.error).toMatch(/^Error in getNextDistributionsPage:/)
    }
    expect(requested).toHaveLength(0)
  })

  it('listAllDistributions fails when a page links to a protocol-relative path', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        result: {
          elements: [{ id: 'd0' }],
          nextPage:
            'https://ca1.qualtrics.com//evil.example/API/v3/distributions?skipToken=x',
        },
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllDistributions(listOptions)
    expect(res.success).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('listAllLibraryMessages follows nextPage too', async () => {
    stubLibraryPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.listAllLibraryMessages({ libraryId: 'L1' })
    expect(res.success && res.data.map((m) => m.id)).toStrictEqual(['m0', 'm1'])
  })

  it('iterateLibraryMessages yields both pages', async () => {
    const requested = stubLibraryPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const ids: string[] = []
    for await (const page of connection.iterateLibraryMessages({
      libraryId: 'L1',
    })) {
      expect(page.success).toBe(true)
      if (page.success) ids.push(...page.data.elements.map((m) => m.id))
    }
    expect(ids).toStrictEqual(['m0', 'm1'])
    expect(requested).toStrictEqual([
      '/API/v3/libraries/L1/messages',
      '/API/v3/libraries/L1/messages?offset=1',
    ])
  })

  it('getNextLibraryMessagesPage refuses links to another host', async () => {
    const requested = stubLibraryPages()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.getNextLibraryMessagesPage({
      nextPage:
        'https://evil.example.com/API/v3/libraries/L1/messages?offset=1',
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('INVALID_REQUEST')
      expect(res.error).toMatch(
        /^Error in getNextLibraryMessagesPage: refusing to follow nextPage/
      )
    }
    expect(requested).toHaveLength(0)
  })
})
