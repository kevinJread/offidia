// AI 채팅 · Anthropic(Claude): 사용자가 넣은 키로 Messages API를 브라우저에서 바로 부른다.
// api.anthropic.com은 가로채 가짜 응답(모델 목록 · SSE)을 돌려준다(네트워크를 쓰지 않는다).
const H = require('./lib/harness'), { ok, eq } = H
const KEY = 'sk-ant-api03-test-anthropic-1234abcd'
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true, ignore: /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|ERR_TUNNEL_CONNECTION_FAILED|status of 40[0-4]/ })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const sec = '.ai-prov[data-provider="anthropic"]'

  // ---- 가짜 Anthropic ----
  const reqs = [], gets = []
  let queue = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
  const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
  /** 대본 → SSE: { think, text, calls: [[이름, 인자]], stop, refusal } */
  let seq = 0
  const script = (r) => {
    const ev = [{ type: 'message_start', message: { id: 'msg_' + ++seq, type: 'message', role: 'assistant', content: [], model: 'claude-opus-5-5' } }]
    let i = 0
    if (r.think != null) {
      ev.push({ type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } },
        { type: 'content_block_delta', index: i, delta: { type: 'thinking_delta', thinking: r.think } },
        { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: 'sig-' + seq } },
        { type: 'content_block_stop', index: i }); i++
    }
    if (r.text) {
      ev.push({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } })
      for (const part of r.text.match(/[\s\S]{1,5}/g)) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: part } })
      ev.push({ type: 'content_block_stop', index: i }); i++
    }
    for (const [name, args] of r.calls || []) {
      const json = JSON.stringify(args)
      ev.push({ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: 'toolu_' + seq + '_' + i, name, input: {} } })
      for (const part of json.match(/[\s\S]{1,7}/g)) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: part } })
      ev.push({ type: 'content_block_stop', index: i }); i++
    }
    ev.push({ type: 'message_delta', delta: { stop_reason: r.refusal ? 'refusal' : r.calls ? 'tool_use' : 'end_turn', ...(r.refusal ? { stop_details: { type: 'refusal', category: 'cyber' } } : null) }, usage: { output_tokens: 9 } },
      { type: 'message_stop' })
    return sse(ev)
  }
  await page.route('https://api.anthropic.com/v1/**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (req.method() === 'GET') {
      gets.push({ url: req.url(), headers: req.headers() })
      if (req.headers()['x-api-key'] !== KEY) return route.fulfill({ status: 401, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) })
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ data: [{ id: 'claude-opus-5-5', type: 'model' }, { id: 'claude-haiku-4-5', type: 'model' }], has_more: false }) })
    }
    const body = JSON.parse(req.postData() || '{}')
    reqs.push({ body, headers: req.headers() })
    const r = queue.shift() || { text: '(대본 없음)' }
    if (r.error) return route.fulfill({ status: r.error[0], headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: r.error[1] } }) })
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: script(r) })
  })
  const last = () => reqs[reqs.length - 1]
  const idle = () => page.waitForFunction(() => document.querySelector('.ai-a') && !document.querySelector('.ai-a.busy'))
  const send = async (text) => { await page.fill('.ai-input', text); await page.press('.ai-input', 'Enter') }

  // ---- 설정: Anthropic 칸 · 키 경고 · 연결 확인 ----
  await ev('void openAiSettings()')
  await page.waitForSelector('.modal.ai-modal')
  ok(await page.locator(`${sec} b`).textContent() === 'Anthropic', 'settings: Anthropic section')
  eq('settings: key placeholder', await page.getAttribute(`${sec} .ai-key`, 'placeholder'), 'sk-ant-…')
  await page.fill(`${sec} .ai-key`, 'sk-proj-openai-key-123')
  ok(/OpenAI/.test(await page.locator(`${sec} .ai-msg`).textContent()), 'settings: an OpenAI key in the Anthropic box is flagged')
  await page.fill('.ai-prov[data-provider="openai"] .ai-key', KEY)
  ok(/Anthropic/.test(await page.locator('.ai-prov[data-provider="openai"] .ai-msg').textContent()), 'settings: an Anthropic key in the OpenAI box is flagged')
  await page.fill('.ai-prov[data-provider="openai"] .ai-key', '')
  await page.fill(`${sec} .ai-key`, KEY)
  await page.click(`${sec} .ai-verify`)
  await page.waitForFunction((s) => /연결됨|HTTP|키가/.test(document.querySelector(s + ' .ai-msg').textContent), sec)
  ok(/연결됨/.test(await page.locator(`${sec} .ai-msg`).textContent()), 'verify: models listed', await page.locator(`${sec} .ai-msg`).textContent())
  const g = gets[gets.length - 1]
  eq('verify: models request headers', [g.url, g.headers['x-api-key'], g.headers['anthropic-version'], g.headers['anthropic-dangerous-direct-browser-access'], g.headers.authorization],
    ['https://api.anthropic.com/v1/models?limit=1000', KEY, '2026-10-21', 'true', undefined])
  ok(/claude-opus-5-5/.test(await page.getAttribute(`${sec} .ai-model`, 'placeholder')), 'settings: default model is claude-opus-5-5')
  ok(/도구를 씁니다/.test(await page.locator(`${sec} .ai-cap`).textContent()), 'settings: Claude models use tools')
  await page.click('.modal .acts button.primary')
  await page.waitForSelector('.modal.ai-modal', { state: 'detached' })
  eq('saved: Anthropic is the active provider', await ev('aiProvider().id'), 'anthropic')

  // ---- 채팅: 도구 호출 → 결과 → 답 ----
  await page.keyboard.press('Control+j')
  await page.waitForSelector('.ai-panel')
  ok(/Anthropic · claude-opus-5-5/.test(await page.locator('.ai-model-btn').textContent()), 'panel: provider · model shown')
  queue = [{ think: '', text: '읽어 볼게요.', calls: [['read_page', { page_id: 'p-start' }]] }, { text: '이 페이지는 **시작하기** 안내입니다.' }]
  await send('이 페이지는 뭐야?')
  await idle()
  eq('chat: two requests (tool step + answer)', reqs.length, 2)
  const [a, b] = reqs
  eq('request: headers', [a.headers['x-api-key'], a.headers['anthropic-version'], a.headers['anthropic-dangerous-direct-browser-access']], [KEY, '2026-10-21', 'true'])
  ok(/thinking-binding-controls-2026-08-01/.test(a.headers['anthropic-beta']) && /server-side-fallback-2026-07-01/.test(a.headers['anthropic-beta']), 'request: beta headers', a.headers['anthropic-beta'])
  eq('request: model, stream, max_tokens', [a.body.model, a.body.stream, a.body.max_tokens], ['claude-opus-5-5', true, 32000])
  eq('request: adaptive thinking that drops stale blocks', a.body.thinking, { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } })
  eq('request: server-side fallback', a.body.fallbacks, 'default')
  ok(typeof a.body.system === 'string' && /Ophidian/.test(a.body.system) && /<page id="p-start"/.test(a.body.system), 'request: system prompt is top-level, with page context')
  eq('request: messages start with the user', a.body.messages.map((m) => m.role), ['user'])
  const rp = a.body.tools.find((t) => t.name === 'read_page')
  ok(rp && rp.input_schema && rp.input_schema.type === 'object' && rp.eager_input_streaming === true && !rp.function, 'request: tools in Anthropic shape', rp && Object.keys(rp))
  eq('step 2: roles', b.body.messages.map((m) => m.role), ['user', 'assistant', 'user'])
  const asst = b.body.messages[1].content
  eq('step 2: thinking, text and tool_use sent back as received', asst.map((x) => x.type), ['thinking', 'text', 'tool_use'])
  eq('step 2: thinking signature kept', asst[0].signature, 'sig-1')
  eq('step 2: tool input parsed from the stream', asst[2].input, { page_id: 'p-start' })
  const tr = b.body.messages[2].content[0]
  ok(tr.type === 'tool_result' && tr.tool_use_id === asst[2].id && /시작하기/.test(tr.content), 'step 2: tool_result pairs with the call', tr)
  ok(/시작하기/.test(await page.locator('.ai-a').last().textContent()), 'answer: rendered')

  // ---- 다음 질문: 지난 생각 블록은 보내지 않는다 ----
  queue = [{ text: '네.' }]
  await send('고마워')
  await idle()
  const c = last().body.messages
  ok(!c.some((m) => m.role === 'assistant' && m.content.some((x) => x.type === 'thinking')), 'next question: old thinking not resent', c.map((m) => m.content.map((x) => x.type)))
  eq('next question: roles alternate', c.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user'])

  // ---- 거절 ----
  queue = [{ refusal: true }]
  await send('나쁜 요청')
  await idle()
  ok(/거절/.test(await page.locator('.ai-a').last().textContent()), 'refusal: shown as an error', await page.locator('.ai-a').last().textContent())

  // ---- 받지 않는 매개변수는 빼고 다시 ----
  await page.evaluate((k) => localStorage.setItem('offidia:ai-providers', JSON.stringify({ active: 'anthropic', anthropic: { key: k, model: 'claude-haiku-4-5' } })), KEY)
  queue = [{ error: [400, 'eager_input_streaming: Extra inputs are not permitted'] }, { text: '좋아요' }]
  const before = reqs.length
  await send('안녕')
  await idle()
  const h = reqs.slice(before)
  eq('older model: no adaptive thinking or fallbacks', [h[0].body.thinking, h[0].body.fallbacks, h[0].headers['anthropic-beta']], [undefined, undefined, undefined])
  ok(h.length === 2 && h[1].body.tools.every((t) => !('eager_input_streaming' in t)), 'retry: drops a rejected parameter and sends again', h.length)
  ok(/좋아요/.test(await page.locator('.ai-a').last().textContent()), 'retry: answer shown')

  ok(!JSON.stringify(await page.evaluate(() => ({ ...localStorage }))).includes('sig-1'), 'storage: thinking blocks are not kept after the question')
  ok(!errs.length, 'no console errors', errs.slice(0, 5))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
