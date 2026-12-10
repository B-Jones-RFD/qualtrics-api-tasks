---
'@b-jones-rfd/qualtrics-api-tasks': minor
---

Survey lookup, raw exports, batched contact imports and retrying rate-limited writes

- **New `getSurvey`.** Reads one survey (`GET /surveys/{surveyId}`) and resolves to it, typed as `Survey` (`id`, `name`, owner and status) unless you pass your own type: `getSurvey<MySurvey>({ surveyId })`. An unknown id is an `HTTP` failure with `status` 404. It is retried under `retry` like other reads.
- **New `exportResponsesFile`.** Runs the export workflow (start, poll, download) like `exportResponses` but does not decode, and resolves to `{ file, progress }`: the file exactly as Qualtrics sent it (a zip unless `compress: false`) and the final progress record.
- **New `importContactsInBatches`.** Imports any number of contacts as one Qualtrics import per `batchSize` (default and maximum 10 000), run in order, and resolves to each batch's status with the counts summed and every invalid email. The first failed batch ends the run and is returned with `batch n of m` in `error`; later batches are not started.
- **New `retry.retryRateLimitedWrites`.** When `true`, `createMailingList`, `startContactsImport`, `startResponseExport`, `createDistribution` and `createReminder`, and the workflows built on them, are retried when Qualtrics answers HTTP 429, under the same backoff and `Retry-After` rules as reads. No other write failure is retried. Off by default, so writes behave as before unless you set it.
- **Aborting a workflow no longer waits out the polling interval.** Aborting `signal` while `importContacts` or an export workflow waits between status checks now ends it at once with `ABORTED`. Before, it waited for the interval and could report `POLL_EXHAUSTED`.
- **Invalid emails are always strings.** An import status that lists invalid emails as `{ email }` objects now gives the addresses as strings, as `invalidEmails: string[]` always promised.
- New exported types: `Survey`, `GetSurveyOptions`, `ResponseExportFileResult`, `ImportContactsInBatchesOptions` and `ContactsImportBatchesResponse`.
