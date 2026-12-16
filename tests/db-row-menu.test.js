// 표가 아닌 보기에서도 행을 복제·삭제할 수 있다(이슈 #4, 노션과 같다).
// 보드·갤러리·목록·피드: 편집 모드에서 카드에 마우스를 올리면 오른쪽 위에 ⋯ 단추 → 행 메뉴(열기 · 링크 복사 · 복제 · 삭제).
// 어느 보기든(표·캘린더·타임라인 포함) 행을 오른쪽 클릭하면 같은 메뉴가 커서 자리에 열린다.
// 여러 행을 골라 둔 채 고른 행에서 열면 고른 행 전부에 대한 메뉴(속성 편집 · 복제 · 삭제)다. 읽기 모드에서는 둘 다 없다.
const H = require('./lib/harness'), { ok, eq } = H

;(async () => {
  const T = await H.open({ kind: 'full', hash: '#p/p-dm-tasks', edit: true })
  const { page } = T
  const DB = 'p-dm-tasks'
  const tab = async (viewId, sel) => { await page.click(`.db-tab[data-view="${viewId}"]`); await page.waitForSelector(sel) }
  const rowsInDoc = () => page.evaluate((db) => window.offidia.doc().pages.filter((p) => p.parent === db).map((p) => p.id), DB)
  const titleOf = (id) => page.evaluate((x) => (window.offidia.doc().pages.find((p) => p.id === x) || {}).title, id)
  const menuLabels = () => page.$$eval('.menu .item .lb', (els) => els.map((el) => el.firstChild ? el.firstChild.textContent : el.textContent))
  const menuSection = () => page.$$eval('.menu .sec', (els) => els.map((el) => el.textContent))
  const pick = async (label) => { await page.locator('.menu .item', { hasText: label }).first().click(); await page.waitForSelector('.menu', { state: 'detached' }) }
  const shown = (sel) => page.$eval(sel, (el) => getComputedStyle(el).display !== 'none')
  const noPeek = () => page.evaluate(() => !document.querySelector('.peek') && location.hash.endsWith('p-dm-tasks'))

  // ---- 보드: ⋯ 단추 ----
  await tab('v-dm-board', '.db-board .db-card[data-row]')
  const card0 = await page.$eval('.db-board .db-card[data-row]', (el) => el.dataset.row)
  const cardSel = `.db-board .db-card[data-row="${card0}"]`
  await page.mouse.move(5, 5)
  eq('board: the ⋯ button is hidden until the card is hovered', await shown(`${cardSel} > .db-more`), false)
  await page.hover(cardSel)
  ok(await shown(`${cardSel} > .db-more`), 'board: hovering a card shows its ⋯ button')
  const pos = await page.$eval(`${cardSel} > .db-more`, (b) => { const c = b.closest('.db-card').getBoundingClientRect(), r = b.getBoundingClientRect(); return { top: Math.round(r.top - c.top), right: Math.round(c.right - r.right) } })
  ok(pos.top >= 0 && pos.top <= 10 && pos.right >= 0 && pos.right <= 10, 'board: the ⋯ button sits in the card’s top-right corner', pos)
  await page.click(`${cardSel} > .db-more`)
  await page.waitForSelector('.menu .item')
  const labels = await menuLabels()
  ok(['열기', '링크 복사', '복제', '삭제'].every((l) => labels.includes(l)), 'board: ⋯ opens the row menu (open · copy link · duplicate · delete)', labels)
  ok(await noPeek(), 'board: pressing ⋯ does not open the row')
  const before = await rowsInDoc()
  await pick('복제')
  const afterDup = await rowsInDoc()
  eq('board: duplicate adds one row', afterDup.length, before.length + 1)
  const dupId = afterDup.find((id) => !before.includes(id))
  eq('board: the copy has the same title', await titleOf(dupId), await titleOf(card0))
  await page.waitForSelector(`.db-board .db-card[data-row="${dupId}"]`)
  ok(true, 'board: the copy shows on the board')

  await page.hover(`.db-board .db-card[data-row="${dupId}"]`)
  await page.click(`.db-board .db-card[data-row="${dupId}"] > .db-more`)
  await pick('삭제')
  await page.waitForSelector(`.db-board .db-card[data-row="${dupId}"]`, { state: 'detached' })
  eq('board: delete removes the row', (await rowsInDoc()).includes(dupId), false)
  ok(await page.evaluate((id) => (window.offidia.doc().trash || []).some((t) => t.pages.some((p) => p.id === id)), dupId), 'board: the deleted row goes to the trash')

  // ---- 보드: 오른쪽 클릭 ----
  const box = await page.$eval(cardSel, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 12 } })
  await page.mouse.click(box.x, box.y, { button: 'right' })
  await page.waitForSelector('.menu .item')
  const mr = await page.$eval('.menu', (m) => { const r = m.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) } })
  ok(Math.abs(mr.x - box.x) <= 10 && mr.y >= box.y && mr.y - box.y <= 12, 'board: right-click opens the row menu at the pointer', { mr, box })
  ok((await menuLabels()).includes('삭제'), 'board: the right-click menu has delete')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.menu', { state: 'detached' })
  ok(await noPeek(), 'board: right-click does not open the row')

  // ---- 여러 행: Ctrl+클릭으로 둘 고르고 오른쪽 클릭 → 고른 행 전부 ----
  const two = await page.$$eval('.db-board .db-card[data-row]', (els) => els.slice(0, 2).map((el) => el.dataset.row))
  // 데모 행은 지우지 않는다: 고른 두 행을 복제하고, 복제본(새 선택)을 지운다
  await page.click(`.db-board .db-card[data-row="${two[0]}"]`, { modifiers: ['Control'] })
  await page.click(`.db-board .db-card[data-row="${two[1]}"]`, { modifiers: ['Control'] })
  await page.waitForSelector('.db-selbar:not([hidden])')
  const b2 = await page.$eval(`.db-board .db-card[data-row="${two[1]}"]`, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 12 } })
  await page.mouse.click(b2.x, b2.y, { button: 'right' })
  await page.waitForSelector('.menu .item')
  eq('multi: right-click on a selected card opens the menu for the selection', await menuSection(), ['2개 선택됨'])
  const n0 = (await rowsInDoc()).length
  await pick('복제')
  eq('multi: duplicate copies both selected rows', (await rowsInDoc()).length, n0 + 2)
  const copies = await page.evaluate(() => [...document.querySelectorAll('.db-board .db-card.sel')].map((el) => el.dataset.row))
  eq('multi: the copies become the selection', copies.length, 2)
  const b3 = await page.$eval(`.db-board .db-card[data-row="${copies[0]}"]`, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 12 } })
  await page.mouse.click(b3.x, b3.y, { button: 'right' })
  await page.waitForSelector('.menu .item')
  await pick('삭제')
  eq('multi: delete removes every selected row', (await rowsInDoc()).length, n0)
  const left = await rowsInDoc()
  ok(left.includes(two[0]) && left.includes(two[1]), 'multi: the original rows stay')

  // ---- 갤러리 ----
  await tab('v-dm-gallery', '.db-gallery .db-gcard[data-row], .db-gallery-g .db-gcard[data-row]')
  const g0 = await page.$eval('.db-gcard[data-row]', (el) => el.dataset.row)
  await page.hover(`.db-gcard[data-row="${g0}"]`)
  ok(await shown(`.db-gcard[data-row="${g0}"] > .db-more`), 'gallery: hovering a card shows its ⋯ button')
  await page.click(`.db-gcard[data-row="${g0}"] > .db-more`)
  await page.waitForSelector('.menu .item')
  const g1 = await rowsInDoc()
  await pick('복제')
  const gDup = (await rowsInDoc()).find((id) => !g1.includes(id))
  ok(gDup, 'gallery: ⋯ → duplicate adds a row')
  await page.waitForSelector(`.db-gcard[data-row="${gDup}"]`)
  await page.hover(`.db-gcard[data-row="${gDup}"]`)
  await page.click(`.db-gcard[data-row="${gDup}"] > .db-more`)
  await pick('삭제')
  eq('gallery: ⋯ → delete removes it', (await rowsInDoc()).includes(gDup), false)

  // ---- 목록 ----
  await tab('v-dm-list', '.db-li[data-row]')
  const l0 = await page.$eval('.db-li[data-row]', (el) => el.dataset.row)
  await page.hover(`.db-li[data-row="${l0}"]`)
  ok(await shown(`.db-li[data-row="${l0}"] > .db-more`), 'list: hovering an item shows its ⋯ button')
  await page.click(`.db-li[data-row="${l0}"] > .db-more`)
  await page.waitForSelector('.menu .item')
  ok(await noPeek(), 'list: pressing ⋯ does not open the row')
  const l1 = await rowsInDoc()
  await pick('복제')
  const lDup = (await rowsInDoc()).find((id) => !l1.includes(id))
  ok(lDup, 'list: ⋯ → duplicate adds a row')
  await page.waitForSelector(`.db-li[data-row="${lDup}"]`)
  await page.click(`.db-li[data-row="${lDup}"]`, { button: 'right' })
  await page.waitForSelector('.menu .item')
  await pick('삭제')
  eq('list: right-click → delete removes it', (await rowsInDoc()).includes(lDup), false)

  // ---- 피드 ----
  await tab('v-dm-feed', '.db-fcard[data-row]')
  const f0 = await page.$eval('.db-fcard[data-row]', (el) => el.dataset.row)
  await page.hover(`.db-fcard[data-row="${f0}"]`)
  ok(await shown(`.db-fcard[data-row="${f0}"] > .db-more`), 'feed: hovering a card shows its ⋯ button')
  await page.click(`.db-fcard[data-row="${f0}"] > .db-more`)
  await page.waitForSelector('.menu .item')
  ok((await menuLabels()).includes('삭제') && await noPeek(), 'feed: ⋯ opens the row menu without opening the row')
  await page.keyboard.press('Escape')

  // ---- 캘린더: 오른쪽 클릭 ----
  await tab('v-dm-cal', '.db-cal')
  // 이번 달에 일정이 없을 수도 있으니 행 하나를 오늘로 옮겨 둔다
  const calRow = await page.evaluate(() => {
    const d = window.offidia.doc(), db = d.pages.find((p) => p.id === 'p-dm-tasks'), v = db.db.views.find((x) => x.id === 'v-dm-cal')
    const row = d.pages.find((p) => p.parent === 'p-dm-tasks'), t = new Date()
    row.props[v.date] = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
    window.offidia.loadDoc(d)
    return row.id
  })
  await page.waitForSelector(`.db-cal .ev[data-row="${calRow}"]`)
  await page.click(`.db-cal .ev[data-row="${calRow}"]`, { button: 'right' })
  await page.waitForSelector('.menu .item')
  const c1 = await rowsInDoc()
  await pick('복제')
  const cDup = (await rowsInDoc()).find((id) => !c1.includes(id))
  ok(cDup, 'calendar: right-click → duplicate adds a row')
  await page.waitForSelector(`.db-cal .ev[data-row="${cDup}"]`)
  await page.click(`.db-cal .ev[data-row="${cDup}"]`, { button: 'right' })
  await page.waitForSelector('.menu .item')
  await pick('삭제')
  eq('calendar: right-click → delete removes it', (await rowsInDoc()).includes(cDup), false)

  // ---- 타임라인: 막대 오른쪽 클릭 ----
  await tab('v-dm-tl', '.tl-row[data-row]')
  const tlBar = await page.$eval('.tl-barx[data-row]', (el) => { el.scrollIntoView({ block: 'center', inline: 'center' }); return el.dataset.row })
  await page.click(`.tl-barx[data-row="${tlBar}"]`, { button: 'right' })
  await page.waitForSelector('.menu .item')
  ok((await menuLabels()).includes('삭제'), 'timeline: right-clicking a bar opens the row menu')
  const t1 = await rowsInDoc()
  await pick('복제')
  const tDup = (await rowsInDoc()).find((id) => !t1.includes(id))
  ok(tDup, 'timeline: right-click → duplicate adds a row')
  // 왼쪽 표의 제목 칸도(막대는 표 아래로 스크롤되어 가려질 수 있다)
  await page.click(`.tl-row[data-row="${tDup}"] .tl-c.title`, { button: 'right', position: { x: 30, y: 10 } })
  await page.waitForSelector('.menu .item')
  ok(!(await page.$('.tl-c.title input, .tl-c.title [contenteditable="true"]')), 'timeline: right-clicking the title cell does not start editing it')
  await pick('삭제')
  eq('timeline: right-click on the side title → delete removes it', (await rowsInDoc()).includes(tDup), false)

  // ---- 표: 행 오른쪽 클릭 = ⋮⋮ 메뉴 ----
  await tab('v-dm-table', '.db-table .db-tr[data-row]')
  const tr0 = await page.$eval('.db-table .db-tr[data-row]', (el) => el.dataset.row)
  await page.click(`.db-table .db-tr[data-row="${tr0}"] .db-td.title`, { button: 'right', position: { x: 30, y: 10 } })
  await page.waitForSelector('.menu .item')
  ok((await menuLabels()).includes('삭제'), 'table: right-clicking a row opens the row menu')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.menu', { state: 'detached' })

  // ---- 읽기 모드: ⋯도 오른쪽 클릭 메뉴도 없다 ----
  await page.evaluate(() => window.offidia.setMode('view'))
  await page.waitForSelector('body:not(.editing)')
  await tab('v-dm-board', '.db-board .db-card[data-row]')
  eq('view mode: cards have no ⋯ button', await page.$$eval('.db-board .db-more', (els) => els.length), 0)
  const prevented = await page.evaluate(() => {
    const el = document.querySelector('.db-board .db-card[data-row]'), r = el.getBoundingClientRect()
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 10, button: 2 })
    el.dispatchEvent(ev)
    return ev.defaultPrevented || !!document.querySelector('.menu')
  })
  eq('view mode: right-click keeps the browser menu', prevented, false)

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 6))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
