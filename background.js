const SUPABASE_URL = 'https://lycjzqqhgwqkdthxpsrq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_dvNSUtMPii8O2mGovhoB4Q_2Ybc7Uvh'; // public by design; RLS + the Edge Function protect the data

// ---------- toolbar icon: toggle panel on Zetamac, otherwise open Zetamac ----------
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'zt-toggle' });
  } catch {
    chrome.tabs.create({ url: 'https://arithmetic.zetamac.com/' });
  }
});

// ---------- tiny Supabase client (plain fetch, no library needed) ----------
async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(SUPABASE_URL + path, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error((data && (data.error || data.message || data.msg)) || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- anonymous session (created once, refreshed automatically) ----------
const toSession = (d) => ({
  access_token: d.access_token,
  refresh_token: d.refresh_token,
  expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
  user_id: d.user.id,
});

async function loadSession() {
  const { session } = await chrome.storage.local.get('session');
  if (session && session.expires_at - 60 > Date.now() / 1000) return session;   // still valid

  if (session?.refresh_token) {
    try {
      const s = toSession(await api('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: session.refresh_token },
      }));
      await chrome.storage.local.set({ session: s });
      return s;
    } catch (e) {
      // only start over if Supabase says the refresh token is dead (not on a network blip)
      if (![400, 401, 403].includes(e.status)) throw e;
    }
  }

  const s = toSession(await api('/auth/v1/signup', { method: 'POST', body: { data: {} } }));
  await chrome.storage.local.set({ session: s, profile: null });
  return s;
}

// lock so two simultaneous calls can't create two accounts
let sessionPromise = null;
const getSession = () => (sessionPromise ??= loadSession().finally(() => { sessionPromise = null; }));

// ---------- username (auto-generated, renamable) ----------
const ADJ = ['Quick', 'Swift', 'Sharp', 'Clever', 'Rapid', 'Brisk', 'Nimble', 'Bright', 'Keen', 'Witty', 'Lucky', 'Bold'];
const ANIMALS = ['Otter', 'Falcon', 'Fox', 'Lynx', 'Hawk', 'Panda', 'Tiger', 'Koala', 'Raven', 'Wolf', 'Gecko', 'Heron'];
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
const randomName = () => pick(ADJ) + pick(ANIMALS) + Math.floor(10 + Math.random() * 90);

async function ensureProfile() {
  const s = await getSession();
  const { profile } = await chrome.storage.local.get('profile');
  if (profile && profile.id === s.user_id) return profile;

  const rows = await api(`/rest/v1/profiles?id=eq.${s.user_id}&select=id,username`, { token: s.access_token });
  if (rows.length) { await chrome.storage.local.set({ profile: rows[0] }); return rows[0]; }

  for (let i = 0; i < 5; i++) {   // retry if the random name is already taken
    try {
      const [p] = await api('/rest/v1/profiles?select=id,username', {
        method: 'POST', token: s.access_token, headers: { Prefer: 'return=representation' },
        body: { id: s.user_id, username: randomName() },
      });
      await chrome.storage.local.set({ profile: p });
      return p;
    } catch (e) {
      if (e.status !== 409) throw e;
    }
  }
  throw new Error('Could not create a username');
}

async function rename(username) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new Error('Use 3–20 letters, numbers or _');
  const s = await getSession();
  const p = await ensureProfile();
  try {
    const [row] = await api(`/rest/v1/profiles?id=eq.${p.id}&select=id,username`, {
      method: 'PATCH', token: s.access_token, headers: { Prefer: 'return=representation' }, body: { username },
    });
    await chrome.storage.local.set({ profile: row });
    return row;
  } catch (e) {
    if (e.status === 409) throw new Error('That name is taken');
    throw e;
  }
}

// ---------- scores ----------
async function submitGame(game) {
  const s = await getSession();
  await ensureProfile();
  try {
    const res = await api('/functions/v1/submit-score', {
      method: 'POST', token: s.access_token,
      body: { score: game.score, settingsKey: game.settingsKey, duration: game.duration, questions: game.questions },
    });
    await chrome.storage.local.set({ lastSubmit: { at: Date.now(), ok: true } });
    return res;
  } catch (e) {
    await chrome.storage.local.set({ lastSubmit: { at: Date.now(), ok: false, error: e.message } });
    throw e;
  }
}

async function getLeaderboard(mode) {
  const rows = await api('/rest/v1/rpc/get_leaderboard', { method: 'POST', body: { mode, lim: 50 } });
  const { profile } = await chrome.storage.local.get('profile');
  return { rows, me: profile ? profile.username : null };
}

// ---------- messages from content.js / panel.js ----------
const handlers = {
  'zt-submit': (m) => submitGame(m.game),
  'zt-leaderboard': (m) => getLeaderboard(m.mode),
  'zt-profile': () => ensureProfile(),
  'zt-rename': (m) => rename(m.username),
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const fn = handlers[msg && msg.type];
  if (!fn) return;
  fn(msg).then(
    (data) => sendResponse({ ok: true, data }),
    (e) => sendResponse({ ok: false, error: e.message })
  );
  return true;   // keep the message channel open for the async response
});

// ---------- leaderboard view: top 10 + my rank ----------
async function getBoard(mode) {
  const s = await getSession();
  const p = await ensureProfile();
  const [top, mine] = await Promise.all([
    api('/rest/v1/rpc/get_leaderboard', { method: 'POST', token: s.access_token, body: { mode, lim: 10 } }),
    api('/rest/v1/rpc/get_my_rank', { method: 'POST', token: s.access_token, body: { mode } }),
  ]);
  return { top, me: p.username, mine: mine[0] || null };
}
handlers['zt-board'] = (m) => getBoard(m.mode);
