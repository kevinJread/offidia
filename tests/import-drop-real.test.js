// 디스크의 파일 · 폴더를 창에 끌어다 놓기(CDP Input.dispatchDragEvent — 탐색기에서 끌어 놓는 것과 같은 진짜 항목).
// 페이지는 파일(file://)로 연다: Chrome은 여기서 폴더의 옛 읽기(readEntries)를 EncodingError로 막으므로 폴더 핸들(getAsFileSystemHandle)로 읽어야 한다.
// - 폴더: "폴더 선택…"과 같이 폴더 나무 · 링크 · 그림까지 가져온다
// - offidia 문서(.html): 통째로 합치지 않고 고르기 창을 띄운다 — 파일에 직접 쓸 수 없는 브라우저(아래 앞쪽)와 쓸 수 있는 브라우저(뒤쪽, 편집 중) 모두
// - 쓸 수 있는 브라우저에서 보통 HTML은 연결 대신 페이지로 가져온다
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs'), path = require('path')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const OTHER = { format: 'offidia/notes', version: 1, docId: 'dropped-doc', title: 'Dropped', home: 'q1', pages: [
  { id: 'q1', title: 'Dropped Home', icon: '', parent: null, blocks: [{ id: 'x1', type: 'p', html: 'home body' }] },
  { id: 'q2', title: 'Dropped Kid', icon: '', parent: 'q1', blocks: [{ id: 'y1', type: 'p', html: 'kid body' }] },
] }
const shell = (d) => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${d.title}</title>\n<script type="application/json" id="offidia-doc">\n${JSON.stringify(d).replace(/</g, '\\u003c')}\n</script></head><body></body></html>\n`

// 디스크에 놓을 것
const ROOT = H.tmp('drop-src')
const put = (rel, data) => { const p = path.join(ROOT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); return p }
put('Notes/One.md', '# One\n\nsee [Two](Sub/Two.md)\n\n![dot](pic.png)\n')
put('Notes/Sub/Two.md', 'two body\n')
put('Notes/pic.png', PNG)
put('Notes/.git/HEAD', 'ref: x\n')
const DOCFILE = put('other-notes.html', shell(OTHER))
const WEB = put('web.html', '<html><head><title>Web page</title></head><body><p>web body</p></body></html>')

;(async () => {
  const title = (page, t) => page.waitForFunction((x) => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === x), t, { timeout: 15000 })
  const drop = async (page, files) => {
    const cdp = await page.context().newCDPSession(page)
    const data = { items: [], files: files.map((f) => path.resolve(f)), dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: 640, y: 420, data })
    await cdp.detach()
  }
  const doc = (page) => page.evaluate(() => window.offidia.doc())

  // ---- 파일에 직접 쓸 수 없는 브라우저(하네스가 파일 선택 창을 지운다) ----
  const T = await H.open({ kind: 'empty+hook', edit: true })
  const { page } = T
  ok(await page.evaluate(() => location.protocol === 'file:'), 'setup: the page is a local file')
  const n0 = (await doc(page)).pages.length
  await drop(page, [path.join(ROOT, 'Notes')])
  await title(page, '가져오기 완료')
  const sum = await page.textContent('.modal')
  await page.click('.modal .acts button:has-text("확인")')
  const d1 = await doc(page)
  const by = (t) => d1.pages.find((p) => p.title === t)
  ok(/페이지 4개/.test(sum) && /이미지 1개/.test(sum), 'folder drop: imported like “폴더 선택…”', sum)
  ok(by('Notes') && by('One').parent === by('Notes').id && by('Two').parent === by('Sub').id && by('Sub').parent === by('Notes').id, 'folder drop: the folder tree is kept', d1.pages.slice(n0).map((p) => [p.title, p.parent]))
  ok(JSON.stringify(by('One').blocks).includes(`data-page=\\"${by('Two').id}\\"`) && by('One').blocks.some((b) => b.type === 'image' && b.src.startsWith('asset:')), 'folder drop: links and images inside the folder work')
  ok(!d1.pages.some((p) => p.title === 'HEAD'), 'folder drop: hidden folders (.git) are skipped')
  await drop(page, [DOCFILE])
  await title(page, 'Ophidian 문서에서 가져올 페이지')
  ok(/other-notes\.html/.test(await page.textContent('.oi-modal .x-note')) && (await doc(page)).pages.length === d1.pages.length, 'offidia file drop (no file access): the picker opens, nothing merged yet')
  await page.click('.modal .acts button:has-text("취소")')
  ok(!T.errs.length, 'no console errors (no file access)', T.errs.slice(0, 5))
  await T.browser.close()

  // ---- 파일에 직접 쓸 수 있는 브라우저(showOpenFilePicker가 있다), 편집 중 ----
  const B = await H.chromium.launch()
  const ctx = await B.newContext({ viewport: { width: 1300, height: 900 } })
  const pg = await ctx.newPage(); pg.setDefaultTimeout(8000)
  const errs = H.watchErrors(pg)
  await pg.goto(H.url(H.copy('fsa.html', 'empty+hook')))
  await pg.waitForFunction(() => !!window.offidia)
  ok(await pg.evaluate(() => typeof window.showOpenFilePicker === 'function'), 'setup: file access is available')
  await pg.evaluate(() => window.__ev("setMode('edit')")) // 파일 선택 창 없이 편집 모드로(저장은 하지 않는다)
  await pg.waitForSelector('body.editing')
  await drop(pg, [DOCFILE])
  await title(pg, 'Ophidian 문서에서 가져올 페이지')
  ok(!(await pg.$('.oi-same')), 'offidia file drop (file access, editing): another document opens the picker instead of connecting')
  await pg.click('.oi-modal .acts .primary')
  await title(pg, '가져오기 완료')
  await pg.click('.modal .acts button:has-text("확인")')
  const d2 = await doc(pg)
  ok(d2.pages.some((p) => p.title === 'Dropped Home') && d2.pages.some((p) => p.title === 'Dropped Kid') && await pg.evaluate(() => !window.offidia.status().connected), 'offidia file drop (file access): pages imported, the file is not connected')
  await drop(pg, [WEB])
  await title(pg, '가져오기 완료')
  await pg.click('.modal .acts button:has-text("확인")')
  ok((await doc(pg)).pages.some((p) => p.title === 'Web page'), 'plain HTML drop (file access, editing): imported as a page')
  ok(!errs.length, 'no console errors (file access)', errs.slice(0, 5))
  await B.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
