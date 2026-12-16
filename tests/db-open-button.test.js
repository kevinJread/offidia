// 표 · 타임라인 제목 칸의 [열기] 단추: 행에 올리면 보이고, 제목 글 위에 겹치지 않는다(제목이 단추 앞에서 말줄임으로 줄어든다).
// 줄바꿈 칸에서는 올려도 행 높이가 흔들리지 않는다(단추 자리를 늘 비워 둔다).
const H = require('./lib/harness'), { ok, eq } = H

;(async () => {
  const T = await H.open({ kind: 'full', hash: '#p/p-dm-tasks' })
  const { page } = T
  await page.waitForSelector('.db-table .db-tr[data-row] .db-td.title')
  // 사용자가 좁혀 둔 제목 열처럼: 긴 제목이 칸을 넘친다
  const narrow = (sel, w) => page.evaluate(([s, px]) => { for (const el of document.querySelectorAll(s)) el.style.width = px + 'px' }, [sel, w])
  const measure = (cellSel) => page.evaluate((s) => {
    const td = document.querySelector(s), tv = td.querySelector('.tv'), btn = td.querySelector('.db-open')
    const a = tv.getBoundingClientRect(), b = btn.getBoundingClientRect(), c = td.getBoundingClientRect()
    return { shown: getComputedStyle(btn).display !== 'none' && getComputedStyle(btn).visibility !== 'hidden', gap: Math.round(b.left - a.right), inside: b.right <= c.right, cut: tv.scrollWidth > tv.clientWidth, h: Math.round(c.height) }
  }, cellSel)
  const first = await page.evaluate(() => document.querySelector('.db-table .db-tr[data-row] .db-td.title').closest('.db-tr').dataset.row)
  const cell = `.db-table .db-tr[data-row="${first}"] .db-td.title`

  await narrow('.db-table .db-tr > :nth-child(2)', 200)
  const idle = await measure(cell)
  eq('table: the open button is hidden until the row is hovered', idle.shown, false)
  await page.hover(cell); await page.waitForTimeout(150)
  const hover = await measure(cell)
  ok(hover.shown && hover.inside, 'table: hovering shows the open button inside the title cell', hover)
  ok(hover.gap >= 4, 'table: the title ends before the open button (no overlap)', hover)
  ok(hover.cut, 'table: a long title is shortened with an ellipsis instead of running under the button', hover)
  eq('table: hovering does not change the row height', hover.h, idle.h)
  await page.click(`.db-table .db-tr[data-row="${first}"] .db-open`)
  await page.waitForFunction((id) => location.hash.includes(id) || !!document.querySelector('.peek'), first)
  ok(true, 'table: the open button still opens the row')
  await page.goto(H.url(T.file) + '#p/p-dm-tasks'); await page.waitForSelector(cell)

  const wideDoc = await page.evaluate(() => window.offidia.doc())
  wideDoc.pages.find((p) => p.id === 'p-dm-tasks').db.views.find((v) => v.type === 'table').widths.title = 800
  await page.evaluate((doc) => window.offidia.loadDoc(doc), wideDoc)
  await narrow('.db-table', 400)
  await page.hover(cell, { position: { x: 80, y: 16 } })
  const open = page.locator(`${cell} .db-open`)
  const visibleAtRight = () => open.evaluate((btn) => {
    const table = btn.closest('.db-table'), right = table.getBoundingClientRect().left + table.clientWidth
    const gap = right - btn.getBoundingClientRect().right
    return { gap, scroll: table.scrollLeft, label: btn.textContent }
  })
  await page.waitForFunction((s) => parseFloat(document.querySelector(s).closest('.db-table').style.getPropertyValue('--db-title-clip')) > 0, cell)
  const clipped = await visibleAtRight()
  ok(clipped.gap >= 0 && clipped.gap <= 12 && clipped.scroll === 0 && /열기|Open/.test(clipped.label), 'table: text button fits at the visible right edge without scrolling', clipped)
  await open.click()
  await page.waitForFunction((id) => location.hash.includes(id) || !!document.querySelector('.peek'), first)
  await page.goto(H.url(T.file) + '#p/p-dm-tasks'); await page.waitForSelector(cell)

  // 줄바꿈 칸: 단추 자리를 늘 비워 두어, 올려도 다시 줄바꿈되지 않는다
  await page.evaluate(() => { const d = window.offidia.doc(), p = d.pages.find((x) => x.id === 'p-dm-tasks'), v = p.db.views.find((x) => x.type === 'table'); v.wrapCols = ['title']; return window.offidia.loadDoc(d) })
  await page.waitForSelector('.db-table .db-td.title.wrapped')
  await narrow('.db-table .db-tr > :nth-child(2)', 200)
  await page.hover(cell); await page.waitForTimeout(150)
  const wHover = await measure(cell)
  await page.mouse.move(0, 0)
  const wIdle = await measure(cell)
  ok(wHover.shown && wHover.gap >= 4, 'wrapped: the button shows beside the title, not over it', wHover)
  eq('wrapped: hovering does not re-wrap the title (row height stays)', wHover.h, wIdle.h)

  // 제목을 고치는 중: [열기]는 숨었다가 마우스가 칸 오른쪽 끝으로 오면 뜨고, 누르면 고친 제목을 반영한 뒤 연다
  await page.goto(H.url(T.file) + '#p/p-dm-tasks'); await page.waitForSelector(cell)
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
  await page.click(cell, { position: { x: 30, y: 16 } })
  await page.waitForSelector(`${cell} .db-cell-input`)
  await page.keyboard.type(' 고침')
  const editBtn = (s) => page.evaluate((sel) => {
    const td = document.querySelector(sel), btn = td && td.querySelector(':scope>.db-open'), input = td && td.querySelector('.db-cell-input')
    if (!btn) return { has: false }
    const cs = getComputedStyle(btn), b = btn.getBoundingClientRect(), c = td.getBoundingClientRect()
    return { has: true, shown: cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity === '1', clickable: cs.pointerEvents !== 'none', inside: b.left >= c.left && b.right <= c.right, focused: document.activeElement === input, x: b.left + b.width / 2, y: b.top + b.height / 2, cellLeft: c.left }
  }, s)
  const eLeft = await editBtn(cell)
  ok(eLeft.has && !eLeft.shown && !eLeft.clickable, 'editing title: the open button stays in the cell but is hidden while the mouse is on the left', eLeft)
  await page.mouse.move(eLeft.cellLeft + 40, eLeft.y)
  await page.mouse.move(eLeft.x, eLeft.y, { steps: 6 }); await page.waitForTimeout(200)
  const eRight = await editBtn(cell)
  ok(eRight.shown && eRight.clickable && eRight.inside && eRight.focused, 'editing title: moving the mouse to the right shows a clickable open button (input keeps focus)', eRight)
  await page.mouse.move(eLeft.cellLeft + 40, eLeft.y, { steps: 4 }); await page.waitForTimeout(200)
  ok(!(await editBtn(cell)).shown, 'editing title: moving back to the left hides it again')
  await page.mouse.move(eRight.x, eRight.y, { steps: 4 }); await page.waitForTimeout(200)
  await page.mouse.click(eRight.x, eRight.y)
  await page.waitForFunction((id) => location.hash.includes(id) || !!document.querySelector('.peek'), first)
  const saved = await page.evaluate((id) => window.offidia.doc().pages.find((p) => p.id === id).title, first)
  ok(/ 고침$/.test(saved), 'editing title: clicking open saves the typed title and opens the row', saved)
  await page.evaluate(() => window.offidia.setMode('view'))
  await page.goto(H.url(T.file) + '#p/p-dm-tasks'); await page.waitForSelector(cell)

  // 타임라인의 제목 칸도 같다
  const tlView = await page.evaluate(() => window.offidia.doc().pages.find((x) => x.id === 'p-dm-tasks').db.views.find((v) => v.type === 'timeline').id)
  await page.click(`.db-tab[data-view="${tlView}"]`)
  await page.waitForSelector('.tl-row .tl-c.title .db-open', { state: 'attached' })
  await narrow('.tl-c.title', 150)
  const tlCell = '.tl-row .tl-c.title'
  await page.hover(tlCell); await page.waitForTimeout(150)
  const tl = await measure(tlCell)
  ok(tl.shown && tl.inside && tl.gap >= 4 && tl.cut, 'timeline: the open button sits after the shortened title (no overlap)', tl)

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 6))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
