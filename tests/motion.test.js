// 움직임(liquid-glass를 따른 재질과 모션): 다른 조작 테스트는 움직임 줄이기로 돌므로, 여기서 켠 채로 확인한다.
// 유리 재질 · 팝업 등장(기준점, 항목 차례) · 닫힌 사본으로 사라지기 · 대화상자 · 알림 · 페이지 이동 · 사이드바 표시 이동 ·
// 보기 탭 밑줄 · 토글 펼치기 · 자리 옮김(블록 · 행 · 트리) · 사이드바 열고 닫기 · 옆 창 닫기 · 할 일 체크 · 단추 이름 글자 ·
// 테마 원형 전환, 그리고 움직임 줄이기에서는 건너뛰는지.
const H = require('./lib/harness'), { chromium, ok, eq } = H
H.prep({ 'motion.html': 'full' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DOC = {
  format: 'offidia/notes', version: 1, title: '움직임', home: 'a',
  pages: [
    { id: 'a', title: '첫 페이지', parent: null, fav: 1, blocks: [
      { id: 'tg', type: 'toggle', html: '토글' }, { id: 'tg1', type: 'p', html: '안 1', indent: 1 }, { id: 'tg2', type: 'p', html: '안 2', indent: 1 },
      { id: 'td', type: 'todo', html: '할 일' },
      { id: 'dbb', type: 'database', db: 'db1' }] },
    { id: 'b', title: '둘째 페이지', parent: null, blocks: [{ id: 'bp', type: 'p', html: '둘째' }] },
    { id: 'a1', title: '하위 페이지', parent: 'a', blocks: [] },
    { id: 'a2', title: '손자 페이지', parent: 'a1', blocks: [] },
    { id: 'db1', title: '표', parent: 'a', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'ck', name: '끝', type: 'checkbox' }],
      views: [{ id: 'v1', name: '표', type: 'table' }, { id: 'v2', name: '목록', type: 'list' }, { id: 'v3', name: '차트', type: 'chart' }] } },
    { id: 'r1', title: '행', parent: 'db1', props: {}, blocks: [] },
  ],
}
// 열 맞춤(경계 더블클릭)용: 긴 글이 든 단순 표와 짧은 제목의 데이터베이스 표
const COLS = { format: 'offidia/notes', version: 1, title: '열', home: 'c', pages: [
  { id: 'c', title: '열', parent: null, blocks: [{ id: 'ct', type: 'table', rows: [['짧음', 'x'], ['이 칸에는 꽤 긴 글이 들어 있어서 기본 너비로는 여러 줄로 접힌다', 'y']] }, { id: 'cd', type: 'database', db: 'cdb' }] },
  { id: 'cdb', title: '표', parent: 'c', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [{ id: 'cv', name: '표', type: 'table' }] } },
  { id: 'cr', title: '행', parent: 'cdb', props: {}, blocks: [] },
] }
/** 요소마다 너비를 움직이는 애니메이션의 [처음, 끝] 너비 */
const widthAnims = (ev, sel) => ev((s) => Array.from(document.querySelectorAll(s), (el) => el.getAnimations().filter((a) => a.effect && a.effect.getKeyframes().some((k) => k.width)).map((a) => a.effect.getKeyframes().map((k) => k.width))), sel)

;(async () => {
  const browser = await chromium.launch()
  const run = async (motion) => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, reducedMotion: motion, colorScheme: 'light' })
    await ctx.addInitScript(H.noPicker)
    const page = await ctx.newPage()
    const errs = H.watchErrors(page)
    await page.goto(H.url('motion.html'))
    await page.waitForFunction(() => !!window.offidia)
    await page.evaluate(() => window.offidia.setMode('edit'))
    await page.evaluate((d) => { window.offidia.loadDoc(d); location.hash = '#p/a' }, DOC)
    await sleep(500)
    return { ctx, page, errs, ev: (f, a) => page.evaluate(f, a) }
  }
  const ghosts = (ev) => ev(() => document.querySelectorAll('.mo-ghost').length)

  // ================= 움직임 켬 =================
  let { ctx, page, errs, ev } = await run('no-preference')
  // --- 메뉴: 유리 재질, 기준점, 등장, 항목 차례
  await page.click('button[title="더 보기"]')
  const m = await ev(() => {
    const el = document.querySelector('.menu'), cs = getComputedStyle(el)
    return { blur: cs.backdropFilter, radius: cs.borderRadius, anims: cs.animationName.split(', '), stagger: el.classList.contains('mo-in'),
      items: [...el.querySelectorAll(':scope > .item')].slice(0, 3).map((i) => i.getAnimations().length), ox: el.style.getPropertyValue('--mo-ox'), oy: el.style.getPropertyValue('--mo-oy') }
  })
  ok(/blur\(16px\)/.test(m.blur) && /saturate\(1\.5\)/.test(m.blur), '메뉴: 유리(서리 16px · 채도 1.5)', m.blur)
  eq('메뉴: 둥근 모서리 12px', m.radius, '12px')
  ok(m.anims.includes('mo-pop') && m.anims.includes('mo-fade'), '메뉴: 스프링으로 부풀며 나타남', m.anims)
  ok(m.stagger && m.items.every((n) => n > 0), '메뉴: 항목이 차례로', m)
  ok(m.ox && m.oy === '0px', '메뉴: 연 단추 쪽이 기준점(아래로 열림 → 위쪽)', m)
  await page.keyboard.press('Escape')
  ok(await ev(() => !document.querySelector('.menu')), '닫으면 메뉴는 곧바로 문서에서 빠진다')
  eq('닫힌 사본이 잠깐 남아 사라진다', await ghosts(ev), 1)
  ok(await ev(() => { const g = document.querySelector('.mo-ghost'); return g.inert && getComputedStyle(g).pointerEvents === 'none' }), '사본은 누를 수 없다(inert)')
  await sleep(450)
  eq('사본은 곧 걷힌다', await ghosts(ev), 0)
  // 메뉴에서 다른 메뉴로 갈아 끼우면(항목이 다음 메뉴를 연다) 사본을 만들지 않는다
  await page.click('button[title="더 보기"]')
  await page.click('.menu .item:has-text("페이지 사용자 지정")')
  await sleep(30)
  ok(await ev(() => !!document.querySelector('.menu')) && await ghosts(ev) === 0, '메뉴 갈아 끼우기: 사본 없이 바뀐다')
  await page.keyboard.press('Escape'); await sleep(450)
  // 펼친 메뉴의 여는 단추를 다시 누르면 닫히기만 한다(다시 열리며 펼침 움직임을 되풀이하지 않는다)
  await page.click('button[title="더 보기"]')
  await page.click('button[title="더 보기"]')
  await sleep(30)
  ok(await ev(() => !document.querySelector('.menu')) && await ghosts(ev) === 1, '여는 단추를 다시 누르면 닫히고 사본 하나로 사라진다')
  await sleep(450)

  await page.click('.db-tab[data-view="v3"]')
  ok(await ev(() => document.querySelector('.db-body').getAnimations().length > 0), '행이 없는 차트 보기: 본문이 부드럽게 나타난다')
  await page.click('.db-tab[data-view="v1"]')
  ok(await ev(() => document.querySelector('.db-tr[data-row="r1"]').getAnimations().length > 0), '차트에서 표로 돌아오면 행이 떠오른다')
  await sleep(450)

  // --- 대화상자: 어두워지는 바탕 + 92%에서 떠오름, 닫으면 가라앉으며 사라짐
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("가져오기")')
  await page.waitForSelector('.modal')
  const d = await ev(() => ({ back: document.querySelector('.modal-back').getAnimations().map((a) => a.animationName), pane: document.querySelector('.modal').getAnimations().map((a) => a.animationName), bg: getComputedStyle(document.querySelector('.modal-back')).backgroundColor }))
  ok(d.back.includes('mo-fade') && d.pane.includes('mo-rise'), '대화상자: 바탕이 어두워지고 창이 떠오른다', d)
  eq('대화상자: 바탕은 30% 검정', d.bg, 'rgba(0, 0, 0, 0.3)')
  await page.click('.modal .acts button:not(.primary)')
  ok(await ev(() => !document.querySelector('.modal-back')), '대화상자: 닫으면 곧바로 빠진다')
  ok(await ev(() => document.querySelectorAll('.mo-ghost').length === 1), '대화상자: 사본으로 가라앉으며 사라진다')
  await sleep(450)
  eq('대화상자 사본도 걷힌다', await ghosts(ev), 0)

  // --- 페이지 이동: 페이지가 떠오르고, 사이드바 표시가 미끄러져 온다
  await page.click('.tree .tnode[data-id="b"]')
  const nav = await ev(() => ({ page: document.querySelector('.scroller .page').getAnimations().length, lens: document.getAnimations().filter((a) => a.effect && a.effect.pseudoElement === '::before' && a.effect.target.matches('.tnode.on')).length }))
  ok(nav.page > 0, '페이지 이동: 페이지가 아래에서 떠오른다')
  ok(nav.lens > 0, '페이지 이동: 사이드바의 지금 페이지 표시가 미끄러져 온다')
  await sleep(450)
  await page.click('.tree .tnode[data-id="a"]')
  await sleep(450)

  // --- 보기 탭: 밑줄이 이전 탭에서 온다
  await page.click('.db .db-tab:has-text("목록")')
  ok(await ev(() => document.getAnimations().some((a) => a.effect && a.effect.pseudoElement === '::after' && a.effect.target.matches('.db-tab.on'))), '보기 탭: 밑줄이 새 탭으로 이동')
  await sleep(450)

  // --- 토글: 펼치면 안의 블록이 차례로, 표시가 돈다
  await page.click('.blk[data-id="tg"] > .marker')
  await sleep(20)
  const tg = await ev(() => ({ open: document.querySelector('.blk[data-id="tg"]').classList.contains('open'), kids: ['tg1', 'tg2'].map((id) => { const r = document.querySelector(`.blk[data-id="${id}"]`); return r ? r.getAnimations().length : -1 }), marker: document.querySelector('.blk[data-id="tg"] > .marker').getAnimations().length }))
  ok(tg.open && tg.kids.every((n) => n > 0) && tg.marker > 0, '토글: 펼치면 안의 블록이 나타나고 표시가 돈다', tg)
  ok(await ev(() => document.querySelector('.blk[data-id="td"]').getAnimations().length > 0), '토글: 아래 블록은 미끄러져 내려간다')
  await sleep(450)

  // --- 자리 옮김: 블록을 더하면 새 블록은 떠오르고 아래 블록은 미끄러진다(안의 행은 블록과 함께 움직인다)
  const KNOWN = ['tg', 'tg1', 'tg2', 'td', 'dbb']
  const fadesIn = (el) => el.getAnimations().some((a) => a.effect && a.effect.getKeyframes().some((k) => String(k.opacity) === '0'))
  const slides = (el) => el.getAnimations().some((a) => a.effect && a.effect.getKeyframes().some((k) => /px/.test(k.translate || '')))
  await page.click('.blk[data-id="td"] .txt'); await page.keyboard.press('End'); await page.keyboard.press('Enter')
  await sleep(20)
  const fl = await ev(([known, fi, sl]) => {
    const fadesIn = eval(fi), slides = eval(sl)
    const nb = Array.from(document.querySelectorAll('.blk[data-id]')).find((b) => !known.includes(b.dataset.id))
    const db = document.querySelector('.blk[data-id="dbb"]'), row = db.querySelector('.db-li, .db-tr')
    return { fresh: !!nb && fadesIn(nb), below: slides(db), rowAlone: !!row && row.getAnimations().length > 0, above: document.querySelector('.blk[data-id="tg"]').getAnimations().length }
  }, [KNOWN, fadesIn.toString(), slides.toString()])
  ok(fl.fresh && fl.below && !fl.rowAlone && fl.above === 0, '블록 추가: 새 블록은 떠오르고 아래 블록만 미끄러진다', fl)
  await sleep(450)
  // 보기를 바꾸면 새 보기의 행이 떠오른다
  await page.click('.db .db-tab:has-text("표")')
  await sleep(20)
  ok(await ev(() => { const r = document.querySelector('.db-tr[data-row="r1"]'); return !!r && r.getAnimations().length > 0 }), '보기 바꾸기: 새 보기의 행이 떠오른다')
  await sleep(450)

  // --- 사이드바 트리: 펼치거나 접으면 아래 줄이 미끄러진다
  async function treeFold(root, control, { closing = false, next = '' } = {}) {
    if (next) await page.locator(next).waitFor()
    const oldTop = next ? await page.locator(next).evaluate((el) => el.getBoundingClientRect().top) : null
    await page.click(control)
    const state = await ev(({ root, next }) => {
      const branch = document.querySelector(root + ' .mo-tree-branch')
      const animation = branch?.getAnimations()[0]
      if (!animation) return null
      animation.currentTime = 0
      const firstTop = next ? document.querySelector(next).getBoundingClientRect().top : null
      return { firstTop, inert: branch.inert, rows: branch.children.length, frames: animation.effect.getKeyframes().map((k) => k.height) }
    }, { root, next })
    ok(state && state.rows > 0 && state.inert === closing && state.frames[closing ? 1 : 0] === '0px', '사이드바: 하위 목록의 높이가 움직인다', { control, state })
    if (next) ok(state && Math.abs(state.firstTop - oldTop) < 1, '사이드바: 뒤따르는 줄의 시작 위치가 튀지 않는다', { control, oldTop, state })
    await page.waitForSelector(root + ' .mo-tree-branch', { state: 'detached' })
  }
  const rootToggle = '.tree [data-id="a"] .tw'
  const nextRoot = '.tree [data-id="b"]'
  if (!(await page.locator(rootToggle).evaluate((el) => el.classList.contains('open')))) await treeFold('.tree', rootToggle, { next: nextRoot })
  await treeFold('.tree', '.tree [data-id="a1"] .tw')
  await treeFold('.tree', '.tree [data-id="a1"] .tw', { closing: true })
  await treeFold('.tree', rootToggle, { closing: true, next: nextRoot })
  ok(!(await page.$('.tree [data-id="a1"]')), '최상위 페이지를 접으면 하위 페이지가 목록에서 빠진다')
  const reversal = await ev((selector) => {
    const toggle = () => document.querySelector(selector).click()
    const branch = () => document.querySelector('.tree .mo-tree-branch')
    toggle()
    branch().getAnimations()[0].currentTime = 100
    const height = branch().getBoundingClientRect().height
    toggle()
    const closing = branch().getAnimations()[0]
    closing.currentTime = 0
    return { height, reversed: branch().getBoundingClientRect().height, inert: branch().inert }
  }, rootToggle)
  ok(reversal.inert && Math.abs(reversal.height - reversal.reversed) < 1, '사이드바: 전환 중에 닫아도 현재 높이에서 이어진다', reversal)
  await page.waitForSelector('.tree .mo-tree-branch', { state: 'detached' })
  const favToggle = '.side-top [data-id="a"][data-fav] .tw'
  await treeFold('.side-top', favToggle)
  await treeFold('.side-top', favToggle, { closing: true })
  await treeFold('.side-top', '.side-top .side-label:first-child', { closing: true })
  await treeFold('.side-top', '.side-top .side-label:first-child')
  const recentToggle = '.side-top .side-label:has-text("최근")'
  await treeFold('.side-top', recentToggle, { closing: true })
  await treeFold('.side-top', recentToggle)
  // 페이지 구획: 머리를 누르면 트리 전체가 접히고 펴진다
  const pagesSec = '.side-sec[data-sec="pages"]', pagesToggle = '.side-label[data-sec="pages"]'
  await treeFold(pagesSec, pagesToggle, { closing: true })
  ok(!(await page.$(pagesSec + ' .tree')), '페이지 구획을 접으면 트리가 빠진다')
  await treeFold(pagesSec, pagesToggle)
  ok(!!(await page.$(pagesSec + ' > .tree .tnode[data-id="a"]')), '페이지 구획을 펴면 트리가 제자리에 돌아온다')

  // --- 사이드바 닫고 열기: 사이드바가 미끄러지고, 본문은 남은 너비를 따라 이어서 움직인다
  // (가운데 정렬 본문은 사이드바 너비의 절반만 움직인다 — 첫 프레임에 튀면 안 된다)
  const titleX = () => ev(() => Math.round(document.querySelector('.scroller .page .page-title').getBoundingClientRect().left))
  const sideNow = () => ev(() => new Promise((r) => requestAnimationFrame(() => { const sb = document.querySelector('.sidebar'); r({ hidden: document.body.classList.contains('side-hidden'), drawn: getComputedStyle(sb).display !== 'none', anims: sb.getAnimations().length, x: Math.round(document.querySelector('.scroller .page .page-title').getBoundingClientRect().left) }) })))
  const L0 = await titleX()
  await page.click('.tb-btn[title^="사이드바"]')
  const sh = await sideNow()
  await sleep(500)
  const L1 = await titleX()
  ok(sh.hidden && sh.drawn && sh.anims > 0, '사이드바 닫기: 숨긴 상태로 바뀌고, 다 나갈 때까지 그려 둔 채 미끄러진다', sh)
  ok(Math.abs(L1 - L0) > 20 && Math.abs(sh.x - L0) < Math.abs(L1 - L0) * 0.5, '사이드바 닫기: 가운데 정렬 본문이 튀지 않고 이어서 움직인다', { L0, first: sh.x, L1 })
  ok(await ev(() => { const sb = document.querySelector('.sidebar'); return getComputedStyle(sb).display === 'none' && !sb.classList.contains('mo-side-leaving') }), '사이드바 닫기: 다 나가면 숨긴다')
  eq('사이드바: 사본을 만들지 않는다', await ghosts(ev), 0)
  await page.click('.tb-btn[title^="사이드바"]')
  const so = await sideNow()
  await sleep(500)
  const L2 = await titleX()
  ok(!so.hidden && so.anims > 0, '사이드바 열기: 사이드바가 미끄러져 들어온다', so)
  ok(Math.abs(L2 - L0) <= 1 && Math.abs(so.x - L1) < Math.abs(L2 - L1) * 0.5, '사이드바 열기: 본문이 튀지 않고 제자리로 돌아온다', { L1, first: so.x, L2 })

  // --- 옆 창: 닫으면 그 자리에서 사본이 사라진다
  await page.hover('.db-tr[data-row="r1"] .db-td.title')
  await page.click('.db-tr[data-row="r1"] .db-open')
  await sleep(450)
  ok(await page.$('.peek.side'), '옆 창 열림')
  await page.click('.peek-bar button[title^="닫기"]')
  await sleep(20)
  ok(!(await page.$('.peek')) && await ghosts(ev) === 1, '옆 창 닫기: 사본으로 사라진다')
  ok(await ev(() => document.querySelector('.scroller .page').getAnimations().length === 0), '옆 창 닫기: 뒤 페이지는 다시 떠오르지 않는다')
  await sleep(450)
  eq('옆 창 사본은 끝나면 걷힌다', await ghosts(ev), 0)

  // --- 할 일: 상자가 튀어 오른다
  await page.click('.blk[data-id="td"] .marker input')
  ok(await ev(() => { const b = document.querySelector('.blk[data-id="td"] .marker input'); return b.checked && b.getAnimations().length > 0 }), '할 일: 체크하면 상자가 튄다')
  await sleep(600)

  // --- 편집 단추: 이름이 바뀌면 글자 하나씩
  await page.click('.mode-btn')
  const lb = await ev(() => ({ text: document.querySelector('.mode-btn').textContent, chars: document.querySelectorAll('.mode-btn .mo-ch').length }))
  ok(lb.text === '✏️ 편집' && lb.chars === 4, '단추 이름: 글자 하나씩(이모지는 한 글자로)', lb)
  await page.evaluate(() => window.offidia.setMode('edit'))
  await sleep(300)
  await page.keyboard.press('Control+j')
  await page.waitForSelector('.ai-panel')
  await sleep(550)
  await page.click('.ai-ib[title="오른쪽에 고정"]')
  ok(await ev(() => document.querySelector('.ai-panel').getAnimations().some((a) => a.id === 'mo-drawer-space')), 'AI 고정 창: 본문이 창과 함께 좁아진다')
  await sleep(450)
  await page.keyboard.press('Escape')
  ok(await ev(() => !document.querySelector('.ai-panel') && document.querySelector('.mo-ai-exit')?.inert && document.querySelector('.main').getAnimations().some((a) => a.id === 'mo-drawer-space')), 'AI 고정 창 닫기: 사본이 사라지면서 본문이 넓어진다')
  await sleep(450)

  // --- 페이지 머리: 단추 줄은 제목 근처에 올렸을 때만 차례로 떠오르고, 커버 · 아이콘 · 댓글 칸 · 백링크가 생기고 사라질 때 움직인다
  const HD = { format: 'offidia/notes', version: 1, title: '머리', home: 'h', pages: [
    { id: 'h', title: '머리', parent: null, blocks: [{ id: 'h1', type: 'p', html: '본문' }] },
    { id: 'k', title: '링크', parent: null, blocks: [{ id: 'k1', type: 'p', html: '<a href="#p/h" data-page="h">머리</a>' }] }] }
  await ev((d) => { window.offidia.loadDoc(d); location.hash = '#p/h' }, HD)
  await sleep(500)
  await page.mouse.move(1250, 850); await sleep(250)
  const tl = () => ev(() => [...document.querySelectorAll('.page-tools button')].map((b) => ({ op: getComputedStyle(b).opacity, delay: getComputedStyle(b).transitionDelay.split(', ')[0] })))
  ok((await tl()).every((b) => b.op === '0'), '머리: 단추 줄은 평소 숨김')
  await page.hover('.page-title'); await sleep(30)
  const hv = await tl()
  ok(hv.length === 4 && hv[0].delay === '0s' && hv[1].delay === '0.035s' && hv[3].delay === '0.105s', '머리: 올리면 왼쪽부터 차례로', hv)
  await sleep(400)
  await page.click('.page-tools button:has-text("커버 추가")'); await sleep(20)
  const cv = await ev(() => ({ cover: document.querySelector('.page-cover').getAnimations().map((a) => Object.keys(a.effect.getKeyframes()[0]).join()),
    title: document.querySelector('.page-title').getAnimations().length, blocks: document.querySelector('.page > .blocks').getAnimations().length,
    blink: [...document.querySelectorAll('.page-tools button')].some((b) => b.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === 'opacity')) }))
  ok(cv.cover.some((k) => k.includes('height')) && cv.title > 0 && cv.blocks > 0, '커버 추가: 커버가 펼쳐지고 제목 · 본문이 따라 미끄러진다', cv)
  ok(!cv.blink, '머리: 다시 그려도 단추 줄이 깜빡이지 않는다', cv)
  await sleep(600)
  await page.hover('.page-title'); await sleep(250)
  await page.click('.page-tools button:has-text("아이콘 추가")')
  await page.click('.menu.epick .ep-body button >> nth=0'); await sleep(20)
  ok(await ev(() => document.querySelector('.page-icon').getAnimations().some((a) => a.effect.getKeyframes()[0].scale)), '아이콘 추가: 튀어 오른다')
  await sleep(600)
  await page.hover('.page-title'); await sleep(250)
  await page.click('.page-tools button:has-text("댓글 추가")'); await sleep(20)
  ok(await ev(() => { const c = document.querySelector('.cm-page > .cm-compose'); return !!c && c.getAnimations().length > 0 && document.querySelector('.page > .blocks').getAnimations().length > 0 }), '댓글 추가: 칸이 떠오르고 본문이 내려간다')
  await sleep(400)
  await page.click('.blk[data-id="h1"] .txt')
  const closingComment = await page.waitForFunction(() => !document.querySelector('.cm-page') && document.querySelectorAll('.mo-ghost').length === 1 && document.querySelector('.page > .blocks').getAnimations().length > 0,
    null, { timeout: 300 }).then(() => true, () => false)
  ok(closingComment, '댓글 칸 닫기: 사본으로 사라지고 본문이 올라온다', closingComment ? undefined : await ev(() => ({
    open: !!document.querySelector('.cm-page'), ghosts: document.querySelectorAll('.mo-ghost').length, animations: document.querySelector('.page > .blocks').getAnimations().length,
  })))
  await sleep(600)
  await page.hover('.page-title'); await sleep(250)
  await page.click('.page-tools .bl-tool'); await sleep(20)
  const blx = await ev(() => ({ btn: document.querySelector('.backlinks .bl-toggle').getAnimations().some((a) => !!a.effect.getKeyframes()[0].translate),
    tw: document.querySelector('.backlinks .bl-tw').getAnimations().length, items: document.querySelector('.backlinks .bl').getAnimations().map((a) => a.animationName) }))
  ok(blx.btn && blx.tw > 0 && blx.items.includes('mo-item'), '백링크 펼침: 단추가 목록 머리로 내려가고, 표시가 돌고, 항목이 떠오른다', blx)
  await sleep(500)
  await page.click('.backlinks .bl-toggle'); await sleep(20)
  ok(await ev(() => !document.querySelector('.backlinks') && document.querySelectorAll('.mo-ghost').length === 1 && document.querySelector('.page-tools .bl-tool').getAnimations().length > 0), '백링크 접음: 목록은 사본으로 사라지고 단추는 줄로 돌아간다')
  await sleep(600)
  await page.hover('figure.page-cover'); await sleep(200)
  await page.click('.cover-tools button:has-text("제거")'); await sleep(30)
  ok(await ev(() => { const c = document.querySelector('.page-cover'); return !c.hidden && c.getAnimations().length > 0 }), '커버 제거: 접히는 동안은 그려 둔다')
  await sleep(600)
  ok(await ev(() => document.querySelector('.page-cover').hidden), '커버 제거: 다 접힌 뒤 숨김')

  // --- 열 경계 더블클릭 맞춤: 다시 그린 뒤 그 열의 칸들이 이전 너비에서 새 너비로 늘거나 준다
  await ev((d) => { window.offidia.loadDoc(d); location.hash = '#p/c' }, COLS)
  await sleep(500)
  {
    const rz = await (await page.$('.db-th[data-prop="title"] .rz')).boundingBox()
    await page.mouse.dblclick(rz.x + 4, rz.y + 10); await sleep(20)
    const a = await widthAnims(ev, '.db[data-db="cdb"] :is(.db-th, .db-td)[data-prop="title"]')
    ok(a.length === 2 && a.every((x) => x.length === 1 && x[0][0] === '260px' && parseFloat(x[0][1]) < 260), '열 맞춤(데이터베이스 표): 머리글과 칸이 260px에서 함께 준다', a)
    await sleep(400)
    const c = await (await page.$('.blk[data-id="ct"] .tbl tr:first-child > :first-child')).boundingBox()
    await page.mouse.move(c.x + c.width / 2, c.y + 5); await page.mouse.move(c.x + c.width - 1, c.y + 5)
    const tz = await (await page.$('.tbl-rz')).boundingBox()
    await page.mouse.dblclick(tz.x + tz.width / 2, tz.y + 10); await sleep(20)
    const t = await widthAnims(ev, '.blk[data-id="ct"] .tbl tr > :first-child')
    const k = await ev(() => document.querySelector('.blk[data-id="ct"] .tbl td').getAnimations().map((x) => x.effect.getKeyframes()[1]).find((f) => f.width))
    ok(t.length === 2 && t.every((x) => x.length === 1 && parseFloat(x[0][0]) < parseFloat(x[0][1])) && k && k.minWidth === k.width && k.maxWidth === k.width, '열 맞춤(단순 표): 그 열의 칸이 함께(최소 · 최대 너비도) 넓어진다', { t, k })
    // 아래 블록은 자리 옮김(미끄러짐) 없이 낮아지는 표를 따라 올라온다 — 겹치면 먼저 내려갔다 올라온다
    ok(await ev(() => document.querySelector('.blk[data-id="cd"]').getAnimations().length === 0), '열 맞춤: 아래 블록은 따로 미끄러지지 않고 표를 따라온다')
    await sleep(400)
  }
  await ev((d) => { window.offidia.loadDoc(d); location.hash = '#p/a' }, DOC)
  await sleep(500)

  // --- 테마: 원형 전환, 알림은 튀어 나오고 사라질 때 흐려진다
  await page.mouse.move(600, 300)
  await page.keyboard.press('Control+Shift+L')
  await sleep(60)
  ok(await ev(() => document.documentElement.classList.contains('mo-turn')), '테마: 원으로 번지는 전환 중')
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(25, 25, 25)', null, { timeout: 3000 })
  // 전환은 0.6초. 여럿을 함께 돌려 느릴 때도 있으니 고정 시간 대신 끝나기를 기다린다(끝나지 않으면 3초 뒤 실패)
  await page.waitForFunction(() => !document.documentElement.classList.contains('mo-turn'), null, { timeout: 3000 }).catch(() => {})
  ok(await ev(() => !document.documentElement.classList.contains('mo-turn')), '테마: 전환이 끝나면 표시를 지운다', await ev(() => document.getAnimations().map((a) => (a.effect && a.effect.pseudoElement) || a.animationName || 'waapi:' + (a.effect && a.effect.target && a.effect.target.className))))
  const t = await ev(() => { const el = document.querySelector('.toast'); return { shown: !el.hidden, anims: el.getAnimations().map((a) => a.animationName), bg: getComputedStyle(el).backgroundColor } })
  ok(t.shown && /rgba\(37, 37, 37, 0\.9\)/.test(t.bg), '알림: 어두운 테마의 유리', t)
  await page.waitForFunction(() => document.querySelector('.toast').classList.contains('mo-leaving'), null, { timeout: 3000 })
  ok(true, '알림: 사라질 때 흐려지며 커진다(mo-leaving)')
  await page.waitForFunction(() => document.querySelector('.toast').hidden, null, { timeout: 1000 })
  ok(await ev(() => !document.querySelector('.toast').classList.contains('mo-leaving')), '알림: 다 사라진 뒤 숨김')
  // 사본도 어두운 테마로 그린다(테마가 바뀌면 시트를 다시 만든다)
  await page.click('button[title="더 보기"]')
  await page.keyboard.press('Escape')
  ok(await ev(() => document.querySelectorAll('.mo-ghost').length === 1), '어두운 테마에서도 사본')
  await sleep(450)
  ok(errs.length === 0, '움직임 켬: 페이지 오류 없음', errs)
  await ctx.close()

  // ================= 움직임 줄이기 =================
  ;({ ctx, page, errs, ev } = await run('reduce'))
  await page.keyboard.press('Control+j')
  await page.waitForSelector('.ai-panel')
  await page.keyboard.press('Escape')
  ok(await ev(() => !document.querySelector('.ai-panel') && !document.querySelector('.mo-ghost')), '움직임 줄이기: AI 채팅은 사본 없이 닫힌다')
  await page.click('button[title="더 보기"]')
  const r = await ev(() => { const el = document.querySelector('.menu'); return { anims: el.getAnimations().map((a) => a.animationName), stagger: el.classList.contains('mo-in') } })
  ok(r.anims.length === 1 && r.anims[0] === 'mo-fade' && !r.stagger, '움직임 줄이기: 메뉴는 투명도만', r)
  await page.keyboard.press('Escape')
  eq('움직임 줄이기: 사본 없이 바로 닫힘', await ghosts(ev), 0)
  await page.click('.tree .tnode[data-id="b"]')
  ok(await ev(() => document.querySelector('.scroller .page').getAnimations().length === 0 && !document.getAnimations().some((a) => a.effect && a.effect.pseudoElement)), '움직임 줄이기: 페이지 이동은 그대로')
  await page.click('.tree .tnode[data-id="a"]')
  await sleep(100)
  await page.click('.blk[data-id="td"] .txt'); await page.keyboard.press('End'); await page.keyboard.press('Enter')
  await page.click('.tree .tnode[data-id="a"] .tw')
  await page.click('.tb-btn[title^="사이드바"]')
  const rd = await ev(() => ({ blocks: document.querySelectorAll('.blk[data-id]').length, hidden: document.body.classList.contains('side-hidden'), waapi: document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)).map((a) => a.effect && a.effect.target && a.effect.target.className), ghost: !!document.querySelector('.mo-ghost') }))
  ok(rd.blocks === 4 && rd.hidden && rd.waapi.length === 0 && !rd.ghost, '움직임 줄이기: 블록 추가 · 트리 · 사이드바는 바로 바뀐다', rd)
  await page.click('.tb-btn[title^="사이드바"]')
  await page.keyboard.press('Control+Shift+L')
  ok(await ev(() => !document.documentElement.classList.contains('mo-turn') && getComputedStyle(document.body).backgroundColor === 'rgb(25, 25, 25)'), '움직임 줄이기: 테마는 곧바로')
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("커버 추가")')
  ok(await ev(() => !document.querySelector('.page-cover').hidden && document.querySelector('.page-cover').getAnimations().length === 0 && document.querySelector('.page-title').getAnimations().length === 0), '움직임 줄이기: 커버는 곧바로 생긴다')
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("댓글 추가")')
  await page.click('.blk[data-id="tg"] .txt'); await sleep(50)
  ok(await ev(() => !document.querySelector('.cm-page') && !document.querySelector('.mo-ghost')), '움직임 줄이기: 댓글 칸은 사본 없이 닫힌다')
  await ev((d) => { window.offidia.loadDoc(d); location.hash = '#p/c' }, COLS)
  await sleep(300)
  {
    const rz = await (await page.$('.db-th[data-prop="title"] .rz')).boundingBox()
    await page.mouse.dblclick(rz.x + 4, rz.y + 10); await sleep(20)
    const fit = await ev(() => window.offidia.doc().pages.find((p) => p.id === 'cdb').db.views[0].widths.title)
    const a = await widthAnims(ev, '.db[data-db="cdb"] :is(.db-th, .db-td, .db-tf)')
    ok(fit > 0 && fit < 260 && a.every((x) => !x.length), '움직임 줄이기: 열 맞춤은 너비만 곧바로 바뀐다', { fit, a })
  }
  await page.click('.mode-btn')
  ok(await ev(() => !document.querySelector('.mode-btn .mo-ch')), '움직임 줄이기: 단추 이름은 그냥 바뀜')
  ok(errs.length === 0, '움직임 줄이기: 페이지 오류 없음', errs)
  await ctx.close()
  await browser.close()
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외: ' + (e && e.stack || e)); process.exit(1) })
