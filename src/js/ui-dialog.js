// ---- 대화상자와 알림 -----------------------------------------------------------
/** actions: [{label, value, primary, danger, run}] — run은 클릭(사용자 제스처) 안에서 바로 실행된다.
 *  onOpen({ el, close }): 띄운 뒤 한 번 불린다. close(v)로 단추 없이 닫을 수 있다(기다리던 일이 끝났을 때 등). */
function modal({ title, body, actions = [{ label: tt('확인'), value: true, primary: true }], onOpen }) {
  closeMenu(); hideFmt()
  return new Promise((resolve) => {
    let done = false
    const finish = (v) => { if (done) return; done = true; back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v) }
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null) } }
    const btns = actions.map((a) => h('button', { class: a.primary ? 'primary' : a.danger ? 'danger' : null,
      onclick: () => finish(a.run ? a.run() : a.value === undefined ? null : a.value) }, ico(a.label)))
    const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) finish(null) } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('h2', null, title),
        typeof body === 'string' ? h('p', null, body) : body, h('div', { class: 'acts' }, btns)))
    document.body.append(back)
    document.addEventListener('keydown', onKey, true)
    const i = actions.findIndex((a) => a.primary)
    ;(btns[i >= 0 ? i : btns.length - 1] || back).focus()
    if (onOpen) onOpen({ el: back, close: finish })
  })
}
let toastEl = null, toastTimer = 0
function toast(msg, ms = 2800) {
  if (!toastEl) { toastEl = h('div', { class: 'toast', role: 'status' }); document.body.append(toastEl) }
  toastEl.textContent = msg
  toastEl.classList.remove('mo-leaving')
  if (!toastEl.hidden) moBump(toastEl) // 떠 있는 알림에 새 글: 살짝 다시 튄다
  toastEl.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => moHide(toastEl), ms)
}
/** 떠 있는 알림의 글만 바꾸고 시간을 늘린다(진행처럼 자주 바꿀 때 — 튀지 않게). 닫혀 있으면 새로 띄운다 */
function toastUpdate(msg, ms = 2800) {
  if (!toastEl || toastEl.hidden || toastEl.classList.contains('mo-leaving')) { toast(msg, ms); return }
  if (toastEl.textContent !== msg) toastEl.textContent = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => moHide(toastEl), ms)
}
function hideToast() { clearTimeout(toastTimer); if (toastEl && !toastEl.hidden) moHide(toastEl) }
function copyText(text, msg) {
  const fallback = () => {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' })
    ta.value = text; document.body.append(ta); ta.select()
    try { document.execCommand('copy'); toast(msg) } catch { toast(tt('복사하지 못했습니다')) }
    ta.remove()
  }
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast(msg), fallback)
  else fallback()
}


// ---- 안내 말풍선(노션처럼 어두운 두어 줄): 마우스를 올려 두면 잠시 뒤 그 아래에 뜬다 ------------------------------
// html은 코드에 적은 고정 문구만 넘긴다(<b>로 강조). 누르거나 끌기 시작하면 바로 걷는다.
let tipEl = null, tipTimer = 0
function hoverTip(el, html) {
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || e.buttons) return
    clearTimeout(tipTimer)
    tipTimer = setTimeout(() => showTip(el, html), 400)
  })
  el.addEventListener('pointerleave', hideTip)
}
function showTip(el, html) {
  hideTip()
  if (!el.isConnected) return
  tipEl = h('div', { class: 'hint-tip', role: 'tooltip' })
  tipEl.innerHTML = html
  document.body.append(tipEl)
  const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, ht = tipEl.offsetHeight
  const top = r.bottom + 8 + ht > innerHeight - 8 ? r.top - ht - 8 : r.bottom + 8
  tipEl.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))) + 'px'
  tipEl.style.top = Math.round(top) + 'px'
  for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, hideTip, { capture: true, once: true })
}
function hideTip() {
  clearTimeout(tipTimer)
  if (tipEl) { tipEl.remove(); tipEl = null }
}
