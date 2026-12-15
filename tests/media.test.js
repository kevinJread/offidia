// 미디어 블록: 북마크 · 임베드 · 오디오 · 동영상 · 파일 · PDF (주소 변환, 파일 담기, 정화, 저장 왕복)
const H = require('./lib/harness'), { chromium, ok } = H
const fs = require('fs'), path = require('path')
const SRC = H.TARGET, DIR = H.tmp('test')
fs.mkdirSync(DIR, { recursive: true })
;(async () => {
  fs.copyFileSync(SRC, path.join(DIR, 'ophidian.html'))
  // 테스트 파일들
  const wav = (sec) => { const n = 8000 * sec, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 5)); return b }
  fs.writeFileSync(path.join(DIR, 'small.wav'), wav(2))
  fs.writeFileSync(path.join(DIR, 'big sound.wav'), wav(800)) // 6.4MB
  fs.writeFileSync(path.join(DIR, 'doc.pdf'), '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
  fs.writeFileSync(path.join(DIR, 'memo.zip'), Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'binary'))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|CORS|Access to fetch|Refused to (display|frame)|X-Frame-Options|Content Security Policy/i.test(m.text())) errors.push('console: ' + m.text()) })
  await page.addInitScript(() => { delete window.showOpenFilePicker })
  await page.goto('file:///' + path.join(DIR, 'ophidian.html').replace(/\\/g, '/'))
  await page.waitForSelector('.blk')
  const mk = (blocks) => ({ format: 'offidia/notes', version: 1, title: 't', home: 'p1', pages: [{ id: 'p1', title: '시험', icon: '', parent: null, blocks }] })
  const load = (blocks) => page.evaluate((d) => window.offidia.loadDoc(d), mk(blocks))
  const blocks = () => page.evaluate(() => window.offidia.doc().pages[0].blocks)
  await page.evaluate(() => window.offidia.setMode('edit'))
  ok(await page.evaluate(() => window.offidia.status().mode) === 'edit', '편집 모드')

  // --- 슬래시 → 북마크 ---
  await load([{ id: 'a', type: 'p', html: '' }])
  await page.click('[data-edit="a"]')
  await page.keyboard.type('/북마크')
  await page.waitForSelector('.menu .item')
  ok((await page.textContent('.menu')).includes('웹 북마크'), '슬래시 메뉴에 웹 북마크')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.modal input')
  await page.keyboard.type('example.com/some/path')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.bm')
  let bs = await blocks()
  ok(bs[0].type === 'bookmark' && bs[0].url === 'https://example.com/some/path', '북마크 블록 생성', bs[0])
  ok((await page.textContent('.bm-title')).length > 0 && (await page.textContent('.bm-url')).includes('example.com'), '북마크 카드(메타데이터 없이도) 표시', await page.textContent('.bm'))
  await page.waitForTimeout(1500)
  console.log('  fetched meta:', JSON.stringify((await blocks())[0]))
  // 편집
  await page.hover('.bm'); await page.click('.md-tools button')
  await page.waitForSelector('.modal .md-form')
  const inputs = await page.$$('.modal .md-form input')
  await inputs[1].fill('내 제목'); await page.fill('.modal textarea', '내 설명'); await inputs[2].fill('https://example.com/t.png')
  await page.click('.modal .acts .primary')
  bs = await blocks()
  ok(bs[0].title === '내 제목' && bs[0].desc === '내 설명' && bs[0].thumb === 'https://example.com/t.png', '북마크 직접 편집', bs[0])
  ok(await page.textContent('.bm-title') === '내 제목', '카드에 편집한 제목')
  await page.keyboard.press('Control+z')
  bs = await blocks()
  ok(bs[0].type === 'bookmark' && bs[0].title !== '내 제목', '실행 취소(편집 되돌림)', bs[0])
  await page.keyboard.press('Control+Shift+z')
  ok((await blocks())[0].title === '내 제목', '다시 실행')
  // 캡션
  await page.click('.md figcaption'); await page.keyboard.type('캡션입니다')
  ok((await blocks())[0].caption === '캡션입니다', '캡션 입력')

  // --- URL 붙여넣기 메뉴 ---
  const paste = (sel, data) => page.evaluate(([sel, data]) => {
    const el = document.querySelector(sel); el.focus()
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r)
    const dt = new DataTransfer(); for (const [k, v] of Object.entries(data)) dt.setData(k, v)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, [sel, data])
  await load([{ id: 'a', type: 'p', html: '' }, { id: 'b', type: 'p', html: '앞 글 ' }])
  await paste('[data-edit="a"]', { 'text/plain': 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s' })
  await page.waitForSelector('.menu .item')
  const items = await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.firstChild.textContent))
  ok(items.join('|') === '링크로 두기|북마크로 만들기|임베드', 'URL 붙여넣기 선택 메뉴', items)
  bs = await blocks()
  ok(/<a href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ&amp;t=1m5s">/.test(bs[0].html), '붙여 넣은 주소는 링크로', bs[0].html)
  await page.click('.menu .item:nth-child(3)')
  await page.waitForSelector('.md-frame .md-poster')
  bs = await blocks()
  ok(bs[0].type === 'embed' && bs[0].url.includes('dQw4w9WgXcQ') && bs[0].id === 'a', '임베드로 변환(빈 블록 대체)', bs[0])
  ok(await page.$eval('.md-poster', (a) => a.href.includes('youtube.com/watch') && a.target === '_blank') && !(await page.$('.md-frame iframe')), '로컬 파일: YouTube는 썸네일 카드(새 탭)')
  await paste('[data-edit="b"]', { 'text/plain': 'https://example.org/x', 'text/html': '<meta charset="utf-8"><a href="https://example.org/x">https://example.org/x</a>' })
  await page.waitForSelector('.menu .item')
  await page.click('.menu .item:nth-child(2)')
  await page.waitForSelector('.bm')
  bs = await blocks()
  ok(bs[1].html === '앞 글 ' || bs[1].html === '앞 글' || bs[1].html === '앞 글&nbsp;', '글이 있는 블록: 주소만 걷어냄', bs[1].html)
  ok(bs[2].type === 'bookmark' && bs[2].url === 'https://example.org/x', '글 아래에 북마크 삽입', bs[2])
  // 링크로 두기: Enter
  await load([{ id: 'a', type: 'p', html: '' }])
  await paste('[data-edit="a"]', { 'text/plain': 'https://example.org/keep' })
  await page.waitForSelector('.menu .item')
  await page.keyboard.press('Enter')
  bs = await blocks()
  ok(bs.length === 1 && bs[0].type === 'p' && bs[0].html.includes('<a href="https://example.org/keep">'), '링크로 두기', bs)
  ok(!(await page.$('.menu')), '메뉴 닫힘')
  await page.keyboard.type(' 뒤')
  console.log('  link 뒤 입력:', (await blocks())[0].html)
  // 여러 줄/일반 글 붙여넣기는 그대로
  await load([{ id: 'a', type: 'p', html: '' }])
  await paste('[data-edit="a"]', { 'text/plain': 'hello https://example.org' })
  ok(!(await page.$('.menu')) && (await blocks())[0].html === 'hello https://example.org', '주소가 아닌 글은 기존 동작', (await blocks())[0])

  // --- 임베드 변환표 ---
  const cases = [
    ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/abcdefghijk', 'https://www.youtube-nocookie.com/embed/abcdefghijk'],
    ['https://www.youtube.com/playlist?list=PL123abc', 'https://www.youtube-nocookie.com/embed/videoseries?list=PL123abc'],
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    ['https://www.figma.com/design/AbC123/My-File?node-id=1-2', 'https://www.figma.com/embed?embed_host=offidia&url=' + encodeURIComponent('https://www.figma.com/design/AbC123/My-File?node-id=1-2')],
    ['https://www.google.com/maps/place/Seoul+Station/@37.5547,126.9707,17z/data=!3m1', 'https://www.google.com/maps?q=Seoul+Station&ll=37.5547%2C126.9707&z=17&output=embed'],
    ['https://www.google.com/maps/@37.5,127.0,12z', 'https://www.google.com/maps?q=37.5%2C127.0&ll=37.5%2C127.0&z=12&output=embed'],
    ['https://www.google.com/maps/embed?pb=!1m18', 'https://www.google.com/maps/embed?pb=!1m18'],
    ['https://codepen.io/someone/pen/AbCdEf', 'https://codepen.io/someone/embed/AbCdEf?default-tab=result'],
    ['https://example.com/page', 'https://example.com/page'],
  ]
  await load(cases.map(([url], i) => ({ id: 'e' + i, type: 'embed', url })).concat([
    { id: 'x1', type: 'embed', url: 'javascript:alert(1)' }, { id: 'x2', type: 'embed', url: 'data:text/html,<script>alert(1)<\/script>' },
    { id: 'x3', type: 'embed', url: 'https://maps.app.goo.gl/abc' }, { id: 'x4', type: 'video', src: 'javascript:alert(1)' }, { id: 'x5', type: 'pdf', src: 'file:///C:/x.pdf' },
    { id: 'x6', type: 'bookmark', url: 'https://ok.example', thumb: 'javascript:1', title: 5 }]))
  await page.waitForTimeout(100)
  const got = await page.evaluate(() => Array.from(document.querySelectorAll('.blk')).map((r) => ({ id: r.dataset.id, src: (r.querySelector('iframe') || { getAttribute: () => null }).getAttribute('src'), card: !!r.querySelector('.md-file'), add: !!r.querySelector('.md-add') })))
  cases.forEach(([url, want], i) => { if (!/youtu/.test(url)) ok(got[i].src === want, '임베드 변환 ' + url, got[i].src) })
  bs = await blocks()
  const by = Object.fromEntries(bs.map((b) => [b.id, b])), gby = Object.fromEntries(got.map((g) => [g.id, g]))
  ok(by.x1.url === '' && by.x2.url === '' && gby.x1.add && !gby.x1.src, 'javascript:/data: 임베드 주소 차단', [by.x1, by.x2])
  ok(gby.x3.card && !gby.x3.src, '짧은 지도 주소는 링크 카드')
  ok(by.x4.src === '' && by.x5.src === '', '파일 블록의 위험한 스킴 차단', [by.x4, by.x5])
  ok(by.x6.thumb === '' && by.x6.title === '', '북마크 필드 정화', by.x6)

  // --- 파일 고르기 ---
  const pickInto = async (type, file, label) => {
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]'); await page.keyboard.type('/' + label)
    await page.waitForSelector('.menu .item'); await page.keyboard.press('Enter')
    await page.waitForSelector('.modal .acts')
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button:nth-child(2)')])
    await fc.setFiles(path.join(DIR, file))
  }
  await pickInto('audio', 'small.wav', '오디오')
  await page.waitForSelector('.md audio')
  bs = await blocks()
  ok(bs[0].type === 'audio' && bs[0].src.startsWith('asset:file-') && bs[0].name === 'small.wav' && bs[0].size === 16044, '오디오: 파일에 담김', { ...bs[0] })
  await page.waitForFunction(() => { const a = document.querySelector('.md audio'); return a && a.readyState >= 1 })
  const au = await page.$eval('.md audio', (a) => ({ src: a.src.slice(0, 5), dur: a.duration }))
  ok(au.src === 'blob:' && Math.abs(au.dur - 2) < 0.1, '오디오 플레이어가 재생 가능(blob)', au)
  // 살아 있는 노드 유지: 재생 위치가 다시 그려도 남는다
  await page.$eval('.md audio', (a) => { a.currentTime = 1; a.__mark = 1 })
  await page.click('.md figcaption'); await page.keyboard.press('Enter'); await page.keyboard.type('다음 줄')
  await page.waitForTimeout(50)
  const kept = await page.$eval('.md audio', (a) => ({ mark: a.__mark === 1, t: a.currentTime }))
  ok(kept.mark && kept.t >= 1, '다시 그려도 플레이어 유지(moveBefore)', kept)
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z')
  await page.waitForTimeout(50)
  console.log('  undo 후 블록:', JSON.stringify((await blocks()).map((b) => b.type)))

  await pickInto('pdf', 'doc.pdf', 'pdf')
  await page.waitForSelector('.md-frame iframe')
  await page.waitForFunction(() => (document.querySelector('.md-frame iframe').getAttribute('src') || '').startsWith('blob:'))
  bs = await blocks()
  ok(bs[0].type === 'pdf' && bs[0].src.startsWith('asset:') && !!(await page.$('.md-t-pdf .md-file[download="doc.pdf"]')), 'PDF: 내장 뷰어 + 다운로드 카드', bs[0].name)
  const pdfType = await page.evaluate(async () => (await (await fetch(document.querySelector('.md-frame iframe').src)).blob()).type)
  ok(pdfType === 'application/pdf', 'PDF blob 형식 고정', pdfType)
  // 높이 조절(아래 가장자리를 끈다. 화면 아래의 알림이 그 자리를 덮을 수 있으니 먼저 걷는다)
  await page.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.hidden = true })
  const box = await (await page.$('.md-frame')).boundingBox()
  await page.hover('.md-frame'); 
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 5); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, box.y + box.height - 205, { steps: 4 }); await page.mouse.up()
  bs = await blocks()
  ok(bs[0].height === 400, 'PDF 높이 조절(600→400)', bs[0].height)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(50)
  ok((await blocks())[0].height === undefined && (await page.$eval('.md-frame', (f) => f.style.height)) === '600px', '높이 조절 실행 취소')

  await pickInto('file', 'memo.zip', '파일')
  await page.waitForSelector('.md-file')
  await page.waitForFunction(() => (document.querySelector('.md-file').getAttribute('href') || '').startsWith('blob:'))
  const card = await page.$eval('.md-file', (a) => ({ t: a.textContent, dl: a.getAttribute('download') }))
  ok(card.dl === 'memo.zip' && card.t.includes('memo.zip') && card.t.includes('22 B'), '파일: 이름·크기 카드와 다운로드', card)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.md-file')])
  ok(dl.suggestedFilename() === 'memo.zip', '다운로드 동작', dl.suggestedFilename())

  // 큰 파일 → 링크
  // 크기는 넣기 전과 비교한다: serialize()에는 앱 코드도 들어 있어 절대 한도로 재면 앱이 커질 때마다 깨진다.
  // 담겼다면 6.1 MB 파일이 base64로 8 MB 넘게 늘어나므로 1 MB 미만이면 링크로 둔 것이다.
  const serBefore = await page.evaluate(() => window.offidia.serialize().length)
  await pickInto('audio', 'big sound.wav', '오디오')
  await page.waitForSelector('.modal h2')
  ok((await page.textContent('.modal')).includes('큰 파일') && (await page.textContent('.modal')).includes('6.1 MB'), '큰 파일 경고', await page.textContent('.modal'))
  await page.click('.modal .acts .primary')
  await page.waitForSelector('.md audio')
  bs = await blocks()
  ok(bs[0].src === 'big%20sound.wav' && bs[0].name === 'big sound.wav', '큰 파일: 링크(상대 경로)로', bs[0])
  await page.waitForFunction(() => document.querySelector('.md audio') && document.querySelector('.md audio').readyState >= 1)
  ok(!!(await page.$('.md-note')), '링크 파일 안내(편집 모드)')
  const ser0 = await page.evaluate(() => window.offidia.serialize().length)
  ok(ser0 - serBefore < 1e6, '링크로 둔 파일은 문서에 담기지 않음', { before: serBefore, after: ser0 })
  // 큰 파일 → 담기
  await pickInto('audio', 'big sound.wav', '오디오')
  await page.waitForSelector('.modal h2')
  await page.click('.modal .acts button:nth-child(2)')
  await page.waitForFunction(() => window.offidia.doc().pages[0].blocks[0].src.startsWith('asset:'), null, { timeout: 20000 })
  ok(true, '큰 파일: 파일에 담기')
  const ser1 = await page.evaluate(() => window.offidia.serialize().length)
  ok(ser1 - serBefore > 1e6, '담은 파일은 문서 크기에 들어감(위 링크 검사의 기준이 맞는지)', { before: serBefore, after: ser1 })

  // --- 끌어 놓기 ---
  await load([{ id: 'a', type: 'p', html: '글' }])
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array([1, 2, 3])], 'note.bin', { type: '' }))
    dt.items.add(new File(['%PDF-1.1'], 'drop.pdf', { type: 'application/pdf' }))
    document.querySelector('.blk').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
  await page.waitForFunction(() => window.offidia.doc().pages[0].blocks.length === 3)
  bs = await blocks()
  ok(bs[1].type === 'file' && bs[1].name === 'note.bin' && bs[2].type === 'pdf', '끌어 놓기: 파일·PDF 블록', bs.map((b) => b.type))

  // --- 파일 붙여넣기(탐색기에서 복사한 파일) ---
  await load([{ id: 'a', type: 'p', html: '' }])
  await page.evaluate(() => {
    const el = document.querySelector('[data-edit="a"]'); el.focus()
    const dt = new DataTransfer(); dt.items.add(new File(['abc'], 'paste.txt', { type: 'text/plain' }))
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await page.waitForFunction(() => window.offidia.doc().pages[0].blocks[0].type === 'file')
  ok((await blocks())[0].name === 'paste.txt', '파일 붙여넣기 → 파일 블록')
  // --- offidia 블록 복사 → 다른 문서에 붙여넣기(자산 포함) ---
  await page.click('.md figcaption'); await page.keyboard.press('Escape')
  const clip = await page.evaluate(() => { const dt = new DataTransfer(); document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return { own: dt.getData('application/x-offidia+json'), html: dt.getData('text/html'), text: dt.getData('text/plain') } })
  const own = JSON.parse(clip.own || '{}')
  ok(own.blocks && own.blocks[0].type === 'file' && Object.keys(own.assets || {}).length === 1, '복사: 클립보드에 자산 포함', clip)
  ok(clip.text.includes('paste.txt') && clip.html.includes('paste.txt'), '복사: HTML·Markdown 표현', clip)
  {
    const p3 = await ctx.newPage(); p3.on('pageerror', (e) => errors.push('p3: ' + e.message))
    await p3.addInitScript(() => { delete window.showOpenFilePicker })
    await p3.goto('file:///' + path.join(DIR, 'ophidian.html').replace(/\\/g, '/'))
    await p3.evaluate(() => window.offidia.setMode('edit'))
    await p3.evaluate(() => window.offidia.loadDoc({ format: 'offidia/notes', pages: [{ id: 'p1', title: 't', blocks: [{ id: 'a', type: 'p', html: '' }] }] }))
    await p3.evaluate((own) => { const el = document.querySelector('[data-edit="a"]'); el.focus(); const dt = new DataTransfer(); dt.setData('application/x-offidia+json', own); dt.setData('text/plain', 'x'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, clip.own)
    await p3.waitForSelector('a.md-file')
    await p3.waitForFunction(() => (document.querySelector('a.md-file').getAttribute('href') || '').startsWith('blob:'))
    const d3 = await p3.evaluate(() => window.offidia.doc())
    // 시작 문서의 자산도 남아 있을 수 있으므로(loadDoc은 앞 문서의 자산을 지우지 않는다) 개수가 아니라 붙여 넣은 블록의 자산을 본다
    const b3 = d3.pages[0].blocks[0], k3 = String(b3.src || '').replace(/^asset:/, '')
    ok(b3.type === 'file' && String(b3.src).startsWith('asset:') && d3.assets[k3] === Object.values(own.assets)[0], '다른 문서에 붙여넣기: 자산 따라옴', d3.pages[0].blocks)
    await p3.close()
  }
  // --- http로 열린 문서에서는 YouTube 플레이어 ---
  {
    const http = require('http')
    const srv = http.createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(fs.readFileSync(path.join(DIR, 'ophidian.html'))) })
    await new Promise((r) => srv.listen(0, '127.0.0.1', r))
    const p4 = await ctx.newPage(); p4.on('pageerror', (e) => errors.push('p4: ' + e.message))
    await p4.goto(`http://127.0.0.1:${srv.address().port}/ophidian.html`)
    await p4.evaluate(() => window.offidia.loadDoc({ format: 'offidia/notes', pages: [{ id: 'p1', title: 't', blocks: [{ id: 'e', type: 'embed', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw&t=1m5s' }] }] }))
    await p4.waitForSelector('.md-frame iframe')
    const fr = await p4.$eval('.md-frame iframe', (f) => ({ src: f.getAttribute('src'), sandbox: f.getAttribute('sandbox') }))
    ok(fr.src === 'https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?start=65' && fr.sandbox.includes('allow-scripts') && !fr.sandbox.includes('top-navigation'), 'http 문서: YouTube 임베드 주소·sandbox', fr)
    await p4.waitForTimeout(5000)
    const yt = p4.frames().find((f) => /youtube/.test(f.url()))
    let txt = ''; try { txt = await yt.evaluate(() => document.body.innerText.slice(0, 100)) } catch (e) { txt = 'ERR ' + e.message }
    console.log('  YouTube frame(http):', JSON.stringify(txt))
    ok(!/153/.test(txt), 'http 문서: YouTube 플레이어 오류 없음(온라인일 때)', txt)
    await p4.close(); srv.close()
  }

  // --- 저장 왕복 ---
  await load([{ id: 'a', type: 'p', html: '글' }])
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array([1, 2, 3])], 'note.bin', { type: '' }))
    dt.items.add(new File(['%PDF-1.1'], 'drop.pdf', { type: 'application/pdf' }))
    document.querySelector('.blk').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
  await page.waitForFunction(() => window.offidia.doc().pages[0].blocks.length === 3)
  const before = await blocks()
  const html = await page.evaluate(() => window.offidia.serialize())
  const m = html.match(/id="offidia-doc">([\s\S]*?)<\/script>/)
  const doc = JSON.parse(m[1])
  ok(Object.keys(doc.assets || {}).length === 2 && Object.values(doc.assets).every((v) => v.startsWith('data:application/')), '직렬화에 자산 포함', Object.keys(doc.assets || {}))
  await load([{ id: 'z', type: 'p', html: '' }])
  ok(await page.evaluate((d) => window.offidia.loadDoc(d), doc), 'loadDoc 왕복')
  ok(JSON.stringify(await blocks()) === JSON.stringify(before), '왕복 후 블록 동일')
  await page.waitForSelector('.md-frame iframe')
  // 새로 연 파일에서도(자산 불러오기)
  fs.writeFileSync(path.join(DIR, 'saved.html'), html)
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push('p2: ' + e.message))
  await p2.goto('file:///' + path.join(DIR, 'saved.html').replace(/\\/g, '/'))
  await p2.waitForSelector('.md-file')
  ok(await p2.evaluate(() => window.offidia.doc().pages[0].blocks.length === 3 && Object.keys(window.offidia.doc().assets).length === 2), '저장한 파일 다시 열기(보기 모드 렌더)')
  ok(!(await p2.$('.md-tools')) && !(await p2.$('.md-resize')), '보기 모드에는 편집 도구 없음')
  await p2.close()

  // --- 복제, 블록 메뉴, 오프라인, 검색, 마크다운 ---
  await load([{ id: 'bm', type: 'bookmark', url: 'https://example.com/a', title: '고래 사전', desc: '바다 이야기', thumb: '', caption: '' },
    { id: 'em', type: 'embed', url: 'https://vimeo.com/76979871', caption: '영상 <b>캡션</b>' }, { id: 'au', type: 'audio', src: 'small.wav', name: 'small.wav', caption: '' },
    { id: 'p', type: 'p', html: '끝' }])
  await page.waitForSelector('.md-frame iframe')
  await ctx.setOffline(true)
  await page.waitForFunction(() => !document.querySelector('.md-frame') && document.querySelector('.md-t-embed .md-file'))
  ok((await page.textContent('.md-t-embed .md-file')).includes('오프라인'), '오프라인: 임베드가 링크 카드로', await page.textContent('.md-t-embed .md-file'))
  await ctx.setOffline(false)
  await page.waitForSelector('.md-frame iframe')
  ok(true, '온라인 복귀: 임베드 복원')
  await page.evaluate(() => { navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve() } })
  await page.click('.more-btn, [title*="더 보기"]').catch(() => {})
  const md = await page.evaluate(() => { const it = Array.from(document.querySelectorAll('.menu .item')).find((x) => x.textContent.includes('Markdown')); if (it) it.click(); return new Promise((r) => setTimeout(() => r(window.__copied), 200)) })
  console.log('  markdown:\n' + md)
  ok(!!md && md.includes('[고래 사전](https://example.com/a)') && md.includes('[영상 캡션](https://vimeo.com/76979871)') && md.includes('[small.wav](small.wav)'), 'Markdown 내보내기')
  await page.keyboard.press('Control+p')
  await page.waitForSelector('.modal.search input'); await page.keyboard.type('고래')
  ok((await page.textContent('.results')).includes('시험'), '검색에 북마크 제목', await page.textContent('.results'))
  await page.keyboard.press('Escape')
  // 복제
  await page.click('.md-t-bookmark figcaption'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+d')
  bs = await blocks()
  ok(bs[1].type === 'bookmark' && bs[1].title === '고래 사전' && bs[1].id !== 'bm', '복제')
  // 블록 메뉴: 임베드로 바꾸기
  await page.keyboard.press('Control+z')
  await page.hover('.md-t-bookmark'); await page.waitForSelector('.gutter:not([hidden])')
  await page.click('.gutter .g-handle, .gutter [class*=handle], .gutter > :last-child')
  await page.waitForSelector('.menu .item')
  const mi = await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.firstChild.textContent))
  ok(mi.includes('북마크 편집') && mi.includes('임베드로 바꾸기') && mi.includes('주소 복사'), '블록 메뉴 항목', mi)
  await page.evaluate(() => Array.from(document.querySelectorAll('.menu .item')).find((x) => x.textContent.includes('임베드로 바꾸기')).click())
  bs = await blocks()
  ok(bs[0].type === 'embed' && bs[0].url === 'https://example.com/a' && bs[0].title === undefined, '북마크 → 임베드 전환', bs[0])
  // 기본 회귀: 글 입력 · 실행 취소
  await load([{ id: 'a', type: 'p', html: '' }])
  await page.click('[data-edit="a"]'); await page.keyboard.type('안녕 '); await page.keyboard.type('# ')
  await page.keyboard.type('제목'); await page.keyboard.press('Enter'); await page.keyboard.type('둘째')
  bs = await blocks()
  ok(bs.length >= 2 && bs[bs.length - 1].html === '둘째', '회귀: 글 입력/Enter', bs)
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z')
  ok((await blocks()).length === 1, '회귀: 실행 취소')
  await page.screenshot({ path: path.join(H.dir, 'shot-last.png') })
  ok(errors.length === 0, '콘솔 오류 없음', errors)
  await browser.close()
  console.log(H.fails() ? `\n${H.fails()} FAILED` : '\nALL PASSED')
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error('CRASH', e); process.exit(2) })
