import type {
  ActionFactory,
  GetResponseExportFileOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { segment } from '../../utils/index.js'
import { safeParseFile } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { withRetry } from '../../retry.js'

/**
 * Downloads a completed response export and resolves to the file body.
 *
 * This is step 3 in the survey response file export process. The data is a
 * `Buffer`: a zip archive unless the export was started with
 * `compress: false`.
 * Standalone form of {@link Connection.getResponseExportFile}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/41296b6f2e828-get-response-export-file
 */
export const getResponseExportFile: ActionFactory<
  GetResponseExportFileOptions,
  Buffer
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async ({ surveyId, fileId, ...request }) =>
    withRetry(connectionOptions.retry, request.signal, async () => {
      try {
        const response = await execute({
          connectionOptions,
          context,
          request,
          route: `/API/v3/surveys/${segment(surveyId)}/export-responses/${segment(
            fileId
          )}/file`,
          raw: true,
        })
        return safeParseFile(response)
      } catch (error) {
        return toFailure('getResponseExportFile', error)
      }
    })
