'use strict';

// ─────────────── storage ───────────────
const STORE = 'kla.v1';
const AVATARS = ['🦄', '🐯', '🐼', '🦊', '🐸', '🐙', '🦖', '🐬', '🦋', '🐨', '🚀', '⭐'];
let S = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.kids)) return Object.assign({ stats: {}, sound: true }, s);
  } catch (e) { /* private mode etc. */ }
  return { kids: [], stats: {}, sound: true };
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ignore */ } }
function stat(kid) {
  if (!S.stats[kid.id]) S.stats[kid.id] = { week: {}, total: 0, best: {}, days: [], spellings: [] };
  return S.stats[kid.id];
}

// ─────────────── family sharing ───────────────
let screen = 'home', syncing = false, syncAgain = false;
function touch(kid) { kid.updatedAt = Date.now(); save(); syncSoon(); }
let syncTimer;
function syncSoon(ms = 800) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); }

async function syncNow() {
  if (!S.family || !window.Sync || !Sync.enabled() || !navigator.onLine) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  try {
    const remote = await Sync.list(S.family);
    const before = JSON.stringify([S.kids, S.stats]);
    const rById = new Map(remote.map((r) => [r.kid.id, r]));
    // A child added on this tablet before joining, with the same name as one already in the family: treat as the same child.
    for (const k of S.kids.filter((x) => !x.synced && !rById.has(x.id))) {
      const twin = remote.find((r) => r.kid.name.trim().toLowerCase() === k.name.trim().toLowerCase() && !S.kids.some((x) => x.id === r.kid.id));
      if (twin) { S.stats[twin.kid.id] = S.stats[k.id]; delete S.stats[k.id]; k.id = twin.kid.id; }
    }
    const toPush = [];
    const gone = new Set(S.deleted || []);
    for (const r of remote) {
      if (gone.has(r.kid.id)) { await Sync.del(S.family, r.kid.id); continue; } // removed on this tablet
      const local = kidById(r.kid.id);
      if (!local) { S.kids.push(Object.assign({}, r.kid, { synced: true })); S.stats[r.kid.id] = r.stats; continue; }
      const localNewer = (local.updatedAt || 0) > (r.kid.updatedAt || 0);
      if (!localNewer) Object.assign(local, r.kid);
      local.synced = true;
      S.stats[local.id] = Sync.mergeStats(stat(local), r.stats, localNewer);
      const mine = { kid: kidRecord(local), stats: S.stats[local.id] };
      if (JSON.stringify(mine) !== JSON.stringify({ kid: r.kid, stats: r.stats })) toPush.push(mine);
    }
    for (const k of S.kids.slice()) {
      if (rById.has(k.id)) continue;
      if (k.synced) { S.kids = S.kids.filter((x) => x !== k); delete S.stats[k.id]; } // removed on another tablet
      else { k.synced = true; toPush.push({ kid: kidRecord(k), stats: stat(k) }); }
    }
    for (const rec of toPush) await Sync.put(S.family, rec);
    S.lastSync = Date.now(); S.syncError = null;
    save();
    if (JSON.stringify([S.kids, S.stats]) !== before) refreshScreen();
  } catch (e) {
    S.syncError = String(e.message || e); save();
  } finally {
    syncing = false;
    const el = document.getElementById('syncStatus'); if (el) el.textContent = syncStatusText();
    if (syncAgain) { syncAgain = false; syncSoon(200); }
  }
}
function kidRecord(k) { const { synced, ...rest } = k; return rest; }
function syncStatusText() {
  if (S.syncError) return '⚠️ Couldn\'t sync, will try again. (' + S.syncError + ')';
  if (!S.lastSync) return 'Not synced yet';
  const mins = Math.round((Date.now() - S.lastSync) / 60000);
  return '✅ Synced ' + (mins < 1 ? 'just now' : mins + ' min ago');
}
function refreshScreen() {
  if (screen === 'home') renderHome();
  else if (screen === 'hub' && kidById(app().dataset.kid)) renderHub(app().dataset.kid);
  else if (screen === 'parent') renderParent();
}
setInterval(() => { if (document.visibilityState === 'visible' && screen !== 'quiz') syncNow(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
window.addEventListener('online', () => syncNow());

// ─────────────── helpers ───────────────
const $ = (sel) => document.querySelector(sel);
const app = () => $('#app');
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pad(n) { return String(n).padStart(2, '0'); }
function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function weekKey(d = new Date()) { const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return dayKey(m); }
function streak(st) {
  const days = new Set(st.days);
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // streak still alive until end of today
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function starsFor(pct) { return pct >= 100 ? 3 : pct >= 80 ? 2 : pct >= 50 ? 1 : 0; }
function starStr(n) { return '★'.repeat(n) + '☆'.repeat(3 - n); }
function kidById(id) { return S.kids.find((k) => k.id === id); }
function packsFor(kid) { return window.PACKS.filter((p) => p.year === kid.year); }
function contentYear(kid) { return kid.year <= 2 ? 1 : 4; }

// distractors for a numeric answer
function numOpts(ans, extra = []) {
  const set = new Set([ans]);
  const cands = shuffle([...extra, ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10, ans + 3]);
  for (const c of cands) { if (set.size >= 4) break; if (Number.isInteger(c) && c >= 0) set.add(c); }
  let k = 4; while (set.size < 4) set.add(ans + k++);
  return [...set].map(String);
}
function Q(q, options, explain, pic, extra = {}) { return Object.assign({ q, answer: String(options[0]), options: shuffle(options.map(String)), explain, pic }, extra); }

// ─────────────── sound & speech ───────────────
let actx;
function beep(good) {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = good ? [523, 659, 784] : [220, 175];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = good ? 'triangle' : 'sawtooth'; o.frequency.value = f;
      const t = actx.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(good ? 0.18 : 0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.2);
    });
  } catch (e) { /* no audio */ }
}
// Devices ship many voices; most defaults are the old robotic ones. Score each voice and
// prefer natural/enhanced British female voices (iPad: Serena/Kate/Stephanie "Enhanced",
// Android: Google UK English Female, Windows/Edge: Sonia/Libby/Maisie "Natural").
const NICE = /natural|neural|enhanced|premium|siri/;
const FEMALE = /serena|kate|stephanie|martha|sonia|libby|maisie|hazel|susan|fiona|moira|karen|tessa|samantha|catherine|female|zira|aria|jenny|emma|amy|olivia/;
const AVOID = /daniel|arthur|oliver|george|ryan|thomas|\bmale\b|rishi|fred|albert|bad news|bells|bubbles|boing|whisper|zarvox|trinoids|cellos|organ|jester|superstar|wobble|junior|ralph|grandpa|grandma|eddy|reed|rocko|sandy|shelley|flo\b|good news|hysterical|deranged/;
function voiceScore(v) {
  const n = v.name.toLowerCase(), lang = v.lang.replace('_', '-').toLowerCase();
  if (!lang.startsWith('en')) return -1;
  let s = lang === 'en-gb' ? 40 : 10;
  if (NICE.test(n)) s += 50;
  if (/google uk english female/.test(n)) s += 45;
  if (FEMALE.test(n)) s += 25;
  if (AVOID.test(n)) s -= 60;
  return s;
}
function englishVoices() {
  try { return speechSynthesis.getVoices().filter((v) => voiceScore(v) >= 0).sort((a, b) => voiceScore(b) - voiceScore(a)); } catch (e) { return []; }
}
function chosenVoice() {
  const vs = englishVoices();
  return (S.voice && vs.find((v) => v.voiceURI === S.voice)) || vs[0] || null;
}
if ('speechSynthesis' in window) {
  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener('voiceschanged', () => { const sel = document.getElementById('voiceSel'); if (sel) fillVoices(sel); });
  } catch (e) { /* old browsers */ }
}
function say(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/___/g, 'blank').replace(/…/g, '...').replace(/−/g, ' minus ').replace(/×/g, ' times ').replace(/÷/g, ' divided by '));
    const v = chosenVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
    u.rate = S.voiceRate || 0.95; u.pitch = 1.05;
    speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}

// ─────────────── question generators ───────────────
const ITEMS = ['🍎', '⭐', '🐞', '🚗', '🐟', '🍓', '⚽', '🦆', '🧁', '🌼'];
function toRoman(n) {
  const map = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of map) while (n >= v) { s += r; n -= v; } return s;
}
function misspell(word) {
  const w = word.toLowerCase(), out = new Set();
  const vowels = 'aeiou';
  const tries = [
    () => { const i = rnd(1, w.length - 1); return w.slice(0, i) + w.slice(i + 1); },                       // drop a letter
    () => { const i = rnd(1, w.length - 2); return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); },     // swap two
    () => { const i = rnd(1, w.length - 1); return w.slice(0, i) + w[i] + w.slice(i); },                    // double a letter
    () => { const is = [...w].map((c, i) => (vowels.includes(c) ? i : -1)).filter((i) => i > 0); if (!is.length) return w; const i = pick(is); return w.slice(0, i) + pick(vowels.replace(w[i], '')) + w.slice(i + 1); },
    () => w.replace('ie', 'ei').replace('ou', 'ow'),
    () => w.replace(/(.)\1/, '$1'),                                                                          // undouble
    () => w.replace('c', 'k').replace('ph', 'f'),
    () => w.replace('s', 'c').replace('y', 'ey'),
    () => w.replace(/e$/, '').replace(/ght/, 'te'),
  ];
  let guard = 0;
  while (out.size < 3 && guard++ < 200) {
    const m = pick(tries)();
    if (m && m !== w && m.length > 1) out.add(m);
  }
  const fix = (s) => (word[0] === word[0].toUpperCase() ? s[0].toUpperCase() + s.slice(1) : s);
  return [...out].slice(0, 3).map(fix);
}
function spellQ(word, typed) {
  if (typed) return { q: 'Listen and type the word.', say: word, answer: word, typed: true, pic: '🎧' };
  return Q('Which spelling is correct?', [word, ...misspell(word)], null, '✏️', { say: word, sayFirst: true });
}

const GEN = {
  y1count() {
    const t = rnd(1, 6);
    if (t === 1) { const n = rnd(2, 10), it = pick(ITEMS); return Q(`How many ${it} can you count?`, numOpts(n), null, it.repeat(n), { bigPic: true }); }
    if (t === 2) { const n = rnd(5, 99); return Q(`What is one more than ${n}?`, numOpts(n + 1)); }
    if (t === 3) { const n = rnd(5, 99); return Q(`What is one less than ${n}?`, numOpts(n - 1)); }
    if (t === 4) { const step = pick([2, 5, 10]), s = step * rnd(1, 6); return Q(`Count in ${step}s: ${s}, ${s + step}, ${s + 2 * step}, …?`, numOpts(s + 3 * step, [s + 3 * step + 1])); }
    if (t === 5) { const a = rnd(1, 50), b = a + rnd(1, 30); return Q(`Which number is bigger: ${a} or ${b}?`, [b, a]); }
    const n = rnd(11, 19); return Q(`${n} is 1 ten and how many ones?`, numOpts(n - 10));
  },
  y1bonds() {
    const total = Math.random() < 0.7 ? 10 : 20;
    const a = rnd(0, total), b = total - a;
    return pick([
      () => Q(`${a} + ? = ${total}`, numOpts(b), `${a} + ${b} = ${total}`, '🤝'),
      () => Q(`What goes with ${a} to make ${total}?`, numOpts(b), `${a} + ${b} = ${total}`, '🤝'),
      () => Q(`${total} − ${a} = ?`, numOpts(b), null, '🤝'),
    ])();
  },
  y1addsub() {
    if (Math.random() < 0.5) { const a = rnd(1, 12), b = rnd(1, 20 - a); return Q(`${a} + ${b} = ?`, numOpts(a + b), null, '➕'); }
    const a = rnd(3, 20), b = rnd(1, a); return Q(`${a} − ${b} = ?`, numOpts(a - b), null, '➖');
  },
  y4times() {
    const a = rnd(2, 12), b = rnd(2, 12), p = a * b;
    const near = [a * (b + 1), a * (b - 1), (a + 1) * b, p + 1, p - 1];
    return pick([
      () => Q(`${a} × ${b} = ?`, numOpts(p, near)),
      () => Q(`${a} × ${b} = ?`, numOpts(p, near)),
      () => Q(`${p} ÷ ${a} = ?`, numOpts(b, [b + 1, b - 1, a])),
      () => Q(`${a} × ? = ${p}`, numOpts(b, [b + 1, b - 1, a])),
    ])();
  },
  y4place() {
    const t = rnd(1, 6);
    if (t === 1) {
      const n = rnd(1000, 9999), s = String(n), i = rnd(0, 3), d = Number(s[i]) || 1, place = [1000, 100, 10, 1][i];
      const num = Number(s.slice(0, i) + d + s.slice(i + 1));
      return Q(`What is the value of the ${d} in ${num}?`, [d * place, d * place * 10, d * place / 10 || d * 10000, d].filter((v, j, a) => a.indexOf(v) === j).concat([d * place + 1]).slice(0, 4));
    }
    if (t === 2) { const n = rnd(1000, 8999); return Q(`What is 1000 more than ${n}?`, numOpts(n + 1000, [n + 100, n + 10, n + 10000])); }
    if (t === 3) {
      const n = rnd(1000, 9999), to = pick([10, 100, 1000]), r = Math.round(n / to) * to, lo = Math.floor(n / to) * to;
      const opts = [...new Set([r, lo === r ? lo + to : lo, r - to, r + to, r + 2 * to])].slice(0, 4);
      return Q(`Round ${n} to the nearest ${to}.`, opts);
    }
    if (t === 4) { const s = rnd(1, 5), m = rnd(s + 1, s + 6); return Q(`It is ${s}°C. The temperature drops by ${m}°C. What is it now?`, [`${s - m}°C`, `${m - s}°C`, `${s - m - 1}°C`, `${s + m}°C`], 'Count back through zero.', '🌡️'); }
    if (t === 5) { const n = rnd(100, 999); return Q(`What is ${n} × 10?`, numOpts(n * 10, [n * 100, n + 10])); }
    const a = rnd(1000, 9999), b = a + pick([1, 10, 100, 1000]) * pick([1, -1]); return Q(`Which is larger: ${a} or ${b}?`, [Math.max(a, b), Math.min(a, b)]);
  },
  y4roman() {
    const n = rnd(1, 100), r = toRoman(n);
    const others = shuffle([n + 1, n - 1, n + 10, n - 10, n + 5, n + 4].filter((x) => x >= 1 && x <= 100)).slice(0, 3);
    if (Math.random() < 0.5) return Q(`What is ${n} in Roman numerals?`, [r, ...others.map(toRoman)], null, '🏛️');
    return Q(`What number is ${r}?`, [n, ...others], null, '🏛️');
  },
  y4measure() {
    const t = rnd(1, 7);
    const l = rnd(2, 12), w = rnd(2, 9);
    if (t === 1) return Q(`A rectangle is ${l} cm long and ${w} cm wide. What is its perimeter?`, numOpts(2 * (l + w), [l * w, l + w]).map((x) => x + ' cm'), 'Add up all four sides.', '▭');
    if (t === 2) return Q(`A rectangle is ${l} squares long and ${w} squares wide. What is its area?`, numOpts(l * w, [2 * (l + w), l + w]).map((x) => x + ' squares'), `${l} × ${w} = ${l * w}`, '🟩');
    if (t === 3) { const k = rnd(1, 9); return Q(`How many metres are in ${k} km?`, [k * 1000, k * 100, k * 10, k * 10000].map((x) => x + ' m')); }
    if (t === 4) { const k = rnd(2, 15); return Q(`How many mm are in ${k} cm?`, [k * 10, k * 100, k, k * 1000].map((x) => x + ' mm')); }
    if (t === 5) { const k = rnd(2, 9); return Q(`How many minutes are in ${k} hours?`, numOpts(k * 60, [k * 100, k * 30]).map((x) => x + ' min'), null, '⏰'); }
    if (t === 6) { const h = rnd(1, 11), m = pick(['00', '15', '30', '45']); return Q(`What is ${h}:${m} pm on a 24-hour clock?`, [`${h + 12}:${m}`, `${pad(h)}:${m}`, `${h + 10}:${m}`, `${h + 2}:${m}`], 'Add 12 to the hours after midday.', '🕐'); }
    const k = rnd(2, 9); return Q(`How many grams are in ${k} kg?`, [k * 1000, k * 100, k * 10, k].map((x) => x + ' g'), null, '⚖️');
  },
  spellY1() { return spellQ(pick(window.WORDS[1]), false); },
  spellY4() { return spellQ(pick(window.WORDS[4]), Math.random() < 0.4); },
};

function makeQuestions(pack, n) {
  if (pack.gen) {
    const out = [], seen = new Set(); let guard = 0;
    while (out.length < n && guard++ < 200) { const q = GEN[pack.gen](); if (!seen.has(q.q + q.say)) { seen.add(q.q + q.say); out.push(q); } }
    return out;
  }
  return shuffle(pack.q).slice(0, n).map(([q, opts, explain, pic]) => Q(q, opts, explain, pic));
}

// ─────────────── game state ───────────────
let G = null; // current game

function startGame(kidId, mode, packId) {
  const kid = kidById(kidId);
  const n = contentYear(kid) === 1 ? 8 : 10;
  let qs, title, packIdForBest = null;
  if (mode === 'pack') {
    const pack = window.PACKS.find((p) => p.id === packId);
    qs = makeQuestions(pack, n); title = pack.emoji + ' ' + pack.title; packIdForBest = pack.id;
  } else if (mode === 'mix') {
    const packs = packsFor(kid);
    qs = shuffle(Array.from({ length: n }, () => makeQuestions(pick(packs), 1)[0]).filter(Boolean)); title = '🎲 Daily mix';
  } else if (mode === 'spell') {
    const words = shuffle(stat(kid).spellings).slice(0, 10);
    qs = words.map((w) => spellQ(w, contentYear(kid) >= 3)); title = '📝 My spellings';
  } else if (mode === 'blitz') {
    title = '⚡ 60-second blitz'; qs = [];
  }
  G = { kid, mode, title, qs, i: 0, correct: 0, points: 0, run: 0, bestRun: 0, packId: packIdForBest, answered: false };
  if (mode === 'blitz') { G.gen = contentYear(kid) === 1 ? (Math.random() < 0.5 ? 'y1bonds' : 'y1addsub') : 'y4times'; G.qs = [GEN[G.gen]()]; G.endAt = Date.now() + 60000; tickBlitz(); }
  renderQuestion();
}

function tickBlitz() {
  clearInterval(G && G.timer);
  G.timer = setInterval(() => {
    const left = Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000));
    const el = $('#timer'); if (el) el.textContent = left + 's';
    if (left <= 0) { clearInterval(G.timer); finishGame(); }
  }, 250);
}

function renderQuestion() {
  screen = 'quiz';
  const q = G.qs[G.i];
  const blitz = G.mode === 'blitz';
  const total = blitz ? '' : `<div class="bar"><span style="width:${(G.i / G.qs.length) * 100}%"></span></div>`;
  app().innerHTML = `
    <div class="quiz">
      <div class="quiz-top">
        <button class="ghost" data-act="quit" aria-label="Stop">✕</button>
        <div class="quiz-title">${esc(G.title)}</div>
        <div class="pill">${blitz ? `<span id="timer">${Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000))}s</span> · ` : ''}⭐ ${G.points}</div>
      </div>
      ${total}
      ${G.run >= 3 ? `<div class="streak-flash">🔥 ${G.run} in a row!</div>` : ''}
      <div class="qcard">
        ${q.pic ? `<div class="pic ${q.bigPic ? 'big' : ''}">${esc(q.pic)}</div>` : ''}
        <div class="qtext">${esc(q.q)}</div>
        <button class="say" data-act="say" aria-label="Read it to me">🔊</button>
      </div>
      ${q.typed ? `
        <form class="typed" data-act="typed">
          <input id="typedIn" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Type it here" />
          <button class="btn primary" type="submit">Check</button>
        </form>` : `
        <div class="opts ${q.options.some((o) => o.length > 22) ? 'long' : ''}">
          ${q.options.map((o, j) => `<button class="opt c${j}" data-act="answer" data-val="${esc(o)}">${esc(o)}</button>`).join('')}
        </div>`}
      <div id="feedback" class="feedback"></div>
    </div>`;
  G.answered = false;
  if (q.typed) { const inp = $('#typedIn'); inp.focus(); say(q.say); }
  else if (q.sayFirst) say(q.say);
  else if (G.kid.readAloud && !blitz) readQuestion(q);
}
function readQuestion(q) {
  if (q.typed) return say(q.say);
  if (q.sayFirst) return say(q.say);
  const o = q.options;
  say(`${q.q} ... Is it: ${o.slice(0, -1).join(', ')}, or ${o[o.length - 1]}?`);
}

function answer(val) {
  if (G.answered) return;
  G.answered = true;
  const q = G.qs[G.i];
  const ok = q.typed ? val.trim().toLowerCase() === q.answer.toLowerCase() : val === q.answer;
  beep(ok);
  if (ok) {
    G.correct++; G.run++; G.bestRun = Math.max(G.bestRun, G.run);
    G.points += G.mode === 'blitz' ? 5 : 10 + (G.run >= 3 ? 5 : 0);
  } else G.run = 0;

  document.querySelectorAll('.opt').forEach((b) => {
    b.disabled = true;
    if (b.dataset.val === q.answer) b.classList.add('right');
    else if (b.dataset.val === val) b.classList.add('wrong');
  });
  const pill = document.querySelector('.pill');
  if (pill) pill.innerHTML = (G.mode === 'blitz' ? `<span id="timer">${Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000))}s</span> · ` : '') + `⭐ ${G.points}`;

  if (G.mode === 'blitz') {
    if (!ok) $('#feedback').innerHTML = `<div class="fb bad">It was <b>${esc(q.answer)}</b></div>`;
    setTimeout(() => { if (!G || G.done) return; G.qs.push(GEN[G.gen]()); G.i++; renderQuestion(); }, ok ? 250 : 900);
    return;
  }

  const praise = pick(['Brilliant!', 'Super!', 'Yes!', 'Amazing!', 'Spot on!', 'Great job!']);
  $('#feedback').innerHTML = `
    <div class="fb ${ok ? 'good' : 'bad'}">
      ${ok ? `🎉 ${praise}` : `Not quite — it's <b>${esc(q.answer)}</b>`}
      ${q.explain ? `<div class="explain">${esc(q.explain)}</div>` : ''}
    </div>
    <button class="btn primary next" data-act="next">${G.i + 1 < G.qs.length ? 'Next ➜' : 'See my score'}</button>`;
  if (q.typed) { const inp = $('#typedIn'); inp.disabled = true; inp.classList.add(ok ? 'right' : 'wrong'); }
  if (ok && !q.explain) setTimeout(() => { if (G && G.answered && G.qs[G.i] === q) next(); }, 1100);
  else $('.next').focus();
}

function next() {
  if (!G) return;
  G.i++;
  if (G.i >= G.qs.length) finishGame(); else renderQuestion();
}

function finishGame() {
  if (!G || G.done) return;
  G.done = true; clearInterval(G.timer);
  try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  const kid = G.kid, st = stat(kid);
  const answered = G.mode === 'blitz' ? G.i + (G.answered ? 1 : 0) : G.qs.length;
  const pct = answered ? Math.round((G.correct / answered) * 100) : 0;
  const wk = weekKey();
  st.week[wk] = (st.week[wk] || 0) + G.points;
  st.total += G.points;
  if (G.correct > 0 && !st.days.includes(dayKey())) st.days.push(dayKey());
  st.days = st.days.slice(-120);
  let newBest = false;
  if (G.packId) { if (pct > (st.best[G.packId] || 0)) { newBest = (st.best[G.packId] || 0) > 0; st.best[G.packId] = pct; } }
  if (G.mode === 'blitz' && G.correct > (st.blitzBest || 0)) { newBest = (st.blitzBest || 0) > 0; st.blitzBest = G.correct; }
  screen = 'results';
  touch(kid);

  const stars = G.mode === 'blitz' ? (G.correct >= 25 ? 3 : G.correct >= 15 ? 2 : G.correct >= 5 ? 1 : 0) : starsFor(pct);
  const msg = stars === 3 ? 'Superstar!' : stars === 2 ? 'Fantastic work!' : stars === 1 ? 'Good effort!' : 'Keep practising — you\'ll get there!';
  app().innerHTML = `
    <div class="results">
      <div class="big-avatar">${esc(kid.avatar)}</div>
      <h2>${esc(msg)}</h2>
      <div class="stars s${stars}">${starStr(stars)}</div>
      <div class="result-grid">
        <div><b>${G.correct}${G.mode === 'blitz' ? '' : '/' + G.qs.length}</b><span>correct</span></div>
        <div><b>+${G.points}</b><span>points</span></div>
        <div><b>🔥 ${G.bestRun}</b><span>best run</span></div>
      </div>
      ${newBest ? '<div class="newbest">🏆 New personal best!</div>' : ''}
      <div class="row">
        <button class="btn primary" data-act="again">Play again</button>
        <button class="btn" data-act="hub" data-kid="${kid.id}">Back</button>
      </div>
    </div>`;
  if (stars >= 2) confetti();
  say(msg);
}

function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const bits = ['🎉', '⭐', '✨', '🎈', '💫', '🌟'];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('span'); s.textContent = pick(bits);
    s.style.left = Math.random() * 100 + '%'; s.style.animationDelay = Math.random() * 0.8 + 's'; s.style.fontSize = rnd(18, 34) + 'px';
    box.appendChild(s);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 3500);
}

// ─────────────── screens ───────────────
function renderHome() {
  G = null; screen = 'home';
  if (!S.kids.length) return renderWelcome();
  const wk = weekKey();
  const board = S.kids.map((k) => ({ k, pts: stat(k).week[wk] || 0, str: streak(stat(k)) })).sort((a, b) => b.pts - a.pts);
  const medals = ['🥇', '🥈', '🥉'];
  app().innerHTML = `
    <header class="home-head">
      <h1>⭐ Star Learners</h1>
      <button class="ghost" data-act="parent" aria-label="Grown-ups">⚙️</button>
    </header>
    <p class="lead">Who's playing?</p>
    <div class="kids">
      ${S.kids.map((k) => `
        <button class="kid-card" data-act="hub" data-kid="${k.id}">
          <span class="av">${esc(k.avatar)}</span>
          <span class="nm">${esc(k.name)}</span>
          <span class="yr">Year ${k.year}</span>
        </button>`).join('')}
    </div>
    <section class="board">
      <h2>🏆 This week</h2>
      ${board.map((r, i) => `
        <div class="board-row ${i === 0 && r.pts > 0 ? 'lead1' : ''}">
          <span class="medal">${r.pts > 0 ? medals[i] || '' : ''}</span>
          <span class="av-sm">${esc(r.k.avatar)}</span>
          <span class="bn">${esc(r.k.name)}</span>
          <span class="bs">${r.str ? `🔥${r.str}` : ''}</span>
          <span class="bp">${r.pts} pts</span>
        </div>`).join('')}
      <p class="fine">Points reset every Monday. Everyone plays their own year's questions, so it's all about effort!</p>
    </section>`;
}

function renderWelcome() {
  app().innerHTML = `
    <div class="welcome">
      <div class="hero">⭐📚🎮</div>
      <h1>Star Learners</h1>
      <p>Fun quizzes on what you're learning at school. Earn points, keep your streak going and top the family leaderboard!</p>
      <p class="fine">Grown-ups: add each child to get started.</p>
      <button class="btn primary" data-act="parent-open">Add children</button>
    </div>`;
}

function renderHub(kidId) {
  G = null; screen = 'hub';
  const kid = kidById(kidId); if (!kid) return renderHome();
  const st = stat(kid), wk = weekKey();
  const packs = packsFor(kid);
  const school = packs.filter((p) => p.source === 'school');
  const rest = packs.filter((p) => p.source !== 'school');
  const subjects = [...new Set(rest.map((p) => p.subject))];
  const card = (p) => {
    const best = st.best[p.id] || 0;
    return `<button class="pack" data-act="pack" data-pack="${p.id}">
      <span class="pe">${p.emoji}</span><span class="pt">${esc(p.title)}</span>
      <span class="ps s${starsFor(best)}">${starStr(starsFor(best))}</span></button>`;
  };
  const spellings = st.spellings || [];
  app().innerHTML = `
    <header class="hub-head">
      <button class="ghost" data-act="home" aria-label="Back">‹</button>
      <div class="hub-me"><span class="av">${esc(kid.avatar)}</span><div><b>Hi ${esc(kid.name)}!</b><small>Year ${kid.year}</small></div></div>
      <div class="hub-stats"><span>⭐ ${st.week[wk] || 0}</span><span>🔥 ${streak(st)}</span></div>
    </header>
    <div class="quick">
      <button class="quick-btn mix" data-act="mix"><span>🎲</span>Daily mix</button>
      <button class="quick-btn blitz" data-act="blitz"><span>⚡</span>60s blitz${st.blitzBest ? `<small>Best ${st.blitzBest}</small>` : ''}</button>
      ${spellings.length ? `<button class="quick-btn spell" data-act="spell"><span>📝</span>My spellings<small>${spellings.length} words</small></button>` : ''}
    </div>
    ${school.length ? `<h3 class="subj school">🏫 From school</h3><div class="packs">${school.map(card).join('')}</div>` : ''}
    ${subjects.map((s) => `<h3 class="subj">${esc(s)}</h3><div class="packs">${rest.filter((p) => p.subject === s).map(card).join('')}</div>`).join('')}
  `;
  app().dataset.kid = kid.id;
}

// ─────────────── parent area ───────────────
function renderGate() {
  const a = rnd(12, 19), b = rnd(3, 9);
  app().innerHTML = `
    <div class="gate">
      <h2>👋 Grown-ups only</h2>
      <p>What is ${a} × ${b}?</p>
      <form data-act="gate" data-ans="${a * b}"><input id="gateIn" inputmode="numeric" autocomplete="off" /><button class="btn primary">Go</button></form>
      <button class="btn ghost-btn" data-act="home">Back</button>
    </div>`;
  $('#gateIn').focus();
}

function renderParent() {
  screen = 'parent';
  app().innerHTML = `
    <header class="hub-head"><button class="ghost" data-act="home" aria-label="Back">‹</button><h2>Grown-ups</h2><span></span></header>
    <section class="panel">
      <h3>Children</h3>
      ${S.kids.map((k) => `
        <div class="kid-edit" data-kid="${k.id}">
          <div class="row">
            <select data-field="avatar" aria-label="Avatar">${AVATARS.map((a) => `<option ${a === k.avatar ? 'selected' : ''}>${a}</option>`).join('')}</select>
            <input data-field="name" value="${esc(k.name)}" aria-label="Name" />
            <select data-field="year" aria-label="School year">${[1, 4].map((y) => `<option value="${y}" ${y === k.year ? 'selected' : ''}>Year ${y}</option>`).join('')}</select>
          </div>
          <label class="check"><input type="checkbox" data-field="readAloud" ${k.readAloud ? 'checked' : ''}/> Read questions aloud</label>
          <label class="lbl">This week's spellings <small>(one per line or commas)</small></label>
          <textarea data-field="spellings" rows="3">${esc((stat(k).spellings || []).join('\n'))}</textarea>
          <button class="link danger" data-act="remove-kid" data-kid="${k.id}">Remove this child</button>
        </div>`).join('')}
      ${S.kids.length < 6 ? '<button class="btn" data-act="add-kid">+ Add a child</button>' : ''}
    </section>
    <section class="panel">
      <h3>Share between tablets</h3>
      ${!Sync.enabled() ? '<p class="fine">Not switched on yet.</p>' : S.family ? `
        <p class="fine">This tablet is sharing. To add another tablet, open Star Learners on it, go to Grown-ups and join with this code:</p>
        <div class="family-code">${esc(S.family)}</div>
        <p class="fine" id="syncStatus">${esc(syncStatusText())}</p>
        <div class="row wrap"><button class="btn" data-act="sync-now">Sync now</button><button class="link danger" data-act="leave-family">Stop sharing on this tablet</button></div>` : `
        <p class="fine">Share children and scores between tablets, so the leaderboard shows everyone wherever they play.</p>
        <button class="btn primary" data-act="start-family">Start sharing</button>
        <p class="fine">Already started on another tablet? Enter the family code:</p>
        <form class="row" data-act="join-family"><input id="joinIn" placeholder="STAR-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false"/><button class="btn">Join</button></form>
        <p class="fine" id="syncStatus"></p>`}
    </section>
    <section class="panel">
      <h3>School topics</h3>
      <p class="fine">Got a topic letter, knowledge organiser or curriculum map from school? Photograph it and ask Claude to turn it into a quiz pack. It'll show up under "🏫 From school".</p>
    </section>
    <section class="panel">
      <h3>Settings</h3>
      <label class="check"><input type="checkbox" id="soundToggle" ${S.sound ? 'checked' : ''}/> Sound effects</label>
      <label class="lbl" for="voiceSel">Reading voice</label>
      <div class="row voice-row">
        <select id="voiceSel"></select>
        <button class="btn" data-act="test-voice">▶ Test</button>
      </div>
      <label class="lbl" for="rateSel">Reading speed</label>
      <select id="rateSel">${[[0.8, 'Slow'], [0.95, 'Normal'], [1.08, 'Quick']].map(([r, l]) => `<option value="${r}" ${(S.voiceRate || 0.95) === r ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="fine">⭐ = sounds most natural. On iPad/iPhone you can download nicer voices: Settings → Accessibility → Spoken Content → Voices → English → pick a UK voice marked "Enhanced" or "Premium", then choose it here.</p>
      <div class="row wrap">
        <button class="btn" data-act="backup">Copy backup</button>
        <button class="btn" data-act="restore">Restore backup</button>
        <button class="btn danger" data-act="reset">Reset all scores</button>
      </div>
      <textarea id="backupBox" rows="3" hidden placeholder="Paste a backup here"></textarea>
      <p class="fine">Scores are saved on this device only.</p>
    </section>
    <div class="row"><button class="btn primary" data-act="home">Done</button></div>`;
  fillVoices($('#voiceSel'));
}

function fillVoices(sel) {
  const vs = englishVoices(), cur = chosenVoice();
  if (!vs.length) { sel.innerHTML = '<option>Device default</option>'; return; }
  sel.innerHTML = vs.map((v) => `<option value="${esc(v.voiceURI)}" ${cur && cur.voiceURI === v.voiceURI ? 'selected' : ''}>${voiceScore(v) >= 90 ? '⭐ ' : ''}${esc(v.name.replace(/^(Microsoft|Google) /, ''))} (${esc(v.lang)})</option>`).join('');
}

function saveKidField(el) {
  const box = el.closest('.kid-edit'); if (!box) return;
  const kid = kidById(box.dataset.kid); const f = el.dataset.field;
  if (f === 'name') kid.name = el.value.trim().slice(0, 20) || 'Player';
  if (f === 'year') kid.year = Number(el.value);
  if (f === 'avatar') kid.avatar = el.value;
  if (f === 'readAloud') kid.readAloud = el.checked;
  if (f === 'spellings') stat(kid).spellings = el.value.split(/[\n,]+/).map((w) => w.trim()).filter((w) => /^[A-Za-z'’ -]{2,30}$/.test(w)).slice(0, 30);
  kid.updatedAt = Date.now(); save(); syncSoon(2500);
}

// ─────────────── events ───────────────
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'FORM') return;
  const act = b.dataset.act;
  const curKid = () => app().dataset.kid;
  switch (act) {
    case 'home': renderHome(); break;
    case 'hub': renderHub(b.dataset.kid); break;
    case 'pack': startGame(curKid(), 'pack', b.dataset.pack); break;
    case 'mix': startGame(curKid(), 'mix'); break;
    case 'blitz': startGame(curKid(), 'blitz'); break;
    case 'spell': startGame(curKid(), 'spell'); break;
    case 'answer': answer(b.dataset.val); break;
    case 'next': next(); break;
    case 'say': readQuestion(G.qs[G.i]); break;
    case 'quit': if (G) { clearInterval(G.timer); G.done = true; } try { speechSynthesis.cancel(); } catch (x) { /* */ } renderHub(G.kid.id); break;
    case 'again': { const g = G; startGame(g.kid.id, g.mode, g.packId); break; }
    case 'parent': renderGate(); break;
    case 'start-family':
      S.family = Sync.newCode(); S.lastSync = 0; S.syncError = null; save(); renderParent(); syncNow(); break;
    case 'sync-now': $('#syncStatus').textContent = 'Syncing…'; syncNow(); break;
    case 'leave-family':
      if (confirm('Stop sharing on this tablet? Scores already here are kept, and other tablets are not affected.')) { S.family = null; S.kids.forEach((k) => { k.synced = false; }); save(); renderParent(); }
      break;
    case 'test-voice': say('Hello! What is seven times eight? Is it fifty-four, fifty-six, or sixty-three?'); break;
    case 'parent-open': renderParent(); break;
    case 'add-kid': {
      const used = new Set(S.kids.map((k) => k.avatar));
      S.kids.push({ id: 'k' + Date.now().toString(36), name: 'Player ' + (S.kids.length + 1), year: S.kids.length ? 1 : 4, avatar: AVATARS.find((a) => !used.has(a)) || '⭐', readAloud: false, updatedAt: Date.now() });
      S.kids[S.kids.length - 1].readAloud = S.kids[S.kids.length - 1].year === 1;
      save(); syncSoon(); renderParent(); break;
    }
    case 'remove-kid': {
      const k = kidById(b.dataset.kid);
      if (confirm(`Remove ${k.name} and their scores${S.family ? ' from every tablet' : ''}?`)) {
        S.kids = S.kids.filter((x) => x.id !== k.id); delete S.stats[k.id];
        if (k.synced) S.deleted = [...(S.deleted || []), k.id].slice(-50);
        save(); renderParent(); syncSoon(100);
      }
      break;
    }
    case 'reset':
      if (confirm('Reset everyone\'s points, stars and streaks? Children and spellings are kept.')) {
        for (const k of S.kids) { const old = stat(k); S.stats[k.id] = { epoch: (old.epoch || 0) + 1, week: {}, total: 0, best: {}, days: [], spellings: old.spellings }; k.updatedAt = Date.now(); }
        save(); syncSoon(); renderParent();
      }
      break;
    case 'backup': {
      const box = $('#backupBox'); box.hidden = false; box.value = JSON.stringify(S); box.select();
      try { navigator.clipboard.writeText(box.value); b.textContent = 'Copied ✓'; } catch (x) { /* manual copy */ }
      break;
    }
    case 'restore': {
      const box = $('#backupBox');
      if (box.hidden || !box.value.trim()) { box.hidden = false; box.value = ''; box.focus(); b.textContent = 'Paste, then tap again'; break; }
      try { const s = JSON.parse(box.value); if (!Array.isArray(s.kids)) throw new Error(); S = Object.assign({ stats: {}, sound: true }, s); save(); renderParent(); } catch (x) { alert('That backup didn\'t look right.'); }
      break;
    }
  }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.act === 'typed') answer($('#typedIn').value);
  if (f.dataset.act === 'join-family') {
    const code = $('#joinIn').value.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^STAR-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) { $('#syncStatus').textContent = 'That code doesn\'t look right. It starts with STAR-'; return; }
    $('#syncStatus').textContent = 'Joining…';
    Sync.list(code).then((r) => {
      if (!r.length) { $('#syncStatus').textContent = 'No family found with that code.'; return; }
      S.family = code; S.lastSync = 0; save(); syncNow().then(renderParent);
    }).catch((err) => { $('#syncStatus').textContent = 'Couldn\'t connect: ' + err.message; });
  }
  if (f.dataset.act === 'gate') { if ($('#gateIn').value.trim() === f.dataset.ans) renderParent(); else { $('#gateIn').value = ''; $('#gateIn').placeholder = 'Try again'; } }
});

document.addEventListener('change', (e) => {
  if (e.target.dataset.field) saveKidField(e.target);
  if (e.target.id === 'soundToggle') { S.sound = e.target.checked; save(); }
  if (e.target.id === 'voiceSel') { S.voice = e.target.value; save(); say('Hello! I will read the questions to you.'); }
  if (e.target.id === 'rateSel') { S.voiceRate = Number(e.target.value); save(); say('This is how fast I will read.'); }
});
document.addEventListener('input', (e) => { if (e.target.dataset.field === 'name' || e.target.dataset.field === 'spellings') saveKidField(e.target); });

renderHome();
syncNow();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
