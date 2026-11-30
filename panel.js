(() => {
  const DEFAULT_KEY = 'a7220a92';
  const OPS = ['+', '−', '×', '÷'];
  const OP_NAMES = { '+': 'Addition', '−': 'Subtraction', '×': 'Multiplication', '÷': 'Division' };
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const secs = (ms) => (ms / 1000).toFixed(2) + 's';

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    Object.assign(el, props);
    for (const k of kids) el.append(k);
    return el;
  }

  function hasCarry(a, b) {
    while (a > 0 || b > 0) {
      if ((a % 10) + (b % 10) >= 10) return true;
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return false;
  }
  function hasBorrow(a, b) {
    while (b > 0) {
      if ((a % 10) < (b % 10)) return true;
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return false;
  }
  function skillOf(q) {
    switch (q.op) {
      case '+': return hasCarry(q.a, q.b) ? 'Addition w/ carrying' : 'Addition, no carrying';
      case '−': return hasBorrow(q.a, q.b) ? 'Subtraction w/ borrowing' : 'Subtraction, no borrowing';
      case '×': { const f = Math.min(q.a, q.b); return f <= 12 ? `× ${f} table` : '× two 2-digit numbers'; }
      case '÷': return `÷ by ${q.b}`;
      default: return 'Other';
    }
  }

  function groupAvg(qs, keyFn) {
    const m = new Map();
    for (const q of qs) {
      const k = keyFn(q);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(q.ms);
    }
    return [...m].map(([k, xs]) => ({ k, n: xs.length, avg: avg(xs) }));
  }

  const tile = (value, label) =>
    h('div', { className: 'tile' }, h('b', { textContent: String(value) }), h('span', { textContent: label }));

  const section = (title, ...kids) => h('section', {}, h('h2', { textContent: title }), ...kids);

  function barRow(label, value, fraction, valueClass = '') {
    const fill = h('i');
    fill.style.width = Math.max(4, Math.min(100, fraction * 100)) + '%';
    return h('div', { className: 'row' },
      h('div', { className: 'label', title: label, textContent: label }),
      h('div', { className: 'bar' }, fill),
      h('div', { className: 'val ' + valueClass, textContent: value }));
  }

  function trendChart(scores) {
    const W = 320, H = 60, P = 4;
    const max = Math.max(...scores), min = Math.min(...scores), span = max - min || 1;
    const pts = scores.map((s, i) => {
      const x = P + i * (W - 2 * P) / (scores.length - 1);
      const y = H - P - (s - min) * (H - 2 * P) / span;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const line = document.createElementNS(SVG_NS, 'polyline');
    line.setAttribute('points', pts);
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke-linejoin', 'round');
    svg.append(line);
    return h('div', {}, svg, h('div', { className: 'note', textContent: `Low ${min} · High ${max}` }));
  }

  // --- panel ---
  let host = null, panel, app, modeEl, resetBtn;
  let isOpen = false, allGames = [], moreOpen = false;

  function build() {
    host = h('div', { id: 'zt-host' });
    const root = host.attachShadow({ mode: 'open' });
    modeEl = h('select', { title: 'Game mode' });
    resetBtn = h('button', { className: 'reset', textContent: 'Reset all data' });
    app = h('div');
    panel = h('div', { className: 'panel' },
      h('header', {},
        h('h1', { textContent: 'Zetamac Tracker' }),
        h('div', { className: 'actions' }, modeEl,
          h('button', { className: 'close', title: 'Close (Esc)', textContent: '✕', onclick: close }))),
      app, resetBtn);
    panel.style.visibility = 'hidden';
    const css = h('link', { rel: 'stylesheet', href: chrome.runtime.getURL('panel.css') });
    css.onload = () => { panel.style.visibility = ''; };
    root.append(css, panel);
    document.documentElement.append(host);

    modeEl.addEventListener('change', render);
    resetBtn.addEventListener('click', () => {
      if (!resetBtn.classList.contains('armed')) {
        resetBtn.classList.add('armed');
        resetBtn.textContent = 'Click again to delete everything';
        setTimeout(() => { resetBtn.classList.remove('armed'); resetBtn.textContent = 'Reset all data'; }, 3000);
        return;
      }
      chrome.storage.local.set({ games: [] });
    });
  }

  function modeLabel(key) {
    const g = allGames.find((x) => x.settingsKey === key);
    const d = g && g.duration ? ` ${Math.ceil(g.duration / 10) * 10}s` : '';
    return key === DEFAULT_KEY ? (d.trim() || `Default`) : `Custom ${key.slice(0, 6)}${d}`;
  }

  function buildModes() {
    const counts = new Map();
    for (const g of allGames) counts.set(g.settingsKey, (counts.get(g.settingsKey) || 0) + 1);
    const prev = modeEl.value;
    modeEl.replaceChildren(...[...counts].sort((a, b) => b[1] - a[1])
      .map(([k, n]) => h('option', { value: k, textContent: `${modeLabel(k)}` })));
    if (prev && counts.has(prev)) modeEl.value = prev;
    modeEl.hidden = counts.size === 0;
  }

  function render() {
    const games = allGames.filter((g) => g.settingsKey === modeEl.value).sort((a, b) => a.id - b.id);
    if (!games.length) {
      app.replaceChildren(h('div', { className: 'empty', textContent: 'No games yet. Play a round and your stats will appear here.' }));
      return;
    }
    const scores = games.map((g) => g.score);
    const qs = games.flatMap((g) => g.questions || []);
    const overall = qs.length ? avg(qs.map((q) => q.ms)) : 0;

    const kids = [h('div', { className: 'tiles' },
      tile(Math.max(...scores), 'High score'),
      tile(games.length, 'Attempts'),
      tile(avg(scores.slice(-10)).toFixed(1), 'Avg last 10'),
      tile(qs.length ? secs(overall) : '–', 'Per question'))];

    if (scores.length > 1) {
      kids.push(section(`Score trend · last ${Math.min(30, scores.length)}`, trendChart(scores.slice(-30))));
    }

    if (qs.length) {
      const ops = groupAvg(qs, (q) => q.op).filter((o) => OPS.includes(o.k))
        .sort((a, b) => OPS.indexOf(a.k) - OPS.indexOf(b.k));
      const maxOp = Math.max(...ops.map((o) => o.avg));
      kids.push(section('Time by operation',
        ...ops.map((o) => barRow(`${OP_NAMES[o.k]} (${o.n})`, secs(o.avg), o.avg / maxOp))));

      const more = [];
      const skills = groupAvg(qs, skillOf).filter((s) => s.n >= 3).sort((a, b) => b.avg - a.avg).slice(0, 6);
      if (skills.length) {
        more.push(section('Weakest skills',
          ...skills.map((s) => {
            const d = (s.avg - overall) / 1000;
            return barRow(`${s.k} (${s.n})`, `${d >= 0 ? '+' : ''}${d.toFixed(2)}s`, s.avg / skills[0].avg, d > 0 ? 'bad' : '');
          }),
          h('div', { className: 'note', textContent: 'Seconds slower (+) or faster (−) than your average question. Needs 3+ samples.' })));
      }
      const slow = groupAvg(qs, (q) => `${q.a} ${q.op} ${q.b}`).sort((a, b) => b.avg - a.avg).slice(0, 5);
      more.push(section('Slowest problems', ...slow.map((s) => barRow(s.k, secs(s.avg), s.avg / slow[0].avg))));

      const timed = qs.filter((q) => q.thinkMs != null && q.thinkMs <= q.ms);
      if (timed.length) {
        const think = avg(timed.map((q) => q.thinkMs));
        const type = avg(timed.map((q) => q.ms - q.thinkMs));
        more.push(section('Thinking vs typing',
          barRow('Thinking (to 1st key)', secs(think), think / (think + type)),
          barRow('Typing', secs(type), type / (think + type))));
      }

      const details = h('details', { className: 'more', open: moreOpen },
        h('summary', {}, h('span', { textContent: 'Detailed stats' })),
        h('div', {}, ...more));
      details.addEventListener('toggle', () => { moreOpen = details.open; });
      kids.push(details);
    }
    app.replaceChildren(...kids);
  }

  function load() {
    chrome.storage.local.get({ games: [] }, ({ games }) => {
      allGames = games;
      buildModes();
      render();
    });
  }

  function open() {
    if (!host) build();
    load();
    requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('open')));
    isOpen = true;
  }
  function close() {
    if (panel) panel.classList.remove('open');
    isOpen = false;
  }
  const toggle = () => (isOpen ? close() : open());

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen) close(); });
  chrome.storage.onChanged.addListener(() => { if (host) load(); });
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'zt-toggle') { toggle(); sendResponse({ ok: true }); }
  });

  globalThis.ZTPanel = { open, close, toggle, get host() { return host; } };
})();
