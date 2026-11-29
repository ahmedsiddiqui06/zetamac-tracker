(() => {
  const KEY = 'zt-panel-pos';
  const M = 8; // min gap from window edges
  const getPanel = () => document.getElementById('zt-host')?.shadowRoot?.querySelector('.panel');

  function place(panel, x, y) {
    const w = panel.offsetWidth || 360;
    x = Math.min(Math.max(M, x), innerWidth - w - M);
    y = Math.min(Math.max(M, y), innerHeight - 60);   // keep the header reachable
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
    panel.style.right = 'auto';
  }

  // restore last position when the panel is first created
  new MutationObserver(() => {
    const panel = getPanel();
    if (!panel || panel.dataset.ztPlaced) return;
    panel.dataset.ztPlaced = '1';
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
    if (saved) place(panel, saved.x, saved.y);
  }).observe(document.documentElement, { childList: true });

  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    const path = e.composedPath();
    const inPanel = path.some((n) => n.id === 'zt-host');
    if (!inPanel) return;
    const onHeader = path.some((n) => n.tagName === 'HEADER');
    const onPadding = path[0]?.classList?.contains('panel');   // the grab bar area
    const onControl = path.some((n) => n.tagName === 'SELECT' || n.tagName === 'BUTTON');
    if (!(onHeader || onPadding) || onControl) return;

    const panel = getPanel();
    const r = panel.getBoundingClientRect();
    drag = { panel, dx: e.clientX - r.left, dy: e.clientY - r.top };
    panel.classList.add('dragging');
    path[0].setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (drag) place(drag.panel, e.clientX - drag.dx, e.clientY - drag.dy);
  }, true);

  const end = () => {
    if (!drag) return;
    const r = drag.panel.getBoundingClientRect();
    try { localStorage.setItem(KEY, JSON.stringify({ x: r.left, y: r.top })); } catch {}
    drag.panel.classList.remove('dragging');
    drag = null;
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);

  // keep it on screen if the window shrinks
  addEventListener('resize', () => {
    const p = getPanel();
    if (p && p.style.left) place(p, parseFloat(p.style.left), parseFloat(p.style.top));
  });
})();
