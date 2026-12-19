-- ==================================================================
-- 눈사람 전시장 : 사람들이 만든 눈사람(모자·목도리 색·꾸밈·단추·크기만 저장 — 글자 없음)
-- Supabase SQL Editor 에서 한 번 실행하세요. (schema.sql 과 별개)
--   · 글자를 받지 않으니 욕설·링크 걱정이 없고, 기기/전체 한도로 도배만 막습니다.
--   · 방문자(anon)는 읽기·등록만 가능, 내부 함수는 외부 호출 차단.
-- ==================================================================
create table if not exists public.snowmen (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  device_hash text,
  hat         smallint not null check (hat   between 0 and 5),
  scarf       smallint not null check (scarf between 0 and 5),
  size        smallint not null check (size  between 0 and 2),
  acc         smallint not null default 0 check (acc between 0 and 5),
  btn         smallint not null default 0 check (btn between 0 and 2),
  hidden      boolean  not null default false
);
create index if not exists snowmen_time_idx on public.snowmen (created_at desc);
create index if not exists snowmen_dev_idx  on public.snowmen (device_hash, created_at desc);

create or replace function public.snowmen_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  hdrs json; dev text; devh text; n int;
begin
  begin hdrs := nullif(current_setting('request.headers', true), '')::json; exception when others then hdrs := null; end;
  dev := substring(coalesce(hdrs->>'x-client-info', '') from 'wl-([A-Za-z0-9-]{16,64})');
  devh := case when dev is null then null else md5('wl-snowmen:' || dev) end;
  new.device_hash := devh;
  new.hidden := false;
  new.created_at := now();
  -- 전체 폭주 : 시간당 300개
  select count(*) into n from public.snowmen where created_at > now() - interval '1 hour';
  if n >= 300 then raise exception 'snowmen_flood' using errcode = 'PT429'; end if;
  -- 기기별 : 하루 12개
  if devh is not null then
    select count(*) into n from public.snowmen where device_hash = devh and created_at > now() - interval '1 day';
    if n >= 12 then raise exception 'snowmen_rate_limited' using errcode = 'PT429'; end if;
  else
    -- 기기 ID 없이 보내는 요청은 더 엄격하게 : 시간당 20개
    select count(*) into n from public.snowmen where device_hash is null and created_at > now() - interval '1 hour';
    if n >= 20 then raise exception 'snowmen_rate_limited' using errcode = 'PT429'; end if;
  end if;
  return new;
end $$;

drop trigger if exists snowmen_guard on public.snowmen;
create trigger snowmen_guard before insert on public.snowmen
  for each row execute function public.snowmen_guard();

alter table public.snowmen enable row level security;
drop policy if exists "snowmen read" on public.snowmen;
create policy "snowmen read" on public.snowmen for select to anon, authenticated using (hidden = false);
drop policy if exists "snowmen insert" on public.snowmen;
create policy "snowmen insert" on public.snowmen for insert to anon, authenticated
  with check (hat between 0 and 5 and scarf between 0 and 5 and size between 0 and 2 and acc between 0 and 5 and btn between 0 and 2);

revoke all on public.snowmen from anon, authenticated;
grant select, insert on public.snowmen to anon, authenticated;
revoke execute on function public.snowmen_guard() from public, anon, authenticated;

-- 운영 메모 : 이상한 걸 숨기기  update public.snowmen set hidden = true where id = 123;
