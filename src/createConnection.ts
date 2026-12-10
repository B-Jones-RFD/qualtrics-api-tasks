import type { ConnectionFactory, ConnectionOptions } from './types.js'
import * as methods from './methods/index.js'
import { createConnectionContext } from './context.js'
import { MAX_TIMEOUT_MS } from './methods/callOptions.js'

/**
 * Describes a rejected value for an error message. Strings are quoted,
 * numbers are reported as themselves and anything else by its type. Secrets
 * give their type only, so a credential is never echoed.
 */
function got(value: unknown, secret = false): string {
  if (!secret && typeof value === 'number') return String(value)
  if (secret || typeof value !== 'string')
    return value === null ? 'null' : typeof value
  return `'${value}'`
}

/**
 * Checks the shape of connection options and throws a `TypeError` naming the
 * first bad option and the value it got, so a misconfiguration surfaces at
 * construction rather than as an opaque network error on the first request.
 */
export function validateConnectionOptions(options: ConnectionOptions): void {
  const { datacenterId, apiToken, oauth, timeout, retry } = options
  if (typeof datacenterId !== 'string' || datacenterId.length === 0)
    throw new TypeError(
      `ConnectionOptions.datacenterId must be a non-empty string (got ${got(datacenterId)})`
    )
  if (!/^[a-z0-9-]+$/i.test(datacenterId))
    throw new TypeError(
      `ConnectionOptions.datacenterId must be a datacenter id such as 'ca1' (got ${got(datacenterId)})`
    )
  if (apiToken !== undefined && typeof apiToken !== 'string')
    throw new TypeError(
      `ConnectionOptions.apiToken must be a string (got ${got(apiToken, true)})`
    )
  if (oauth !== undefined) {
    if (typeof oauth !== 'object' || oauth === null)
      throw new TypeError(
        `ConnectionOptions.oauth must be an object (got ${got(oauth)})`
      )
    for (const key of ['clientId', 'clientSecret', 'scope'] as const) {
      const value = oauth[key]
      if (typeof value !== 'string' || value.length === 0)
        throw new TypeError(
          `ConnectionOptions.oauth.${key} must be a non-empty string (got ${got(value, key !== 'scope')})`
        )
    }
  }
  if (retry !== undefined) {
    if (typeof retry !== 'object' || retry === null)
      throw new TypeError(
        `ConnectionOptions.retry must be an object (got ${got(retry)})`
      )
    for (const key of ['retries', 'baseDelayMs', 'maxDelayMs'] as const) {
      const value = retry[key]
      if (
        value !== undefined &&
        (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
      )
        throw new TypeError(
          `ConnectionOptions.retry.${key} must be a finite non-negative number (got ${got(value)})`
        )
      if (key !== 'retries' && value !== undefined && value > MAX_TIMEOUT_MS)
        throw new TypeError(
          `ConnectionOptions.retry.${key} must be at most ${MAX_TIMEOUT_MS} milliseconds (got ${got(value)})`
        )
    }
    if (retry.retryOn !== undefined && typeof retry.retryOn !== 'function')
      throw new TypeError(
        `ConnectionOptions.retry.retryOn must be a function (got ${got(retry.retryOn)})`
      )
    if (
      retry.retryRateLimitedWrites !== undefined &&
      typeof retry.retryRateLimitedWrites !== 'boolean'
    )
      throw new TypeError(
        `ConnectionOptions.retry.retryRateLimitedWrites must be a boolean (got ${got(retry.retryRateLimitedWrites)})`
      )
  }
  if (
    timeout !== undefined &&
    (typeof timeout !== 'number' || !Number.isInteger(timeout) || timeout <= 0)
  )
    throw new TypeError(
      `ConnectionOptions.timeout must be a positive integer of milliseconds (got ${got(timeout)})`
    )
  if (timeout !== undefined && timeout > MAX_TIMEOUT_MS)
    throw new TypeError(
      `ConnectionOptions.timeout must be at most ${MAX_TIMEOUT_MS} milliseconds (got ${got(timeout)})`
    )
}

/**
 * Binds every action to one Qualtrics datacenter.
 *
 * Credentials are captured in closures and reused for each call; nothing is
 * sent to Qualtrics until an action is invoked, so creating a connection
 * never performs network I/O. It does validate the shape of `options` and
 * throws a `TypeError` for an obvious misconfiguration.
 *
 * @param options - Datacenter, credentials, timeout and retry settings.
 * @returns A {@link Connection} with one method per action.
 * @throws {TypeError} When `options` are malformed.
 * @example
 * ```ts
 * const connection = createQualtricsConnection({
 *   datacenterId: 'ca1',
 *   apiToken: process.env.QUALTRICS_API_TOKEN,
 * })
 * const res = await connection.testConnection()
 * if (res.success) console.log(res.data.userId)
 * else console.error(res.code, res.error)
 * ```
 */
export const createQualtricsConnection: ConnectionFactory = (options) => {
  validateConnectionOptions(options)
  const context = createConnectionContext(options)
  return {
    createDistribution: methods.createDistribution(options, context),
    createMailingList: methods.createMailingList(options, context),
    createReminder: methods.createReminder(options, context),
    distributeSurveys: methods.distributeSurveys(options, context),
    exportResponses: methods.exportResponses(options, context),
    exportResponsesFile: methods.exportResponsesFile(options, context),
    exportResponsesWithProgress: methods.exportResponsesWithProgress(
      options,
      context
    ),
    getBearerToken: methods.getBearerToken(options),
    getContactsImportStatus: methods.getContactsImportStatus(options, context),
    getDistribution: methods.getDistribution(options, context),
    getSurvey: methods.getSurvey(options, context),
    getNextDistributionsPage: methods.getNextDistributionsPage(
      options,
      context
    ),
    getNextLibraryMessagesPage: methods.getNextLibraryMessagesPage(
      options,
      context
    ),
    iterateDistributions: methods.iterateDistributions(options, context),
    iterateLibraryMessages: methods.iterateLibraryMessages(options, context),
    listAllDistributions: methods.listAllDistributions(options, context),
    listAllLibraryMessages: methods.listAllLibraryMessages(options, context),
    getResponseExportFile: methods.getResponseExportFile(options, context),
    getResponseExportProgress: methods.getResponseExportProgress(
      options,
      context
    ),
    importContacts: methods.importContacts(options, context),
    importContactsInBatches: methods.importContactsInBatches(options, context),
    listDistributions: methods.listDistributions(options, context),
    listLibraryMessages: methods.listLibraryMessages(options, context),
    startContactsImport: methods.startContactsImport(options, context),
    startResponseExport: methods.startResponseExport(options, context),
    testConnection: methods.testConnection(options, context),
  }
}
