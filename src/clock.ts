/**
 * Keeps text off the iPhone clock. Marks the page as scrolled, so the strip behind the clock only shows when there is text to hide,
 * and passes on how far the keypad has pushed the page up. iPhones move the whole page then, taking the strip and the tabs with it.
 */
export function coverClock() {
  const root = document.documentElement
  const view = window.visualViewport
  const mark = () => {
    // Zooming in moves the view too, but then the tabs should stay where they are on the page.
    const up = view && Math.abs(view.scale - 1) < 0.01 ? Math.max(0, Math.round(view.offsetTop)) : 0
    root.style.setProperty('--pushed', `${up}px`)
    root.classList.toggle('scrolled', window.scrollY > 0 || up > 0)
  }
  window.addEventListener('scroll', mark, { passive: true })
  view?.addEventListener('scroll', mark)
  view?.addEventListener('resize', mark)
  mark()
}
