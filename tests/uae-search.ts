// UAE property search: grouped public results, clean fallbacks when the provider refuses, staff only.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-uae-search-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { setWebSearchFetcherForTests, searchWeb } = await import('../src/server/integrations/web-search')
const { getSetting, setSettings } = await import('../src/server/settings')

const hit = (url: string, title: string) =>
  `<div><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}">${title}</a><a class="result__snippet">Snippet</a></div>`
const asked: string[] = []
let status = 200
let app: any
try {
  syncSchema()
  await seedReference()
  app = await buildApp()
  setWebSearchFetcherForTests(async (url) => {
    asked.push(new URL(url).searchParams.get('q') || '')
    const ad = '<a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x.com">Ad</a>'
    return new Response(
      ad + hit('https://www.bayut.com/for-sale/jvc', 'JVC on Bayut') + hit('https://dubai.dubizzle.com/jvc', 'JVC on Dubizzle') + hit('https://notbayut.com/x', 'Other'),
      { status },
    )
  })
  const login = await app.inject({
    method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' },
    payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
  })
  assert.equal(login.statusCode, 200, login.body)
  const headers = { authorization: `Bearer ${login.json().token}`, 'x-swk-client': 'native' }
  const get = (group: string, term: string, h: Record<string, string> = headers) =>
    app.inject({ method: 'GET', url: `/api/v1/utilities/uae-search?group=${group}&q=${encodeURIComponent(term)}`, headers: h })

  assert.equal((await get('portals', 'JVC', {})).statusCode, 401, 'staff only')
  assert.equal((await get('nope', 'JVC')).statusCode, 400)
  assert.equal(asked.length, 0, 'refused requests never reach the internet')

  let r = (await get('portals', 'JVC')).json()
  assert.equal(r.ok, true)
  assert.deepEqual(r.results.map((x: any) => x.source), ['bayut.com', 'dubai.dubizzle.com'], 'only the portals: no ads, no lookalike domains')
  assert.match(asked[0]!, /site:bayut\.com OR site:dubizzle\.com OR site:propertyfinder\.ae/)
  assert.deepEqual(r.links.map((l: any) => l.label), ['Bayut', 'Dubizzle', 'Property Finder'])
  await get('portals', 'jvc')
  assert.equal(asked.length, 1, 'same search is served from cache')

  status = 202 // DuckDuckGo refusing the server
  r = (await get('mortgage', 'JVC')).json()
  assert.deepEqual([r.ok, r.results.length], [false, 0])
  assert.match(r.links[0].url, /^https:\/\/www\.google\.com\/search\?q=JVC%20mortgage/, 'direct link still offered')
  status = 200
  assert.equal((await get('mortgage', 'JVC')).json().ok, true, 'a refusal is not cached')

  const before = asked.length
  r = (await get('swk', 'Marina')).json()
  assert.ok(r.results.some((x: any) => /marina/i.test(x.title)), 'our own area guide')
  assert.equal(asked.length, before, 'own data does not go to the internet')

  let body: any
  setWebSearchFetcherForTests(async (_url, init) => {
    body = JSON.parse(String(init?.body))
    return new Response('{"results":[]}')
  })
  setSettings({ web_search_provider: 'tavily', web_search_api_key: 'test' })
  await searchWeb('JVC', { sites: ['bayut.com'] })
  assert.deepEqual([body.query, body.include_domains], ['JVC', ['bayut.com']])
  setSettings({ web_search_provider: 'duckduckgo', web_search_api_key: '' })
  process.env.WEB_SEARCH_PROVIDER = 'brave'
  process.env.WEB_SEARCH_API_KEY = 'env-key'
  let sentKey = ''
  setWebSearchFetcherForTests(async (_url, init) => {
    sentKey = new Headers(init?.headers).get('x-subscription-token') || ''
    return new Response('{"web":{"results":[]}}')
  })
  assert.equal((await searchWeb('JVC')).provider, 'brave')
  assert.equal(sentKey, 'env-key', '.env key is used')
  delete process.env.WEB_SEARCH_PROVIDER
  delete process.env.WEB_SEARCH_API_KEY

  // Free services: each key is tried in turn, a used-up one rests, and only the Admin sees any of it.
  const jsonOf: Record<string, unknown> = {
    'api.tavily.com': { results: [{ title: 'T', url: 'https://www.bayut.com/t', content: 'text' }] },
    'api.exa.ai': { results: [{ title: 'T', url: 'https://www.bayut.com/t', highlights: ['text'] }] },
    'api.parallel.ai': { results: [{ title: 'T', url: 'https://www.bayut.com/t', excerpts: ['text'] }] },
    'api.firecrawl.dev': { data: { web: [{ title: 'T', url: 'https://www.bayut.com/t', description: 'text' }] } },
    'api.llmlayer.dev': { results: [{ title: 'T', link: 'https://www.bayut.com/t', snippet: 'text' }] },
  }
  const hosts: string[] = []
  let refuse: string[] = []
  setWebSearchFetcherForTests(async (url) => {
    const host = new URL(url).hostname
    hosts.push(host)
    if (refuse.includes(host)) return new Response('{}', { status: 432 })
    return new Response(jsonOf[host] ? JSON.stringify(jsonOf[host]) : hit('https://www.bayut.com/t', 'T'))
  })
  for (const id of ['tavily', 'exa', 'parallel', 'firecrawl', 'llmlayer']) {
    setSettings({ [`web_search_${id}_key`]: `${id}-1` })
    const one = await searchWeb('JVC', { sites: ['bayut.com'] })
    assert.equal(one.provider, id)
    assert.deepEqual(one.results, [{ title: 'T', url: 'https://www.bayut.com/t', snippet: 'text', source: 'bayut.com' }], id)
    setSettings({ [`web_search_${id}_key`]: '' })
  }
  setSettings({ web_search_tavily_key: 'used-up', web_search_exa_key: 'good' })
  refuse = ['api.tavily.com']
  hosts.length = 0
  assert.equal((await searchWeb('JVC')).provider, 'exa', 'next service takes over')
  await searchWeb('Marina')
  assert.deepEqual(hosts, ['api.tavily.com', 'api.exa.ai', 'api.exa.ai'], 'the used-up key is not asked again')
  refuse = ['api.tavily.com', 'api.exa.ai']
  setSettings({ web_search_exa_key: 'used-up-too' })
  assert.equal((await searchWeb('Marina')).provider, 'duckduckgo', 'DuckDuckGo is the last resort')

  const signIn = async (email: string, password: string) => ({
    authorization: `Bearer ${(await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password } })).json().token}`,
    'x-swk-client': 'native',
  })
  const admin = await signIn(config.accounts.adminSwkEmail, config.accounts.adminSwkPassword)
  const call = (method: string, url: string, h: Record<string, string>, payload?: unknown) => app.inject({ method, url, headers: h, payload })
  // The search itself is for every staff member, on the web too.
  const web = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'x-swk-client': 'web' }, payload: { email: 'talha@swk.properties', password: config.accounts.bdmPassword } })
  assert.equal(web.statusCode, 200, web.body)
  const staffWeb = { cookie: String(web.headers['set-cookie']).split(';')[0]!, 'x-swk-client': 'web' }
  assert.equal((await get('portals', 'Arjan', staffWeb)).statusCode, 200, 'restricted staff can search from the web')

  const adminView = await call('GET', '/api/integrations', admin)
  assert.equal(adminView.statusCode, 200, adminView.body)
  const section = adminView.json().sections.find((x: any) => x.key === 'web_search')
  assert.equal(section.values.web_search_tavily_key, '********', 'the key itself is never shown')
  assert.ok(!adminView.body.includes('used-up'))
  const ownerView = await call('GET', '/api/integrations', headers)
  assert.equal(ownerView.statusCode, 200)
  assert.ok(!ownerView.body.includes('web_search'), 'hidden from the Owner')
  assert.ok(!(await call('GET', '/api/admin/settings', headers)).body.includes('web_search'))
  await call('PUT', '/api/admin/settings', headers, { web_search_exa_key: 'not-allowed' })
  assert.equal(getSetting('web_search_exa_key'), 'used-up-too', 'only the Admin can change a key')
  assert.equal((await call('PUT', '/api/admin/settings', admin, { web_search_exa_key: 'from-admin' })).statusCode, 200)
  assert.equal(getSetting('web_search_exa_key'), 'from-admin')
  assert.equal((await call('POST', '/api/integrations/web_search/test', headers)).statusCode, 400)
  refuse = ['api.tavily.com']
  const tested = (await call('POST', '/api/integrations/web_search/test', admin)).json()
  assert.equal(tested.ok, false)
  assert.match(tested.error, /Tavily: .*432 · Exa works/)
  console.log('uae-search: all checks passed')
} finally {
  setWebSearchFetcherForTests(null)
  await app?.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
