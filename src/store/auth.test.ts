import { describe, expect, it } from 'vitest'
import { signInMethods, toE164 } from './auth'

describe('signInMethods', () => {
  it('reads a comma list in any case and keeps a fixed order', () => {
    expect(signInMethods('Google, email ,apple')).toEqual(['email', 'google', 'apple'])
  })
  it('ignores unknown names and is empty when unset', () => {
    expect(signInMethods('facebook')).toEqual([])
    expect(signInMethods(undefined)).toEqual([])
  })
  it('keeps the older text-message setting working', () => {
    expect(signInMethods('', '1')).toEqual(['phone'])
    expect(signInMethods('email', '1')).toEqual(['email', 'phone'])
  })
})

describe('toE164', () => {
  it('turns a UK mobile into +44', () => {
    expect(toE164('07700 900123')).toBe('+447700900123')
  })
})
