// 실제 마우스·키보드로: 속성 추가 → 유형 바꾸기 → 수식 입력 → 날짜 기간 → 관계 고르기 → 실행 취소
const H = require('./lib/harness'), { chromium } = H
H.prep({'test.html':'empty+hook'})
const fs = require('fs'), path = require('path'), os = require('os')
const ok = H.eq
;(async () => {   const br = await chromium.launch()
  try {
  for (const dark of [false, true]) {
    const ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: dark ? 'dark' : 'light' })
    await ctx.addInitScript(() => { delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {} })
    const page = await ctx.newPage(); page.setDefaultTimeout(6000)
    const errs = []
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_/.test(m.text())) errs.push('console: ' + m.text()) })
    await page.goto('file:///' + path.join(H.dir, 'test.html').replace(/\\/g, '/'))
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR42mP8z8Dwn4EIwDiqEAC1ewP9mRyOXQAAAABJRU5ErkJggg=='
    await page.evaluate((png) => { offidia.loadDoc({ format: 'offidia/notes', version: 1, title: 't', home: 'h', assets: { 'img-a': png }, pages: [
      { id: 'h', title: 'home', blocks: [{ id: 'b1', type: 'database', db: 'T' }] },
      { id: 'T', title: '작업', parent: 'h', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'n', name: '가격', type: 'number' }, { id: 'd', name: '날짜', type: 'date' },
        { id: 'st', name: '상태', type: 'status', options: [{ id: 'a', name: '할 일' }, { id: 'b', name: '하는 중', color: 'blue' }, { id: 'c', name: '끝', color: 'green' }] }, { id: 'fl', name: '첨부', type: 'files' }], views: [{ id: 'v1', type: 'table' }, { id: 'v5', type: 'calendar', date: 'd' }] } },
      { id: 'r1', title: '하나', parent: 'T', blocks: [], props: { n: 10, d: '2026-12-08', st: 'c', fl: [{ name: 'dot.png', src: 'asset:img-a', type: 'image/png', size: 80 }] } },
      { id: 'r2', title: '둘', parent: 'T', blocks: [], props: { n: 25, st: 'b' } },
    ] }); offidia.setMode('edit') }, png)
    await page.waitForSelector('.db-table')
    const doc = () => page.evaluate(() => offidia.doc())
    const T = async () => (await doc()).pages.find((p) => p.id === 'T')
    if (!dark) {
      ok('1.3.0 status groups inferred', (await T()).db.props[3].options.map((o) => o.group), ['todo', 'doing', 'done'])
      // 속성 추가 → 수식
      await page.click('.db-th.add')
      await page.waitForSelector('.dbpop .pname')
      await page.keyboard.type('합계')
      await page.keyboard.press('Enter')
      await page.click('.dbpop .property-type-change')
      ok('type menu has 6 new types', await page.$$eval('.dbpop .property-type-option', (os) => os.map((o) => o.dataset.type).filter((v) => ['formula', 'relation', 'rollup', 'files', 'button', 'unique_id'].includes(v)).length), 6)
      await page.click('.dbpop .property-type-option[data-type="formula"]')
      await page.click('.dbpop .fx-in')
      await page.keyboard.type('prop("가격") * 1.1 +')
      ok('error while typing', await page.$eval('.dbpop .fx-msg', (e) => [e.classList.contains('err'), e.textContent.length > 2]), [true, true])
      await page.keyboard.type(' 1')
      ok('preview', await page.$eval('.dbpop .fx-msg', (e) => e.textContent), '첫 행: 12')
      await page.click('.dbpop .fx-chip >> text=가격')
      ok('chip inserted', await page.$eval('.dbpop .fx-in', (e) => e.value), 'prop("가격") * 1.1 + 1prop("가격")')
      for (let i = 0; i < 10; i++) await page.keyboard.press('Backspace')
      await page.mouse.click(700, 700) // 바깥을 눌러 닫기 → 식 저장
      await page.waitForTimeout(80)
      const fp = (await T()).db.props.find((p) => p.name === '합계')
      ok('formula saved', [fp.type, fp.expr], ['formula', 'prop("가격") * 1.1 + 1'])
      ok('formula cells', await page.$$eval(`.db-td[data-prop="${fp.id}"]`, (c) => c.map((x) => x.textContent)), ['12', '28.5'])
      // 날짜 기간: 칸 → 팝오버 → 종료일 → 끝 날짜
      await page.click('.db-tr[data-row="r1"] .db-td[data-prop="d"]')
      await page.waitForSelector('.dbpop .dpop')
      await page.click('.dbpop label.row >> text=종료일')
      await page.fill('.dbpop .dq2', '2026-12-11')
      await page.dispatchEvent('.dbpop .dq2', 'change')
      ok('range stored', (await doc()).pages.find((p) => p.id === 'r1').props.d, '2026-12-08/2026-12-11')
      ok('range pop title', await page.$eval('.dbpop .cur-date', (e) => e.textContent), '2026년 12월 8일 → 12월 11일')
      await page.click('.dbpop label.row >> text=시간 포함')
      ok('range + time', (await doc()).pages.find((p) => p.id === 'r1').props.d, '2026-12-08T09:00/2026-12-11T09:00')
      await page.keyboard.press('Escape')
      // 속성 추가 → 관계형(자기 DB) → 행 고르기
      await page.click('.db-th.add')
      await page.waitForSelector('.dbpop .pname')
      await page.click('.dbpop .property-type-change')
      await page.click('.dbpop .property-type-option[data-type="relation"]')
      await page.keyboard.press('Escape')
      const rp = (await T()).db.props.find((p) => p.type === 'relation')
      await page.click(`.db-tr[data-row="r2"] .db-td[data-prop="${rp.id}"]`)
      await page.waitForSelector('.dbpop .olist.rel')
      await page.keyboard.type('하')
      ok('relation search', await page.$$eval('.dbpop .olist.rel .oi .rt', (e) => e.map((x) => x.textContent)), ['하나', '하'])
      await page.click('.dbpop .olist.rel .oi >> nth=0')
      await page.keyboard.press('Escape')
      ok('relation chip', await page.$$eval(`.db-tr[data-row="r2"] .db-td[data-prop="${rp.id}"] a.db-rel`, (a) => a.map((x) => x.getAttribute('href'))), ['#p/r1'])
      await page.click(`.db-tr[data-row="r2"] .db-td[data-prop="${rp.id}"] a.db-rel`)
      await page.waitForTimeout(100)
      ok('chip click → row in side peek', await page.evaluate(() => [location.hash, !!document.querySelector('.peek .db-props')]), ['#p/h', true])
      ok('row page props', await page.$$eval('.db-props .db-prop .pn', (e) => e.map((x) => x.textContent)), ['가격', '날짜', '상태', '첨부', '합계', '관계형'])
      await page.evaluate(() => { location.hash = '#p/h' }); await page.waitForSelector('.db-table')
      // 실행 취소: 관계 → 속성 추가까지
      for (let i = 0; i < 3; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(40) }
      ok('undo → relation prop gone', (await T()).db.props.some((p) => p.type === 'relation'), false)
      // 속성 추가 → 상태: 노션처럼 시작 전 · 진행 중 · 완료가 미리 있다
      await page.click('.db-th.add')
      await page.waitForSelector('.dbpop .pname')
      await page.click('.dbpop .property-type-change')
      await page.click('.dbpop .property-type-option[data-type="status"]')
      await page.keyboard.press('Escape')
      const sp = (await T()).db.props.filter((p) => p.type === 'status').pop()
      ok('new status prop starts with presets', sp.options.map((o) => [o.name, o.color, o.group]), [['시작 전', 'default', 'todo'], ['진행 중', 'blue', 'doing'], ['완료', 'green', 'done']])
      await page.click(`.db-tr[data-row="r1"] .db-td[data-prop="${sp.id}"]`)
      await page.waitForSelector('.dbpop .opop')
      ok('status picker lists presets', await page.$$eval('.dbpop .olist .oi .pill', (e) => e.map((x) => x.textContent)), ['시작 전', '진행 중', '완료'])
      await page.keyboard.press('Escape')
    }
    await page.evaluate(() => { location.hash = '#p/h' }); await page.waitForTimeout(100)
    await page.screenshot({ path: path.join(H.dir, `shot-table-${dark ? 'dark' : 'light'}.png`) })
    await page.click('.db-tab[data-view="v5"]'); await page.waitForTimeout(80)
    await page.screenshot({ path: path.join(H.dir, `shot-cal-${dark ? 'dark' : 'light'}.png`) })
    console.log(`errors(${dark ? 'dark' : 'light'}): ` + errs.length + ' ' + errs.join(' | ').slice(0, 500))
    if (errs.length) H.bump()
    await ctx.close()
  }
  } catch (e) { H.bump(); console.log('EXC ' + e.message.slice(0, 600)) }
  await br.close(); process.exit(H.fails() ? 1 : 0)
})()
