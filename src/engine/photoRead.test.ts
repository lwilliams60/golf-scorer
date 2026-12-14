import { describe, expect, it } from 'vitest'
import { mergeReadings, photoShots, readPhotoReply } from './photoRead'
import { summariseClubs } from './sim'

describe('photo reading', () => {
  it('drops rows without a usable carry', () => {
    const r = readPhotoReply({ distanceUnit: 'yards', note: '', rows: [{ club: '7 Iron', carry: 150, average: false }, { club: 'Dr', carry: 'blurry', average: false }, { club: 'PW', carry: 0 }] })
    expect(r?.rows.map((x) => x.club)).toEqual(['7 Iron'])
    expect(readPhotoReply({ note: 'no data' })).toBeNull()
  })
  it('converts metres and repeats averages by their shot count', () => {
    const { shots, unknownClubs } = photoShots({
      distanceUnit: 'metres',
      note: '',
      rows: [
        { club: 'Dr', carry: 200, side: -5, average: true, count: 8 },
        { club: 'Putter', carry: 3, average: false },
        { club: 'Mystery', carry: 100, average: false },
      ],
    })
    expect(shots).toHaveLength(8)
    expect(shots[0]).toMatchObject({ club: 'DR', carry: 218.7, side: -5.5 })
    expect(unknownClubs).toEqual(['Mystery'])
    const [dr] = summariseClubs(shots)
    expect(dr.carry).toBe(219)
    expect(dr.sideHigh! - dr.sideLow!).toBe(0)
  })
})

describe('several screenshots', () => {
  const row = (club: string, carry: number) => ({ club, carry, average: false })
  it('joins rows in order and keeps one unit', () => {
    const m = mergeReadings([
      { distanceUnit: 'yards', note: 'Page 1', rows: [row('7 Iron', 150)] },
      { distanceUnit: 'yards', note: 'Page 1', rows: [row('PW', 110), row('PW', 112)] },
    ])!
    expect(m.distanceUnit).toBe('yards')
    expect(m.rows.map((r) => r.carry)).toEqual([150, 110, 112])
    expect(m.note).toBe('Page 1')
  })
  it('turns metres into yards when screenshots disagree', () => {
    const m = mergeReadings([
      { distanceUnit: 'yards', note: '', rows: [row('7 Iron', 150)] },
      { distanceUnit: 'metres', note: '', rows: [{ ...row('7 Iron', 137), side: -5 }] },
    ])!
    expect(m.distanceUnit).toBe('yards')
    expect(m.rows[1].carry).toBeCloseTo(149.8, 1)
    expect(m.rows[1].side).toBeCloseTo(-5.5, 1)
  })
  it('returns nothing for no readings', () => {
    expect(mergeReadings([])).toBeNull()
  })
})
