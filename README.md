[![CI](https://github.com/B-Jones-RFD/qualtrics-api-tasks/actions/workflows/main.yml/badge.svg?branch=main)](https://github.com/B-Jones-RFD/qualtrics-api-tasks/actions/workflows/main.yml)
[![npm version](https://img.shields.io/npm/v/%40b-jones-rfd%2Fqualtrics-api-tasks?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/qualtrics-api-tasks)
[![npm unpacked size](https://img.shields.io/npm/unpacked-size/%40b-jones-rfd%2Fqualtrics-api-tasks?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/qualtrics-api-tasks)
[![node](https://img.shields.io/node/v/%40b-jones-rfd%2Fqualtrics-api-tasks?style=flat-square)](https://nodejs.org)
[![code style: prettier](https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=flat-square)](https://github.com/prettier/prettier)

# Qualtrics API Tasks

Typed, dependency-free helpers for common [Qualtrics API](https://api.qualtrics.com/) workflows from Node.js: response exports, contact imports, mailing lists and survey distributions. Every action returns a `Result` and never throws. Built for my own projects — use at your own risk.

## Requirements

- **Node.js 22.12 or later.** The package is ESM only; from 22.12, CommonJS projects can `require()` it too.
- **TypeScript (optional):** any release from the last two years.
- **Qualtrics API v3**, with an [API token](https://api.qualtrics.com/2b4ffbd8af74e-api-key-authentication) or [OAuth client credentials](https://api.qualtrics.com/9398592961ced-o-auth-authentication-client-credentials) and your datacenter id (e.g. `ca1`). Other Qualtrics APIs are not covered.
- Nothing else. There are no runtime dependencies.

## Installation

```sh
npm i @b-jones-rfd/qualtrics-api-tasks
# or
pnpm add @b-jones-rfd/qualtrics-api-tasks
# or
yarn add @b-jones-rfd/qualtrics-api-tasks
```

## Quick start

```ts
import { createQualtricsConnection } from '@b-jones-rfd/qualtrics-api-tasks'

const connection = createQualtricsConnection({
  datacenterId: 'ca1',
  oauth: {
    clientId: process.env.QUALTRICS_CLIENT_ID!,
    clientSecret: process.env.QUALTRICS_CLIENT_SECRET!,
    scope: 'read:survey_responses',
  },
  retry: { retries: 2 },
})

const res = await connection.exportResponses({
  surveyId: 'SV_abc123',
  startDate: new Date('2026-01-01'),
  endDate: new Date(),
  format: 'csv',
})

if (res.success)
  console.log(res.data) // the CSV text
else console.error(res.code, res.error)
```

## Usage

### Connection

`createQualtricsConnection(options)` binds every action to one datacenter and set of credentials. It performs no I/O; it validates `options` and throws a `TypeError` for an obvious misconfiguration (empty or URL-shaped `datacenterId`, a `timeout` that is not a positive integer or is above 2 147 483 647 ms, a `retry` delay above it, incomplete `oauth`). Everything after that returns a `Result`.

```ts
import {
  createQualtricsConnection,
  type Connection,
} from '@b-jones-rfd/qualtrics-api-tasks'

const connection: Connection = createQualtricsConnection({
  datacenterId: 'ca1',
  apiToken: process.env.QUALTRICS_API_TOKEN,
  timeout: 20_000, // per-request default, ms (30 000 if omitted)
})
```

| Option         | Type           | Required | Default | Description                                                               |
| -------------- | -------------- | -------- | ------- | ------------------------------------------------------------------------- |
| `datacenterId` | `string`       | Yes      |         | Datacenter id, e.g. `'ca1'`                                               |
| `apiToken`     | `string`       | No       |         | API token, sent as `X-API-TOKEN`                                          |
| `oauth`        | `OAuthOptions` | No       |         | Client credentials for a managed bearer token                             |
| `timeout`      | `number`       | No       | `30000` | Per-request timeout, ms                                                   |
| `retry`        | `RetryOptions` | No       |         | Retry transient read failures, and opt in to retrying rate-limited writes |

### Standalone actions

Every action is also exported as a factory for single use or smaller imports. Call it with the same `ConnectionOptions` to get the action.

```ts
import { testConnection } from '@b-jones-rfd/qualtrics-api-tasks'

const check = testConnection(connectionOptions)
const res = await check()
```

Standalone actions that need a managed OAuth token each fetch their own unless you pass a shared context — see [Managed OAuth](#managed-oauth).

### Results

Every action resolves to `Result<T> = Success<T> | Failure`. Narrow on `success`:

```ts
const res = await connection.getDistribution({ distributionId, surveyId })
if (res.success) {
  res.data.stats.sent // Distribution
} else {
  res.code // 'HTTP' | 'AUTH' | 'TIMEOUT' | 'ABORTED' | 'NETWORK' | 'PARSE' | 'JOB_FAILED' | 'POLL_EXHAUSTED' | 'INVALID_REQUEST' | 'UNKNOWN'
  res.error // "Error in getDistribution: HTTP 404: ..."
}
```

#### Failure

Actions never throw. A failure carries a human-readable `error` (prefixed with the action name, for logs) and a `code` to branch on. `status` and `details` are present when Qualtrics answered with an error body; `retryAfterMs` is parsed from a `Retry-After` header on 429/503 responses.

```ts
type Failure = {
  success: false
  error: string
  code: FailureCode
  status?: number
  details?: { errorCode?: string; errorMessage?: string; requestId?: string }
  retryAfterMs?: number
}
```

| Code              | Meaning                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HTTP`            | Qualtrics answered with a non-2xx status other than 401/403. See `status` and `details`.                                                                                                                                                                                                                                                        |
| `AUTH`            | 401 or 403: bad or expired token, or insufficient permissions.                                                                                                                                                                                                                                                                                  |
| `TIMEOUT`         | The request did not complete within `timeout`.                                                                                                                                                                                                                                                                                                  |
| `ABORTED`         | The request was cancelled through `signal`.                                                                                                                                                                                                                                                                                                     |
| `NETWORK`         | DNS, connection or TLS failure before a response arrived.                                                                                                                                                                                                                                                                                       |
| `PARSE`           | Qualtrics answered 2xx but the body was not in the expected shape.                                                                                                                                                                                                                                                                              |
| `JOB_FAILED`      | A Qualtrics job (contact import, response export) reported a failed status. `details` carries the job's error code and message when Qualtrics sent them.                                                                                                                                                                                        |
| `POLL_EXHAUSTED`  | The job had not finished after `poll.maxAttempts` progress checks.                                                                                                                                                                                                                                                                              |
| `INVALID_REQUEST` | The call was refused before anything was sent: options that are not an object, a bad `timeout`, `signal` or `bearerToken`, a missing or empty required id (`surveyId`, `directoryId`, …) or OAuth credential, a `batchSize`, `maxPages` or wait out of range, or a `nextPage` on another host. It is the caller's mistake and is never retried. |
| `UNKNOWN`         | Anything else.                                                                                                                                                                                                                                                                                                                                  |

```ts
const res = await connection.exportResponses(options)
if (!res.success) {
  if (res.code === 'AUTH') await refreshToken()
  else if (res.code === 'HTTP' && res.status === 429)
    await wait(res.retryAfterMs)
  else console.error(res.error, res.details?.requestId)
}
```

### Authentication

Three ways to authenticate, resolved per request in this order:

1. `bearerToken` passed to the action — always wins.
2. The managed token from `ConnectionOptions.oauth`.
3. `ConnectionOptions.apiToken`.

`getBearerToken` is available if you want to obtain an OAuth token yourself and pass it per call.

### Managed OAuth

Pass your OAuth client credentials as `oauth` and the connection manages the bearer token for you: it is requested on first use, shared between concurrent calls, refreshed a minute before it expires, and re-requested once if Qualtrics answers 401. Nothing is sent until the first action runs.

```ts
const connection = createQualtricsConnection({
  datacenterId: 'ca1',
  oauth: {
    clientId: process.env.QUALTRICS_CLIENT_ID!,
    clientSecret: process.env.QUALTRICS_CLIENT_SECRET!,
    scope: 'read:surveys read:survey_responses',
  },
})

const res = await connection.testConnection() // token fetched here
```

A `bearerToken` passed to an action always bypasses the managed token. Standalone factory actions each keep their own token; to share one between them, pass a context as the second argument:

```ts
import {
  createConnectionContext,
  getDistribution,
  listDistributions,
} from '@b-jones-rfd/qualtrics-api-tasks'

const context = createConnectionContext(connectionOptions)
const getOne = getDistribution(connectionOptions, context)
const listAll = listDistributions(connectionOptions, context)
```

If the token cannot be obtained, the action fails with the token request's `code` (usually `AUTH`) and an `error` beginning `Error in <action>: could not obtain a bearer token:`.

### Retrying transient failures

Set `retry` to retry read actions that fail with `NETWORK`, `TIMEOUT`, or HTTP 429/502/503/504. The OAuth token request (`getBearerToken` and the managed token) counts as a read and is retried too.

Writes (`createMailingList`, `startContactsImport`, `startResponseExport`, `createDistribution`, `createReminder`) are not retried unless you set `retryRateLimitedWrites: true`, and then only when Qualtrics answers HTTP 429 (too many requests). A 429 means Qualtrics refused the request before processing it, so sending it again cannot create a duplicate. Any other write failure is returned at once, whatever `retryOn` says: the write may already have been processed. The workflows (`importContacts`, `importContactsInBatches`, `distributeSurveys` and the three export workflows) retry each step the same way, so a 429 resends only the step that was refused.

```ts
type RetryOptions = {
  retries?: number // after the first attempt; default 2
  baseDelayMs?: number // default 200
  maxDelayMs?: number // default 5000
  retryOn?: (failure: Failure, attempt: number) => boolean // reads only; default isTransientFailure
  retryRateLimitedWrites?: boolean // also retry writes refused with HTTP 429; default false
}
```

```ts
const connection = createQualtricsConnection({
  datacenterId: 'ca1',
  apiToken: process.env.QUALTRICS_API_TOKEN,
  retry: { retries: 3, maxDelayMs: 30_000, retryRateLimitedWrites: true },
})
```

Delays use exponential backoff with full jitter. When Qualtrics sends `Retry-After` (its rate limiter does on 429), that wait is used instead; if it exceeds `maxDelayMs` the failure is returned immediately with `retryAfterMs` set. An aborted `signal` ends retrying.

### Request options

Every action accepts these alongside its own parameters:

```ts
type RequestOptions = {
  bearerToken?: string // overrides the connection's auth for this call
  timeout?: number // ms; overrides the connection default
  signal?: AbortSignal // cancel; the action fails with code 'ABORTED'
}
```

```ts
const controller = new AbortController()
setTimeout(() => controller.abort(), 60_000)
const res = await connection.exportResponses({
  ...options,
  signal: controller.signal,
})
```

`timeout` must be a positive integer of at most 2 147 483 647 ms (the longest wait `setTimeout` honours), `signal` an `AbortSignal` and `bearerToken` a non-empty string; anything else is refused with `INVALID_REQUEST` before a request is sent, as are options that are not an object and a missing or empty required id. `null` options count as none, so an action with required ids is refused naming the first one missing.

The workflows (`exportResponses`, `exportResponsesWithProgress`, `exportResponsesFile`, `importContacts`, `importContactsInBatches`, `distributeSurveys`) pass these on to every step they run. Aborting `signal` while a workflow waits between status checks ends it at once with `ABORTED`.

### Paging

`listDistributions` and `listLibraryMessages` return one page with a `nextPage` URL. Three helpers follow it for you:

```ts
// Everything in one array (a failed page fails the call)
const all = await connection.listAllDistributions({
  surveyId,
  sendStartDate,
  sendEndDate,
})

// One page per request
for await (const page of connection.iterateDistributions({
  surveyId,
  sendStartDate,
  sendEndDate,
  maxPages: 10,
})) {
  if (!page.success) break
  console.log(page.data.elements.length)
}

// Manually
const first = await connection.listDistributions({
  surveyId,
  sendStartDate,
  sendEndDate,
})
if (first.success && first.data.nextPage) {
  const second = await connection.getNextDistributionsPage({
    nextPage: first.data.nextPage,
  })
}
```

`getNext*Page` resolves a relative `nextPage` against the connection's URL, then follows it only if it is an https link on the connection's own datacenter host, without user info; any other `nextPage` is refused with `INVALID_REQUEST` before a request is sent. `maxPages` must be a non-negative integer or `Infinity` (the default); `0` yields nothing.

### Response exports

`exportResponses` runs the whole [export workflow](https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide) — start, poll once a second for up to five minutes, download — and returns the decoded contents: a string for `csv`/`tsv`/`json`/`ndjson`/`xml`, a `Buffer` for `spss`. If Qualtrics reports the export failed the result is a `JOB_FAILED` failure; if it does not finish within `poll.maxAttempts` checks, `POLL_EXHAUSTED`.

`exportResponsesWithProgress` runs the same workflow and resolves to `{ data, progress }`, where `progress` is the final progress record. Use it for incremental exports: start with `allowContinuation: true`, keep `progress.continuationToken`, and pass it as `continuationToken` next time to receive only the responses recorded (or, with `sortByLastModifiedDate`, modified) since.

```ts
const first = await connection.exportResponsesWithProgress({
  surveyId,
  format: 'json',
  allowContinuation: true,
})
if (first.success) saveToken(first.data.progress.continuationToken)
```

`exportResponsesFile` runs the same workflow without decoding and resolves to `{ file, progress }`: `file` is the `Buffer` exactly as Qualtrics sent it, a zip archive unless you pass `compress: false`. Use it to store the export untouched; decode it later, if you want, with the exported `decodeResponseExport(file, format)`.

```ts
const res = await connection.exportResponsesFile({ surveyId, format: 'csv' })
if (res.success) await writeFile('responses.zip', res.data.file)
```

The export workflows, `importContacts`, `importContactsInBatches` and `distributeSurveys` accept `poll: { intervalMs, maxAttempts }` to change the one-second / five-minute polling defaults for that call. An `intervalMs` above 2 147 483 647 ms is refused with `INVALID_REQUEST`.

To run the steps yourself, use `startResponseExport`, `getResponseExportProgress` and `getResponseExportFile`.

### Contact imports

`importContacts` runs one Qualtrics [transaction-contacts import](https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import) — start, then poll until it completes — and resolves to its final status: added, updated and failed counts, transactions created and failed, the invalid emails that were skipped, and any `errors` Qualtrics reports. One import takes at most 10 000 contacts and 5 MB.

`importContactsInBatches` takes any number of contacts and runs one import per batch of `batchSize` (default 10 000), in order, each finishing before the next starts. It resolves to each batch's status in `imports`, with the counts summed and every batch's invalid emails. Each batch's `errors` stay on its entry in `imports`. Lower `batchSize` when 10 000 of your contacts would pass 5 MB. A `batchSize` that is not an integer from 1 to 10 000 is refused with `INVALID_REQUEST` before any request.

```ts
const res = await connection.importContactsInBatches({
  directoryId,
  mailingListId,
  contacts, // e.g. 12 000 contacts: three imports of 5 000, 5 000 and 2 000
  batchSize: 5000,
})
if (res.success) console.log(res.data.contacts.count.added)
else console.error(res.error) // "Error in importContactsInBatches: batch 2 of 3: …"
```

The first failed batch ends the run. Its failure is returned with its code, status and details, and `batch n of m` in `error`; later batches are not started. Earlier batches stay imported in Qualtrics, so to finish the job, rerun with the contacts from the failed batch's first one (index `(n - 1) * batchSize`) onward.

### Surveys

`getSurvey` reads one survey: its name, owner and status, typed as `Survey`. Qualtrics returns more (questions, blocks, flow); pass your own type to read it. An unknown id is an `HTTP` failure with `status` 404.

```ts
const res = await connection.getSurvey({ surveyId })
if (res.success) console.log(res.data.name)
else if (res.code === 'HTTP' && res.status === 404)
  console.log('No such survey')

type SurveyWithQuestions = Survey & { questions: Record<string, unknown> }
const full = await connection.getSurvey<SurveyWithQuestions>({ surveyId })
```

## API

Full generated reference:
**[b-jones-rfd.github.io/qualtrics-api-tasks](https://b-jones-rfd.github.io/qualtrics-api-tasks/)**.

Each action is a method on the connection and a standalone factory of the same name. Required options leave out the [request options](#request-options) every action accepts; `data` is the type of `res.data` on success.

### Authentication

| Action           | Required options                    | `data`   |
| ---------------- | ----------------------------------- | -------- |
| `getBearerToken` | `clientId`, `clientSecret`, `scope` | `string` |

### Contacts

| Action                    | Required options                           | `data`                          |
| ------------------------- | ------------------------------------------ | ------------------------------- |
| `importContacts`          | `directoryId`, `mailingListId`, `contacts` | `ContactsImportSummaryResponse` |
| `importContactsInBatches` | `directoryId`, `mailingListId`, `contacts` | `ContactsImportBatchesResponse` |
| `startContactsImport`     | `directoryId`, `mailingListId`, `contacts` | `StartContactsImportResponse`   |
| `getContactsImportStatus` | `directoryId`, `importId`, `mailingListId` | `ContactsImportStatusResponse`  |

### Distributions

| Action                     | Required options                                                                                                                                                                                                                                             | `data`                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `distributeSurveys`        | `directoryId`, `mailingListName`, `contacts`, `libraryId`, `distributionMessageId`, `reminderMessageId`, `fromEmail`, `fromName`, `distributionSubject`, `reminderSubject`, `surveyId`, `expirationDate`, `type`, `distributionSendDate`, `reminderSendDate` | `DistributionResult`                                    |
| `createDistribution`       | `libraryId`, `messageId`, `fromEmail`, `fromName`, `subject`, `surveyId`, `expirationDate`, `type`, `sendDate`                                                                                                                                               | `string` (the distribution id)                          |
| `createReminder`           | `distributionId`, `libraryId`, `messageId`, `fromEmail`, `fromName`, `subject`, `sendDate`                                                                                                                                                                   | `string` (the reminder id)                              |
| `getDistribution`          | `distributionId`, `surveyId`                                                                                                                                                                                                                                 | `Distribution`                                          |
| `listDistributions`        | `surveyId`                                                                                                                                                                                                                                                   | `PagedResponse<Distribution>`                           |
| `getNextDistributionsPage` | `nextPage`                                                                                                                                                                                                                                                   | `PagedResponse<Distribution>`                           |
| `listAllDistributions`     | `surveyId`                                                                                                                                                                                                                                                   | `Distribution[]`                                        |
| `iterateDistributions`     | `surveyId`                                                                                                                                                                                                                                                   | async iterator of `Result<PagedResponse<Distribution>>` |

### Responses

| Action                        | Required options               | `data`                        |
| ----------------------------- | ------------------------------ | ----------------------------- |
| `exportResponses`             | `surveyId`                     | `ResponseExportData`          |
| `exportResponsesWithProgress` | `surveyId`                     | `ResponseExportResult`        |
| `exportResponsesFile`         | `surveyId`                     | `ResponseExportFileResult`    |
| `startResponseExport`         | `surveyId`                     | `StartResponseExportResponse` |
| `getResponseExportProgress`   | `surveyId`, `exportProgressId` | `FileProgressResponse`        |
| `getResponseExportFile`       | `surveyId`, `fileId`           | `Buffer`                      |

### Surveys

| Action      | Required options | `data`                                |
| ----------- | ---------------- | ------------------------------------- |
| `getSurvey` | `surveyId`       | `Survey`, or the type you pass as `T` |

### Mailing lists

| Action              | Required options      | `data`                         |
| ------------------- | --------------------- | ------------------------------ |
| `createMailingList` | `directoryId`, `name` | `string` (the mailing list id) |

### Messages

| Action                       | Required options | `data`                                                    |
| ---------------------------- | ---------------- | --------------------------------------------------------- |
| `listLibraryMessages`        | `libraryId`      | `PagedResponse<LibraryMessage>`                           |
| `getNextLibraryMessagesPage` | `nextPage`       | `PagedResponse<LibraryMessage>`                           |
| `listAllLibraryMessages`     | `libraryId`      | `LibraryMessage[]`                                        |
| `iterateLibraryMessages`     | `libraryId`      | async iterator of `Result<PagedResponse<LibraryMessage>>` |

### Utilities

| Action           | Required options | `data`   |
| ---------------- | ---------------- | -------- |
| `testConnection` | none             | `WhoAmI` |

### Low-level helpers

Exported for callers who compose their own workflows; everything else in `src` is private.

| Export                                   | Purpose                                                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `createConnectionContext(options)`       | One managed-token cache to share between standalone actions ([Managed OAuth](#managed-oauth)).                  |
| `withRetry(retry, signal, attempt)`      | The retry loop the read actions use; wrap your own read `() => Promise<Result<T>>` in it.                       |
| `isTransientFailure(failure)`            | Default `retryOn` predicate: `NETWORK`, `TIMEOUT`, HTTP 429/502/503/504.                                        |
| `decodeResponseExport(file, format)`     | Unzips and decodes a downloaded export ([Response exports](#response-exports)).                                 |
| `readZip(buffer)`                        | Minimal zip reader (`Result<ZipEntry[]>`) used by `decodeResponseExport`.                                       |
| `QualtricsApiError`, `ManagedTokenError` | Error classes thrown inside the transport; exposed so `details` shapes can be reused. Actions never throw them. |

## Migrating to 5.0

- **New `FailureCode` member `INVALID_REQUEST`.** A `switch` over `FailureCode` needs the new case. It means the call was refused before anything was sent, so nothing reached Qualtrics.
- **Malformed calls are refused before any request.** Each of these now resolves to an `INVALID_REQUEST` failure naming the option, without a request:
  - Options that are not an object, and `null` options for an action with required ids (refused naming the first missing id). Before, the call rejected, or for `testConnection` and `getNext*Page` threw.
  - A `timeout` that is not a positive integer, a `signal` that is not an `AbortSignal`, or an empty or non-string `bearerToken`. Before, they reached the transport as given.
  - A missing or empty required id (`surveyId`, `directoryId`, `mailingListId`, `libraryId`, `messageId`, `distributionId`, …), or a missing or empty `clientId`, `clientSecret` or `scope` for `getBearerToken`. Before, Qualtrics answered with an `HTTP` or `AUTH` failure. Messages about credentials name only the value's type, never the value.
  - A `nextPage` that is not a URL, is on another host or carries user info, and a request route that would leave the datacenter host. Before, these were `UNKNOWN`. A relative `nextPage` is now resolved against the connection's URL and followed when it stays on the datacenter host; before, it was refused.
  - A `maxPages` that is not a non-negative integer or `Infinity`. Before, it was coerced (a negative number yielded nothing).
  - A `batchSize` outside 1–10 000 for `importContactsInBatches`. Before, `UNKNOWN`.

  Code that checked for `UNKNOWN` or `HTTP` 400 in these cases should check `INVALID_REQUEST`, and code that caught a rejected promise for `null` options can read the failure instead.

- **Waits are capped at 2 147 483 647 ms**, the longest wait `setTimeout` honours; a longer one fired after about 1 ms. A per-call `timeout` or `poll.intervalMs` above it is `INVALID_REQUEST`. `createQualtricsConnection` throws a `TypeError` for a connection `timeout`, `retry.baseDelayMs` or `retry.maxDelayMs` above it.
- **The connection `timeout` must be a whole number of milliseconds.** `createQualtricsConnection` throws a `TypeError` for a fraction such as `1.5`, as the per-call `timeout` already required.
- **`createConnection` is removed.** Use `createQualtricsConnection` (same options, same connection).
- **`DistributionOptions.reminderMessageText` is removed.** It never had an effect: a reminder sends the library message `libraryId` + `reminderMessageId`. Delete the option.
- **Parse failures name their action.** A `PARSE` failure's `error` now starts `Error in <action>:` for every action, as other failures already did. Nothing to change if you branch on `code`.

## Migrating to 4.0

- **Failed jobs and exhausted polling have their own codes.** `importContacts`, `exportResponses`, `exportResponsesWithProgress` and `distributeSurveys` (through its import step) return `JOB_FAILED` where they returned `HTTP` for a failed job, and `POLL_EXHAUSTED` where they returned `TIMEOUT` for running out of `poll.maxAttempts`. A `switch` over `FailureCode` needs the two new cases.
- **`createConnection` is now `createQualtricsConnection`.** The old name still works and is deprecated; it will be removed in 5.0.

## Migrating to 3.0

- **Node.js 22.12 or later is required.** Node.js 20 and Node.js 22 before 22.12 are no longer supported.
- **The package is ESM only.** `import` works as before. A CommonJS project can keep using `require('@b-jones-rfd/qualtrics-api-tasks')` on Node.js 22.12 or later, where Node loads ES modules from `require()`. Tooling that read the `require` condition or the `module` field now gets the ES module.
- **The API is unchanged.** Every export, option and result type is the same as in 2.0.

## Migrating to 2.0

- **`distributeSurveys` resolves to `DistributionResult`** (`{ mailingListId, import, distributionId, reminderId }`) instead of the reminder's id. Replace `res.data` with `res.data.reminderId`.
- **`testConnection` resolves to the `whoami` payload** (`WhoAmI`, with `userId` etc.) instead of the string `'Connection successful'`. Check `res.success`, not `res.data`.
- **`getContactsImportSummary` is removed** — Qualtrics deprecated the endpoint. `getContactsImportStatus` returns the same fields, and `importContacts` already uses it. `GetContactsImportSummaryOptions` is gone; `ContactsImportSummaryResponse` remains as the return type of `importContacts`.
- **`exportResponseData` is removed.** Use `exportResponses` (same options, same result).
- **Internal helpers are no longer exported:** `toFailure`, `validateConnectionOptions`, `parseQualtricsError`, `parseRetryAfter`. `createQualtricsConnection` still validates its options and throws `TypeError`. See [Low-level helpers](#low-level-helpers) for what remains public.

## Migrating to 1.0

- **`exportResponses` returns the decoded export** (`string` for text formats, `Buffer` for `spss`) instead of the raw downloaded file. If you were unzipping the result yourself, remove that step. For the raw bytes use `getResponseExportFile`. `exportResponseData` (added in 0.7) was an alias until 2.0.
- **`testConnection(bearerToken: string)` is gone.** Call `testConnection({ bearerToken })` or just `testConnection()`.

Everything added during 0.x — structured `Failure` with `code`, `RequestOptions` (`signal`/`timeout`/`bearerToken`), managed OAuth (`oauth`), `retry`, the paging helpers, named option types — is unchanged. If you are coming from 0.3 or earlier, note that `Failure` gained a required `code` property in 0.5; branch on it instead of matching `error` text.

## Contributing

This is a personal project maintained for my own work and is not accepting contributions. Bug reports via [issues](https://github.com/B-Jones-RFD/qualtrics-api-tasks/issues) are welcome; security problems go through [private reporting](SECURITY.md).

## Versioning

[SemVer](https://semver.org/). See the [CHANGELOG](CHANGELOG.md) for release notes and breaking changes.

## License

[MIT](LICENSE)
