(() => {
  const DEFAULT_KEY = 'a7220a92';
  const TROPHY = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>';

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    Object.assign(el, props);
    for (const k of kids) el.append(k);
    return el;
  }

  let root, panel, board, btn;
  const mode = () => root.querySelector('select')?.value || DEFAULT_KEY;
  const showing = () => !!panel && panel.classList.contains('show-board');

  // add the trophy button + an empty board view once the panel exists
  function setup() {
    root = globalThis.ZTPanel?.host?.shadowRoot;
    if (!root || root.querySelector('.trophy')) return;
    panel = root.querySelector('.panel');
    const actions = root.querySelector('.actions');
    const header = root.querySelector('header');
    if (!panel || !actions || !header) return;

    btn = h('button', { className: 'trophy', title: 'Leaderboard', onclick: () => toggle() });
    btn.innerHTML = TROPHY;
    actions.insertBefore(btn, actions.querySelector('.close'));

    board = h('div', { className: 'board' });
    panel.insertBefore(board, header.nextSibling);

    root.querySelector('select')?.addEventListener('change', () => { if (showing()) fetchBoard(); });
  }

  function toggle(force) {
    const on = force ?? !showing();
    panel.classList.toggle('show-board', on);
    btn.classList.toggle('active', on);
    if (on) fetchBoard();
  }

  function fetchBoard() {
    if (!board.childElementCount) board.append(h('div', { className: 'empty', textContent: 'Loading leaderboard…' }));
    chrome.runtime.sendMessage({ type: 'zt-board', mode: mode() }, (res) => {
      if (chrome.runtime.lastError || !res) return showMessage('Could not reach the leaderboard.');
      if (!res.ok) return showMessage(res.error);
      render(res.data);
    });
  }

  function showMessage(text) {
    board.replaceChildren(h('div', { className: 'empty', textContent: text }));
  }

  function render({ top, me, mine }) {
    const you = h('section', { className: 'lb-you' }, h('h2', { textContent: 'Your ranking' }));
    if (mine) {
      const pct = Math.max(1, Math.round((100 * mine.pos) / mine.total_players));
      you.append(
        h('div', { className: 'lb-rank' },
          h('b', { textContent: '#' + mine.pos }),
          h('span', { textContent: `of ${mine.total_players} player${mine.total_players === 1 ? '' : 's'}` })),
        h('div', { className: 'note', textContent: `Best ${mine.best_score} · Top ${pct}% · playing as ${me}` }));
    } else {
      you.append(h('div', { className: 'note', textContent: `Finish a full game to get ranked. You're playing as ${me}.` }));
    }

    const list = h('section', {}, h('h2', { textContent: 'Top 10' }));
    if (!top.length) list.append(h('div', { className: 'empty', textContent: 'No scores yet. Be the first!' }));
    for (const r of top) {
      const isMe = r.player === me;
      list.append(h('div', { className: 'lb-row' + (isMe ? ' me' : '') },
        h('span', { className: 'lb-pos p' + r.pos, textContent: String(r.pos) }),
        h('span', { className: 'lb-name', textContent: r.player + (isMe ? ' (you)' : '') }),
        h('span', { className: 'lb-score', textContent: String(r.best_score) })));
    }
    board.replaceChildren(you, list);
  }

  // the panel is created lazily, so watch for it
  new MutationObserver(setup).observe(document.documentElement, { childList: true });
  setup();

  // refresh the board after a game is submitted
  chrome.storage.onChanged.addListener((changes) => {
    if ((changes.lastSubmit || changes.profile) && showing()) fetchBoard();
  });
})();
