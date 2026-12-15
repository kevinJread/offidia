// 내보내기(Markdown · HTML · CSV · zip · PDF 화면)와 가져오기(노션 zip · md · csv · offidia 문서 합치기)
const H = require('./lib/harness'), { chromium, ok } = H
const fs = require('fs'), path = require('path'), { readZip } = require('./lib/zip')
const SRC = H.TARGET, DIR = H.tmp('test'), FIX = H.fixture('export-import')
fs.mkdirSync(DIR, { recursive: true })
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const DOC = {
  format: 'offidia/notes', version: 1, title: '시험 공간', home: 'p1', assets: { 'img-t1': PNG },
  pages: [
    { id: 'p1', title: '루트: 페이지/1', icon: '🏠', parent: null, blocks: [
      { id: 'b1', type: 'p', html: '<b>굵게</b> 그리고 <a href="#p/p2" data-page="p2">옛 제목</a> 멘션, <span data-color="red">빨강</span>' },
      { id: 'b2', type: 'h2', html: '제목 둘' },
      { id: 'b3', type: 'bullet', html: '하나' },
      { id: 'b4', type: 'bullet', html: '둘', indent: 1 },
      { id: 'b5', type: 'todo', html: '할 일', checked: true },
      { id: 'b6', type: 'number', html: '첫째' },
      { id: 'b7', type: 'toggle', html: '토글' },
      { id: 'b8', type: 'p', html: '토글 안', indent: 1 },
      { id: 'b9', type: 'quote', html: '인용<br>둘째 줄' },
      { id: 'b10', type: 'callout', html: '콜아웃', icon: '🔥', color: 'blue_bg' },
      { id: 'b11', type: 'code', text: 'const a = 1 < 2\n', lang: 'javascript' },
      { id: 'b12', type: 'divider' },
      { id: 'b13', type: 'image', src: 'asset:img-t1', caption: '그림 설명' },
      { id: 'b14', type: 'page', page: 'p2' },
      { id: 'b15', type: 'database', db: 'db1' },
    ] },
    { id: 'p2', title: '하위 (둘)', icon: '', parent: 'p1', blocks: [{ id: 'c1', type: 'p', html: '부모는 <a href="#p/p1" data-page="p1">x</a>' }, { id: 'c2', type: 'page', page: 'p3' }] },
    { id: 'p3', title: '손자', icon: '', parent: 'p2', blocks: [{ id: 'd1', type: 'p', html: '끝' }] },
    { id: 'db1', title: '책', icon: '', parent: 'p1', blocks: [], db: { props: [
      { id: 'title', name: '이름', type: 'title' },
      { id: 'c-s', name: '상태', type: 'select', options: [{ id: 'o1', name: '읽는 중', color: 'blue' }, { id: 'o2', name: '완료', color: 'green' }] },
      { id: 'c-n', name: '점수', type: 'number' }, { id: 'c-d', name: '날짜', type: 'date' }, { id: 'c-c', name: '확인', type: 'checkbox' }],
    views: [{ id: 'v1', name: '표', type: 'table' }] } },
    { id: 'r1', title: '책 하나', icon: '', parent: 'db1', props: { 'c-s': 'o1', 'c-n': 4, 'c-d': '2026-12-11', 'c-c': true }, blocks: [{ id: 'e1', type: 'p', html: '행 본문, "따옴표"' }] },
    { id: 'r2', title: '책, 둘', icon: '', parent: 'db1', props: { 'c-s': 'o2', 'c-n': 5 }, blocks: [] },
    { id: 'r3', title: '책 셋', icon: '', parent: 'db1', props: { 'c-s': 'o2' }, blocks: [] },
    { id: 'q1', title: '다른 최상위', icon: '', parent: null, blocks: [{ id: 'f1', type: 'p', html: '혼자' }] },
  ],
}
;(async () => {
  fs.copyFileSync(SRC, path.join(DIR, 'ophidian.html'))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|CORS|Access to fetch/i.test(m.text())) errors.push('console: ' + m.text()) })
  await page.addInitScript(() => { delete window.showOpenFilePicker })
  await page.goto('file:///' + path.join(DIR, 'ophidian.html').replace(/\\/g, '/'))
  await page.waitForSelector('.blk')
  const load = async (doc = DOC, at = doc.home) => { await page.evaluate(([d, at]) => { window.offidia.loadDoc(d); location.hash = '#p/' + at }, [doc, at]); await page.waitForTimeout(80) }
  const doc = () => page.evaluate(() => window.offidia.doc())
  const exportFiles = (o) => page.evaluate((o) => window.offidia.exportFiles(o).map((f) => ({ name: f.name, text: typeof f.data === 'string' ? f.data : null, size: f.data.length })), o)
  const zipB64 = (o) => page.evaluate(async (o) => {
    const blob = await window.offidia.zip(window.offidia.exportFiles(o))
    const u = new Uint8Array(await blob.arrayBuffer()); let s = ''
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192))
    return btoa(s)
  }, o)
  const importPaths = (paths, opt) => page.evaluate(async ([list, opt]) => {
    const files = list.map(([name, b64]) => new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name))
    const p = window.offidia.importFiles(files, opt)
    // 결과 대화상자가 뜨면 닫는다
    const t = setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }, 50)
    try { return await p } finally { clearInterval(t) }
  }, [paths.map((p) => [path.basename(p), fs.readFileSync(p).toString('base64')]), opt || {}])
  const closeModal = async () => { await page.evaluate(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }) }

  await page.evaluate(() => window.offidia.setMode('edit'))
  ok(await page.evaluate(() => window.offidia.status().mode) === 'edit', '편집 모드')
  await load()

  // ---------- Markdown 내보내기 ----------
  let files = await exportFiles({ format: 'md', scope: 'page', images: false, csv: false })
  ok(files.length === 1 && files[0].name === '루트 페이지 1.md', 'md: 한 페이지(이미지·CSV 없음) = 파일 하나', files.map((f) => f.name))
  const md1 = files[0].text
  ok(md1.startsWith('# 루트: 페이지/1\n') && md1.includes('**굵게** 그리고 하위 (둘) 멘션') && !md1.includes('#p/'), 'md: 범위 밖 멘션은 제목 글자', md1.slice(0, 200))
  ok(md1.includes('| 이름 |') && !md1.includes('![') , 'md: CSV 끔 → 표는 본문에, 이미지 끔 → 이미지 없음')
  files = await exportFiles({ format: 'md', scope: 'page' })
  ok(files.map((f) => f.name).sort().join('|') === ['루트 페이지 1.md', '루트 페이지 1/img-t1.png', '루트 페이지 1/책.csv'].sort().join('|'), 'md: 한 페이지 + 이미지 + CSV', files.map((f) => f.name))
  files = await exportFiles({ format: 'md', scope: 'subtree' })
  const names = files.map((f) => f.name)
  ok(['루트 페이지 1.md', '루트 페이지 1/하위 (둘).md', '루트 페이지 1/하위 (둘)/손자.md', '루트 페이지 1/책.csv', '루트 페이지 1/책/책 하나.md', '루트 페이지 1/책/책, 둘.md', '루트 페이지 1/img-t1.png'].every((n) => names.includes(n)) && names.length === 8, 'md: 하위 포함 폴더 구조', names)
  const mdRoot = files.find((f) => f.name === '루트 페이지 1.md').text
  ok(mdRoot.includes('[하위 (둘)](루트%20페이지%201/하위%20%28둘%29.md)') && mdRoot.includes('![그림 설명](루트%20페이지%201/img-t1.png)') && mdRoot.includes('[책](루트%20페이지%201/책.csv)'), 'md: 상대 경로 링크(멘션·페이지·이미지·DB)', mdRoot)
  const mdSub = files.find((f) => f.name.endsWith('하위 (둘).md')).text
  ok(mdSub.includes('[루트: 페이지/1](../루트%20페이지%201.md)') && mdSub.includes('[손자](하위%20%28둘%29/손자.md)'), 'md: 하위 → 부모 상대 경로', mdSub)
  const csv = files.find((f) => f.name.endsWith('책.csv')).text
  ok(csv.includes('이름,상태,점수,날짜,확인') && csv.includes('"책, 둘",완료,5,,No') && csv.includes('책 하나,읽는 중,4,2026-12-11,Yes'), 'md: CSV 내용', csv)
  ok(files.find((f) => f.name.endsWith('책 하나.md')).text.includes('상태: 읽는 중\n점수: 4'), 'md: 행 페이지 속성 줄')
  files = await exportFiles({ format: 'md', scope: 'all' })
  ok(files.some((f) => f.name === '다른 최상위.md') && files.length === 9, 'md: 전체 작업 공간', files.map((f) => f.name))

  // zip 검증 (CRC까지 직접 읽어 확인)
  fs.writeFileSync(path.join(DIR, 'out-md.zip'), Buffer.from(await zipB64({ format: 'md', scope: 'all' }), 'base64'))
  let pz = {}
  try { const z = readZip(fs.readFileSync(path.join(DIR, 'out-md.zip'))); pz = { bad: z.bad, names: z.names, comp: z.comp, utf8: z.utf8, txt: z.read('루트 페이지 1.md').toString('utf8').slice(0, 20) } } catch (e) { pz = { err: e.message } }
  ok(pz.bad === null && pz.names && pz.names.length === 9 && pz.comp.includes(8) && pz.utf8 && pz.txt.startsWith('# 루트'), 'zip: 검증(CRC, UTF-8 이름, deflate)', pz)

  // ---------- 내보낸 Markdown zip 다시 가져오기 (왕복) ----------
  await load({ format: 'offidia/notes', version: 1, title: '빈', home: 'z', pages: [{ id: 'z', title: '빈 페이지', parent: null, blocks: [] }] })
  const undoLen = async () => page.evaluate(() => window.offidia.status().rev)
  let r = await importPaths([path.join(DIR, 'out-md.zip')])
  let d = await doc()
  const byTitle = (t) => d.pages.find((p) => p.title === t)
  ok(r && r.pages === 4 && r.databases === 1 && r.rows === 3 && r.images === 1, '왕복: 결과 요약', r)
  const P1 = byTitle('루트: 페이지/1'), P2 = byTitle('하위 (둘)'), P3 = byTitle('손자'), DB = byTitle('책')
  ok(P1 && P2 && P3 && DB && P2.parent === P1.id && P3.parent === P2.id && DB.parent === P1.id && !!DB.db, '왕복: 계층', d.pages.map((p) => [p.title, p.parent]))
  const types = P1 ? P1.blocks.map((b) => b.type) : []
  ok(['p', 'h2', 'bullet', 'bullet', 'todo', 'number', 'bullet', 'p', 'quote', 'callout', 'code', 'divider', 'image', 'page', 'database'].join() === types.join(), '왕복: 블록 종류', types)
  if (P1) {
    ok(P1.blocks[0].html.includes(`data-page="${P2.id}"`) && P1.blocks[0].html.includes('<b>굵게</b>'), '왕복: 멘션 재연결', P1.blocks[0].html)
    ok(P1.blocks[3].indent === 1 && P1.blocks[4].checked === true && P1.blocks[7].indent === 1, '왕복: 들여쓰기·체크')
    ok(P1.blocks[8].html === '인용<br>둘째 줄' && P1.blocks[9].icon === '🔥' && P1.blocks[9].html === '콜아웃', '왕복: 인용 줄바꿈·콜아웃', [P1.blocks[8], P1.blocks[9]])
    ok(P1.blocks[10].text === 'const a = 1 < 2\n' && P1.blocks[10].lang === 'javascript', '왕복: 코드', P1.blocks[10])
    ok(/^asset:/.test(P1.blocks[12].src) && d.assets[P1.blocks[12].src.slice(6)] && P1.blocks[12].caption === '그림 설명', '왕복: 이미지 자산', P1.blocks[12])
    ok(P1.blocks[13].page === P2.id && P1.blocks[14].db === DB.id, '왕복: 페이지 링크·인라인 DB 블록')
  }
  const rows = d.pages.filter((p) => DB && p.parent === DB.id)
  ok(rows.map((x) => x.title).join('|') === '책 하나|책, 둘|책 셋' && rows[0].blocks.length === 1 && rows[0].blocks[0].html === '행 본문, "따옴표"', '왕복: 행과 행 본문(속성 줄 제거)', rows.map((x) => [x.title, x.blocks]))
  ok(DB && DB.db.props.map((p) => p.name).join() === '이름,상태,점수,날짜,확인' && rows[0].props && Object.keys(rows[0].props).length === 4, '왕복: DB 속성', DB && [DB.db.props, rows[0].props])
  ok(P2 && P2.blocks[0].html.includes(`data-page="${P1.id}"`) && P2.blocks[1].type === 'page' && P2.blocks[1].page === P3.id, '왕복: 하위 → 부모 멘션')
  // 실행 취소 한 번
  await closeModal()
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(100)
  d = await doc()
  ok(d.pages.length === 1 && d.pages[0].id === 'z', '가져오기 실행 취소 한 번으로 복구', d.pages.map((p) => p.title))
  await page.keyboard.press('Control+Shift+z')
  await page.waitForTimeout(100)
  ok((await doc()).pages.length === 9, '다시 실행')

  // ---------- 노션 Markdown & CSV zip (UI로: ⋯ → 가져오기 → 파일 선택) ----------
  await load({ format: 'offidia/notes', version: 1, title: '빈', home: 'z', pages: [{ id: 'z', title: '빈 페이지', parent: null, blocks: [{ id: 'zb', type: 'p', html: '' }] }] })
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("가져오기")')
  await page.waitForSelector('.modal .x-form')
  await page.screenshot({ path: path.join(DIR, 'shot-import.png') })
  await page.selectOption('.modal .x-row select', { index: 1 }) // 지금 페이지의 하위로
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button.primary')])
  await chooser.setFiles(path.join(FIX, 'notion-md.zip'))
  await page.waitForSelector('.modal:has-text("가져오기 완료")')
  await page.screenshot({ path: path.join(DIR, 'shot-import-done.png') })
  const doneText = await page.textContent('.modal')
  ok(/페이지 3개/.test(doneText) && /데이터베이스 1개\(행 3개\)/.test(doneText) && /이미지 1개/.test(doneText) && /건너뛴 항목 1개/.test(doneText), '노션 md: 결과 요약 대화상자', doneText)
  await closeModal()
  d = await doc()
  const N = byTitle('프로젝트 노트'), NS = byTitle('하위 페이지'), ND = byTitle('더 깊은 페이지'), NDB = byTitle('읽을 책')
  ok(N && NS && ND && NDB && N.parent === 'z' && NS.parent === N.id && ND.parent === NS.id && NDB.parent === N.id, '노션 md: 해시 제거한 제목과 계층', d.pages.map((p) => [p.title, p.parent]))
  ok(d.pages[0].blocks.some((b) => b.type === 'page' && b.page === (N && N.id)), '노션 md: 대상 페이지에 링크 블록')
  if (N) {
    const t = N.blocks.map((b) => b.type + (b.indent ? b.indent : ''))
    ok(t.join() === 'p,h2,bullet,bullet1,bullet2,todo,todo,number,number,quote,callout,code,divider,table,image,page,database,p', '노션 md: 블록 변환', t)
    ok(N.blocks[0].html === '첫 문단은 두 줄로 이어집니다. <b>굵게</b> <i>기울임</i> <s>취소</s> <code>코드</code> <a href="https://example.com/a_b_c">링크</a> 그리고 snake_case_name.', '노션 md: 문단 잇기와 인라인 서식', N.blocks[0].html)
    ok(N.blocks[6].checked === true && !N.blocks[5].checked, '노션 md: 할 일')
    ok(N.blocks[9].html === '인용 첫 줄<br>인용 둘째 줄', '노션 md: 인용 합치기', N.blocks[9].html)
    ok(N.blocks[10].type === 'callout' && N.blocks[10].icon === '💡' && N.blocks[10].html === '콜아웃 내용입니다', '노션 md: <aside> 콜아웃', N.blocks[10])
    ok(N.blocks[11].lang === 'python' && N.blocks[11].text === 'def hi():\n    return "*not italic*"', '노션 md: 코드 펜스', N.blocks[11])
    ok(N.blocks[13].type === 'table' && JSON.stringify(N.blocks[13].rows.slice(0,2)) === JSON.stringify([['이름','값'],['a','1']]) && N.blocks[13].hrow === true, '노션 md: 표 → table 블록(수정된 기대)', N.blocks[13])
    ok(/^asset:/.test(N.blocks[14].src) && N.blocks[14].caption === '', '노션 md: 이미지 자산(파일 이름 캡션은 버림)', N.blocks[14])
    ok(N.blocks[15].page === NS.id && N.blocks[16].db === NDB.id, '노션 md: 하위 페이지·DB 블록')
    ok(N.blocks[17].html === `본문 속 <a href="#p/${NS.id}" data-page="${NS.id}">하위 페이지</a> 멘션과 없는 파일.`, '노션 md: 본문 멘션, 없는 파일은 글자', N.blocks[17].html)
  }
  const nrows = d.pages.filter((p) => NDB && p.parent === NDB.id)
  ok(nrows.length === 3 && NDB.db.props.map((p) => p.name).join() === '이름,상태,점수,태그', '노션 md: _all.csv 사용', NDB && NDB.db.props)
  ok(nrows[0] && nrows[0].blocks.map((b) => b.type).join() === 'p,bullet' && nrows[0].blocks[0].html === '행 본문 메모입니다.', '노션 md: 행 본문 연결 + 속성 줄 제거', nrows[0] && nrows[0].blocks)
  ok(nrows[2] && nrows[2].blocks.length === 1 && nrows[2].blocks[0].html === '잘린 이름의 본문.', '노션 md: 잘린 파일 이름도 행에 연결', nrows[2] && nrows[2].blocks)
  ok(NS && NS.blocks[0].html.includes(`data-page="${N.id}"`), '노션 md: ../ 링크')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)
  d = await doc()
  ok(d.pages.length === 1 && d.pages[0].blocks.length === 1, 'UI 가져오기 실행 취소 한 번', d.pages.map((p) => p.title))

  // Part 분할 zip
  r = await importPaths([path.join(FIX, 'notion-parts.zip')])
  ok(r && r.pages === 3 && r.databases === 1 && r.rows === 3 && r.images === 1, '노션 Part 분할(zip 안의 zip)', r)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)

  // ---------- 노션 HTML zip ----------
  r = await importPaths([path.join(FIX, 'notion-html.zip')])
  d = await doc()
  const HN = byTitle('HTML 노트'), HS = byTitle('하위'), HD = byTitle('표')
  ok(r && r.pages === 2 && r.databases === 1 && r.rows === 2 && r.images === 1 && r.skipped.some((s) => s.includes('목차')), '노션 html: 요약', r)
  ok(HN && HS && HD && HS.parent === HN.id && HD.parent === HN.id && HN.icon === '🧪' && !!HD.db, '노션 html: 계층·아이콘·DB', d.pages.map((p) => [p.title, p.parent]))
  if (HN) {
    const t = HN.blocks.map((b) => b.type + (b.indent ? b.indent : ''))
    ok(t.join() === 'p,bullet,bullet1,todo,callout,code,image,page,database', '노션 html: 블록', t)
    ok(/^asset:/.test(HN.blocks[6].src) && HN.blocks[7].page === HS.id && HN.blocks[8].db === HD.id && HN.blocks[3].checked === true, '노션 html: 이미지·링크·체크')
  }
  const hrows = d.pages.filter((p) => HD && p.parent === HD.id)
  ok(hrows.length === 2 && hrows[0].title === '행 하나' && hrows[0].blocks.length === 1 && hrows[0].blocks[0].html === '행 하나의 본문', '노션 html: 표 → DB, 행 본문', hrows)
  ok(HD && HD.db.props.map((p) => p.name + ':' + p.type).join() === 'Name:title,Tags:multi_select,Done:checkbox,Score:number', '노션 html: 속성 유형 추론', HD && HD.db.props.map((p) => p.name + ':' + p.type))
  ok(HS && HS.blocks[0].html.includes(`data-page="${HN.id}"`), '노션 html: 상대 링크 → 멘션')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)

  // ---------- 낱개 파일 여러 개 + 프런트매터 ----------
  r = await importPaths([path.join(FIX, 'alpha.md'), path.join(FIX, 'beta.md'), path.join(FIX, 'memo.txt'), path.join(FIX, 'people.csv')], { frontmatter: true })
  d = await doc()
  const A = byTitle('프런트 제목'), B = byTitle('Beta 문서'), M = byTitle('memo'), PC = byTitle('people')
  ok(r && r.pages === 3 && r.databases === 1 && A && B && M && PC && !!PC.db, '낱개 파일: md·txt·csv', [r, d.pages.map((p) => p.title)])
  if (A) {
    const t = A.blocks.map((b) => b.type)
    ok(t.join() === 'code,p,h1,p,p,h3,divider' && A.blocks[0].lang === 'yaml' && A.blocks[0].text.includes('tags: [a, b]'), '프런트매터 보존(코드 블록) + 제목', [t, A.blocks[0]])
    ok(A.blocks[1].html === `본문은 <a href="#p/${B.id}" data-page="${B.id}">Beta 문서</a>를 가리킨다.`, '낱개 파일끼리 링크 → 멘션', A.blocks[1].html)
    ok(A.blocks[2].html === 'Setext 제목' && A.blocks[3].html === '한 줄<br>강제 줄바꿈', '밑줄식 제목 · 강제 줄바꿈', [A.blocks[2], A.blocks[3]])
    ok(A.blocks[4].html === '<b>밑줄굵게</b> <i>밑줄기울임</i> <b><i>둘다</i></b> <u>밑줄</u> *별표*', '인라인: __ _ *** <u> 이스케이프', A.blocks[4].html)
  }
  ok(B && B.blocks.length === 2 && B.blocks[0].type === 'code' && B.blocks[0].lang === 'javascript' && B.blocks[0].text === 'const x = `a`' && B.blocks[1].src === 'https://example.com/x.png' && B.blocks[1].caption === '캡션 글', '~~~ 펜스(CRLF) · 원격 이미지 캡션', B && B.blocks)
  ok(M && M.blocks.map((b) => b.type + ':' + b.html).join('|') === 'h1:그냥 글|p:줄 둘', 'txt: 줄마다 블록', M && M.blocks)
  ok(d.pages.filter((p) => PC && p.parent === PC.id).length === 2, 'csv → 새 DB')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)
  r = await importPaths([path.join(FIX, 'alpha.md')])
  d = await doc()
  ok(byTitle('프런트 제목') && byTitle('프런트 제목').blocks[0].type === 'p', '프런트매터 무시(기본)')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)

  // ---------- HTML 내보내기 → 다시 가져오기 ----------
  await load()
  files = await exportFiles({ format: 'html', scope: 'page' })
  ok(files.length === 1 && files[0].name === '루트 페이지 1.html', 'html: 한 페이지 = 파일 하나', files.map((f) => f.name))
  const html1 = files[0].text
  fs.writeFileSync(path.join(DIR, 'out-page.html'), html1)
  ok(html1.includes('<h1 class="page-title">루트: 페이지/1</h1>') && html1.includes('src="data:image/png;base64,') && !html1.includes('contenteditable') && !/<script/i.test(html1) && html1.includes('<details><summary>토글</summary><div class="kids"><p>토글 안</p></div></details>'), 'html: 독립 문서(편집기·스크립트 없음, 이미지 내장, 토글)', html1.slice(html1.indexOf('<body'), html1.indexOf('<body') + 600))
  ok(html1.includes('<ul class="todo"><li class="done"><input type="checkbox" disabled checked><span>할 일</span></li></ul>') && html1.includes('class="tk-keyword"') && html1.includes('<table class="collection-content">') && html1.includes('data-color="blue_bg"'), 'html: 할 일·코드 색칠·DB 표·색')
  files = await exportFiles({ format: 'html', scope: 'subtree', csv: true })
  ok(files.length === 8 && files.some((f) => f.name === '루트 페이지 1/책.csv') && files.some((f) => f.name === '루트 페이지 1/책/책 하나.html'), 'html: 하위 포함 + CSV', files.map((f) => f.name))
  ok(files.find((f) => f.name === '루트 페이지 1.html').text.includes('href="루트%20페이지%201/하위%20%28둘%29.html"') && files.find((f) => f.name.endsWith('손자.html')).text.includes('class="xcrumbs"'), 'html: 상대 링크와 경로 표시')
  fs.writeFileSync(path.join(DIR, 'out-html.zip'), Buffer.from(await zipB64({ format: 'html', scope: 'subtree', csv: false }), 'base64'))
  // 내보낸 HTML을 브라우저로 열어 본다
  const view = await ctx.newPage()
  await view.goto('file:///' + path.join(DIR, 'out-page.html').replace(/\\/g, '/'))
  ok(await view.evaluate(() => document.querySelector('.page-title').textContent === '루트: 페이지/1' && document.querySelector('figure img').naturalWidth === 1 && getComputedStyle(document.querySelector('.callout')).display === 'flex'), 'html: 브라우저에서 열림')
  await view.screenshot({ path: path.join(DIR, 'shot-export-html.png'), fullPage: true })
  await view.close()
  await load({ format: 'offidia/notes', version: 1, title: '빈', home: 'z', pages: [{ id: 'z', title: '빈 페이지', parent: null, blocks: [] }] })
  r = await importPaths([path.join(DIR, 'out-html.zip')])
  d = await doc()
  const X1 = byTitle('루트: 페이지/1'), X2 = byTitle('하위 (둘)'), XD = byTitle('책')
  ok(r && X1 && X2 && XD && X2.parent === X1.id && !!XD.db && X1.icon === '🏠' && d.pages.filter((p) => p.parent === XD.id).length === 3, 'html 왕복: 계층·DB·아이콘', [r, d.pages.map((p) => [p.title, p.parent])])
  if (X1) {
    const t = X1.blocks.map((b) => b.type + (b.indent ? b.indent : ''))
    ok(t.slice(0, 13).join() === 'p,h2,bullet,bullet1,todo,number,toggle,p1,quote,callout,code,divider,image' && X1.blocks.some((b) => b.type === 'page' && b.page === X2.id), 'html 왕복: 블록', t)
    ok(X1.blocks[0].html.includes(`data-page="${X2.id}"`) && X1.blocks[0].html.includes('data-color="red"') && X1.blocks[4].checked === true && X1.blocks[9].icon === '🔥', 'html 왕복: 멘션·색·체크·콜아웃', X1.blocks[0].html)
  }
  const xr = d.pages.find((p) => p.title === '책 하나')
  ok(xr && xr.parent === XD.id && xr.blocks.length === 1 && xr.props && Object.keys(xr.props).length === 4, 'html 왕복: 행 본문·속성(href로 연결)', xr)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)

  // ---------- offidia JSON / HTML 합치기 ----------
  await load()
  fs.writeFileSync(path.join(DIR, 'other.json'), JSON.stringify({ ...DOC, title: '다른 문서', assets: { 'img-t1': PNG.replace('AAAAB', 'AAAAC'), 'img-new': PNG } }))
  r = await importPaths([path.join(DIR, 'other.json')])
  d = await doc()
  const ids = d.pages.map((p) => p.id), bids = d.pages.flatMap((p) => p.blocks.map((b) => b.id))
  ok(r && r.pages === 8 && d.pages.length === 16 && new Set(ids).size === 16 && new Set([...ids, ...bids]).size === ids.length + bids.length, 'JSON 합치기: id 충돌 → 새 id', [r, ids])
  const m1 = d.pages[8], m2 = d.pages[9]
  ok(m1.title === '루트: 페이지/1' && m1.id !== 'p1' && m2.parent === m1.id && m1.blocks[0].html.includes(`data-page="${m2.id}"`) && m1.blocks[13].page === m2.id && m1.blocks[14].db === d.pages[11].id && d.pages[12].parent === d.pages[11].id, 'JSON 합치기: 참조(부모·멘션·링크·DB) 다시 잇기', [m1.blocks[0], m1.blocks[13], m1.blocks[14]])
  ok(m1.blocks[12].src === 'asset:img-t1-2' && d.assets['img-t1-2'] && d.assets['img-t1'] === PNG, 'JSON 합치기: 자산 키 충돌', m1.blocks[12])
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)
  ok((await doc()).pages.length === 8, 'JSON 합치기 실행 취소')
  fs.writeFileSync(path.join(DIR, 'copy.html'), await page.evaluate(() => window.offidia.serialize()))
  r = await importPaths([path.join(DIR, 'copy.html')])
  ok(r && r.pages === 8 && (await doc()).pages.length === 16, 'offidia HTML 파일에서 합치기', r)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)
  fs.writeFileSync(path.join(DIR, 'tool.py'), 'print(1)\n')
  r = await importPaths([path.join(DIR, 'tool.py')])
  ok(r && r.pages === 0 && r.skipped.length === 1 && (await doc()).pages.length === 8, '지원하지 않는 파일은 건너뜀', r)
  ok(await page.evaluate(() => !!document.querySelector('.modal')) === false, '대화상자 닫힘')

  // ---------- 끌어 놓기 ----------
  const dropped = await page.evaluate(async (b64) => {
    const dt = new DataTransfer()
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'beta.md', { type: 'text/markdown' }))
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
    document.querySelector('.page').dispatchEvent(ev)
    for (let i = 0; i < 100 && !document.querySelector('.modal'); i++) await new Promise((r) => setTimeout(r, 30))
    for (let i = 0; i < 100 && !/가져오기 완료/.test((document.querySelector('.modal') || {}).textContent || ''); i++) await new Promise((r) => setTimeout(r, 30))
    return (document.querySelector('.modal') || {}).textContent || ''
  }, fs.readFileSync(path.join(FIX, 'beta.md')).toString('base64'))
  ok(/페이지 1개/.test(dropped), '파일 끌어 놓기로 가져오기', dropped)
  await closeModal()
  ok(await page.evaluate(() => document.querySelector('.page-title').textContent) === 'Beta 문서', '가져온 페이지로 이동')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)

  // ---------- 내보내기 대화상자 (UI) + 다운로드 ----------
  await load()
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("내보내기")')
  await page.waitForSelector('.modal .x-form')
  await page.selectOption('.modal .x-row:nth-child(1) select', 'md')
  await page.selectOption('.modal .x-row:nth-child(2) select', 'subtree')
  await page.screenshot({ path: path.join(DIR, 'shot-export.png') })
  let [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .acts button.primary')])
  ok(dl.suggestedFilename() === '루트_ 페이지_1.zip', '대화상자: zip 다운로드', dl.suggestedFilename())
  await dl.saveAs(path.join(DIR, 'dl.zip'))
  let dz = {}
  try { const z = readZip(fs.readFileSync(path.join(DIR, 'dl.zip'))); dz = { bad: z.bad, n: z.names.length } } catch (e) { dz = { err: e.message } }
  ok(dz.bad === null && dz.n === 8, '대화상자: 받은 zip 검증', dz)
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("내보내기")')
  ok(await page.evaluate(() => document.querySelector('.modal .x-row:nth-child(2) select').value) === 'subtree', '대화상자: 마지막 선택 기억')
  await page.selectOption('.modal .x-row:nth-child(1) select', 'html')
  await page.selectOption('.modal .x-row:nth-child(2) select', 'page')
  ;[dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .acts button.primary')])
  ok(dl.suggestedFilename() === '루트 페이지 1.html', '대화상자: HTML 한 파일 다운로드', dl.suggestedFilename())
  const menuText = await page.evaluate(() => { document.querySelector('button[title="더 보기"]').click(); const t = document.querySelector('.menu').textContent; document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return t })
  await page.click('.ws-name')
  const docMenuText = await page.textContent('.doc-menu')
  ok(/Markdown으로 복사/.test(menuText) && !/문서 JSON 복사/.test(docMenuText) && /사본 다운로드/.test(docMenuText), '페이지 메뉴는 Markdown 복사, 문서 메뉴는 사본 다운로드(문서 JSON 복사는 없음)', { menuText, docMenuText })
  await page.keyboard.press('Escape')

  // ---------- PDF (인쇄) ----------
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++ } })
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("내보내기")')
  await page.selectOption('.modal .x-row:nth-child(1) select', 'pdf')
  ok(await page.evaluate(() => document.querySelectorAll('.modal .x-row')[3].hidden), '대화상자: PDF에서는 CSV 옵션 숨김')
  await page.selectOption('.modal .x-row:nth-child(2) select', 'subtree')
  await page.click('.modal .acts button.primary')
  await page.waitForFunction(() => window.__printed === 1)
  await page.emulateMedia({ media: 'print' })
  const pr = await page.evaluate(() => ({
    arts: document.querySelectorAll('.print-root article.xp').length, cls: document.body.classList.contains('x-printing'),
    app: getComputedStyle(document.getElementById('app')).display, root: getComputedStyle(document.querySelector('.print-root')).display,
    open: document.querySelector('.print-root details').open, title: document.title,
    brk: getComputedStyle(document.querySelectorAll('.print-root article.xp')[1]).breakBefore,
    link: document.querySelector('.print-root a[href^="#x-"]').getAttribute('href'), has: !!document.getElementById('x-p2'),
  }))
  ok(pr.arts === 7 && pr.cls && pr.app === 'none' && pr.root === 'block' && pr.open && pr.brk === 'page' && pr.link === '#x-p2' && pr.has && pr.title === '루트: 페이지/1', 'PDF: 인쇄용 사본(앱 숨김, 하위 페이지 이어 붙임, 쪽 나눔, 토글 펼침)', pr)
  await page.emulateMedia({ media: 'screen' })
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.print-root')).display) === 'none', 'PDF: 화면에서는 사본이 안 보임')
  await page.emulateMedia({ media: null })
  const pdf = await page.pdf({ path: path.join(DIR, 'out.pdf'), format: 'A4' }) // 끝나면 afterprint가 온다
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length
  ok(pdf.length > 5000 && pages >= 7, 'PDF: 실제 PDF 렌더(쪽 수 ≥ 7)', { size: pdf.length, pages })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  ok(await page.evaluate(() => !document.querySelector('.print-root') && !document.body.classList.contains('x-printing') && /시험 공간/.test(document.title)), 'PDF: 인쇄 뒤 정리')

  // ---------- 붙여넣기(기존 Markdown 파서) 회귀 ----------
  await load({ format: 'offidia/notes', version: 1, title: 't', home: 'p1', pages: [{ id: 'p1', title: '시험', parent: null, blocks: [{ id: 'b1', type: 'p', html: '' }] }] })
  await page.click('.blk[data-id="b1"] .txt')
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', '# 제목\n줄 하나\n줄 둘 **굵게** <u>글자</u>\n- 목록\n  - 안쪽\n[] 할 일\n```js\nlet a\n```\n| a | b |\n|---|---|\n| 1 | 2 |\n---')
    document.querySelector('.blk[data-id="b1"] .txt').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }))
  })
  await page.waitForTimeout(100)
  d = await doc()
  const pb = d.pages[0].blocks.map((b) => b.type + (b.indent ? b.indent : '') + ':' + (b.html || b.text || ''))
  ok(pb.join('|') === 'h1:제목|p:줄 하나|p:줄 둘 <b>굵게</b> &lt;u&gt;글자&lt;/u&gt;|bullet:목록|bullet1:안쪽|todo:할 일|code:let a|table:|divider:' && JSON.stringify(d.pages[0].blocks.find((b) => b.type === 'table').rows) === JSON.stringify([['a','b'],['1','2']]), '붙여넣기: 줄마다 블록 + 표는 table 블록 하나', pb)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80)
  ok((await doc()).pages[0].blocks.length === 1, '붙여넣기 실행 취소')

  // ---------- 회귀: 입력, 실행 취소, 직렬화 왕복 ----------
  await page.click('.blk[data-id="b1"] .txt')
  await page.keyboard.type('안녕 hello')
  await page.waitForTimeout(1200)
  ok((await doc()).pages[0].blocks[0].html === '안녕 hello', '글 입력')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80)
  ok((await doc()).pages[0].blocks[0].html === '', '입력 실행 취소(입력 전 빈 블록으로 돌아옴)', (await doc()).pages[0].blocks)
  await load()
  const ser = await page.evaluate(() => window.offidia.serialize())
  const before = await page.evaluate(() => JSON.stringify(window.offidia.doc().pages, (k, v) => (k === 'updated' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)))
  ok(ser.includes('id="offidia-doc"') && !ser.includes('class="xdoc print-root"') && !/<body[^>]*x-printing/.test(ser), '직렬화에 인쇄용 사본이 섞이지 않음')
  const back = await page.evaluate((html) => { const m = html.match(/id="offidia-doc">([\s\S]*?)<\/script>/); const okk = window.offidia.loadDoc(m[1]); return okk && JSON.stringify(window.offidia.doc().pages, (k, v) => (k === 'updated' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) }, ser)
  ok(back === before, '직렬화 → loadDoc 왕복')
  await page.click('.tnode:has-text("다른 최상위")')
  ok(await page.evaluate(() => document.querySelector('.page-title').textContent) === '다른 최상위', '페이지 열기')
  ok(errors.length === 0, '콘솔 오류 없음', errors)
  await browser.close()
  console.log(H.fails() ? `\n${H.fails()} FAILED` : '\nALL PASS')
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })
