/**
 * Public types for `@b-jones-rfd/qualtrics-api-tasks`.
 *
 * Every action resolves to a {@link Result} and never throws: check
 * `result.success` to narrow to {@link Success} or {@link Failure}.
 */

/** Successful action result. The payload is in `data`. */
export type Success<T> = { success: true; data: T }

/**
 * Classification of a {@link Failure}. Branch on this rather than on the
 * `error` text.
 *
 * - `HTTP`    — Qualtrics answered with a non-2xx status other than 401/403. See `status` and `details`.
 * - `AUTH`    — 401 or 403: bad or expired token, or insufficient permissions.
 * - `TIMEOUT` — the request did not complete within `timeout`.
 * - `ABORTED` — the request was cancelled through `signal`.
 * - `NETWORK` — DNS, connection or TLS failure before a response arrived.
 * - `PARSE`   — Qualtrics answered 2xx but the body was not in the expected shape.
 * - `JOB_FAILED` — a Qualtrics job (contact import, response export) reported a failed status. `details` carries the job's error code and message when Qualtrics sent them.
 * - `POLL_EXHAUSTED` — the job had not finished after `poll.maxAttempts` progress checks.
 * - `INVALID_REQUEST` — the call was refused before anything was sent: options that are not an object, a bad `timeout`, `signal` or `bearerToken`, a missing or empty required id or credential (`null` options count as none, so an action with required ids is refused naming the first missing one), an option out of range, or a target on another host. It is the caller's mistake and is never retried.
 * - `UNKNOWN` — anything else.
 */
export type FailureCode =
  | 'HTTP'
  | 'AUTH'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'NETWORK'
  | 'PARSE'
  | 'JOB_FAILED'
  | 'POLL_EXHAUSTED'
  | 'INVALID_REQUEST'
  | 'UNKNOWN'

/** The `meta.error` object Qualtrics returns in a failed response body, when present. */
export type QualtricsError = {
  /** Qualtrics error code, e.g. `'QEPL_1'`. */
  errorCode?: string
  /** Human-readable message from Qualtrics. */
  errorMessage?: string
  /** Request id reported by Qualtrics; quote it when contacting support. */
  requestId?: string
}

/**
 * Failed action result.
 *
 * `error` is a human-readable message prefixed with the action name, for
 * logging. `code` classifies the failure; `status` and `details` are present
 * for `HTTP`/`AUTH` failures when Qualtrics supplied them, and `details` for
 * `JOB_FAILED` when the job reported an error.
 */
export type Failure = {
  /** Always `false`; narrows a {@link Result} to a failure. */
  success: false
  /** Human-readable message prefixed with the action name, for logging. */
  error: string
  /** Classification of the failure; branch on this. */
  code: FailureCode
  /** HTTP status code, for `HTTP` and `AUTH` failures. */
  status?: number
  /** Parsed Qualtrics error body, when the response carried one. */
  details?: QualtricsError
  /**
   * How long the server asked clients to wait before retrying, from a
   * `Retry-After` header (429/503), in milliseconds.
   */
  retryAfterMs?: number
}

/**
 * Discriminated union returned by every action.
 *
 * @example
 * const res = await connection.testConnection()
 * if (res.success) console.log(res.data)
 * else console.error(res.code, res.error)
 */
export type Result<T> = Success<T> | Failure

/**
 * An asynchronous Qualtrics operation bound to a connection.
 * @param options - The action's own options plus {@link RequestOptions}.
 * @returns A {@link Result}; the action never throws.
 */
export type Action<TConfig, TResponse> = (
  options: TConfig
) => Promise<Result<TResponse>>

/** OAuth 2.0 client-credentials used for a managed bearer token. */
export type OAuthOptions = {
  /** Qualtrics OAuth client id. */
  clientId: string
  /** Qualtrics OAuth client secret (the client password). */
  clientSecret: string
  /** Space-separated scopes, e.g. `'read:surveys write:distributions'`. */
  scope: string
}

/**
 * Opt-in retry for read actions. Writes (`createMailingList`,
 * `startContactsImport`, `startResponseExport`, `createDistribution`,
 * `createReminder`) are retried only when `retryRateLimitedWrites` is set,
 * and then only on HTTP 429.
 * Delays use exponential backoff with full jitter:
 * `random(0, min(maxDelayMs, baseDelayMs * 2^attempt))`. When the server
 * sent `Retry-After`, that wait is used instead — or retrying stops if it
 * exceeds `maxDelayMs`.
 */
export type RetryOptions = {
  /** Retries after the first attempt (default 2). */
  retries?: number
  /** Base delay in milliseconds (default 200); at most 2 147 483 647. */
  baseDelayMs?: number
  /** Cap on a single delay in milliseconds (default 5000); at most 2 147 483 647. */
  maxDelayMs?: number
  /**
   * Decides whether a read's failure is retried (default
   * {@link isTransientFailure}). Writes ignore it.
   */
  retryOn?: (failure: Failure, attempt: number) => boolean
  /**
   * Also retry writes (`createMailingList`, `startContactsImport`,
   * `startResponseExport`, `createDistribution`, `createReminder`, and the
   * workflows built on them) when Qualtrics answers HTTP 429 (default
   * `false`). A 429 means Qualtrics refused the request before processing
   * it, so sending it again cannot create a duplicate. No other write failure is retried, whatever
   * `retryOn` says. `retries`, the backoff, `Retry-After` and `maxDelayMs`
   * apply as they do to reads.
   */
  retryRateLimitedWrites?: boolean
}

/**
 * Options that bind a connection to one Qualtrics datacenter.
 *
 * Authentication, in order of precedence for each request: a `bearerToken`
 * passed to the action, the managed token from `oauth`, then `apiToken`.
 */
export type ConnectionOptions = {
  /** Datacenter id from the Qualtrics account settings, e.g. `'ca1'` or `'fra1'`. */
  datacenterId: string
  /** API token used when neither a per-call `bearerToken` nor `oauth` applies. */
  apiToken?: string
  /**
   * Client credentials for a managed bearer token: fetched on first use,
   * shared between concurrent calls, refreshed a minute before it expires and
   * re-fetched once if Qualtrics answers 401.
   */
  oauth?: OAuthOptions
  /** Default request timeout, a positive integer of milliseconds (30 000 when omitted); at most 2 147 483 647. */
  timeout?: number
  /**
   * Retry transient failures of read actions, and with
   * `retryRateLimitedWrites` writes refused with HTTP 429. Off when omitted.
   */
  retry?: RetryOptions
}

/** Cache of the managed bearer token obtained from {@link ConnectionOptions.oauth}. */
export type TokenCache = {
  /** Resolves to a valid token, fetching or refreshing it when needed. */
  get(request?: RequestOptions): Promise<Result<string>>
  /** Drops the cached token so the next `get` fetches a fresh one. */
  invalidate(): void
}

/** Per-connection state shared by every action bound to it. */
export type ConnectionContext = {
  /** The managed bearer token cache the bound actions share. */
  tokens: TokenCache
}

/**
 * Factory that binds an action to {@link ConnectionOptions}. The optional
 * `context` (from {@link createConnectionContext}) lets standalone actions
 * share one managed bearer token; when omitted the action keeps its own.
 * @param options - Datacenter, credentials, timeout and retry for the action.
 * @param context - Shared per-connection state; a fresh one when omitted.
 * @returns The bound {@link Action}.
 */
export type ActionFactory<TParams, TResponse> = (
  options: ConnectionOptions,
  context?: ConnectionContext
) => Action<TParams, TResponse>

/**
 * Per-request options accepted by every action. They are spread out of the
 * action's options object, so any action can be cancelled or given its own
 * timeout or token.
 */
export type RequestOptions = {
  /** OAuth bearer token for this call. Takes precedence over the connection's `apiToken`. */
  bearerToken?: string
  /** Timeout in milliseconds for this call, a positive integer up to 2 147 483 647; overrides the connection default. */
  timeout?: number
  /** Cancels the request. A cancelled request fails with code `ABORTED`. */
  signal?: AbortSignal
}

/**
 * How a workflow action (`importContacts`, `exportResponses`,
 * `distributeSurveys`) polls an asynchronous Qualtrics job.
 */
export type PollOptions = {
  /** Delay between status checks in milliseconds (default 1000); at most 2 147 483 647. */
  intervalMs?: number
  /** Give up after this many status checks (default 300, i.e. five minutes at the default interval). */
  maxAttempts?: number
}

/** Export file format. `json`/`ndjson` reject several formatting options; see {@link StartResponseExportOptions}. */
export type ResponseFormat = 'csv' | 'json' | 'ndjson' | 'spss' | 'tsv' | 'xml'

/** Kind of distribution, as reported in {@link Distribution.requestType} and filtered by `listDistributions`. */
export type DistributionRequestType =
  | 'Invite'
  | 'ThankYou'
  | 'Reminder'
  | 'Email'
  | 'Portal'
  | 'PortalInvite'
  | 'GeneratedInvite'

/** Survey link type for a distribution: one link per contact, reusable, or anonymous. */
export type SurveyLinkType = 'Individual' | 'Multiple' | 'Anonymous'

/** Value accepted in a contact's `embeddedData` / `transactionData`. */
export type EmbeddedDataValue = string | number | boolean

/**
 * One contact in a transaction-contacts import. Every key is optional;
 * omit a key rather than sending `null`.
 * @see https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import
 */
export type Contact = {
  /** Contact's first name. */
  firstName?: string
  /** Contact's last name. */
  lastName?: string
  /** Contact's email address. */
  email?: string
  /** Contact's phone number. */
  phone?: string
  /** Id of an existing directory contact to update, e.g. `'CID_…'`. */
  id?: string
  /** External reference for the contact. */
  extRef?: string
  /**
   * Keys must not appear in {@link TransactionMeta.fields}: when the import has
   * `transactionMeta`, Qualtrics skips a contact whose `embeddedData` shares a
   * key with `fields`, even if the same key is in its `transactionData`.
   */
  embeddedData?: Record<string, EmbeddedDataValue>
  /** Preferred language code. */
  language?: string
  /** Whether the contact has opted out of email. */
  unsubscribed?: boolean
  /**
   * Keys must appear in {@link TransactionMeta.fields}; requires
   * `transactionMeta` on the import. When the import has `transactionMeta`,
   * Qualtrics skips a contact whose `transactionData` is missing or empty, or
   * has a key not in `fields`.
   */
  transactionData?: Record<string, EmbeddedDataValue>
}

/**
 * Required on an import whose contacts carry `transactionData`.
 *
 * With `transactionMeta` supplied, Qualtrics skips a contact when:
 * - its `transactionData` is missing or empty;
 * - its `transactionData` has a key not in `fields`;
 * - its `embeddedData` has a key that is in `fields`.
 *
 * Skipped contacts are listed by index in the start response's
 * `contacts.unprocessed`; the rest are imported. When every contact is
 * skipped, Qualtrics refuses the import with HTTP 400
 * `TA_NO_VALID_CONTACTS_PROVIDED`.
 * @see https://developer-docs.qualtrics.com/docs/public-api/contactImports/create-transaction-contacts-import/
 */
export type TransactionMeta = {
  /** Names of the transaction fields; at least one. */
  fields: string[]
  /** Id of an existing transaction batch (`'BT_…'`) the transactions are added to. */
  batchId: string
}

/**
 * A distribution as returned by `getDistribution` / `listDistributions`.
 * `message.messageText` is no longer populated by List Distributions;
 * read the message from the library or `getDistribution`.
 */
export type Distribution = {
  /** Distribution id. */
  id: string
  /** Id of the distribution this one follows up (e.g. the invite a reminder belongs to). */
  parentDistributionId: string
  /** Id of the user who owns the distribution. */
  ownerId: string
  /** Id of the Qualtrics organization (brand) the distribution belongs to. */
  organizationId: string
  /** Processing status of the distribution request, as reported by Qualtrics. */
  requestStatus: string
  /** Kind of distribution, e.g. `'Invite'` or `'Reminder'`. */
  requestType: DistributionRequestType
  /** When the distribution is or was sent, as an ISO 8601 string. */
  sendDate: string
  /** When the distribution was created, as an ISO 8601 string. */
  createdDate: string
  /** When the distribution was last modified, as an ISO 8601 string. */
  modifiedDate: string
  /** Email headers the distribution was sent with. */
  headers: {
    /** Originating email address. */
    fromEmail: string
    /** Reply-to address. */
    replyToEmail: string
    /** Email from name. */
    fromName: string
    /** Email subject. */
    subject: string
  }
  /** Who the distribution was sent to. */
  recipients: {
    /** Mailing list id, `'CG_…'`. */
    mailingListId: string
    /** Single contact the distribution was narrowed to. */
    contactId: string
    /** Library the mailing list belongs to. */
    libraryId: string
    /** Sample the recipients were drawn from. */
    sampleId: string
  }
  /** Library message the distribution sent. */
  message: {
    /** Library the message belongs to. */
    libraryId: string
    /** Library message id. */
    messageId: string
    /** Message text; no longer populated by List Distributions. */
    messageText: string
    /** Message category, e.g. `invite` or `reminder`. */
    messageType: string
  }
  /** The survey link the distribution carries. */
  surveyLink: {
    /** Survey the link opens. */
    surveyId: string
    /** When the link expires, as an ISO 8601 string. */
    expirationDate: string
    /** Individual, Multiple or Anonymous link. */
    linkType: SurveyLinkType
  }
  /** Delivery and response counts for the distribution. */
  stats: {
    /** Messages sent. */
    sent: number
    /** Messages that failed to send. */
    failed: number
    /** Recipients who started the survey. */
    started: number
    /** Messages that bounced. */
    bounced: number
    /** Messages opened. */
    opened: number
    /** Recipients skipped. */
    skipped: number
    /** Recipients who finished the survey. */
    finished: number
    /** Spam complaints. */
    complaints: number
    /** Messages blocked. */
    blocked: number
  }
  /** Embedded data sent with the distribution. */
  embeddedData: Record<string, string>
}

/** A message in a library, as listed by `listLibraryMessages`. */
export type LibraryMessage = {
  /** Library message id; pass it as a `messageId`. */
  id: string
  /** The message's description (its name in the library). */
  description: string
  /** e.g. `invite`, `reminder`, `thankYou`, `endOfSurvey`, `general`. */
  category: string
}

/**
 * One page of a list endpoint. `nextPage` is the absolute URL of the next
 * page, or `null` on the last one. Pass it to the matching `getNext*Page`
 * action, or use `listAll*` / `iterate*` to follow it automatically.
 */
export type PagedResponse<T> = {
  /** The items on this page. */
  elements: T[]
  /** Absolute URL of the next page, or `null` on the last page. */
  nextPage: string | null
}

/** Options for the `getNext*Page` actions. */
export type GetNextPageOptions = RequestOptions & {
  /** The `nextPage` URL from a previous page. Must be on the connection's datacenter host. */
  nextPage: string
}

/** Options for the `listAll*` and `iterate*` actions: the list options plus a page cap. */
export type ListAllOptions<TListOptions> = TListOptions & {
  /** Stop after this many pages: a non-negative integer, or `Infinity` (the default) for all pages. */
  maxPages?: number
}

/**
 * Yields one page {@link Result} per request until Qualtrics reports no more
 * pages, `maxPages` is reached, or a page fails (the failure is yielded, then
 * iteration ends). Never throws.
 *
 * @example
 * for await (const page of connection.iterateDistributions(options)) {
 *   if (!page.success) throw new Error(page.error)
 *   for (const d of page.data.elements) console.log(d.id)
 * }
 * @param options - The list action's options plus an optional `maxPages` cap.
 * @returns An async generator of page results.
 */
export type PagedIterator<TListOptions, T> = (
  options: ListAllOptions<TListOptions>
) => AsyncGenerator<Result<PagedResponse<T>>, void, undefined>

/**
 * Decoded response export: a UTF-8 string for `csv`, `tsv`, `json`, `ndjson`
 * and `xml`; a `Buffer` for `spss`.
 */
export type ResponseExportData = string | Buffer

// ---------------------------------------------------------------------------
// Action options
// ---------------------------------------------------------------------------

/**
 * Options for {@link Connection.getBearerToken}: the OAuth client credentials
 * plus request options (a `bearerToken` makes no sense here).
 */
export type GetBearerTokenOptions = Omit<RequestOptions, 'bearerToken'> &
  OAuthOptions

/** Parsed `/oauth2/token` response. */
export type BearerTokenResponse = {
  /** The bearer token to send as `bearerToken`. */
  accessToken: string
  /** Lifetime in seconds as reported by Qualtrics (3600 when absent). */
  expiresIn: number
}

/** Options for {@link Connection.createMailingList}. */
export type CreateMailingListOptions = RequestOptions & {
  /** Directory (pool) id, `'POOL_…'`. */
  directoryId: string
  /** Name of the new mailing list. */
  name: string
  /** Owning user or group id; defaults to the caller. */
  ownerId?: string
  /** Import mapped embedded data as list metadata instead of contact data (default `false`). */
  prioritizeListMetadata?: boolean
}

/** Options for {@link Connection.listLibraryMessages} and its paging variants. */
export type ListLibraryMessagesOptions = RequestOptions & {
  /** Library whose messages are listed. */
  libraryId: string
  /** Filter by category, e.g. `'invite'`, `'reminder'`, `'thankYou'`. */
  category?: string
  /** Start position; prefer following `nextPage`. */
  offset?: number
}

/** Options for {@link Connection.getContactsImportStatus}. */
export type GetContactsImportStatusOptions = RequestOptions & {
  /** Directory (pool) id the import runs in, `'POOL_…'`. */
  directoryId: string
  /** Import job id returned by `startContactsImport`, `'PGRS_…'`. */
  importId: string
  /** Mailing list the contacts are imported into, `'CG_…'`. */
  mailingListId: string
}

/** Options for {@link Connection.startContactsImport}. */
export type StartContactsImportOptions = RequestOptions & {
  /** Directory (pool) id to import into, `'POOL_…'`. */
  directoryId: string
  /** Mailing list to import into, `'CG_…'`. */
  mailingListId: string
  /** At most 10 000 contacts / 5 MB per import. */
  contacts: Array<Contact>
  /** Required when any contact carries `transactionData`. */
  transactionMeta?: TransactionMeta
}

/** Options for {@link Connection.importContacts}: the import plus polling cadence. */
export type ImportContactsOptions = StartContactsImportOptions & {
  /** Polling cadence for the import job; one check per second for five minutes when omitted. */
  poll?: PollOptions
}

/**
 * Options for {@link Connection.importContactsInBatches}: the import plus a
 * batch size. The contacts are split, in order, into one Qualtrics import per
 * batch.
 */
export type ImportContactsInBatchesOptions = ImportContactsOptions & {
  /**
   * Contacts per import, an integer from 1 to 10 000 (default 10 000, the
   * most Qualtrics accepts in one import). Lower it when 10 000 contacts
   * would pass the 5 MB limit of one import.
   */
  batchSize?: number
}

/** Options for {@link Connection.getSurvey}. */
export type GetSurveyOptions = RequestOptions & {
  /** Survey to read, `'SV_…'`. */
  surveyId: string
}

/** Options for {@link Connection.getDistribution}. */
export type GetDistributionOptions = RequestOptions & {
  /** Distribution to read. */
  distributionId: string
  /** Survey the distribution belongs to. */
  surveyId: string
}

/** Options for {@link Connection.listDistributions} and its paging variants. */
export type ListDistributionsOptions = RequestOptions & {
  /** Survey whose distributions are listed. */
  surveyId: string
  /** Only distributions sent on or after this date. */
  sendStartDate?: Date
  /** Only distributions sent on or before this date. */
  sendEndDate?: Date
  /** Only distributions of this kind. */
  distributionRequestType?: DistributionRequestType
  /** Only distributions sent to this mailing list, `'CG_…'`. */
  mailingListId?: string
  /** Start position for the string-based pagination (`useNewPaginationScheme`). */
  skipToken?: string
  /** Opt in to Qualtrics' faster string-based pagination (default `false`). */
  useNewPaginationScheme?: boolean
  /** 1–100 (default 100). */
  pageSize?: number
}

/**
 * Options for {@link Connection.createDistribution}. Recipients are a mailing
 * list (optionally narrowed to one `contactId`) or a `transactionBatchId`;
 * supply one or the other.
 */
export type CreateDistributionOptions = RequestOptions & {
  /** Library that holds the message. */
  libraryId: string
  /** Library message to send. */
  messageId: string
  /** Message text to send. */
  messageText?: string
  /** Mailing list or contact group, `'CG_…'`. Required unless `transactionBatchId` is given. */
  mailingListId?: string
  /** Send to one contact of the mailing list, `'CGC_…'` / `'MLRP_…'`. */
  contactId?: string
  /** Send to every contact in a transaction batch, `'BT_…'`; cannot be combined with `contactId`. */
  transactionBatchId?: string
  /** Directory (pool) id the recipients belong to, `'POOL_…'`. */
  directoryId?: string
  /** Originating email address. */
  fromEmail: string
  /** Reply-to address. */
  replyToEmail?: string
  /** Email from name. */
  fromName: string
  /** Email subject. */
  subject: string
  /** Survey the distribution links to. */
  surveyId: string
  /** When the survey link expires. */
  expirationDate: Date
  /** Survey link type: Individual, Multiple or Anonymous. */
  type: SurveyLinkType
  /** Embedded data sent with the distribution; up to 10 keys. */
  embeddedData?: Record<string, string>
  /** When to send the distribution. */
  sendDate: Date
}

/** Options for {@link Connection.createReminder}. */
export type CreateReminderOptions = RequestOptions & {
  /** The distribution being reminded. */
  distributionId: string
  /** Library that holds the reminder message. */
  libraryId: string
  /** Library message to send as the reminder. */
  messageId: string
  /** Originating email address. */
  fromEmail: string
  /** Reply-to address. */
  replyToEmail?: string
  /** Email from name. */
  fromName: string
  /** Email subject. */
  subject: string
  /** When to send the reminder. */
  sendDate: Date
  /** Embedded data sent with the reminder; up to 10 keys. */
  embeddedData?: Record<string, string>
}

/** Options for {@link Connection.distributeSurveys}. */
export type DistributionOptions = RequestOptions & {
  /** Directory (pool) id for the mailing list and import, `'POOL_…'`. */
  directoryId: string
  /** Name of the mailing list the workflow creates. */
  mailingListName: string
  /** Owner of the new mailing list; defaults to the caller. */
  ownerId?: string
  /** Import mapped embedded data as list metadata instead of contact data (default `false`). */
  prioritizeListMetadata?: boolean
  /** Contacts to import; at most 10 000 contacts / 5 MB. */
  contacts: Array<Contact>
  /** Required when any contact carries `transactionData`. */
  transactionMeta?: TransactionMeta
  /** Polling cadence for the contacts import. */
  poll?: PollOptions
  /** Library that holds the distribution and reminder messages. */
  libraryId: string
  /** Library message to send as the distribution. */
  distributionMessageId: string
  /** Distribution message text to send. */
  distributionMessageText?: string
  /** Library message to send as the reminder. */
  reminderMessageId: string
  /** Transaction batch to distribute to, `'BT_…'`. */
  transactionBatchId?: string
  /** Originating email address, for the distribution and the reminder. */
  fromEmail: string
  /** Reply-to address, for the distribution and the reminder. */
  replyToEmail?: string
  /** Email from name, for the distribution and the reminder. */
  fromName: string
  /** Subject of the distribution email. */
  distributionSubject: string
  /** Subject of the reminder email. */
  reminderSubject: string
  /** Survey the distribution links to. */
  surveyId: string
  /** When the survey link expires. */
  expirationDate: Date
  /** Survey link type: Individual, Multiple or Anonymous. */
  type: SurveyLinkType
  /** Embedded data sent with the distribution and the reminder; up to 10 keys. */
  embeddedData?: Record<string, string>
  /** When to send the distribution. */
  distributionSendDate: Date
  /** When to send the reminder. */
  reminderSendDate: Date
}

/**
 * Options for {@link Connection.startResponseExport} — the Qualtrics export
 * body plus the survey id. For `json`/`ndjson` Qualtrics rejects
 * `includeDisplayOrder`, `useLabels`, `formatDecimalAsComma`,
 * `seenUnansweredRecode`, `multiselectSeenUnansweredRecode`, `timeZone`,
 * `newlineReplacement` and `breakoutSets`.
 * @see https://api.qualtrics.com/6b00592b9c013-start-response-export
 */
export type StartResponseExportOptions = RequestOptions & {
  /** Survey whose responses are exported. */
  surveyId: string
  /** Only responses recorded (or, with `sortByLastModifiedDate`, modified) on or after this date (default 1970). */
  startDate?: Date
  /** Only responses recorded (or modified) before this date, exclusive (default 2100). */
  endDate?: Date
  /** File format (default `'csv'`). */
  format?: ResponseFormat
  /** Split multi-value fields into separate columns (default `true`). */
  breakoutSets?: boolean
  /** Compress the export file (default `true`). */
  compress?: boolean
  /** Export only responses still in progress (default `false`). */
  exportResponsesInProgress?: boolean
  /** Export only responses matching this saved filter; cannot be combined with `allowContinuation`. */
  filterId?: string
  /** Use a comma as the decimal separator (default `false`). */
  formatDecimalAsComma?: boolean
  /** Include display-order columns (default `false`). */
  includeDisplayOrder?: boolean
  /** Export at most this many responses. */
  limit?: number
  /** Value recoded for multiselect questions seen but left unanswered. */
  multiselectSeenUnansweredRecode?: number
  /** Replace newlines in answers with this string. */
  newlineReplacement?: string
  /** Value recoded for questions seen but left unanswered. */
  seenUnansweredRecode?: number
  /** Time zone used for response dates (default `'UTC'`). */
  timeZone?: string
  /** Export the text of answer choices instead of their recode values (default `false`). */
  useLabels?: boolean
  /** Export only these embedded data fields. */
  embeddedDataIds?: string[]
  /** Export only these questions. */
  questionIds?: string[]
  /** Export only these survey metadata fields. */
  surveyMetadataIds?: string[]
  /** Token from a previous export; implies `allowContinuation`, which must then be omitted. Expires after a week. */
  continuationToken?: string
  /** Ask for a `continuationToken` when the export finishes (default `false`). Cannot be combined with `filterId`. */
  allowContinuation?: boolean
  /** Export two columns per question, recode value and label (default `false`). */
  includeLabelColumns?: boolean
  /** Order and date-filter responses by last-modified date (default `false`). */
  sortByLastModifiedDate?: boolean
  /** Include Wave Name / Weight Segment columns when the survey has wave weighting (default `false`). */
  includeWaveWeights?: boolean
}

/** Options for {@link Connection.exportResponses} and {@link Connection.exportResponsesWithProgress}: the export body plus polling cadence. */
export type ExportResponsesOptions = StartResponseExportOptions & {
  /** Polling cadence for the export job; one check per second for five minutes when omitted. */
  poll?: PollOptions
}

/** Options for {@link Connection.getResponseExportProgress}. */
export type GetResponseExportProgressOptions = RequestOptions & {
  /** The `progressId` returned by `startResponseExport`. */
  exportProgressId: string
  /** Survey being exported. */
  surveyId: string
}

/** Options for {@link Connection.getResponseExportFile}. */
export type GetResponseExportFileOptions = RequestOptions & {
  /** Survey being exported. */
  surveyId: string
  /** The `fileId` from a progress response whose `status` is `'complete'`. */
  fileId: string
}

// ---------------------------------------------------------------------------
// Action responses
// ---------------------------------------------------------------------------

/** `result` of Start Response Export, as returned by {@link Connection.startResponseExport}. */
export type StartResponseExportResponse = {
  /** Export job id; pass it as `exportProgressId` to `getResponseExportProgress`. */
  progressId: string
  /** 0–100 when the export started. */
  percentComplete: number
  /** Job status when the export started, as reported by Qualtrics. */
  status: string
  /** Continuation token, when Qualtrics returned one. */
  continuationToken?: string
}

/** Status of a response export job, as reported by Qualtrics. */
export type ResponseExportStatus = 'inProgress' | 'complete' | 'failed'

/** Reason a response export failed (`result.error` of the progress response). */
export type ResponseExportJobError = {
  /** Qualtrics job error code, e.g. `'EXPORTS_109'`. */
  code?: string
  /** Human-readable reason from Qualtrics. */
  message?: string
  /** Extra fields Qualtrics attached, e.g. `{ invalidField: 'QID1' }`. */
  context?: Record<string, unknown>
}

/** `result` of Get Response Export Progress, as returned by {@link Connection.getResponseExportProgress}. */
export type FileProgressResponse = {
  /** Id of the file to download. `null` until `status` is `'complete'`. */
  fileId: string | null
  /** Convenience field only; download when `status` is `'complete'`, not at 100. */
  percentComplete: number
  /** Job status; `'complete'` means the file is ready and `'failed'` carries `error`. */
  status: ResponseExportStatus | string
  /** Present once the export is complete when it was started with `allowContinuation` or a `continuationToken`. */
  continuationToken?: string
  /** Present when `status` is `'failed'`. */
  error?: ResponseExportJobError
}

/** `result` of Create Transaction Contacts Import. */
export type StartContactsImportResponse = {
  /** Import job id, `'PGRS_…'`. */
  id: string
  /** What Qualtrics did with the contacts in the request. */
  contacts: {
    /**
     * Zero-based indexes, into the request's `contacts`, of the contacts the
     * import skipped; the rest are imported. Not documented as always present.
     */
    unprocessed?: number[]
  }
  /** Tracking details Qualtrics returns for the import job; passed through unparsed. */
  tracking: object
  /** Job status when the import started, as reported by Qualtrics. */
  status: string
}

/** `result` of Get Transaction Contacts Import Status. */
export type ContactsImportStatusResponse = {
  /** 0–100. */
  percentComplete: number
  /** Contact counts so far. */
  contacts: {
    /** Contacts added, updated and failed. */
    count: {
      added: number
      updated: number
      failed: number
    }
  }
  /** Malformed addresses that were skipped, each as the address text. */
  invalidEmails?: string[]
  /** Transaction counts so far. */
  transactions: {
    /** Transactions created and failed. */
    count: {
      created: number
      failed: number
    }
  }
  /** Job status, as reported by Qualtrics. */
  status: string
  /**
   * Errors Qualtrics reports for the import, each as text or an object, passed
   * through as sent. Not documented as always present.
   */
  errors?: Array<string | Record<string, unknown>>
}

/** Final report of a contacts import, as returned by `importContacts`. */
export type ContactsImportSummaryResponse = ContactsImportStatusResponse & {
  /** Malformed addresses that were skipped; always present, empty when there were none. */
  invalidEmails: string[]
}

/**
 * Final report of {@link Connection.importContactsInBatches}: each batch's
 * summary, in order, and the totals across them.
 */
export type ContactsImportBatchesResponse = {
  /** The final report of each batch's import, in the order they ran. */
  imports: ContactsImportSummaryResponse[]
  /** Contact counts summed across every batch. */
  contacts: {
    /** Contacts added, updated and failed. */
    count: {
      added: number
      updated: number
      failed: number
    }
  }
  /** Transaction counts summed across every batch. */
  transactions: {
    /** Transactions created and failed. */
    count: {
      created: number
      failed: number
    }
  }
  /** Malformed addresses skipped by every batch, in batch order; empty when there were none. */
  invalidEmails: string[]
}

/**
 * A survey, as returned by {@link Connection.getSurvey}: the fields the
 * package checks or documents. Qualtrics returns more (questions, blocks,
 * flow, expiration and so on); pass your own type to `getSurvey<T>` to read
 * them.
 * @see https://api.qualtrics.com/73d7e07ec68b2-get-survey
 */
export type Survey = {
  /** Survey id, `'SV_…'`. */
  id: string
  /** The survey's name. */
  name: string
  /** Id of the user who owns the survey, `'UR_…'`. */
  ownerId?: string
  /** Id of the Qualtrics organization (brand) the survey belongs to. */
  organizationId?: string
  /** Whether the survey is active (accepting responses). */
  isActive?: boolean
  /** When the survey was created, as an ISO 8601 string. */
  creationDate?: string
  /** When the survey was last modified, as an ISO 8601 string. */
  lastModifiedDate?: string
}

/** Identity of the caller, as returned by `testConnection` (`/whoami`). */
export type WhoAmI = {
  /** `'UR_…'`. */
  userId: string
  /** Brand (organization) the caller belongs to. */
  brandId?: string
  /** The caller's Qualtrics username. */
  userName?: string
  /** `'UT_…'`. */
  accountType?: string
  /** The caller's first name. */
  firstName?: string
  /** The caller's last name. */
  lastName?: string
  /** The caller's email address. */
  email?: string
  /** Datacenter id of the caller's account, e.g. `'ca1'`. */
  datacenter?: string
}

/** Everything `distributeSurveys` created. */
export type DistributionResult = {
  /** The mailing list created in step 1. */
  mailingListId: string
  /** Final status of the contacts import (step 2). */
  import: ContactsImportSummaryResponse
  /** The distribution created in step 3. */
  distributionId: string
  /** The reminder distribution scheduled in step 4. */
  reminderId: string
}

/** Result of `exportResponsesWithProgress`: the decoded export and the completed progress record. */
export type ResponseExportResult = {
  /** The export's contents; see {@link ResponseExportData}. */
  data: ResponseExportData
  /** The final progress response, carrying `fileId` and, when requested, `continuationToken`. */
  progress: FileProgressResponse
}

/** Result of {@link Connection.exportResponsesFile}: the file as downloaded and the completed progress record. */
export type ResponseExportFileResult = {
  /**
   * The export file's bytes exactly as Qualtrics sent them: a zip archive
   * unless the export was started with `compress: false`.
   */
  file: Buffer
  /** The final progress response, carrying `fileId` and, when requested, `continuationToken`. */
  progress: FileProgressResponse
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

/**
 * Every action bound to one datacenter, as returned by `createQualtricsConnection`.
 * Each member resolves to a {@link Result} and never throws. The same actions
 * are exported as standalone factories (`getDistribution(options, context?)`)
 * for single use or tree-shaking.
 */
export type Connection = {
  // --- Authentication -----------------------------------------------------

  /**
   * Requests an OAuth 2.0 client-credentials bearer token and returns it.
   * Pass the same credentials as {@link ConnectionOptions.oauth} instead to
   * have the connection manage the token for you.
   * @see https://api.qualtrics.com/9398592961ced-o-auth-authentication-client-credentials
   */
  getBearerToken: Action<GetBearerTokenOptions, string>

  /**
   * Calls `/API/v3/whoami` to verify the credentials and resolves to the
   * caller's identity ({@link WhoAmI}).
   * @see https://api.qualtrics.com/dc58b844b8a14-who-am-i
   */
  testConnection: (options?: RequestOptions) => Promise<Result<WhoAmI>>

  // --- Contacts -----------------------------------------------------------

  /**
   * Imports contacts into a mailing list end to end: starts the import,
   * polls its status (once a second for up to five minutes unless `poll`
   * says otherwise) and returns the final status, which carries the
   * added/updated/failed contact counts, the transactions created and failed,
   * the invalid emails and any `errors` Qualtrics reports. Fails with `JOB_FAILED` if
   * Qualtrics reports the import failed and `POLL_EXHAUSTED` if it does not
   * finish in time.
   * @see https://api.qualtrics.com/1ac99fba8ca5b-contact-imports
   */
  importContacts: Action<ImportContactsOptions, ContactsImportSummaryResponse>

  /**
   * Imports any number of contacts as one Qualtrics import per batch of
   * `batchSize` (default 10 000, the most one import takes), run in order:
   * each batch is started and polled like {@link Connection.importContacts}
   * before the next starts. Resolves to each batch's final status in
   * `imports`, with the contact and transaction counts summed and every
   * batch's invalid emails. Each batch's `errors` stay on its entry in
   * `imports`. An empty `contacts` resolves to zero counts without a request.
   *
   * The first failed batch ends the run: its failure is returned with its
   * code, status and details unchanged and `batch n of m` in `error`, and
   * later batches are not started. Earlier batches stay imported in
   * Qualtrics: to finish, rerun with the contacts from the failed batch on.
   * A `batchSize` that is not an integer from 1 to 10 000 is refused before
   * any request with `INVALID_REQUEST`.
   * @see https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import
   */
  importContactsInBatches: Action<
    ImportContactsInBatchesOptions,
    ContactsImportBatchesResponse
  >

  /**
   * Step 1 of a contacts import: creates the transaction-contacts import and returns its id.
   * @see https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import
   */
  startContactsImport: Action<
    StartContactsImportOptions,
    StartContactsImportResponse
  >

  /**
   * Step 2 of a contacts import: reports `percentComplete`, `status`, the
   * added/updated/failed contact counts, the transactions created and failed,
   * the invalid emails and any `errors` Qualtrics reports.
   * @see https://api.qualtrics.com/c5d22705b1d45-get-transaction-contacts-import-status
   */
  getContactsImportStatus: Action<
    GetContactsImportStatusOptions,
    ContactsImportStatusResponse
  >

  // --- Mailing lists and messages ----------------------------------------

  /**
   * Creates a mailing list in a directory and returns its id.
   * @see https://api.qualtrics.com/3f633e4cea6cd-create-mailing-list
   */
  createMailingList: Action<CreateMailingListOptions, string>

  /**
   * Lists one page of a library's messages. Follow `nextPage` with
   * {@link Connection.getNextLibraryMessagesPage}, or use
   * {@link Connection.listAllLibraryMessages} / {@link Connection.iterateLibraryMessages}.
   * @see https://api.qualtrics.com/1d60a66b340fa-list-library-messages
   */
  listLibraryMessages: Action<
    ListLibraryMessagesOptions,
    PagedResponse<LibraryMessage>
  >

  /** Fetches the page a `listLibraryMessages` result's `nextPage` points at. */
  getNextLibraryMessagesPage: Action<
    GetNextPageOptions,
    PagedResponse<LibraryMessage>
  >

  /** Collects every page of library messages into one array; a failed page fails the call. */
  listAllLibraryMessages: Action<
    ListAllOptions<ListLibraryMessagesOptions>,
    LibraryMessage[]
  >

  /** Iterates library messages one page per request. See {@link PagedIterator}. */
  iterateLibraryMessages: PagedIterator<
    ListLibraryMessagesOptions,
    LibraryMessage
  >

  // --- Distributions ------------------------------------------------------

  /**
   * Distributes a survey end to end: creates a mailing list, imports the
   * contacts, creates the distribution and schedules a reminder. Resolves to
   * every id created and the import's final status. Each step's failure is
   * returned as-is.
   */
  distributeSurveys: Action<DistributionOptions, DistributionResult>

  /**
   * Creates a distribution and returns its id.
   * @see https://api.qualtrics.com/573e3f0a94888-create-distribution
   */
  createDistribution: Action<CreateDistributionOptions, string>

  /**
   * Schedules a reminder for a distribution and returns the reminder's
   * distribution id.
   * @see https://api.qualtrics.com/764630bb0633a-create-reminder-distribution
   */
  createReminder: Action<CreateReminderOptions, string>

  /**
   * Reads one distribution, including its send statistics.
   * @see https://api.qualtrics.com/f5b1d8775d803-get-distribution
   */
  getDistribution: Action<GetDistributionOptions, Distribution>

  /**
   * Lists one page of a survey's distributions in a date range. Follow
   * `nextPage` with {@link Connection.getNextDistributionsPage}, or use
   * {@link Connection.listAllDistributions} / {@link Connection.iterateDistributions}.
   * @see https://api.qualtrics.com/234bb6b16cf6d-list-distributions
   */
  listDistributions: Action<
    ListDistributionsOptions,
    PagedResponse<Distribution>
  >

  /** Fetches the page a `listDistributions` result's `nextPage` points at. */
  getNextDistributionsPage: Action<
    GetNextPageOptions,
    PagedResponse<Distribution>
  >

  /** Collects every page of distributions into one array; a failed page fails the call. */
  listAllDistributions: Action<
    ListAllOptions<ListDistributionsOptions>,
    Distribution[]
  >

  /** Iterates distributions one page per request. See {@link PagedIterator}. */
  iterateDistributions: PagedIterator<ListDistributionsOptions, Distribution>

  // --- Responses ----------------------------------------------------------

  /**
   * Exports survey responses end to end: starts the export, polls its
   * progress (once a second for up to five minutes unless `poll` says
   * otherwise) until `status` is `'complete'`, downloads the file and decodes it. Resolves to the
   * export's contents — a UTF-8 string for the text formats, a `Buffer` for
   * `spss` — whether or not Qualtrics compressed it. Fails with `JOB_FAILED` if
   * Qualtrics reports the export failed (the job's error code and message
   * are in `details`) and `POLL_EXHAUSTED` if it does not finish in time. Use
   * {@link Connection.exportResponsesFile} for the file as downloaded.
   * @see https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide
   */
  exportResponses: Action<ExportResponsesOptions, ResponseExportData>

  /**
   * Same workflow as {@link Connection.exportResponses}, resolving to the
   * decoded contents together with the final progress record, so the
   * `continuationToken` of an export started with `allowContinuation` (or a
   * previous token) can be kept for the next incremental export.
   * @example
   * const res = await connection.exportResponsesWithProgress({ surveyId, allowContinuation: true })
   * if (res.success) save(res.data.progress.continuationToken)
   */
  exportResponsesWithProgress: Action<
    ExportResponsesOptions,
    ResponseExportResult
  >

  /**
   * Same workflow as {@link Connection.exportResponses} without the decoding:
   * resolves to the file exactly as Qualtrics sent it (a zip archive unless
   * the export was started with `compress: false`) and the final progress
   * record. Use it to store the export untouched. Fails as `exportResponses`
   * does: `JOB_FAILED` with the job's error in `details`, `POLL_EXHAUSTED`,
   * `ABORTED` when `signal` aborts while waiting, and a failed step's own
   * failure as-is.
   * @see https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide
   */
  exportResponsesFile: Action<ExportResponsesOptions, ResponseExportFileResult>

  /**
   * Step 1 of a response export: starts it and returns the `progressId`.
   * @see https://api.qualtrics.com/6b00592b9c013-start-response-export
   */
  startResponseExport: Action<
    StartResponseExportOptions,
    StartResponseExportResponse
  >

  /**
   * Step 2 of a response export: reports `status`, `percentComplete` and,
   * once `status` is `'complete'`, the `fileId` to download. A `'failed'`
   * export carries the reason in `error`.
   * @see https://api.qualtrics.com/37e6a66f74ab4-get-response-export-progress
   */
  getResponseExportProgress: Action<
    GetResponseExportProgressOptions,
    FileProgressResponse
  >

  /**
   * Step 3 of a response export: downloads the file as raw bytes.
   * @see https://api.qualtrics.com/41296b6f2e828-get-response-export-file
   */
  getResponseExportFile: Action<GetResponseExportFileOptions, Buffer>

  // --- Surveys ------------------------------------------------------------

  /**
   * Reads one survey: its name, owner and status. `data` is the survey as
   * Qualtrics returns it, typed as {@link Survey} unless you pass your own
   * type (`getSurvey<MySurvey>(…)`) for the fields it leaves out, such as
   * questions and blocks. An unknown id is an `HTTP` failure with `status`
   * 404; a response without a string `id` and `name` is `PARSE`. Retried
   * under {@link ConnectionOptions.retry}.
   * @see https://api.qualtrics.com/73d7e07ec68b2-get-survey
   */
  getSurvey: <T = Survey>(options: GetSurveyOptions) => Promise<Result<T>>
}

/** Signature of `createQualtricsConnection`. */
export type ConnectionFactory = (options: ConnectionOptions) => Connection
