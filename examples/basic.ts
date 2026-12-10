/**
 * Usage examples. Not part of the published package. `pnpm lint` type-checks
 * them so they stay in step with the API, and each runs with
 * `node examples/<name>.ts` after `pnpm run build`. Import the package by name
 * (`@b-jones-rfd/qualtrics-api-tasks`), as a caller would.
 */
import { writeFile } from 'node:fs/promises'
import {
  createQualtricsConnection,
  exportResponses,
} from '@b-jones-rfd/qualtrics-api-tasks'
import type {
  Contact,
  ConnectionOptions,
  Survey,
} from '@b-jones-rfd/qualtrics-api-tasks'
import { env } from './env.ts'

// Settings come from the environment (QUALTRICS_DATACENTER_ID such as 'ca1',
// QUALTRICS_API_TOKEN), so no secret is written here.
const connectionOptions: ConnectionOptions = {
  datacenterId: env('QUALTRICS_DATACENTER_ID'),
  apiToken: env('QUALTRICS_API_TOKEN'),
}

const connection = createQualtricsConnection(connectionOptions)

// Using an instance method
export async function checkConnection() {
  const res = await connection.testConnection()
  if (res.success) return res.data
  throw new Error(res.error)
}

// Using OAuth client credentials (QUALTRICS_CLIENT_ID, QUALTRICS_CLIENT_SECRET):
// the connection manages the bearer token
export async function listMessages(libraryId: string) {
  const oauthConnection = createQualtricsConnection({
    datacenterId: env('QUALTRICS_DATACENTER_ID'),
    oauth: {
      clientId: env('QUALTRICS_CLIENT_ID'),
      clientSecret: env('QUALTRICS_CLIENT_SECRET'),
      scope: 'read:libraries',
    },
    retry: { retries: 3 }, // retry reads on 429/5xx and network errors
  })
  const res = await oauthConnection.listLibraryMessages({ libraryId })
  if (res.success) return res.data.elements
  if (res.code === 'AUTH')
    throw new Error(`Check the OAuth scope: ${res.error}`)
  throw new Error(res.error)
}

// Using a standalone factory action; the decoded CSV text comes back
export async function exportLastWeek(surveyId: string) {
  const action = exportResponses(connectionOptions)
  const endDate = new Date()
  const startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000)
  const res = await action({ surveyId, startDate, endDate, format: 'csv' })
  if (res.success) return res.data as string
  throw new Error(res.error)
}

// Incremental export: keep the continuation token between runs
export async function exportSince(surveyId: string, token?: string) {
  const res = await connection.exportResponsesWithProgress({
    surveyId,
    format: 'json',
    ...(token ? { continuationToken: token } : { allowContinuation: true }),
    poll: { intervalMs: 2000, maxAttempts: 150 },
  })
  if (!res.success) throw new Error(res.error)
  return {
    json: res.data.data as string,
    token: res.data.progress.continuationToken,
  }
}

// Survey lookup: the name of a survey, or undefined when the id is unknown
export async function surveyName(surveyId: string) {
  const res = await connection.getSurvey({ surveyId })
  if (res.success) return res.data.name
  if (res.code === 'HTTP' && res.status === 404) return undefined
  throw new Error(res.error)
}

// Survey lookup with your own type for the fields Survey leaves out
export async function questionIds(surveyId: string) {
  const res = await connection.getSurvey<
    Survey & { questions: Record<string, unknown> }
  >({ surveyId })
  if (!res.success) throw new Error(res.error)
  return Object.keys(res.data.questions)
}

// Raw export: store the zip exactly as Qualtrics sent it
export async function saveExport(surveyId: string, path: string) {
  const res = await connection.exportResponsesFile({ surveyId, format: 'csv' })
  if (!res.success) throw new Error(res.error)
  await writeFile(path, res.data.file)
  return res.data.progress.fileId
}

// Contacts import: the final status carries counts and invalid emails
export async function addContacts(directoryId: string, mailingListId: string) {
  const res = await connection.importContacts({
    directoryId,
    mailingListId,
    contacts: [{ email: 'a@example.com', embeddedData: { tier: 2 } }],
  })
  if (!res.success) throw new Error(res.error)
  return res.data.contacts.count
}

// Writes are retried on 429 (rate limited) too, when asked
const rateLimitedConnection = createQualtricsConnection({
  ...connectionOptions,
  retry: { retries: 3, maxDelayMs: 30_000, retryRateLimitedWrites: true },
})

// Batched import: any number of contacts, one Qualtrics import per batch
export async function addManyContacts(
  directoryId: string,
  mailingListId: string,
  contacts: Contact[]
) {
  const res = await rateLimitedConnection.importContactsInBatches({
    directoryId,
    mailingListId,
    contacts,
    batchSize: 5000,
  })
  // A failed batch names itself ('batch 2 of 3'); earlier batches stay imported
  if (!res.success) throw new Error(res.error)
  return { ...res.data.contacts.count, invalidEmails: res.data.invalidEmails }
}

// Paging: every distribution sent this year, one page per request
export async function* distributionIds(surveyId: string) {
  const sendStartDate = new Date(new Date().getFullYear(), 0, 1)
  const sendEndDate = new Date()
  for await (const page of connection.iterateDistributions({
    surveyId,
    sendStartDate,
    sendEndDate,
  })) {
    if (!page.success) throw new Error(page.error)
    for (const distribution of page.data.elements) yield distribution.id
  }
}
