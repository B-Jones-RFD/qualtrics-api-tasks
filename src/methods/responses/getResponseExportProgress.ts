import type {
  ActionFactory,
  FileProgressResponse,
  GetResponseExportProgressOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction, segment } from '../../utils/index.js'
import { safeParseFileProgressResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { withRetry } from '../../retry.js'

/**
 * Resolves to the current progress of a response export.
 *
 * This is step 2 in the survey response file export process.
 * Standalone form of {@link Connection.getResponseExportProgress}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/37e6a66f74ab4-get-response-export-progress
 */
export const getResponseExportProgress: ActionFactory<
  GetResponseExportProgressOptions,
  FileProgressResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const exportProgressId = text(given, 'exportProgressId')
      const surveyId = text(given, 'surveyId')
      return await withRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/surveys/${segment(surveyId)}/export-responses/${segment(
                exportProgressId
              )}`,
            })
            return inAction(
              'getResponseExportProgress',
              safeParseFileProgressResponse(response)
            )
          } catch (error) {
            return toFailure('getResponseExportProgress', error)
          }
        }
      )
    } catch (error) {
      return toFailure('getResponseExportProgress', error)
    }
  }
