import { describe, it, expect } from 'vitest'
import * as pkg from '../src/index.js'

describe('public API', () => {
  it('exports the documented values', () => {
    expect(Object.keys(pkg).sort()).toStrictEqual([
      'ManagedTokenError',
      'QualtricsApiError',
      'createConnection',
      'createConnectionContext',
      'createDistribution',
      'createMailingList',
      'createQualtricsConnection',
      'createReminder',
      'decodeResponseExport',
      'distributeSurveys',
      'exportResponses',
      'exportResponsesFile',
      'exportResponsesWithProgress',
      'getBearerToken',
      'getContactsImportStatus',
      'getDistribution',
      'getNextDistributionsPage',
      'getNextLibraryMessagesPage',
      'getResponseExportFile',
      'getResponseExportProgress',
      'getSurvey',
      'importContacts',
      'importContactsInBatches',
      'isTransientFailure',
      'iterateDistributions',
      'iterateLibraryMessages',
      'listAllDistributions',
      'listAllLibraryMessages',
      'listDistributions',
      'listLibraryMessages',
      'readZip',
      'startContactsImport',
      'startResponseExport',
      'testConnection',
      'withRetry',
    ])
  })

  it('does not export internal helpers', () => {
    for (const name of [
      'toFailure',
      'validateConnectionOptions',
      'parseQualtricsError',
      'parseRetryAfter',
      'ResponseParseError',
      'requestBearerToken',
      'execute',
    ])
      expect(pkg).not.toHaveProperty(name)
  })
})
