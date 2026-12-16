// ---- 클라우드 공급자: Dropbox --------------------------------------------------------
// 앱: https://www.dropbox.com/developers/apps → Create app → Scoped access · App folder.
//   Permissions 탭에서 files.metadata.read · files.content.read · files.content.write를 켠다(account_info.read는 기본).
//   Settings 탭의 App key만 쓴다. App secret은 쓰지 않고(PKCE), 리다이렉트 주소도 등록하지 않는다.
// 로그인: PKCE + 리다이렉트 없음 → Dropbox가 허용 뒤 코드를 보여 주고, 사용자가 붙여넣는다.
//   token_access_type=offline이라 갱신 토큰을 받고, 짧은 접근 토큰(약 4시간)은 비밀키 없이 다시 받는다.
// 파일: 읽기 · 정보는 "id:…"로 가리킨다(이름을 바꾸거나 옮겨도 따라간다). 쓰기는 정보에서 받은 지금 경로로 한다. 버전은 rev.
// 쓰기: mode=update(rev) + strict_conflict → 그 사이 바뀌었으면 409 path/conflict → ConflictError(기존 충돌 처리).
const DBX_API = 'https://api.dropboxapi.com', DBX_CONTENT = 'https://content.dropboxapi.com'
/** Dropbox-API-Arg 머리글은 ASCII만 받는다: JSON의 비ASCII 글자를 \uXXXX로 적는다 */
const dbxArg = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
function dbxMeta(m) {
  m = isObj(m) ? m : {}
  return { id: str(m.id), name: str(m.name), path: str(m.path_display) || str(m.path_lower), rev: str(m.rev), size: +m.size || 0, modified: Date.parse(m.server_modified) || 0 }
}
const dbxSummary = (res) => { const j = res.json(); return str(j && j.error_summary) || (j && isObj(j.error) ? str(j.error['.tag']) : '') }
/** 실패 응답 → 알맞은 오류 */
function dbxCheck(res, what) {
  if (res.ok) return res
  const sum = dbxSummary(res)
  if (res.status === 409) {
    if (/not_found/.test(sum)) throw cloudError('NotFoundError', tt('Dropbox에서 파일을 찾을 수 없습니다'))
    if (/conflict/.test(sum)) throw cloudError('ConflictError', tt('Dropbox의 파일이 그 사이 다른 곳에서 바뀌었습니다'))
    if (/insufficient_space/.test(sum)) throw cloudError('QuotaExceededError', tt('Dropbox 저장 공간이 부족합니다'))
  }
  if (res.status === 429 || res.status >= 500) throw cloudError('NetworkError', tt('Dropbox가 잠시 응답하지 않습니다'))
  throw new Error(tt('Dropbox {what} 실패: HTTP {status}', { what, status: res.status }) + (sum ? ' · ' + sum : res.body ? ' · ' + res.body.slice(0, 160) : ''))
}
async function dbxRpc(path, arg, what) {
  const res = await cloudCall('dropbox', (tok) => cloudFetch(DBX_API + '/2/' + path, { method: 'POST',
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(arg) }))
  return dbxCheck(res, what)
}
// 한 번에 올릴 수 있는 크기는 150MB다(files/upload). 그보다 큰 문서(자산 블록이 든 큰 문서 — core-fileformat.js)는 이만큼씩 나눠 올린다(upload session)
const DBX_UP = { chunk: 128 << 20 }
/** 올리기. data: 글이나 Blob. arg: files/upload의 인자(path · mode …) — 나눠 올릴 때는 마지막 finish의 commit이 된다.
 *  onProgress(sent, total): 파일 전체에서 올린 바이트(나눠 올릴 때도 조각마다가 아니라 전체로 센다) */
async function dbxUpload(arg, data, what, onProgress) {
  const size = utf8Len(data), C = DBX_UP.chunk
  const send = (ep, a, body, base = 0) => cloudCall('dropbox', (tok) => cloudFetch(DBX_CONTENT + '/2/files/' + ep, { method: 'POST', timeout: CLOUD_UPLOAD_TIMEOUT,
    progress: onProgress && ((n) => onProgress(base + n, size)),
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': dbxArg(a) }, body }))
  if (size <= C) return dbxMeta(dbxCheck(await send('upload', arg, data), what).json())
  const b = typeof data === 'string' ? new Blob([data]) : data
  const id = str((dbxCheck(await send('upload_session/start', { close: false }, b.slice(0, C)), what).json() || {}).session_id)
  if (!id) throw new Error(tt('Dropbox {what} 실패: HTTP {status}', { what, status: 200 }) + ' · session_id')
  let off = C
  for (; off + C < size; off += C) dbxCheck(await send('upload_session/append_v2', { cursor: { session_id: id, offset: off }, close: false }, b.slice(off, off + C), off), what)
  return dbxMeta(dbxCheck(await send('upload_session/finish', { cursor: { session_id: id, offset: off }, commit: arg }, b.slice(off), off), what).json())
}
async function dbxStat(ref, signal) {
  const m = dbxCheck(await cloudCall('dropbox', (tok) => cloudFetch(DBX_API + '/2/files/get_metadata', { method: 'POST', signal,
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ref.id }) })), tt('파일 정보', null, 'op')).json()
  if (!isObj(m) || m['.tag'] !== 'file') throw cloudError('NotFoundError', tt('Dropbox에서 파일을 찾을 수 없습니다'))
  return dbxMeta(m)
}
async function dbxToken(params, what) {
  const res = await cloudFetch(DBX_API + '/oauth2/token', { method: 'POST', body: new URLSearchParams(params) })
  const j = res.json() || {}
  if (res.ok && j.access_token) return j
  const why = str(j.error_description) || str(j.error)
  if (res.status === 400 || res.status === 401) throw cloudError('NotAllowedError', tt('Dropbox {what} 실패', { what }) + (why ? ` (${why})` : ''))
  throw cloudError('NetworkError', tt('Dropbox {what} 실패 (HTTP {status})', { what, status: res.status }))
}

CLOUD.dropbox = {
  name: 'Dropbox',
  login: 'code',
  where: tt('Dropbox 앱 폴더(앱 › 등록한 앱 이름)'),
  blurb: tt('등록한 앱의 폴더(Dropbox › 앱 › 앱 이름)에만 접근합니다. 로그인 뒤 나오는 코드를 붙여넣으면 됩니다.'),
  consoleUrl: 'https://www.dropbox.com/developers/apps',
  consoleName: tt('Dropbox 개발자 페이지'),
  fields: [{ key: 'appKey', label: 'App key', hint: tt('예: a1b2c3d4e5f6g7h') }],
  setup: [
    tt('Create app → Scoped access · App folder를 고르고 앱 이름을 정합니다.'),
    tt('Permissions 탭에서 files.metadata.read · files.content.read · files.content.write를 켜고 Submit을 누릅니다.'),
    tt('Settings 탭의 App key를 아래에 붙여넣습니다. App secret과 리다이렉트 주소는 필요 없습니다.'),
  ],
  // 401 가운데 토큰을 새로 받아도 소용없는 것: 앱 권한(scope)을 켜지 않은 경우
  fatal401: (res) => /missing_scope/.test(dbxSummary(res)),
  errText: (res) => (/missing_scope/.test(dbxSummary(res)) ? tt('앱의 Permissions 탭에서 파일 권한을 켜세요') : dbxSummary(res)),
  /** 로그인 1단계: 허용 페이지 주소(PKCE) */
  async authStart(app) {
    const verifier = pkceVerifier()
    let challenge = verifier, method = 'plain'
    if (crypto.subtle) { challenge = await pkceChallenge(verifier); method = 'S256' }
    const q = new URLSearchParams({ client_id: app.appKey, response_type: 'code', token_access_type: 'offline', code_challenge: challenge, code_challenge_method: method })
    return { verifier, url: 'https://www.dropbox.com/oauth2/authorize?' + q }
  },
  /** 로그인 2단계: 붙여넣은 코드 → 토큰 */
  async authFinish(app, st, code) {
    const j = await dbxToken({ code, grant_type: 'authorization_code', code_verifier: st.verifier, client_id: app.appKey }, tt('로그인', null, 'op'))
    if (!j.refresh_token) throw new Error(tt('Dropbox가 갱신 토큰을 주지 않았습니다'))
    return { refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (+j.expires_in || 14400) * 1000 }
  },
  async refresh(app, refresh) {
    const j = await dbxToken({ grant_type: 'refresh_token', refresh_token: refresh, client_id: app.appKey }, tt('토큰 갱신', null, 'op'))
    return { access: j.access_token, exp: Date.now() + (+j.expires_in || 14400) * 1000 }
  },
  async revoke(auth) {
    if (auth.access) await cloudFetch(DBX_API + '/2/auth/token/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + auth.access } })
  },
  async account() {
    const j = (await dbxRpc('users/get_current_account', null, tt('계정 정보', null, 'op'))).json() || {}
    return str(j.email) || str(isObj(j.name) && j.name.display_name)
  },
  /** 앱 폴더의 HTML 파일들(최근 것부터) */
  async list() {
    let j = (await dbxRpc('files/list_folder', { path: '', limit: 500 }, tt('목록', null, 'op'))).json() || {}
    const all = [...(j.entries || [])]
    for (let n = 0; j.has_more && j.cursor && n < 20; n++) {
      j = (await dbxRpc('files/list_folder/continue', { cursor: j.cursor }, tt('목록', null, 'op'))).json() || {}
      all.push(...(j.entries || []))
    }
    return all.filter((e) => isObj(e) && e['.tag'] === 'file' && /\.html?$/i.test(str(e.name))).map(dbxMeta).sort((a, b) => b.modified - a.modified)
  },
  stat: dbxStat,
  async read(ref, known, signal, as) {
    const res = dbxCheck(await cloudCall('dropbox', (tok) => cloudFetch(DBX_CONTENT + '/2/files/download', { method: 'POST', timeout: CLOUD_UPLOAD_TIMEOUT, signal, as,
      headers: { Authorization: 'Bearer ' + tok, 'Dropbox-API-Arg': dbxArg({ path: ref.id }) } })), tt('내려받기', null, 'op'))
    let m = null
    try { m = JSON.parse(res.headers.get('dropbox-api-result')) } catch { /* 머리글이 없으면 정보를 따로 묻는다 */ }
    return { text: res.body, ...(isObj(m) && m.rev ? dbxMeta(m) : await dbxStat(ref, signal)) }
  },
  /** 마지막으로 본 버전(rev)일 때만 쓴다. 그 사이 바뀌었으면 ConflictError */
  write(ref, data, rev, onProgress) {
    const mode = rev ? { '.tag': 'update', update: rev } : { '.tag': 'overwrite' }
    return dbxUpload({ path: ref.path || ref.id, mode, autorename: false, mute: true, strict_conflict: true }, data, tt('저장', null, 'op'), onProgress)
  },
  /** 앱 폴더에 새 파일(같은 이름이 있으면 Dropbox가 이름 뒤에 번호를 붙인다) */
  create(name, data, onProgress) { return dbxUpload({ path: '/' + name, mode: { '.tag': 'add' }, autorename: true, mute: true }, data, tt('새 파일 올리기', null, 'op'), onProgress) },
}
