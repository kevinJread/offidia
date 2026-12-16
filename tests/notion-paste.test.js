// 노션에서 복사한 것 붙여넣기: 블록 기록(text/_notion-blocks-v3-production)을 읽고 빠진 것은 같은 클립보드의 HTML에서 채운다 ·
// 글자 일부(text/_notion-text-production) · 노션 HTML만 올 때(콜아웃 · 수식 글자 되돌리기, 인라인 코드)
// 기록 모양은 노션 웹(2026-12)에서 실제로 복사한 클립보드를 줄여 옮긴 것이다.
const { open, check, fails } = require('./lib/blocks-env')
const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const HEX = (n) => U(n).replace(/-/g, '')
const SPACE = 'bbbbbbbb-0000-4000-8000-000000000000'
const USER = 'cccccccc-0000-4000-8000-000000000001'
const rec = (n, type, properties, format, content) => ({ [U(n)]: { spaceId: SPACE, value: { id: U(n), type, ...(properties ? { properties } : null), ...(format ? { format } : null), ...(content ? { content: content.map(U) } : null), alive: true, space_id: SPACE } } })
const top = (n, ...recs) => ({ blockId: U(n), blockSubtree: { __version__: 3, block: Object.assign({}, ...recs) } })
const clip = {
  blocks: [
    top(1, rec(1, 'sub_header', { title: [['Plan']] }, { toggleable: true }, [2]),
      rec(2, 'text', { title: [['Bold', [['b']]], [' and '], ['green', [['h', 'teal']]], [' '], ['⁍', [['e', 'x^2']]], [' by '], ['‣', [['u', USER]]], [' on '], ['‣', [['d', { type: 'date', start_date: '2026-12-15' }]]], [' see '], ['‣', [['p', U(50), SPACE]]]] }, { block_color: 'teal_background' })),
    top(3, rec(3, 'callout', { title: [['Note']] }, { page_icon: '⚠️', block_color: 'red_background' })),
    top(4, rec(4, 'equation', { title: [['E=mc^2']] })),
    top(5, rec(5, 'table', null, { table_block_column_order: ['a', 'b'], table_block_column_header: false, table_block_row_header: true, table_block_column_format: { a: { width: 120, color: 'blue_background' } } }, [6, 7]),
      rec(6, 'table_row', { a: [['k1']], b: [['v1', [['i']]]] }, { block_color: 'yellow_background' }), rec(7, 'table_row', { a: [['k2']], b: [['v2']] })),
    top(8, rec(8, 'column_list', null, null, [9, 10]), rec(9, 'column', null, { column_ratio: 0.25 }, [11]), rec(10, 'column', null, { column_ratio: 0.75 }, [12]),
      rec(11, 'text', { title: [['Left']] }), rec(12, 'text', { title: [['Right']] })),
    top(13, rec(13, 'transclusion_container', null, null, [14])), // 동기화 블록 원본: 안의 기록은 오지 않는다
    top(15, rec(15, 'transclusion_reference', null, { transclusion_reference_pointer: { id: U(13), table: 'block', spaceId: SPACE } })),
    { blockId: U(16) }, // 하위 페이지: 기록이 통째로 빠진다
    top(17, rec(17, 'image', { source: [['attachment:f00d:pic.png']], title: [['pic.png']], caption: [['A cat']] }, { block_width: 300 })),
    top(18, rec(18, 'code', { title: [['let x = 1']], language: [['JavaScript']] })),
    top(19, rec(19, 'callout', { title: [['Idea']] }, { page_icon: '/icons/lightbulb_yellow.svg' })), // 노션 기본 아이콘
  ],
  action: 'copy', wasContiguousSelection: true,
}
// 노션이 같은 복사에 함께 넣는 HTML(마크다운을 옮긴 것)
const clipHtml = `<meta charset="utf-8"><h2>Plan</h2>
<p><strong>Bold</strong> and green $x^2$ by @Kim Lee on @December 15, 2026 see <a href="https://www.notion.so/Roadmap-${HEX(50)}?pvs=21">Roadmap</a></p>
<p>&lt;aside&gt;<br>
⚠️ Note</p>
<p>&lt;/aside&gt;</p>
<p>$$<br>
E=mc^2<br>
$$</p>
<table><thead><tr><th>k1</th><th>v1</th></tr></thead><tbody><tr><td>k2</td><td>v2</td></tr></tbody></table>
<p>Left</p>
<p>Right</p>
<p>Synced <em>text</em></p>
<p><a href="https://www.notion.so/Child-page-${HEX(16)}?pvs=21">Child page</a></p>
<p><img src="attachment:f00d:pic.png" alt="pic.png"></p>
<p>A cat</p>
<pre><code class="language-javascript">let x = 1</code></pre>
<p>&lt;aside&gt;<br>
Idea</p>
<p>&lt;/aside&gt;</p>
<!-- notionvc: 00000000-0000-4000-8000-000000000000 -->`
;(async () => {
  const { browser, page, errors, blocks, load } = await open()
  const types = (bl) => bl.map((b) => b.type + (b.indent ? ':' + b.indent : '')).join(' ')
  const paste = (data) => page.evaluate((d) => { const dt = new DataTransfer(); for (const [k, v] of Object.entries(d)) dt.setData(k, v); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, data)
  try {
    // 블록 기록
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': '## Plan', 'text/html': clipHtml, 'text/_notion-blocks-v3-production': JSON.stringify(clip) })
    await page.waitForTimeout(200)
    let bl = await blocks()
    console.log('   ' + types(bl))
    check('notion clip structure', types(bl) === 'h2 p:1 callout equation table columns column:1 p:2 column:1 p:2 synced p:1 synced p:1 p image code callout', types(bl))
    const at = (t, i = 0) => bl.filter((b) => b.type === t)[i]
    check('toggle heading', at('h2').toggle === true && at('h2').html === 'Plan', at('h2'))
    const p = bl[1]
    check('block color (teal → green)', p.color === 'green_bg', p.color)
    check('rich text: bold · color · inline math', p.html.startsWith('<b>Bold</b> and <span data-color="green">green</span> <span data-tex="x^2">x^2</span> by '), p.html)
    check('user mention name from html', p.html.includes(' by @Kim Lee on '), p.html)
    check('date mention chip', /<time data-date="2026-12-15">[^<]+<\/time>/.test(p.html), p.html)
    check('page mention title from html', p.html.endsWith(` see <a href="https://www.notion.so/${HEX(50)}">Roadmap</a>`), p.html)
    check('callout', at('callout').icon === '⚠️' && at('callout').html === 'Note' && at('callout').color === 'red_bg', at('callout'))
    check('equation', at('equation').tex === 'E=mc^2', at('equation'))
    const t = at('table')
    check('table: no header row, header column', !t.hrow && t.hcol === true && JSON.stringify(t.rows) === JSON.stringify([['k1', '<i>v1</i>'], ['k2', 'v2']]), t)
    check('table: row color before column color, width', JSON.stringify(t.bg) === JSON.stringify([['yellow_bg', 'yellow_bg'], ['blue_bg', '']]) && t.colW[0] === 120, { bg: t.bg, colW: t.colW })
    check('columns: ratio → width', at('column').w === 0.5 && at('column', 1).w === 1.5, [at('column'), at('column', 1)])
    const s0 = at('synced'), s1 = at('synced', 1)
    check('synced original filled from html', s0.orig === true && bl[bl.indexOf(s0) + 1].html === 'Synced <i>text</i>', bl.slice(bl.indexOf(s0), bl.indexOf(s0) + 2))
    check('synced copy follows original', !s1.orig && s1.sync === s0.sync && bl[bl.indexOf(s1) + 1].html === 'Synced <i>text</i>', s1)
    check('sub-page link from html', bl[bl.indexOf(s1) + 2].html === `<a href="https://www.notion.so/${HEX(16)}">Child page</a>`, bl[bl.indexOf(s1) + 2])
    const img = at('image')
    check('uploaded image → notion address, caption, width', img.src.startsWith('https://www.notion.so/image/attachment%3Af00d%3Apic.png?table=block&id=' + U(17)) && img.caption === 'A cat' && img.width === 300, img)
    check('code', at('code').text === 'let x = 1' && at('code').lang === 'javascript', at('code'))
    check('notion icon → line icon', at('callout', 1).icon === 'icon:lightbulb:yellow' && at('callout', 1).html === 'Idea', at('callout', 1))
    // 문서 구성원에 같은 노션 사용자가 있으면 사람 칩으로
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.evaluate(([u]) => { const d = window.offidia.doc(); d.people = [{ id: 'u1', name: 'Kim Lee', notion: u.replace(/-/g, '') }]; window.offidia.loadDoc(d); location.hash = '#p/p1' }, [USER])
    await page.waitForTimeout(100)
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': '## Plan', 'text/html': clipHtml, 'text/_notion-blocks-v3-production': JSON.stringify({ blocks: [clip.blocks[0]], action: 'copy' }) })
    bl = await blocks()
    check('user mention → person chip', bl[1] && bl[1].html.includes(' by <span data-person="u1">@Kim Lee</span> on '), bl[1])

    // 글자 일부: 블록 전체 글 + 고른 범위(UTF-16) → 캐럿 자리에 서식 그대로
    await load([{ id: 'a', type: 'p', html: 'X' }])
    await page.click('[data-edit="a"]'); await page.keyboard.press('End')
    const editing = [['😀 '], ['bold', [['b']]], [' and '], ['code', [['c']]], [' end', [['h', 'orange_background']]]]
    await paste({ 'text/plain': '😀 bold and co', 'text/html': '<span>…</span>', 'text/_notion-text-production': JSON.stringify({ blockType: 'text', editing, selection: { startIndex: 0, endIndex: 14 }, action: 'copy' }) })
    bl = await blocks()
    check('partial text: inline, formatted', bl.length === 1 && bl[0].html === 'X😀 <b>bold</b> and <code>co</code>', bl)
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': 'de en', 'text/html': '<span>…</span>', 'text/_notion-text-production': JSON.stringify({ blockType: 'text', editing, selection: { startIndex: 14, endIndex: 19 }, action: 'copy' }) })
    bl = await blocks()
    check('partial text: background color', bl[0].html === '<code>de</code><span data-color="orange_bg"> en</span>', bl[0].html)

    // 노션 HTML만(블록 기록을 못 읽는 곳): 콜아웃 · 수식 글자를 되돌리고, 인라인 코드 칸이 문단을 끊지 않는다
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': 'x', 'text/html': '<h2>T</h2>\n<p>&lt;aside&gt;<br>\n💡 Tip <strong>here</strong></p>\n<p>more</p>\n<p>&lt;/aside&gt;</p>\n<p>$$<br>\na+b<br>\n$$</p>\n<p>after</p>\n<!-- notionvc: 00000000-0000-4000-8000-000000000000 -->' })
    bl = await blocks()
    check('html only: callout and equation', types(bl) === 'h2 callout equation p' && bl[1].icon === '💡' && bl[1].html === 'Tip <b>here</b><br>more' && bl[2].tex === 'a+b', bl) // 콜아웃 안 문단은 줄바꿈으로(HTML 콜아웃 공통)
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': 'run npm i now', 'text/html': '<span>run </span><div class="notion-inline-code-container" style="display:inline"><span style="font-family:monospace;color:rgba(207, 81, 72, 1)">npm i</span></div><span data-notion-highlight="teal"> now</span><!-- notionvc: 0 -->' })
    bl = await blocks()
    check('html only: inline code stays inline', bl.length === 1 && bl[0].html === 'run <code>npm i</code><span data-color="green"> now</span>', bl)

    // 다른 곳의 HTML은 그대로: "<aside>" 글자도 노션 표시가 없으면 글이다
    await load([{ id: 'a', type: 'p', html: '' }])
    await page.click('[data-edit="a"]')
    await paste({ 'text/plain': 'x', 'text/html': '<p>&lt;aside&gt;</p><p>b</p>' })
    bl = await blocks()
    check('non-notion html untouched', types(bl) === 'p p' && bl[0].html === '&lt;aside&gt;', bl)
  } catch (e) { check('no exception', false, e.stack) }
  check('no page errors', errors.filter((e) => !/notion\.so\/image|ERR_|CORS/.test(e)).length === 0, errors)
  await browser.close()
  process.exit(fails() ? 1 : 0)
})()
