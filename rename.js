(() => {
  const PENCIL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const HINT = '3–20 letters, numbers or _';

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    Object.assign(el, props);
    for (const k of kids) el.append(k);
    return el;
  }

  let root, panel, input, msg, btn;
  const showing = () => !!panel && panel.classList.contains('show-rename');

  function setup() {
    root = globalThis.ZTPanel?.host?.shadowRoot;
    if (!root || root.querySelector('.pencil')) return;
    panel = root.querySelector('.panel');
    const actions = root.querySelector('.actions');
    const header = root.querySelector('header');
    if (!panel || !actions || !header) return;

    btn = h('button', { className: 'pencil', title: 'Change display name', onclick: () => toggle() });
    btn.innerHTML = PENCIL;
    actions.insertBefore(btn, actions.querySelector('.trophy') || actions.querySelector('.close'));

    input = h('input', { type: 'text', maxLength: 20, placeholder: 'Display name', spellcheck: false });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') toggle(false);
    });
    msg = h('div', { className: 'note', textContent: HINT });

    const card = h('section', { className: 'rename' },
      h('h2', { textContent: 'Display name' }),
      h('div', { className: 'rename-row' }, input, h('button', { className: 'save', textContent: 'Save', onclick: submit })),
      h('div', { className: 'rename-foot' }, msg, h('button', { className: 'cancel', textContent: 'Cancel', onclick: () => toggle(false) })));
    panel.insertBefore(card, header.nextSibling);
  }

  function toggle(force) {
    const on = force ?? !showing();
    panel.classList.toggle('show-rename', on);
    btn.classList.toggle('active', on);
    if (!on) return;
    msg.textContent = HINT;
    msg.classList.remove('bad');
    chrome.runtime.sendMessage({ type: 'zt-profile' }, (res) => {
      if (res && res.ok) { input.value = res.data.username; input.select(); }
    });
    input.focus();
  }

  function fail(text) { msg.textContent = text; msg.classList.add('bad'); }

  function submit() {
    const name = input.value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return fail('Use ' + HINT);
    msg.textContent = 'Saving…';
    msg.classList.remove('bad');
    chrome.runtime.sendMessage({ type: 'zt-rename', username: name }, (res) => {
      if (chrome.runtime.lastError || !res) return fail('Could not reach the server');
      if (!res.ok) return fail(res.error);
      msg.textContent = 'Saved ✓';
      setTimeout(() => toggle(false), 700);
    });
  }

  new MutationObserver(setup).observe(document.documentElement, { childList: true });
  setup();
})();
