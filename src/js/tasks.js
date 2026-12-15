// ---- 할 일 모음 ------------------------------------------------------------------------------
// 문서의 모든 페이지에 흩어진 할 일 블록(todo)을 한곳에 모아 본다. 사이드바의 "할 일" 단추(라이브러리 아래)로 연다.
// 탭: 열린 할 일 · 완료된 할 일. 페이지별로 묶어 문서 차례대로 보이고, 제목 · 내용으로 찾는다.
// 편집 모드에서는 여기서 바로 체크하고, 글을 고치고(Enter나 다른 곳을 누르면 반영, Esc는 되돌림), 지우고, 페이지에 새 할 일을 더한다.
// 바꾼 것은 commit 한 번 = 실행 취소 한 번이다. 잠긴 페이지의 할 일은 읽기만 한다.
// 동기화 블록의 사본 쪽 자식(id에 '@')은 원본과 같은 것이라 한 번만 센다.
const TASKS = { last: 'open' }
const TASKS_MAX = 1000 // 한 번에 그리는 할 일 수(넘으면 검색으로 좁히게 알린다)
/** 할 일을 모을 페이지들: 트리 차례(사이드바와 같은 순서) 뒤에 데이터베이스 행 같은 나머지 페이지. 템플릿 편집용 페이지는 뺀다. */
function taskPages() {
  const tplEd = tplEditIds(), seen = new Set(), out = []
  const add = (p) => { if (!p || seen.has(p.id) || p.tpl || tplEd.has(p.id) || !Array.isArray(p.blocks)) return; seen.add(p.id); out.push(p) }
  for (const p of treePages()) add(p)
  for (const p of S.doc.pages) add(p)
  return out
}
/** 모든 할 일: [{ page, b }] (문서 차례) */
function collectTasks() {
  const out = []
  for (const page of taskPages()) for (const b of page.blocks) if (b.type === 'todo' && !String(b.id).includes('@')) out.push({ page, b })
  return out
}
const taskText = (b) => htmlToText(b.html || '').replace(/\s+/g, ' ').trim()
/** 할 일 하나를 고친다: 그 페이지의 수정 시각도 움직인다(touched는 지금 페이지만 움직이므로) */
function taskCommit(page, fn) {
  commit(() => { fn(); if (!pageLocked(page)) page.updated = nowIso() })
}
function openTasks(tab) {
  const st = { tab: tab === 'done' || tab === 'open' ? tab : TASKS.last, keep: new Set() } // keep: 이 탭에서 방금 체크를 바꾼 할 일(다시 고를 수 있게 그대로 둔다)
  const P = openPanel(tt('할 일', null, '할 일 모음'), 'tasks')
  const head = P.body.parentElement.querySelector('.xp-head h2')
  if (head) head.prepend(iconSlot('list-checks'))
  const tabs = h('div', { class: 'lib-tabs', role: 'tablist' })
  const input = h('input', { type: 'search', class: 'xp-in grow', placeholder: tt('할 일 찾기', null, '할 일 모음'), spellcheck: 'false', 'aria-label': tt('할 일 찾기', null, '할 일 모음') })
  const note = h('div', { class: 'lib-note', hidden: true })
  const ro = h('div', { class: 'lib-note tasks-ro', hidden: true }, tt('보기 모드입니다. 할 일을 체크하거나 고치려면 편집을 누르세요.'))
  const list = h('div', { class: 'xp-list tasks-list', 'aria-label': tt('할 일', null, '할 일 모음') })
  let editing = null // 글을 고치는 중인 { el, page, b }
  const flush = () => { // 고치던 글을 모델에 넣는다
    const e = editing
    editing = null
    if (!e || !e.el.isConnected) return
    const html = sanitizeInline(e.el.innerHTML)
    if (html !== (e.b.html || '') && e.page.blocks.includes(e.b)) taskCommit(e.page, () => { e.b.html = html })
  }
  // Esc: 글을 고치는 중이면 고친 것만 버리고(패널은 그대로), 아니면 패널을 닫는다. 패널의 Esc(document 캡처)보다 먼저 받는다
  const onEsc = (e) => {
    if (e.key !== 'Escape' || !editing || e.isComposing) return
    e.preventDefault(); e.stopPropagation()
    const { el, b } = editing
    editing = null
    el.innerHTML = b.html || ''
    el.blur()
  }
  window.addEventListener('keydown', onEsc, true)
  const close = P.close
  P.close = () => { flush(); window.removeEventListener('keydown', onEsc, true); close() }
  const openAt = (page, b) => {
    P.close()
    if (sideNarrow()) setSideHidden(true)
    if (page.id !== S.pageId) go(page.id)
    if (b) setTimeout(() => jumpToBlock(b.id), 0)
  }
  const canEdit = (page) => S.mode === 'edit' && !pageLocked(page)
  const row = (t, terms) => {
    const { page, b } = t, edit = canEdit(page)
    const cb = h('input', { type: 'checkbox', disabled: !edit, 'aria-label': tt('완료') })
    cb.checked = !!b.checked
    cb.addEventListener('change', () => {
      flush()
      st.keep.add(b.id)
      taskCommit(page, () => { if (cb.checked) b.checked = true; else delete b.checked })
      paint()
    })
    const txt = h('span', { class: 'task-txt', spellcheck: 'false' })
    if (edit) { // 찾는 중에도 고칠 수 있다(표시는 원래 글 그대로)
      txt.innerHTML = b.html || ''
      txt.contentEditable = 'true'
      txt.dataset.ph = tt('할 일')
      txt.addEventListener('focus', () => { editing = { el: txt, page, b } })
      txt.addEventListener('blur', () => { if (editing && editing.el === txt) flush() })
      txt.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return
        if (e.key === 'Enter') { e.preventDefault(); txt.blur() }
      })
    } else {
      const s = taskText(b)
      if (terms.length) txt.append(...markTerms(s, terms)); else txt.innerHTML = b.html || ''
      if (!s) txt.dataset.ph = tt('할 일')
    }
    return h('div', { class: 'xp-row task-row' + (b.checked ? ' done' : ''), dataset: { id: b.id, page: page.id } },
      h('span', { class: 'task-cb' }, cb), txt,
      h('span', { class: 'task-acts' },
        h('button', { type: 'button', class: 'task-btn', title: tt('페이지에서 보기'), onclick: () => openAt(page, b) }, svgIcon('arrow-up-right')),
        edit && h('button', { type: 'button', class: 'task-btn task-del', title: tt('삭제'), onclick: () => {
          flush()
          taskCommit(page, () => {
            const i = page.blocks.indexOf(b)
            if (i >= 0) page.blocks.splice(i, 1)
            if (!page.blocks.length) page.blocks.push(newBlock('p'))
          })
          paint()
        } }, svgIcon('trash-2'))))
  }
  /** 페이지에 새 할 일: 그 페이지의 마지막 할 일 아래(같은 들여쓰기), 할 일이 없으면 페이지 끝 */
  const addTo = (page) => {
    flush()
    const blocks = page.blocks
    let at = blocks.length, ind = 0
    for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].type === 'todo' && !String(blocks[i].id).includes('@')) { at = subtreeEnd(blocks, i); ind = indentOf(blocks[i]); break }
    const nb = newBlock('todo')
    setIndent(nb, ind)
    taskCommit(page, () => blocks.splice(at, 0, nb))
    if (st.tab === 'done') st.tab = 'open'
    input.value = ''
    paint()
    const el = list.querySelector(`.task-row[data-id="${CSS.escape(nb.id)}"] .task-txt`)
    if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }) }
  }
  const paint = () => {
    TASKS.last = st.tab
    const all = collectTasks()
    const nOpen = all.filter((t) => !t.b.checked).length
    tabs.replaceChildren(...[['open', tt('열린 할 일'), nOpen], ['done', tt('완료됨'), all.length - nOpen]].map(([key, label, n]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(key === st.tab), dataset: { tab: key },
        onclick: () => { flush(); st.tab = key; st.keep.clear(); paint() } }, label, h('small', null, String(n)))))
    const anyEdit = S.mode === 'edit'
    ro.hidden = anyEdit
    const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const want = (t) => st.keep.has(t.b.id) || (st.tab === 'done' ? !!t.b.checked : !t.b.checked)
    const match = (t) => { if (!terms.length) return true; const s = (taskText(t.b) + ' ' + titleOf(t.page)).toLowerCase(); return terms.every((w) => s.includes(w)) }
    const shown = all.filter((t) => want(t) && match(t))
    const cut = shown.slice(0, TASKS_MAX)
    note.hidden = cut.length === shown.length
    note.textContent = note.hidden ? '' : tt('{n}개 중 {shown}개만 보입니다. 검색으로 좁혀 보세요.', { n: shown.length, shown: cut.length })
    const groups = new Map()
    for (const t of cut) { if (!groups.has(t.page)) groups.set(t.page, []); groups.get(t.page).push(t) }
    const out = []
    for (const [page, ts] of groups) {
      const path = ancestors(page).map(titleOf).join(' / ')
      out.push(h('div', { class: 'tasks-group', dataset: { page: page.id } },
        h('div', { class: 'tasks-ghead' },
          h('button', { type: 'button', class: 'tasks-page', title: tt('페이지 열기'), onclick: () => openAt(page) },
            h('span', { class: 'ic' }, pageIcon(page)), h('b', null, ...markTerms(titleOf(page), terms)), path && h('small', null, path)),
          st.tab === 'open' && canEdit(page) && h('button', { type: 'button', class: 'task-btn task-add', title: tt('할 일 추가'), onclick: () => addTo(page) }, svgIcon('plus'))),
        ...ts.map((t) => row(t, terms))))
    }
    list.replaceChildren(...(out.length ? out : [h('div', { class: 'xp-empty' }, terms.length ? tt('결과 없음')
      : st.tab === 'done' ? tt('완료된 할 일이 없습니다') : tt('열린 할 일이 없습니다. 페이지에서 [] 나 /todo 로 할 일을 만들어 보세요.'))]))
  }
  input.addEventListener('input', () => { flush(); paint() })
  P.body.append(tabs, h('div', { class: 'xp-bar' }, input), ro, note, list)
  paint()
  input.focus()
  return P
}
