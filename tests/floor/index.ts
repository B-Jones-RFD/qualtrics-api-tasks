/**
 * Type-checks the built package as a caller on the oldest supported TypeScript
 * would see it (pnpm run check:types-floor, after pnpm run build). Use every
 * export at least once, so each published declaration is checked.
 */
import * as pkg from '@b-jones-rfd/qualtrics-api-tasks'

/** Narrows a result on `success`, then switches on every `code`. */
function describe(result: pkg.Result<unknown>): string {
  if (result.success) return 'ok'
  const failure: pkg.Failure = result
  const code: pkg.FailureCode = failure.code
  const details: pkg.QualtricsError | undefined = failure.details
  switch (code) {
    case 'HTTP':
    case 'AUTH':
      return `${code} ${failure.status ?? ''} ${details?.errorCode ?? ''} ${failure.retryAfterMs ?? ''}`
    case 'TIMEOUT':
    case 'ABORTED':
    case 'NETWORK':
    case 'PARSE':
    case 'JOB_FAILED':
    case 'POLL_EXHAUSTED':
    case 'UNKNOWN':
      return `${code}: ${failure.error}`
    default: {
      const unreachable: never = code
      return unreachable
    }
  }
}

/** Never invoked: this file is only type-checked, so no request is made. */
export async function floor(): Promise<string[]> {
  const results: pkg.Result<unknown>[] = []

  // --- Connection ---------------------------------------------------------

  const oauth: pkg.OAuthOptions = {
    clientId: process.env.QUALTRICS_CLIENT_ID ?? '',
    clientSecret: process.env.QUALTRICS_CLIENT_SECRET ?? '',
    scope: 'manage:all',
  }
  const retry: pkg.RetryOptions = {
    retries: 2,
    baseDelayMs: 100,
    maxDelayMs: 1000,
    retryOn: (failure: pkg.Failure, attempt: number) =>
      attempt < 3 && pkg.isTransientFailure(failure),
    retryRateLimitedWrites: true,
  }
  const options: pkg.ConnectionOptions = {
    datacenterId: process.env.QUALTRICS_DATACENTER_ID ?? 'ca1',
    apiToken: process.env.QUALTRICS_API_TOKEN,
    oauth,
    timeout: 30_000,
    retry,
  }
  const context: pkg.ConnectionContext = pkg.createConnectionContext(options)
  const tokens: pkg.TokenCache = context.tokens
  results.push(await tokens.get({ timeout: 1000 }))
  tokens.invalidate()

  const factory: pkg.ConnectionFactory = pkg.createQualtricsConnection
  const deprecatedFactory: pkg.ConnectionFactory = pkg.createConnection
  results.push(await deprecatedFactory(options).testConnection())
  const connection: pkg.Connection = factory(options)

  const request: pkg.RequestOptions = {
    bearerToken: process.env.QUALTRICS_BEARER_TOKEN,
    timeout: 10_000,
    signal: AbortSignal.timeout(10_000),
  }
  const poll: pkg.PollOptions = { intervalMs: 1000, maxAttempts: 10 }

  // --- Authentication -----------------------------------------------------

  const bearerOptions: pkg.GetBearerTokenOptions = { ...oauth, timeout: 1000 }
  const bearer: pkg.Result<string> =
    await pkg.getBearerToken(options)(bearerOptions)
  results.push(bearer)
  const bearerResponse: pkg.BearerTokenResponse = {
    accessToken: bearer.success ? bearer.data : '',
    expiresIn: 3600,
  }
  const whoami: pkg.Result<pkg.WhoAmI> = await pkg.testConnection(
    options,
    context
  )(request)
  results.push(whoami)
  if (whoami.success) {
    const me: pkg.WhoAmI = whoami.data
    results.push({ success: true, data: me.userId })
  }

  // --- Contacts -----------------------------------------------------------

  const directoryId = 'POOL_1'
  const mailingListId = 'CG_1'
  const embedded: pkg.EmbeddedDataValue = 'value'
  const contact: pkg.Contact = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    embeddedData: { key: embedded, count: 1 },
    transactionData: { flag: true },
  }
  const transactionMeta: pkg.TransactionMeta = {
    fields: ['flag'],
    batchId: 'BT_1',
  }
  const startImportOptions: pkg.StartContactsImportOptions = {
    ...request,
    directoryId,
    mailingListId,
    contacts: [contact],
    transactionMeta,
  }
  const started: pkg.Result<pkg.StartContactsImportResponse> =
    await pkg.startContactsImport(options, context)(startImportOptions)
  results.push(started)
  const statusOptions: pkg.GetContactsImportStatusOptions = {
    ...request,
    directoryId,
    mailingListId,
    importId: started.success ? started.data.id : '',
  }
  const status: pkg.Result<pkg.ContactsImportStatusResponse> =
    await pkg.getContactsImportStatus(options, context)(statusOptions)
  results.push(status)
  const importOptions: pkg.ImportContactsOptions = {
    ...startImportOptions,
    poll,
  }
  const imported: pkg.Result<pkg.ContactsImportSummaryResponse> =
    await pkg.importContacts(options)(importOptions)
  results.push(imported)
  const batchOptions: pkg.ImportContactsInBatchesOptions = {
    ...importOptions,
    batchSize: 5000,
  }
  const batched: pkg.Result<pkg.ContactsImportBatchesResponse> =
    await pkg.importContactsInBatches(options, context)(batchOptions)
  results.push(batched)
  if (batched.success) {
    const summaries: pkg.ContactsImportSummaryResponse[] = batched.data.imports
    const added: number = batched.data.contacts.count.added
    const invalid: string[] = batched.data.invalidEmails
    results.push({ success: true, data: [summaries.length, added, invalid] })
  }
  results.push(await connection.importContactsInBatches(batchOptions))

  // --- Mailing lists and messages ----------------------------------------

  const libraryId = 'UR_1'
  const mailingListOptions: pkg.CreateMailingListOptions = {
    ...request,
    directoryId,
    name: 'Floor list',
    ownerId: libraryId,
    prioritizeListMetadata: true,
  }
  const createList: pkg.ActionFactory<pkg.CreateMailingListOptions, string> =
    pkg.createMailingList
  results.push(await createList(options, context)(mailingListOptions))

  const messagesOptions: pkg.ListLibraryMessagesOptions = {
    ...request,
    libraryId,
    category: 'invite',
    offset: 0,
  }
  const messages: pkg.Result<pkg.PagedResponse<pkg.LibraryMessage>> =
    await pkg.listLibraryMessages(options, context)(messagesOptions)
  results.push(messages)
  if (messages.success && messages.data.nextPage !== null) {
    const nextOptions: pkg.GetNextPageOptions = {
      ...request,
      nextPage: messages.data.nextPage,
    }
    results.push(
      await pkg.getNextLibraryMessagesPage(options, context)(nextOptions)
    )
  }
  const allMessagesOptions: pkg.ListAllOptions<pkg.ListLibraryMessagesOptions> =
    { ...messagesOptions, maxPages: 5 }
  const allMessages: pkg.Result<pkg.LibraryMessage[]> =
    await pkg.listAllLibraryMessages(options, context)(allMessagesOptions)
  results.push(allMessages)
  const messagePages: pkg.PagedIterator<
    pkg.ListLibraryMessagesOptions,
    pkg.LibraryMessage
  > = pkg.iterateLibraryMessages(options, context)
  for await (const page of messagePages(allMessagesOptions)) results.push(page)

  // --- Distributions ------------------------------------------------------

  const surveyId = 'SV_1'
  const fromEmail = 'noreply@example.com'
  const fromName = 'Floor'
  const linkType: pkg.SurveyLinkType = 'Individual'
  const createDistributionOptions: pkg.CreateDistributionOptions = {
    ...request,
    libraryId,
    messageId: 'MS_1',
    mailingListId,
    fromEmail,
    fromName,
    subject: 'Invitation',
    surveyId,
    expirationDate: new Date(),
    type: linkType,
    embeddedData: { source: 'floor' },
    sendDate: new Date(),
  }
  const created: pkg.Result<string> = await pkg.createDistribution(
    options,
    context
  )(createDistributionOptions)
  results.push(created)
  const distributionId = created.success ? created.data : ''

  const reminderOptions: pkg.CreateReminderOptions = {
    ...request,
    distributionId,
    libraryId,
    messageId: 'MS_2',
    fromEmail,
    fromName,
    subject: 'Reminder',
    sendDate: new Date(),
  }
  results.push(await pkg.createReminder(options, context)(reminderOptions))

  const distributionOptions: pkg.DistributionOptions = {
    ...request,
    directoryId,
    mailingListName: 'Floor list',
    contacts: [contact],
    transactionMeta,
    poll,
    libraryId,
    distributionMessageId: 'MS_1',
    reminderMessageId: 'MS_2',
    fromEmail,
    fromName,
    distributionSubject: 'Invitation',
    reminderSubject: 'Reminder',
    surveyId,
    expirationDate: new Date(),
    type: linkType,
    distributionSendDate: new Date(),
    reminderSendDate: new Date(),
  }
  const distributed: pkg.Result<pkg.DistributionResult> =
    await pkg.distributeSurveys(options, context)(distributionOptions)
  results.push(distributed)

  const getOptions: pkg.GetDistributionOptions = {
    ...request,
    distributionId,
    surveyId,
  }
  const got: pkg.Result<pkg.Distribution> = await pkg.getDistribution(
    options,
    context
  )(getOptions)
  results.push(got)
  if (got.success) {
    const requestType: pkg.DistributionRequestType = got.data.requestType
    results.push({ success: true, data: requestType })
  }

  const listOptions: pkg.ListDistributionsOptions = {
    ...request,
    surveyId,
    distributionRequestType: 'Invite',
    mailingListId,
    sendStartDate: new Date(),
    sendEndDate: new Date(),
    useNewPaginationScheme: true,
    pageSize: 50,
  }
  const listed: pkg.Result<pkg.PagedResponse<pkg.Distribution>> =
    await pkg.listDistributions(options, context)(listOptions)
  results.push(listed)
  if (listed.success && listed.data.nextPage !== null) {
    results.push(
      await pkg.getNextDistributionsPage(
        options,
        context
      )({ ...request, nextPage: listed.data.nextPage })
    )
  }
  const allDistributionsOptions: pkg.ListAllOptions<pkg.ListDistributionsOptions> =
    { ...listOptions, maxPages: 5 }
  const allDistributions: pkg.Result<pkg.Distribution[]> =
    await pkg.listAllDistributions(options, context)(allDistributionsOptions)
  results.push(allDistributions)
  for await (const page of pkg.iterateDistributions(
    options,
    context
  )(allDistributionsOptions))
    results.push(page)

  // --- Responses ----------------------------------------------------------

  const format: pkg.ResponseFormat = 'csv'
  const startExportOptions: pkg.StartResponseExportOptions = {
    ...request,
    surveyId,
    format,
    startDate: new Date(),
    endDate: new Date(),
    compress: true,
    useLabels: true,
  }
  const exportStarted: pkg.Result<pkg.StartResponseExportResponse> =
    await pkg.startResponseExport(options, context)(startExportOptions)
  results.push(exportStarted)

  const progressOptions: pkg.GetResponseExportProgressOptions = {
    ...request,
    surveyId,
    exportProgressId: exportStarted.success
      ? exportStarted.data.progressId
      : '',
  }
  const progress: pkg.Result<pkg.FileProgressResponse> =
    await pkg.getResponseExportProgress(options, context)(progressOptions)
  results.push(progress)
  if (progress.success) {
    const complete: pkg.ResponseExportStatus = 'complete'
    const jobError: pkg.ResponseExportJobError | undefined = progress.data.error
    if (progress.data.status === complete && progress.data.fileId !== null) {
      const fileOptions: pkg.GetResponseExportFileOptions = {
        ...request,
        surveyId,
        fileId: progress.data.fileId,
      }
      const file: pkg.Result<Buffer> = await pkg.getResponseExportFile(
        options,
        context
      )(fileOptions)
      results.push(file)
      if (file.success) {
        const decoded: pkg.Result<pkg.ResponseExportData> =
          pkg.decodeResponseExport(file.data, format)
        results.push(decoded)
      }
    }
    results.push({ success: true, data: jobError?.message })
  }

  const exportOptions: pkg.ExportResponsesOptions = {
    ...startExportOptions,
    poll,
  }
  const exported: pkg.Result<pkg.ResponseExportData> =
    await pkg.exportResponses(options, context)(exportOptions)
  results.push(exported)
  const withProgress: pkg.Result<pkg.ResponseExportResult> =
    await pkg.exportResponsesWithProgress(options, context)(exportOptions)
  results.push(withProgress)
  const exportedFile: pkg.Result<pkg.ResponseExportFileResult> =
    await pkg.exportResponsesFile(options, context)(exportOptions)
  results.push(exportedFile)
  if (exportedFile.success) {
    const bytes: Buffer = exportedFile.data.file
    const finalProgress: pkg.FileProgressResponse = exportedFile.data.progress
    results.push({ success: true, data: [bytes.length, finalProgress.fileId] })
  }
  results.push(await connection.exportResponsesFile(exportOptions))

  // --- Surveys ------------------------------------------------------------

  const surveyOptions: pkg.GetSurveyOptions = { ...request, surveyId }
  const survey: pkg.Result<pkg.Survey> = await pkg.getSurvey(
    options,
    context
  )(surveyOptions)
  results.push(survey)
  if (survey.success) {
    const name: string = survey.data.name
    const active: boolean | undefined = survey.data.isActive
    results.push({ success: true, data: [name, active] })
  }
  type SurveyWithQuestions = pkg.Survey & {
    questions: Record<string, unknown>
  }
  const typed: pkg.Result<SurveyWithQuestions> =
    await connection.getSurvey<SurveyWithQuestions>(surveyOptions)
  if (typed.success)
    results.push({ success: true, data: Object.keys(typed.data.questions) })
  const defaulted: pkg.Result<pkg.Survey> =
    await connection.getSurvey(surveyOptions)
  results.push(defaulted)

  // --- Zip, retry and errors ----------------------------------------------

  const entries: pkg.Result<pkg.ZipEntry[]> = pkg.readZip(Buffer.alloc(0))
  if (entries.success) {
    for (const entry of entries.data)
      results.push(pkg.decodeResponseExport(entry.data))
  }
  results.push(entries)

  const action: pkg.Action<pkg.RequestOptions, pkg.WhoAmI> =
    connection.testConnection
  const retried: pkg.Result<pkg.WhoAmI> = await pkg.withRetry(
    retry,
    request.signal,
    () => action(request)
  )
  results.push(retried)

  const failure: pkg.Failure = {
    success: false,
    error: 'Error in floor: example',
    code: 'UNKNOWN',
  }
  const success: pkg.Success<string> = {
    success: true,
    data: bearerResponse.accessToken,
  }
  results.push(failure, success)

  const apiError = new pkg.QualtricsApiError(429, '{}', '1')
  const apiStatus: number = apiError.status
  const apiBody: string = apiError.body
  const apiDetails: pkg.QualtricsError | undefined = apiError.details
  const apiRetryAfter: number | undefined = apiError.retryAfterMs
  const tokenError = new pkg.ManagedTokenError(failure)
  const tokenFailure: pkg.Failure = tokenError.failure
  const errors: Error[] = [apiError, tokenError]

  return [
    ...results.map(describe),
    describe(tokenFailure),
    `${apiStatus} ${apiBody} ${apiDetails?.requestId ?? ''} ${apiRetryAfter ?? ''}`,
    ...errors.map((error) => error.message),
  ]
}
