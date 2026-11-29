(() => {
  const TAG = '[ZetamacTracker]';
  const PROBLEM_RE = /^\s*(\d+)\s*([+\-–−×x*÷\/])\s*(\d+)\s*=?\s*$/;
  const OP_MAP = { '+': '+', '-': '−', '–': '−', '−': '−', '×': '×', 'x': '×', '*': '×', '÷': '÷', '/': '÷' };

  const settingsKey = new URLSearchParams(location.search).get('key') || 'unknown';
  let problemEl = null;
  let current = null;       // question currently on screen
  let lastChangeAt = 0;
  const questions = [];
  let duration = null;
  let saved = false;

  function parse(text) {
    const m = text.match(PROBLEM_RE);
    if (!m) return null;
    return { a: +m[1], op: OP_MAP[m[2]] || m[2], b: +m[3], text: text.trim() };
  }

  function findProblemEl() {
    const byClass = document.querySelector('.problem');
    if (byClass && parse(byClass.textContent)) return byClass;
    for (const el of document.querySelectorAll('span, div, p')) {
      if (el.children.length === 0 && parse(el.textContent)) return el;
    }
    return null;
  }

  function readNumber(re) {
    const m = document.body.innerText.match(re);
    return m ? +m[1] : null;
  }

  function startQuestion(p) {
    current = { ...p, shownAt: performance.now(), firstKeyAt: null, backspaces: 0 };
  }

  function finishQuestion(now) {
    if (!current) return;
    questions.push({
      a: current.a,
      op: current.op,
      b: current.b,
      ms: Math.round(now - current.shownAt),
      thinkMs: current.firstKeyAt ? Math.round(current.firstKeyAt - current.shownAt) : null,
      backspaces: current.backspaces
    });
  }

  function onProblemChange() {
    const p = parse(problemEl.textContent);
    if (!p) return;
    const now = performance.now();
    if (current && p.text === current.text && now - lastChangeAt < 100) return; // duplicate mutation
    lastChangeAt = now;
    finishQuestion(now);
    startQuestion(p);
  }

  document.addEventListener('keydown', (e) => {
    if (!current) return;
    if (current.firstKeyAt === null && /^[0-9\-]$/.test(e.key)) current.firstKeyAt = performance.now();
    if (e.key === 'Backspace') current.backspaces++;
  }, true);

  function saveGame() {
    if (saved || !current) return;
    saved = true;
    const pageScore = readNumber(/Score:\s*(\d+)/);
    const game = {
      id: Date.now(),
      date: new Date().toISOString(),
      settingsKey,
      duration,
      score: pageScore ?? questions.length,
      questions
    };
    chrome.storage.local.get({ games: [] }, ({ games }) => {
      games.push(game);
      chrome.storage.local.set({ games }, () => { console.log(TAG, "saved game", game); globalThis.ZTPanel?.open(); chrome.runtime.sendMessage({ type: "zt-submit", game }, (r) => console.log(TAG, "leaderboard submit", r)); });
    });
  }

  function tick() {
    if (!problemEl) {
      problemEl = findProblemEl();
      if (problemEl) {
        console.log(TAG, 'found problem element', problemEl);
        startQuestion(parse(problemEl.textContent));
        new MutationObserver(onProblemChange)
          .observe(problemEl, { childList: true, characterData: true, subtree: true });
      }
      return;
    }
    const secondsLeft = readNumber(/Seconds left:\s*(\d+)/);
    if (duration === null && secondsLeft > 0) duration = secondsLeft;
    const hidden = problemEl.offsetParent === null;
    if (secondsLeft === 0 || hidden) {
      saveGame();
      clearInterval(timer);
    }
  }

  const timer = location.pathname.startsWith('/game') ? setInterval(tick, 200) : null;
})();
