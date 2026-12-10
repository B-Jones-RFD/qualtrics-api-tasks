import type {
  ActionFactory,
  StartResponseExportOptions,
  StartResponseExportResponse,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction, segment } from '../../utils/index.js'
import { safeParseStartFileExportResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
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
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const surveyId = text(given, 'surveyId')
      // Every other key the caller passed is part of the export body, except
      // the id (in the path) and the call's own options.
      const {
        surveyId: _surveyId,
        startDate,
        endDate,
        format = 'csv',
        bearerToken: _bearerToken,
        timeout: _timeout,
        signal: _signal,
        ...rest
      } = given as Partial<StartResponseExportOptions>
      return await withWriteRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/surveys/${segment(surveyId)}/export-responses`,
              body: JSON.stringify({
                startDate: startDate?.toISOString(),
                endDate: endDate?.toISOString(),
                format,
                ...rest,
              }),
            })
            return inAction(
              'startResponseExport',
              safeParseStartFileExportResponse(response)
            )
          } catch (error) {
            return toFailure('startResponseExport', error)
          }
        }
      )
    } catch (error) {
      return toFailure('startResponseExport', error)
    }
  }
