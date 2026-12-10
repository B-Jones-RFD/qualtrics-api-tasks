import type {
  ActionFactory,
  ConnectionContext,
  ConnectionOptions,
  ExportResponsesOptions,
  ResponseExportData,
  ResponseExportFileResult,
  ResponseExportResult,
  Result,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { failure, isFailedStatus } from '../../utils/index.js'
import { poll, resolvePoll } from '../../utils/poll.js'
import { startResponseExport } from './startResponseExport.js'
import { getResponseExportFile } from './getResponseExportFile.js'
import { getResponseExportProgress } from './getResponseExportProgress.js'
import { decodeResponseExport } from './decodeResponseExport.js'

/**
 * Start, poll and download, shared by every export workflow: resolves to the
 * file as downloaded and the completed progress record. `action` names the
 * caller in failures.
 */
async function downloadExport(
  action: string,
  connectionOptions: ConnectionOptions,
  context: ConnectionContext,
  options: ExportResponsesOptions
): Promise<Result<ResponseExportFileResult>> {
  try {
    const { request, given } = checkCallOptions(options)
    const surveyId = text(given, 'surveyId')
    const { poll: pollOptions, ...exportOptions } =
      given as ExportResponsesOptions
    const { signal } = request
    const { intervalMs, maxAttempts } = resolvePoll(pollOptions)

    // Step 1
    const startResponse = await startResponseExport(
      connectionOptions,
      context
    )({ ...exportOptions, ...request })
    if (!startResponse.success) return startResponse
    const exportProgressId = startResponse.data.progressId

    // Step 2
    const getProgress = getResponseExportProgress(connectionOptions, context)
    const progressResponse = await poll({
      fn: () => getProgress({ exportProgressId, surveyId, ...request }),
      validate: (res) =>
        !res.success ||
        res.data.status === 'complete' ||
        isFailedStatus(res.data.status),
      intervalMs,
      maxAttempts,
      signal,
    })
    if (!progressResponse.success) return progressResponse
    const progress = progressResponse.data
    if (isFailedStatus(progress.status)) {
      const reason = [progress.error?.code, progress.error?.message]
        .filter(Boolean)
        .join(': ')
      const failed = failure(
        `Error in ${action}: export failed with status '${progress.status}'${
          reason ? ` (${reason})` : ''
        }`,
        'JOB_FAILED'
      )
      if (progress.error)
        failed.details = {
          errorCode: progress.error.code,
          errorMessage: progress.error.message,
        }
      return failed
    }
    const fileId = progress.status === 'complete' ? progress.fileId : null
    if (fileId === null && signal?.aborted)
      return failure(
        `Error in ${action}: aborted while waiting for the export to finish`,
        'ABORTED'
      )
    if (fileId === null)
      return failure(
        `Error in ${action}: export did not complete within ${
          (intervalMs * maxAttempts) / 1000
        } seconds (status '${progress.status}', ${
          progress.percentComplete
        }% complete)`,
        'POLL_EXHAUSTED'
      )

    // Step 3
    const file = await getResponseExportFile(
      connectionOptions,
      context
    )({
      surveyId,
      fileId,
      ...request,
    })
    if (!file.success) return file
    return { success: true, data: { file: file.data, progress } }
  } catch (error) {
    return toFailure(action, error)
  }
}

/** The decoding export workflows: download, then unzip and decode the file. */
async function runExport(
  action: string,
  connectionOptions: ConnectionOptions,
  context: ConnectionContext,
  options: ExportResponsesOptions
): Promise<Result<ResponseExportResult>> {
  const downloaded = await downloadExport(
    action,
    connectionOptions,
    context,
    options
  )
  if (!downloaded.success) return downloaded
  try {
    const { file, progress } = downloaded.data
    const decoded = decodeResponseExport(file, options.format ?? 'csv')
    if (!decoded.success)
      return { ...decoded, error: `Error in ${action}: ${decoded.error}` }
    return { success: true, data: { data: decoded.data, progress } }
  } catch (error) {
    return toFailure(action, error)
  }
}

/**
 * Exports a survey's responses end to end and resolves to the decoded file.
 *
 * Starts the export, polls its progress (once a second for up to five minutes
 * unless `poll` says otherwise) until it is complete, downloads the file and
 * decodes it. The data is the export's contents — a UTF-8 string for
 * `csv`/`tsv`/`json`/`ndjson`/`xml` and a `Buffer` for `spss` — whether or
 * not Qualtrics compressed it. Use {@link exportResponsesWithProgress} to
 * also receive the `continuationToken`, or {@link exportResponsesFile} for
 * the file as downloaded.
 * Standalone form of {@link Connection.exportResponses}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide
 */
export const exportResponses: ActionFactory<
  ExportResponsesOptions,
  ResponseExportData
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    const res = await runExport(
      'exportResponses',
      connectionOptions,
      context,
      options
    )
    return res.success ? { success: true, data: res.data.data } : res
  }

/**
 * Exports a survey's responses like {@link exportResponses} and also resolves
 * to the final progress record.
 *
 * Keeping the record's `continuationToken` (from an export started with
 * `allowContinuation` or a previous token) allows the next incremental
 * export.
 * Standalone form of {@link Connection.exportResponsesWithProgress}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide
 */
export const exportResponsesWithProgress: ActionFactory<
  ExportResponsesOptions,
  ResponseExportResult
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  (options) =>
    runExport(
      'exportResponsesWithProgress',
      connectionOptions,
      context,
      options
    )

/**
 * Exports a survey's responses end to end and resolves to the file exactly
 * as Qualtrics sent it, with the final progress record.
 *
 * Runs the same start, poll and download as {@link exportResponses} but does
 * not unzip or decode: `file` is a zip archive unless the export was started
 * with `compress: false`. Use it to store the export untouched.
 * Standalone form of {@link Connection.exportResponsesFile}, which documents
 * the options and result in full.
 * @see https://api.qualtrics.com/u9e5lh4172v0v-survey-response-export-guide
 */
export const exportResponsesFile: ActionFactory<
  ExportResponsesOptions,
  ResponseExportFileResult
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  (options) =>
    downloadExport('exportResponsesFile', connectionOptions, context, options)
