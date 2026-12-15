// ===================================================================
// 앱 업데이트: GitHub 릴리즈에 새 버전이 있으면 상단 배지로 알리고, 눌러서 이 파일의 앱을 바꾼다
// ===================================================================
// 서버도 로그인도 쓰지 않는다. 세 단계다.
// · 확인: api.github.com 의 releases/latest(CORS 열림, 로그인 없이 IP마다 시간당 60번). 초안과 사전 릴리즈는 오지 않는다.
//   자동 확인은 부팅 몇 초 뒤, 12시간에 한 번. 결과는 localStorage(offidia:update)에 두어 오프라인이어도 알던 새 버전은 배지로 보인다.
//   file:// 로 연 HTML들은 저장소를 함께 쓰므로(Chrome) 확인도 함께 한 번이고, 비교는 파일마다 자기 APP_VERSION 과 한다.
//   업데이트 대화상자에서 자동 확인을 끌 수 있다(offidia:update-auto). 자동화 브라우저(navigator.webdriver: 테스트 · 에이전트)는
//   켜 두지 않은 한 자동 확인을 하지 않는다. 손으로 하는 확인(⋯ 메뉴 › 업데이트 확인)은 언제나 된다.
// · 받기: 릴리즈 첨부 파일(release-assets.githubusercontent.com)은 CORS 헤더가 없어 페이지에서 읽을 수 없다.
//   그래서 Publish(tools/release.mjs)는 빌드한 ophidian.html 을 넣은 릴리즈 커밋에 태그를 달고, 앱은 그 태그의 파일을
//   raw.githubusercontent.com(CORS 열림)에서 받는다. 받은 글이 offidia 앱인지, APP_VERSION 이 릴리즈 버전과 같은지 확인한다.
// · 바꾸기: 받은 새 앱(시작 문서가 든 배포본)의 문서 블록과 <title>만 지금 문서로 바꿔(docOut — 큰 문서는 자산 블록도) 파일 전체를 쓴다.
//   - 로컬 파일에 연결돼 있으면 그 파일에 쓴다. 그 파일이 이 페이지면 다시 열어 새 앱으로 띄운다.
//   - 연결이 없고 이 페이지가 file:// 이며 파일에 쓸 수 있는 브라우저면 먼저 연결한다(기억한 핸들 → 파일 선택).
//   - 그 밖(Firefox · Safari, 클라우드에 연결, 웹 주소로 연 페이지)은 새 파일을 내려받고, 지금 파일 대신 쓰라고 안내한다.
//   - 받지 못하면 릴리즈 페이지에서 내려받은 ophidian.html 을 골라(받은 파일로…) 같은 방법으로 바꾼다.
const UPDATE_REPO = 'kevinJread/offidia' // GitHub 저장소(소유자/이름). Publish 도 이 줄을 읽어 릴리즈할 곳을 정한다
const UPDATE_KEY = 'offidia:update' // 마지막 확인 { at, tag, version, name, notes, url, published } · 릴리즈가 없으면 { at, none: true }
const UPDATE_DONE_KEY = 'offidia:update-done' // 업데이트를 쓰고 다시 열기 직전 { version, name, path, at }: 다시 연 앱이 정말 그 버전인지 본다
const UPDATE_AUTO_KEY = 'offidia:update-auto' // true | false. 없으면 켜짐(자동화 브라우저는 꺼짐)
const UPDATE_EVERY = 12 * 3600e3 // 자동 확인 간격
const UPDATE_RETRY = 30 * 60e3 // 확인이 네트워크에서 실패했을 때 다시 해 보기까지
const UPDATE_API = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest'
const UPDATE_PAGE = 'https://github.com/' + UPDATE_REPO + '/releases'
const updateRawUrl = (tag) => 'https://raw.githubusercontent.com/' + UPDATE_REPO + '/' + encodeURIComponent(tag) + '/ophidian.html'
const UPD = { info: null, checking: null, timer: 0, tried: 0, busy: false }

// ---- 버전 ----
/** '1.2.3' · 'v1.2.3-beta.1' → { n: [1, 2, 3], pre: 'beta.1' }. 모르는 모양이면 null */
function verParse(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(str(v).trim())
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null
}
/** a가 b보다 새것이면 1, 같으면 0, 옛것이면 -1. 모르는 모양이 끼면 0 */
function verCmp(a, b) {
  const x = verParse(a), y = verParse(b)
  if (!x || !y) return 0
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i] ? 1 : -1
  if (x.pre === y.pre) return 0
  if (!x.pre || !y.pre) return x.pre ? -1 : 1 // 사전 릴리즈(1.5.0-beta)는 정식(1.5.0)보다 앞
  return x.pre > y.pre ? 1 : -1
}
/** 알고 있는 새 버전 정보(없으면 null) */
const updAvailable = () => { const i = UPD.info; return isObj(i) && !i.none && verCmp(i.version, APP_VERSION) > 0 ? i : null }
const updAutoOn = () => { const v = lsGet(UPDATE_AUTO_KEY, null); return v == null ? !navigator.webdriver : !!v }
function updError(name, message) { const e = new Error(message); e.name = name; return e }

// ---- 확인 ----
/** 업데이트 뒤 다시 열었는데 이 페이지가 여전히 예전 버전이면, 새 앱은 이름만 같은 다른 사본(저장에 연결된 파일)에 들어간 것이다.
 *  파일 핸들로는 경로를 알 수 없어 쓰기 전에는 가려낼 수 없으므로, 다시 연 뒤에 알린다 */
function updCheckReopen() {
  const d = lsGet(UPDATE_DONE_KEY, null)
  if (!isObj(d) || d.path !== location.pathname) return
  lsSet(UPDATE_DONE_KEY, null)
  if (Date.now() - (+d.at || 0) > 5 * 60e3 || str(d.version) === APP_VERSION) return
  setTimeout(() => void modal({ title: tt('업데이트가 다른 파일에 들어갔습니다'), body: h('div', null,
    h('p', null, tt('새 버전({version})은 저장에 연결된 파일 {name}에 썼지만, 지금 열린 파일은 그 파일이 아니어서 아직 {current}입니다. 이름이 같은 다른 사본(예: 내려받기 폴더의 파일)에 저장하고 있었습니다.', { version: str(d.version), name: str(d.name), current: APP_VERSION })),
    h('p', null, tt('이 파일을 쓰려면 편집을 누르고 지금 열려 있는 이 파일을 고른 뒤 다시 업데이트하세요. 아니면 새 버전이 든 그 사본을 여세요.'))) }), 300)
}
function updInit() {
  updCheckReopen()
  const saved = lsGet(UPDATE_KEY, null)
  UPD.info = isObj(saved) ? saved : null
  renderUpdateBadge()
  updSchedule()
  // 같은 저장소를 쓰는 다른 창(다른 offidia 파일)이 확인한 결과도 배지에 반영한다
  addEventListener('storage', (e) => {
    if (e.key !== UPDATE_KEY) return
    const v = lsGet(UPDATE_KEY, null)
    UPD.info = isObj(v) ? v : null
    renderUpdateBadge()
  })
}
function updSchedule() {
  clearTimeout(UPD.timer)
  if (!updAutoOn()) return
  const now = Date.now(), at = (UPD.info && +UPD.info.at) || 0
  const wait = Math.min(UPDATE_EVERY, Math.max(4000, at + UPDATE_EVERY - now, UPD.tried + UPDATE_RETRY - now))
  UPD.timer = setTimeout(() => {
    const last = (UPD.info && +UPD.info.at) || 0
    if (Date.now() - last < UPDATE_EVERY - 1000 || navigator.onLine === false) { UPD.tried = Date.now(); updSchedule(); return } // 다른 창이 이미 확인했거나 오프라인
    updCheck().catch(() => { /* 자동 확인의 실패는 조용히: 다음 차례에 다시 */ }).finally(updSchedule)
  }, wait)
}
/** releases/latest 를 묻고 결과를 저장한다(UPD.info). 실패하면 던진다. manual: 사람이 누른 확인이라 HTTP 캐시를 거치지 않는다 */
function updCheck({ manual = false } = {}) {
  if (UPD.checking) return UPD.checking
  UPD.tried = Date.now()
  UPD.checking = (async () => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000)
    let r, j = null
    try {
      r = await fetch(UPDATE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: manual ? 'no-store' : 'default', signal: ctl.signal })
      if (r.ok) j = await r.json().catch(() => null)
    } catch {
      throw updError('NetworkError', ctl.signal.aborted ? tt('GitHub이 응답하지 않습니다') : tt('GitHub에 연결할 수 없습니다(오프라인?)'))
    } finally { clearTimeout(timer) }
    if (r.status === 403 || r.status === 429) { // 요청 한도: 알던 정보는 두고 시각만 남겨 한동안 묻지 않는다
      updSave({ ...(UPD.info || { none: true }), at: Date.now() })
      throw updError('RateLimit', tt('GitHub 요청 한도를 넘었습니다. 한 시간쯤 뒤에 다시 시도하세요.'))
    }
    if (!r.ok && r.status !== 404) throw updError('HttpError', tt('GitHub 응답 오류 ({status})', { status: r.status }))
    let info = { at: Date.now(), none: true } // 404: 아직 릴리즈가 없다
    const tag = isObj(j) ? str(j.tag_name).trim() : ''
    if (verParse(tag)) {
      info = { at: Date.now(), tag, version: tag.replace(/^v/, ''), name: str(j.name), notes: str(j.body).slice(0, 20000),
        url: /^https:\/\/github\.com\//.test(str(j.html_url)) ? j.html_url : UPDATE_PAGE, published: str(j.published_at) }
    }
    updSave(info)
    return info
  })().finally(() => { UPD.checking = null })
  return UPD.checking
}
function updSave(info) { UPD.info = info; lsSet(UPDATE_KEY, info); renderUpdateBadge() }
/** ⋯ 메뉴 › 업데이트 확인 */
async function updManualCheck() {
  toast(tt('새 버전을 확인하는 중…'), 20000)
  let err = null
  try { await updCheck({ manual: true }) } catch (e) { err = e }
  hideToast()
  updSchedule()
  return openUpdateDialog(err)
}

// ---- 배지 · 메뉴 · 대화상자 ----
function renderUpdateBadge() {
  const el = ui.updBadge
  if (!el) return
  const i = updAvailable()
  el.hidden = !i
  if (!i) { el.textContent = ''; return }
  el.title = tt('새 버전 {version} — 눌러서 업데이트', { version: i.version })
  el.setAttribute('aria-label', el.title)
  el.replaceChildren(svgIcon('arrow-up'), h('span', null, tt('새 버전 {version}', { version: i.version })))
}
/** ⋯ 메뉴의 설정 칸 */
function updMenuItem() {
  const i = updAvailable()
  return i ? { label: tt('새 버전으로 업데이트…'), icon: 'arrow-up', hint: APP_VERSION + ' → ' + i.version, action: () => openUpdateDialog() }
    : { label: tt('업데이트 확인'), icon: 'refresh-cw', hint: 'v' + APP_VERSION, action: updManualCheck }
}
/** 새 앱을 어디에 쓰는가: 'file' 연결된 로컬 파일 · 서버(WebDAV)의 이 파일 · 'connect' 이 파일에 먼저 연결 · 'download' 새 파일 내려받기 */
function updMode() {
  if (F.handle && !F.handle.cloud) return 'file'
  if (!F.handle && hasFsa && location.protocol === 'file:' && !S.detached) return 'connect' // 새 문서는 이 파일의 문서가 아니다: 이 파일에 잇지 않고 내려받는다
  return 'download'
}
function updModeNote(mode) {
  return mode === 'file' ? tt('{name}의 앱 부분을 새 버전으로 바꿉니다. 문서 내용은 그대로 둡니다.', { name: F.handle.name })
    : mode === 'connect' ? tt('이 파일에 쓰기 권한을 주면 앱 부분을 새 버전으로 바꿉니다. 문서 내용은 그대로 둡니다.')
      : S.detached ? tt('지금 문서(새 문서)를 담은 새 버전 파일을 내려받습니다. 지금 열려 있는 파일은 바뀌지 않습니다.')
        : tt('지금 문서를 담은 새 버전 파일을 내려받습니다. 지금 파일 대신 그 파일을 여세요.')
}
/** 릴리즈 노트(Markdown)를 읽기 좋게: 제목 줄은 굵게, 목록 줄은 점, **굵게** · `코드` · [글](주소)는 글만 남긴다. 모두 글자로 넣는다(HTML로 읽지 않는다) */
function updNotesEl(md) {
  const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1')
  return h('div', { class: 'upd-notes' }, str(md).replace(/\r\n?/g, '\n').trim().split('\n').map((line) => {
    let m
    if ((m = /^#{1,6}\s+(.*)$/.exec(line))) return h('div', { class: 'upd-h' }, plain(m[1]))
    if ((m = /^\s*[-*+]\s+(.*)$/.exec(line))) return h('div', { class: 'upd-li' }, plain(m[1]))
    return line.trim() ? h('div', null, plain(line)) : h('div', { class: 'upd-gap' })
  }))
}
const updDate = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString(UI_LOCALE) : '' }
/** 업데이트 대화상자. 새 버전이 있으면 릴리즈 노트와 [업데이트], 없으면 지금 버전과 확인 결과. err: 방금 확인이 실패한 까닭 */
async function openUpdateDialog(err = null) {
  const i = updAvailable(), mode = updMode(), last = UPD.info
  const auto = h('input', { type: 'checkbox' })
  auto.checked = updAutoOn()
  auto.addEventListener('change', () => { lsSet(UPDATE_AUTO_KEY, auto.checked); updSchedule() })
  const parts = []
  if (i) {
    const date = updDate(i.published)
    parts.push(h('p', null, tt('지금 버전 {current} → 새 버전 {version}', { current: APP_VERSION, version: i.version }) + (date ? ' · ' + date : '')))
    if (i.notes.trim()) parts.push(updNotesEl(i.notes))
    parts.push(h('p', { class: 'x-note' }, updModeNote(mode)))
  } else {
    parts.push(h('p', null, err ? tt('업데이트를 확인하지 못했습니다: {error}', { error: err.message })
      : last && last.none ? tt('아직 올라온 릴리즈가 없습니다.') : tt('최신 버전을 쓰고 있습니다.')))
    parts.push(h('p', null, tt('지금 버전 {current}', { current: APP_VERSION })
      + (last && last.at ? ' · ' + tt('마지막 확인 {time}', { time: new Date(last.at).toLocaleString(UI_LOCALE) }) : '')))
  }
  parts.push(h('p', { class: 'x-note' }, h('a', { href: i ? i.url : UPDATE_PAGE, target: '_blank', rel: 'noopener' }, tt('GitHub에서 릴리즈 보기'))))
  parts.push(h('label', { class: 'x-row upd-auto' }, h('span', null, tt('시작할 때 새 버전 확인')), auto))
  const v = await modal({ title: i ? tt('새 버전 {version}', { version: i.version }) : tt('업데이트'), body: h('div', { class: 'upd-body' }, parts),
    actions: i
      ? [{ label: tt('받은 파일로…'), value: 'file' }, { label: tt('닫기'), value: null }, { label: mode === 'download' ? tt('새 버전 내려받기') : tt('업데이트'), value: 'go', primary: true }]
      : [{ label: tt('받은 파일로…'), value: 'file' }, { label: tt('다시 확인'), value: 'check' }, { label: tt('닫기'), value: null, primary: true }] })
  // 아래는 모두 단추 클릭(사용자 제스처) 안에서 이어진다: 파일 고르기 창 · 쓰기 권한 요청이 막히지 않는다
  if (v === 'go') return updFromRelease(i)
  if (v === 'file') return updFromFile()
  if (v === 'check') return updManualCheck()
}

// ---- 받기 ----
/** 받은 글이 offidia 앱인지 확인하고 그 앱 버전을 돌려준다. want가 있으면 그 버전이어야 한다 */
function updCheckHtml(html, want) {
  if (!str(html).slice(0, 4000).includes('<meta name="generator" content="offidia">') || !locateDocBlock(html)) throw updError('InvalidFile', tt('Ophidian 파일이 아닙니다'))
  const m = /\nconst APP_VERSION = '([^'\n]+)'/.exec(html)
  const v = m ? m[1] : ''
  if (!verParse(v)) throw updError('InvalidFile', tt('이 파일의 앱 버전을 알 수 없습니다(업데이트 기능이 없던 옛 파일?)'))
  if (want && v !== want) throw updError('InvalidFile', tt('받은 파일의 버전({got})이 릴리즈({want})와 다릅니다', { got: v, want }))
  return v
}
async function updFetch(info) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 90000)
  try {
    let r
    try { r = await fetch(updateRawUrl(info.tag), { cache: 'no-store', signal: ctl.signal }) } catch {
      throw updError('NetworkError', ctl.signal.aborted ? tt('내려받기가 너무 오래 걸립니다') : tt('GitHub에 연결할 수 없습니다(오프라인?)'))
    }
    if (r.status === 404) throw updError('NotFoundError', tt('릴리즈 {tag}에 ophidian.html이 없습니다. Publish 커맨드로 올린 릴리즈인지 확인하세요.', { tag: info.tag }))
    if (!r.ok) throw updError('HttpError', tt('새 버전을 받지 못했습니다 ({status})', { status: r.status }))
    const html = await r.text()
    updCheckHtml(html, info.version)
    return html
  } finally { clearTimeout(timer) }
}
/** 쓰기 대상(이 페이지 파일)에 잇는다. 클릭 안에서 불러야 한다. 이었으면 true */
async function updConnect() {
  const re = await rememberedHandle()
  if (re && (await adopt(re, true, false, true))) return true // 이 페이지 자신의 파일일 때만(아니면 아래에서 고르게 한다)
  if (IS_WINDOWS_PATH) await copyQuiet(FILE_PATH)
  toast(IS_WINDOWS_PATH ? tt('선택 창에서 지금 열려 있는 이 파일을 고르세요. 파일 경로를 클립보드에 복사했습니다(Ctrl+V).')
    : tt('선택 창에서 지금 열려 있는 이 파일을 고르세요.'), 6000)
  return pickAndAdopt(null)
}
async function updFromRelease(info) {
  if (UPD.busy || !info) return
  if (updMode() === 'connect' && !(await updConnect())) return
  UPD.busy = true
  let html
  try {
    toast(tt('새 버전 {version} 받는 중…', { version: info.version }), 90000)
    html = await updFetch(info)
  } catch (err) { UPD.busy = false; hideToast(); return updFailed(err) }
  return updInstall(html, info.version)
}
/** 릴리즈 페이지에서 내려받아 둔 ophidian.html 을 골라 업데이트한다. 클릭 안에서 불러야 한다(파일 고르기 창) */
function updFromFile() {
  const input = h('input', { type: 'file', accept: '.html,.htm,text/html', hidden: true })
  input.addEventListener('cancel', () => input.remove())
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0]
    input.remove()
    if (!f || UPD.busy) return
    let html, version
    try { html = await f.text(); version = updCheckHtml(html) } catch (err) { toast(tt('{name}: {error}', { name: f.name, error: err.message }), 5000); return }
    const newer = verCmp(version, APP_VERSION) > 0, mode = updMode()
    const v = await modal({ title: newer ? tt('받은 파일로 업데이트') : tt('같거나 낮은 버전입니다'), body: h('div', null,
      h('p', null, tt('지금 버전 {current} → 고른 파일 {version}', { current: APP_VERSION, version })),
      h('p', { class: 'x-note' }, updModeNote(mode))),
    actions: [{ label: tt('취소'), value: null }, { label: mode === 'download' ? tt('새 버전 내려받기') : newer ? tt('업데이트') : tt('그래도 바꾸기'), value: 'go', primary: newer, danger: !newer }] })
    if (v !== 'go' || UPD.busy) return
    if (mode === 'connect' && !(await updConnect())) return
    UPD.busy = true
    return updInstall(html, version)
  })
  document.body.append(input)
  input.click()
}

// ---- 바꾸기 ----
/** 새 앱(html)에 지금 문서를 담아 연결된 파일에 쓰거나 내려받는다. UPD.busy 를 켠 채로 부르고, 여기서 끈다 */
async function updInstall(html, version) {
  try {
    if (updMode() !== 'file') {
      hideToast()
      downloadHtml(await docOutData(docOut(html, S.doc)))
      await modal({ title: tt('새 버전을 내려받았습니다'), body: h('div', null,
        h('p', null, tt('내려받은 파일에 지금 문서와 새 버전({version}) 앱이 함께 들어 있습니다.', { version })),
        h('p', null, S.detached ? tt('내려받은 파일을 열어 새 문서를 이어서 쓰세요.') : tt('지금 열려 있는 파일을 내려받은 파일로 바꾼 뒤 그 파일을 여세요.'))) })
      return
    }
    const handle = F.handle
    await updWrite(html)
    // 이 페이지 자신의 파일에 썼으면 다시 열어 새 앱을 띄운다(서버의 파일은 언제나 이 페이지의 주소다). 새 문서가 쓰는 파일은 이 페이지의 파일이 아니다
    if (!S.detached && !handle.davTarget && (handle.dav || (handle.name === FILE_NAME && location.protocol === 'file:'))) {
      toast(tt('새 버전({version})으로 다시 엽니다…', { version }), 10000)
      lsSet(UPDATE_DONE_KEY, { version, name: handle.name, path: location.pathname, at: Date.now() })
      if (dirty()) draftPut() // 쓰는 사이 들어온 변경: 다시 열면 복구를 묻는다
      S.reloading = true // 떠나기 확인(beforeunload)을 건너뛴다
      location.reload()
    } else {
      hideToast()
      await modal({ title: tt('새 버전으로 바꿨습니다'), body: tt('{name}을(를) 새 버전({version})으로 바꿨습니다. 그 파일을 다시 열면 새 버전이 실행됩니다.', { name: handle.name, version }) })
    }
  } catch (err) {
    hideToast()
    void updFailed(err)
  } finally { UPD.busy = false }
}
/** 연결된 로컬 파일(또는 서버의 이 파일) 전체를 새 앱 + 지금 문서로 쓴다. 저장 엔진(sync-file.js)과 같은 줄(diskTask)에 서서 같은 규칙을 따른다 */
async function updWrite(html) {
  endRun()
  if (dirty()) await flush()
  return diskTask(async () => {
    const handle = F.handle
    if (!handle || handle.cloud) throw updError('NotConnected', tt('연결된 파일이 없습니다'))
    if (F.conflict) throw updError('Conflict', tt('파일과의 충돌을 먼저 해결하세요'))
    const changed = () => updError('Changed', tt('파일이 다른 곳에서 바뀌었습니다. 바뀐 내용을 불러온 뒤 다시 시도하세요.'))
    const rev = S.rev, o = docOut(html, S.doc), out = await docOutData(o) // 큰 문서는 Blob(core-fileformat.js)
    let after
    if (handle.save) { // 서버: "마지막으로 본 버전일 때만" 쓴다(sync-dav.js)
      try { after = await handle.save(out, F.stamp) } catch (err) { throw err && err.name === 'ConflictError' ? changed() : err }
    } else {
      if (!sameStamp(F.stamp, await handle.getFile())) throw changed()
      const w = await handle.createWritable()
      try { await w.write(out) } catch (err) { try { await w.abort() } catch { /* 무시 */ } throw err }
      await w.close()
      after = await handle.getFile()
    }
    if (F.handle !== handle) return
    F.shell = o.shell
    F.stamp = F.seen = stampOf(after)
    F.lastBody = o.body
    F.lastAssets = o.lastAssets
    F.size = o.size
    F.error = null
    F.savedAt = new Date()
    if (S.rev === rev) { S.savedRev = rev; F.firstPending = 0; clearDraft() }
  }).finally(renderStatus)
}
async function updFailed(err) {
  console.warn('[offidia] 업데이트 실패', err)
  const v = await modal({ title: tt('업데이트하지 못했습니다'), body: h('div', null,
    h('p', null, (err && err.message) || String(err)),
    h('p', null, tt('릴리즈 페이지에서 ophidian.html을 내려받은 뒤 “받은 파일로…”를 눌러 그 파일을 고르면 같은 방법으로 업데이트합니다.'))),
  actions: [{ label: tt('닫기'), value: null }, { label: tt('릴리즈 페이지 열기'), value: 'page' }, { label: tt('받은 파일로…'), value: 'file', primary: true }] })
  if (v === 'page') window.open((UPD.info && UPD.info.url) || UPDATE_PAGE, '_blank', 'noopener')
  if (v === 'file') updFromFile()
}
