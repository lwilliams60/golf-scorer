/** Marks the page as scrolled, so the strip behind the iPhone clock only shows when there is text to hide. */
export function coverClock() {
  const mark = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 0)
  window.addEventListener('scroll', mark, { passive: true })
  mark()
}
