import lake from '../assets/lake.jpg'

/** The course photo used behind the first screen and the main headers. */
export const photo = { backgroundImage: `url(${lake})` }

/** The photo's licence (CC BY 2.0) asks for this credit. */
export function PhotoCredit() {
  return (
    <p className="muted small" style={{ marginTop: 32 }}>
      Course photo:{' '}
      <a href="https://www.flickr.com/photos/seanhobson/9269014447" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
        “Canada #golf” by Sean Hobson
      </a>
      ,{' '}
      <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
        CC BY 2.0
      </a>
      , cropped with a lighter sky.
    </p>
  )
}
