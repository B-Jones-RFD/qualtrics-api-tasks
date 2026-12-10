import type {
  ActionFactory,
  StartResponseExportOptions,
  StartResponseExportResponse,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { segment } from '../../utils/index.js'
import { safeParseStartFileExportResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { withWriteRetry } from '../../retry.js'

/**
 * Starts a survey response export.
 *
 * This is step 1 in the survey response file export process.
 * Standalone form of {@link Connection.startResponseExport}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/6b00592b9c013-start-response-export
 */
export const startResponseExport: ActionFactory<
  StartResponseExportOptions,
  StartResponseExportResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async ({
    surveyId,
    startDate,
    endDate,
    format = 'csv',
    bearerToken,
    timeout,
    signal,
    ...rest
  }) =>
    withWriteRetry(connectionOptions.retry, signal, async () => {
      try {
        const response = await execute({
          connectionOptions,
          context,
          request: { bearerToken, timeout, signal },
          route: `/API/v3/surveys/${segment(surveyId)}/export-responses`,
          body: JSON.stringify({
            startDate: startDate?.toISOString(),
            endDate: endDate?.toISOString(),
            format,
            ...rest,
          }),
        })
        return safeParseStartFileExportResponse(response)
      } catch (error) {
        return toFailure('startResponseExport', error)
      }
    })
