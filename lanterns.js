/* =========================================================
   소원 등불 · 모두의 등불 (wish-lantern lanterns)
   ---------------------------------------------------------
   Supabase REST 연동 + 시드 폴백
   - 프로젝트 : iaalmnpobkbhjruovzvj
   - 테이블   : wish_lanterns (id int8 PK, created_at timestamptz, wish text)
   - RLS      : anon SELECT / INSERT 허용
   - 키가 비어 있거나 요청이 실패하면 SEED 등불로 안전하게 폴백
   ========================================================= */

export const SUPABASE_URL = 'https://iaalmnpobkbhjruovzvj.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_vYlpw80z-k7W20c_QPfN4Q__MJizk7p';
export const LANTERNS_TABLE = 'wish_lanterns';
export const WISH_MAX = 40;

const SEED_RAW = [
  ['올 겨울 감기 한 번도 안 걸리기', '감기싫어'],
  ['퇴근길 칼바람 금지', '9to6'],
  ['적게 일하고 많이 벌기', '월급루팡'],
  ['새벽 알바 그만두기', '알바생'],
  ['내 월세는 안 오르길', '자취3년차'],
  ['부모님 허리 안 아프시길', '막내딸'],
  ['올해는 꼭 이사 가기', '이사가고싶다'],
  ['연말정산 환급 많이 받기', '13월의월급'],
  ['우리 고양이 오래오래', '집사'],
  ['시험 한 번에 붙기', '수험생'],
  ['내 차로 떠나는 여행', '드라이브'],
  ['눈 오는 날 오래 산책하기', '겨울산책'],
  ['친구랑 싸운 거 화해하기', '미안해'],
  ['내일 아침에 안 늦기', '지각생'],
  ['커피값 아껴서 여행 가기', '아메리카노'],
  ['올 겨울 사진 많이 남기기', '필름카메라'],
  ['하고 싶은 거 다 해보기', '용기'],
  ['헬스장 꾸준히 다니기', '3일째'],
  ['집에서 푹 쉬는 주말', '집콕'],
  ['오늘은 꼭 일찍 자기', '밤샘러'],
  ['따뜻한 국물 한 그릇', '겨울밥상'],
  ['좋아하는 사람과 오래오래', '설렘'],
  ['회사에서 칭찬 한 번 듣기', '사원'],
  ['다리 안 아프게 많이 걷기', '걷기'],
  ['내 방 창문에 햇빛 들기', '원룸'],
  ['2027년엔 꼭 차 사기', '목표']
];

const SEED = SEED_RAW.map(([wish], i) => ({
  id: 'seed-' + (i + 1),
  wish,
  created_at: new Date(Date.now() - (i + 1) * 47 * 60 * 1000).toISOString(),
  seed: true
}));

/* 가벼운 1차 필터 (서버 트리거·Edge Function과 별개로 클라이언트에서 먼저 막음) */
const BANNED = [
  '씨발', '시발', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '좆', '지랄', '개새끼', '미친놈',
  'fuck', 'shit', 'bitch', 'asshole'
];

/* 링크·연락처·홍보 (서버 트리거와 같은 기준의 1차 필터) */
const LINK_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|kr|io|me|co|xyz|top|site|link|gg)\b|t\.me\/|bit\.ly|open\.kakao|카톡|텔레|텔그|라인id|@[a-z0-9_.]{3,})/i;

export function isConfigured() {
  return Boolean(
    SUPABASE_URL && SUPABASE_ANON_KEY &&
    /^https?:\/\//.test(SUPABASE_URL)
  );
}

function baseUrl() {
  return SUPABASE_URL.replace(/\/+$/, '');
}

/* 기기(브라우저) 랜덤 ID : 서버가 IP와 함께 기기별 등록 한도를 세는 데 쓴다 (개인정보 아님, 지워도 무방) */
export function deviceId() {
  try {
    let id = localStorage.getItem('wl_device');
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)));
      id = id.replace(/[^A-Za-z0-9-]/g, '').slice(0, 64).padEnd(16, '0');
      localStorage.setItem('wl_device', id);
    }
    return id;
  } catch (e) { return ''; }
}

function authHeaders(extra) {
  return Object.assign({
    apikey: SUPABASE_ANON_KEY,
    Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
    Accept: 'application/json'
  }, extra || {});
}

function withTimeout(ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms || 7000);
  return { signal: ctrl.signal, done: () => clearTimeout(timer) };
}

export async function request(path, opts) {
  const o = opts || {};
  const t = withTimeout(o.timeout || 7000);
  try {
    return await fetch(baseUrl() + path, {
      method: o.method || 'GET',
      headers: authHeaders(o.headers),
      body: o.body,
      cache: 'no-store',
      signal: t.signal
    });
  } finally {
    t.done();
  }
}

/* 소원 문구 정리·검증 : 빈칸/40자/욕설 */
export function validateWish(raw) {
  let wish = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!wish) return { ok: false, reason: 'empty', wish: '' };
  if (wish.length > WISH_MAX) wish = wish.slice(0, WISH_MAX).trim();
  if (LINK_RE.test(wish)) return { ok: false, reason: 'link', wish };
  const flat = wish.replace(/\s/g, '').toLowerCase();
  for (const bad of BANNED) {
    if (flat.includes(bad)) return { ok: false, reason: 'blocked', wish };
  }
  return { ok: true, wish };
}

export function seedItems() {
  return SEED.map((x) => Object.assign({}, x));
}

/* GET : 목록 + 전체 개수 */
export async function loadLanterns(options) {
  const limit = Math.min(80, Math.max(8, (options && options.limit) || 48));
  if (!isConfigured()) {
    return { items: seedItems(), count: SEED.length, source: 'seed' };
  }
  try {
    const listPath = '/rest/v1/' + LANTERNS_TABLE +
      '?select=id,wish,created_at&order=created_at.desc&limit=' + limit;
    const countPath = '/rest/v1/' + LANTERNS_TABLE + '?select=id&limit=1';
    const [listRes, countRes] = await Promise.all([
      request(listPath),
      request(countPath, { headers: { Prefer: 'count=exact', 'Range-Unit': 'items', Range: '0-0' } })
    ]);
    if (!listRes.ok) throw new Error('lanterns list HTTP ' + listRes.status);
    const rows = await listRes.json();

    let count = Array.isArray(rows) ? rows.length : 0;
    const cr = countRes.headers.get('content-range') || '';   // 예) 0-0/137
    if (cr.indexOf('/') >= 0) {
      const n = parseInt(cr.split('/')[1], 10);
      if (Number.isFinite(n)) count = n;
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      /* 아직 아무도 안 띄운 새 프로젝트 : 시드로 화면을 채움 */
      return { items: seedItems(), count: SEED.length, source: 'seed' };
    }
    const items = rows
      .filter((r) => r && typeof r.wish === 'string' && r.wish.trim())
      .slice(0, limit)
      .map((r) => ({
        id: String(r.id),
        wish: validateWish(r.wish).wish || r.wish,
        created_at: r.created_at
      }));
    return { items, count: Math.max(count, items.length), source: 'supabase' };
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('[lanterns] load failed → seed fallback', err);
    return { items: seedItems(), count: SEED.length, source: 'seed', error: String(err) };
  }
}

/* POST : 새 등불 등록 (wish_lanterns에는 wish 한 칸만) */
export async function postLantern(entry) {
  const v = validateWish(entry && entry.wish);
  if (!v.ok) return { ok: false, reason: v.reason };
  if (!isConfigured()) return { ok: false, reason: 'not_configured', wish: v.wish };
  try {
    const res = await request('/rest/v1/' + LANTERNS_TABLE + '?select=id,wish,created_at', {
      method: 'POST',
      /* x-client-info 는 Supabase CORS가 기본 허용하는 헤더. 등록(POST)에만 붙여 GET 프리플라이트를 늘리지 않는다 */
      headers: Object.assign(
        { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        deviceId() ? { 'x-client-info': 'wl-' + deviceId() } : {}
      ),
      body: JSON.stringify({ wish: v.wish })
    });
    if (!res.ok) {
      /* 서버 가드(wish_lanterns_guard) 거절 : 429 = 너무 자주, 422 = 중복, 빈 응답 = 문구 거절(아래) */
      if (res.status === 429) return { ok: false, reason: 'rate_limited', wish: v.wish };
      if (res.status === 422) return { ok: false, reason: 'rejected', wish: v.wish };
      throw new Error('lanterns insert HTTP ' + res.status);
    }
    const rows = await res.json();
    /* 서버 가드가 문구를 거절하면 '기록만 하고 등록은 건너뜀' → 201 + 빈 배열로 돌아온다 */
    if (Array.isArray(rows) && rows.length === 0) return { ok: false, reason: 'rejected', wish: v.wish };
    const row = Array.isArray(rows) ? rows[0] : rows;
    return { ok: true, wish: v.wish, item: row || null };
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('[lanterns] post failed', err);
    return { ok: false, reason: 'network', wish: v.wish, error: String(err) };
  }
}
