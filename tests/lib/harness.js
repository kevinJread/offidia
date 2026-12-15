// 조작 테스트 공통 준비. tests/*.test.js 가 맨 위에서 require('./lib/harness') 로 쓴다.
//
// - 대상: 저장소 루트의 빌드된 ophidian.html (OFFIDIA_HTML 로 바꿀 수 있다). 원본은 읽기만 하고,
//   테스트마다 OS 임시 폴더에 전용 폴더를 만들어 그 안의 사본을 연다. 화면 캡처·내려받은 파일도 그 폴더에 쓰고 끝나면 지운다
//   (OFFIDIA_KEEP_TMP=1 이면 남긴다).
// - playwright-core 는 저장소에 없다. NODE_PATH(…/node_modules) 또는 OFFIDIA_PLAYWRIGHT(playwright-core 폴더나
//   그것이 든 node_modules 폴더)로 위치를 알려 준다. 브라우저는 OFFIDIA_CHROMIUM(실행 파일), 없으면 playwright 가
//   내려받아 둔 Chromium(headless shell 우선)을 찾는다.
// - 단언은 한 줄에 하나씩 "ok   이름" / "FAIL 이름 :: 값" 으로 찍는다. 실행기(tools/test.mjs)가 이 줄을 센다.
//   FAIL 이 하나라도 있으면 프로세스 종료 코드는 0이 아니다.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const TARGET = path.resolve(process.env.OFFIDIA_HTML || path.join(ROOT, 'ophidian.html'))
const FIXTURES = path.join(__dirname, '..', 'fixtures')

const GUIDE = [
  'playwright-core 를 찾지 못했습니다. 저장소 밖 아무 폴더에나 설치하고 위치를 알려 주세요.',
  '  mkdir ~/offidia-pw && cd ~/offidia-pw && npm init -y && npm i playwright-core',
  '  npx playwright-core install chromium        (Chromium 이 아직 없을 때)',
  '  NODE_PATH=~/offidia-pw/node_modules node tools/test.mjs',
  '    또는 OFFIDIA_PLAYWRIGHT=~/offidia-pw/node_modules/playwright-core',
  '  이미 있는 Chromium/Chrome 을 쓰려면 OFFIDIA_CHROMIUM=<실행 파일 경로>',
].join('\n')

// ---- playwright-core · 브라우저 찾기 ----
function findPlaywright() {
  const tries = []
  const env = process.env.OFFIDIA_PLAYWRIGHT
  if (env) { tries.push(env, path.join(env, 'playwright-core'), path.join(env, 'node_modules', 'playwright-core')) }
  tries.push('playwright-core', 'playwright')
  for (const t of tries) { try { const m = require(t); if (m && m.chromium) return m } catch {} }
  return null
}
function findChromium(pw) {
  const env = process.env.OFFIDIA_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  if (env) return fs.existsSync(env) ? env : null
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright'),
    path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'), path.join(os.homedir(), '.cache', 'ms-playwright'), path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')].filter(Boolean)
  const names = ['chrome-headless-shell.exe', 'chrome-headless-shell', 'headless_shell', 'chrome.exe', 'chrome', 'Chromium']
  const walk = (dir, depth) => {
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch { return null }
    for (const n of names) if (list.some((e) => e.isFile() && e.name === n)) return path.join(dir, n)
    if (depth > 0) for (const e of list) if (e.isDirectory()) { const r = walk(path.join(dir, e.name), depth - 1); if (r) return r }
    return null
  }
  for (const r of roots) {
    let dirs; try { dirs = fs.readdirSync(r) } catch { continue }
    const rank = (d) => (d.startsWith('chromium_headless_shell-') ? 0 : d.startsWith('chromium-') ? 1 : 9)
    for (const d of dirs.filter((d) => rank(d) < 9).sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, undefined, { numeric: true }))) {
      const hit = walk(path.join(r, d), 5); if (hit) return hit
    }
  }
  try { const p = pw.chromium.executablePath(); if (p && fs.existsSync(p)) return p } catch {}
  return null
}
function probe() {
  const pw = findPlaywright()
  if (!pw) return { ok: false, msg: GUIDE }
  const exe = findChromium(pw)
  if (!exe) return { ok: false, msg: 'Chromium 실행 파일을 찾지 못했습니다. `npx playwright-core install chromium` 을 돌리거나 OFFIDIA_CHROMIUM 으로 경로를 주세요.' }
  if (!fs.existsSync(TARGET)) return { ok: false, msg: `대상 파일이 없습니다: ${TARGET}\n  node tools/build.mjs 로 먼저 묶으세요.` }
  return { ok: true, pw, exe }
}
if (require.main === module) { // node tests/lib/harness.js --probe : 실행기가 준비 상태를 물을 때
  const r = probe()
  console.log(r.ok ? `playwright-core ok\nchromium ${r.exe}\ntarget ${TARGET}` : r.msg)
  process.exit(r.ok ? 0 : 3)
}
const env = probe()
if (!env.ok) { console.log(env.msg); process.exit(3) }

// ---- 임시 폴더와 사본 ----
const dir = process.env.OFFIDIA_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'offidia-test-')) // 실행기가 폴더를 정해 주면 그것을 쓴다(강제 종료돼도 실행기가 지운다)
fs.mkdirSync(dir, { recursive: true })
const tmp = (...name) => path.join(dir, ...name)
process.chdir(dir) // 상대 경로로 쓰는 화면 캡처 따위도 임시 폴더에 떨어지게
const url = (file) => 'file:///' + (path.isAbsolute(file) ? file : tmp(file)).replace(/\\/g, '/')
const fixture = (...name) => path.join(FIXTURES, ...name)
const DOC_OPEN = 'id="offidia-doc">', BOOT = 'boot()\n})();'
// 대상 html 을 고친 글을 돌려준다. empty: 문서 블록을 비운다(앱이 빈 문서로 시작). hook: 앱 스코프 안에서 식을 평가하는
// window.__ev / window.__x 를 심는다(내부 함수를 직접 부르는 테스트용).
function targetHtml({ empty = false, hook = false } = {}) {
  let s = fs.readFileSync(TARGET, 'utf8')
  if (empty) {
    const i = s.indexOf(DOC_OPEN); if (i < 0) throw new Error('offidia-doc 블록을 찾지 못했습니다')
    const a = i + DOC_OPEN.length, b = s.indexOf('</script>', a)
    s = s.slice(0, a) + '\n' + s.slice(b)
  }
  if (hook) {
    const j = s.lastIndexOf(BOOT); if (j < 0) throw new Error('boot() 자리를 찾지 못했습니다')
    s = s.slice(0, j) + 'window.__ev = window.__x = (s) => eval(s)\n' + s.slice(j)
  }
  return s
}
// 사본을 임시 폴더에 만든다. kind: 'full' | 'empty' | 'full+hook' | 'empty+hook'. 돌려주는 값은 사본의 경로.
function copy(name = 'ophidian.html', kind = 'full') {
  const p = tmp(name)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  if (kind === 'full') fs.copyFileSync(TARGET, p)
  else fs.writeFileSync(p, targetHtml({ empty: kind.startsWith('empty'), hook: kind.endsWith('+hook') }))
  return p
}
const prep = (map) => { for (const [name, kind] of Object.entries(map)) copy(name, kind) }

// ---- 브라우저 ----
const browsers = []
// 조작 테스트는 '움직임 줄이기'로 돈다: 앱의 등장 · 퇴장 움직임이 투명도만 남아, 위치를 재거나 바로 누르는 단언이
// 애니메이션 중간을 잡지 않는다. 움직임 자체는 motion.test.js 가 켠 채로 확인한다.
// OFFIDIA_MOTION=full 이면 모든 테스트를 움직임을 켠 채로 돌린다(새 애니메이션이 동작을 깨지 않는지 볼 때).
const MOTION = process.env.OFFIDIA_MOTION === 'full' ? 'no-preference' : 'reduce'
const chromium = {
  // 테스트가 넘긴 executablePath 는 무시하고 찾은 Chromium 을 쓴다
  async launch(opts = {}) {
    const b = await env.pw.chromium.launch({ headless: true, ...opts, executablePath: env.exe })
    const ctx = b.newContext.bind(b), pg = b.newPage.bind(b)
    // 화면 언어는 브라우저 언어를 따르므로 한국어로 고정한다(단언이 한국어 문구를 찾는다). 다른 언어는 locale 을 넘겨 확인한다.
    b.newContext = (o = {}) => ctx({ reducedMotion: MOTION, locale: 'ko-KR', ...o })
    b.newPage = (o = {}) => pg({ reducedMotion: MOTION, locale: 'ko-KR', ...o })
    // Windows에서 Chrome이 끝난 뒤 Playwright가 임시 프로필 폴더를 지우다 멈추는 일이 있다(폴더 안 파일이 '삭제 대기'로
    // 잠겨 지워지지 않는다). 브라우저는 이미 끝났으므로 닫기는 오래 기다리지 않는다.
    const close = b.close.bind(b)
    b.close = (o) => Promise.race([close(o), new Promise((r) => setTimeout(r, 8000).unref())])
    browsers.push(b)
    return b
  },
}
// 편집 모드로 들어갈 때 파일 선택 창이 뜨지 않게(내려받기 저장 방식으로 떨어지게) 한다
const noPicker = () => { delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {} }
// 콘솔 오류·페이지 오류를 모은다. ignore 에 걸리는 글은 뺀다(오프라인이라 실패하는 외부 자원 등).
function watchErrors(page, { ignore = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND/ } = {}) {
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')))
  page.on('console', (m) => { if (m.type() === 'error' && !(ignore && ignore.test(m.text()))) errs.push('console: ' + m.text()) })
  return errs
}
// 자주 쓰는 한 벌: 브라우저 + 컨텍스트(파일 선택 창 제거) + 페이지(오류 수집) → 사본 열기
async function open({ kind = 'full', name = 'ophidian.html', hash = '', viewport = { width: 1300, height: 900 }, colorScheme = 'light', timeout = 8000, edit = false, ignore } = {}) {
  const file = copy(name, kind)
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport, colorScheme })
  await ctx.addInitScript(noPicker)
  const page = await ctx.newPage(); page.setDefaultTimeout(timeout)
  const errs = watchErrors(page, ignore === undefined ? undefined : { ignore })
  await page.goto(url(file) + hash)
  await page.waitForFunction(() => !!window.offidia)
  if (edit) { await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing') }
  return { browser, ctx, page, errs, file }
}

// ---- 단언 ----
let passed = 0, failed = 0
const show = (x) => { let s; try { s = JSON.stringify(x === undefined ? null : x) } catch { s = String(x) } return s.length > 1500 ? s.slice(0, 1500) + '…' : s }
const line = (good, name, tail) => { if (good) passed++; else failed++; console.log((good ? 'ok   ' : 'FAIL ') + name + (good || tail === undefined ? '' : tail)) }
const ok = (cond, name, extra) => line(!!cond, name, extra === undefined ? undefined : ' :: ' + show(extra))   // ok(조건, 이름, 실패 때 보일 값)
const check = (name, cond, extra) => ok(cond, name, extra === '' ? undefined : extra)                           // check(이름, 조건, 값)
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); line(g === w, name, ` got ${show(got)} want ${show(want)}`) } // JSON 으로 같은지
// 두 글이 처음 달라지는 곳의 앞뒤를 돌려준다(실패 때 보일 값으로 쓴다). 같으면 null
const diff = (a, b, span = 160) => { a = String(a); b = String(b); if (a === b) return null; let k = 0; while (k < a.length && a[k] === b[k]) k++; return { at: k, a: a.slice(Math.max(0, k - 60), k + span), b: b.slice(Math.max(0, k - 60), k + span) } }
const bump = (msg) => { failed++; if (msg) console.log('FAIL ' + msg) }
const fails = () => failed
// 페이지 안에서 돈 테스트가 돌려준 글("ok …" / "FAIL …" 줄)을 단언으로 옮겨 적는다
function report(text) {
  for (const l of String(text).split('\n')) {
    if (/^ok\b/.test(l)) { passed++; console.log(l) } else if (/^(FAIL|EXC|EVALFAIL)\b/.test(l)) { failed++; console.log(l.startsWith('FAIL') ? l : 'FAIL ' + l) } else if (l.trim()) console.log(l)
  }
}
// tests/inpage/ 의 식(앱 스코프에서 평가되고 결과 글을 돌려준다)을 한 페이지에서 차례로 돌린다
async function runInPage(files, { kind = 'empty+hook', viewport = { width: 1300, height: 900 }, timeout = 8000 } = {}) {
  const T = await open({ kind, viewport, timeout })
  T.page.on('popup', (p) => p.close().catch(() => {}))
  await T.page.waitForTimeout(300)
  for (const f of files) {
    console.log('== ' + f)
    let out
    try { out = await T.page.evaluate(fs.readFileSync(path.join(__dirname, '..', 'inpage', f), 'utf8')) } catch (e) { out = 'EVALFAIL ' + f + ' ' + e.message }
    report(out)
  }
  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 10))
  await T.browser.close()
}

// ---- 끝내기 ----
async function closeAll() { await Promise.all(browsers.splice(0).map((b) => Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]))) }
const LIMIT = +process.env.OFFIDIA_TEST_TIMEOUT_MS || 280000
setTimeout(async () => { bump(`hard timeout (${Math.round(LIMIT / 1000)}s)`); await closeAll(); process.exit(2) }, LIMIT).unref()
process.on('unhandledRejection', async (e) => { bump('unhandled rejection: ' + String((e && e.stack) || e).slice(0, 1500)); await closeAll(); process.exit(1) })
process.on('exit', (code) => {
  console.log(`# pass=${passed} fail=${failed}`)
  if (failed && !code) process.exitCode = 1
  try { process.chdir(os.tmpdir()) } catch {}
  if (!process.env.OFFIDIA_KEEP_TMP) { try { fs.rmSync(dir, { recursive: true, force: true }) } catch {} }
})

module.exports = { ROOT, TARGET, dir, tmp, url, fixture, targetHtml, copy, prep, chromium, noPicker, watchErrors, open, ok, check, eq, diff, bump, fails, report, runInPage, closeAll }
