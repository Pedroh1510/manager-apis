import { describe, expect, it } from 'vitest'
import { describeSaveError } from './saveError'

const httpError = (status: number, message: string | string[]) => ({ isAxiosError: true, response: { status, data: { statusCode: status, error: 'x', message } }, message: 'x' })

describe('describeSaveError', () => {
  it('says which other series already has the name', () => {
    const error = httpError(409, 'Name "Fu" already exists for Foo (2024) (tvdbId 10)')
    expect(describeSaveError(error, 123)).toBe('Este nome já é da série Foo (2024).')
  })

  it('says when the open series already has the name', () => {
    expect(describeSaveError(httpError(409, 'Name "Fu" already exists for Foo (tvdbId 123)'), 123)).toBe('Este nome já está salvo nesta série.')
  })

  it('keeps the original text of a conflict it cannot read', () => {
    expect(describeSaveError(httpError(409, 'taken by Foo'), 123)).toBe('taken by Foo')
  })

  it('keeps the message of any other error', () => {
    expect(describeSaveError(httpError(400, ['name is too long']), 123)).toBe('name is too long')
  })
})
