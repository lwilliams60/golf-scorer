/** Today's date on this phone as YYYY-MM-DD. toISOString() would give yesterday's between midnight and 1am in British Summer Time. */
export function today(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
