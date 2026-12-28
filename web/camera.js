import { h, toast } from './lib.js'
const KEY = 'closet-camera'
export const cameraButton = (label, onfiles, one, ready = () => true) => h('button', { class: 'solid', type: 'button', onclick: () => ready() && camera(onfiles, one) }, label)
const WHY = { NotAllowedError: 'The camera is blocked. Allow it for Closet in your browser or device settings, then try again. You can also use Choose photos.', NotFoundError: 'No camera was found. Connect one, or use Choose photos.', NotReadableError: 'Another app is using the camera. Close it, then try again.' }
/** A camera inside the app. It uses whatever cameras this device has: the Mac's on a Mac, the phone's on a phone. */
export function camera(onfiles, one) {
  if (!navigator.mediaDevices?.getUserMedia) return toast('This browser cannot open the camera here. Use Choose photos.')
  let stream, turn = 0, shot, url
  const video = h('video', { autoplay: true, muted: true, playsinline: true }), still = h('img', { alt: 'The photo you just took', hidden: true }), pick = h('select', { 'aria-label': 'Camera', onchange: () => { const o = pick.selectedOptions[0]; localStorage.setItem(KEY, o.textContent); start(pick.value) } }), note = h('p', { role: 'status' }, 'Opening the camera…'), bar = h('div', { class: 'row' })
  const d = h('dialog', { class: 'camera', 'aria-label': 'Take a photo' }, h('div', { class: 'view' }, video, still, note), h('div', { class: 'tools' }, h('label', {}, h('span', { class: 'sr' }, 'Camera'), pick), bar))
  const b = (label, fn, c = 'link') => h('button', { type: 'button', class: c, onclick: fn }, label), stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null }
  const live = () => { shot = null; if (url) URL.revokeObjectURL(url); url = ''; still.hidden = true; video.hidden = false; const s = b('Take photo', snap, 'solid'); s.disabled = !stream; bar.replaceChildren(s, b('Close', () => d.close())) }
  const next = () => stream ? live() : start(pick.value) // the phone may have closed the camera while a photo was showing
  async function start(id) {
    const mine = ++turn; stop(); live(); note.hidden = false; note.textContent = 'Opening the camera…'
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1920 }, height: { ideal: 1440 }, ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }) } })
      if (mine !== turn || !d.open) return s.getTracks().forEach(t => t.stop())
      stream = s; video.srcObject = s; await video.play().catch(() => {}); s.getVideoTracks()[0].addEventListener('ended', () => { if (stream === s) { stop(); live(); note.hidden = false; note.textContent = 'The camera stopped.'; bar.prepend(b('Start it again', () => start(pick.value), 'solid')) } })
      const all = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput'), now = s.getVideoTracks()[0].getSettings().deviceId; if (mine !== turn) return
      pick.replaceChildren(...all.map((c, n) => h('option', { value: c.deviceId, selected: c.deviceId === now }, c.label || `Camera ${n + 1}`))); pick.disabled = all.length < 2
      const want = !id && all.find(c => c.label && c.label === localStorage.getItem(KEY)); if (want && want.deviceId !== now) return start(want.deviceId)
      note.hidden = true; if (!shot) live()
    } catch (e) { if (mine !== turn) return; if (id && e.name === 'OverconstrainedError') return start(); note.textContent = WHY[e.name] || 'The camera could not be opened. Use Choose photos.' }
  }
  function snap() {
    const w = video.videoWidth, t = video.videoHeight; if (!w) return
    const c = h('canvas', { width: w, height: t }); c.getContext('2d').drawImage(video, 0, 0)
    c.toBlob(x => { if (!x || !d.open) return; shot = new File([x], 'Photo.jpg', { type: 'image/jpeg' }); url = URL.createObjectURL(x); still.src = url; still.hidden = false; video.hidden = true
      bar.replaceChildren(...[b(one ? 'Use this photo' : 'Save and finish', () => { onfiles([shot]); d.close() }, 'solid'), !one && b('Save and take another', () => { onfiles([shot]); next(); toast('Saved. Lay out the next piece.') }), b('Retake', next)].filter(Boolean)) }, 'image/jpeg', 0.92)
  }
  const leave = () => d.close(), hide = () => { if (document.hidden) { turn++; stop() } else if (!shot) start(pick.value) }
  addEventListener('hashchange', leave); document.addEventListener('visibilitychange', hide)
  d.addEventListener('close', () => { turn++; stop(); if (url) URL.revokeObjectURL(url); removeEventListener('hashchange', leave); document.removeEventListener('visibilitychange', hide); d.remove() })
  document.body.append(d); d.showModal(); start()
}
