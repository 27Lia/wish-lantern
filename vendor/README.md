# vendor

외부 CDN 을 쓰지 않고 같은 출처(`'self'`)에서만 불러오기 위한 로컬 벤더 파일입니다.

- `three.module.min.js` / `three.module.js` — Three.js r170 (기존)
- `supabase-js.bundle.mjs` — `@supabase/supabase-js@2.58.0` 의존성 포함 단일 ESM 번들
  (esm.sh `/@supabase/supabase-js@2.58.0/es2022/supabase-js.bundle.mjs`, 외부 import 없음, sourceMappingURL 제거).
  소원 등불 멀티플레이에서 `createClient` 만 동적 import 해 씁니다. (Supabase Realtime Presence · Broadcast 전용)
