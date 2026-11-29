import type {
  ConnectionContext,
  ConnectionOptions,
  RequestOptions,
  Result,
  WhoAmI,
} from '../types.js'
import { toFailure } from '../errors.js'
import { safeParseWhoAmI } from '../utils/parsers.js'
import { execute } from '../qualtrics/index.js'
import { createConnectionContext } from '../context.js'
import { withRetry } from '../retry.js'

/**
 * Calls `/API/v3/whoami` with the connection's credentials (or the
 * {@link RequestOptions} given) and resolves to the caller's identity.
 *
 * Standalone form of {@link Connection.testConnection}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/dc58b844b8a14-who-am-i
 */
export const testConnection =
  (
    connectionOptions: ConnectionOptions,
    context: ConnectionContext = createConnectionContext(connectionOptions)
  ) =>
  (options: RequestOptions = {}): Promise<Result<WhoAmI>> =>
    withRetry(connectionOptions.retry, options.signal, async () => {
      try {
        const response = await execute({
          connectionOptions,
          context,
          request: options,
          route: '/API/v3/whoami',
        })
        return safeParseWhoAmI(response)
      } catch (error) {
        return toFailure('testConnection', error)
      }
    })
