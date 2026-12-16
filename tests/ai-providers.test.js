// AI 프로바이더 설정: ⋯ 메뉴 › 설정 › AI 프로바이더. OpenAI · OpenRouter 키와 기본 모델을 이 브라우저(localStorage)에만 저장하고
// 문서 · 저장 파일에는 넣지 않는다(로컬 모델 칸은 ai-local.test.js). 연결 확인은 프로바이더 주소를 가로채 가짜 응답으로 본다(네트워크를 쓰지 않는다).
const H = require('./lib/harness'), { ok, eq } = H
const OPENAI_KEY = 'sk-test-openai-1234567890abcd'
const OR_KEY = 'sk-or-v1-test-openrouter-wxyz'
const LS = 'offidia:ai-providers'
;(async () => {
  // 일부러 돌려준 401 응답은 브라우저가 콘솔 오류로 찍는다
  const { browser, page, errs } = await H.open({ kind: 'empty+hook', edit: true, ignore: /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|status of 401/ })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const ls = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), LS)
  const n = (sel) => page.locator(sel).count()

  // ---- 가짜 프로바이더 ----
  const seen = [] // [{ url, method, auth }]
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
  const json = (route, status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  await page.route(/^https:\/\/(api\.openai\.com|openrouter\.ai)\//, (route) => {
    const req = route.request(), url = req.url()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const auth = req.headers().authorization || ''
    seen.push({ url, method: req.method(), auth })
    if (url === 'https://api.openai.com/v1/models') {
      if (auth !== 'Bearer ' + OPENAI_KEY) return json(route, 401, { error: { message: 'Incorrect API key provided' } })
      return json(route, 200, { object: 'list', data: [{ id: 'gpt-b', object: 'model' }, { id: 'gpt-a', object: 'model' }, { id: 'text-embed', object: 'model' }] })
    }
    if (url === 'https://openrouter.ai/api/v1/key') {
      if (auth !== 'Bearer ' + OR_KEY) return json(route, 401, { error: { code: 401, message: 'No auth credentials found' } })
      return json(route, 200, { data: { label: 'sk-or-v1-tes...xyz', usage: 1.5, limit: 10, limit_remaining: 8.5, is_free_tier: false } })
    }
    if (url === 'https://openrouter.ai/api/v1/models') return json(route, 200, { data: [{ id: 'openai/gpt-x' }, { id: 'anthropic/claude-x' }] })
    return json(route, 404, { error: { message: 'not found' } })
  })

  const openMore = async () => { await page.click('.ws-name'); await page.waitForSelector('.menu') }
  const openDialog = async () => {
    await openMore()
    await page.click('.menu .item:has-text("AI 프로바이더")')
    await page.waitForSelector('.modal.ai-modal')
  }
  const sec = (id) => `.ai-prov[data-provider="${id}"]`
  const msg = (id) => page.locator(`${sec(id)} .ai-msg`).textContent()
  const waitMsg = (id, re) => page.waitForFunction(([s, r]) => new RegExp(r).test((document.querySelector(s + ' .ai-msg') || {}).textContent || ''), [sec(id), re.source])

  // ---- 메뉴 항목 ----
  await openMore()
  const item = await page.evaluate(() => { const it = [...document.querySelectorAll('.menu .item')].find((e) => e.textContent.includes('AI 프로바이더')); return it && { text: it.textContent, icon: (it.querySelector('.ic svg') || {}).dataset?.icon } })
  ok(item && /키를 넣지 않음/.test(item.text), 'menu: AI 프로바이더 item shows "no key" hint', item)
  eq('menu: item uses key-round icon', item && item.icon, 'key-round')
  await page.keyboard.press('Escape')

  // ---- 대화상자 ----
  await openDialog()
  eq('dialog: provider sections (cloud three + local)', await page.evaluate(() => [...document.querySelectorAll('.ai-prov')].map((e) => e.dataset.provider)), ['openai', 'openrouter', 'anthropic', 'local'])
  eq('dialog: key inputs are password fields', await page.evaluate(() => [...document.querySelectorAll('.ai-key')].map((e) => e.type)), ['password', 'password', 'password', 'password'])
  ok(await page.evaluate(() => document.activeElement && document.activeElement.matches('.ai-prov[data-provider="openai"] .ai-key')), 'dialog: focus starts in the first empty key field')
  ok(await page.evaluate(() => [...document.querySelectorAll('.ai-verify')].every((b) => b.disabled)), 'dialog: verify is disabled without a key')
  const links = await page.evaluate(() => [...document.querySelectorAll('.ai-link')].map((a) => [a.href, a.target, a.rel]))
  ok(links.length === 3 && links.every(([href, t, rel]) => /^https:\/\//.test(href) && t === '_blank' && /noopener/.test(rel)), 'dialog: key pages open in a new tab with noopener', links)
  await page.screenshot({ path: H.tmp('shot-ai-empty.png') })

  // 보이기 단추
  await page.fill(`${sec('openai')} .ai-key`, OPENAI_KEY)
  await page.click(`${sec('openai')} .ai-eye`)
  eq('eye: shows the key as text', await page.getAttribute(`${sec('openai')} .ai-key`, 'type'), 'text')
  await page.click(`${sec('openai')} .ai-eye`)
  eq('eye: hides it again', await page.getAttribute(`${sec('openai')} .ai-key`, 'type'), 'password')
  ok(/새 키 …abcd/.test(await page.locator(`${sec('openai')} .ai-state`).textContent()), 'state: new key shows only the last four characters', await page.locator(`${sec('openai')} .ai-state`).textContent())

  // 다른 곳의 키처럼 보이면 알린다
  await page.fill(`${sec('openrouter')} .ai-key`, OPENAI_KEY)
  ok(/OpenAI 키처럼/.test(await msg('openrouter')), 'warn: OpenAI-looking key in the OpenRouter field', await msg('openrouter'))
  await page.fill(`${sec('openrouter')} .ai-key`, 'sk-or-wrong')

  // 연결 확인: OpenAI 성공 → 모델 목록
  await page.click(`${sec('openai')} .ai-verify`)
  await waitMsg('openai', /연결됨|HTTP|맞지|연결하지/)
  ok(/연결됨 · 모델 3개/.test(await msg('openai')), 'verify openai: success with model count', await msg('openai'))
  eq('verify openai: datalist filled (sorted)', await page.evaluate(() => [...document.querySelectorAll('#ai-models-openai option')].map((o) => o.value)), ['gpt-a', 'gpt-b', 'text-embed'])
  ok(seen.some((r) => r.url === 'https://api.openai.com/v1/models' && r.auth === 'Bearer ' + OPENAI_KEY), 'verify openai: key sent as a bearer token to api.openai.com', seen)
  // 연결 확인: OpenRouter 실패(401)
  await page.click(`${sec('openrouter')} .ai-verify`)
  await waitMsg('openrouter', /연결됨|HTTP|맞지|연결하지/)
  ok(/키가 맞지 않거나/.test(await msg('openrouter')) && (await page.locator(`${sec('openrouter')} .ai-msg.err`).count()) === 1, 'verify openrouter: 401 shows an error', await msg('openrouter'))
  // 고친 키로 성공 → 한도와 모델 목록
  await page.fill(`${sec('openrouter')} .ai-key`, OR_KEY)
  await page.click(`${sec('openrouter')} .ai-verify`)
  await waitMsg('openrouter', /연결됨|HTTP|맞지|연결하지/)
  ok(/연결됨 · 남은 한도 \$8\.5 · 모델 2개/.test(await msg('openrouter')), 'verify openrouter: success with remaining limit and models', await msg('openrouter'))
  ok(!seen.some((r) => r.url.endsWith('/api/v1/models') && r.auth), 'verify openrouter: public model list is fetched without the key', seen.filter((r) => r.url.endsWith('/models')))
  ok(seen.every((r) => (r.auth.includes(OPENAI_KEY) ? r.url.startsWith('https://api.openai.com/') : true) && (r.auth.includes(OR_KEY) ? r.url.startsWith('https://openrouter.ai/') : true)), 'verify: each key goes only to its own provider', seen)
  await page.fill(`${sec('openrouter')} .ai-model`, 'anthropic/claude-x')
  await page.selectOption('.ai-active', 'openrouter')
  await page.screenshot({ path: H.tmp('shot-ai-filled.png') })

  // 취소하면 저장하지 않는다
  await page.keyboard.press('Escape')
  await page.waitForSelector('.modal.ai-modal', { state: 'detached' })
  eq('cancel: nothing saved', await ls(), null)

  // ---- 저장 ----
  const rev0 = await page.evaluate(() => window.offidia.status().rev)
  await openDialog()
  eq('reopen after cancel: fields are empty again', await page.inputValue(`${sec('openai')} .ai-key`), '')
  await page.fill(`${sec('openai')} .ai-key`, '  ' + OPENAI_KEY + '  ')
  await page.fill(`${sec('openai')} .ai-model`, 'gpt-a')
  await page.fill(`${sec('openrouter')} .ai-key`, OR_KEY)
  await page.selectOption('.ai-active', 'openrouter')
  await page.focus(`${sec('openai')} .ai-key`)
  await page.keyboard.press('Enter') // 키 칸의 Enter = 저장
  await page.waitForSelector('.modal.ai-modal', { state: 'detached' })
  eq('save: settings in localStorage (trimmed)', await ls(), { openai: { key: OPENAI_KEY, model: 'gpt-a' }, openrouter: { key: OR_KEY }, active: 'openrouter' })
  ok(/OpenRouter 사용 중/.test(await page.locator('.toast').textContent()), 'save: toast names the active provider', await page.locator('.toast').textContent())
  eq('aiProvider(): active provider', await ev('aiProvider()'), { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', key: OR_KEY, model: '' })
  eq('aiProvider("openai"): a specific provider', await ev('aiProvider("openai").model'), 'gpt-a')
  eq('aiHeaders(): bearer + json', await ev('aiHeaders(aiProvider())'), { Authorization: 'Bearer ' + OR_KEY, 'Content-Type': 'application/json' })

  // 키는 문서 · 저장 파일 · 내보내기에 들어가지 않는다
  const leak = await page.evaluate(([a, b]) => {
    const texts = { doc: JSON.stringify(window.offidia.doc()), docText: window.offidia.docText(), serialize: window.offidia.serialize() }
    return Object.entries(texts).filter(([, t]) => t.includes(a) || t.includes(b)).map(([k]) => k)
  }, [OPENAI_KEY, OR_KEY])
  eq('no leak: keys are not in doc / docText / serialized file', leak, [])
  const files = await page.evaluate(async () => (await window.offidia.exportFiles({ format: 'html', scope: 'all' })).map((f) => (typeof f.data === 'string' ? f.data : '')).join('\n'))
  ok(!files.includes(OPENAI_KEY) && !files.includes(OR_KEY), 'no leak: keys are not in exported files')
  eq('no doc change: saving settings does not touch the document', await page.evaluate(() => window.offidia.status().rev), rev0)

  // 메뉴 힌트
  await openMore()
  ok(/OpenRouter 사용 중/.test(await page.locator('.menu .item:has-text("AI 프로바이더")').textContent()), 'menu: hint shows the active provider')
  await page.keyboard.press('Escape')

  // 다시 열면 저장된 값
  await openDialog()
  eq('reopen: saved values restored', await page.evaluate(() => [...document.querySelectorAll('.ai-prov')].map((s) => [s.querySelector('.ai-key').value, s.querySelector('.ai-model').value])), [[OPENAI_KEY, 'gpt-a'], [OR_KEY, ''], ['', ''], ['', '']])
  eq('reopen: active provider restored', await page.inputValue('.ai-active'), 'openrouter')
  ok(/저장된 키 …abcd/.test(await page.locator(`${sec('openai')} .ai-state`).textContent()), 'reopen: state shows the saved key tail')

  // 고른 곳의 키를 지우면 키가 있는 곳이 기본이 된다
  await page.click(`${sec('openrouter')} .ai-clear`)
  ok(/저장하면 키를 지웁니다/.test(await page.locator(`${sec('openrouter')} .ai-state`).textContent()), 'clear: state warns the key will be removed on save')
  await page.click('.modal .acts button.primary')
  await page.waitForSelector('.modal.ai-modal', { state: 'detached' })
  eq('clear: active falls back to the provider that has a key', await ls(), { openai: { key: OPENAI_KEY, model: 'gpt-a' }, active: 'openai' })

  // 모두 지우면 저장 자리도 지운다
  await openDialog()
  await page.click(`${sec('openai')} .ai-clear`)
  await page.click('.modal .acts button.primary')
  await page.waitForSelector('.modal.ai-modal', { state: 'detached' })
  eq('clear all: localStorage entry removed', await ls(), null)
  eq('clear all: aiProvider() is null', await ev('aiProvider()'), null)

  // 망가진 저장 값도 견딘다
  await page.evaluate((k) => localStorage.setItem(k, '{"active":"nope","openai":{"key":42},"openrouter":"x"}'), LS)
  eq('robust: malformed storage reads as empty', await ev('aiSettings()'), { active: '', openai: { key: '', model: '' }, openrouter: { key: '', model: '' }, anthropic: { key: '', model: '' }, local: { key: '', model: '', base: '' } })
  await page.evaluate((k) => localStorage.removeItem(k), LS)

  // 보기 모드에서도 열린다(이 브라우저 설정)
  await page.evaluate(() => window.offidia.setMode('view'))
  await page.waitForSelector('body:not(.editing)')
  await openDialog()
  ok((await n('.ai-prov')) === 4, 'view mode: dialog opens')
  await page.keyboard.press('Escape')
  ok(!errs.length, 'no console errors (light)', errs.slice(0, 5))

  // 어두운 화면: 대화상자 모양
  const D = await H.open({ name: 'dark.html', colorScheme: 'dark' })
  await D.page.click('.ws-name'); await D.page.waitForSelector('.menu')
  await D.page.click('.menu .item:has-text("AI 프로바이더")'); await D.page.waitForSelector('.modal.ai-modal')
  const look = await D.page.evaluate(() => ({ input: getComputedStyle(document.querySelector('.ai-key')).backgroundColor, color: getComputedStyle(document.querySelector('.ai-key')).color }))
  const lum = (c) => (c.match(/\d+/g) || []).slice(0, 3).reduce((a, b) => a + +b, 0)
  ok(lum(look.input) < 200 && lum(look.color) > 400, 'dark: key field is dark with light text', look)
  await D.page.waitForTimeout(300) // 나타나는 움직임이 끝난 뒤에 찍는다
  await D.page.screenshot({ path: H.tmp('shot-ai-dark.png') })
  ok(!D.errs.length, 'no console errors (dark)', D.errs.slice(0, 5))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
