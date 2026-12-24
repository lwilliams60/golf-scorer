/**
 * What the swing coach looks for at each P position, from each camera angle: the coach's written standard.
 * Built on the general ideas of flat lead wrist, clubhead lag and a straight plane line, in our own words.
 * Only things a still picture can show are listed, and the ranges are deliberately broad.
 */
import type { Angle } from './swing'

export interface Check {
  /** What is being looked at. */
  look: string
  good: string
  /** Outside the range, and so worth raising if it also shows up later or in the numbers. */
  work: string
}

export const CHECKS: Record<Angle, Record<string, Check[]>> = {
  dtl: {
    P1: [
      { look: 'Posture', good: 'bends from the hips with a fairly straight back and soft knees', work: 'rounded or upright back, or weight clearly on the heels or toes' },
      { look: 'Arms', good: 'hang roughly under the shoulders', work: 'reaching for the ball, or hands jammed close to the legs' },
    ],
    P2: [
      { look: 'Clubhead', good: 'roughly covers the hands or sits just outside them', work: 'well inside, behind the hands, or lifted well outside them' },
      { look: 'Clubface', good: 'toe up, or tilted to match the back', work: 'clearly facing the sky or the ground' },
    ],
    P3: [
      { look: 'Plane', good: 'the grip end points somewhere between the ball and the toes', work: 'grip end points well beyond the ball (too flat) or at the feet (too upright)' },
      { look: 'Posture', good: 'back angle close to address', work: 'standing up or dipping' },
    ],
    P4: [
      { look: 'Posture', good: 'back angle close to address, hips still the same distance from the ball', work: 'clearly standing up, or hips moved towards the ball' },
      { look: 'Shaft', good: 'points roughly along the target line, a little laid off is normal when short of level', work: 'well across the line or well laid off, and still off plane at P5 or P6' },
      { look: 'Lead wrist and face', good: 'back of the lead wrist about in line with the forearm, face close to matching it', work: 'clearly cupped with an open face, or bowed with a shut one, when start direction or curve agrees' },
    ],
    P5: [
      { look: 'Plane', good: 'shaft the same steepness as P3 or a little shallower, passing near the trail shoulder or upper arm', work: 'shaft clearly steeper than P3 and the hands pushed out towards the ball' },
      { look: 'Hips', good: 'stay back where they were at address', work: 'move towards the ball' },
    ],
    P6: [
      { look: 'Clubhead', good: 'roughly covers the hands', work: 'well outside the hands (over the top) or well behind them (stuck)' },
      { look: 'Trail arm', good: 'elbow in front of the trail hip and still bent', work: 'elbow trapped behind the body, or already straight' },
    ],
    P7: [
      { look: 'Posture', good: 'back angle near address, hips back and opening', work: 'standing up with the hips closer to the ball' },
      { look: 'Shaft', good: 'close to its address angle, a little higher is normal', work: 'handle much higher than at address' },
    ],
    P8: [{ look: 'Club path', good: 'the club swings back to the inside with the chest turning', work: 'hands thrown well out towards the target line, or dragged sharply across the body' }],
    P9: [{ look: 'Plane', good: 'the club exits over the lead shoulder area with the back still a little tilted', work: 'arms pulled in and bent close to the body' }],
    P10: [{ look: 'Balance', good: 'tall, steady and on the lead foot', work: 'falling towards the ball or back' }],
  },
  face: {
    P1: [
      { look: 'Ball position', good: 'about the middle for short irons, moving towards the lead heel for the driver', work: 'clearly outside that for the club given' },
      { look: 'Setup', good: 'feet about shoulder width, wider for the driver, hands level with the ball or slightly ahead', work: 'very narrow or wide, or hands well behind the ball' },
    ],
    P2: [{ look: 'Takeaway', good: 'arms, club and chest move together with the lead arm long', work: 'hands flick the club back, or the body sways away from the target' }],
    P3: [{ look: 'Wrist set', good: 'the club has started to hinge, making roughly an L with the lead arm', work: 'no hinge, or lead arm folding' }],
    P4: [
      { look: 'Turn', good: 'a full turn for this player, with the shoulders turned clearly more than the hips', work: 'short turn or all arms, when distance is down or the club comes over the top' },
      { look: 'Head and hips', good: 'little sideways movement from address', work: 'sway away from the target or lean towards it, when strike or low point suffers' },
      { look: 'Lead arm', good: 'comfortably long, a slight bend is fine', work: 'clearly collapsed' },
    ],
    P5: [
      { look: 'Lag', good: 'angle between lead arm and shaft as small as at the top, or smaller', work: 'angle already opening out (casting)' },
      { look: 'Lower body', good: 'pressure and hips moving towards the target before the arms', work: 'weight hanging on the trail foot' },
    ],
    P6: [{ look: 'Lag', good: 'hands about level with the trail thigh or further on when the shaft is level', work: 'hands still well behind the trail leg when the shaft is level' }],
    P7: [
      { look: 'Lead wrist and shaft', good: 'lead wrist flat, hands ahead of the ball with irons and about level with the driver', work: 'lead wrist cupped with the clubhead passing the hands' },
      { look: 'Body', good: 'hips forward of address and opening, head about level with or behind the ball', work: 'weight on the trail foot, or head well ahead of the ball' },
    ],
    P8: [{ look: 'Extension', good: 'both arms long, with lead arm and club close to one line', work: 'lead elbow bent back, or lead wrist already folded' }],
    P9: [{ look: 'Weight', good: 'mostly on the lead foot with the chest turning through', work: 'hanging back on the trail foot' }],
    P10: [{ look: 'Balance', good: 'steady on the lead foot, chest facing the target or past it', work: 'falling back or unable to hold it' }],
  },
}

export const checkLines = (angle: Angle): string[] => Object.entries(CHECKS[angle]).flatMap(([p, cs]) => cs.map((c) => `- ${p} ${c.look}. Good: ${c.good}. Work on: ${c.work}.`))
