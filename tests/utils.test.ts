import { describe, it, expect } from 'vitest'
import { success, failure } from '../src/utils/index.js'
import {
  safeParseWhoAmI,
  safeParseStartFileExportResponse,
  safeParseFileProgressResponse,
  safeParseCreateMailingListResponse,
  safeParseStartContactsImportResponse,
  safeParseContactsImportStatus,
  safeParseCreateDistributionResponse,
  safeParseCreateReminderResponse,
  safeParseListLibraryMessages,
  safeParseListDistributions,
  safeParseGetDistribution,
  safeParseSurvey,
} from '../src/utils/parsers.js'

describe('safeParseFileProgressResponse', () => {
  const fixture = {
    result: {
      fileId: 'sometoken',
      percentComplete: 0,
      status: 'inProgress',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseFileProgressResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when error response', () => {
    const res = {
      error: {
        errorCode: '401',
        errorMessage: 'Some error',
      },
    }
    const expected = failure('Unable to parse File Progress Response')
    const parsed = safeParseFileProgressResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('normalises a null or missing fileId to null while in progress', () => {
    const absent = { result: { percentComplete: 0, status: 'inProgress' } }
    expect(safeParseFileProgressResponse(absent)).toStrictEqual(
      success({ percentComplete: 0, status: 'inProgress', fileId: null })
    )
    const nul = {
      result: { fileId: null, percentComplete: 0, status: 'failed' },
    }
    expect(safeParseFileProgressResponse(nul)).toStrictEqual(
      success({ percentComplete: 0, status: 'failed', fileId: null })
    )
  })

  it('should fail with missing props', () => {
    const res = { result: { fileId: 'f', percentComplete: 0 } }
    const expected = failure(
      'File Progress Response: status must be a string (got undefined)'
    )
    const parsed = safeParseFileProgressResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('fails with PARSE naming a field of the wrong type', () => {
    const res = { result: { ...fixture.result, percentComplete: '100' } }
    expect(safeParseFileProgressResponse(res)).toStrictEqual(
      failure(
        'File Progress Response: percentComplete must be a number (got string)'
      )
    )
  })
})

describe('safeParseStartFileExportResponse', () => {
  const fixture = {
    result: {
      progressId: 'sometoken',
      percentComplete: 0,
      status: 'inProgress',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseStartFileExportResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when error response', () => {
    const res = {
      error: {
        errorCode: '401',
        errorMessage: 'Some error',
      },
    }
    const expected = failure('Unable to parse Start Export Response')
    const parsed = safeParseStartFileExportResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail with missing props', () => {
    const res = {
      result: {
        percentComplete: 0,
        status: 'inProgress',
      },
    }
    const expected = failure(
      'Start Export Response: progressId must be a string (got undefined)'
    )
    const parsed = safeParseStartFileExportResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('fails with PARSE naming a field of the wrong type', () => {
    const res = { result: { ...fixture.result, status: null } }
    expect(safeParseStartFileExportResponse(res)).toStrictEqual(
      failure('Start Export Response: status must be a string (got null)')
    )
  })
})

describe('safeParseWhoAmI', () => {
  const fixture = {
    result: {
      userId: 'UR_1',
      brandId: 'brand',
      userName: 'user@example.com',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseWhoAmI(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      result: 'bad result',
    }
    const expected = failure('Incorrect whoami response format')
    const parsed = safeParseWhoAmI(res)
    expect(parsed).toStrictEqual(expected)
  })
})

describe('safeParseCreateMailingListResponse', () => {
  const fixture = {
    result: {
      id: 'testId',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result.id)
    const parsed = safeParseCreateMailingListResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse Create Mailing List Response`)
    const parsed = safeParseCreateMailingListResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(`Id missing in Create Mailing List Response`)
    const parsed = safeParseCreateMailingListResponse(res)
    expect(parsed).toStrictEqual(expected)
  })
})

describe('safeParseStartContactsImportResponse', () => {
  const fixture = {
    result: {
      id: 'PGRS_2uhRr2nyY8O8NZZ',
      contacts: { unprocessed: [] },
      tracking: { url: 'https://ca1.qualtrics.com/API/v3/status' },
      status: 'inProgress',
    },
    meta: { httpStatus: '202 - Accepted', requestId: 'r1' },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseStartContactsImportResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('passes the indexes of skipped contacts through', () => {
    const res = {
      ...fixture,
      result: { ...fixture.result, contacts: { unprocessed: [0, 2] } },
    }
    expect(safeParseStartContactsImportResponse(res)).toStrictEqual(
      success(res.result)
    )
  })

  it('passes when contacts carries no unprocessed list', () => {
    const res = { result: { ...fixture.result, contacts: {} } }
    expect(safeParseStartContactsImportResponse(res)).toStrictEqual(
      success(res.result)
    )
  })

  it('should fail with missing props', () => {
    const res = {
      result: {
        contacts: { unprocessed: [] },
        tracking: { url: 'https://ca1.qualtrics.com/API/v3/status' },
        status: 'inProgress',
      },
    }
    const expected = failure(
      'Start Contacts Import Response: id must be a string (got undefined)'
    )
    const parsed = safeParseStartContactsImportResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('fails with PARSE naming a field of the wrong type', () => {
    const res = { result: { ...fixture.result, id: 42 } }
    expect(safeParseStartContactsImportResponse(res)).toStrictEqual(
      failure(
        'Start Contacts Import Response: id must be a string (got number)'
      )
    )
  })

  it.each([
    ['missing', undefined, 'undefined'],
    ['null', null, 'null'],
    ['an array', [], 'array'],
    ['a string', 'x', 'string'],
  ])('fails with PARSE when contacts is %s', (_label, contacts, got) => {
    const res = { result: { ...fixture.result, contacts } }
    expect(safeParseStartContactsImportResponse(res)).toStrictEqual(
      failure(
        `Start Contacts Import Response: contacts must be a object (got ${got})`
      )
    )
  })
})

describe('safeParseContactImportStatus', () => {
  const fixture = {
    result: {
      percentComplete: 0,
      contacts: {
        count: {
          added: 100,
          updated: 20,
          failed: 0,
        },
      },
      transactions: {
        count: {
          created: 100,
          failed: 0,
        },
      },
      status: 'inProgress',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseContactsImportStatus(res)
    expect(parsed).toStrictEqual(expected)
  })

  it("passes Qualtrics' documented example through, errors included", () => {
    const res = {
      result: {
        percentComplete: 100,
        contacts: { count: { added: 0, updated: 0, failed: 0 } },
        invalidEmails: ['string'],
        transactions: { count: { created: 0, failed: 0 } },
        status: 'string',
        errors: ['string', {}],
      },
      meta: { httpStatus: 'string', requestId: 'string', notice: 'string' },
    }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      success(res.result)
    )
  })

  it('should fail when error response', () => {
    const res = {
      error: {
        errorCode: '401',
        errorMessage: 'Some error',
      },
    }
    const expected = failure(`Unable to parse Contacts Import Status Response`)
    const parsed = safeParseContactsImportStatus(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail with missing props', () => {
    const res = {
      result: {
        percentComplete: 0,
        status: 'inProgress',
      },
    }
    const expected = failure(
      'Contacts Import Status Response: contacts must be a object (got undefined)'
    )
    const parsed = safeParseContactsImportStatus(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('fails with PARSE naming a field of the wrong type', () => {
    const res = { result: { ...fixture.result, percentComplete: '100' } }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      failure(
        'Contacts Import Status Response: percentComplete must be a number (got string)'
      )
    )
  })
  it('passes invalid emails given as strings through', () => {
    const res = { result: { ...fixture.result, invalidEmails: ['a@', 'b@'] } }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      success({ ...fixture.result, invalidEmails: ['a@', 'b@'] })
    )
  })

  it('turns invalid emails given as { email } objects into strings', () => {
    const res = {
      result: {
        ...fixture.result,
        invalidEmails: [{ email: 'a@' }, { email: 'b@', reason: 'x' }],
      },
    }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      success({ ...fixture.result, invalidEmails: ['a@', 'b@'] })
    )
  })

  it('drops invalid-email entries that carry no address', () => {
    const res = {
      result: {
        ...fixture.result,
        invalidEmails: ['a@', 42, null, { email: 7 }, {}, { email: 'b@' }],
      },
    }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      success({ ...fixture.result, invalidEmails: ['a@', 'b@'] })
    )
  })

  it('leaves invalidEmails out when Qualtrics sent none', () => {
    const parsed = safeParseContactsImportStatus(fixture)
    expect(parsed.success && 'invalidEmails' in parsed.data).toBe(false)
  })

  it.each([
    [{}, 'transactions.count must be a object (got undefined)'],
    [
      { count: { failed: 0 } },
      'transactions.count.created must be a number (got undefined)',
    ],
    [
      { count: { created: 0 } },
      'transactions.count.failed must be a number (got undefined)',
    ],
    [
      { count: { created: 0, failed: '0' } },
      'transactions.count.failed must be a number (got string)',
    ],
  ])(
    'fails with PARSE naming a missing or wrong transaction count (%j)',
    (transactions, message) => {
      const res = { result: { ...fixture.result, transactions } }
      expect(safeParseContactsImportStatus(res)).toStrictEqual(
        failure(`Contacts Import Status Response: ${message}`)
      )
    }
  )

  it('fails with PARSE when invalidEmails is not an array', () => {
    const res = { result: { ...fixture.result, invalidEmails: 'a@' } }
    expect(safeParseContactsImportStatus(res)).toStrictEqual(
      failure(
        'Contacts Import Status Response: invalidEmails must be a array (got string)'
      )
    )
  })
})

describe('safeParseSurvey', () => {
  const fixture = {
    result: {
      id: 'SV_1',
      name: 'Staff survey',
      ownerId: 'UR_1',
      isActive: true,
      questions: {},
    },
  }

  it('returns the result with its id and name', () => {
    expect(safeParseSurvey(fixture)).toStrictEqual(success(fixture.result))
  })

  it('fails with PARSE when name is missing', () => {
    const res = { result: { id: 'SV_1' } }
    expect(safeParseSurvey(res)).toStrictEqual(
      failure('Get Survey response: name must be a string (got undefined)')
    )
  })

  it('fails with PARSE without the result envelope', () => {
    expect(safeParseSurvey({ id: 'SV_1', name: 'x' })).toStrictEqual(
      failure('Unable to parse Get Survey response')
    )
  })
})

describe('safeParseCreateDistributionResponse', () => {
  const fixture = {
    result: {
      id: 'testId',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result.id)
    const parsed = safeParseCreateDistributionResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse Create Distribution Response`)
    const parsed = safeParseCreateDistributionResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(`Id missing in Create Distribution Response`)
    const parsed = safeParseCreateDistributionResponse(res)
    expect(parsed).toStrictEqual(expected)
  })
})

describe('safeParseCreateReminderResponse', () => {
  const fixture = {
    result: {
      distributionId: 'testId',
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result.distributionId)
    const parsed = safeParseCreateReminderResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse Create Reminder Response`)
    const parsed = safeParseCreateReminderResponse(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(
      `distributionId missing in Create Reminder Response`
    )
    const parsed = safeParseCreateReminderResponse(res)
    expect(parsed).toStrictEqual(expected)
  })
})

describe('safeParseListLibraryMessages', () => {
  const fixture = {
    result: {
      elements: [],
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success({ elements: [], nextPage: null })
    const parsed = safeParseListLibraryMessages(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse List Library Messages response`)
    const parsed = safeParseListLibraryMessages(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(
      `elements missing in List Library Messages response`
    )
    const parsed = safeParseListLibraryMessages(res)
    expect(parsed).toStrictEqual(expected)
  })
})

describe('safeParseGetDistribution', () => {
  const fixture = {
    result: {
      id: 'testID',
      stats: {},
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success(fixture.result)
    const parsed = safeParseGetDistribution(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse Get Distribution response`)
    const parsed = safeParseGetDistribution(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(
      'Get Distribution response: id must be a string (got undefined)'
    )
    const parsed = safeParseGetDistribution(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('fails with PARSE naming a field of the wrong type', () => {
    const res = { result: { id: 'testID', stats: [] } }
    expect(safeParseGetDistribution(res)).toStrictEqual(
      failure('Get Distribution response: stats must be a object (got array)')
    )
  })
})

describe('safeParseListDistributions', () => {
  const fixture = {
    result: {
      elements: [],
    },
  }

  it('should pass with correct data', () => {
    const res = fixture
    const expected = success({ elements: [], nextPage: null })
    const parsed = safeParseListDistributions(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when response is incorrect type', () => {
    const res = {
      meta: 'bad result',
    }
    const expected = failure(`Unable to parse List Distributions response`)
    const parsed = safeParseListDistributions(res)
    expect(parsed).toStrictEqual(expected)
  })

  it('should fail when id is not in response', () => {
    const res = {
      result: {
        badProp: 'Test',
      },
    }
    const expected = failure(`elements missing in List Distributions response`)
    const parsed = safeParseListDistributions(res)
    expect(parsed).toStrictEqual(expected)
  })
})
