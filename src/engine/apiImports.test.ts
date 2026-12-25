import { describe, expect, it } from 'vitest'

// Vercel runs api/*.ts as plain Node ES modules, which need the .js on every relative import
// that survives compilation. Without it the function crashes before it runs.
const files = import.meta.glob<string>(['/api/*.ts', '/src/**/*.ts'], { query: '?raw', import: 'default', eager: true })

function resolve(from: string, spec: string) {
  const parts = from.split('/').slice(0, -1)
  for (const p of spec.replace(/\.js$/, '').split('/')) {
    if (p === '..') parts.pop()
    else if (p !== '.') parts.push(p)
  }
  return parts.join('/') + '.ts'
}

function walk(file: string, seen = new Set<string>(), bad: string[] = []) {
  if (seen.has(file)) return bad
  seen.add(file)
  const src = files[file]
  if (src == null) return [...bad, `${file}: not found`]
  for (const m of src.matchAll(/^import (?!type )[^;]*? from '(\.[^']+)'/gm)) {
    if (!m[1].endsWith('.js')) bad.push(`${file}: '${m[1]}'`)
    walk(resolve(file, m[1]), seen, bad)
  }
  return bad
}

describe('server functions', () => {
  for (const f of ['/api/coach.ts', '/api/sim-photo.ts', '/api/courses.ts', '/api/swing.ts', '/api/_signedIn.ts'])
    it(`${f} imports work in Node`, () => {
      expect(walk(f)).toEqual([])
    })
})
