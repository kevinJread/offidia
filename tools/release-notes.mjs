#!/usr/bin/env node
// 릴리즈 노트. Publish(tools/release.mjs)가 처음 노트(커밋 제목)를 만들고, GitHub Actions(.github/workflows/release-notes.yml)가
// 릴리즈가 올라오면 OpenAI 로 쓴 영어 노트로 바꾼다. Node 내장 모듈 + git(+ --update 때 gh)만 쓴다.
//
//   node tools/release-notes.mjs <태그>             커밋 제목으로 만든 노트(AI 없이)를 보인다
//   node tools/release-notes.mjs <태그> --ai        OpenAI 로 영어 노트를 쓴다
//   --update             만든 노트로 GitHub 릴리즈 본문을 바꾼다(gh release edit. Actions 에서는 GH_TOKEN)
//   --repo <소유자/이름>  릴리즈가 있는 저장소(없으면 GITHUB_REPOSITORY, 그것도 없으면 src/js/app-update.js 의 UPDATE_REPO)
//   --out <파일>          노트를 파일로도 쓴다
//   --show-input          --ai 일 때 OpenAI 에 보낼 글만 보이고 끝낸다(키 없이 확인)
// 환경변수: OPENAI_API_KEY(필수, Actions 에서는 시크릿 OPEN_AI_API_KEY), OPENAI_MODEL(없으면 DEFAULT_MODEL),
//   OPENAI_BASE_URL(없으면 https://api.openai.com/v1), OFFIDIA_GH(쓸 gh. .js · .mjs 면 node 로 돌린다 — 시험용)
//
// 범위: 이 릴리즈의 소스 커밋과, 이 버전보다 낮은 v태그 중 가장 높은 것(지난 릴리즈)의 소스 커밋 사이.
//   소스 커밋 = 태그가 가리키는 릴리즈 커밋(트리에 ophidian.html 이 있는 것)의 부모. 태그가 아직 없으면(Publish 중) HEAD.
// OpenAI 에 보내는 것: 그 사이 커밋의 제목 · 본문, 바뀐 파일 통계, 새로 생기거나 바뀐 영어 화면 글(src/js/i18n-en.js 의 더한 줄).
//   코드 본문은 보내지 않는다. 노트는 앱의 업데이트 대화상자에도 보이므로 "### 제목"과 "- 목록" 줄만 쓰게 한다(app-update.js 의 updNotesEl).
// 실패: --ai 인데 키가 없으면 Actions 에서는 경고만 하고 노트를 그대로 두며(종료 코드 0), 손으로 돌릴 때는 멈춘다.
//   OpenAI 호출이 실패하면 종료 코드 1(Actions 에 실패로 보인다). 노트는 바꾸지 않는다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DEFAULT_MODEL = 'gpt-6.1-terra' // 2026-12: gpt-5-mini 는 2026-12-11 에 종료. 바꾸려면 저장소 변수 OPENAI_MODEL
export const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/
/** a가 b보다 새것이면 1, 같으면 0, 옛것이면 -1 (둘 다 SEMVER 모양이어야 한다) */
export function verCmp(a, b) {
  const x = SEMVER.exec(a), y = SEMVER.exec(b)
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i] ? 1 : -1
  if ((x[4] || '') === (y[4] || '')) return 0
  return !x[4] ? 1 : !y[4] ? -1 : x[4] > y[4] ? 1 : -1
}

function git(args, { root = ROOT, allowFail = false } = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true })
  if (r.error || r.status !== 0) {
    if (allowFail) return null
    throw new Error(`git ${args.join(' ')} 실패: ${(r.error && r.error.message) || (r.stderr || '').trim()}`)
  }
  return r.stdout.replace(/\n$/, '')
}
/** 태그나 커밋 → 소스 커밋. 릴리즈 커밋(트리에 빌드한 ophidian.html 이 있다)이면 그 부모 */
export function sourceOf(ref, root = ROOT) {
  const c = git(['rev-parse', '--verify', `${ref}^{commit}`], { root })
  const built = git(['ls-tree', '--name-only', c, 'ophidian.html'], { root }) === 'ophidian.html'
  return built ? git(['rev-parse', `${c}^1`], { root }) : c
}
/** version 보다 낮은 v태그 중 가장 높은 것(없으면 null). 이 저장소에 있는 태그만 본다 */
export function previousTag(version, root = ROOT) {
  const tags = git(['tag', '-l', 'v*'], { root }).split('\n').map((t) => t.trim()).filter((t) => SEMVER.test(t) && verCmp(t, version) < 0)
  return tags.sort(verCmp).pop() || null
}
/** from..to 의 커밋(새것부터) [{ hash, subject, body }]. 머지와 release: 커밋은 뺀다. from 이 null 이면 to 까지 전부 */
export function commitsBetween(from, to, root = ROOT) {
  const out = git(['log', '--no-merges', '--format=%x1e%h%x1f%s%x1f%b', from ? `${from}..${to}` : to], { root })
  return out.split('\x1e').filter((s) => s.trim()).map((s) => { const [hash, subject, body] = s.split('\x1f'); return { hash, subject: subject.trim(), body: (body || '').trim() } })
    .filter((c) => !/^release:/i.test(c.subject))
}
/** 커밋 제목으로 만든 노트(Publish 가 릴리즈를 만들 때 쓴다. Actions 가 곧 영어 노트로 바꾼다) */
export function plainNotes(commits, { first = false, prev = '' } = {}) {
  if (first) return 'First release. Download ophidian.html and open it in Chrome or Edge.\n'
  const groups = { feat: [], fix: [], other: [] }
  for (const c of commits) {
    const m = /^(\w+)(?:\([^)]*\))?!?:\s*(.+)$/.exec(c.subject)
    groups[m && (m[1] === 'feat' || m[1] === 'fix') ? m[1] : 'other'].push('- ' + (m ? m[2] : c.subject))
  }
  const lines = []
  for (const [k, title] of [['feat', 'New'], ['fix', 'Fixed'], ['other', 'Other']]) if (groups[k].length) lines.push(`### ${title}`, ...groups[k], '')
  if (!lines.length) lines.push(`No changes since ${prev}.`)
  return lines.join('\n').trimEnd() + '\n'
}

// ---- OpenAI ----
const SYSTEM = `You write the release notes for offidia, a note-taking app that is a single HTML file: the document, the viewer and the editor live in one file that saves into itself (in Chrome and Edge) and works offline. It has blocks, databases with many views, comments, version history, import and export, cloud saving and more.

Write the notes in English for the people who use the app, from the material you are given: commit messages (mostly in Korean), the list of changed files, and new or changed English UI strings.

Format. The notes are shown on GitHub and inside the app, and the app only understands two kinds of lines:
- Section headings written as "### " lines, in this order and only when they have content: "### New", "### Improved", "### Fixed", "### Under the hood". For a first release, use a single "### Highlights" section instead.
- Under each heading, "- " bullet lines, one sentence each.
Use plain text only: no title line, no version number, no links, no images, no tables, no HTML, no code blocks, no bold or italics.

Content:
- Say what people can now do or what now behaves differently, not how it was built.
- Merge commits that belong to the same change into one bullet.
- Put changes with no visible effect for users (refactoring, tests, build, release tooling) under "### Under the hood", at most three bullets, or leave them out.
- When you name a button, menu or setting, use its label from the English UI strings.
- Do not mention commit hashes, file names, function names or people.
- Do not invent anything the material does not support.
- At most 20 bullets in total.`

const cap = (s, n) => (s.length > n ? s.slice(0, n) + '\n…(truncated)' : s)
/** OpenAI 에 보낼 글 */
export function aiInput({ version, prevTag, from, to, commits }, root = ROOT) {
  const L = [`offidia version: ${version}`, `previous release: ${prevTag || 'none (this is the first release)'}`, '', '## Commits (newest first)']
  for (const c of commits) {
    L.push(`- ${c.subject}`)
    if (c.body) L.push(...cap(c.body, 1500).split('\n').map((l) => '    ' + l))
  }
  if (!commits.length) L.push('(none)')
  const base = from || '4b825dc642cb6eb9a060e54bf8d69288fbee4904' // 첫 릴리즈: git 의 빈 트리와 비교
  const stat = git(['diff', '--stat=110', '--stat-count=80', base, to], { root, allowFail: true })
  L.push('', '## Changed files', stat == null ? '(unknown)' : stat || '(no file changes)')
  if (from) {
    const added = (git(['diff', '-U0', from, to, '--', 'src/js/i18n-en.js'], { root, allowFail: true }) || '').split('\n')
      .filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1).trim()).filter((l) => /^'/.test(l))
    L.push('', '## New or changed English UI strings (Korean source → English)', added.length ? cap(added.join('\n'), 12000) : '(none)')
  }
  return cap(L.join('\n'), 60000)
}
/** 모델이 돌려준 글을 노트로: 울타리 · 제목 줄을 걷고 길이를 자른다 */
export function cleanNotes(text) {
  let t = String(text || '').replace(/\r\n?/g, '\n').trim()
  const fence = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(t)
  if (fence) t = fence[1].trim()
  t = t.split('\n').filter((l) => !/^#{1,2}\s/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim() // # 제목 · ## 버전 줄은 뺀다(릴리즈 제목이 이미 있다)
  if (t.length < 10 || !/^(###\s|-\s)/m.test(t)) throw new Error('OpenAI 가 노트 모양이 아닌 글을 돌려주었습니다:\n' + cap(t, 500))
  return t.slice(0, 19000) + '\n'
}
/** Chat Completions 로 노트를 쓴다. 429 · 5xx · 네트워크 오류는 두 번 더 해 본다 */
export async function aiNotes(input, { key, model = DEFAULT_MODEL, base = 'https://api.openai.com/v1' } = {}) {
  const url = base.replace(/\/+$/, '') + '/chat/completions'
  const body = JSON.stringify({ model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: input }] })
  let last = null
  for (const wait of [0, 5000, 15000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait))
    let res
    try {
      res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(180000) })
    } catch (e) { last = new Error(`OpenAI 에 연결하지 못했습니다: ${e.message}`); continue }
    const text = await res.text()
    if (res.ok) {
      let j = null
      try { j = JSON.parse(text) } catch { throw new Error('OpenAI 응답이 JSON 이 아닙니다: ' + cap(text, 300)) }
      return cleanNotes(j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content)
    }
    let msg = text
    try { msg = JSON.parse(text).error.message } catch { /* 글 그대로 */ }
    last = new Error(`OpenAI 오류 ${res.status} (${model}): ${cap(String(msg), 500)}`)
    if (res.status !== 429 && res.status < 500) break // 키 · 모델 이름 오류 등은 다시 해도 같다
  }
  throw last
}

// ---- 명령줄 ----
async function main() {
  const args = process.argv.slice(2)
  const opt = { tag: '', ai: false, update: false, repo: '', out: '', showInput: false }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--ai') opt.ai = true
    else if (a === '--update') opt.update = true
    else if (a === '--show-input') opt.showInput = true
    else if (a === '--repo' && args[i + 1]) opt.repo = args[++i]
    else if (a === '--out' && args[i + 1]) opt.out = path.resolve(args[++i])
    else if (!a.startsWith('--') && !opt.tag) opt.tag = a
    else die(`모르는 옵션: ${a}`, 2)
  }
  if (!SEMVER.test(opt.tag)) die('릴리즈 태그를 주세요(예: v1.4.41).', 2)
  const tag = opt.tag.startsWith('v') ? opt.tag : 'v' + opt.tag, version = tag.slice(1)
  const inActions = process.env.GITHUB_ACTIONS === 'true'
  const repo = opt.repo || process.env.GITHUB_REPOSITORY || (/\nconst UPDATE_REPO = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'src/js/app-update.js'), 'utf8')) || [])[1]

  const to = sourceOf(tag)
  const prevTag = previousTag(version)
  const from = prevTag ? sourceOf(prevTag) : null
  const commits = commitsBetween(from, to)
  console.log(`${tag}: 소스 ${to.slice(0, 7)}, 지난 릴리즈 ${prevTag || '없음'}${from ? ` (${from.slice(0, 7)})` : ''}, 커밋 ${commits.length}개`)

  let notes
  if (!opt.ai) notes = plainNotes(commits, { first: !prevTag, prev: prevTag })
  else {
    const input = aiInput({ version, prevTag, from, to, commits })
    if (opt.showInput) { console.log('\n' + input); return }
    const key = (process.env.OPENAI_API_KEY || '').trim()
    if (!key) {
      if (inActions) { console.log('::warning title=Release notes::OPENAI_API_KEY 가 비어 있습니다(시크릿 OPEN_AI_API_KEY). 노트를 그대로 둡니다.'); return }
      die('OPENAI_API_KEY 환경변수가 없습니다.')
    }
    const model = (process.env.OPENAI_MODEL || '').trim() || DEFAULT_MODEL
    console.log(`OpenAI(${model})로 영어 노트를 씁니다…`)
    notes = await aiNotes(input, { key, model, base: (process.env.OPENAI_BASE_URL || '').trim() || undefined })
  }
  console.log('\n' + notes)
  if (opt.out) fs.writeFileSync(opt.out, notes)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${tag} release notes\n\n${notes}\n`)
  if (opt.update) {
    const file = opt.out || path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'offidia-notes-')), 'notes.md')
    if (!opt.out) fs.writeFileSync(file, notes)
    const gh = process.env.OFFIDIA_GH || 'gh'
    const [cmd, pre] = /\.m?js$/i.test(gh) ? [process.execPath, [gh]] : [gh, []]
    const r = spawnSync(cmd, [...pre, 'release', 'edit', tag, '--repo', repo, '--notes-file', file], { encoding: 'utf8', windowsHide: true })
    if (r.error || r.status !== 0) die(`릴리즈 본문을 바꾸지 못했습니다: ${(r.error && r.error.message) || (r.stderr || '').trim()}`)
    console.log(`릴리즈 ${tag} 의 노트를 바꿨습니다. ${(r.stdout || '').trim()}`)
  }
}
function die(msg, code = 1) { console.error((process.env.GITHUB_ACTIONS === 'true' ? '::error title=Release notes::' : '릴리즈 노트 실패: ') + msg.replace(/\n/g, process.env.GITHUB_ACTIONS === 'true' ? '%0A' : '\n')); process.exit(code) }

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch((e) => die(e.message || String(e)))
