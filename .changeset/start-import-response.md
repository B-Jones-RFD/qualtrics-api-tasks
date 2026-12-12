---
'@b-jones-rfd/qualtrics-api-tasks': minor
---

Contact imports accept Qualtrics' real start response, and report failed transactions and import errors

- **`startContactsImport` accepts Qualtrics' start response.** 5.0.0 expected `contacts` to be an array, but Qualtrics sends an object, so every real import failed with `PARSE` after Qualtrics had started it, and `importContacts`, `importContactsInBatches` and `distributeSurveys` failed with it. `StartContactsImportResponse.contacts` is now typed `{ unprocessed?: number[] }`: the zero-based indexes of the contacts Qualtrics skipped.
- **`ContactsImportStatusResponse` gains `transactions.count.failed` and `errors`.** `getContactsImportStatus` and `importContacts` return them typed; `errors` is present when Qualtrics sends it, each entry text or an object.
- **Transaction counts are checked.** A Contacts Import Status body whose `transactions.count.created` or `.failed` is missing or not a number is now a `PARSE` failure naming the field, rather than a result that breaks its type.
- **`importContactsInBatches` sums `transactions.count.failed`** across batches, as it sums `created`. Each batch's `errors` stay on its entry in `imports`.
- **`Contact` and `TransactionMeta` document Qualtrics' skip rules**, and the HTTP 400 `TA_NO_VALID_CONTACTS_PROVIDED` when every contact is skipped.
- **`PARSE` messages name arrays.** A field that should be an object but is an array now reads `(got array)` instead of `(got object)`.
