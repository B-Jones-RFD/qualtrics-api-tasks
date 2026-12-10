---
'@b-jones-rfd/qualtrics-api-tasks': major
---

**5.0: calls are checked before anything is sent (`INVALID_REQUEST`), and the deprecated `createConnection` and `reminderMessageText` are removed**

- **New `FailureCode` member `INVALID_REQUEST`.** A call refused before any request resolves to it, with `error` naming the option. It is never retried.
- **Every action checks its options first.** Options that are not an object (`null` counts as none); a `timeout` that is not a positive integer of at most 2 147 483 647 ms; a `signal` that is not an `AbortSignal`; an empty or non-string `bearerToken`; a missing or empty required id (`surveyId`, `directoryId`, `mailingListId`, `importId`, `libraryId`, `messageId`, `distributionId`, `distributionMessageId`, `reminderMessageId`, `exportProgressId`, `fileId`, `nextPage`); and, for `getBearerToken`, a missing or empty `clientId`, `clientSecret` or `scope`. Messages about credentials give only the value's type.
- **Refused targets are `INVALID_REQUEST`.** A `nextPage` that is not a URL, is on another host or carries user info, and a request route that would leave the datacenter host, are refused before any request. A relative `nextPage` is resolved against the connection's URL and followed when it stays on the datacenter host.
- **`maxPages` is checked.** It must be a non-negative integer or `Infinity`; anything else is `INVALID_REQUEST`.
- **`importContactsInBatches` refuses a bad `batchSize` with `INVALID_REQUEST`.**
- **Waits longer than `setTimeout` allows are refused.** A per-call `timeout` or `poll.intervalMs` above 2 147 483 647 ms is `INVALID_REQUEST`; `createQualtricsConnection` throws a `TypeError` for a connection `timeout`, `retry.baseDelayMs` or `retry.maxDelayMs` above it, and for a connection `timeout` that is not a whole number.
- **Parse failures name their action.** Every `PARSE` failure's `error` now starts `Error in <action>:`.
- **`createConnection` and `DistributionOptions.reminderMessageText` are removed**, as announced in 4.0 and 4.1.

**Breaking changes**

- Add `INVALID_REQUEST` to any exhaustive `switch` over `FailureCode`.
- Calls with malformed options, a missing or empty required id or credential, a bad `batchSize`, or a foreign `nextPage` now resolve to `INVALID_REQUEST` without a request. Before, they rejected or threw (`null` options), reached Qualtrics and came back as `HTTP` or `AUTH` (missing ids or credentials), or were `UNKNOWN` (foreign `nextPage`, bad `batchSize`). Check `INVALID_REQUEST` where you checked those.
- A wait above 2 147 483 647 ms is refused: a per-call `timeout` or `poll.intervalMs` with `INVALID_REQUEST`, a connection `timeout`, `retry.baseDelayMs` or `retry.maxDelayMs` with a `TypeError`. Use a shorter one; a longer one fired after about 1 ms anyway.
- A connection `timeout` that is not a whole number of milliseconds (`1.5`) throws a `TypeError`. Round it.
- A `maxPages` that is not a non-negative integer or `Infinity` is `INVALID_REQUEST`; before, it was coerced. Pass a whole number.
- A relative `nextPage` is now followed when it resolves to the datacenter host; before, it was refused.
- Replace `createConnection` with `createQualtricsConnection`; the options and the connection are the same.
- Remove `reminderMessageText` from `distributeSurveys` options. It never had an effect: the reminder sends the library message `libraryId` + `reminderMessageId`.
