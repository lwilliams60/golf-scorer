import { describe, expect, it } from 'vitest'
import { clubKey, gapping, parseSimCsv, simDrills, summariseClubs, type SimShot } from './sim'
import { summarise } from './stats'

const trackman = `Date,Player,Club,Club Speed,Ball Speed,Smash Factor,Launch Angle,Spin Rate,Carry,Total,Side,Club Path,Face Angle,Face To Path
,,,[mph],[mph],,[deg],[rpm],[yds],[yds],[yds],[deg],[deg],[deg]
02/12/2026,Alex,Driver,104,148,1.42,11.2,2900,238,262,18.5,-2.1,2.4,4.5
02/12/2026,Alex,Driver,105,150,1.43,12.0,2800,242,265,22.1,-1.8,2.6,4.4
02/12/2026,Alex,Driver,103,146,1.42,10.8,3100,233,255,-4.0,-2.0,1.2,3.2
02/12/2026,Alex,Driver,104,120,1.15,6.0,2000,150,190,30,-3,4,7
02/12/2026,Alex,7 Iron,80,108,1.35,17.5,6800,148,155,"3.2",1,2,1
02/12/2026,Alex,7 Iron,80,107,1.34,17.0,6900,146,152,5.1,1,2,1
02/12/2026,Alex,7 Iron,81,109,1.35,18.0,6700,150,156,8.0,1,2,1`

describe('parseSimCsv', () => {
  it('reads a TrackMan export with a units row', () => {
    const r = parseSimCsv(trackman)
    expect(r.source).toBe('TrackMan')
    expect(r.shots).toHaveLength(7)
    expect(r.shots[0]).toMatchObject({ club: 'DR', carry: 238, total: 262, side: 18.5, ballSpeed: 148, clubSpeed: 104, path: -2.1, face: 2.4 })
  })
  it('reads a Garmin export with L and R and metres', () => {
    const csv = `Date,Club Type,Club Speed (km/h),Ball Speed (km/h),Carry Distance (m),Total Distance (m),Carry Deviation Distance (m)
2026-12-02,7 Iron,129,174,135,141,3.0 L
2026-12-02,7 Iron,130,175,137,143,R 2.0`
    const r = parseSimCsv(csv)
    expect(r.source).toBe('Garmin')
    expect(r.shots[0].club).toBe('7i')
    expect(r.shots[0].carry).toBeCloseTo(147.6, 0)
    expect(r.shots[0].side).toBeLessThan(0)
    expect(r.shots[1].side).toBeGreaterThan(0)
  })
  it('reads semicolons with decimal commas', () => {
    const r = parseSimCsv('Club;Carry;Side;Ball Speed;Club Speed\nPW;112,5;-3,2;90;70\n56°;85;1;70;60')
    expect(r.shots.map((s) => [s.club, s.carry, s.side])).toEqual([
      ['PW', 112.5, -3.2],
      ['56°', 85, 1],
    ])
  })
  it('explains when the file has no carry column', () => {
    expect(parseSimCsv('Name,Score\nA,72').problem).toMatch(/Carry/)
  })
})

describe('clubs', () => {
  it('recognises the usual names', () => {
    expect(['Driver', 'Dr', '3 Wood', '3W', 'Hybrid 4', '4H', '7i', 'Iron7', 'I7', '7 Iron', 'PW', 'Sand Wedge', '52°', 'Putter'].map(clubKey)).toEqual([
      'DR', 'DR', '3W', '3W', '4H', '4H', '7i', '7i', '7i', '7i', 'PW', 'SW', '52°', null,
    ])
  })
  it('leaves out mishits and spots overlapping clubs', () => {
    const c = summariseClubs(parseSimCsv(trackman).shots)
    const dr = c.find((x) => x.club === 'DR')!
    expect(dr.mishits).toBe(1)
    expect(dr.carry).toBe(238)
    const shots: SimShot[] = [148, 149, 150, 146, 147, 148].map((carry, i) => ({ club: i < 3 ? '7i' : '6i', carry }))
    expect(gapping(summariseClubs(shots))[0]).toMatchObject({ kind: 'overlap' })
  })
})

describe('simDrills', () => {
  it('gives a slice drill when the face is open to the path', () => {
    const d = simDrills(summariseClubs(parseSimCsv(trackman).shots), null)
    expect(d[0].title).toMatch(/slice/i)
    expect(d.every((x) => x.area === 'long' || x.area === 'approach')).toBe(true)
  })
  it('ties approach misses on the course to carry distances', () => {
    const s = summarise([])
    s.rounds = 3
    s.approachByBand = s.approachByBand.map((b) => (b.band === '125-150' ? { ...b, shots: 6, greens: 1, topMiss: 'short', topMissShare: 0.8 } : b))
    const d = simDrills(summariseClubs(parseSimCsv(trackman).shots), s)
    const ladder = d.find((x) => x.title.includes('carry ladder'))!
    expect(ladder.why).toMatch(/miss short from 125–150 yds/)
    expect(ladder.why).toMatch(/7 iron carries 148/)
  })
  it('gives a swing-length drill for misses inside 100 yards', () => {
    const s = summarise([])
    s.rounds = 3
    s.approachByBand = s.approachByBand.map((b) => (b.band === '50-75' ? { ...b, shots: 5, greens: 1, topMiss: 'short', topMissShare: 0.75 } : b))
    const d = simDrills(summariseClubs(parseSimCsv(trackman).shots), s)
    expect(d.find((x) => x.title.includes('clock drill'))!.why).toBe('On the course you mostly miss short from 50–75 yds, hitting 1 of 5 greens.')
    expect(d.some((x) => x.title.includes('carry ladder'))).toBe(false)
  })
})
