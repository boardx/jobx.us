// Publish changed public employer URLs only. Never send orders, query parameters, customer details or tokens.
import { readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const key = readdirSync('public')
  .find((f) => /^[0-9a-f]{32}\.txt$/.test(f))
  ?.slice(0, -4)
assert.ok(key)
const host = 'jobx.us',
  base = 'https://' + host
const read = async (path) => {
  const r = await fetch(base + path, { signal: AbortSignal.timeout(30000), redirect: 'error' })
  assert.equal(r.status, 200, path)
  return r.text()
}
assert.equal((await read('/' + key + '.txt')).trim(), key)
const xml = await read('/sitemap.xml')
const pages = [
  ...xml.matchAll(/<loc>https:\/\/jobx\.us(\/(?:kit|interview-guides(?:\/[a-z0-9-]+)?))<\/loc>/g),
].map((m) => m[1])
assert(pages.includes('/kit') && pages.includes('/interview-guides') && pages.length >= 5)
const urlList = [...new Set(pages.map((p) => base + p))]
await Promise.all(
  urlList.map(async (p) =>
    assert.equal(
      (await fetch(p, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(20000) })).status,
      200,
      p,
    ),
  ),
)
console.log({ urlList })
if (process.argv.includes('--publish')) {
  const r = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ host, key, urlList }),
  })
  console.log('IndexNow', r.status)
  assert.ok([200, 202].includes(r.status), 'Indexing submission not acknowledged')
}
