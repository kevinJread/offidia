// 문서 나누기(doc-split.js)와 가져온 그림 줄이기(import-image.js).
//  - 그림: PNG → WebP(긴 변 · 화질), 움직이는 GIF → 움직이는 WebP(장면 · 시간 · 반복 그대로, 마지막 장면이 원본과 거의 같다), APNG · 작은 그림 · '줄이지 않기'는 그대로
//  - 편집 중: 문서 메뉴의 나누기 → 알맞게 골라 둠 → 더 골라 새 문서 둘(폴더의 같은 이름은 덮어쓰지 않음) → 새 문서의 페이지 · 자산 · 돌아오는 링크,
//    이 문서의 안내 페이지(같은 id) · 옮긴 하위를 가리키던 링크 → 파일 링크 · 인라인 데이터베이스 → 페이지 줄, 실행 취소
//  - 가득 참: 넣으면 넘는 그림은 넣지 않고 묻는다, 크기 때문에 저장이 실패하면(RangeError) 묻고 다시 시도하지 않는다 · 상태 표시
//  - 노션 가져오기: 다 읽은 것이 이 문서보다 크면 나눠서 가져오기 → 행을 새 문서 둘로(데이터베이스 · 맨 위 페이지의 자리 표시), 남은 것은 이 문서에,
//    그림은 WebP(GIF는 움직이는 채로), APNG는 그대로. 중단 → 이어서(줄이기를 바꿔) 하면 쌓아 둔 그림도 줄이고 쌓아 둔 것도 바꿔 둔다
// 폴더 고르기(showDirectoryPicker)는 메모리의 가짜 폴더로 바꾼다. 노션 API · 파일 저장소는 가로챈다(네트워크를 쓰지 않는다).
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs'), path = require('path'), zlib = require('zlib')
const media = (n) => fs.readFileSync(path.join(H.ROOT, 'docs', 'media', n))
const HERO = media('hero-dark.png'), HERO2 = media('hero-light.png'), GIF = media('editing.gif')
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }
/** PNG에 acTL 조각(움직이는 PNG 표시)을 IHDR 뒤에 끼운다 */
function apng(png) {
  const data = Buffer.concat([u32(1), u32(0)]), type = Buffer.from('acTL')
  return Buffer.concat([png.subarray(0, 33), u32(8), type, data, u32(zlib.crc32(Buffer.concat([type, data]))), png.subarray(33)])
}
const APNG = apng(HERO)
const TINY = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---- 가짜 노션: Book › (그림, Ch1(GIF), Ch2(APNG · PNG), Shots(행 4개, 행마다 첨부 300KB)) ----
const TOKEN = 'ntn_split_test'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Notion-Version', 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' }
const S3 = 'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/'
const T0 = '2026-01-02T03:04:05.000Z'
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const dl = (id) => String(id).replace(/-/g, '')
const BOOK = U(1), CH1 = U(2), CH2 = U(3), DB = U(10), DS = U(11), BIG = U(4)
const ann = { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' }
const rt = (content) => ({ type: 'text', text: { content, link: null }, annotations: ann, plain_text: content, href: null })
const men = (id, plain) => ({ type: 'mention', mention: { type: 'page', page: { id } }, annotations: ann, plain_text: plain, href: null })
const hosted = (name) => ({ type: 'file', file: { url: S3 + name + '?X-Amz-Signature=x', expiry_time: '2026-12-31T00:00:00.000Z' } })
let bseq = 0
const B = (type, data) => ({ object: 'block', id: U(1000 + ++bseq), type, [type]: data, has_children: false, in_trash: false, created_time: T0, last_edited_time: T0 })
const para = (r) => B('paragraph', { rich_text: Array.isArray(r) ? r : [rt(r)], color: 'default' })
const img = (name) => B('image', { caption: [], ...hosted(name) })
const page = (id, parent, title) => ({ object: 'page', id, parent, created_time: T0, last_edited_time: T0, in_trash: false, icon: null, cover: null, properties: { title: { id: 'title', type: 'title', title: [rt(title)] } } })
const ATT = {}
const KIM = U(900), LEE = U(901) // 구성원: 행의 사람 속성 — Shot 1 · 2는 Kim, 3 · 4는 Lee
const USERS = [{ object: 'user', id: KIM, type: 'person', name: 'Kim', avatar_url: null, person: { email: 'kim@example.com' } }, { object: 'user', id: LEE, type: 'person', name: 'Lee', avatar_url: null, person: {} }]
const ROWS = [1, 2, 3, 4].map((i) => {
  const id = U(30 + i), name = `att${i}.bin`
  ATT[name] = Buffer.from(Array.from({ length: 300 * 1024 }, (_, k) => (k * 7919 + i * 104729) % 251))
  return { object: 'page', id, parent: { type: 'data_source_id', data_source_id: DS, database_id: DB }, created_time: T0, last_edited_time: T0, in_trash: false, icon: null, cover: null,
    properties: { Name: { id: 'title', type: 'title', title: [rt('Shot ' + i)] }, Files: { id: 'fl', type: 'files', files: [{ name, ...hosted(name) }] }, Who: { id: 'who', type: 'people', people: [{ object: 'user', id: i < 3 ? KIM : LEE }] } } }
})
const PAGES = { [dl(BOOK)]: page(BOOK, { type: 'workspace', workspace: true }, 'Book'), [dl(CH1)]: page(CH1, { type: 'page_id', page_id: BOOK }, 'Ch1'), [dl(CH2)]: page(CH2, { type: 'page_id', page_id: BOOK }, 'Ch2') }
for (const r of ROWS) PAGES[dl(r.id)] = r
PAGES[dl(BIG)] = page(BIG, { type: 'workspace', workspace: true }, 'Big') // 검색에는 없다: only로만 가져온다
const CHILDREN = {
  [dl(BOOK)]: [para('Book intro'), img('hero.png'), B('child_page', { title: 'Ch1' }), B('child_page', { title: 'Ch2' }), B('child_database', { title: 'Shots' })],
  [dl(CH1)]: [para([rt('See '), men(CH2, 'Ch2')]), img('anim.gif')],
  [dl(CH2)]: [img('apng.png'), img('hero2.png')],
}
CHILDREN[dl(BOOK)][2].id = CH1; CHILDREN[dl(BOOK)][3].id = CH2; CHILDREN[dl(BOOK)][4].id = DB
for (const r of ROWS) CHILDREN[dl(r.id)] = [para('Body of ' + r.properties.Name.title[0].plain_text)]
CHILDREN[dl(BIG)] = [para('Big files'), B('file', { caption: [], name: 'huge.bin', ...hosted('huge.bin') }), B('file', { caption: [], name: 'gone.bin', ...hosted('gone.bin') }), img('hero.png')]
const DBO = { object: 'database', id: DB, title: [rt('Shots')], parent: { type: 'page_id', page_id: BOOK }, is_inline: true, in_trash: false, icon: null, cover: null, created_time: T0, last_edited_time: T0, data_sources: [{ id: DS, name: 'Shots' }] }
const DSO = { object: 'data_source', id: DS, title: [rt('Shots')], parent: { type: 'database_id', database_id: DB }, database_parent: { type: 'page_id', page_id: BOOK }, created_time: T0, last_edited_time: T0, in_trash: false,
  properties: { Name: { id: 'title', name: 'Name', type: 'title', title: {} }, Files: { id: 'fl', name: 'Files', type: 'files', files: {} }, Who: { id: 'who', name: 'Who', type: 'people', people: {} } } }
const FILES = { 'hero.png': [HERO, 'image/png'], 'anim.gif': [GIF, 'image/gif'], 'apng.png': [APNG, 'image/png'], 'hero2.png': [HERO2, 'image/png'] }
for (const [k, v] of Object.entries(ATT)) FILES[k] = [v, 'application/octet-stream']
function fakeNotion() {
  const N = { log: [], delay: new Map() }
  const json = (route, status, body) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const list = (results) => ({ object: 'list', results, has_more: false, next_cursor: null })
  const nf = (route) => json(route, 404, { object: 'error', status: 404, code: 'object_not_found', message: 'not found' })
  N.api = async (route) => {
    const req = route.request(), u = new URL(req.url()), method = req.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const key = `${method} ${u.pathname}`
    N.log.push(key)
    const wait = N.delay.get(key)
    if (wait) await sleep(wait)
    if (req.headers().authorization !== 'Bearer ' + TOKEN) return json(route, 401, { object: 'error', status: 401, code: 'unauthorized', message: 'bad token' })
    let m
    if (key === 'GET /v1/users/me') return json(route, 200, { object: 'user', id: U(800), type: 'bot', name: 'split', bot: { owner: { type: 'workspace', workspace: true }, workspace_name: 'WS' } })
    if (key === 'GET /v1/users') return json(route, 200, list(USERS))
    if (key === 'POST /v1/search') return json(route, 200, list([PAGES[dl(BOOK)], PAGES[dl(CH1)], PAGES[dl(CH2)], DSO, ...ROWS]))
    if ((m = u.pathname.match(/^\/v1\/blocks\/([\w-]+)\/children$/))) return json(route, 200, list(CHILDREN[dl(m[1])] || []))
    if ((m = u.pathname.match(/^\/v1\/pages\/([\w-]+)$/))) return PAGES[dl(m[1])] ? json(route, 200, PAGES[dl(m[1])]) : nf(route)
    if ((m = u.pathname.match(/^\/v1\/databases\/([\w-]+)$/))) return dl(m[1]) === dl(DB) ? json(route, 200, DBO) : nf(route)
    if (key === 'GET /v1/views') return json(route, 200, list([]))
    if ((m = u.pathname.match(/^\/v1\/data_sources\/([\w-]+)$/))) return dl(m[1]) === dl(DS) ? json(route, 200, DSO) : nf(route)
    if ((m = u.pathname.match(/^\/v1\/data_sources\/([\w-]+)\/query$/))) return dl(m[1]) === dl(DS) ? json(route, 200, list(ROWS)) : nf(route)
    return nf(route)
  }
  N.files = async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()
    N.log.push('S3 ' + name)
    const f = FILES[name]
    if (!f) return route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, body: '' })
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': f[1] }, body: f[0] })
  }
  return N
}

;(async () => {
  const T = await H.open({ kind: 'empty+hook', edit: true, timeout: 20000, ignore: /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|status of (401|403|404)/ })
  const { page: pg, ctx } = T
  const N = fakeNotion()
  await ctx.route(/^https:\/\/api\.notion\.com\//, N.api)
  await ctx.route(/^https:\/\/prod-files-secure\.s3\.us-west-2\.amazonaws\.com\//, N.files)
  const ev = (s) => pg.evaluate((x) => window.__ev(x), s)
  const doc = () => pg.evaluate(() => window.offidia.doc())
  const btn = (text) => pg.locator('.modal .acts button', { hasText: text })
  const modalTitle = (t, timeout = 30000) => pg.waitForFunction((x) => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === x), t, { timeout })
  const b64 = (b) => b.toString('base64')
  // 가짜 폴더: 파일 이름 → 쓴 글
  await pg.evaluate(() => {
    window.__dir = {}
    const fileH = (name) => ({ name, kind: 'file', createWritable: async () => { let buf = ''; return { write: async (s) => { buf += typeof s === 'string' ? s : await new Blob([s]).text() }, abort: async () => {}, close: async () => { window.__dir[name] = buf } } } })
    const dirH = { name: 'out', kind: 'directory', getFileHandle: async (name, o = {}) => { if (!(name in window.__dir)) { if (!o.create) throw new DOMException('no', 'NotFoundError'); window.__dir[name] = '' } return fileH(name) } }
    window.showDirectoryPicker = async (o) => { window.__dirOpts = o; return dirH }
  })
  /** 가짜 폴더의 파일 → 문서(그 안의 문서 블록) */
  const partDoc = (name) => pg.evaluate((n) => { const html = window.__dir[n]; const body = html && window.__ev('extractDocBlock')(html); return body ? JSON.parse(body.replace(/\\u003c/g, '<')) : null }, name)

  // ---- 그림 줄이기 ----
  const conv = (bytes, type, level) => pg.evaluate(async ({ b, type, level }) => {
    const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0))
    const out = await window.__ev('importImageBlob')(new Blob([u], { type }), level)
    if (!out) return null
    const a = new Uint8Array(await out.arrayBuffer()), s = (i, n) => String.fromCharCode(...a.subarray(i, i + n))
    const info = { type: out.type, size: out.size, riff: s(0, 4) + s(8, 4), anim: s(12, 4) === 'VP8X' && (a[20] & 2) !== 0 }
    const dec = new ImageDecoder({ data: a, type: 'image/webp' })
    await dec.tracks.ready; await dec.completed
    const tr = dec.tracks.selectedTrack
    info.frames = tr.frameCount; info.rep = tr.repetitionCount === Infinity ? 'inf' : tr.repetitionCount
    let dur = 0
    for (let i = 0; i < tr.frameCount; i++) { const { image } = await dec.decode({ frameIndex: i }); if (!i) { info.w = image.displayWidth; info.h = image.displayHeight } dur += image.duration || 0; image.close() }
    info.dur = Math.round(dur / 1000)
    dec.close()
    return info
  }, { b: b64(bytes), type, level })
  const still = await conv(HERO, 'image/png', 'small')
  ok(still && still.type === 'image/webp' && still.riff === 'RIFFWEBP' && !still.anim && still.size < HERO.length / 3, 'image: PNG → WebP, much smaller', [still, HERO.length])
  ok(still && Math.max(still.w, still.h) <= 1600, 'image: small keeps the long side within 1600', still)
  const normal = await conv(HERO, 'image/png', 'normal')
  ok(normal && normal.size < HERO.length && normal.size > still.size, 'image: normal is smaller than the PNG but larger than small', [normal && normal.size, still && still.size])
  eq('image: keep · APNG · a tiny PNG stay as they are', [await conv(HERO, 'image/png', 'keep'), await conv(APNG, 'image/png', 'small'), await conv(TINY, 'image/png', 'small')], [null, null, null])
  // 움직이는 GIF: 장면 · 시간 · 반복, 마지막 장면 · 가운데 시각의 장면이 원본과 거의 같다
  const gifInfo = await pg.evaluate(async (b) => {
    const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0))
    const dec = new ImageDecoder({ data: u, type: 'image/gif' })
    await dec.tracks.ready; await dec.completed
    const tr = dec.tracks.selectedTrack
    let dur = 0
    for (let i = 0; i < tr.frameCount; i++) { const { image } = await dec.decode({ frameIndex: i }); const ms = Math.round((image.duration || 0) / 1000); dur += ms <= 10 ? 100 : ms; image.close() }
    dec.close()
    return { frames: tr.frameCount, dur, rep: tr.repetitionCount === Infinity ? 'inf' : tr.repetitionCount }
  }, b64(GIF))
  const anim = await conv(GIF, 'image/gif', 'small')
  ok(anim && anim.type === 'image/webp' && anim.anim && anim.frames > 1 && anim.size < GIF.length, 'gif: animated WebP, smaller, more than one frame', [anim, gifInfo, GIF.length])
  eq('gif: total time and loop count are kept', anim && [anim.dur, anim.rep], [gifInfo.dur, gifInfo.rep])
  const look = await pg.evaluate(async ({ g }) => {
    const u = Uint8Array.from(atob(g), (c) => c.charCodeAt(0))
    const webp = new Uint8Array(await (await window.__ev('importImageBlob')(new Blob([u], { type: 'image/gif' }), 'small')).arrayBuffer())
    // 시각 t(ms)에 보이는 장면을 W×H로 그린 픽셀
    const at = async (data, type, t) => {
      const dec = new ImageDecoder({ data, type })
      await dec.tracks.ready; await dec.completed
      const n = dec.tracks.selectedTrack.frameCount
      let acc = 0, idx = n - 1
      for (let i = 0; i < n; i++) { const { image } = await dec.decode({ frameIndex: i }); const ms = Math.round((image.duration || 0) / 1000); acc += type === 'image/gif' && ms <= 10 ? 100 : ms; image.close(); if (acc > t) { idx = i; break } }
      const { image } = await dec.decode({ frameIndex: idx })
      const c = new OffscreenCanvas(320, 200), x = c.getContext('2d')
      x.drawImage(image, 0, 0, 320, 200); image.close(); dec.close()
      return x.getImageData(0, 0, 320, 200).data
    }
    const diff = async (t) => { const a = await at(u, 'image/gif', t), b = await at(webp, 'image/webp', t); let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) / 3 }
    return { mid: await diff(2000), end: await diff(1e9) }
  }, { g: b64(GIF) })
  ok(look.mid < 8 && look.end < 8, 'gif: the frame at 2s and the last frame look like the original (mean channel diff < 8)', look)

  // ---- 편집 중 나누기 ----
  await ev('DOC_LIMIT.max = 1.6e6')
  const heroData = 'data:image/png;base64,' + b64(HERO), gifData = 'data:image/gif;base64,' + b64(GIF)
  const fileData = (i) => 'data:application/octet-stream;base64,' + Buffer.alloc(225000, 65 + i).toString('base64')
  const homeId = (await doc()).home
  const okLoad = await pg.evaluate(({ heroData, gifData, files, homeId }) => window.offidia.loadDoc({
    title: 'Split me', home: homeId,
    pages: [
      { id: homeId, title: 'Home', blocks: [{ id: 'b-h1', type: 'p', html: 'To <a href="#p/p-a1" data-page="p-a1">Alpha 1</a>' }, { id: 'b-h2', type: 'page', page: 'p-a' }, { id: 'b-h3', type: 'database', db: 'p-db' }] },
      { id: 'p-a', title: 'Alpha', parent: null, blocks: [{ id: 'b-a1', type: 'image', src: 'asset:img-hero', caption: '' }, { id: 'b-a2', type: 'page', page: 'p-a1' }] },
      { id: 'p-a1', title: 'Alpha 1', parent: 'p-a', blocks: [{ id: 'b-a11', type: 'image', src: 'asset:img-gif', caption: '' }, { id: 'b-a12', type: 'p', html: 'Back <a href="#p/' + homeId + '" data-page="' + homeId + '">Home</a>' }] },
      { id: 'p-db', title: 'Files DB', parent: null, blocks: [], db: { props: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'c-f', name: 'Files', type: 'files' }], views: [{ id: 'v1', type: 'table', name: 'Table' }] } },
      ...[1, 2, 3].map((i) => ({ id: 'p-r' + i, title: 'Row ' + i, parent: 'p-db', props: { 'c-f': [{ name: `r${i}.bin`, src: 'asset:file-r' + i }] }, blocks: [] })),
      { id: 'p-c', title: 'Small', parent: null, blocks: [{ id: 'b-c1', type: 'p', html: 'tiny' }] },
    ],
    assets: { 'img-hero': heroData, 'img-gif': gifData, 'file-r1': files[0], 'file-r2': files[1], 'file-r3': files[2] },
  }), { heroData, gifData, files: [1, 2, 3].map(fileData), homeId })
  ok(okLoad, 'edit: a document with large images and files')
  const lenBefore = await pg.evaluate(() => window.offidia.docText().length)
  ok(lenBefore > 1.6e6, 'edit: it is over the (lowered) limit', lenBefore)
  await pg.evaluate(() => { window.__dir['Alpha.html'] = 'existing' })
  void ev('openDocumentMenu(document.body)')
  await pg.waitForSelector('.doc-menu')
  ok(await pg.locator('.doc-menu', { hasText: '문서 나누기…' }).count() === 1, 'edit: the document menu has "Split document…"')
  await pg.locator('.doc-menu .mi, .doc-menu button, .doc-menu [role=menuitem]', { hasText: '문서 나누기…' }).first().click()
  await modalTitle('문서 나누기')
  const picked = () => pg.evaluate(() => [...document.querySelectorAll('.sp-list .ni-item')].map((l) => [l.querySelector('.ni-name').textContent, l.querySelector('input').checked, l.querySelector('input').disabled]))
  const auto = await picked()
  ok(auto.some(([n, c]) => n === 'Alpha' && c) && !auto.some(([n, c]) => n === 'Home' && c), 'pick: Alpha (the largest) is picked, Home is not', auto)
  ok(/이 문서에 남는 크기: .+ \/ .+/.test(await pg.textContent('.sp-sum')) && /새 문서 1개로 옮깁니다/.test(await pg.textContent('.sp-sum')) && !/null/.test(await pg.textContent('.sp-sum')), 'pick: the summary shows what stays and one new document (and nothing else)', await pg.textContent('.sp-sum'))
  // Files DB도 옮긴다 → 새 문서 둘
  await pg.locator('.sp-list .ni-item', { hasText: 'Files DB' }).locator('input').check()
  ok(/새 문서 2개로 옮깁니다/.test(await pg.textContent('.sp-sum')), 'pick: picking Files DB too makes two new documents', await pg.textContent('.sp-sum'))
  await btn('폴더를 골라 저장…').click()
  await modalTitle('문서를 나눴습니다')
  const files = await pg.evaluate(() => Object.keys(window.__dir).sort())
  eq('write: two files in the folder, the existing Alpha.html is not overwritten', [files, await pg.evaluate(() => window.__dir['Alpha.html'])], [['Alpha 2.html', 'Alpha.html', 'Files DB.html'], 'existing'])
  ok(await pg.evaluate(() => window.__dirOpts && window.__dirOpts.mode === 'readwrite'), 'write: asks for a folder it can write')
  const pa = await partDoc('Alpha 2.html'), pf = await partDoc('Files DB.html')
  const cur = await doc()
  ok(pa && pa.docId !== cur.docId && pa.title === 'Alpha 2', 'part: a new document with its own id and title', pa && [pa.docId, pa.title])
  eq('part: Alpha with its subpage and both images', pa && [pa.pages.map((p) => p.title), Object.keys(pa.assets).sort()], [['Alpha', 'Alpha 1'], ['img-gif', 'img-hero']])
  const back = pa && pa.pages.find((p) => p.id === 'p-a1').blocks.find((b) => b.id === 'b-a12').html
  ok(/href="ophidian\.html#p\/[^"]+"/.test(back) && !/data-page/.test(back), 'part: a link to a page left behind points to this file', back)
  eq('part: the database with its rows and their files', pf && [pf.pages.map((p) => p.title), !!pf.pages[0].db, Object.keys(pf.assets).sort()], [['Files DB', 'Row 1', 'Row 2', 'Row 3'], true, ['file-r1', 'file-r2', 'file-r3']])
  const stubA = cur.pages.find((p) => p.id === 'p-a'), stubD = cur.pages.find((p) => p.id === 'p-db')
  ok(stubA && stubA.blocks.length === 1 && stubA.blocks[0].type === 'callout' && stubA.blocks[0].html.includes('href="Alpha%202.html#p/p-a"'), 'this doc: Alpha is a notice page (same id) linking to its file', stubA)
  ok(stubD && !stubD.db && stubD.blocks[0].html.includes('Files%20DB.html#p/p-db'), 'this doc: Files DB is a notice page, no longer a database', stubD)
  eq('this doc: the moved subpage and rows are gone', cur.pages.map((p) => p.title).sort(), ['Alpha', 'Files DB', 'Home', 'Small'])
  const home = cur.pages.find((p) => p.id === homeId)
  ok(/href="Alpha%202\.html#p\/p-a1"/.test(home.blocks.find((b) => b.id === 'b-h1').html), 'this doc: the link to the moved subpage goes to the new file', home.blocks[0])
  eq('this doc: the inline database became a page line to the notice', home.blocks.find((b) => b.id === 'b-h3') && [home.blocks.find((b) => b.id === 'b-h3').type, home.blocks.find((b) => b.id === 'b-h3').page], ['page', 'p-db'])
  const lenAfter = await pg.evaluate(() => window.offidia.docText().length)
  ok(lenAfter < 200000, 'this doc: much smaller now (the moved images and files are not saved)', [lenBefore, lenAfter])
  await btn('확인').click()
  await pg.evaluate(() => document.activeElement && document.activeElement.blur())
  await pg.keyboard.press('Control+z'); await sleep(250)
  eq('undo: brings the moved pages back', (await doc()).pages.length, 8)
  await pg.keyboard.press('Control+Shift+z'); await sleep(250)
  eq('redo: splits again', (await doc()).pages.length, 4)

  // ---- 가득 참: 넣지 않고 묻는다 ----
  await ev(`DOC_LIMIT.max = docSizeExact() + 1000`)
  const got = await pg.evaluate(async (b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); return window.__ev('fileToAsset')(new Blob([u], { type: 'image/png' })) }, b64(HERO))
  await modalTitle('문서가 가득 찼습니다')
  ok(got === '' && /넣지 않았습니다/.test(await pg.textContent('.modal')), 'full: an image that would go over is not added, and it asks to split', got)
  await btn('나중에').click()
  // ---- 크기 때문에 저장이 실패하면 ----
  await ev('DOC_LIMIT.max = 470e6')
  await pg.evaluate(() => {
    const disks = { 'mine.html': { text: window.offidia.serialize(), mod: 1000 } }
    window.__writes = 0
    const fileFor = (name) => ({ name, lastModified: disks[name].mod, size: disks[name].text.length, text: async () => disks[name].text })
    window.__fh = { name: 'mine.html', kind: 'file', getFile: async () => fileFor('mine.html'), queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      createWritable: async () => { let buf = ''; window.__writes++; return { write: async (s) => { buf += s }, abort: async () => {}, close: async () => { disks['mine.html'].text = buf; disks['mine.html'].mod += 1000 } } } }
  })
  ok(await pg.evaluate(() => window.offidia.attachHandle(window.__fh)), 'save: connected to a fake file')
  await ev(`window.__dt = docTextOf; docTextOf = () => { throw new RangeError('Invalid string length') }`) // 저장(docOut)이 문서 JSON을 만드는 곳
  await ev(`commit(() => { pageById(S.doc.home).blocks.push(newBlock('p', { html: 'more' })) })`)
  await modalTitle('문서가 가득 찼습니다')
  ok(/저장하지 못했습니다/.test(await pg.textContent('.modal')), 'save: a save that fails for size asks to split')
  await btn('나중에').click()
  await sleep(1500)
  ok(/너무 커서 저장하지 못함/.test(await pg.textContent('.status')), 'save: the status says so (click to split)', await pg.textContent('.status'))
  ok(!(await pg.$('.modal-back')), 'save: it does not retry and ask again')
  await pg.click('.status')
  await modalTitle('문서 나누기')
  await btn('취소').click()
  await ev(`docTextOf = window.__dt`)
  await ev(`disconnect(true)`)

  // ---- 노션: 나눠서 가져오기 ----
  await ev('NOTION_PACE.gap = 0')
  await ev('DOC_LIMIT.max = 1.75e6; DOC_LIMIT.part = 0.7') // 새 문서 하나에 행 셋(약 1.23M자)은 안 들어간다
  await pg.evaluate(() => { for (const k of Object.keys(window.__dir)) delete window.__dir[k] })
  const pRun = pg.evaluate((tok) => window.offidia.importNotion({ token: tok, images: 'small' }), TOKEN).catch((e) => ({ error: String(e) }))
  await modalTitle('나눠서 가져오기', 60000)
  await pg.locator('.sp-list .ni-item', { hasText: 'Shots' }).locator('.oi-tw').click()
  const ipick = await picked()
  eq('notion pick: Book, the chapters and the database stay, the rows that do not fit move', ipick.map(([n, c]) => n + (c ? ' →' : '')), ['Book', 'Ch1', 'Ch2', 'Shots', 'Shot 1 →', 'Shot 2 →', 'Shot 3 →', 'Shot 4 →'])
  ok(/노션에서 읽은 것이/.test(await pg.textContent('.sp-modal')), 'notion pick: says it is larger than this document')
  await pg.locator('.sp-list .ni-item', { hasText: 'Shot 4' }).locator('input').uncheck() // 하나는 이 문서에 남긴다
  ok(/새 문서 2개로 옮깁니다/.test(await pg.textContent('.sp-sum')) && !(await btn('폴더를 골라 저장…').isDisabled()), 'notion pick: keeping Shot 4 here still fits; three rows need two new documents', await pg.textContent('.sp-sum'))
  const rowsMoved = 3
  await btn('폴더를 골라 저장…').click()
  await modalTitle('노션 가져오기 완료', 60000)
  await btn('확인').click()
  const res = await pRun
  eq('notion: split into two new documents named after the database', res && res.split, ['Shots.html', 'Shots (2).html'])
  const nd = await doc()
  const book = nd.pages.find((p) => p.title === 'Book'), shots = nd.pages.find((p) => p.title === 'Shots' && p.db)
  ok(book && shots && nd.pages.some((p) => p.title === 'Ch1') && nd.pages.some((p) => p.title === 'Ch2'), 'notion: Book, its chapters and the database are in this document', nd.pages.map((p) => p.title))
  const leftRows = nd.pages.filter((p) => p.parent === (shots && shots.id)).length
  eq('notion: the rows that stayed are in this document', leftRows, 4 - rowsMoved)
  const assetOf = (p, t) => { const b = p.blocks.find((x) => x.type === t && str(x.src).startsWith('asset:')); return b ? nd.assets[b.src.slice(6)] : '' }
  const str = (v) => (typeof v === 'string' ? v : '')
  const imgs = (title) => nd.pages.find((p) => p.title === title).blocks.filter((b) => b.type === 'image').map((b) => nd.assets[b.src.slice(6)] || '')
  const bytes = (d) => Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')
  ok(/^data:image\/webp/.test(assetOf(book, 'image')), 'notion: the PNG became WebP')
  const gifW = imgs('Ch1')[0]
  ok(/^data:image\/webp/.test(gifW) && bytes(gifW).subarray(12, 16).toString() === 'VP8X' && (bytes(gifW)[20] & 2) !== 0 && bytes(gifW).includes(Buffer.from('ANMF')), 'notion: the GIF became an animated WebP', gifW.slice(0, 40))
  const [apngD, hero2D] = imgs('Ch2')
  ok(/^data:image\/png/.test(apngD) && bytes(apngD).includes(Buffer.from('acTL')) && /^data:image\/webp/.test(hero2D), 'notion: the APNG stays an animated PNG, the other PNG became WebP', [apngD.slice(0, 30), hero2D.slice(0, 30)])
  const parts = await Promise.all(res.split.map(partDoc))
  const partRows = parts.flatMap((d) => d.pages.filter((p) => /^Shot /.test(p.title)))
  eq('notion parts: the moved rows are there, each once', partRows.map((p) => p.title).sort(), ['Shot 1', 'Shot 2', 'Shot 3'])
  const who = (d) => { const pid = (d.pages.find((p) => p.title === 'Shots' && p.db).db.props.find((x) => x.type === 'person') || {}).id; const name = (id) => ((d.people || []).find((x) => x.id === id) || {}).name
    return d.pages.filter((p) => /^Shot /.test(p.title)).map((p) => p.title + ':' + (p.props[pid] || []).map(name).join()) }
  eq('people: each document has only the members its rows point at, and the rows find them',
    [who(nd), (nd.people || []).map((x) => x.name), ...parts.map((d) => [who(d), (d.people || []).map((x) => x.name + (x.notion ? '' : '?'))])],
    [['Shot 4:Lee'], ['Lee'], [['Shot 1:Kim', 'Shot 2:Kim'], ['Kim']], [['Shot 3:Lee'], ['Lee']]])
  eq('notion: Shot 4 stayed in this document', nd.pages.filter((p) => p.parent === (shots && shots.id)).map((p) => p.title), ['Shot 4'])
  ok(parts.every((d) => d.pages.some((p) => p.title === 'Shots' && p.db && p.db.props.some((x) => x.type === 'files')) && d.pages.some((p) => p.title === 'Book' && !p.db)), 'notion parts: each has the database (with its properties) and Book as placeholders', parts.map((d) => d.pages.map((p) => p.title)))
  ok(parts.every((d) => d.pages.filter((p) => /^Shot /.test(p.title)).every((r) => { const f = r.props && Object.values(r.props).find((v) => Array.isArray(v) && v[0] && v[0].src); return f && d.assets[f[0].src.slice(6)] })), 'notion parts: the rows keep their attached files')
  const bookStub = parts[0].pages.find((p) => p.title === 'Book')
  ok(bookStub.blocks.some((b) => b.type === 'callout' && /href="ophidian\.html#p\//.test(b.html)), 'notion parts: the Book placeholder links back to this file', bookStub.blocks)
  const idb = () => pg.evaluate(() => new Promise((resolve) => {
    const r = indexedDB.open('offidia-notion')
    r.onsuccess = () => {
      const db = r.result
      if (!db.objectStoreNames.contains('file')) { db.close(); resolve([]); return }
      const out = [], q = db.transaction('file').objectStore('file').openCursor()
      q.onsuccess = () => { const c = q.result; if (!c) { db.close(); resolve(out); return } out.push({ k: String(c.key), lv: c.value && c.value.lv, data: c.value && c.value.data ? c.value.data.slice(0, 22) : '', msg: !!(c.value && c.value.msg) }); c.continue() }
    }
    r.onerror = () => resolve([])
  }))
  for (let i = 0; i < 40 && (await idb()).length; i++) await sleep(50)
  eq('notion: what was read is cleared after it finishes', (await idb()).length, 0)

  // ---- 중단 → 이어서(줄이기를 바꿔) ----
  await ev('DOC_LIMIT.max = 470e6; DOC_LIMIT.part = 0.8')
  const QKEY = `POST /v1/data_sources/${dl(DS)}/query`
  N.delay.set(QKEY, 4000)
  let mark = N.log.length
  const pStop = pg.evaluate((tok) => window.offidia.importNotion({ token: tok, images: 'keep' }), TOKEN)
  for (let i = 0; i < 400 && !N.log.slice(mark).includes(QKEY); i++) await sleep(25)
  await btn('중단').click()
  eq('resume: stopping resolves null', await pStop, null)
  const kept = await idb()
  const heroRec = kept.find((r) => r.k.endsWith('/hero.png'))
  ok(heroRec && !heroRec.lv && /^data:image\/png/.test(heroRec.data), 'resume: with "keep" the image was stored as it was', heroRec)
  N.delay.set(QKEY, 2500)
  mark = N.log.length
  const pRes = pg.evaluate((tok) => window.offidia.importNotion({ token: tok, images: 'small' }), TOKEN)
  for (let i = 0; i < 400 && !N.log.slice(mark).includes(QKEY); i++) await sleep(25)
  await sleep(300)
  const mid = await idb(), heroNow = mid.find((r) => r.k.endsWith('/hero.png'))
  ok(heroNow && heroNow.lv === 'small' && /^data:image\/webp/.test(heroNow.data), 'resume: the stored image is reduced on the way and stored again (not reduced twice later)', heroNow)
  ok(!N.log.slice(mark).includes('S3 hero.png'), 'resume: the image was not downloaded again')
  await modalTitle('노션 가져오기 완료', 60000)
  await btn('확인').click()
  const res2 = await pRes
  ok(res2 && !res2.split && res2.files >= 8, 'resume: it fits now, so no split', res2 && [res2.split, res2.files])
  N.delay.delete(QKEY)
  const d2 = await doc()
  const books = d2.pages.filter((p) => p.title === 'Book')
  const lastBook = books[books.length - 1]
  ok(/^data:image\/webp/.test(d2.assets[lastBook.blocks.find((b) => b.type === 'image').src.slice(6)]), 'resume: the result has the reduced image')

  // ---- 커서 건너뛴 파일 · 실패한 응답: 본문을 읽지 않아도 요청을 끊는다(연결을 붙잡으면 브라우저가 한 서버에 여는 6개가 차 그 뒤의 받기가 모두 멈춘다) ----
  await pg.evaluate(() => {
    const orig = window.fetch
    window.__reqs = {}
    window.fetch = function (u, o) {
      const name = String(u).split('?')[0].split('/').pop()
      if (name !== 'huge.bin' && name !== 'gone.bin') return orig.apply(this, arguments)
      const r = (window.__reqs[name] = { aborted: false, read: false })
      if (o && o.signal) o.signal.addEventListener('abort', () => { r.aborted = true })
      const body = new ReadableStream({ pull() { r.read = true; return new Promise(() => {}) } }, { highWaterMark: 0 }) // 끝나지 않는 본문(멈춘 연결). 읽으려 할 때만 pull
      return Promise.resolve(name === 'huge.bin' ? new Response(body, { status: 200, headers: { 'Content-Length': String(25 * 1024 * 1024), 'Content-Type': 'application/octet-stream' } })
        : new Response(body, { status: 403 }))
    }
  })
  const pBig = pg.evaluate(([tok, id]) => window.offidia.importNotion({ token: tok, only: [id] }), [TOKEN, BIG])
  await modalTitle('노션 가져오기 완료', 30000)
  await btn('확인').click()
  const res3 = await pBig
  ok(res3 && res3.skipped.some((x) => /huge\.bin.* — .*커서 담지 않았습니다/.test(x)) && res3.skipped.some((x) => /gone\.bin.* — .*내려받지 못했습니다/.test(x)) && res3.files === 1, 'big: the too-big file and the failed one are skipped, the image comes in', res3 && [res3.skipped, res3.files])
  eq('big: neither body was read, and both requests were cut off', await pg.evaluate(() => window.__reqs), { 'huge.bin': { aborted: true, read: false }, 'gone.bin': { aborted: true, read: false } })

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
