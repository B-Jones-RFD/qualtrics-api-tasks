import { describe, it, expect, vi, afterEach } from 'vitest'
import { createQualtricsConnection } from '../src/index.js'
import type { Connection, Result } from '../src/index.js'

type Call = (
  connection: Connection,
  options: unknown
) => Promise<Result<unknown>>

/** The first page an iterator yields, so iterators can sit in the same table. */
async function firstPage(
  pages: AsyncGenerator<Result<unknown>, void, undefined>
): Promise<Result<unknown>> {
  for await (const page of pages) return page
  throw new Error('expected the iterator to yield')
}

type Member = {
  name: keyof Connection
  // One plain signature for every member, generic ones included, so the
  // table can call them all (a union of generic signatures is not callable).
  call: Call
  /** Options that pass every check. */
  valid: Record<string, unknown>
  /** The required ids the action refuses when missing or empty. */
  ids: string[]
  /** Required credentials: refused like ids, but their value is never shown. */
  credentials?: string[]
}

const nextPage = 'https://ca1.qualtrics.com/API/v3/distributions?skipToken=1'

// Each call passes the table's options through as the member's own type.
const members: Member[] = [
  {
    name: 'getBearerToken',
    call: (c, o) => c.getBearerToken(o as any),
    valid: { clientId: 'c', clientSecret: 's', scope: 'x' },
    ids: [],
    credentials: ['clientId', 'clientSecret', 'scope'],
  },
  {
    name: 'testConnection',
    call: (c, o) => c.testConnection(o as any),
    valid: {},
    ids: [],
  },
  {
    name: 'importContacts',
    call: (c, o) => c.importContacts(o as any),
    valid: { directoryId: 'POOL_1', mailingListId: 'CG_1', contacts: [] },
    ids: ['directoryId', 'mailingListId'],
  },
  {
    name: 'importContactsInBatches',
    call: (c, o) => c.importContactsInBatches(o as any),
    valid: { directoryId: 'POOL_1', mailingListId: 'CG_1', contacts: [] },
    ids: ['directoryId', 'mailingListId'],
  },
  {
    name: 'startContactsImport',
    call: (c, o) => c.startContactsImport(o as any),
    valid: { directoryId: 'POOL_1', mailingListId: 'CG_1', contacts: [] },
    ids: ['directoryId', 'mailingListId'],
  },
  {
    name: 'getContactsImportStatus',
    call: (c, o) => c.getContactsImportStatus(o as any),
    valid: { directoryId: 'POOL_1', importId: 'PGRS_1', mailingListId: 'CG_1' },
    ids: ['directoryId', 'importId', 'mailingListId'],
  },
  {
    name: 'createMailingList',
    call: (c, o) => c.createMailingList(o as any),
    valid: { directoryId: 'POOL_1', name: 'List' },
    ids: ['directoryId'],
  },
  {
    name: 'listLibraryMessages',
    call: (c, o) => c.listLibraryMessages(o as any),
    valid: { libraryId: 'UR_1' },
    ids: ['libraryId'],
  },
  {
    name: 'getNextLibraryMessagesPage',
    call: (c, o) => c.getNextLibraryMessagesPage(o as any),
    valid: { nextPage },
    ids: ['nextPage'],
  },
  {
    name: 'listAllLibraryMessages',
    call: (c, o) => c.listAllLibraryMessages(o as any),
    valid: { libraryId: 'UR_1' },
    ids: ['libraryId'],
  },
  {
    name: 'iterateLibraryMessages',
    call: (c, o) => firstPage(c.iterateLibraryMessages(o as any)),
    valid: { libraryId: 'UR_1' },
    ids: ['libraryId'],
  },
  {
    name: 'distributeSurveys',
    call: (c, o) => c.distributeSurveys(o as any),
    valid: {
      directoryId: 'POOL_1',
      libraryId: 'UR_1',
      distributionMessageId: 'MS_1',
      reminderMessageId: 'MS_2',
      surveyId: 'SV_1',
    },
    ids: [
      'directoryId',
      'libraryId',
      'distributionMessageId',
      'reminderMessageId',
      'surveyId',
    ],
  },
  {
    name: 'createDistribution',
    call: (c, o) => c.createDistribution(o as any),
    valid: { libraryId: 'UR_1', messageId: 'MS_1', surveyId: 'SV_1' },
    ids: ['libraryId', 'messageId', 'surveyId'],
  },
  {
    name: 'createReminder',
    call: (c, o) => c.createReminder(o as any),
    valid: { distributionId: 'EMD_1', libraryId: 'UR_1', messageId: 'MS_2' },
    ids: ['distributionId', 'libraryId', 'messageId'],
  },
  {
    name: 'getDistribution',
    call: (c, o) => c.getDistribution(o as any),
    valid: { distributionId: 'EMD_1', surveyId: 'SV_1' },
    ids: ['distributionId', 'surveyId'],
  },
  {
    name: 'listDistributions',
    call: (c, o) => c.listDistributions(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'getNextDistributionsPage',
    call: (c, o) => c.getNextDistributionsPage(o as any),
    valid: { nextPage },
    ids: ['nextPage'],
  },
  {
    name: 'listAllDistributions',
    call: (c, o) => c.listAllDistributions(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'iterateDistributions',
    call: (c, o) => firstPage(c.iterateDistributions(o as any)),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'exportResponses',
    call: (c, o) => c.exportResponses(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'exportResponsesWithProgress',
    call: (c, o) => c.exportResponsesWithProgress(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'exportResponsesFile',
    call: (c, o) => c.exportResponsesFile(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'startResponseExport',
    call: (c, o) => c.startResponseExport(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
  {
    name: 'getResponseExportProgress',
    call: (c, o) => c.getResponseExportProgress(o as any),
    valid: { exportProgressId: 'p1', surveyId: 'SV_1' },
    ids: ['exportProgressId', 'surveyId'],
  },
  {
    name: 'getResponseExportFile',
    call: (c, o) => c.getResponseExportFile(o as any),
    valid: { surveyId: 'SV_1', fileId: 'f1' },
    ids: ['surveyId', 'fileId'],
  },
  {
    name: 'getSurvey',
    call: (c, o) => c.getSurvey(o as any),
    valid: { surveyId: 'SV_1' },
    ids: ['surveyId'],
  },
]

/** A fetch that must never be called. */
function stubNoFetch() {
  const fetchMock = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const connect = () =>
  createQualtricsConnection({ datacenterId: 'ca1', apiToken: 'a' })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('refused calls', () => {
  it('cover every connection member', () => {
    expect(members.map((m) => m.name).sort()).toStrictEqual(
      Object.keys(connect()).sort()
    )
  })

  const badRequestOptions: Array<[string, Record<string, unknown>, string]> = [
    ['timeout: 0', { timeout: 0 }, 'timeout'],
    ['timeout: 1.5', { timeout: 1.5 }, 'timeout'],
    ['signal: {}', { signal: {} }, 'signal'],
    ["bearerToken: ''", { bearerToken: '' }, 'bearerToken'],
  ]

  for (const member of members) {
    describe(member.name, () => {
      // testConnection takes no required options, so null is no options.
      if (member.name !== 'testConnection')
        it('refuses null options without a request', async () => {
          const fetchMock = stubNoFetch()
          const res = await member.call(connect(), null)
          const first = [...member.ids, ...(member.credentials ?? [])][0]
          expect(res).toMatchObject({
            success: false,
            code: 'INVALID_REQUEST',
            error: `Error in ${member.name}: ${first} must be a non-empty string (got undefined)`,
          })
          expect(fetchMock).not.toHaveBeenCalled()
        })

      it('refuses options that are not an object without a request', async () => {
        const fetchMock = stubNoFetch()
        const res = await member.call(connect(), 42)
        expect(res).toStrictEqual({
          success: false,
          error: `Error in ${member.name}: options must be an object (got number)`,
          code: 'INVALID_REQUEST',
        })
        expect(fetchMock).not.toHaveBeenCalled()
      })

      it.each(badRequestOptions)(
        'refuses %s without a request',
        async (_label, bad, option) => {
          const fetchMock = stubNoFetch()
          const res = await member.call(connect(), { ...member.valid, ...bad })
          expect(res.success).toBe(false)
          if (res.success) return
          expect(res.code).toBe('INVALID_REQUEST')
          expect(res.error).toMatch(
            new RegExp(`^Error in ${member.name}: ${option} must be `)
          )
          expect(fetchMock).not.toHaveBeenCalled()
        }
      )

      for (const id of member.ids)
        it.each([
          ['missing', undefined],
          ['empty', ''],
        ])(`refuses a %s ${id} without a request`, async (_label, value) => {
          const fetchMock = stubNoFetch()
          const res = await member.call(connect(), {
            ...member.valid,
            [id]: value,
          })
          expect(res.success).toBe(false)
          if (res.success) return
          expect(res.code).toBe('INVALID_REQUEST')
          expect(res.error).toBe(
            `Error in ${member.name}: ${id} must be a non-empty string (got ${
              value === undefined ? 'undefined' : "''"
            })`
          )
          expect(fetchMock).not.toHaveBeenCalled()
        })

      for (const name of member.credentials ?? [])
        it.each([
          ['missing', undefined, 'undefined'],
          ['empty', '', 'an empty string'],
          ['non-string', 12345, 'number'],
        ])(
          `refuses a %s ${name} without a request or showing it`,
          async (_label, value, got) => {
            const fetchMock = stubNoFetch()
            const res = await member.call(connect(), {
              ...member.valid,
              [name]: value,
            })
            expect(res).toStrictEqual({
              success: false,
              error: `Error in ${member.name}: ${name} must be a non-empty string (got ${got})`,
              code: 'INVALID_REQUEST',
            })
            expect(fetchMock).not.toHaveBeenCalled()
          }
        )
    })
  }
})

describe('parse failures', () => {
  // The actions that make one request and parse its body themselves; the
  // workflows return their steps' failures as-is.
  const single = members.filter((m) =>
    [
      'getBearerToken',
      'testConnection',
      'startContactsImport',
      'getContactsImportStatus',
      'createMailingList',
      'listLibraryMessages',
      'getNextLibraryMessagesPage',
      'createDistribution',
      'createReminder',
      'getDistribution',
      'listDistributions',
      'getNextDistributionsPage',
      'startResponseExport',
      'getResponseExportProgress',
      'getSurvey',
    ].includes(m.name)
  )

  it.each(single.map((m) => [m.name, m] as const))(
    '%s names itself in a PARSE failure',
    async (name, member) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ unexpected: true }))
      )
      const res = await member.call(connect(), member.valid)
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.code).toBe('PARSE')
      expect(res.error).toMatch(new RegExp(`^Error in ${name}: `))
      expect(res.error).not.toMatch(new RegExp(`^Error in ${name}: Error in`))
    }
  )
})
