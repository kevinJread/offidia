// 미디어 블록 연기 시험: /파일 → 파일 고르기로 파일 블록 만들기, 그리고 북마크·임베드·오디오·파일·동영상·PDF 블록이
// 밝은/어두운 화면에서 모두 그려지는지. 바깥 주소로 나가는 요청은 막는다(오프라인에서도 같은 결과).
const H = require('./lib/harness'), { ok } = H
const fs = require('fs'), path = require('path')
;(async () => {
  const DIR = H.tmp('media'); fs.mkdirSync(DIR, { recursive: true })
  const html = H.copy('media/ophidian.html')
  const wav = (sec) => { const n = 8000 * sec, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44); return b }
  fs.writeFileSync(path.join(DIR, 'small.wav'), wav(2))
  fs.writeFileSync(path.join(DIR, 'doc.pdf'), '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
  fs.writeFileSync(path.join(DIR, 'memo.zip'), Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'binary'))
  const browser = await H.chromium.launch()
  const errs = []
  const newPage = async (opts) => {
    const ctx = await browser.newContext(opts)
    await ctx.addInitScript(H.noPicker)
    await ctx.route(/^https?:\/\//, (r) => r.abort())
    const page = await ctx.newPage(); page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
    await page.goto(H.url(html)); await page.waitForFunction(() => !!window.offidia)
    await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
    return { ctx, page }
  }

  // /파일 → 올리기 → 파일 블록
  {
    const { ctx, page } = await newPage({ viewport: { width: 1100, height: 900 } })
    await page.evaluate(() => window.offidia.loadDoc({ format: 'offidia/notes', pages: [{ id: 'p1', title: 't', blocks: [{ id: 'a', type: 'p', html: '' }] }] }))
    await page.click('[data-edit="a"]'); await page.keyboard.type('/파일')
    await page.waitForSelector('.menu .item')
    const items = await page.$$eval('.menu .item .lb', (e) => e.map((x) => x.textContent))
    ok(items.length >= 1 && items[0].includes('파일'), 'slash /파일 lists the file block first', items)
    await page.keyboard.press('Enter'); await page.waitForSelector('.modal .acts')
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button:nth-child(2)')])
    await fc.setFiles(path.join(DIR, 'memo.zip'))
    await page.waitForFunction(() => window.offidia.doc().pages[0].blocks.some((b) => b.type === 'file' && b.src), null, { timeout: 5000 }).catch(() => {})
    const d = await page.evaluate(() => window.offidia.doc())
    const b = d.pages[0].blocks.find((x) => x.type === 'file')
    ok(!!b && b.name === 'memo.zip' && b.size === 22 && /^asset:/.test(b.src || ''), 'picked file becomes a file block stored in the document', d.pages[0].blocks)
    ok(!!b && !!(d.assets || {})[(b.src || '').replace(/^asset:/, '')], 'asset is saved with the document', Object.keys(d.assets || {}))
    ok(await page.evaluate(() => /memo\.zip/.test(document.querySelector('.blk[data-type="file"]')?.textContent || '')), 'file card shows the name')
    await ctx.close()
  }

  // 모든 미디어 블록이 그려진다(밝게/어둡게)
  const BLOCKS = [
    { id: 'b1', type: 'bookmark', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
    { id: 'b2', type: 'bookmark', url: 'https://en.wikipedia.org/wiki/Notion_(productivity_software)' },
    { id: 'b4', type: 'bookmark', url: 'https://example.com/a/long/path?x=1', title: '직접 넣은 제목', desc: '직접 넣은 설명이 여기에 두 줄까지 보입니다.', thumb: 'https://example.com/thumb.png' },
    { id: 'e1', type: 'embed', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', caption: '유튜브' },
    { id: 'e2', type: 'embed', url: 'https://www.google.com/maps/place/Seoul+Station/@37.5547,126.9707,17z', height: 260 },
    { id: 'e3', type: 'embed', url: 'https://maps.app.goo.gl/abc' },
    { id: 'a1', type: 'audio', src: 'small.wav', name: 'small.wav' },
    { id: 'f1', type: 'file', src: 'memo.zip', name: 'memo.zip', size: 22 },
    { id: 'f2', type: 'video', src: '' }, { id: 'f3', type: 'pdf', src: 'doc.pdf', name: 'doc.pdf', height: 200 },
  ]
  for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await newPage({ viewport: { width: 1100, height: 2100 }, colorScheme: scheme })
    ok(await page.evaluate((bl) => window.offidia.loadDoc({ format: 'offidia/notes', pages: [{ id: 'p1', title: '미디어', blocks: bl }] }), BLOCKS), `${scheme}: loadDoc with media blocks`)
    await page.waitForTimeout(600)
    const r = await page.evaluate((ids) => ids.map((id) => { const el = document.querySelector(`.blk[data-id="${id}"]`); return { id, h: el ? Math.round(el.getBoundingClientRect().height) : -1, type: el && el.dataset.type } }), BLOCKS.map((b) => b.id))
    ok(r.every((x) => x.h > 10), `${scheme}: every media block is drawn`, r.filter((x) => !(x.h > 10)))
    const st = await page.evaluate(() => ({
      title: /직접 넣은 제목/.test(document.querySelector('.blk[data-id="b4"]').textContent), cap: /유튜브/.test(document.querySelector('.blk[data-id="e1"]').textContent),
      poster: (document.querySelector('.blk[data-id="e1"] .md-poster') || {}).href || null, frame: (document.querySelector('.blk[data-id="e2"] iframe') || { getAttribute: () => null }).getAttribute('src'),
      audio: !!document.querySelector('.blk[data-id="a1"] audio'), file: /memo\.zip/.test(document.querySelector('.blk[data-id="f1"]').textContent),
      types: [...new Set(window.offidia.doc().pages[0].blocks.map((b) => b.type))].join(),
    }))
    ok(st.title && st.cap, `${scheme}: bookmark title and embed caption shown`, st)
    ok(/youtube\.com\/watch\?v=jNQXAC9IVRw/.test(st.poster || '') && /google\.com\/maps.*output=embed/.test(st.frame || ''), `${scheme}: local file → youtube is a poster card, maps address becomes an embed frame`, [st.poster, st.frame])
    ok(st.audio && st.file, `${scheme}: audio player and file card`, st)
    ok(st.types === 'bookmark,embed,audio,file,video,pdf', `${scheme}: block types kept by normalize`, st.types)
    await page.mouse.move(5, 5)
    await page.screenshot({ path: H.tmp(`shot-${scheme}.png`), fullPage: false })
    await ctx.close()
  }
  ok(!errs.length, 'no page errors', errs.slice(0, 5))
  await browser.close(); process.exit(H.fails() ? 1 : 0)
})()
