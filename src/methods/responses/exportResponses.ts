import type {
  ActionFactory,
  ConnectionContext,
  ConnectionOptions,
  ExportResponsesOptions,
  ResponseExportData,
  ResponseExportResult,
  Result,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { createConnectionContext } from '../../context.js'
import { failure, isFailedStatus } from '../../utils/index.js'
import { poll, resolvePoll } from '../../utils/poll.js'
import { startResponseExport } from './startResponseExport.js'
import { getResponseExportFile } from './getResponseExportFile.js'
import { getResponseExportProgress } from './getResponseExportProgress.js'
import { decodeResponseExport } from './decodeResponseExport.js'

/** Shared implementation of the export workflows; `action` names the caller in failures. */
async function runExport(
  action: string,
  connectionOptions: ConnectionOptions,
  context: ConnectionContext,
  { poll: pollOptions, ...exportOptions }: ExportResponsesOptions
): Promise<Result<ResponseExportResult>> {
  try {
    const { surveyId, bearerToken, timeout, signal } = exportOptions
    const request = { bearerToken, timeout, signal }
    const { intervalMs, maxAttempts } = resolvePoll(pollOptions)

    // Step 1
    const startResponse = await startResponseExport(
      connectionOptions,
      context
    )(exportOptions)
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
    if (progress.status !== 'complete' || typeof progress.fileId !== 'string')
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
      fileId: progress.fileId,
      ...request,
    })
    if (!file.success) return file

    // Step 4
    const decoded = decodeResponseExport(
      file.data,
      exportOptions.format ?? 'csv'
    )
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
 * also receive the `continuationToken`, or the three-step actions for the
 * raw bytes.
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
