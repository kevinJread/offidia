// 데이터베이스 점검: 잠금(DB · 링크된 보기가 든 페이지 · 행 페이지)에서 구조는 막고 값만 허용, 읽기 모드에서는 문서가 전혀 바뀌지 않음
const { ok, info, boot, full } = require('./lib/db-full-env')
;(async () => {
  const t = await boot()
  const { page, E, J, w8 } = t
  const d0 = full()
  d0.pages.find((p) => p.id === 'D').locked = true
  d0.pages.find((p) => p.id === 'L').locked = true
  d0.pages.find((p) => p.id === 'D').db.views.find((v) => v.id === 'v9').subGroup = 'sel'
  await t.load(d0, '#p/D')
  const setView = async (v, key = 'D') => { await E(`DBUI.view.set('${key}', '${v}'); renderAll()`); await w8(200) }
  const struct = () => J(`JSON.stringify([dbPageOf('D').db, linkedBlock('lb').views, dbPageOf('D').title])`)
  const rowsSig = () => J(`JSON.stringify(dbRows(dbPageOf('D')).map((r) => [r.id, r.title, r.props]))`)
  const closeAll = async () => { await E('closePop(); closeMenu()'); await w8(60) }
  const popOpen = () => J(`!!document.querySelector('.dbpop') || !!document.querySelector('.menu')`)
  const fc = async (sel, i = 0) => { const l = page.locator(sel).nth(i); if (!(await l.count())) return false; if (await l.isVisible()) await l.click(); else await l.dispatchEvent('click'); return true }
  let s0 = await struct()
  const same = async (m) => { const s = await struct(); ok(s === s0, m, s === s0 ? null : diff(s0, s)); await closeAll() }
  const diff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return [a.slice(Math.max(0, i - 80), i + 80), b.slice(Math.max(0, i - 80), i + 80)] }
  // ===== 잠긴 DB(D) — 전체 페이지
  await setView('v1')
  ok(await J(`document.querySelector('.db').classList.contains('locked')`), 'db root has locked class')
  await page.locator('.db-th[data-prop="num"]').click(); await w8(120); ok(!(await J(`!!document.querySelector('.dbpop')`)), 'locked: prop menu blocked'); await same('locked: th click')
  await fc('.db-th.add'); await w8(120); await same('locked: add prop')
  for (const b of ['.db-filter', '.db-sort', '.db-group']) { await fc(b); await w8(100); ok(!(await J(`!!document.querySelector('.dbpop')`)), 'locked: ' + b + ' pop blocked'); await closeAll() }
  await fc('.db-tab.add'); await w8(100); ok(!(await popOpen()), 'locked: add view blocked'); await same('locked: add view')
  await page.locator('.db-more').click(); await w8(120); ok(await J(`!!document.querySelector('.dbpop .vpop') && !document.querySelector('.dbpop .vname') && !document.querySelector('.dbpop .layouts')`), 'locked: settings read-only'); info('locked settings buttons', await J(`Array.from(document.querySelectorAll('.dbpop .pb')).map((b) => b.textContent)`)); await closeAll()
  await page.locator('.db-tab.on').click(); await w8(120); ok(!(await J(`!!document.querySelector('.dbpop .vname')`)), 'locked: tab click settings read-only'); await closeAll()
  await page.locator('.db-calc .db-tf').nth(1).click(); await w8(100); ok(!(await popOpen()), 'locked: calc menu blocked'); await same('locked: calc')
  // 열 너비·열 순서 끌기
  ok(!(await page.locator('.db-th[data-prop="st"] .rz').isVisible()), 'locked: resize handle hidden')
  await E(`(() => { const th = document.querySelector('.db-th[data-prop="st"]'), rz = th.querySelector('.rz'); startResize({ button: 0, clientX: 100, preventDefault() {}, stopPropagation() {} }, 'D', 'v1', 'st', th); window.dispatchEvent(new PointerEvent('pointermove', { clientX: 180 })); window.dispatchEvent(new PointerEvent('pointerup', { clientX: 180 })) })()`); await same('locked: col resize')
  await E(`fitCol({ preventDefault() {}, stopPropagation() {} }, 'D', 'v1', 'st', document.querySelector('.db-th[data-prop="st"]'))`); await same('locked: col fit (dblclick)')
  let c
  let u = await J('S.undo.length')
  c = await t.center('.db-th[data-prop="st"]'); const c2 = await t.center('.db-th[data-prop="num"]'); await t.drag(c, { x: c2.x + 30, y: c2.y }); await same('locked: col drag'); ok(await J('S.undo.length') === u, 'locked: col drag makes no undo step')
  // 하위 항목 토글: 화면에서만
  await page.locator('.db-tr[data-row="r1"] .db-sub-tg').click(); await w8(120)
  ok(await J(`document.querySelectorAll('.db-tr[data-row="r2"]').length`) === 0, 'locked: sub toggle works on screen'); await same('locked: sub toggle not saved')
  await page.locator('.db-tr[data-row="r1"] .db-sub-tg').click(); await w8(120)
  // 그룹 접기: 화면에서만
  await setView('v9')
  await page.locator('.db-grp[data-g="o1"]:not(.sub) > .db-gh .tg').click(); await w8(120)
  ok(await J(`document.querySelector('.db-grp[data-g="o1"]:not(.sub)').classList.contains('folded')`), 'locked: group fold works on screen'); await same('locked: group fold not saved')
  await page.locator('.db-grp[data-g="o1"]:not(.sub) > .db-gh .tg').click(); await w8(120)
  ok(!(await J(`document.querySelector('.db-grp[data-g="o1"]:not(.sub)').classList.contains('folded')`)), 'locked: unfold on screen')
  // 타임라인 눈금
  await setView('v6'); await w8(300)
  await page.locator('.tl-unit[data-unit="week"]').click(); await w8(300)
  ok(await J(`document.querySelector('.tl-unit.on').dataset.unit`) === 'week', 'locked: timeline unit switches on screen'); await same('locked: timeline unit not saved')
  // 양식: 구성 없음, 제출은 됨(값)
  await setView('v8')
  ok(await J(`!document.querySelector('.fm-mode') && !!document.querySelector('.fm-card.fill')`), 'locked: form is fill-only')
  let n0 = await J(`dbRows(dbPageOf('D')).length`)
  await page.locator('.fm-field[data-prop="title"] input').fill('잠금 중 제출'); await page.locator('.fm-submit').click(); await w8(250)
  ok(await J(`dbRows(dbPageOf('D')).length`) === n0 + 1, 'locked: form submit still adds a row (values allowed)'); ok((await struct()).replace('"next\\":8', '"next\\":7') === s0 || (await struct()).replace('"next":8', '"next":7') === s0, 'locked: form structure unchanged (except ID counter)'); s0 = await struct()
  // 차트 설정
  await setView('v7'); await page.locator('.db-more').click(); await w8(120); ok(!(await J(`!!document.querySelector('.dbpop [data-kind]')`)), 'locked: chart settings hidden'); await closeAll()
  // 템플릿: 새 템플릿 막힘
  await page.locator('.db-new-more').click(); await w8(120); await page.locator('.dbpop .pb').filter({ hasText: '새 템플릿' }).click(); await w8(150)
  ok(!(await J(`dbTemplates(dbPageOf('D')).length`)), 'locked: new template blocked'); await closeAll()
  // 하위 항목·종속성 설정 팝오버
  await E(`openSubPop('D', 'v1', document.querySelector('.db-more'))`); await w8(120)
  await page.locator('.dbpop .hier-off').click(); await w8(120); await same('locked: subitems off blocked')
  await E(`openDepPop('D', 'v1', document.querySelector('.db-more'))`); await w8(120)
  await page.locator('.dbpop select').first().selectOption('gap'); await w8(120); await same('locked: dep shift blocked')
  // 옵션 편집
  await setView('v1')
  await page.locator('.db-tr[data-row="r2"] [data-prop="st"]').click(); await w8(150)
  await page.locator('.dbpop .oe').first().click(); await w8(120); ok(!(await J(`!!document.querySelector('.menu')`)), 'locked: option edit blocked'); await same('locked: option edit')
  // 값은 바꿀 수 있다: 칸 편집, 버튼, 보드 끌기, 타임라인 막대
  await page.locator('.db-tr[data-row="r2"] [data-prop="num"]').click(); await w8(100); await page.keyboard.press('Control+a'); await page.keyboard.type('99'); await page.keyboard.press('Enter'); await w8(200)
  ok(await J(`pageById('r2').props.num`) === 99, 'locked DB: cell edit allowed')
  await E(`commit(() => { /* 버튼 열을 보이게 */ })`)
  await page.locator('.db-tr[data-row="r2"] .db-btn').scrollIntoViewIfNeeded(); await page.locator('.db-tr[data-row="r2"] .db-btn').click(); await w8(200)
  ok(await J(`pageById('r2').props.st`) === 'o3', 'locked DB: button property runs (values)')
  await same('locked: structure unchanged after value edits')
  // 행 페이지(잠긴 DB): 속성 이름 클릭·속성 추가 막힘
  await E(`go('r2')`); await w8(250)
  await page.locator('.db-props .db-prop .k').first().click(); await w8(120); ok(!(await J(`!!document.querySelector('.dbpop')`)), 'locked: row page prop menu blocked')
  await fc('.db-prop-add'); await w8(120); await same('locked: row page add prop')
  // 인라인(H): 제목 입력칸 없음
  await E(`go('H')`); await w8(250)
  ok(await J(`!document.querySelector('.db-head input.db-title') && !!document.querySelector('.db-head .db-title')`), 'locked: inline DB title read-only')
  // ===== 잠긴 페이지(L)의 링크된 보기 — DB 잠금은 풀고
  await E(`commit(() => { delete pageById('D').locked })`); s0 = await struct()
  await E(`go('L')`); await w8(250)
  ok(await J(`document.querySelector('.db').classList.contains('locked')`), 'linked view on locked page has locked class')
  for (const b of ['.db-filter', '.db-sort', '.db-group']) { await fc(b); await w8(100); ok(!(await J(`!!document.querySelector('.dbpop')`)), 'locked linked: ' + b + ' blocked'); await closeAll() }
  await fc('.db-tab.add'); await w8(100); ok(!(await popOpen()), 'locked linked: add view blocked'); await same('locked linked: add view')
  await page.locator('.db-more').click(); await w8(120); ok(!(await J(`!!document.querySelector('.dbpop .vname')`)), 'locked linked: settings read-only'); await closeAll()
  await page.locator('.db-grp .db-gh .tg').first().click(); await w8(120); await same('locked linked: group fold not saved')
  await page.locator('.db-th[data-prop="num"]').first().click(); await w8(150)
  ok(await J(`!!document.querySelector('.dbpop .ppop')`), 'locked linked: prop menu opens (DB itself not locked)')
  ok(!(await J(`Array.from(document.querySelectorAll('.dbpop .acts .pb')).some((b) => /정렬|필터|숨기기/.test(b.textContent))`)), 'locked linked: no sort/filter/hide actions in prop menu', await J(`Array.from(document.querySelectorAll('.dbpop .acts .pb')).map((b) => b.textContent)`))
  await closeAll()
  await E(`(() => { const th = document.querySelector('.db-th[data-prop="st"]'); startResize({ button: 0, clientX: 100, preventDefault() {}, stopPropagation() {} }, 'D', 'lv1', 'st', th); window.dispatchEvent(new PointerEvent('pointermove', { clientX: 180 })); window.dispatchEvent(new PointerEvent('pointerup', { clientX: 180 })) })()`); await same('locked linked: col resize')
  await page.locator('.db-calc .db-tf').nth(1).click().catch(() => {}); await w8(100); ok(!(await J(`!!document.querySelector('.menu')`)), 'locked linked: calc blocked'); await same('locked linked: calc')
  await setView('lv3', 'lb'); await w8(300)
  await page.locator('.tl-unit[data-unit="week"]').click(); await w8(300); await same('locked linked: timeline unit not saved')
  await setView('lv4', 'lb'); ok(await J(`!document.querySelector('.fm-mode')`), 'locked linked: form fill-only')
  await setView('lv2', 'lb'); await w8(200)
  // ===== 잠긴 행 페이지: 자기 속성·버튼
  await E(`commit(() => { delete pageById('L').locked; pageById('r4').locked = true })`)
  await E(`go('r4')`); await w8(250)
  let rs = await rowsSig()
  await page.locator('.db-props [data-prop="num"]').click(); await w8(100); ok(!(await J(`!!document.querySelector('.db-cell-input')`)), 'locked row page: cell not editable')
  await page.locator('.db-props [data-prop="ck"]').click(); await w8(100)
  await page.locator('.db-props [data-prop="st"]').click(); await w8(100); ok(!(await J(`!!document.querySelector('.dbpop')`)), 'locked row page: option pop blocked')
  await page.locator('.db-props .db-btn').click(); await w8(150)
  ok(await rowsSig() === rs, 'locked row page: values unchanged (cell, checkbox, button)')
  ok(await J(`!document.querySelector('.db-sub-new')`), 'locked row page: no add sub-item button')
  // 옆 창으로 연 잠긴 행
  await E(`go('D')`); await w8(200); await E(`openRow('r4', { dbId: 'D', viewId: 'v1' })`); await w8(250)
  await page.locator('.peek .db-props [data-prop="ck"]').click(); await w8(100); await page.locator('.peek .db-props .db-btn').click(); await w8(120)
  ok(await rowsSig() === rs, 'locked row in peek: values unchanged')
  await E('closePeek()'); await w8(150)
  await E(`commit(() => { delete pageById('r4').locked })`)
  // ===== 8. 읽기 모드
  await E(`commit(() => { viewOf('D','v9').subGroup = 'sel' })`)
  await E(`go('D')`); await w8(200)
  await page.evaluate(() => offidia.setMode('view')); await w8(250)
  const sig = () => J(`JSON.stringify([S.doc.pages, S.doc.trash || null, S.rev, S.undo.length])`)
  const g0 = await sig()
  const still = async (m) => { const g = await sig(); ok(g === g0, 'view mode: ' + m, g === g0 ? null : diff(g0, g)) }
  ok(await J(`!document.querySelector('.db-filter') && !document.querySelector('.db-new') && !document.querySelector('.db-rh') && !document.querySelector('.db-th .rz')`), 'view mode: no edit controls')
  for (const v of ['표', '보드', '갤러리', '목록', '캘린더', '타임라인', '차트', '양식', '그룹표']) {
    await page.locator('.db-tab').filter({ hasText: new RegExp('^\\S*\\s*' + v + '$') }).first().click(); await w8(250)
    ok(await J(`document.querySelector('.db-tab.on').textContent`).then((x) => x.includes(v)), 'view mode: switch to ' + v)
  }
  await still('view switching')
  // 그룹표: 접기, 검색
  await page.locator('.db-grp .db-gh .tg').first().click(); await w8(120); ok(await J(`!!document.querySelector('.db-grp.folded')`), 'view mode: group fold on screen'); await still('group fold')
  await page.locator('.db-sbox').click(); await page.locator('.db-search').fill('자식'); await w8(200); ok(await J(`document.querySelectorAll('.db-tr[data-row]').length`) <= 3, 'view mode: search filters', await J(`document.querySelectorAll('.db-tr[data-row]').length`)); await still('search')
  await page.locator('.db-search').fill(''); await w8(150)
  await page.locator('.db-tab').filter({ hasText: /표$/ }).first().click(); await w8(200)
  await page.locator('.db-tr[data-row="r1"] .db-sub-tg').click(); await w8(120); ok(await J(`document.querySelectorAll('.db-tr[data-row="r2"]').length`) === 0, 'view mode: sub toggle on screen'); await still('sub toggle')
  await page.locator('.db-tr[data-row="r1"] [data-prop="ck"]').click(); await w8(100); await page.locator('.db-tr[data-row="r1"] [data-prop="num"]').click(); await w8(100)
  ok(!(await J(`!!document.querySelector('.db-cell-input')`)), 'view mode: no cell editor'); await still('cell clicks')
  await page.locator('.db-tr[data-row="r1"] .db-btn').scrollIntoViewIfNeeded(); await page.locator('.db-tr[data-row="r1"] .db-btn').click(); await w8(150); await still('button property')
  await page.keyboard.press('Delete'); await still('Delete key')
  await page.locator('.db-more').click(); await w8(120); ok(await J(`!!document.querySelector('.dbpop') && !document.querySelector('.dbpop .vname')`), 'view mode: settings has no edit'); await closeAll()
  // 타임라인: 단위, 막대 끌기 시도
  await page.locator('.db-tab').filter({ hasText: '타임라인' }).first().click(); await w8(400)
  await page.locator('.tl-unit[data-unit="month"]').click(); await w8(300); ok(await J(`document.querySelector('.tl-unit.on').dataset.unit`) === 'month', 'view mode: timeline unit on screen'); await still('timeline unit')
  await page.locator('.tl-unit[data-unit="day"]').click(); await w8(300)
  await E(`document.querySelector('.tl-barx[data-row="r4"]').scrollIntoView({ inline: 'center', block: 'nearest' })`); await w8(200)
  c = await t.center('.tl-barx[data-row="r4"]'); await t.drag(c, { x: c.x + 80, y: c.y }); await still('timeline bar drag attempt')
  ok(await J(`!document.querySelector('.tl-dot')`), 'view mode: no dependency dots')
  if (await J('!!PEEK')) { await E('closePeek()'); await w8(150) }
  // 보드 카드 끌기 시도, 캘린더 이동
  await page.locator('.db-tab').filter({ hasText: '보드' }).first().click(); await w8(250)
  c = await t.center('.db-card[data-row="r2"]'); const cc = await t.center('.db-col[data-col="o1"]'); await t.drag({ x: c.x, y: c.b.y + 10 }, cc); await still('board drag attempt')
  if (await J('!!PEEK')) { await E('closePeek()'); await w8(150) }
  await page.locator('.db-tab').filter({ hasText: '캘린더' }).first().click(); await w8(250)
  await page.locator('.db-cal-h button[title="다음 달"]').click(); await w8(150); await still('calendar nav')
  // 양식: 입력은 되지만 제출 불가
  await page.locator('.db-tab').filter({ hasText: '양식' }).first().click(); await w8(250)
  if (await page.locator('.fm-again').count()) { await page.locator('.fm-again').click(); await w8(150) }
  await page.locator('.fm-field[data-prop="title"] input').fill('읽기 모드'); await w8(50)
  ok(await J(`document.querySelector('.fm-submit').disabled`), 'view mode: submit disabled'); await page.locator('.fm-field[data-prop="title"] input').press('Enter'); await w8(100); await still('form typing + Enter')
  // 행 열기(옆 창) → 닫기
  await page.locator('.db-tab').filter({ hasText: /표$/ }).first().click(); await w8(200)
  await page.locator('.db-tr[data-row="r4"] .db-td.title').click(); await w8(300); ok(await J('!!PEEK'), 'view mode: row opens in peek')
  await page.locator('.peek .db-props [data-prop="ck"]').click(); await w8(100)
  await page.keyboard.press('Escape'); await w8(200); await still('peek open/close')
  ok(await J(`offidia.status().dirty`) === await J(`S.rev !== S.savedRev`), 'status consistent')
  await t.done()
})()
