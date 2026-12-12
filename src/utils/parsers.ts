import type {
  BearerTokenResponse,
  ContactsImportStatusResponse,
  Distribution,
  Failure,
  FileProgressResponse,
  LibraryMessage,
  PagedResponse,
  Result,
  StartContactsImportResponse,
  StartResponseExportResponse,
  Survey,
  WhoAmI,
} from '../types.js'
import { success, failure } from './index.js'

type Rec = Record<string, unknown>

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Returns `response.result` when the body has the standard Qualtrics envelope. */
function resultOf(response: unknown): Rec | undefined {
  if (!isRecord(response)) return undefined
  return isRecord(response.result) ? response.result : undefined
}

type FieldType = 'string' | 'number' | 'object' | 'array'

/** Type name for a parse message; an array is named as one, not as `object`. */
function describe(value: unknown): string {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'array' : typeof value
}

/** Fails naming the first field that is missing or has the wrong type. */
function checkFields(
  record: Rec,
  what: string,
  fields: Record<string, FieldType>,
  path = ''
): Failure | undefined {
  for (const [key, type] of Object.entries(fields)) {
    const value = record[key]
    const ok =
      type === 'object'
        ? isRecord(value)
        : type === 'array'
          ? Array.isArray(value)
          : typeof value === type
    if (!ok)
      return failure(
        `${what}: ${path}${key} must be a ${type} (got ${describe(value)})`
      )
  }
  return undefined
}

/**
 * Generic envelope parser: fails with `Unable to parse <what>` when the
 * envelope is missing, and names the first field in `fields` that is missing
 * or has the wrong type.
 */
function parseEnvelope<T>(
  response: unknown,
  what: string,
  fields: Record<string, FieldType>
): Result<T> {
  const result = resultOf(response)
  if (!result) return failure(`Unable to parse ${what}`)
  return checkFields(result, what, fields) ?? success(result as T)
}

export function safeParseOAuthToken(
  response: unknown
): Result<BearerTokenResponse> {
  if (!isRecord(response) || typeof response.access_token !== 'string')
    return failure('Incorrect token format')
  const expiresIn =
    typeof response.expires_in === 'number' && response.expires_in > 0
      ? response.expires_in
      : 3600
  return success({ accessToken: response.access_token, expiresIn })
}

export function safeParseWhoAmI(response: unknown): Result<WhoAmI> {
  const result = resultOf(response)
  return typeof result?.userId === 'string'
    ? success(result as WhoAmI)
    : failure('Incorrect whoami response format')
}

export function safeParseStartFileExportResponse(
  response: unknown
): Result<StartResponseExportResponse> {
  return parseEnvelope(response, 'Start Export Response', {
    progressId: 'string',
    percentComplete: 'number',
    status: 'string',
  })
}

export function safeParseFileProgressResponse(
  response: unknown
): Result<FileProgressResponse> {
  const parsed = parseEnvelope<
    Omit<FileProgressResponse, 'fileId'> & { fileId?: unknown }
  >(response, 'File Progress Response', {
    percentComplete: 'number',
    status: 'string',
  })
  if (!parsed.success) return parsed
  const { fileId, ...rest } = parsed.data
  return success({
    ...rest,
    fileId: typeof fileId === 'string' ? fileId : null,
  })
}

export function safeParseCreateMailingListResponse(
  response: unknown
): Result<string> {
  const result = resultOf(response)
  if (!result) return failure('Unable to parse Create Mailing List Response')
  return typeof result.id === 'string'
    ? success(result.id)
    : failure('Id missing in Create Mailing List Response')
}

export function safeParseStartContactsImportResponse(
  response: unknown
): Result<StartContactsImportResponse> {
  return parseEnvelope(response, 'Start Contacts Import Response', {
    id: 'string',
    status: 'string',
    contacts: 'object',
    tracking: 'object',
  })
}

export function safeParseContactsImportStatus(
  response: unknown
): Result<ContactsImportStatusResponse> {
  const parsed = parseEnvelope<
    Omit<ContactsImportStatusResponse, 'invalidEmails'> & {
      invalidEmails?: unknown
    }
  >(response, 'Contacts Import Status Response', {
    percentComplete: 'number',
    status: 'string',
    contacts: 'object',
    transactions: 'object',
  })
  if (!parsed.success) return parsed
  const what = 'Contacts Import Status Response'
  const transactions = parsed.data.transactions as unknown as Rec
  const countFailure =
    checkFields(transactions, what, { count: 'object' }, 'transactions.') ??
    checkFields(
      transactions.count as Rec,
      what,
      { created: 'number', failed: 'number' },
      'transactions.count.'
    )
  if (countFailure) return countFailure
  const { invalidEmails, ...rest } = parsed.data
  if (invalidEmails === undefined) return success(rest)
  if (!Array.isArray(invalidEmails))
    return failure(
      `Contacts Import Status Response: invalidEmails must be a array (got ${invalidEmails === null ? 'null' : typeof invalidEmails})`
    )
  return success({ ...rest, invalidEmails: emailsOf(invalidEmails) })
}

/**
 * Qualtrics has been seen to list invalid emails both as plain strings and
 * as `{ email }` objects, so both become the address text. Anything else
 * carries no address and is dropped.
 */
function emailsOf(entries: unknown[]): string[] {
  const emails: string[] = []
  for (const entry of entries) {
    if (typeof entry === 'string') emails.push(entry)
    else if (isRecord(entry) && typeof entry.email === 'string')
      emails.push(entry.email)
  }
  return emails
}

export function safeParseSurvey(response: unknown): Result<Survey> {
  return parseEnvelope(response, 'Get Survey response', {
    id: 'string',
    name: 'string',
  })
}

export function safeParseCreateDistributionResponse(
  response: unknown
): Result<string> {
  const result = resultOf(response)
  if (!result) return failure('Unable to parse Create Distribution Response')
  return typeof result.id === 'string'
    ? success(result.id)
    : failure('Id missing in Create Distribution Response')
}

export function safeParseCreateReminderResponse(
  response: unknown
): Result<string> {
  const result = resultOf(response)
  if (!result) return failure('Unable to parse Create Reminder Response')
  return typeof result.distributionId === 'string'
    ? success(result.distributionId)
    : failure('distributionId missing in Create Reminder Response')
}

function parsePage<T>(
  response: unknown,
  what: string
): Result<PagedResponse<T>> {
  const result = resultOf(response)
  if (!result) return failure(`Unable to parse ${what}`)
  if (!Array.isArray(result.elements))
    return failure(`elements missing in ${what}`)
  const nextPage = typeof result.nextPage === 'string' ? result.nextPage : null
  return success({ elements: result.elements as T[], nextPage })
}

export function safeParseListLibraryMessages(
  response: unknown
): Result<PagedResponse<LibraryMessage>> {
  return parsePage(response, 'List Library Messages response')
}

export function safeParseGetDistribution(
  response: unknown
): Result<Distribution> {
  return parseEnvelope(response, 'Get Distribution response', {
    id: 'string',
    stats: 'object',
  })
}

export function safeParseListDistributions(
  response: unknown
): Result<PagedResponse<Distribution>> {
  return parsePage(response, 'List Distributions response')
}

/** Accepts a downloaded file body as a `Buffer` (text bodies are encoded as UTF-8). */
export function safeParseFile(response: unknown): Result<Buffer> {
  if (Buffer.isBuffer(response)) return success(response)
  if (typeof response === 'string')
    return success(Buffer.from(response, 'utf8'))
  return failure('Unexpected file response format')
}
