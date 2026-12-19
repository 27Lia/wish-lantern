/* 눈사람 전시장 : 사람들이 만든 눈사람(모자·목도리 색·꾸밈·단추·크기 숫자 5개)만 주고받는다. 글자는 받지 않는다.
   테이블이 없거나 네트워크가 막혀 있으면 조용히 실패하고, 내 눈사람은 내 기기에만 보인다. */
import { SUPABASE_URL, SUPABASE_ANON_KEY, isConfigured, request, deviceId } from './lanterns.js?v=20261219h';

const TABLE = 'snowmen';
const int = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));

export async function loadSnowmen(limit) {
  if (!isConfigured()) return { items: [], source: 'none' };
  try {
    const res = await request('/rest/v1/' + TABLE + '?select=id,hat,scarf,size,acc,btn&order=created_at.desc&limit=' + Math.min(40, limit || 18));
    if (!res.ok) return { items: [], source: 'none' };
    const rows = await res.json();
    const items = (Array.isArray(rows) ? rows : []).map((r) => ({ id: String(r.id), hat: int(r.hat, 5), scarf: int(r.scarf, 5), size: int(r.size, 2), acc: int(r.acc, 5), btn: int(r.btn, 2) }));
    return { items, source: 'supabase' };
  } catch (e) { return { items: [], source: 'none' }; }
}

export async function postSnowman(st) {
  if (!isConfigured()) return { ok: false };
  try {
    const res = await request('/rest/v1/' + TABLE + '?select=id', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=representation' }, deviceId() ? { 'x-client-info': 'wl-' + deviceId() } : {}),
      body: JSON.stringify({ hat: int(st.hat, 5), scarf: int(st.scarf, 5), size: int(st.size, 2), acc: int(st.acc, 5), btn: int(st.btn, 2) })
    });
    if (!res.ok) return { ok: false };
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    return { ok: true, id: row && row.id != null ? String(row.id) : '' };
  } catch (e) { return { ok: false }; }
}
