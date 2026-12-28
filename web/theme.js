// Light or dark, chosen on this device. Runs before the page is drawn, so the wrong one never flashes up.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)'), read = () => { try { const v = localStorage.getItem('closet-theme'); return v === 'light' || v === 'dark' ? v : 'auto' } catch { return 'auto' } }; let now = read()
  const apply = () => { const t = now === 'auto' ? (system.matches ? 'dark' : 'light') : now; document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#101a24' : '#efeeea' }
  apply(); system.addEventListener('change', apply); addEventListener('storage', e => { if (e.key === 'closet-theme' || e.key === null) { now = read(); apply() } })
  window.closetTheme = { get: () => now, set: v => { now = v; try { v === 'auto' ? localStorage.removeItem('closet-theme') : localStorage.setItem('closet-theme', v) } catch {} apply() } }
})()
