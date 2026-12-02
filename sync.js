'use strict';
// Family sharing: each child is one document in Firestore at families/{FAMILY-CODE}/kids/{kidId},
// read and written through the plain REST API (no SDK, no logins). The family code is the key,
// so it is long and random. Database rules only allow access to that path.

// Firebase web keys are meant to be public; access is controlled by the Firestore rules (see README).
window.FIREBASE = { projectId: 'star-learners-f4bfd', apiKey: 'AIzaSyCduL3cOfACoKM4AOaWUFq4vlgmXire4Xs' };

window.Sync = (() => {
  const cfg = () => window.FIREBASE;
  const enabled = () => !!(cfg().projectId && cfg().apiKey);
  const base = (fam) => `https://firestore.googleapis.com/v1/projects/${cfg().projectId}/databases/(default)/documents/families/${encodeURIComponent(fam)}/kids`;
  const key = () => `key=${encodeURIComponent(cfg().apiKey)}`;

  async function list(fam) {
    const r = await fetch(`${base(fam)}?pageSize=50&${key()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Sync failed (' + r.status + ')');
    const j = await r.json();
    return (j.documents || []).map((d) => { try { return JSON.parse(d.fields.data.stringValue); } catch (e) { return null; } }).filter(Boolean);
  }
  async function put(fam, rec) {
    const body = { fields: { data: { stringValue: JSON.stringify(rec) }, updatedAt: { integerValue: String(rec.kid.updatedAt || 0) } } };
    const r = await fetch(`${base(fam)}/${encodeURIComponent(rec.kid.id)}?${key()}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('Sync failed (' + r.status + ')');
  }
  async function del(fam, id) {
    const r = await fetch(`${base(fam)}/${encodeURIComponent(id)}?${key()}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error('Sync failed (' + r.status + ')');
  }
  function newCode() {
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
    const buf = new Uint32Array(12); crypto.getRandomValues(buf);
    const ch = [...buf].map((n) => abc[n % abc.length]).join('');
    return `STAR-${ch.slice(0, 4)}-${ch.slice(4, 8)}-${ch.slice(8, 12)}`;
  }

  // Combine two copies of one child's stats. Points/bests take the higher value, play-days are
  // combined. A "Reset all scores" bumps epoch, and the newer epoch wins outright.
  function mergeStats(a, b, aNewer) {
    a = a || {}; b = b || {};
    const ea = a.epoch || 0, eb = b.epoch || 0;
    if (ea !== eb) return JSON.parse(JSON.stringify(ea > eb ? a : b));
    const maxMap = (x = {}, y = {}) => { const o = { ...x }; for (const k in y) o[k] = Math.max(o[k] || 0, y[k]); return o; };
    return {
      epoch: ea,
      week: maxMap(a.week, b.week),
      total: Math.max(a.total || 0, b.total || 0),
      best: maxMap(a.best, b.best),
      days: [...new Set([...(a.days || []), ...(b.days || [])])].sort().slice(-120),
      blitzBest: Math.max(a.blitzBest || 0, b.blitzBest || 0) || undefined,
      spellings: (aNewer ? a.spellings : b.spellings) || a.spellings || b.spellings || [],
    };
  }

  return { enabled, list, put, del, newCode, mergeStats };
})();
