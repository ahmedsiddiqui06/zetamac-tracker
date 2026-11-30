(() => {
  const M = 8; // min gap from window edges
  const getPanel = () => globalThis.ZTPanel?.host?.shadowRoot?.querySelector('.panel');

  function place(panel, x, y) {
    const w = panel.offsetWidth || 360;
    x = Math.min(Math.max(M, x), innerWidth - w - M);
    y = Math.min(Math.max(M, y), innerHeight - 60);   // keep the header reachable
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
    panel.style.right = 'auto';
  }

  // every time the panel opens, snap it back to its home spot (set in panel.css)
  let watched = null;
  new MutationObserver(() => {
    const panel = getPanel();
    if (!panel || watched === panel) return;
    watched = panel;
    let wasOpen = false;
    new MutationObserver(() => {
      const isOpen = panel.classList.contains('open');
      if (isOpen && !wasOpen) panel.style.left = panel.style.top = panel.style.right = '';
      wasOpen = isOpen;
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
  }).observe(document.documentElement, { childList: true });

  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    const path = e.composedPath();
    if (!path.some((n) => n === globalThis.ZTPanel?.host)) return;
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
