#!/usr/bin/env node
// 조작 테스트 실행기. Node 내장 모듈만 쓴다. tests/*.test.js 를 헤드리스 Chromium 으로 돌리고 요약한다.
//
//   node tools/test.mjs                 빌드 검사(node tools/build.mjs --check) 뒤 전체 실행
//   node tools/test.mjs db- cross-trash 이름에 이 글자가 든 테스트만(여러 개면 하나라도 맞는 것)
//   --jobs <수>      동시에 돌릴 테스트 수(기본: CPU 수의 절반, 2~6)
//   --timeout <초>   테스트 하나의 제한 시간(기본 300)
//   --list           대상 테스트 이름만 보인다          --verbose   통과한 단언 줄도 보인다
//   --no-check       빌드 검사를 건너뛴다(src를 고치는 중에 지금 ophidian.html 로 돌릴 때)
//
// 준비: playwright-core 는 저장소에 넣지 않는다. 저장소 밖 아무 폴더에나 설치하고 위치를 알려 준다.
//   mkdir ~/offidia-pw && cd ~/offidia-pw && npm init -y && npm i playwright-core
//   npx playwright-core install chromium            (Chromium 이 아직 없을 때)
//   NODE_PATH=~/offidia-pw/node_modules node tools/test.mjs
//     또는 OFFIDIA_PLAYWRIGHT=~/offidia-pw/node_modules/playwright-core node tools/test.mjs
//   브라우저를 직접 고르려면 OFFIDIA_CHROMIUM=<chrome 또는 chrome-headless-shell 실행 파일>
//
// 동작
// - 대상은 저장소 루트의 ophidian.html(OFFIDIA_HTML 로 바꿀 수 있다). 테스트는 그것을 OS 임시 폴더에 복사해 열므로 원본은 바뀌지 않는다.
// - 테스트 하나 = node 프로세스 하나. 단언은 "ok   이름" / "FAIL 이름" 줄이고, 여기서 그 줄을 센다.
//   실패 = FAIL 줄이 있음, 종료 코드가 0이 아님, 제한 시간 초과, 단언이 하나도 없음.
// - 전체 출력은 OS 임시 폴더의 offidia-test-logs/<이름>.log 에 남는다. 하나만 직접 돌리려면 node tests/<이름>.test.js
// - 종료 코드: 0 전부 통과, 1 실패 있음, 2 사용법 오류, 3 준비 안 됨(playwright-core · Chromium · ophidian.html)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const testsDir = path.join(root, 'tests')
const opt = { jobs: Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2))), timeout: 300, list: false, verbose: false, check: true, filters: [] }
const args = process.argv.slice(2)
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  const num = () => { const n = Number(args[++i]); if (!(n > 0)) { console.error(`${a} 뒤에는 0보다 큰 수가 와야 합니다.`); process.exit(2) } return n }
  if (a === '--jobs') opt.jobs = Math.floor(num()) || 1
  else if (a === '--timeout') opt.timeout = num()
  else if (a === '--list') opt.list = true
  else if (a === '--verbose') opt.verbose = true
  else if (a === '--no-check') opt.check = false
  else if (a.startsWith('--')) { console.error(`모르는 옵션: ${a}`); process.exit(2) }
  else opt.filters.push(a.replace(/\.test\.js$/, '').replace(/^tests[\\/]/, ''))
}

const all = fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.js')).sort()
const tests = all.filter((f) => !opt.filters.length || opt.filters.some((x) => f.includes(x)))
if (!tests.length) { console.error(`맞는 테스트가 없습니다: ${opt.filters.join(' ')}`); process.exit(2) }
if (opt.list) { for (const t of tests) console.log(t.replace(/\.test\.js$/, '')); process.exit(0) }

// ---- 준비 확인 ----
if (opt.check) {
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'build.mjs'), '--check'], { cwd: root, encoding: 'utf8', timeout: 120000 })
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '')
  if (r.status !== 0) { console.error('빌드 검사 실패: node tools/build.mjs 로 다시 묶은 뒤 돌리세요(지금 파일 그대로 돌리려면 --no-check).'); process.exit(1) }
}
{
  const r = spawnSync(process.execPath, [path.join(testsDir, 'lib', 'harness.js'), '--probe'], { cwd: root, encoding: 'utf8', timeout: 60000 })
  if (r.status !== 0) { console.error((r.stdout || '') + (r.stderr || '')); process.exit(3) }
}

// ---- 실행 ----
const logDir = path.join(os.tmpdir(), 'offidia-test-logs')
fs.mkdirSync(logDir, { recursive: true })
const OK = /^\s*ok\s/, FAIL = /^\s*FAIL\b/
function killTree(child) { // 우리가 띄운 프로세스와 그 자식(브라우저)만 PID 로 끝낸다
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 15000 })
  else { try { process.kill(-child.pid, 'SIGKILL') } catch { try { child.kill('SIGKILL') } catch {} } }
}
function runOne(file) {
  return new Promise((resolve) => {
    const name = file.replace(/\.test\.js$/, ''), t0 = Date.now()
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'offidia-test-'))
    const child = spawn(process.execPath, [path.join(testsDir, file)], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32',
      env: { ...process.env, OFFIDIA_TEST_DIR: tmpDir, OFFIDIA_TEST_TIMEOUT_MS: String(Math.max(5, opt.timeout - 10) * 1000) },
    })
    let out = '', timedOut = false
    child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { out += d })
    const timer = setTimeout(() => { timedOut = true; killTree(child) }, opt.timeout * 1000)
    child.on('close', (code) => {
      clearTimeout(timer)
      if (!process.env.OFFIDIA_KEEP_TMP) { try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }) } catch {} }
      fs.writeFileSync(path.join(logDir, name + '.log'), out)
      const lines = out.split(/\r?\n/)
      const pass = lines.filter((l) => OK.test(l)).length, failLines = lines.filter((l) => FAIL.test(l))
      let why = ''
      if (timedOut) why = `제한 시간 ${opt.timeout}초 초과`
      else if (code === 3) why = '준비 안 됨'
      else if (!failLines.length && code !== 0) why = `종료 코드 ${code}`
      else if (!failLines.length && !pass) why = '단언이 하나도 없음'
      resolve({ name, pass, fail: failLines.length, failLines, why, ok: !failLines.length && !why, sec: (Date.now() - t0) / 1000, tail: lines.filter((l) => l.trim()).slice(-12) })
    })
  })
}

const t0 = Date.now(), results = [], queue = [...tests]
console.log(`테스트 ${tests.length}개, 동시 ${Math.min(opt.jobs, tests.length)}개, 제한 ${opt.timeout}초`)
await Promise.all(Array.from({ length: Math.min(opt.jobs, tests.length) }, async () => {
  for (let f; (f = queue.shift());) {
    const r = await runOne(f)
    results.push(r)
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(38)} ok ${String(r.pass).padStart(3)}  fail ${String(r.fail).padStart(2)}  ${r.sec.toFixed(1)}s${r.why ? '  (' + r.why + ')' : ''}`)
    if (opt.verbose) console.log(fs.readFileSync(path.join(logDir, r.name + '.log'), 'utf8').replace(/^/gm, '    '))
  }
}))

// ---- 요약 ----
results.sort((a, b) => a.name.localeCompare(b.name))
const bad = results.filter((r) => !r.ok)
if (bad.length) {
  console.log('\n실패한 테스트')
  for (const r of bad) {
    console.log(`- ${r.name}${r.why ? ' (' + r.why + ')' : ''}`)
    for (const l of r.failLines.slice(0, 20)) console.log('    ' + l.trim().slice(0, 400))
    if (r.failLines.length > 20) console.log(`    … 외 ${r.failLines.length - 20}건`)
    if (!r.failLines.length) for (const l of r.tail) console.log('    | ' + l.slice(0, 300))
  }
}
const sum = (k) => results.reduce((n, r) => n + r[k], 0)
console.log(`\n테스트 ${results.length}개 중 ${results.length - bad.length}개 통과, ${bad.length}개 실패 · 단언 ${sum('pass') + sum('fail')}개 중 ${sum('pass')}개 통과, ${sum('fail')}개 실패 · ${((Date.now() - t0) / 1000).toFixed(1)}초`)
console.log(`로그: ${logDir}`)
process.exit(bad.length ? 1 : 0)
