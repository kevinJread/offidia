// 이전(1.3.0) 문서 호환: 글 입력 · 실행 취소, 직렬화, 속성 삭제 · 유형 변경 시 정리
const H = require('./lib/harness'), { chromium, ok } = H
const fs = require('fs'), path = require('path')
const SRC = H.TARGET
const COPY = path.resolve(H.dir, 'copy2.html')
fs.copyFileSync(SRC, COPY)
;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } })
  const errs = []
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + '\n' + e.stack))
  await page.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker })
  await page.goto('file:///' + COPY.replace(/\\/g, '/'))
  await page.waitForFunction(() => window.offidia)
  const d0 = await page.evaluate(() => JSON.stringify(window.offidia.doc()))
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForTimeout(200)
  // 글 입력 + 실행 취소
  const ed = page.locator('[data-edit]').nth(1)
  await ed.click(); await page.keyboard.press('End'); await page.keyboard.type(' ZZtest'); await page.waitForTimeout(1200)
  ok((await page.evaluate(() => JSON.stringify(window.offidia.doc()))).includes('ZZtest'), 'typing reaches model')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100)
  ok(!(await page.evaluate(() => JSON.stringify(window.offidia.doc()))).includes('ZZtest'), 'undo')
  // 직렬화 왕복
  const ser = await page.evaluate(() => window.offidia.serialize())
  ok(ser.startsWith('<!DOCTYPE html>') && ser.includes('id="offidia-doc"'), 'serialize')
  ok(await page.evaluate((d) => window.offidia.loadDoc(d), d0), 'loadDoc(original)')
  const d1 = await page.evaluate(() => JSON.stringify(window.offidia.doc()))
  // loadDoc 은 변경으로 취급돼 modified · 현재 페이지 updated 가 갱신되고 버전 기록에 자동 판이 쌓인다. 그것만 빼고 같아야 한다.
  const strip = (s) => JSON.stringify(JSON.parse(s), (k, v) => (k === 'modified' || k === 'updated' || k === 'history' ? undefined : v))
  ok(strip(d1) === strip(d0), 'doc roundtrip: content identical, timestamps · history aside (1.3.0 doc unchanged by normalize)', H.diff(strip(d1), strip(d0)))
  ok(await page.evaluate((d) => window.offidia.loadDoc(d), d1), 'loadDoc(again)')
  const d2 = await page.evaluate(() => JSON.stringify(window.offidia.doc()))
  ok(strip(d2) === strip(d1), 'second loadDoc: content still identical (normalize is idempotent)', H.diff(strip(d2), strip(d1)))
  // 기본 문서의 DB 열기
  const dbs = await page.evaluate(() => window.offidia.doc().pages.filter((p) => p.db).map((p) => p.id))
  console.log('dbs', dbs)
  for (const id of dbs) {
    await page.evaluate((id) => { location.hash = '#p/' + id }, id); await page.waitForTimeout(150)
    const tabs = await page.locator('.db-tab[data-view]').count()
    for (let i = 0; i < tabs; i++) { await page.locator('.db-tab[data-view]').nth(i).click(); await page.waitForTimeout(80) }
    ok(await page.locator('.db-body').count() >= 1, 'db renders ' + id)
  }
  // 속성 삭제·유형 변경 시 정리
  const doc = { format: 'offidia/notes', version: 1, docId: 't2', title: 'T', home: 'db1', pages: [
    { id: 'db1', title: 'DB', parent: null, blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'a', name: 'A', type: 'number', format: 'number' }, { id: 'b', name: 'B', type: 'select', options: [{ id: 'o1', name: 'x', color: 'default' }] }],
      views: [{ id: 'v1', name: '표', type: 'table', sorts: [], hidden: [], widths: {}, group: 'b', subGroup: 'a', subGroupCfg: { step: 10 }, calc: { a: 'sum', b: 'unique' }, colCalc: { prop: 'a', fn: 'sum' },
        filters: [{ group: 'or', items: [{ prop: 'a', op: 'gt', value: 1 }, { prop: 'b', op: 'is', value: 'o1' }, { group: 'and', items: [{ prop: 'a', op: 'lt', value: 9 }, { group: 'or', items: [{ prop: 'a', op: 'eq', value: 1 }] }] }] }] }] } },
    { id: 'r1', title: 'x', parent: 'db1', blocks: [], props: { a: 5, b: 'o1' } }], assets: {} }
  ok(await page.evaluate((d) => window.offidia.loadDoc(d), doc), 'load 2')
  await page.evaluate(() => { location.hash = '#p/db1' }); await page.waitForTimeout(150)
  const V = () => page.evaluate(() => window.offidia.doc().pages[0].db.views[0])
  let v = await V()
  ok(v.filters[0].items.length === 3 && v.filters[0].items[2].items.length === 1, 'depth>3 group dropped on load: ' + JSON.stringify(v.filters))
  ok(await page.locator('.db-tr[data-row]').count() === 1, 'row visible')
  // 유형 변경 A: number → text
  await page.locator('.db-th[data-prop="a"]').click()
  await page.click('.dbpop .property-type-change')
  await page.click('.dbpop .property-type-option[data-type="text"]'); await page.waitForTimeout(100)
  v = await V()
  ok(!v.calc.a && v.calc.b === 'unique' && !v.colCalc, 'calc for converted prop dropped ' + JSON.stringify([v.calc, v.colCalc]))
  ok(JSON.stringify(v.filters) === '[{"group":"or","items":[{"prop":"b","op":"is","value":"o1"}]}]', 'nested conds of converted prop pruned ' + JSON.stringify(v.filters))
  // 옵션 삭제
  await page.keyboard.press('Escape')
  await page.locator('.db-th[data-prop="b"]').click()
  await page.locator('.dbpop .oedit .pb.x').first().click(); await page.waitForTimeout(100)
  v = await V(); ok(JSON.stringify(v.filters) === '[]', 'nested cond with deleted option pruned ' + JSON.stringify(v.filters))
  // 속성 삭제 B
  await page.locator('.dbpop .pb:has-text("속성 삭제")').click(); await page.waitForTimeout(100)
  v = await V(); ok(!v.group && !v.subGroup && !v.subGroupCfg && !v.calc, 'group/sub/calc cleaned after prop delete ' + JSON.stringify(v))
  ok(await page.locator('.db-count').count() === 1, 'count line back')
  // 보기 설정 → 그룹화 버튼, 레이아웃 보드 전환
  await page.locator('.db-more').click(); await page.screenshot({ path: H.tmp('vs.png') })
  // 데이터베이스 페이지 안에서는 '데이터베이스' 바로가기 줄이 빠진다. 그 자리에 "null" 글자가 찍히면 안 된다
  const vsText = await page.locator('.dbpop').innerText()
  ok(!/\bnull\b/.test(vsText) && await page.locator('.dbpop [data-setting="source"]').count() === 0, 'view settings on db page: no source row, no "null" text')
  await page.click('.dbpop [data-setting="layout"]')
  await page.locator('.dbpop .lay:has-text("보드")').click(); await page.waitForTimeout(100)
  v = await V(); ok(v.type === 'board' && v.group, 'board gets a group prop ' + v.group)
  await page.click('.dbpop .vsettings-back')
  await page.click('.dbpop [data-setting="group"]'); await page.waitForTimeout(100)
  ok(await page.locator('.dbpop .gpop').count() === 1, 'group pop from view settings')
  await page.keyboard.press('Escape')
  ok(errs.length === 0, 'no console errors ' + errs.join('\n'))
  console.log(H.fails() ? `${H.fails()} FAILED` : 'ALL OK')
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
