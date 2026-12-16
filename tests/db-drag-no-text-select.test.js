// 편집 중인 표 · 타임라인에서 칸을 끌어도 제목 글자가 여러 행에 걸쳐 파랗게 선택되지 않는다.
// 칸을 눌러 연 입력칸 안에서는 글자를 고를 수 있고, 읽기 모드에서는 글을 끌어 복사할 수 있다.
const H = require('./lib/harness'), { ok, eq } = H

;(async () => {
  const T = await H.open({ kind: 'full', hash: '#p/p-dm-tasks', edit: true })
  const { page } = T
  await page.waitForSelector('.db-table .db-tr[data-row] .db-td.title')
  const selText = () => page.evaluate(() => getSelection().toString())
  const clearSel = () => page.evaluate(() => getSelection().removeAllRanges())
  // 첫 행 제목 글자 위에서 눌러 셋째 행 제목까지 끈다
  // (제목 칸 앞에는 하위 항목 단추가, 글 앞에는 아이콘 그림이 있을 수 있어 제목 글 .tv 의 가운데쯤을 누른다)
  const dragDown = async (cellSel) => {
    const texts = page.locator(cellSel + ' .tv')
    const a = await texts.nth(0).boundingBox(), b = await texts.nth(2).boundingBox()
    const x0 = a.x + a.width * 0.6, y0 = a.y + a.height / 2
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.tv') != null, [x0, y0])
    ok(top, 'drag starts on the title text', { x0, y0 })
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    await page.mouse.move(x0 + 15, y0, { steps: 4 })
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 8 })
    await page.mouse.up()
  }
  const tableTitle = '.db-table .db-tr[data-row] .db-td.title'

  await clearSel()
  await dragDown(tableTitle)
  eq('table (edit): dragging across title cells selects no text', await selText(), '')
  eq('table (edit): no cell editor opens after a drag across rows', await page.locator('.db-cell-input').count(), 0)

  // 칸을 누르면 입력칸이 열리고, 그 안에서는 글자를 고를 수 있다
  await page.locator(tableTitle + ' .tv').first().click()
  const input = page.locator('.db-cell-input')
  await input.waitFor()
  const box = await input.boundingBox()
  await page.mouse.move(box.x + 4, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  const range = await input.evaluate((el) => [el.selectionStart, el.selectionEnd])
  ok(range[1] - range[0] > 0, 'table (edit): text inside the opened cell input can still be selected by dragging', range)
  await page.keyboard.press('Escape')
  await page.waitForSelector('.db-cell-input', { state: 'detached' })

  // 타임라인의 왼쪽 칸도 같다
  const tlView = await page.evaluate(() => window.offidia.doc().pages.find((x) => x.id === 'p-dm-tasks').db.views.find((v) => v.type === 'timeline').id)
  await page.click(`.db-tab[data-view="${tlView}"]`)
  await page.waitForSelector('.tl-row .tl-c.title')
  await clearSel()
  await dragDown('.tl-row .tl-c.title')
  eq('timeline (edit): dragging across title cells selects no text', await selText(), '')

  // 읽기 모드에서는 끌어서 글을 고를 수 있다(복사용)
  await page.goto(H.url(T.file) + '#p/p-dm-tasks')
  await page.evaluate(() => window.offidia.setMode('view'))
  await page.waitForFunction(() => !document.body.classList.contains('editing'))
  const tableView = await page.evaluate(() => window.offidia.doc().pages.find((x) => x.id === 'p-dm-tasks').db.views.find((v) => v.type === 'table').id)
  await page.click(`.db-tab[data-view="${tableView}"]`) // 앞에서 고른 타임라인 보기가 남아 있다
  await page.waitForSelector(tableTitle)
  await clearSel()
  await dragDown(tableTitle)
  ok((await selText()).trim().length > 0, 'table (view): dragging still selects text for copying')

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 6))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
