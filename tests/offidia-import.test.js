// offidia 문서에서 가져오기(import-offidia.js): 가져오기 대화상자의 "offidia에서…" → 파일 고르기 → 페이지 나무에서 고르기 → 합치기.
// 고른 페이지와 그 하위(데이터베이스는 행 · 행 템플릿까지)만 들어오고, 겹치는 id는 새로 짓는다. 고르지 않은 페이지를 가리키던 것은 정리한다:
// 멘션 → 글자(지금 문서의 같은 id 페이지로 이어지지 않게), 하위 페이지 줄 · 링크된 보기 → 뺀다, 관계형 → 행 제목을 적은 텍스트(롤업은 뺀다),
// 버튼의 페이지 → 비운다. 페이지 템플릿 · 사용자 이모지는 고르면 함께. 실행 취소 한 번. 스크립트 API(importOffidia)의 only · parent,
// offidia 문서가 아닌 파일, 지금 문서와 같은 문서(복제 안내)도 본다.
const H = require('./lib/harness'), { ok, eq } = H
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const PNG2 = PNG.replace('AAAAB', 'AAAAC'), PNG3 = PNG.replace('AAAAB', 'AAAAD')
// 시작 문서(빈 사본이 여는 것)의 id와 겹치게: 'p-start'(시작하기) · 'p-demo'(블록 둘러보기) · 'p-books'(읽을 책 DB)
const OTHER = { format: 'offidia/notes', version: 1, docId: 'other-doc', title: 'Other Notes', home: 'p-start',
  assets: { 'img-b': PNG, 'img-e': PNG2, 'img-unused': PNG3 },
  emojis: [{ name: 'party', src: 'asset:img-e' }],
  pages: [
    { id: 'p-start', title: 'Alpha', icon: '', parent: null, blocks: [
      { id: 'a1', type: 'p', html: 'to <a href="#p/p-demo" data-page="p-demo">Bee</a> and <a href="#p/p-books" data-page="p-books">Ex</a>' },
      { id: 'a2', type: 'page', page: 'p-demo' },
      { id: 'a3', type: 'page', page: 'p-books' },
      { id: 'a4', type: 'database', db: 'D1' },
      { id: 'a5', type: 'database', db: 'D2' }, // 링크된 보기(원본은 다른 곳)
      { id: 'a6', type: 'button', label: 'Go', actions: [{ type: 'open', page: 'p-books' }, { type: 'open', page: 'p-demo' }] },
    ] },
    { id: 'p-demo', title: 'Bee', icon: '🐝', parent: 'p-start', blocks: [{ id: 'b1', type: 'p', html: 'bee body' }, { id: 'b2', type: 'image', src: 'asset:img-b', caption: '' }] },
    { id: 'p-books', title: 'Ex', icon: '', parent: 'p-start', blocks: [{ id: 'x1', type: 'p', html: 'not wanted' }] },
    { id: 'D1', title: 'Tasks', icon: '', parent: 'p-start', blocks: [], db: { defaultTemplate: 't1', props: [
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'rel', name: 'Link', type: 'relation', db: 'D2', pair: 'back' },
      { id: 'ru', name: 'Linked', type: 'rollup', rel: 'rel', target: 'title', calc: 'count' },
      { id: 'n', name: 'Points', type: 'number' },
    ], views: [{ id: 'v1', name: 'All', type: 'table', filters: [{ prop: 'rel', op: 'contains', value: 's1' }], sorts: [{ prop: 'n', desc: true }] }] } },
    { id: 'r1', title: 'Task one', parent: 'D1', blocks: [], props: { rel: ['s1', 's2'], n: 3 } },
    { id: 'r2', title: 'Task two', parent: 'D1', blocks: [{ id: 'r2b', type: 'p', html: 'row body' }], props: { n: 5 } },
    { id: 't1', title: 'Task template', parent: 'D1', tpl: true, blocks: [{ id: 't1b', type: 'todo', html: 'check', checked: false }] },
    { id: 'D2', title: 'Sources', icon: '', parent: null, blocks: [], db: { props: [
      { id: 'title', name: 'Name', type: 'title' }, { id: 'back', name: 'Tasks', type: 'relation', db: 'D1', pair: 'rel' },
    ], views: [{ id: 'w1', name: 'Table', type: 'table' }] } },
    { id: 's1', title: 'Src A', parent: 'D2', blocks: [], props: { back: ['r1'] } },
    { id: 's2', title: 'Src B', parent: 'D2', blocks: [], props: { back: ['r1'] } },
    { id: 'z', title: 'Zed', icon: '', parent: null, blocks: [{ id: 'z1', type: 'p', html: 'zed body' }] },
  ],
  templates: [{ id: 'tplA', name: 'Meeting', icon: '', created: '2026-12-01T00:00:00.000Z', root: 'tp1', pages: [
    { id: 'tp1', title: 'Meeting', icon: '', parent: null, blocks: [{ id: 'tpb', type: 'p', html: 'see <a href="#p/p-demo" data-page="p-demo">Bee</a>, <a href="#p/z" data-page="z">Zed</a>' }] },
  ] }],
}
const html = (d) => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${d.title}</title>\n<script type="application/json" id="offidia-doc">\n${JSON.stringify(d).replace(/</g, '\\u003c')}\n</script></head><body></body></html>\n`

;(async () => {
  const T = await H.open({ kind: 'empty+hook', edit: true })
  const { page } = T
  const doc = () => page.evaluate(() => window.offidia.doc())
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const title = (t) => page.waitForFunction((x) => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === x), t, { timeout: 15000 })
  const row = (n) => `.oi-list .ni-item:has(.ni-name:text-is("${n}"))`
  const visible = () => page.$$eval('.oi-list .ni-name', (xs) => xs.map((x) => x.textContent))
  const d0 = await doc()
  ok(['p-start', 'p-demo', 'p-books'].every((id) => d0.pages.some((p) => p.id === id)), 'setup: the open document has pages with the same ids as the source')
  const n0 = d0.pages.length, t0 = (d0.templates || []).length

  // ---- 대화상자 → 파일 고르기 → 고르기 화면 ----
  await ev('openImportDialog()')
  await title('가져오기')
  ok(await page.isVisible('.modal .acts button:has-text("Ophidian에서…")'), 'dialog: has the “Ophidian에서…” button')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button:has-text("Ophidian에서…")')])
  ok(/\.html/.test(await chooser.element().getAttribute('accept')) && !(await chooser.isMultiple()), 'file: one offidia .html (or .json)')
  await chooser.setFiles({ name: 'other.html', mimeType: 'text/html', buffer: Buffer.from(html(OTHER)) })
  await title('Ophidian 문서에서 가져올 페이지')
  eq('picker: page tree without database rows (small trees start open)', await visible(), ['Alpha', 'Bee', 'Ex', 'Tasks', 'Sources', 'Zed'])
  ok(await page.evaluate(() => /other\.html · “Other Notes”의 페이지 6개/.test(document.querySelector('.oi-modal .x-note').textContent)), 'picker: names the file and document')
  eq('picker: kinds — rows of a database, subpages of a page', [await page.textContent(row('Tasks') + ' .ni-kind'), await page.textContent(row('Alpha') + ' .ni-kind')], ['행 2개', '하위 3개'])
  ok(await page.isVisible('.oi-tpl') && await page.isVisible('.oi-emoji') && !(await page.isChecked('.oi-tpl')) && !(await page.isChecked('.oi-emoji')), 'picker: templates · emojis are offered, off by default')
  ok(!(await page.$('.oi-same')), 'picker: no same-document note for another document')
  // 접고 펼치기
  await page.click(row('Alpha') + ' button.oi-tw')
  eq('picker: collapsing a page hides its subpages', await visible(), ['Alpha', 'Sources', 'Zed'])
  await page.click(row('Alpha') + ' button.oi-tw')
  // 고르기: 상자를 끄면 하위도 꺼진다 · 부모는 일부만 고름
  await page.click(row('Ex') + ' input')
  await page.click(row('Sources') + ' input')
  await page.click(row('Zed') + ' input')
  ok(await page.evaluate(() => { const b = [...document.querySelectorAll('.oi-list .ni-item')].find((x) => x.querySelector('.ni-name').textContent === 'Alpha').querySelector('input'); return b.checked && b.indeterminate }),
    'picker: a page with an unpicked subpage shows as partly picked')
  eq('picker: count', await page.textContent('.oi-modal .ni-all span'), '3 / 6개 고름')
  await page.click('.oi-modal .ni-all input') // 일부 고름 → 모두 켜기
  eq('picker: “all” from partly picked picks everything', await page.textContent('.oi-modal .ni-all span'), '6 / 6개 고름')
  await page.click('.oi-modal .ni-all input') // 모두 끄기 → 가져오기 단추 꺼짐
  ok(await page.isDisabled('.oi-modal .acts .primary'), 'picker: nothing picked → the import button is off')
  await page.click('.oi-modal .ni-all input') // 모두 켜기
  ok(!(await page.isDisabled('.oi-modal .acts .primary')), 'picker: … and on again')
  await page.click(row('Alpha') + ' input') // Alpha와 그 하위 끄기
  eq('picker: unpicking a page unpicks its subpages', await page.textContent('.oi-modal .ni-all span'), '2 / 6개 고름')
  await page.click(row('Alpha') + ' input')
  for (const n of ['Ex', 'Sources', 'Zed']) await page.click(row(n) + ' input')
  await page.check('.oi-tpl')
  await page.check('.oi-emoji')
  await page.click('.oi-modal .acts .primary')
  await title('가져오기 완료')
  const sum = await page.textContent('.modal')
  ok(/페이지 2개/.test(sum) && /데이터베이스 1개\(행 2개\)/.test(sum) && /페이지 템플릿 1개/.test(sum) && /사용자 이모지 1개/.test(sum), 'result: counts', sum)
  ok(/“Link”/.test(sum) && /롤업 “Linked”/.test(sum) && /링크된 보기/.test(sum), 'result: lists what was changed (relation → text, rollup, linked view)')
  await page.click('.modal .acts button:has-text("확인")')
  await page.waitForTimeout(200)

  // ---- 들어온 것 ----
  const d1 = await doc()
  const neu = d1.pages.filter((p) => !d0.pages.some((q) => q.id === p.id))
  const by = (t) => neu.find((p) => p.title === t)
  const A = by('Alpha'), B = by('Bee'), D1 = by('Tasks'), R1 = by('Task one'), TT = by('Task template')
  eq('pages: only the picked ones and the database inside', neu.map((p) => p.title).sort(), ['Alpha', 'Bee', 'Task one', 'Task template', 'Task two', 'Tasks'])
  ok(A && A.id !== 'p-start' && B.id !== 'p-demo' && !A.parent && B.parent === A.id && D1.parent === A.id && R1.parent === D1.id, 'ids: clashing ids are new, parents follow', neu.map((p) => [p.title, p.id, p.parent]))
  const same = (p) => { const { updated: _u, ...rest } = p; return JSON.stringify(rest) } // 변경 시각은 지금 페이지에 찍힌다
  const mine = d1.pages.filter((p) => d0.pages.some((q) => q.id === p.id))
  const drift = mine.map((p) => H.diff(same(p), same(d0.pages.find((q) => q.id === p.id)))).filter(Boolean)
  ok(mine.length === d0.pages.length && !drift.length, 'open document: its own pages are untouched', drift)
  eq('first page: opened', await page.evaluate(() => location.hash.slice(3)), A.id)
  const ab = A.blocks
  eq('Alpha blocks: unpicked subpage line and the linked view are gone', ab.map((b) => b.type), ['p', 'page', 'database', 'button'])
  ok(ab[0].html.includes(`data-page="${B.id}"`) && !ab[0].html.includes('p-books') && /and Ex$/.test(ab[0].html), 'mention: to a picked page follows its new id; to an unpicked page becomes text', ab[0].html)
  ok(ab[1].page === B.id && ab[2].db === D1.id, 'subpage line · inline database follow the new ids')
  eq('button: an action pointing at an unpicked page is emptied', ab[3].actions.map((a) => a.page), ['', B.id])
  eq('database: relation to an unpicked database → text with a new id, rollup removed', D1.db.props.map((p) => [p.name, p.type]), [['Name', 'title'], ['Link', 'text'], ['Points', 'number']])
  const rel = D1.db.props.find((p) => p.name === 'Link')
  ok(rel.id !== 'rel' && R1.props[rel.id] === 'Src A, Src B' && !('rel' in R1.props) && !('ru' in R1.props), 'rows: relation values become the linked titles', R1.props)
  ok(D1.db.views[0].filters.length === 0 && D1.db.views[0].sorts.length === 1, 'views: a filter on the old relation is dropped, other settings stay', D1.db.views[0])
  ok(TT && TT.tpl && TT.parent === D1.id && D1.db.defaultTemplate === TT.id, 'row template: comes along and stays the default')
  const img = B.blocks.find((b) => b.type === 'image')
  ok(img && img.src.startsWith('asset:') && d1.assets[img.src.slice(6)] === PNG, 'image: its asset comes along')
  ok(!Object.values(d1.assets).includes(PNG3), 'assets: unused assets of the source are not copied')
  const tp = (d1.templates || [])[t0]
  ok((d1.templates || []).length === t0 + 1 && tp.name === 'Meeting' && tp.pages[0].id === tp.root && tp.pages[0].parent === null, 'templates: the page template is added', d1.templates)
  ok(tp.pages[0].blocks[0].html.includes(`data-page="${B.id}"`) && !tp.pages[0].blocks[0].html.includes('data-page="z"'), 'templates: links inside follow picked pages; links to unpicked pages become text', tp.pages[0].blocks[0].html)
  const em = (d1.emojis || []).find((e) => e.name === 'party')
  ok(em && em.src.startsWith('asset:') && d1.assets[em.src.slice(6)] === PNG2, 'emoji: added with its image', d1.emojis)
  await page.evaluate(() => document.activeElement && document.activeElement.blur())
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
  const dU = await doc()
  eq('undo: one undo removes the pages and the template', [dU.pages.length, (dU.templates || []).length], [n0, t0])
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250)

  // ---- 스크립트 API: only · parent(넣을 곳 끝에 페이지 줄) ----
  const autoOk = () => page.evaluate(() => { window.__t = setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }, 50) })
  await autoOk()
  const host = d0.pages.find((p) => p.id === 'p-start')
  const r2 = await page.evaluate(([t, parent]) => window.offidia.importOffidia(t, { only: ['z', 'D2'], parent }).finally(() => clearInterval(window.__t)), [html(OTHER), host.id])
  const d2 = await doc()
  const zed = d2.pages.find((p) => p.title === 'Zed'), src = d2.pages.find((p) => p.title === 'Sources' && p.db)
  ok(r2 && r2.pages === 1 && r2.databases === 1 && r2.rows === 2 && zed && zed.parent === host.id && src.parent === host.id, 'api: only the listed pages, under the given parent', r2)
  eq('api: the parent gets lines to the new pages in source order (a database as a page link)', d2.pages.find((p) => p.id === host.id).blocks.slice(-2).map((b) => [b.type, b.page]), [['page', src.id], ['page', zed.id]])
  ok(src.db.props.find((p) => p.name === 'Tasks').type === 'text' && d2.pages.filter((p) => p.parent === src.id).every((r) => !r.props || !('back' in r.props)), 'api: back-relation to the unpicked database also becomes text')
  ok(!(d2.emojis || []).filter((e) => e.name === 'party')[1] && (d2.templates || []).length === t0 + 1, 'api: templates · emojis only when asked')

  // ---- 끌어다 놓기: offidia 문서는 고르기 창으로, 함께 놓은 다른 파일은 그 뒤에 ----
  const nD = (await doc()).pages.length
  await page.evaluate((t) => {
    const dt = new DataTransfer()
    dt.items.add(new File([t], 'dropped.html', { type: 'text/html' }))
    dt.items.add(new File(['# Side note\n\nhello'], 'side.md', { type: 'text/markdown' }))
    document.querySelector('.page').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
  }, html(OTHER))
  await title('Ophidian 문서에서 가져올 페이지')
  ok(/dropped\.html/.test(await page.textContent('.oi-modal .x-note')) && (await doc()).pages.length === nD, 'drop: an offidia file opens the picker instead of merging everything')
  await page.click('.oi-modal .ni-all input') // 모두 끄기
  await page.click(row('Zed') + ' input')
  await page.click('.oi-modal .acts .primary')
  await title('가져오기 완료')
  ok(/페이지 1개/.test(await page.textContent('.modal')), 'drop: only the picked page comes in')
  await page.click('.modal .acts button:has-text("확인")')
  await page.waitForFunction(() => window.offidia.doc().pages.some((p) => p.title === 'Side note'), null, { timeout: 15000 })
  await title('가져오기 완료')
  await page.click('.modal .acts button:has-text("확인")')
  const dD = await doc()
  eq('drop: … then the other dropped file is imported', dD.pages.slice(nD).map((p) => p.title).sort(), ['Side note', 'Zed'])

  // ---- 파일 선택…: offidia 문서는 고르기 창으로(취소하면 그대로) ----
  await ev('openImportDialog()')
  await title('가져오기')
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button:has-text("파일 선택…")')])
  await ch2.setFiles({ name: 'picked.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(OTHER)) })
  await title('Ophidian 문서에서 가져올 페이지')
  ok(/picked\.json/.test(await page.textContent('.oi-modal .x-note')), 'file select: an offidia JSON opens the picker too')
  await page.click('.modal .acts button:has-text("취소")')
  await page.waitForTimeout(200)
  eq('file select: cancel imports nothing', (await doc()).pages.length, dD.pages.length)
  // 보통 HTML은 예전처럼 한 페이지로
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['<html><head><title>Web page</title></head><body><p>web body</p></body></html>'], 'web.html', { type: 'text/html' })); document.querySelector('.page').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })) })
  await title('가져오기 완료')
  await page.click('.modal .acts button:has-text("확인")')
  ok((await doc()).pages.some((p) => p.title === 'Web page' && /web body/.test(JSON.stringify(p.blocks))), 'drop: a plain HTML page is imported as a page, without the picker')

  // ---- offidia 문서가 아닌 파일 · 같은 문서 ----
  await page.evaluate(() => window.__ev('offidiaImportFile(new File(["<html><body>hi</body></html>"], "plain.html"))'))
  await page.waitForFunction(() => /plain\.html을 열지 못했습니다: Ophidian 문서가 아닙니다/.test((document.querySelector('.toast') || {}).textContent || ''))
  ok(!(await page.$('.modal-back')), 'not offidia: a toast, no dialog')
  const nS = (await doc()).pages.length
  await page.evaluate(() => { window.__p = window.__ev('offidiaImportFile(new File([window.offidia.serialize()], "same.html"))') })
  await title('Ophidian 문서에서 가져올 페이지')
  ok(await page.isVisible('.oi-same'), 'same document: says the picked pages will be duplicated')
  await page.click('.modal .acts button:has-text("취소")')
  eq('same document: cancel changes nothing', [(await page.evaluate(() => window.__p)), (await doc()).pages.length], [null, nS])

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
