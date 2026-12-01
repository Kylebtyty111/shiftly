import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
const failures = []
async function inspect(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.name === 'tests') continue
    const file = path.join(folder, entry.name)
    if (entry.isDirectory()) {
      await inspect(file)
      continue
    }
    if (!/\.(tsx?|css)$/.test(file)) continue
    const text = await readFile(file, 'utf8')
    for (const pattern of [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\s*=/,
      /\beval\s*\(/,
      /\bnew Function\b/,
      /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/,
      /\b(localStorage|sessionStorage)\b/,
      /\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/,
      /sendBeacon\s*\(/,
      /https?:\/\/(?!www\.w3\.org\/2000\/svg)/,
    ]) {
      if (pattern.test(text)) failures.push(`${file}: ${pattern}`)
    }
  }
}
await inspect('src')
const html = await readFile('index.html', 'utf8')
if (
  !html.includes("script-src 'self';") ||
  !html.includes("form-action 'none'") ||
  !html.includes("object-src 'none'")
)
  failures.push('Missing restrictive CSP')
if (/<script[^>]+src=["']https?:/i.test(html)) failures.push('Remote executable script')
const ignore = await readFile('.gitignore', 'utf8')
for (const required of [
  'backups/',
  'user-data/',
  '.local-data/',
  'Shiftly_Backup_*.json',
  'Shiftly_*.csv',
  'Shiftly_*.ics',
])
  if (!ignore.includes(required)) failures.push(`Missing Git exclusion: ${required}`)
const config = await readFile('vite.config.ts', 'utf8')
if (!config.includes("registerType: 'prompt'") || !config.includes('skipWaiting: false'))
  failures.push('Update activation must remain explicit')
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else
  console.log(
    'Security policy checks passed: local storage, CSP, explicit updates, no outgoing data APIs or remote scripts.',
  )
