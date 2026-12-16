// 저장 진행(sync-progress.js): 동기화 저장이 오래 걸리면 상태 표시에 보낸 비율 · 남은 시간 · 막대를 보인다.
// 1. 계산: 남은 시간 글(saveDur) · 진행 추적(saveTracker, 가짜 시계) · 로컬 파일 나눠 쓰기(writeChunked) · Dropbox 나눠 올리기의 전체 진행
// 2. 로컬 파일: 느린 가짜 파일 핸들에 큰 문서를 저장하며 상태 표시를 지켜본다
// 3. 서버(WebDAV): 실제 HTTP 서버(127.0.0.1)가 PUT 본문을 천천히 읽는다 — XMLHttpRequest의 업로드 진행으로 재는지,
//    시간 제한이 마지막 진행부터 재지는지(느리게라도 올라가면 끊지 않고, 멈추면 끊는다)
const http = require('node:http')
const H = require('./lib/harness'), { ok, eq } = H

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 상태 표시가 바뀔 때마다 글 · 막대 · 툴팁 · 진행 상태를 모은다
const WATCH = `(() => {
  window.__seen = []
  const rec = () => { const s = ui.status; window.__seen.push({ text: s.textContent, bar: !!s.querySelector('.sbar'), title: s.title, saving: window.offidia.status().saving }) }
  new MutationObserver(rec).observe(ui.status, { childList: true, subtree: true, characterData: true })
  return 'ok'
})()`
// 큰 자산 하나를 쓰는 파일 블록을 넣는다(문서가 그만큼 커진다)
const BIG = (bytes) => `(() => {
  checkpoint()
  S.doc.assets.big = 'data:application/octet-stream;base64,' + 'QUFB'.repeat(${Math.floor(bytes / 4)})
  pageById(S.doc.home).blocks.push(newBlock('file', { src: 'asset:big', name: 'big.bin', size: ${bytes} }))
  touched(); renderAll()
  return S.doc.assets.big.length
})()`
const ETA = /저장 중… \d+% · 약 \d+초 남음/

;(async () => {
  // ==== 1. 계산 ====
  const T = await H.open({ kind: 'empty+hook', edit: true })
  const { page } = T
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)

  eq('dur: short times round to 1 s, then 5 s, then 10 s; long ones fall back to minutes', await ev(`[3e3, 9.4e3, 23e3, 58e3, 95e3, 120e3, 15 * 60e3].map(saveDur)`),
    ['3초', '9초', '25초', '55초', '1분 40초', '2분', '15분'])

  const tr = await ev(`(() => {
    let c = 0
    const t = saveTracker(() => {}, () => c), out = {}
    out.early = t.text()
    c = 700; out.prep = t.text()
    t.progress(0, 1000); out.start = t.text()
    c = 1700; t.progress(250, 1000); out.mid = t.text(); out.frac = t.frac(); out.detail = t.detail()
    c = 1900; t.progress(300, 1000); out.cached = t.text()
    c = 2800; t.progress(600, 1000); out.next = t.text()
    t.progress(1000, 1000); out.end = t.text(); out.endFrac = t.frac()
    t.progress(0, 1000); out.retry = t.text()
    const u = saveTracker(() => {}, () => c); c += 700; u.progress(0, 0); out.unknown = [u.text(), u.frac(), u.detail()]
    t.stop(); u.stop()
    return out
  })()`)
  eq('tracker: hidden at first, then prepare → percent → percent with time left → finishing; a resend measures again', tr, {
    early: '', prep: '저장 준비 중…', start: '저장 중… 0%',
    mid: '저장 중… 25% · 약 3초 남음', frac: 0.25, detail: '250 B / 1000 B · 250 B/s',
    cached: '저장 중… 30% · 약 3초 남음', next: '저장 중… 60% · 약 1초 남음',
    end: '저장 마무리 중…', endFrac: 1, retry: '저장 중… 0%',
    unknown: ['저장 중…', -1, ''] })

  const wc = await ev(`(async () => {
    const run = async (data) => { const writes = [], prog = []; await writeChunked({ write: async (d) => { writes.push(typeof d === 'string' ? d : await d.text()) } }, data, (s, t) => prog.push([s, t])); return { writes, prog } }
    const keep = SAVE_PROG.chunk
    SAVE_PROG.chunk = 10
    try { return { blob: await run(new Blob(['abcdefghijKLMNOPQRSTuvwxy'])), text: await run('0123456789abcdefghijk'), small: await run('tiny') } } finally { SAVE_PROG.chunk = keep }
  })()`)
  eq('local: a big write goes in pieces and reports each; a big string too; a small one in one go (progress unknown)', wc, {
    blob: { writes: ['abcdefghij', 'KLMNOPQRST', 'uvwxy'], prog: [[0, 25], [10, 25], [20, 25], [25, 25]] },
    text: { writes: ['0123456789', 'abcdefghij', 'k'], prog: [[0, 21], [10, 21], [20, 21], [21, 21]] },
    small: { writes: ['tiny'], prog: [[0, 0]] } })

  // Dropbox 나눠 올리기: 조각마다가 아니라 파일 전체에서 올린 바이트로 알린다. 진행을 묻지 않으면 예전처럼(fetch) 보낸다
  const dbx = await ev(`(async () => {
    const realFetch = cloudFetch, realAccess = cloudAccess, prog = [], withProg = []
    cloudAccess = async () => 'tok'
    DBX_UP.chunk = 10
    cloudFetch = async (u, o) => {
      withProg.push(typeof o.progress === 'function')
      if (o.progress) { o.progress(4, o.body.size); o.progress(o.body.size, o.body.size) }
      const ep = u.split('/2/files/')[1]
      const j = ep === 'upload_session/start' ? { session_id: 'S1' } : { id: 'id:1', name: 'a.html', rev: 'r1', size: 25 }
      return { status: 200, ok: true, headers: new Headers(), body: JSON.stringify(j), json: () => j }
    }
    try {
      await dbxUpload({ path: '/a.html' }, new Blob(['abcdefghijKLMNOPQRSTuvwxy']), 'test', (s, t) => prog.push([s, t]))
      await dbxUpload({ path: '/b.html' }, 'tiny', 'test')
      return { prog, withProg }
    } finally { cloudFetch = realFetch; cloudAccess = realAccess; DBX_UP.chunk = 128 << 20 }
  })()`)
  eq('dropbox: progress counts the whole file across pieces; no progress asked → no progress option', dbx, {
    prog: [[4, 25], [10, 25], [14, 25], [20, 25], [24, 25], [25, 25]], withProg: [true, true, true, false] })

  // ==== 2. 로컬 파일: 느린 핸들에 큰 문서 ====
  await ev(`(() => {
    window.__slow = (name, data, delay) => {
      const st = { data: new Blob([data]), mod: 1000, writes: [] }
      window.__slowSt = st
      return { kind: 'file', name, queryPermission: async () => 'granted', requestPermission: async () => 'granted',
        getFile: async () => new File([st.data], name, { lastModified: st.mod }),
        createWritable: async () => { const parts = []; return {
          write: async (d) => { await new Promise((r) => setTimeout(r, delay)); st.writes.push(typeof d === 'string' ? d.length : d.size); parts.push(d) },
          close: async () => { st.data = new Blob(parts); st.mod += 1000 }, abort: async () => {} } } }
    }
    return 'ok'
  })()`)
  eq('local: attached to a slow fake file', await ev(`adopt(__slow('slow.html', pristineShell(), 250), false)`), true)
  // 잇자마자 지금 문서를 한 번 쓴다(작아서 한 번에 — 진행을 모른다). 그것이 끝난 뒤부터 지켜본다
  await page.waitForFunction(() => !window.offidia.status().dirty && !window.__x('F.writing'), null, { timeout: 30000 })
  await ev(`SAVE_PROG.chunk = 1 << 20`)
  await ev(WATCH)
  const big = await ev(BIG(10e6))
  await page.waitForFunction(() => window.__x('!!F.prog'), null, { timeout: 8000 })
  await page.waitForFunction(() => !window.offidia.status().dirty && !window.__x('F.writing'), null, { timeout: 30000 })
  const seenL = await page.evaluate(() => window.__seen)
  const sending = seenL.filter((s) => s.saving && s.saving.phase === 'send')
  ok(seenL.some((s) => ETA.test(s.text)), 'local: status shows the percent and the time left', seenL.map((s) => s.text))
  ok(seenL.some((s) => s.bar && ETA.test(s.text)), 'local: a progress bar is shown with it')
  ok(seenL.some((s) => /\n[\d.]+ MB \/ [\d.]+ MB · [\d.]+ (KB|MB)\/s$/.test(s.title)), 'local: the tooltip shows bytes written / total and the speed', seenL.map((s) => s.title).slice(-3))
  ok(sending.length && sending.every((s) => s.saving.total > big), 'local: status().saving reports the bytes being written', sending.filter((s) => !(s.saving.total > big)).slice(0, 3))
  const st = await ev(`(async () => ({ writes: __slowSt.writes.length, has: (await __slowSt.data.text()).includes('QUFBQUFBQUFB'), size: __slowSt.data.size }))()`)
  ok(st.writes >= 10 && st.has && st.size > big, 'local: the file was written in 1 MB pieces and holds the whole document', st)
  ok(/저장됨/.test(await page.textContent('.status')) && !(await page.$('.status .sbar')), 'local: back to 저장됨 without the bar', await page.textContent('.status'))
  eq('local: nothing in progress afterwards', (await page.evaluate(() => window.offidia.status())).saving, null)
  ok(!T.errs.length, 'local: no console errors', T.errs)

  // ==== 3. 서버(WebDAV): 실제 HTTP 서버가 PUT 본문을 천천히 읽는다 ====
  const SHELL = H.targetHtml({ hook: true })
  const D = { content: SHELL, seq: 1, rate: 6e6, puts: [], stallSink: false }
  const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0]
    const slowRead = (rate, done) => {
      const chunks = [], t0 = Date.now(); let n = 0
      req.on('data', (c) => { chunks.push(c); n += c.length; const due = t0 + (n / rate) * 1000 - Date.now(); if (due > 0) { req.pause(); setTimeout(() => req.resume(), due) } })
      req.on('end', () => done(Buffer.concat(chunks)))
    }
    if (p === '/sink') { // xhrSend의 시간 제한 확인용: 느리게 읽거나(rate) 아예 읽지 않는다(stall)
      if (D.stallSink) { req.pause(); return }
      return slowRead(+new URL(req.url, 'http://x').searchParams.get('rate'), (b) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(String(b.length)) })
    }
    if (p !== '/notes.html') { res.writeHead(404); return res.end() }
    const meta = { 'content-type': 'text/html; charset=utf-8', etag: `"t${D.seq}"`, 'last-modified': new Date(Date.UTC(2026, 11, 1) + D.seq * 1000).toUTCString() }
    if (req.method === 'OPTIONS') { res.writeHead(200, { dav: '1,2', allow: 'OPTIONS, GET, HEAD, PUT' }); return res.end() }
    if (req.method === 'HEAD') { res.writeHead(200, { ...meta, 'content-length': Buffer.byteLength(D.content) }); return res.end() }
    if (req.method === 'GET') { res.writeHead(200, meta); return res.end(D.content) }
    if (req.method === 'PUT') {
      const t0 = Date.now()
      return slowRead(D.rate, (b) => { D.content = b.toString('utf8'); D.seq++; D.puts.push({ bytes: b.length, ms: Date.now() - t0 }); res.writeHead(204, { etag: `"t${D.seq}"` }); res.end() })
    }
    res.writeHead(405); res.end()
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const ORIGIN = 'http://127.0.0.1:' + srv.address().port
  const browser = await H.chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } })
  await ctx.addInitScript(H.noPicker)
  const P = await ctx.newPage(); P.setDefaultTimeout(9000)
  const errs = H.watchErrors(P)
  const evP = (s) => P.evaluate((x) => window.__ev(x), s)
  await P.goto(ORIGIN + '/notes.html')
  await P.waitForFunction(() => !!window.offidia)
  await P.waitForFunction(() => window.offidia.status().dav)
  await P.evaluate(() => window.offidia.setMode('edit'))
  await P.waitForSelector('body.editing')
  await evP(WATCH)
  const bigD = await evP(BIG(24e6))
  await P.waitForFunction(() => window.__x('!!F.prog'), null, { timeout: 8000 })
  await P.waitForFunction(() => !window.offidia.status().dirty && !window.__x('F.writing'), null, { timeout: 60000 })
  const seenD = await P.evaluate(() => window.__seen)
  const put = D.puts[D.puts.length - 1] || {}
  ok(put.bytes > bigD && put.ms > 2000, 'dav: the PUT was big and slow (the server read it slowly)', put)
  ok(seenD.some((s) => ETA.test(s.text) && s.bar), 'dav: status shows the percent, the time left and the bar while uploading', seenD.map((s) => s.text))
  const pcts = seenD.map((s) => /(\d+)%/.exec(s.text)).filter(Boolean).map((m) => +m[1])
  ok(pcts.length >= 3 && pcts.some((x) => x > 0 && x < 100) && pcts.every((x, i) => !i || x >= pcts[i - 1]), 'dav: the percent rises step by step (upload progress events)', pcts)
  const tot = seenD.filter((s) => s.saving && s.saving.total).map((s) => s.saving.total)
  ok(tot.length && tot.every((x) => x === put.bytes), 'dav: the total is the size of the PUT body', [tot.slice(-1), put.bytes])
  ok(D.content.includes('QUFBQUFBQUFB') && D.content.startsWith('<!DOCTYPE html>'), 'dav: the server holds the whole saved document')
  ok(/저장됨/.test(await P.textContent('.status')), 'dav: back to 저장됨', await P.textContent('.status'))

  // xhrSend의 시간 제한은 마지막 진행부터: 느리게(제한보다 오래) 올라가도 끊지 않고, 멈추면 끊는다
  const slow = await evP(`(async () => { const t0 = performance.now(); const r = await xhrSend('/sink?rate=4000000', { method: 'POST', body: new Blob([new Uint8Array(12e6)]), timeout: 1500, progress: () => {} }); return { status: r.status, body: r.body, ms: performance.now() - t0 } })()`)
  ok(slow.status === 200 && slow.body === '12000000' && slow.ms > 1500, 'xhr: a slow upload that keeps moving outlives the timeout', slow)
  D.stallSink = true
  const stall = await evP(`(async () => { const t0 = performance.now(); try { await xhrSend('/sink', { method: 'POST', body: new Blob([new Uint8Array(48e6)]), timeout: 1500, progress: () => {} }); return 'no error' } catch (e) { return { name: e.name, ms: performance.now() - t0 } } })()`)
  ok(stall.name === 'TimeoutError' && stall.ms < 20000, 'xhr: a stalled upload times out', stall)
  ok(!errs.filter((e) => !/net::ERR_ABORTED|ERR_EMPTY_RESPONSE|status of 404/.test(e)).length, 'dav: no console errors', errs)

  srv.closeAllConnections?.()
  srv.close()
  await H.closeAll()
  process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
