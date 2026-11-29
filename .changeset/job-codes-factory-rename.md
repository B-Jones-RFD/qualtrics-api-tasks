---
'@b-jones-rfd/qualtrics-api-tasks': major
---

**4.0: failure codes for failed and unfinished jobs, `createQualtricsConnection`, stricter responses**

- **New `FailureCode` members `JOB_FAILED` and `POLL_EXHAUSTED`.** `importContacts`, `exportResponses`, `exportResponsesWithProgress` and `distributeSurveys` return `JOB_FAILED` when Qualtrics reports that a contact import or response export failed, and `POLL_EXHAUSTED` when the job has not finished after `poll.maxAttempts` checks.
- **New `createQualtricsConnection`.** It replaces `createConnection`, which still works but is deprecated and will be removed in 5.0.
- **Malformed responses are `PARSE` failures.** A 2xx body that is not valid JSON, or whose fields have the wrong types (for example a string `percentComplete`), now fails with `PARSE` and names the field. Before, it failed with `UNKNOWN`, or passed through as a success with bad data.
- **Aborts are always `ABORTED`.** Aborting with your own reason (`controller.abort(new Error('…'))`) gave `UNKNOWN`; it now gives `ABORTED`. An `AbortSignal.timeout()` reason still gives `TIMEOUT`.
- **One caller's abort no longer fails another's token request.** Concurrent callers still share one OAuth token request, but each stops waiting only on its own `signal`.
- **Clearer option errors.** Each `TypeError` from the connection factory now says what value it got. Credentials report only their type. `retry.retries`, `retry.baseDelayMs` and `retry.maxDelayMs` must be finite, so `retries: Infinity` is rejected instead of retrying forever.

**Breaking changes**

- Failed jobs return `JOB_FAILED` instead of `HTTP`, and unfinished polling returns `POLL_EXHAUSTED` instead of `TIMEOUT`. Update code that checks for `HTTP` or `TIMEOUT` from `importContacts`, `exportResponses`, `exportResponsesWithProgress` or `distributeSurveys`, and add the two cases to any `switch` over `FailureCode`.
- Responses that used to pass with wrong-typed fields now fail with `PARSE`. Nothing needs to change unless you relied on that data.
- `retry` options of `NaN` or `Infinity` now throw a `TypeError` when the connection is created. Use a finite number.
