// The app's Supabase database (supabase/setup.sql): vibe reports and the new-user survey. The app calls
// database functions over HTTPS with the project's publishable key, which is public by design: the database
// only allows what setup.sql permits. Until CONFIG.vibe holds the project's URL and key, both stay hidden.
import { CONFIG } from './config.js';

export const dbOn = () => !!(CONFIG.vibe && CONFIG.vibe.url && CONFIG.vibe.key);

// A random id for this phone, so its points add up and its reports can be rate-limited. No personal data.
export function device() {
  let d = null;
  try { d = localStorage.getItem('bh-device'); } catch { }
  if (!/^[0-9a-f]{32}$/.test(d || '')) {
    d = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('bh-device', d); } catch { }
  }
  return d;
}

export async function rpc(fn, body = {}) {
  const { url, key } = CONFIG.vibe;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key; // a legacy "anon" key (a JWT) also goes here
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal: ctl.signal });
    if (!r.ok) {
      let msg = r.statusText; try { msg = (await r.json()).message || msg; } catch { }
      throw Object.assign(new Error(msg), { status: r.status });
    }
    return await r.json();
  } finally { clearTimeout(timer); }
}

// This phone's points: vibe reports plus the survey.
export const myPoints = () => rpc('vibe_points', { p_device: device() });
