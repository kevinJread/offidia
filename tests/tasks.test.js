// 할 일 모음: 사이드바의 "할 일" 단추(라이브러리 아래), 모든 페이지의 할 일을 페이지별로 모아 보기,
// 체크 · 글 고치기 · 지우기 · 새 할 일 · 찾기 · 페이지에서 보기, 동기화 사본은 한 번만, 잠긴 페이지와 보기 모드는 읽기만
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (f, a) => page.evaluate(f, a)
  const app = (src) => page.evaluate((s) => window.__ev(s), src) // 앱 스코프에서 평가
  const rows = () => ev(() => [...document.querySelectorAll('.tasks .task-row')].map((r) => ({ id: r.dataset.id, page: r.dataset.page, t: r.querySelector('.task-txt').textContent, done: r.classList.contains('done') })))
  const groups = () => ev(() => [...document.querySelectorAll('.tasks .tasks-group')].map((g) => g.dataset.page))
  const tabs = () => ev(() => [...document.querySelectorAll('.tasks .lib-tabs button')].map((b) => b.dataset.tab + ':' + b.querySelector('small').textContent + (b.getAttribute('aria-selected') === 'true' ? '*' : '')))
  const blk = (pid, bid) => app(`(() => { const b = pageById(${JSON.stringify(pid)}).blocks.find((x) => x.id === ${JSON.stringify(bid)}); return b ? { html: b.html, checked: !!b.checked } : null })()`)

  // 준비: 페이지 셋(하나는 잠금, 하나는 데이터베이스 행처럼 다른 페이지 아래), 동기화 블록 사본 하나
  await app(`commit(() => {
    const a = newPage('Alpha'); a.id = 'pa'; a.blocks = [
      { id: 'a1', type: 'todo', html: 'Buy <b>milk</b>' },
      { id: 'a2', type: 'todo', html: 'Call Bob', checked: true },
      { id: 'a3', type: 'p', html: 'not a task' },
      { id: 'a4', type: 'todo', html: 'Nested child', indent: 1 },
    ]
    const b = newPage('Beta'); b.id = 'pb'; b.parent = 'pa'; b.blocks = [{ id: 'b1', type: 'todo', html: 'Write report' }]
    const c = newPage('Locked'); c.id = 'pc'; c.locked = true; c.blocks = [{ id: 'c1', type: 'todo', html: 'Frozen task' }]
    S.doc.pages.push(a, b, c)
  })`)
  await app(`commit(() => {
    const a = pageById('pa'), b = pageById('pb')
    a.blocks.push({ id: 's1', type: 'synced', sync: 'S1', orig: true }, { id: 's1k', type: 'todo', html: 'Synced task', indent: 1 })
    b.blocks.push({ id: 's2', type: 'synced', sync: 'S1' })
  })`)
  ok(await app(`pageById('pb').blocks.some((x) => x.id === 's1k@s2')`), '준비: 동기화 사본에 자식이 펼쳐진다')

  // 사이드바 단추: 라이브러리 바로 아래
  eq('사이드바: 라이브러리 다음에 할 일', await ev(() => { const l = document.querySelector('.side-lib'); return l && l.nextElementSibling && l.nextElementSibling.className }), 'side-btn side-tasks')
  await page.click('.side-tasks')
  await page.waitForSelector('.modal.xp.tasks')
  ok(await ev(() => !!document.querySelector('.tasks .xp-head .icn')), '패널: 머리에 아이콘')

  // 열린 할 일 탭: 체크하지 않은 것만, 페이지별(트리 차례), 동기화 사본은 한 번만, 원래 문서의 할 일도 함께
  let r = await rows()
  const mine = r.filter((x) => ['pa', 'pb', 'pc'].includes(x.page))
  eq('열린 할 일: 페이지별 · 문서 차례', mine.map((x) => x.id), ['a1', 'a4', 's1k', 'b1', 'c1'])
  ok(!r.some((x) => x.id.includes('@')), '동기화 사본의 할 일은 세지 않는다')
  ok(!r.some((x) => x.id === 'a2'), '완료된 할 일은 열린 탭에 없다')
  const order = await groups()
  ok(order.indexOf('pa') < order.indexOf('pb') && order.indexOf('pb') < order.indexOf('pc'), '묶음: 트리 차례', order)
  eq('글: 서식은 그대로', await ev(() => document.querySelector('.task-row[data-id="a1"] .task-txt').innerHTML), 'Buy <b>milk</b>')
  const t0 = await tabs()
  ok(t0[0].endsWith('*') && t0[0].startsWith('open:'), '처음엔 열린 탭', t0)

  // 체크: 모델이 바뀌고, 이 탭에 그대로 남아 줄이 그어진다(다시 풀 수 있게)
  const openN = Number(t0[0].split(':')[1].replace('*', ''))
  await page.click('.task-row[data-id="a1"] input[type=checkbox]')
  eq('체크: 모델에 반영', (await blk('pa', 'a1')).checked, true)
  ok((await rows()).find((x) => x.id === 'a1').done, '체크: 줄은 남고 완료 표시')
  eq('체크: 열린 수가 하나 준다', (await tabs())[0], 'open:' + (openN - 1) + '*')
  await page.click('.task-row[data-id="a1"] input[type=checkbox]')
  eq('다시 풀기', (await blk('pa', 'a1')).checked, false)
  await page.click('.task-row[data-id="a1"] input[type=checkbox]')
  // 실행 취소 한 번 = 체크 하나
  await app('undo()')
  eq('실행 취소: 체크 하나가 되돌아간다', (await blk('pa', 'a1')).checked, false)

  // 완료 탭
  await page.click('.tasks .lib-tabs button[data-tab="done"]')
  r = await rows()
  ok(r.some((x) => x.id === 'a2') && !r.some((x) => x.id === 'b1'), '완료 탭: 완료된 것만', r.map((x) => x.id))
  await page.click('.tasks .lib-tabs button[data-tab="open"]')

  // 글 고치기: Enter로 반영, Esc로 되돌림
  await page.click('.task-row[data-id="b1"] .task-txt')
  await page.keyboard.press('End')
  await page.keyboard.type(' today')
  await page.keyboard.press('Enter')
  eq('고치기: Enter로 반영', (await blk('pb', 'b1')).html, 'Write report today')
  ok(await app(`!!pageById('pb').updated`), '고치기: 그 페이지의 수정 시각이 움직인다')
  await page.click('.task-row[data-id="b1"] .task-txt')
  await page.keyboard.type('XYZ')
  await page.keyboard.press('Escape')
  eq('Esc: 고친 글을 버린다', (await blk('pb', 'b1')).html, 'Write report today')
  ok(await ev(() => !!document.querySelector('.modal.xp.tasks')), 'Esc: 글을 고치는 중이면 패널은 닫히지 않는다')
  // 동기화 원본을 고치면 사본에도
  await page.click('.task-row[data-id="s1k"] .task-txt')
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await page.keyboard.press('Enter')
  eq('동기화: 사본에도 반영', await app(`pageById('pb').blocks.find((x) => x.id === 's1k@s2').html`), 'Synced task!')

  // 잠긴 페이지: 읽기만
  ok(await ev(() => { const r = document.querySelector('.task-row[data-id="c1"]'); return r.querySelector('input').disabled && !r.querySelector('.task-txt').isContentEditable && !r.querySelector('.task-del') }), '잠긴 페이지: 체크 · 고치기 · 지우기 없음')
  ok(await ev(() => !document.querySelector('.tasks-group[data-page="pc"] .task-add') && !!document.querySelector('.tasks-group[data-page="pa"] .task-add')), '잠긴 페이지에는 + 단추가 없다')

  // 새 할 일: 그 페이지의 마지막 할 일(과 자식) 아래, 고칠 칸에 커서
  await page.click('.tasks-group[data-page="pb"] .task-add')
  const ids = await app(`pageById('pb').blocks.map((b) => b.type + (b.id.includes('@') ? '@' : ''))`)
  eq('새 할 일: 마지막 할 일 바로 아래', ids.slice(0, 2), ['todo', 'todo'])
  ok(await ev(() => document.activeElement && document.activeElement.classList.contains('task-txt')), '새 할 일: 바로 쓸 수 있다')
  await page.keyboard.type('Fresh one')
  await page.keyboard.press('Enter')
  eq('새 할 일: 글이 들어간다', await app(`pageById('pb').blocks[1].html`), 'Fresh one')

  // 지우기
  await page.hover('.task-row[data-id="a4"]')
  await page.click('.task-row[data-id="a4"] .task-del')
  ok(!(await blk('pa', 'a4')), '지우기: 블록이 사라진다')
  ok(!(await rows()).some((x) => x.id === 'a4'), '지우기: 목록에서도')

  // 찾기: 글과 페이지 제목으로
  await page.fill('.tasks input[type=search]', 'milk')
  eq('찾기: 글', (await rows()).map((x) => x.id), ['a1'])
  await page.fill('.tasks input[type=search]', 'beta')
  eq('찾기: 페이지 제목', (await rows()).map((x) => x.id).sort(), ['b1', (await app(`pageById('pb').blocks[1].id`))].sort())
  await page.fill('.tasks input[type=search]', 'zzzz')
  ok(await ev(() => !!document.querySelector('.tasks .xp-empty')), '찾기: 결과 없음')
  await page.fill('.tasks input[type=search]', '')

  // 페이지에서 보기: 패널을 닫고 그 페이지로 가서 블록을 강조
  await page.hover('.task-row[data-id="b1"]')
  await page.click('.task-row[data-id="b1"] .task-btn[title]')
  await page.waitForTimeout(150)
  ok(await ev(() => !document.querySelector('.modal.xp.tasks')), '페이지에서 보기: 패널이 닫힌다')
  eq('페이지에서 보기: 그 페이지로', await ev(() => decodeURIComponent(location.hash.slice(3))), 'pb')

  // 보기 모드: 읽기만, 알림 줄
  await ev(() => offidia.setMode('view'))
  await page.click('.side-tasks')
  ok(await ev(() => !document.querySelector('.tasks .tasks-ro').hidden), '보기 모드: 알림 줄')
  ok(await ev(() => [...document.querySelectorAll('.tasks .task-row')].every((r) => r.querySelector('input').disabled && !r.querySelector('.task-txt').isContentEditable && !r.querySelector('.task-del'))), '보기 모드: 모두 읽기만')
  ok(await ev(() => !document.querySelector('.tasks .task-add')), '보기 모드: + 단추 없음')
  await page.keyboard.press('Escape')
  ok(await ev(() => !document.querySelector('.modal.xp.tasks')), 'Esc: 패널을 닫는다')

  ok(!errs.length, 'no page errors', errs)
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
