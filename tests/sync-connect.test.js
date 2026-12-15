// 파일에 연결(sync-connect.js): 저장할 곳을 정하는 일과 내용을 맞추는 일을 나눈다.
// 같으면 그냥 잇고, 바뀐 것이 화면뿐이면 화면을 저장하고, 그 밖에 파일과 화면이 다르면 나란히 보이고 어느 쪽으로 맞출지 묻는다.
// 연결 안내는 어디서 열었는지(편집 · Ctrl+S · 메뉴)에 따라 다른 길(연결 없이 편집 · 사본 다운로드)만 바뀌고, 순서를 보인다.
const H = require('./lib/harness'), { ok, eq } = H

// 앱 스코프에 가짜 파일 핸들을 만든다: 문서 블록 글(body)이 든 HTML. 쓰면 st.text가 바뀌고 st.writes가 는다
const FAKE = `window.__mk = (name, body, mod = 1000) => {
  const st = { text: '<!DOCTYPE html><html><head><title>t</title><script type="application/offidia+json" id="offidia-doc">\\n' + body + '\\n</' + 'script></head><body></body></html>', mod, writes: 0 }
  const handle = { kind: 'file', name, queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    getFile: async () => new File([st.text], name, { lastModified: st.mod }),
    createWritable: async () => { let buf = ''; return { write: async (d) => { buf = typeof d === 'string' ? d : await d.text() }, close: async () => { st.text = buf; st.mod += 1000; st.writes++ }, abort: async () => {} } } }
  window.__st = st
  return handle
}
// 시작 문서를 고친 문서 블록 글: fn(doc)이 doc을 고친다
window.__edited = (fn) => { const d = parseDocText(BOOT_BLOCK); fn(d); return docText(d) }
window.__diskDoc = () => parseDocText(extractDocBlock(window.__st.text))
window.__dirtyScreen = (title) => { checkpoint(); S.doc.pages.find((p) => p.id === S.doc.home).title = title; touched() }
'ready'`

;(async () => {
  const T = await H.open({ kind: 'full+hook' })
  const { page } = T
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const reset = async () => { await ev('S.reloading = true'); await page.reload(); await page.waitForFunction(() => !!window.offidia); await ev(FAKE) }
  const toastText = () => page.evaluate(() => (document.querySelector('.toast:not([hidden])') || {}).textContent || '')
  const hasModal = () => page.evaluate(() => !!document.querySelector('.modal-back'))
  // adopt(…, interactive)를 기다리지 않고 부른다(대화상자를 누른 뒤 결과를 받는다)
  const start = (expr) => page.evaluate((x) => { window.__done = undefined; window.__p = window.__ev(x).then((v) => { window.__done = v; return v }) }, expr)
  const result = () => page.evaluate(() => window.__p)
  const sides = () => page.evaluate(() => [...document.querySelectorAll('.modal .sc-side')].map((e) => ({ side: e.dataset.side, tag: e.querySelector('.sc-tag').textContent, newer: !!e.querySelector('.sc-newer') })))
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('.modal .acts button')].map((b) => b.textContent + (b.classList.contains('primary') ? '*' : '')))
  await ev(FAKE)
  const homeTitle = await ev('pageById(S.doc.home).title')

  // ---- 1. 내용이 같다: 묻지 않고 잇는다. 아무것도 쓰지 않는다 ----
  eq('same: connects without asking', await ev(`adopt(__mk('ophidian.html', BOOT_BLOCK), true)`), true)
  eq('same: no dialog, nothing written', [await hasModal(), await ev('__st.writes'), await ev('!!F.handle')], [false, 0, true])
  ok(/ophidian\.html에 연결했습니다\. 편집 내용이 실시간으로 저장됩니다/.test(await toastText()), 'same: toast says it is connected and saving live', await toastText())

  // ---- 2. 파일은 이 화면이 연 그대로, 바뀐 것은 화면뿐: 묻지 않고 화면의 변경을 저장한다 ----
  await reset()
  await ev(`__dirtyScreen('MARK-SCREEN')`)
  eq('mine: connects without asking', await ev(`adopt(__mk('ophidian.html', BOOT_BLOCK), true)`), true)
  eq('mine: no dialog', await hasModal(), false)
  await page.waitForFunction(() => window.__ev('__st.writes > 0 && !dirty()'))
  eq('mine: my change written to the file', await ev('__diskDoc().pages.find((p) => p.id === S.doc.home).title'), 'MARK-SCREEN')
  ok(/저장 안 된 변경을 ophidian\.html에 저장하고 연결했습니다/.test(await toastText()), 'mine: toast says the unsaved changes were saved', await toastText())

  // ---- 3. 파일만 바뀌었다(이 화면을 연 뒤): 나란히 보이고, 불러오기를 권한다 ----
  await reset()
  await start(`adopt(__mk('ophidian.html', __edited((d) => { d.pages.find((p) => p.id === d.home).title = 'MARK-DISK'; d.pages.push({ id: 'p-new-disk', title: 'MARK-NEW', icon: '', parent: null, blocks: [] }); d.modified = new Date(Date.now() + 60000).toISOString() })), true)`)
  await page.waitForSelector('.modal h2:text-is("파일과 화면의 내용이 다릅니다")')
  eq('file changed: sides tagged (file changed · no unsaved changes), file is newer', await sides(),
    [{ side: 'file', tag: '이 화면을 연 뒤 바뀜', newer: true }, { side: 'screen', tag: '저장 안 된 변경 없음', newer: false }])
  const diff = await page.textContent('.modal .sc-diff')
  ok(/파일에만 있는 페이지 1개/.test(diff) && /MARK-NEW/.test(diff) && /내용이 다른 페이지 1개/.test(diff), 'file changed: page diff lists the new and the changed page', diff)
  ok(/이 화면을 연 뒤에 바뀌었습니다\. 화면에는 저장 안 된 변경이 없으니/.test(await page.textContent('.modal .sc-lead')), 'file changed: lead explains why loading is right', await page.textContent('.modal .sc-lead'))
  eq('file changed: load is the recommended (primary, focused) button', [await buttons(), await page.evaluate(() => document.activeElement.textContent)],
    [['취소', '지금 화면으로 파일 덮어쓰기', '파일 내용 불러오기*'], '파일 내용 불러오기'])
  eq('file changed: not connected while asking', await ev('!!F.handle'), false)
  await page.click('.modal .acts button:has-text("파일 내용 불러오기")')
  eq('file changed: connected', await result(), true)
  eq('file changed: screen shows the file, nothing written', [await ev('pageById(S.doc.home).title'), await ev(`!!pageById('p-new-disk')`), await ev('__st.writes'), await ev('dirty()')], ['MARK-DISK', true, 0, false])
  ok(/ophidian\.html의 내용을 불러오고 연결했습니다/.test(await toastText()), 'file changed: toast says it loaded and how to undo', await toastText())

  // ---- 4. 양쪽 다 바뀌었다: 권하는 쪽 없이 묻는다. 덮어쓰기를 고르면 화면이 파일에 들어간다 ----
  await reset()
  await ev(`__dirtyScreen('MARK-MINE')`)
  await start(`adopt(__mk('ophidian.html', __edited((d) => { d.pages.find((p) => p.id === d.home).title = 'MARK-THEIRS' })), true)`)
  await page.waitForSelector('.modal h2:text-is("파일과 화면의 내용이 다릅니다")')
  eq('both: sides tagged', (await sides()).map((s) => s.tag), ['이 화면을 연 뒤 바뀜', '저장 안 된 변경 있음'])
  eq('both: no recommended button', (await buttons()).some((b) => b.endsWith('*')), false)
  ok(/화면에도 저장 안 된 변경이 있습니다/.test(await page.textContent('.modal .sc-lead')), 'both: lead warns that one side is lost', await page.textContent('.modal .sc-lead'))
  await page.click('.modal .acts button:has-text("지금 화면으로 파일 덮어쓰기")')
  eq('both: connected', await result(), true)
  await page.waitForFunction(() => window.__ev('__st.writes > 0 && !dirty()'))
  eq('both: the file now holds the screen', await ev('__diskDoc().pages.find((p) => p.id === S.doc.home).title'), 'MARK-MINE')
  ok(/지금 화면 내용으로 덮어쓰고 연결했습니다/.test(await toastText()), 'both: toast says the file was overwritten', await toastText())

  // ---- 5. 취소: 잇지도 바꾸지도 않는다 ----
  await reset()
  await start(`adopt(__mk('ophidian.html', __edited((d) => { d.pages.find((p) => p.id === d.home).title = 'MARK-X' })), true)`)
  await page.waitForSelector('.modal .sc-sides')
  await page.keyboard.press('Escape')
  eq('cancel: not connected, screen and file untouched', [await result(), await ev('!!F.handle'), await ev('pageById(S.doc.home).title'), await ev('__st.writes')], [false, false, homeTitle, 0])

  // ---- 6. 다른 문서가 든 파일: 제목이 다르고, 페이지 차이는 보이지 않는다 ----
  await start(`adopt(__mk('other.html', __edited((d) => { d.docId = 'other-doc'; d.title = 'MARK-OTHER-DOC' })), true)`)
  await page.waitForSelector('.modal h2:text-is("다른 문서가 들어 있는 파일입니다")')
  eq('other doc: file tagged as a different document, no page diff', [(await sides())[0].tag, await page.evaluate(() => !!document.querySelector('.modal .sc-diff'))], ['다른 문서', false])
  ok(/다른 문서\(“MARK-OTHER-DOC”\)/.test(await page.textContent('.modal .sc-lead')), 'other doc: lead names the other document', await page.textContent('.modal .sc-lead'))
  eq('other doc: no recommended button', (await buttons()).some((b) => b.endsWith('*')), false)
  await page.keyboard.press('Escape')
  eq('other doc: cancelled', await result(), false)

  // ---- 7. 기억한 이 파일에 다시 이을 때(own): 바뀐 것이 화면뿐이면 묻지 않고 저장한다(예전에는 "파일이 바뀌어 있습니다"라고 잘못 물었다) ----
  await reset()
  await ev(`__dirtyScreen('MARK-OWN')`)
  eq('own: reconnects without asking', await ev(`adopt(__mk('ophidian.html', BOOT_BLOCK), true, false, true)`), true)
  eq('own: no dialog', await hasModal(), false)
  await page.waitForFunction(() => window.__ev('__st.writes > 0 && !dirty()'))
  eq('own: change saved', await ev('__diskDoc().pages.find((p) => p.id === S.doc.home).title'), 'MARK-OWN')

  // ---- 8. 묻지 않는 연결(interactive가 아님): 물어야 할 상황이면 잇지 않는다 ----
  await reset()
  await ev(`__dirtyScreen('MARK-QUIET')`)
  eq('quiet: both changed → not connected, no dialog', [await ev(`adopt(__mk('ophidian.html', __edited((d) => { d.pages.find((p) => p.id === d.home).title = 'MARK-T' })), false)`), await hasModal()], [false, false])

  // ---- 9. 연결 안내: 본문은 한 줄(이 파일을 고르라는 것), 다른 길은 어디서 열었는지에 따라 ----
  await reset()
  const guide = async (why) => {
    await start(`connectFlow('${why}')`)
    await page.waitForSelector('.modal h2:text-is("이 파일에 실시간 저장")')
    const r = { body: await page.evaluate(() => [...document.querySelector('.modal .sc-form').children].map((e) => e.tagName + ':' + e.textContent)), buttons: await buttons() }
    await page.keyboard.press('Escape')
    r.result = await result()
    return r
  }
  const g = await guide('edit')
  eq('guide: body is one line naming this file, then the way to import other files', g.body, ['P:지금 연 ophidian.html을(를) 고르면 편집 내용이 그 파일에 실시간으로 저장됩니다.', 'P:Markdown · Word 같은 다른 파일을 열려면 가져오기…를 쓰세요. 이 문서에 페이지로 들어옵니다.'])
  eq('guide from edit: 연결 없이 편집', g.buttons, ['취소', '연결 없이 편집', '클라우드…', '파일 선택…*'])
  eq('guide: cancel returns null', g.result, null)
  eq('guide from Ctrl+S: 사본 다운로드 instead', (await guide('save')).buttons, ['취소', '사본 다운로드', '클라우드…', '파일 선택…*'])
  eq('guide from menu/status: no other way', (await guide('connect')).buttons, ['취소', '클라우드…', '파일 선택…*'])
  await ev(`__dirtyScreen('MARK-G')`)
  eq('guide: still one line (+ import line) when the screen is dirty', (await guide('connect')).body.length, 2)
  await start(`connectFlow('save')`)
  await page.waitForSelector('.modal .acts button:has-text("사본 다운로드")')
  await page.click('.modal .acts button:has-text("사본 다운로드")')
  eq('guide: 사본 다운로드 returns false (caller downloads)', await result(), false)
  // 새 문서(S.detached, 문서 메뉴 "새 문서…"): 이 파일이 아니라 새 파일로 저장하는 안내로 간다. 다른 길은 같은 규칙을 따른다
  // (Ctrl+S가 false를 받으면 사본을 내려받으므로, Ctrl+S에서 "연결 없이 편집"이 보이면 누른 사람의 뜻과 다르게 내려받는다)
  await ev('S.detached = true')
  const nd = async (why) => {
    await start(`connectFlow('${why}')`)
    await page.waitForSelector('.modal h2:text-is("새 문서 저장")')
    const b = await buttons()
    await page.keyboard.press('Escape'); await result()
    return b
  }
  eq('new doc from Ctrl+S: 사본 다운로드, not 연결 없이 편집', await nd('save'), ['취소', '사본 다운로드', '클라우드…', '새 파일로 저장…*'])
  eq('new doc from edit: 연결 없이 편집', await nd('edit'), ['취소', '연결 없이 편집', '클라우드…', '새 파일로 저장…*'])
  eq('new doc from menu/status: no other way', await nd('connect'), ['취소', '클라우드…', '새 파일로 저장…*'])
  await ev('S.detached = false')

  await page.screenshot({ path: H.tmp('shot-sync-connect.png') })
  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 6))

  // ---- 10. 파일에 쓸 수 있는 브라우저의 Ctrl+S: 안내에서 취소하면 아무것도 내려받지 않는다 ----
  const B = await H.chromium.launch()
  const ctx = await B.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true })
  const cp = await ctx.newPage(); cp.setDefaultTimeout(8000)
  await cp.goto(H.url(H.copy('fsa.html', 'full')))
  await cp.waitForFunction(() => !!window.offidia)
  if (await cp.evaluate(() => typeof window.showOpenFilePicker === 'function')) {
    let downloads = 0
    cp.on('download', () => { downloads++ })
    await cp.keyboard.press('Control+s')
    await cp.waitForSelector('.modal .acts button:has-text("사본 다운로드")')
    await cp.keyboard.press('Escape')
    await cp.waitForTimeout(600)
    eq('Ctrl+S: cancel downloads nothing', downloads, 0)
    await cp.keyboard.press('Control+s')
    await cp.waitForSelector('.modal .acts button:has-text("사본 다운로드")')
    const [dl] = await Promise.all([cp.waitForEvent('download'), cp.click('.modal .acts button:has-text("사본 다운로드")')])
    ok(/\.html$/.test(dl.suggestedFilename()), 'Ctrl+S: 사본 다운로드 downloads the HTML', dl.suggestedFilename())
  } else ok(true, 'Ctrl+S: (skipped: this Chromium has no showOpenFilePicker)')

  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
