import { describe, it, expect, vi, afterEach } from 'vitest'
import { createQualtricsConnection, exportResponsesFile } from '../src/index.js'
import { makeZip } from './test-utils.js'

/** Fake export pipeline: start → progress (N polls) → zipped CSV file. */
function stubExport(
  options: {
    polls?: number
    status?: string
    /** Report 100% while still `inProgress` on the polls before the last. */
    earlyHundred?: boolean
    error?: { code: string; message: string; context?: Record<string, unknown> }
    /** Serve the file uncompressed as JSON with a JSON content type. */
    jsonFile?: boolean
    /** Add a continuationToken to the completed progress response. */
    continuationToken?: string
    /** Make the file download answer 500. */
    failFile?: boolean
  } = {}
) {
  const zip = makeZip([{ name: 'Survey.csv', data: 'a,b\n1,2\n' }])
  const seen: string[] = []
  const bodies: unknown[] = []
  let progressCalls = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL, init: RequestInit) => {
      seen.push(`${init.method} ${url.pathname}`)
      if (typeof init.body === 'string') bodies.push(JSON.parse(init.body))
      if (url.pathname.endsWith('/export-responses'))
        return Response.json({
          result: {
            progressId: 'p1',
            percentComplete: 0,
            status: 'inProgress',
          },
        })
      if (url.pathname.endsWith('/export-responses/p1')) {
        progressCalls++
        const done = progressCalls >= (options.polls ?? 1)
        const status = done ? (options.status ?? 'complete') : 'inProgress'
        return Response.json({
          result: {
            fileId: status === 'complete' ? 'f1' : null,
            percentComplete: done || options.earlyHundred ? 100 : 50,
            status,
            ...(status === 'failed' && options.error
              ? { error: options.error }
              : {}),
            ...(status === 'complete' && options.continuationToken
              ? { continuationToken: options.continuationToken }
              : {}),
          },
        })
      }
      if (
        url.pathname.endsWith('/export-responses/f1/file') &&
        options.failFile
      )
        return new Response('down', { status: 500 })
      if (
        url.pathname.endsWith('/export-responses/f1/file') &&
        options.jsonFile
      )
        return Response.json({ responses: [{ responseId: 'R_1' }] })
      if (url.pathname.endsWith('/export-responses/f1/file'))
        return new Response(new Uint8Array(zip), {
          headers: { 'content-type': 'application/zip' },
        })
      return new Response('not found', { status: 404 })
    })
  )
  return { seen, bodies, zip }
}

const options = {
  surveyId: 'SV_1',
  startDate: new Date('2026-01-01'),
  endDate: new Date('2026-02-01'),
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('exportResponses', () => {
  it('runs the three steps and returns the decoded CSV', async () => {
    const { seen } = stubExport()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses(options)
    expect(res).toStrictEqual({ success: true, data: 'a,b\n1,2\n' })
    expect(seen).toStrictEqual([
      'POST /API/v3/surveys/SV_1/export-responses',
      'GET /API/v3/surveys/SV_1/export-responses/p1',
      'GET /API/v3/surveys/SV_1/export-responses/f1/file',
    ])
  })

  it('polls once a second until complete', async () => {
    vi.useFakeTimers()
    const { seen } = stubExport({ polls: 3 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pending = connection.exportResponses(options)
    await vi.advanceTimersByTimeAsync(2000)
    const res = await pending
    expect(res.success).toBe(true)
    expect(seen.filter((s) => s.endsWith('/p1'))).toHaveLength(3)
  })

  it('fails with ABORTED at once when the signal aborts between progress checks', async () => {
    vi.useFakeTimers()
    const { seen } = stubExport({ polls: 100 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const controller = new AbortController()
    const pending = connection.exportResponses({
      ...options,
      signal: controller.signal,
      poll: { intervalMs: 60_000 },
    })
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    const res = await pending
    expect(res).toStrictEqual({
      success: false,
      error:
        'Error in exportResponses: aborted while waiting for the export to finish',
      code: 'ABORTED',
    })
    expect(seen.filter((s) => s.endsWith('/p1'))).toHaveLength(1)
  })

  it('waits for status complete even when percentComplete reaches 100 early', async () => {
    vi.useFakeTimers()
    const { seen } = stubExport({ polls: 3, earlyHundred: true })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pending = connection.exportResponses(options)
    await vi.advanceTimersByTimeAsync(2000)
    const res = await pending
    expect(res.success).toBe(true)
    expect(seen.filter((s) => s.endsWith('/p1'))).toHaveLength(3)
  })

  it('surfaces the job error when the export failed', async () => {
    stubExport({
      status: 'failed',
      error: {
        code: 'EXPORTS_109',
        message:
          'The field that is present in a filter does not exist in the fieldset.',
        context: { invalidField: 'QID1' },
      },
    })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses(options)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('JOB_FAILED')
      expect(res.error).toBe(
        "Error in exportResponses: export failed with status 'failed' (EXPORTS_109: The field that is present in a filter does not exist in the fieldset.)"
      )
      expect(res.details).toStrictEqual({
        errorCode: 'EXPORTS_109',
        errorMessage:
          'The field that is present in a filter does not exist in the fieldset.',
      })
    }
  })

  it('returns an uncompressed JSON export as its text, not a parsed object', async () => {
    stubExport({ jsonFile: true })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses({
      ...options,
      format: 'json',
      compress: false,
    })
    expect(res).toStrictEqual({
      success: true,
      data: '{"responses":[{"responseId":"R_1"}]}',
    })
    const raw = await connection.getResponseExportFile({
      surveyId: 'SV_1',
      fileId: 'f1',
    })
    expect(raw.success && Buffer.isBuffer(raw.data)).toBe(true)
  })

  it('sends only the export body (no poll options) and omits absent dates', async () => {
    const { bodies } = stubExport()
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses({
      surveyId: 'SV_1',
      format: 'ndjson',
      allowContinuation: true,
      includeWaveWeights: true,
      poll: { intervalMs: 5, maxAttempts: 2 },
    })
    expect(res.success).toBe(true)
    expect(bodies[0]).toStrictEqual({
      format: 'ndjson',
      allowContinuation: true,
      includeWaveWeights: true,
    })
  })

  it('honours per-call poll options and reports POLL_EXHAUSTED with them', async () => {
    vi.useFakeTimers()
    const { seen } = stubExport({ polls: 10 })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const pending = connection.exportResponses({
      ...options,
      poll: { intervalMs: 100, maxAttempts: 3 },
    })
    await vi.advanceTimersByTimeAsync(1000)
    const res = await pending
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('POLL_EXHAUSTED')
      expect(res.error).toMatch(/did not complete within 0.3 seconds/)
    }
    expect(seen.filter((s) => s.endsWith('/p1'))).toHaveLength(3)
  })

  it('exportResponsesWithProgress returns the data with the final progress record', async () => {
    stubExport({ continuationToken: 'tok-1' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponsesWithProgress({
      ...options,
      allowContinuation: true,
    })
    expect(res).toStrictEqual({
      success: true,
      data: {
        data: 'a,b\n1,2\n',
        progress: {
          fileId: 'f1',
          percentComplete: 100,
          status: 'complete',
          continuationToken: 'tok-1',
        },
      },
    })
  })

  it('exportResponsesWithProgress names itself in failures', async () => {
    stubExport({ status: 'failed' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponsesWithProgress(options)
    expect(res.success).toBe(false)
    if (!res.success)
      expect(res.error).toMatch(/^Error in exportResponsesWithProgress:/)
  })

  it('fails fast when Qualtrics reports the export failed', async () => {
    const { seen } = stubExport({ status: 'failed' })
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses(options)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('JOB_FAILED')
      expect(res.error).toMatch(/export failed with status 'failed'/)
    }
    expect(seen.some((s) => s.endsWith('/file'))).toBe(false)
  })

  it('returns the first step failure unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { meta: { error: { errorCode: 'X', errorMessage: 'bad survey' } } },
          { status: 400 }
        )
      )
    )
    const connection = createQualtricsConnection({
      datacenterId: 'ca1',
      apiToken: 'a',
    })
    const res = await connection.exportResponses(options)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.code).toBe('HTTP')
      expect(res.status).toBe(400)
      expect(res.error).toBe(
        'Error in startResponseExport: HTTP 400: X: bad survey'
      )
    }
  })
})

describe('exportResponsesFile', () => {
  const connectionOptions = { datacenterId: 'ca1', apiToken: 'a' }

  it('resolves to the zip exactly as downloaded and the completed progress record', async () => {
    const { seen, zip } = stubExport({ continuationToken: 'tok-1' })
    const res = await exportResponsesFile(connectionOptions)(options)
    expect(res.success).toBe(true)
    if (!res.success) return
    expect(Buffer.isBuffer(res.data.file)).toBe(true)
    expect(res.data.file.equals(zip)).toBe(true)
    expect(res.data.progress).toStrictEqual({
      fileId: 'f1',
      percentComplete: 100,
      status: 'complete',
      continuationToken: 'tok-1',
    })
    expect(seen).toStrictEqual([
      'POST /API/v3/surveys/SV_1/export-responses',
      'GET /API/v3/surveys/SV_1/export-responses/p1',
      'GET /API/v3/surveys/SV_1/export-responses/f1/file',
    ])
  })

  it('returns an uncompressed export as the bytes Qualtrics sent', async () => {
    stubExport({ jsonFile: true })
    const res = await exportResponsesFile(connectionOptions)({
      ...options,
      format: 'json',
      compress: false,
    })
    expect(res.success).toBe(true)
    if (!res.success) return
    expect(res.data.file.toString('utf8')).toBe(
      JSON.stringify({ responses: [{ responseId: 'R_1' }] })
    )
  })

  it('fails with JOB_FAILED and the job error under its own name', async () => {
    stubExport({
      status: 'failed',
      error: { code: 'EXPORTS_109', message: 'Bad filter' },
    })
    const res = await exportResponsesFile(connectionOptions)(options)
    expect(res).toStrictEqual({
      success: false,
      error:
        "Error in exportResponsesFile: export failed with status 'failed' (EXPORTS_109: Bad filter)",
      code: 'JOB_FAILED',
      details: { errorCode: 'EXPORTS_109', errorMessage: 'Bad filter' },
    })
  })

  it('fails with POLL_EXHAUSTED under its own name', async () => {
    vi.useFakeTimers()
    stubExport({ polls: 10 })
    const pending = exportResponsesFile(connectionOptions)({
      ...options,
      poll: { intervalMs: 100, maxAttempts: 3 },
    })
    await vi.advanceTimersByTimeAsync(1000)
    const res = await pending
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('POLL_EXHAUSTED')
    expect(res.error).toMatch(
      /^Error in exportResponsesFile: export did not complete within 0.3 seconds/
    )
  })

  it('fails with ABORTED at once when the signal aborts between progress checks', async () => {
    vi.useFakeTimers()
    const { seen } = stubExport({ polls: 100 })
    const controller = new AbortController()
    const pending = exportResponsesFile(connectionOptions)({
      ...options,
      signal: controller.signal,
      poll: { intervalMs: 60_000 },
    })
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    expect(await pending).toStrictEqual({
      success: false,
      error:
        'Error in exportResponsesFile: aborted while waiting for the export to finish',
      code: 'ABORTED',
    })
    expect(seen.filter((s) => s.endsWith('/p1'))).toHaveLength(1)
  })

  it('returns a failed download unchanged', async () => {
    stubExport({ failFile: true })
    const res = await exportResponsesFile(connectionOptions)(options)
    expect(res.success).toBe(false)
    if (res.success) return
    expect(res.code).toBe('HTTP')
    expect(res.status).toBe(500)
    expect(res.error).toMatch(/^Error in getResponseExportFile: /)
  })
})
