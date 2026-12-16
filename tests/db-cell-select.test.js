// 데이터베이스 여러 칸 · 여러 행 고르기: 표 왼쪽 빈 곳에서 끌어 행 고르기(전체 페이지 DB · 인라인 DB),
// 칸에서 끌기 · Shift+클릭 · 화살표로 칸 범위 고르기, 고른 칸 한꺼번에 바꾸기(글자 · 숫자 · 상태 · 체크박스), 지우기 · 복사 · 붙여넣기
const { ok, boot } = require('./lib/db-full-env')
const ST = [{ id: 'o1', name: '할 일', color: 'default', group: 'todo' }, { id: 'o2', name: '진행', color: 'blue', group: 'doing' }, { id: 'o3', name: '완료', color: 'green', group: 'done' }]
const row = (id, title, props) => ({ id, title, icon: '', parent: 'D', blocks: [], props })
const DOC = {
  format: 'offidia/notes', version: 1, docId: 'cellsel', title: 'T', home: 'H',
  pages: [
    { id: 'H', title: 'Host', icon: '', parent: null, blocks: [{ id: 'b1', type: 'p', html: 'before' }, { id: 'b2', type: 'database', db: 'D' }, { id: 'b3', type: 'p', html: 'after' }] },
    { id: 'D', title: 'Tasks', icon: '', parent: 'H', blocks: [], db: {
      props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'st', name: '상태', type: 'status', options: ST }, { id: 'num', name: '점수', type: 'number' },
        { id: 'ck', name: '체크', type: 'checkbox' }, { id: 'tx', name: '메모', type: 'text' }, { id: 'fx', name: '수식', type: 'formula', expr: 'prop("점수") * 2' }],
      views: [{ id: 'v1', name: '표', type: 'table', widths: { title: 110, st: 100, num: 80, ck: 60, tx: 100, fx: 80 } }, { id: 'v2', name: '보드', type: 'board', group: 'st' }] } },
    row('r1', 'A', { st: 'o1', num: 1, tx: 'a' }), row('r2', 'B', { st: 'o2', num: 2, ck: true, tx: 'b' }), row('r3', 'C', { st: 'o1', num: 3, tx: 'c' }),
    row('r4', 'D', { st: 'o1', num: 4, tx: 'd' }), row('r5', 'E', { st: 'o2', num: 5, tx: 'e' }),
  ],
}
;(async () => {
  const t = await boot({ w: 1300, h: 900 })
  const { page, E, J, w8, center } = t
  const cell = (r, p) => `.db-tr[data-row="${r}"] .db-td[data-prop="${p}"]`
  const csel = () => J(`Array.from(document.querySelectorAll('.db-td.csel')).map((td) => td.dataset.row + ':' + td.dataset.prop)`)
  const checked = () => J(`Array.from(document.querySelectorAll('.db-tr[data-row].sel')).map((tr) => tr.dataset.row)`)
  const val = (r, p) => J(`(() => { const d = dbPageOf('D'), row = pageById(${JSON.stringify(r)}); return propVal(row, propById(d, ${JSON.stringify(p)})) ?? null })()`)
  const dragCells = async (a, b) => {
    const p = await center(a), q = await center(b)
    await page.mouse.move(p.x, p.y); await page.mouse.down()
    await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 }); await page.mouse.move(q.x, q.y, { steps: 4 }); await w8(60)
    await page.mouse.up(); await w8(150)
  }
  /** 사각형 선택: x에서 시작해 두 행의 가운데 높이까지 */
  const rubber = async (x, fromSel, toSel) => {
    const a = await center(fromSel), b = await center(toSel)
    await page.mouse.move(x, a.y); await page.mouse.down()
    await page.mouse.move(x + 6, a.y + 6, { steps: 2 }); await page.mouse.move(x + 60, b.y, { steps: 8 }); await w8(60)
    await page.mouse.up(); await w8(200)
  }

  // ---- 1. 전체 페이지 DB: 표 왼쪽 빈 곳에서 끌어 여러 행 고르기 (고친 문제: 사각형만 보이고 아무것도 안 골라졌다) ----
  await t.load(DOC, '#p/D')
  await w8(200)
  const scLeft = await J(`ui.scroller.getBoundingClientRect().left`), mx = Math.round(scLeft + 12)
  const outside = (y) => J(`(() => { const el = document.elementFromPoint(${mx}, ${y}); return !!el && ui.scroller.contains(el) && !el.closest('.db') })()`)
  ok(await outside((await center('.db-tr[data-row="r1"]')).y), 'full-page DB: the left margin is outside the DB', [scLeft, await J(`document.querySelector('.db-table').getBoundingClientRect().left`)])
  await rubber(mx, '.db-tr[data-row="r1"]', '.db-tr[data-row="r3"]')
  ok(JSON.stringify(await checked()) === '["r1","r2","r3"]', 'full-page DB: rubber from the left margin selects rows r1–r3', await checked())
  ok((await page.locator('.db-tr .db-ck input:checked').count()) === 3, 'full-page DB: row checkboxes are checked')
  ok(/3/.test(await J(`document.querySelector('.db-selbar-slot:not([hidden]) .db-selbar .n')?.textContent || ''`)), 'selection bar shows after the drag', await J(`document.querySelector('.db-selbar .n')?.textContent`))
  ok(await J(`BS.ids.length`) === 0 && !(await J(`document.querySelector('.rubber')`)), 'no block selection, rubber removed')
  // 고른 행은 Delete로 휴지통에
  await page.keyboard.press('Delete'); await w8(200)
  ok((await J(`dbRows(dbPageOf('D')).map((r) => r.id)`)).join() === 'r4,r5', 'Delete removes the rubber-selected rows', await J(`dbRows(dbPageOf('D')).map((r) => r.id)`))
  await page.keyboard.press('Control+z'); await w8(250)
  ok((await J(`dbRows(dbPageOf('D')).length`)) === 5, 'undo restores the rows')
  // 표 줄 오른쪽 빈자리(DB 안)에서 시작해도 행을 고른다 · Ctrl을 누르고 끌면 더한다
  await E(`clearRowSel()`); await w8(50)
  const tr4 = await J(`(() => { const tr = document.querySelector('.db-tr[data-row="r4"]'), last = tr.lastElementChild.getBoundingClientRect(), b = tr.getBoundingClientRect(); return [last.right, b.right] })()`)
  ok(tr4[1] - tr4[0] > 40, 'table row has empty space on its right', tr4)
  await rubber(Math.round((tr4[0] + tr4[1]) / 2), '.db-tr[data-row="r4"]', '.db-tr[data-row="r5"]')
  ok(JSON.stringify(await checked()) === '["r4","r5"]', 'rubber started inside the DB (row empty space) selects rows', await checked())
  await page.keyboard.down('Control'); await rubber(mx, '.db-tr[data-row="r1"]', '.db-tr[data-row="r1"]'); await page.keyboard.up('Control')
  ok(JSON.stringify(await checked()) === '["r1","r4","r5"]', 'Ctrl+drag adds to the row selection', await checked())
  // 빈 곳 클릭 → 행 선택 해제
  await page.mouse.click(mx, (await center('.db-tr[data-row="r5"]')).y + 200); await w8(150)
  ok((await checked()).length === 0, 'clicking the empty margin clears the row selection', await checked())
  // 보드 보기: 카드도 사각형으로 고른다
  await page.click('.db-tab[data-view="v2"]'); await w8(250)
  const card1 = await center('.db-card[data-row="r1"]'), card2 = await center('.db-card[data-row="r2"]')
  await page.mouse.move(scLeft + 5, card1.b.y - 4); await page.mouse.down()
  await page.mouse.move(scLeft + 30, card1.y, { steps: 3 }); await page.mouse.move(card2.b.x + card2.b.width - 10, card2.y, { steps: 8 }); await w8(60)
  await page.mouse.up(); await w8(200)
  const cards = await J(`Array.from(document.querySelectorAll('.db-card.sel')).map((c) => c.dataset.row)`)
  ok(cards.includes('r1') && cards.includes('r2'), 'board: rubber selects the cards it touches', cards)
  await page.keyboard.press('Escape'); await w8(60)
  await page.click('.db-tab[data-view="v1"]'); await w8(250)

  // ---- 2. 칸 범위: 끌어서 고르기 ----
  await dragCells(cell('r1', 'num'), cell('r3', 'num'))
  ok(JSON.stringify(await csel()) === '["r1:num","r2:num","r3:num"]', 'dragging across cells selects a cell range', await csel())
  ok((await page.locator('.db-cell-input').count()) === 0 && (await page.locator('.dbpop').count()) === 0, 'no cell editor opens after the drag')
  ok(await J(`document.activeElement === sink`), 'keys go to the selection sink')
  // 고른 칸을 다시 누르면 그 열 전부를 한꺼번에(숫자)
  await page.click(cell('r2', 'num')); await w8(100)
  ok((await page.locator('.db-cell-input').count()) === 1 && (await J(`document.querySelector('.db-cell-input').placeholder`)).includes('3'), 'clicking a selected cell opens a bulk input', await J(`document.querySelector('.db-cell-input')?.placeholder`))
  await page.keyboard.type('7'); await page.keyboard.press('Enter'); await w8(200)
  ok(JSON.stringify([await val('r1', 'num'), await val('r2', 'num'), await val('r3', 'num'), await val('r4', 'num')]) === '[7,7,7,4]', 'bulk number edit applies to the selected rows only')
  ok((await csel()).length === 3, 'selection stays after the bulk edit', await csel())
  await page.keyboard.press('Control+z'); await w8(250)
  ok(JSON.stringify([await val('r1', 'num'), await val('r2', 'num'), await val('r3', 'num')]) === '[1,2,3]', 'one undo restores every cell of the bulk edit')
  // 상태(선택류): 팝오버에서 고르면 모두에
  await dragCells(cell('r1', 'st'), cell('r3', 'st'))
  await page.click(cell('r1', 'st')); await w8(150)
  ok((await page.locator('.dbpop .bpop').count()) === 1, 'bulk popover opens for a status column')
  await page.click('.dbpop .bpop .oi:has-text("완료")'); await w8(200)
  ok(JSON.stringify([await val('r1', 'st'), await val('r2', 'st'), await val('r3', 'st'), await val('r4', 'st')]) === '["o3","o3","o3","o1"]', 'bulk status edit')
  // 체크박스: 누른 칸의 반대로 모두
  await dragCells(cell('r1', 'ck'), cell('r3', 'ck'))
  await page.click(cell('r2', 'ck')); await w8(200) // r2는 체크됨 → 모두 해제
  ok(JSON.stringify([await val('r1', 'ck'), await val('r2', 'ck'), await val('r3', 'ck')]) === '[null,null,null]', 'bulk checkbox: all set to the opposite of the clicked cell', [await val('r1', 'ck'), await val('r2', 'ck'), await val('r3', 'ck')])
  await page.click(cell('r1', 'ck')); await w8(200)
  ok(JSON.stringify([await val('r1', 'ck'), await val('r2', 'ck'), await val('r3', 'ck')]) === '[true,true,true]', 'bulk checkbox: check all')
  // 글자: Enter → 고른 칸 모두
  await dragCells(cell('r4', 'tx'), cell('r5', 'tx'))
  await page.keyboard.press('Enter'); await w8(100)
  ok((await page.locator('.db-cell-input').count()) === 1, 'Enter opens the bulk editor')
  await page.keyboard.type('같음'); await page.keyboard.press('Enter'); await w8(200)
  ok(JSON.stringify([await val('r3', 'tx'), await val('r4', 'tx'), await val('r5', 'tx')]) === '["c","같음","같음"]', 'bulk text edit with Enter')

  // ---- 3. 여러 열 · Delete · 읽기 전용 열은 그대로 ----
  await dragCells(cell('r4', 'num'), cell('r5', 'fx'))
  ok((await csel()).length === 8, 'a 2×4 range (with a read-only formula column) is selected', await csel())
  await page.keyboard.press('Delete'); await w8(200)
  ok(JSON.stringify([await val('r4', 'num'), await val('r5', 'num'), await val('r4', 'ck'), await val('r5', 'tx'), await val('r3', 'num')]) === '[null,null,null,null,3]', 'Delete clears the selected cells', [await val('r4', 'num'), await val('r5', 'num'), await val('r4', 'ck'), await val('r5', 'tx')])
  await page.keyboard.press('Control+z'); await w8(250)
  ok((await val('r4', 'num')) === 4 && (await val('r5', 'tx')) === '같음', 'undo restores the cleared cells')

  // ---- 4. 복사 · 붙여넣기(탭으로 나눈 글) ----
  await dragCells(cell('r1', 'title'), cell('r2', 'num'))
  const copied = await J(`(() => { const dt = new DataTransfer(); document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain') })()`)
  ok(copied === 'A\t완료\t1\nB\t완료\t2', 'copy gives tab-separated text', copied)
  await page.click(cell('r4', 'tx')); await w8(80); await page.keyboard.press('Escape'); await w8(80) // Esc: 편집을 그만두면 그 칸이 골라진다
  ok(JSON.stringify(await csel()) === '["r4:tx"]', 'Escape in a cell editor leaves that cell selected', await csel())
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await w8(50)
  ok(JSON.stringify(await csel()) === '["r4:title"]', 'arrow keys move the selected cell', await csel())
  await E(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'X\\t진행\\t10\\nY\\t새 상태\\t20\\n'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })()`); await w8(200)
  const st5 = await val('r5', 'st')
  ok((await J(`pageById('r4').title`)) === 'X' && (await val('r4', 'st')) === 'o2' && (await val('r4', 'num')) === 10 && (await J(`pageById('r5').title`)) === 'Y' && (await val('r5', 'num')) === 20, 'paste fills a block of cells from the top-left cell')
  ok(await J(`(propById(dbPageOf('D'), 'st').options.find((o) => o.id === ${JSON.stringify(st5)}) || {}).name`) === '새 상태', 'pasting an unknown status name creates the option')
  ok((await csel()).length === 6, 'pasted range becomes the selection', await csel())
  // 값 하나를 여러 칸에 붙이면 모두에
  await dragCells(cell('r1', 'tx'), cell('r3', 'tx'))
  await E(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', '하나'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })()`); await w8(200)
  ok(JSON.stringify([await val('r1', 'tx'), await val('r2', 'tx'), await val('r3', 'tx')]) === '["하나","하나","하나"]', 'a single pasted value fills every selected cell')

  // ---- 5. Shift+클릭 · Shift+화살표 · Esc · 행 선택과 함께 켜지지 않음 ----
  await page.click(cell('r1', 'title')); await w8(80) // 제목 칸 편집 시작
  await page.click(cell('r2', 'num'), { modifiers: ['Shift'] }); await w8(150)
  ok((await csel()).length === 6 && (await page.locator('.db-cell-input').count()) === 0, 'Shift+click from the edited cell selects the range and closes the editor', await csel())
  await page.keyboard.press('Shift+ArrowDown'); await w8(50)
  ok((await csel()).length === 9, 'Shift+ArrowDown extends the range', await csel())
  await page.keyboard.press('Escape'); await w8(50)
  ok((await csel()).length === 0, 'Escape clears the cell selection')
  await dragCells(cell('r1', 'num'), cell('r2', 'num'))
  await page.click('.db-tr[data-row="r3"] .db-ck input', { force: true }); await w8(100)
  ok((await csel()).length === 0 && JSON.stringify(await checked()) === '["r3"]', 'selecting a row clears the cell selection')
  await dragCells(cell('r1', 'num'), cell('r2', 'num'))
  ok((await checked()).length === 0 && (await csel()).length === 2, 'selecting cells clears the row selection', [await checked(), await csel()])
  await page.mouse.click(mx, (await center('.db-tr[data-row="r5"]')).y + 200); await w8(100)
  ok((await csel()).length === 0, 'clicking elsewhere clears the cell selection')
  // 한 칸 클릭은 예전처럼 그 칸 편집
  await page.click(cell('r2', 'tx')); await w8(80)
  ok((await page.locator('.db-cell-input').count()) === 1 && !(await J(`document.querySelector('.db-cell-input').placeholder`)), 'a plain click still edits just that cell')
  await page.keyboard.press('Escape'); await w8(50); await page.keyboard.press('Escape'); await w8(50)

  // ---- 6. 인라인 DB: 왼쪽 여백에서 행 높이로 끌면 행, DB 밖에서 시작하면 블록 ----
  await page.evaluate(() => { location.hash = '#p/H' }); await w8(250)
  ok(await outside((await center('.db-tr[data-row="r2"]')).y), 'inline DB: the left margin is outside the DB')
  await rubber(mx, '.db-tr[data-row="r2"]', '.db-tr[data-row="r4"]')
  ok(JSON.stringify(await checked()) === '["r2","r3","r4"]' && (await J(`BS.ids.length`)) === 0, 'inline DB: rubber from the left margin beside the rows selects rows', [await checked(), await J(`BS.ids`)])
  await page.keyboard.press('Escape'); await w8(50)
  const pBefore = await center('.blk[data-id="b1"]')
  await page.mouse.move(mx, pBefore.y); await page.mouse.down()
  await page.mouse.move(mx + 6, pBefore.y + 6, { steps: 2 }); await page.mouse.move(mx + 60, (await center('.db-tr[data-row="r2"]')).y, { steps: 8 }); await w8(60)
  await page.mouse.up(); await w8(150)
  ok((await J(`BS.ids.join()`)) === 'b1,b2' && (await checked()).length === 0, 'inline DB: rubber starting outside the DB selects blocks (DB block whole)', [await J(`BS.ids`), await checked()])
  await page.keyboard.press('Escape'); await w8(50)
  await dragCells(cell('r1', 'num'), cell('r2', 'tx'))
  ok((await csel()).length === 6, 'inline DB: cell range selection works', await csel())
  await t.done()
})().catch((e) => { console.log('FAIL crashed :: ' + (e && e.stack || e)); process.exit(1) })
