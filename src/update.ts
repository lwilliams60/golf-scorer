/** Screens with nothing half done on them, so they can be reloaded at any time. */
const RESTING = ['', 'rounds', 'new']

/**
 * Moves the app to a new version as soon as it can without losing anything.
 *
 * The phone opens its saved copy of the app and fetches a new version behind it. Without this, that version only shows the
 * next time the app is opened from scratch, which can be days on an iPhone because it keeps the app open in the background.
 */
export function keepUpToDate() {
  const sw = navigator.serviceWorker
  if (!sw) return
  // The first visit isn't an update: the page is already the newest version.
  let installed = Boolean(sw.controller)
  let ready = false
  let touched = false

  const resting = () => RESTING.includes(location.hash.slice(1).split('/')[0]) && !document.querySelector('[role=dialog]')
  const update = () => {
    if (ready && (!touched || resting())) location.reload()
  }
  sw.addEventListener('controllerchange', () => {
    ready = installed
    installed = true
    update()
  })
  for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, () => (touched = true), { capture: true, passive: true })
  // Changing screen leaves nothing half done either.
  window.addEventListener('hashchange', () => ready && location.reload())

  sw.register('/sw.js')
    .then((reg) => {
      // An iPhone keeps the app open in the background, so look again each time it comes back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {})
      })
    })
    .catch(() => {})
}
