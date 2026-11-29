import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const DEFAULT_KEY = 'a7220a92';
const OPS = new Set(['+', '−', '×', '÷']);
const inRange = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;

// Zetamac default ranges: + (2–100)+(2–100), − is the reverse of +, × (2–12)×(2–100), ÷ is the reverse of ×
function fitsDefault(q: { a: number; op: string; b: number }) {
  const { a, op, b } = q;
  if (op === '+') return inRange(a, 2, 100) && inRange(b, 2, 100);
  if (op === '−') return inRange(b, 2, 100) && inRange(a - b, 2, 100);
  if (op === '×') return inRange(Math.min(a, b), 2, 12) && inRange(Math.max(a, b), 2, 100);
  if (op === '÷') return inRange(b, 2, 12) && a % b === 0 && inRange(a / b, 2, 100);
  return false;
}

function validate(g: any): string | null {
  if (!g || typeof g !== 'object') return 'bad payload';
  const { score, settingsKey, duration, questions } = g;
  if (!inRange(score, 0, 300)) return 'bad score';
  if (typeof settingsKey !== 'string' || !/^[a-z0-9]{4,16}$/i.test(settingsKey)) return 'bad mode';
  if (!inRange(duration, 10, 600)) return 'bad duration';
  if (!Array.isArray(questions) || Math.abs(questions.length - score) > 1) return 'score does not match question log';
  let total = 0;
  for (const q of questions) {
    if (!q || !OPS.has(q.op) || !Number.isInteger(q.a) || !Number.isInteger(q.b) || !Number.isFinite(q.ms)) return 'bad question';
    if (q.ms < 250) return 'answer too fast';
    if (settingsKey === DEFAULT_KEY && !fitsDefault(q)) return 'problem outside default ranges';
    total += q.ms;
  }
  if (total > (duration + 2) * 1000) return 'answer times exceed game length';
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 1. who is this? (anonymous users still have a real user id)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !user) return json({ error: 'not signed in' }, 401);

  // 2. is the game believable?
  let game: any;
  try { game = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const problem = validate(game);
  if (problem) return json({ error: problem }, 422);

  // 3. rate limit: at most one game per game-length
  const { data: last } = await admin.from('scores').select('created_at')
    .eq('user_id', user.id).order('created_at', { ascending: false }).limit(1);
  if (last?.length && Date.now() - new Date(last[0].created_at).getTime() < (game.duration - 5) * 1000) {
    return json({ error: 'too many submissions' }, 429);
  }

  // 4. save it (only the fields we expect)
  const questions = game.questions.map((q: any) => ({
    a: q.a, op: q.op, b: q.b, ms: Math.round(q.ms),
    thinkMs: Number.isFinite(q.thinkMs) ? Math.round(q.thinkMs) : null,
    backspaces: Number.isInteger(q.backspaces) ? q.backspaces : 0,
  }));
  const { error: dbErr } = await admin.from('scores').insert({
    user_id: user.id, score: game.score, settings_key: game.settingsKey, duration: game.duration, questions,
  });
  if (dbErr) return json({ error: dbErr.message }, 400);

  return json({ ok: true });
});