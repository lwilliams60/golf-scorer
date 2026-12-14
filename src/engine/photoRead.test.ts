import { describe, expect, it } from 'vitest'
import { photoShots, readPhotoReply } from './photoRead'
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
