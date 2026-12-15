// 가져오기 공통 틀(import-run.js): 파일 가져오기도 노션 API 가져오기와 같이 — 진행 창 접기(그동안 편집), 실시간 미리 보기(읽은 나무 · 본문 ·
// 그림 · 링크로 이동 · 폴더 · 데이터베이스 표 · offidia 문서의 페이지), 한 번에 하나(다른 종류의 가져오기도 막고 돌던 창을 펼친다),
// 취소(문서 그대로), 넣기 직전 확인(다른 문서를 열었으면 넣지 않는다), 접혀 있으면 자리를 옮기지 않고 끝남 막대 → 결과 → 열기, 실행 취소 한 번.
// 파일은 내용을 늦게 주는 가짜 파일(폴더에서 고른 것처럼 relPath를 단 것)로 가져오기를 길게 만든다.
const H = require('./lib/harness'), { ok, eq } = H
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const b64 = (s) => Buffer.from(s).toString('base64')
const VAULT = {
  'V/.obsidian/app.json': b64('{}'),
  'V/A.md': b64('# A\nsee [[B]]\n\n![[p.png]]'),
  'V/B.md': b64('b body\n\n![[q.png]]'),
  'V/Sub/C.md': b64('c body'),
  'V/Tasks.csv': b64('Name,Done\nOne,Yes\nTwo,No\n'),
  'V/p.png': PNG,
  'V/q.png': PNG.replace('ggg', 'ggg'), // 두 번째 그림: 그림을 담는 사이 미리 보기가 첫 그림을 그릴 틈
}
const OTHER = { format: 'offidia/notes', version: 1, docId: 'other-doc-1', title: 'Other', home: 'q1', assets: { 'img-o1': 'data:image/png;base64,' + PNG },
  pages: [
    { id: 'q1', title: 'Merged Home', icon: '', parent: null, blocks: [{ id: 'x1', type: 'p', html: 'go <a href="#p/q2" data-page="q2">Kid</a>' }, { id: 'x2', type: 'image', src: 'asset:img-o1', caption: '' }, { id: 'x3', type: 'page', page: 'q2' }] },
    { id: 'q2', title: 'Merged Kid', icon: '', parent: 'q1', blocks: [{ id: 'y1', type: 'p', html: 'kid body' }] },
  ] }

;(async () => {
  const T = await H.open({ kind: 'empty+hook', edit: true })
  const { page } = T
  const doc = () => page.evaluate(() => window.offidia.doc())
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  // 가짜 파일을 만들고 가져오기를 시작한다(기다리지 않는다): ms마다 한 파일씩 내용을 준다. extra: 폴더가 아닌 파일(offidia 문서 JSON)
  const start = (ms, extra = null) => page.evaluate(([vault, ms, extra]) => {
    const files = Object.entries(vault).map(([path, data]) => {
      const u8 = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      return { name: path.split('/').pop(), relPath: path, size: u8.length, arrayBuffer: () => new Promise((r) => setTimeout(() => r(u8.buffer), ms)) }
    })
    if (extra) files.unshift(new File([JSON.stringify(extra)], 'other.json'))
    window.__imp = window.offidia.importFiles(files)
    window.__imp.then((r) => { window.__res = r })
  }, [VAULT, ms, extra])
  const item = (n) => `.ipv-item:has(.ipv-name:text-is("${n}"))`
  const head = () => page.evaluate(() => (document.querySelector('.ipv-view h1 .ipv-h') || {}).textContent || '')
  const title = (t) => page.waitForFunction((x) => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === x), t, { timeout: 15000 })
  const homeId = await page.evaluate(() => location.hash.slice(3) || window.offidia.doc().home)
  await page.evaluate((id) => { location.hash = '#p/' + id }, homeId)
  await page.waitForTimeout(200)
  const n0 = (await doc()).pages.length
  const title0 = (await doc()).pages.find((p) => p.id === homeId).title

  // ---- 접기 · 한 번에 하나 ----
  await start(1200, OTHER)
  await title('가져오는 중')
  ok(await page.isVisible('.modal .imp-fold') && await page.isVisible('.modal .imp-pv-wide'), 'files: the progress window has fold and preview buttons')
  await page.click('.modal .imp-fold')
  ok(!(await page.$('.modal-back')) && await page.isVisible('.imp-pill'), 'files: fold → small bar, the document is usable')
  eq('busy: another file import is refused', await page.evaluate(() => window.offidia.importFiles([new File(['x'], 'x.md')])), null)
  ok(await page.$('.modal-back') && !(await page.$('.imp-pill')), 'busy: … and the running window opens again')
  await page.click('.modal .imp-fold')
  eq('busy: a Notion import is refused too', await page.evaluate(() => window.offidia.importNotion({ token: 'ntn_x' })), null)
  await page.click('.modal .imp-fold')
  await ev('openImportDialog()')
  ok(!(await page.$$eval('.modal h2', (hs) => hs.some((h) => h.textContent === '가져오기'))), 'busy: the import dialog does not open either')
  if (await page.$('.modal .imp-fold')) await page.click('.modal .imp-fold')
  // 그동안 편집
  await page.click('[data-edit="title"]')
  await page.keyboard.press('End')
  await page.keyboard.type(' Z')

  // ---- 미리 보기 ----
  await page.click('.imp-pill .imp-pv')
  await page.waitForSelector('.modal.ipv')
  await page.waitForFunction(() => /Merged Home/.test((document.querySelector('.ipv-tree') || {}).textContent || ''))
  ok(await page.evaluate(() => /Merged Kid/.test(document.querySelector('.ipv-tree').textContent) && window.__ev('EXTRA_ASSETS') && !!window.__ev('EXTRA_ASSETS')['img-o1']),
    'preview: Ophidian document pages are listed and their images are available')
  await page.click(item('Merged Home'))
  await page.waitForFunction(() => /kid body|Merged Kid/.test(document.querySelector('.ipv-view').textContent) && !!document.querySelector('.ipv-view .blk[data-type="image"] img'))
  await page.click('.ipv-view .ipv-link:has-text("Merged Kid")')
  await page.waitForFunction(() => document.querySelector('.ipv-view h1 .ipv-h').textContent === 'Merged Kid')
  ok(/kid body/.test(await page.textContent('.ipv-view')), 'preview: a sub-page line in a merged document opens that page')
  const named = (n) => `[...document.querySelectorAll('.ipv-item')].find((x) => x.querySelector('.ipv-name').textContent === ${JSON.stringify(n)})`
  await page.waitForFunction(named('A'), null, { timeout: 15000 })
  ok(await page.evaluate(() => !!document.querySelector('.ipv-tree .ipv-busy')), 'preview: files not read yet are marked as being read')
  await page.waitForFunction(`(${named('A')}) && !(${named('A')}).querySelector('.ipv-busy')`, null, { timeout: 15000 })
  await page.click(item('A'))
  await page.waitForFunction(() => /see/.test(document.querySelector('.ipv-view').textContent))
  await page.click('.ipv-view a:has-text("B")')
  await page.waitForFunction(() => document.querySelector('.ipv-view h1 .ipv-h').textContent === 'B')
  ok(true, 'preview: a [[wikilink]] in a file being read opens the linked file')
  await page.waitForFunction(() => /b body/.test(document.querySelector('.ipv-view').textContent), null, { timeout: 15000 })
  await page.click(item('Sub'))
  await page.waitForFunction(() => !!document.querySelector('.ipv-view .ipv-row') && /C/.test(document.querySelector('.ipv-view .ipv-rows').textContent))
  ok(true, 'preview: a folder lists what is in it')
  await page.waitForFunction(`(${named('Tasks')}) && !(${named('Tasks')}).querySelector('.ipv-busy')`, null, { timeout: 15000 })
  await page.click(item('Tasks'))
  await page.waitForFunction(() => !!document.querySelector('.ipv-view table'))
  ok(await page.evaluate(() => /One/.test(document.querySelector('.ipv-view table').textContent) && /Done/.test(document.querySelector('.ipv-view table').textContent)
    && [...document.querySelectorAll('.ipv-item')].some((x) => x.querySelector('.ipv-name').textContent === 'Tasks' && x.querySelector('.ipv-kind').textContent === '행 2개')), 'preview: a CSV database shows its rows as a table, with the row count')
  // 그림이 담기면 미리 보기에도 보인다
  await page.click(item('A'))
  await page.waitForFunction(() => { const img = document.querySelector('.ipv-view .blk[data-type="image"] img'); return img && /^(data|blob):/.test(img.getAttribute('src') || '') }, null, { timeout: 15000 })
  ok(true, 'preview: an image shows once it has been read')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  ok(!(await page.$('.modal.ipv')) && await ev('EXTRA_ASSETS === null'), 'preview: closes with Esc')

  // ---- 끝: 자리를 옮기지 않는다 · 결과 · 열기 · 실행 취소 ----
  await page.waitForSelector('.imp-pill.done', { timeout: 20000 })
  const r1 = await page.evaluate(() => window.__res)
  const d1 = await doc()
  ok(r1 && r1.pages === 7 && r1.databases === 1 && r1.rows === 2 && r1.images === 2, 'files (folded): imported', r1)
  eq('files (folded): stayed on the page and kept the edit', [await page.evaluate(() => location.hash.slice(3)), d1.pages.find((p) => p.id === homeId).title], [homeId, title0 + ' Z'])
  await page.evaluate(() => document.activeElement && document.activeElement.blur())
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
  const dU = await doc()
  eq('files (folded): one undo removes just the import', [dU.pages.length, dU.pages.find((p) => p.id === homeId).title], [n0, title0 + ' Z'])
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250)
  await page.click('.imp-pill .imp-main')
  await title('가져오기 완료')
  await page.click('.modal .acts button:has-text("열기")')
  await page.waitForTimeout(200)
  const at = await page.evaluate(() => location.hash.slice(3))
  ok(at !== homeId && (await doc()).pages.some((p) => p.id === at), 'files (folded): the result opens the first imported page', at)

  // ---- 취소: 문서는 그대로 ----
  const n1 = (await doc()).pages.length
  await page.evaluate(() => { window.__res = undefined })
  await start(300)
  await title('가져오는 중')
  await page.click('.modal .acts button:has-text("취소")')
  await page.waitForFunction(() => window.__res !== undefined, null, { timeout: 15000 })
  ok(await page.evaluate(() => window.__res === null && !document.querySelector('.modal-back') && !document.querySelector('.imp-pill')) && (await doc()).pages.length === n1 && await ev('IMPORT_RUN === null'),
    'cancel: nothing is imported and the next import may start')

  // ---- 넣기 직전 확인: 그사이 다른 문서를 열었으면 넣지 않는다 ----
  await page.evaluate(() => { window.__res = undefined })
  await start(200)
  await title('가져오는 중')
  await page.click('.modal .imp-fold')
  await page.evaluate((d) => window.offidia.loadDoc(d), { ...OTHER, docId: 'switched-doc' })
  await page.waitForFunction(() => window.__res !== undefined, null, { timeout: 15000 })
  const d4 = await doc()
  ok(await page.evaluate(() => window.__res === null && !document.querySelector('.imp-pill')) && d4.docId === 'switched-doc' && d4.pages.length === 2 && /다른 문서를 열어/.test(await page.textContent('.toast')),
    'switch: opening another document while folded → nothing is put in it', [d4.docId, d4.pages.length])

  // ---- 펼친 채 끝나면 예전처럼 첫 페이지로 가고 결과 창 ----
  await page.evaluate(() => { window.__res = undefined })
  await start(0)
  await title('가져오기 완료')
  await page.click('.modal .acts button:has-text("확인")')
  await page.waitForFunction(() => window.__res !== undefined)
  const d5 = await doc(), at5 = await page.evaluate(() => location.hash.slice(3))
  ok(d5.pages.find((p) => p.id === at5 && p.title === 'V'), 'unfolded: goes to the imported folder page', at5)

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
