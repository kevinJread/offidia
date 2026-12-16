// ---- 노션에서 복사한 것 붙여넣기 -----------------------------------------------------------
// 노션은 블록을 복사하면 클립보드에 마크다운 평문, 그 마크다운을 옮긴 HTML, 자기 블록 기록(text/_notion-blocks-v3-production)을
// 함께 넣는다. HTML로 읽으면 토글은 글머리 기호가 되고 콜아웃은 "<aside>" 글자로, 수식은 "$$" 글자로 남으며 글자 · 배경 · 블록
// 색, 다단, 표의 머리글 · 열 너비 · 색, 그림 캡션이 사라진다. 그래서 블록 기록이 있으면 그것을 읽는다.
// - 기록에 없는 것은 같은 클립보드의 HTML에서 찾는다. 하위 페이지 · 데이터베이스는 기록이 아예 빠지고 HTML에 제목 링크만 있다
//   (링크 주소의 id로 찾는다). 동기화 블록은 내용이 빠진다(노션끼리는 원본을 가리키면 되므로) — HTML 블록과 차례를 맞춰
//   (공통 부분 수열) 그 자리에 남는 HTML 블록으로 채운다. 이름이 빠진 멘션(사람 · 페이지)도 같은 블록의 HTML 글에서 찾는다.
// - 글자 일부만 복사하면 text/_notion-text-production에 블록 전체의 서식 있는 글과 고른 범위(UTF-16 위치)가 온다.
// - 노션에 올린 그림 · 파일은 노션의 주소(notion.so/image · /signed + 블록 id)로 둔다. 노션에 로그인한 브라우저에서 보이지만
//   교차 출처라 이 파일에 담지는 못한다(afterPasteImages가 시도하고 알린다).
// - 노션 HTML만 오는 곳(블록 기록을 읽을 수 없는 브라우저)을 위해 notionHtmlFix가 "<aside>" · "$$" 글자를 콜아웃 · 수식으로 되돌린다.
const NOTION_CLIP = 'text/_notion-blocks-v3-production'
const NOTION_CLIP_TEXT = 'text/_notion-text-production'
const NOTION_CLIP_TABLE = 'text/_notion-table'
const NHOLE = Symbol('notion-hole') // 기록에 내용이 없는 자리: HTML 블록으로 채운다

const nclipGet = (dt, type) => { try { return str(dt.getData(type)) } catch { return '' } }
/** 클립보드 → { blocks } | null(노션 기록이 없거나 읽을 수 없음) */
function notionClip(dt) {
  const html = nclipGet(dt, 'text/html'), plain = nclipGet(dt, 'text/plain')
  const raw = nclipGet(dt, NOTION_CLIP)
  if (raw) { const list = notionClipBlocks(raw, html); if (list && list.length) return { blocks: list } }
  const txt = nclipGet(dt, NOTION_CLIP_TEXT)
  if (txt) { const h = notionClipText(txt, plain, html); if (h) return { blocks: [newBlock('p', { html: h })] } }
  const cells = nclipGet(dt, NOTION_CLIP_TABLE)
  if (cells) { const h = notionClipCell(cells, html); if (h) return { blocks: [newBlock('p', { html: h })] } }
  return null
}
function notionClipCtx(rec, html) {
  const C = { rec, html: str(html), salt: uid('n'), titles: new Map(), pend: [], keys: new Map(), extra: new Map(), hb: null }
  // HTML 속 노션 링크의 글 = 하위 페이지 · 데이터베이스 · 링크한 페이지 · 페이지 멘션의 제목
  if (/<a\s/i.test(C.html)) {
    const d = new DOMParser().parseFromString(C.html, 'text/html')
    for (const a of d.querySelectorAll('a[href]')) {
      const nid = notionLinkId(a.getAttribute('href')), t = a.textContent.replace(/\s+/g, ' ').trim()
      if (nid && t && !C.titles.has(nid)) C.titles.set(nid, t)
    }
  }
  return C
}
/** 같은 클립보드의 HTML을 블록으로(빈 자리 채우기 · 멘션 이름 찾기에 쓴다) */
const nclipHtmlBlocks = (C) => C.hb || (C.hb = C.html ? htmlToBlocks(notionHtmlFix(C.html)) : [])

// ---- 블록 기록 → 블록 ----
function notionClipBlocks(raw, html) {
  let v
  try { v = JSON.parse(raw) } catch { return null }
  if (!isObj(v) || !Array.isArray(v.blocks)) return null
  const rec = new Map()
  for (const x of v.blocks) {
    const tree = isObj(x) && isObj(x.blockSubtree) && isObj(x.blockSubtree.block) ? x.blockSubtree.block : {}
    for (const [id, r] of Object.entries(tree)) if (isObj(r) && isObj(r.value)) rec.set(id, r.value)
  }
  const C = notionClipCtx(rec, html)
  let out = []
  for (const x of v.blocks) if (isObj(x) && str(x.blockId)) nclipBlock(C, str(x.blockId), 0, out)
  out = nclipFill(C, out)
  nclipResolve(C, out)
  // 동기화 블록: 내용을 끝내 못 찾은 머리는 뺀다(원본이 함께 온 사본은 syncEnforce가 원본에서 채운다)
  const kept = new Set(out.filter((b) => b.type === 'synced' && b.orig).map((b) => b.sync))
  out = out.filter((b, i) => b.type !== 'synced' || kept.has(b.sync) || (out[i + 1] && indentOf(out[i + 1]) > indentOf(b)))
  // 앞뒤의 빈 문단(노션에서 모두 골라 복사하면 끝의 빈 줄이 따라온다)
  const blank = (b) => b && b.type === 'p' && !indentOf(b) && !b.color && !htmlToText(b.html).trim()
  while (blank(out[0])) out.shift()
  while (blank(out[out.length - 1])) out.pop()
  return out.map((b) => normalizeBlock(b, b.id))
}
const nclipSeg = (s) => (Array.isArray(s) ? str(s[0]) : '')
const nclipPlain = (arr) => (Array.isArray(arr) ? arr.map(nclipSeg).join('') : '')
const nclipColor = (c) => notionColor(str(c).replace(/^teal/, 'green')) // 노션 안쪽 이름은 초록이 teal
const nclipUrl = (id) => notionUrl(notionId(id))
/** 노션에 올린 파일인가(그 주소는 노션 로그인 없이 열리지 않는다) */
const nclipHosted = (u) => /^attachment:/i.test(u) || /^https:\/\/(?:[\w-]+\.)*(?:secure\.notion-static\.com|prod-files-secure\.s3[\w.-]*amazonaws\.com|file\.notion\.so)\//i.test(u)
  || /^https:\/\/s3[\w.-]*\.amazonaws\.com\/(?:secure\.notion-static\.com|prod-files-secure)\//i.test(u)
function nclipSource(b) {
  const P = isObj(b.properties) ? b.properties : {}, F = isObj(b.format) ? b.format : {}
  return (nclipPlain(P.source) || str(F.display_source)).trim()
}
/** 그림 · 파일 블록의 주소: 노션에 올린 것은 노션의 보기 주소로(블록 id가 있어야 열린다), 바깥 주소는 그대로 */
function nclipFile(b, kind) {
  const raw = nclipSource(b)
  if (nclipHosted(raw)) return `https://www.notion.so/${kind === 'image' ? 'image' : 'signed'}/${encodeURIComponent(raw)}?table=block&id=${encodeURIComponent(str(b.id))}&spaceId=${encodeURIComponent(str(b.space_id))}&cache=v2`
  return /^https?:\/\//i.test(raw) ? raw : ''
}
/** 콜아웃 아이콘: 이모지 · 노션 기본 아이콘(/icons/이름_색.svg → 선 아이콘) · 그림 주소 */
function nclipIcon(b, ic) {
  ic = str(ic).trim()
  if (!ic) return ''
  const nat = NOTION_ICON_URL.exec(ic.startsWith('/icons/') ? 'https://www.notion.so' + ic : ic)
  if (nat) {
    loadPageIcons() // 그림 묶음은 처음 쓸 때 푼다(이름이 다른 아이콘 찾기도 묶음이 풀린 뒤에 된다)
    const key = nat[1].toLowerCase().replace(/[\s_]+/g, '-')
    const hit = (Object.hasOwn(NOTION_ICON_MAP, key) && pageIconName(NOTION_ICON_MAP[key])) || pageIconFor(key)
    if (!hit) return ''
    const c = nat[2].toLowerCase()
    return pageIconValue(hit, Object.hasOwn(NOTION_ICON_COLOR, c) ? NOTION_ICON_COLOR[c] : c)
  }
  if (/^(attachment:|https?:\/\/)/i.test(ic)) return nclipHosted(ic) ? `https://www.notion.so/image/${encodeURIComponent(ic)}?table=block&id=${encodeURIComponent(str(b.id))}&spaceId=${encodeURIComponent(str(b.space_id))}&cache=v2` : ic
  return /^[a-z][\w+.-]*:/i.test(ic) ? '' : ic // notion:// 같은 안쪽 주소(사용자 지정 이모지)는 버린다
}
const NCLIP_EMBEDS = new Set(['embed', 'figma', 'maps', 'codepen', 'gist', 'tweet', 'drive', 'typeform', 'excalidraw', 'miro', 'loom', 'framer',
  'invision', 'whimsical', 'replit', 'abstract', 'sketch', 'pitch', 'mixpanel', 'hex', 'lucidchart', 'grid', 'deepnote'])
function nclipBlock(C, id, ind, out) {
  const b = C.rec.get(id)
  if (!b) { // 기록이 통째로 빠진 블록: 하위 페이지 · 데이터베이스(HTML에는 제목 링크가 있다)
    const t = C.titles.get(notionId(id))
    if (t) { const nb = newBlock('p', { html: `<a href="${escapeHtml(nclipUrl(id))}">${escapeHtml(t)}</a>` }); setIndent(nb, ind); out.push(nb) }
    else out.push({ [NHOLE]: true, indent: ind })
    return
  }
  if (b.alive === false) return
  const t = str(b.type), P = isObj(b.properties) ? b.properties : {}, F = isObj(b.format) ? b.format : {}
  const rich = (k = 'title') => nclipRich(C, P[k])
  const plain = (k = 'title') => nclipPlain(P[k])
  const add = (type, extra = {}) => {
    const nb = newBlock(type, extra)
    setIndent(nb, ind)
    const col = nclipColor(F.block_color)
    if (col) nb.color = col
    out.push(nb)
    return nb
  }
  const kids = (i = ind + 1) => { for (const k of Array.isArray(b.content) ? b.content : []) nclipBlock(C, str(k), i, out) }
  const hole = (i = ind) => out.push({ [NHOLE]: true, indent: i })
  const link = (title) => add('p', { html: `<a href="${escapeHtml(nclipUrl(id))}">${escapeHtml(title || tt('제목 없음'))}</a>` })
  switch (t) {
    case 'text': add('p', { html: rich() }); return kids()
    case 'header': case 'sub_header': case 'sub_sub_header': case 'sub_sub_sub_header': {
      const nb = add(t === 'header' ? 'h1' : t === 'sub_header' ? 'h2' : 'h3', { html: rich() })
      if (F.toggleable) nb.toggle = true
      return kids()
    }
    case 'bulleted_list': add('bullet', { html: rich() }); return kids()
    case 'numbered_list': add('number', { html: rich() }); return kids()
    case 'to_do': add('todo', { html: rich(), ...(/^yes$/i.test(plain('checked')) ? { checked: true } : null) }); return kids()
    case 'toggle': add('toggle', { html: rich() }); return kids()
    case 'quote': add('quote', { html: rich() }); return kids()
    case 'callout': add('callout', { html: rich(), icon: nclipIcon(b, F.page_icon) || '💡' }); return kids()
    case 'code': {
      const cap = rich('caption'), nb = add('code', { text: plain(), lang: notionLang(plain('language')) })
      if (cap) nb.caption = cap
      if (F.code_wrap) nb.wrap = true
      return
    }
    case 'equation': add('equation', { tex: plain().trim() }); return
    case 'divider': add('divider'); return
    case 'table_of_contents': add('toc'); return
    case 'breadcrumb': add('breadcrumb'); return
    case 'image': {
      const raw = nclipSource(b), cap = rich('caption'), nb = add('image', { src: nclipFile(b, 'image'), caption: cap })
      const w = Math.round(Number(F.block_width))
      if (w >= 40 && !F.block_full_width && !F.block_page_width) nb.width = Math.min(4000, w)
      if (F.block_alignment === 'center' || F.block_alignment === 'right') nb.align = F.block_alignment
      // HTML 쪽에서는 <img>(바깥 주소만 남는다)와 캡션 문단 둘이다
      C.keys.set(nb, 'img:' + (/^https?:/i.test(raw) ? raw : ''))
      if (cap) C.extra.set(nb, [nclipKey(htmlToText(cap))])
      return
    }
    case 'video': case 'audio': case 'file': case 'pdf': {
      const raw = nclipSource(b), cap = rich('caption')
      const em = t !== 'file' && /^https?:/i.test(raw) && !nclipHosted(raw) ? embedInfo(raw) : null
      const nb = em && em.kind !== 'link' && !mediaTypeOfUrl(raw) ? add('embed', { url: raw, caption: cap }) // YouTube · Vimeo 같은 주소
        : nclipFile(b, t) ? add(t, { src: nclipFile(b, t), name: plain() || nameOfUrl(raw), caption: cap }) : null
      if (!nb) return hole()
      C.keys.set(nb, nclipKey(htmlToText(cap) || plain() || raw))
      if (cap) C.extra.set(nb, [nclipKey(htmlToText(cap))])
      return
    }
    case 'bookmark': {
      const url = httpUrl(plain('link'))
      if (!url) return hole()
      const nb = add('bookmark', { url, title: plain(), desc: plain('description'), thumb: httpUrl(F.bookmark_cover), caption: rich('caption') })
      C.keys.set(nb, nclipKey(plain() || url))
      return
    }
    case 'table': return nclipTable(C, b, ind, out)
    case 'column_list': return nclipColumns(C, b, ind, out)
    case 'column': return kids(ind) // 다단 밖에서 만난 열: 내용만
    case 'page': case 'collection_view': case 'collection_view_page':
      link(C.titles.get(notionId(id)) || plain())
      return
    case 'alias': { // 페이지 링크 블록
      const to = isObj(F.alias_pointer) ? str(F.alias_pointer.id) : ''
      if (!to) return hole()
      add('p', { html: `<a href="${escapeHtml(nclipUrl(to))}">${escapeHtml(C.titles.get(notionId(to)) || tt('제목 없음'))}</a>` })
      return
    }
    case 'transclusion_container': { // 동기화 블록 원본
      add('synced', { sync: `s-${C.salt}-${notionId(id)}` })
      const ks = Array.isArray(b.content) ? b.content.map(str) : []
      if (ks.length && ks.every((k) => C.rec.has(k))) return kids()
      return hole(ind + 1)
    }
    case 'transclusion_reference': { // 동기화 블록 사본
      const from = isObj(F.transclusion_reference_pointer) ? str(F.transclusion_reference_pointer.id) : ''
      const head = add('synced', { sync: `s-${C.salt}-${notionId(from) || notionId(id)}` })
      delete head.orig
      if (from && C.rec.has(from)) return // 원본이 함께 왔다: 내용은 원본에서 채워진다
      return hole(ind + 1)
    }
    default: {
      const src = nclipSource(b) || (isObj(F.drive_properties) ? str(F.drive_properties.url) : '')
      if (NCLIP_EMBEDS.has(t) && httpUrl(src)) {
        const em = embedInfo(src), cap = rich('caption')
        const nb = em && em.kind !== 'link' ? add('embed', { url: src, caption: cap, ...(Number(F.block_height) > 0 ? { height: F.block_height } : null) })
          : add('bookmark', { url: src, title: isObj(F.drive_properties) ? str(F.drive_properties.title) : '', caption: cap })
        C.keys.set(nb, nclipKey(htmlToText(cap) || src))
        return
      }
      if (Array.isArray(P.title)) { add('p', { html: rich() }); return kids() } // 모르는 블록: 글이라도
      return hole() // 그 밖(버튼 · 외부 객체 · 표 행만 …): HTML에 남은 것으로
    }
  }
}
function nclipTable(C, b, ind, out) {
  const F = isObj(b.format) ? b.format : {}
  const rows = (Array.isArray(b.content) ? b.content : []).map((r) => C.rec.get(str(r)))
  if (!rows.length || rows.some((r) => !r)) { out.push({ [NHOLE]: true, indent: ind }); return }
  const live = rows.filter((r) => r.alive !== false && r.type === 'table_row')
  let order = Array.isArray(F.table_block_column_order) ? F.table_block_column_order.map(str).filter(Boolean) : []
  if (!order.length) for (const r of live) for (const k of Object.keys(isObj(r.properties) ? r.properties : {})) if (!order.includes(k)) order.push(k)
  if (!order.length) order = ['']
  const cf = isObj(F.table_block_column_format) ? F.table_block_column_format : {}
  const fmt = (k) => (isObj(cf[k]) ? cf[k] : {})
  const colColor = order.map((k) => nclipColor(fmt(k).color))
  const nb = newBlock('table', {
    rows: live.length ? live.map((r) => order.map((k) => nclipRich(C, isObj(r.properties) ? r.properties[k] : null))) : [order.map(() => '')],
    // 칸 색: 행 색이 열 색보다 앞선다
    bg: live.map((r) => { const rc = nclipColor(isObj(r.format) ? r.format.block_color : ''); return order.map((_, x) => rc || colColor[x] || '') }),
    colW: order.map((k) => (Number(fmt(k).width) > 0 ? Math.round(fmt(k).width) : null)),
  })
  if (F.table_block_column_header) nb.hrow = true // 노션의 "열 머리글" = 첫 행
  if (F.table_block_row_header) nb.hcol = true
  setIndent(nb, ind)
  out.push(nb)
}
/** 다단: 열이 2~5개이고 너무 깊지 않을 때만 다단 블록으로(아니면 열의 내용을 차례로 편다). 너비 비율(합 1) → 열의 w(기본 1) */
function nclipColumns(C, b, ind, out) {
  const ids = Array.isArray(b.content) ? b.content.map(str) : []
  if (ids.some((c) => !C.rec.has(c))) { out.push({ [NHOLE]: true, indent: ind }); return }
  const cols = ids.map((c) => C.rec.get(c)).filter((c) => c.alive !== false && c.type === 'column')
  const kidsOf = (c, i) => { for (const k of Array.isArray(c.content) ? c.content : []) nclipBlock(C, str(k), i, out) }
  if (cols.length < 2 || cols.length > 5 || ind > 4) { for (const c of cols) kidsOf(c, ind); return }
  const at = (type, i) => { const nb = newBlock(type); setIndent(nb, i); out.push(nb); return nb }
  at('columns', ind)
  for (const c of cols) {
    const cb = at('column', ind + 1), r = Number(isObj(c.format) ? c.format.column_ratio : 0)
    if (r > 0 && Math.abs(r * cols.length - 1) > 0.01) cb.w = Math.round(r * cols.length * 1000) / 1000
    const n0 = out.length
    kidsOf(c, ind + 2)
    if (out.length === n0) at('p', ind + 2) // 빈 열도 자리를 지킨다
  }
}

// ---- 서식 있는 글 ----
// 노션의 글: [[글자, [[표시, 값?], …]], …]. 표시: b 굵게 · i 기울임 · s 취소선 · _ 밑줄 · c 코드 · a 링크 · h 색('red' · 'red_background')
// · e 수식(글자 '⁍') · p 페이지 멘션 · u 사람 멘션 · d 날짜(글자 '‣'). 이름을 모르는 멘션은 \u0002번호\u0002 자리표시로 두고 nclipResolve가 채운다.
function nclipRich(C, arr) {
  let s = ''
  for (const seg of Array.isArray(arr) ? arr : []) {
    if (!Array.isArray(seg)) continue
    const text = str(seg[0]), anns = Array.isArray(seg[1]) ? seg[1].filter(Array.isArray) : []
    const ann = (k) => anns.find((a) => a[0] === k)
    const e = ann('e'), p = ann('p'), u = ann('u'), d = ann('d')
    let inner
    if (e) { const tex = str(e[1]).trim(); inner = tex ? `<span data-tex="${escapeHtml(tex)}">${escapeHtml(tex)}</span>` : '' }
    else if (d) inner = nclipDate(d[1]) || nclipPend(C, { kind: '?' })
    else if (p) { const nid = notionId(p[1]), t = C.titles.get(nid); inner = t ? `<a href="${escapeHtml(nclipUrl(nid))}">${escapeHtml(t)}</a>` : nclipPend(C, { kind: 'p', nid }) }
    else if (u) {
      const nid = notionId(u[1]), who = nid && peopleOf().find((x) => x.notion === nid) // 노션에서 가져온 문서면 그 구성원
      inner = who ? `<span data-person="${escapeHtml(who.id)}">@${escapeHtml(personLabel(who))}</span>` : nclipPend(C, { kind: 'u', nid })
    } else if (text === '‣') { const lm = ann('lm'), v = lm && isObj(lm[1]) ? lm[1] : {}; inner = nclipPend(C, { kind: '?', url: httpUrl(str(v.href) || str(v.url)) }) }
    else inner = escapeHtml(text).replace(/\n/g, '<br>')
    if (!inner) continue
    if (!e) {
      if (ann('c')) inner = `<code>${inner}</code>`
      if (ann('s')) inner = `<s>${inner}</s>`
      if (ann('_')) inner = `<u>${inner}</u>`
      if (ann('i')) inner = `<i>${inner}</i>`
      if (ann('b')) inner = `<b>${inner}</b>`
    }
    const h = ann('h'), col = h ? nclipColor(h[1]) : null
    if (col) inner = `<span data-color="${col}">${inner}</span>`
    const a = ann('a'), href = a ? nclipHref(a[1]) : ''
    if (href && !p) inner = `<a href="${escapeHtml(href)}">${inner}</a>`
    s += inner
  }
  return s
}
function nclipHref(href) {
  href = str(href).trim()
  if (!href || href.startsWith('#')) return '' // 페이지 안의 블록 앵커: offidia에서는 #p/… 경로와 겹친다
  if (href.startsWith('/')) href = 'https://www.notion.so' + href
  return safeHref(href) || ''
}
/** 날짜 멘션 { type, start_date, start_time?, end_date?, end_time? } → 날짜 칩(기간이면 둘) */
function nclipDate(v) {
  if (!isObj(v)) return ''
  const at = (d, t) => notionDate(str(d) + (/^\d{1,2}:\d{2}$/.test(str(t)) ? 'T' + str(t).padStart(5, '0') : ''))
  const a = at(v.start_date, v.start_time), b = at(v.end_date, v.end_time)
  return a ? notionChip(a) + (b ? ' → ' + notionChip(b) : '') : ''
}
function nclipPend(C, m) { C.pend.push(m); return `\u0002${C.pend.length - 1}\u0002` }
const NCLIP_PEND = /\u0002(\d+)\u0002/g
/** 자리표시 → 멘션. 블록 글을 정규식으로 바꿔(자리표시 = (.+?)) 같은 클립보드의 HTML 블록 글에서 이름을 찾는다. */
function nclipResolve(C, out) {
  if (!C.pend.length) return
  const texts = nclipHtmlBlocks(C).flatMap((b) => [b.html, b.caption, ...(b.rows || []).flat()]).filter((s) => typeof s === 'string' && s).map((s) => nclipKey(htmlToText(s)))
  for (const b of out) mapBlockHtml(b, (s) => (s.includes('\u0002') ? nclipResolveHtml(C, s, texts) : s))
}
function nclipResolveHtml(C, html, texts) {
  // 날짜 칩의 글은 노션 HTML("@2026년 12월 15일" 같은)과 다르게 쓰므로 아무 글이나 맞게 한다
  const key = nclipKey(htmlToText(html.replace(/<time\b[^>]*>[\s\S]*?<\/time>/g, '\u0003')))
  const labels = new Map(), ids = [...key.matchAll(NCLIP_PEND)].map((m) => +m[1])
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\u0003/g, '.+?')
  const parts = key.split(/\u0002\d+\u0002/).map(esc)
  try {
    const re = new RegExp('^' + parts.join('(.+?)') + '$')
    for (const t of texts) { const m = re.exec(t); if (m) { ids.forEach((k, i) => labels.set(k, m[i + 1].trim())); break } }
  } catch { /* 너무 긴 글 */ }
  return html.replace(NCLIP_PEND, (m0, k) => {
    const m = C.pend[+k] || {}, label = str(labels.get(+k))
    if (m.kind === 'p') return `<a href="${escapeHtml(nclipUrl(m.nid))}">${escapeHtml(label || tt('제목 없음'))}</a>`
    if (m.kind === 'u') return escapeHtml('@' + (label.replace(/^@/, '') || 'Anonymous')) // 노션도 이름을 모르면 Anonymous라고 쓴다
    if (m.url) return `<a href="${escapeHtml(m.url)}">${escapeHtml(label || m.url)}</a>`
    return escapeHtml(label)
  })
}

// ---- 빈 자리 채우기: 블록 기록과 HTML 블록의 차례 맞추기 ----
/** 맞춰 볼 글: 공백을 하나로, $는 뺀다(HTML에서는 인라인 수식이 $식$으로 남는다) */
const nclipKey = (s) => str(s).replace(/\$/g, '').replace(/\s+/g, ' ').trim()
function nclipKeyOf(b) {
  if (b.type === 'image') return 'img:' + (/^https?:/i.test(b.src) ? b.src : '')
  if (b.type === 'table') return 'tbl:' + b.rows.map((r) => r.map((c) => nclipKey(htmlToText(c))).join('|')).join('/')
  if (b.type === 'divider') return '<hr>'
  if (b.type === 'equation') return nclipKey(b.tex)
  if (b.type === 'code') return nclipKey(b.text)
  if (MEDIA_TYPES.has(b.type)) return nclipKey(htmlToText(b.caption) || b.title || b.url || b.src)
  return nclipKey(htmlToText(b.html))
}
/** 공통 부분 수열 → [[a 위치, b 위치], …]. ''는 무엇과도 맞지 않는다. 너무 크면 맞추지 않는다. */
function nclipLcs(a, b) {
  const n = a.length, m = b.length
  if (!n || !m || n * m > 4e6) return []
  const W = m + 1, dp = new Uint32Array((n + 1) * W)
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * W + j] = a[i] && a[i] === b[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1])
  const out = []
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] && a[i] === b[j]) { out.push([i, j]); i++; j++ } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) i++; else j++
  }
  return out
}
/** 빈 자리 → 앞뒤에서 맞춘 HTML 블록 사이에 남은 HTML 블록(한 구간에 빈 자리가 여럿이면 첫 자리가 다 가진다) */
function nclipFill(C, out) {
  if (!out.some((x) => x[NHOLE])) return out
  const H = nclipHtmlBlocks(C), jk = [], jpos = []
  out.forEach((x, i) => { if (x[NHOLE]) return; for (const k of [C.keys.has(x) ? C.keys.get(x) : nclipKeyOf(x), ...(C.extra.get(x) || [])]) if (k) { jk.push(k); jpos.push(i) } })
  const pairs = nclipLcs(jk, H.map(nclipKeyOf)), used = new Set(pairs.map((p) => p[1]))
  const res = []
  out.forEach((x, i) => {
    if (!x[NHOLE]) { res.push(x); return }
    let lo = -1, hi = H.length
    for (const [ji, hj] of pairs) { if (jpos[ji] < i) lo = hj; else if (jpos[ji] > i) { hi = hj; break } }
    const got = []
    for (let k = lo + 1; k < hi; k++) if (!used.has(k)) { used.add(k); got.push(H[k]) }
    if (!got.length) return
    const base = Math.min(...got.map(indentOf))
    for (const g of got) { setIndent(g, indentOf(g) - base + x.indent); res.push(g) }
  })
  return res
}

// ---- 글자 일부 · 표 칸 ----
/** 글자 일부 복사: { editing: 블록 전체의 글, selection: { startIndex, endIndex } } → 인라인 HTML */
function notionClipText(raw, plain, html) {
  let v
  try { v = JSON.parse(raw) } catch { return '' }
  if (!isObj(v) || !Array.isArray(v.editing)) return ''
  const sel = isObj(v.selection) ? v.selection : null
  let segs = v.editing
  if (sel && Number.isInteger(sel.startIndex) && Number.isInteger(sel.endIndex) && sel.endIndex > sel.startIndex) {
    segs = nclipSlice(v.editing, sel.startIndex, sel.endIndex, false)
    // 위치를 글자(코드 포인트)로 세는 판이면 평문과 맞지 않는다 → 코드 포인트로 다시 자른다
    const flat = nclipPlain(segs)
    if (plain && !/[‣⁍]/.test(flat) && nclipKey(flat) !== nclipKey(plain)) segs = nclipSlice(v.editing, sel.startIndex, sel.endIndex, true)
  }
  const C = notionClipCtx(new Map(), html)
  const out = nclipRich(C, segs)
  return C.pend.length ? nclipResolveHtml(C, out, [nclipKey(plain)]) : out
}
/** 서식 있는 글의 [a, b) 부분. cp: 위치를 코드 포인트로 센다(아니면 UTF-16) */
function nclipSlice(arr, a, b, cp) {
  const len = cp ? (s) => [...s].length : (s) => s.length
  const cut = cp ? (s, x, y) => [...s].slice(x, y).join('') : (s, x, y) => s.slice(x, y)
  const out = []
  let at = 0
  for (const seg of arr) {
    if (!Array.isArray(seg)) continue
    const t = str(seg[0]), n = len(t), s = Math.max(a, at), e = Math.min(b, at + n)
    if (e > s) out.push([cut(t, s - at, e - at), ...seg.slice(1, 2)])
    at += n
  }
  return out
}
/** 표 칸 하나만 복사했을 때: 글로 넣는다(여러 칸은 HTML의 표가 낫다 — 칸 색까지 온다) */
function notionClipCell(raw, html) {
  let v
  try { v = JSON.parse(raw) } catch { return '' }
  if (!Array.isArray(v) || v.length !== 1 || !Array.isArray(v[0]) || v[0].length !== 1 || !Array.isArray(v[0][0])) return ''
  return nclipRich(notionClipCtx(new Map(), html), v[0][0][0])
}

// ---- 노션 HTML 고치기 ----
/** 노션이 마크다운으로 만든 HTML: "<aside>" … "</aside>" 글자 문단 → <aside>(콜아웃), "$$ 식 $$" 문단 → 블록 수식 */
function notionHtmlFix(html) {
  if (!/<!--\s*notionvc:/.test(html) || !/&lt;aside&gt;|\$\$/.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const p of doc.body.querySelectorAll('p')) {
    const t = p.textContent.trim(), m = t.match(/^\$\$([\s\S]+)\$\$$/)
    if (m && m[1].trim()) { const s = doc.createElement('span'); s.setAttribute('data-tex', m[1].trim()); p.replaceChildren(s) }
  }
  const isP = (n) => n && n.nodeType === 1 && n.tagName === 'P'
  const isOpen = (n) => isP(n) && /^\s*<aside>/.test(n.textContent)
  const isClose = (n) => isP(n) && n.textContent.trim() === '</aside>'
  const strip = (p) => { // 앞의 "<aside>" 글자와 바로 뒤 줄바꿈을 걷는다. 같은 문단에서 닫히면 그것도
    const first = doc.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode()
    if (first) first.data = first.data.replace(/^\s*<aside>\s*/, '')
    while (p.firstChild && ((p.firstChild.nodeType === 3 && !p.firstChild.data.trim()) || p.firstChild.nodeName === 'BR')) p.firstChild.remove()
    const last = p.lastChild, closed = !!last && last.nodeType === 3 && /<\/aside>\s*$/.test(last.data)
    if (closed) last.data = last.data.replace(/\s*<\/aside>\s*$/, '')
    return closed
  }
  const fill = (aside, list, i) => {
    const closed = strip(list[i])
    if (list[i].textContent.trim() || list[i].querySelector('img')) aside.append(list[i]); else list[i].remove()
    if (closed) return i + 1
    for (let k = i + 1; k < list.length; k++) {
      const n = list[k]
      if (isClose(n)) { n.remove(); return k + 1 }
      if (isOpen(n)) { const inner = doc.createElement('aside'); aside.append(inner); k = fill(inner, list, k) - 1; continue }
      if (n.nodeType === 1) fix(n)
      aside.append(n)
    }
    return list.length
  }
  const fix = (parent) => {
    const list = Array.from(parent.childNodes)
    for (let i = 0; i < list.length; i++) {
      const n = list[i]
      if (!isOpen(n)) { if (n.nodeType === 1) fix(n); continue }
      const aside = doc.createElement('aside')
      n.before(aside)
      i = fill(aside, list, i) - 1
    }
  }
  fix(doc.body)
  return doc.body.innerHTML
}
