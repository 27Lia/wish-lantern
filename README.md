# 소원 등불 (wish-lantern)

![소원 등불](og.jpg)

> **2027 정미년, 양의 해를 맞는 새해 소원 웹게임.**
> 설치 없이 브라우저에서 바로 — 눈 덮인 3D 겨울마을을 아기 양과 걸으며 불빛 5개를 모으고,
> 정상 모닥불에서 소원을 적으면 **황금 등불이 밤하늘로 떠오릅니다.** 다른 사람들이 띄운 소원 등불도 하늘에서 만날 수 있어요.

- **라이브**: https://27lia.github.io/wish-lantern/
- **플레이 시간**: 약 3~5분 · PC(WASD·Space)·모바일(조이스틱·점프 버튼) 모두 지원
- **기술**: Three.js r170 · Web Audio 합성 사운드 · Supabase(소원 저장, RLS + 서버 스팸 방어) · GitHub Pages(정적 호스팅, 빌드 도구 없음)
- **로컬 실행**: 정적 서버로 열어 주세요 (`python3 -m http.server 8765`). `file://`은 모듈 로드가 막혀요.

### 이렇게 즐겨요
1. 시작 화면에서 **투표하고 게임하기!** → 새 탭으로 첫선 공개 부스가 열려요. 투표하고 돌아오면 같은 버튼이 **게임 시작**으로 바뀌고, 누르면 마을 입구에서 출발
2. 조이스틱(PC는 WASD)으로 걷고, 빛나는 **불빛 5개**를 모아요 (나침반이 방향을 알려 줘요)
3. 마을 입구 **소원 게시판**에서 다른 사람들의 소원을 구경해요
4. 정상 모닥불에서 **내 소원**을 적고 등불을 날려요
5. 「게임 클리어 증명서」 카드를 저장하거나 친구에게 공유해요
6. 증명서 아래 **🏮 첫선에서 한 표 응원하기** 버튼으로도 첫선 공개 부스에 투표해요

## 게임 내용

| 요소 | 구현 |
| --- | --- |
| 캐릭터 | 로우폴리 아기 양(양털 몸통·비니·목도리·가방, 2027 정미년). 걷기/팔 흔들기/꼬리 흔들기/점프, 눈 발자국·눈 보풀 |
| 장난 모션 | 점프(스페이스)를 0.6초 안에 2번 → 앞구르기(공중제비, 한 바퀴 회전), 가만히 서 있으면 고개 갸웃·꼬리 살랑·두리번·살짝 콩 |
| 마을 소품 | 선물 상자, 썰매, 눈토끼, 우체통, 벤치, 장작더미, 눈 쌓인 항아리 (`props.js`) |
| 맵 | 눈 덮인 소나무 숲, 구불구불한 눈길과 울타리, 나무다리, 가로등, 오두막, 눈사람, 정상 모닥불, 눈 내림 |
| 즐길 거리 | **노천 온천**(수건 쓰고 입욕·김·오리), **눈사람 전시장**(눈을 굴려 눈사람을 만들면 모두의 전시장에 세워져요. `supabase/snowmen.sql` 실행 필요) |
| 겨울 디테일 | 다리 아래 **얼어붙은 개울 빙판**(균열·서리·햇빛 글린트 셰이더 + 다리 반사), 오두막 창문 불빛 펄스 |
| 말풍선 | 눈사람·오두막 문 앞·나무다리·모닥불을 지나면 머리 위에 위트 있는 HUD 말풍선이 툭 (같은 대사 반복 방지 쿨다운) |
| 조작 | 좌하단 아날로그 패드 + 우하단 오렌지 점프 버튼, 드래그로 시점 회전. PC는 WASD·방향키·Space |
| 목표 | 다리 위·오두막 앞 등에 떠 있는 **소원 불씨 5개** 수집, 나침반이 다음 목표 안내 |
| 엔딩 | 정상 도착 → **소원 입력창(한 줄 + 추천 소원 4개)** → '등불 날리기' → 양 옆에서 황금 등불이 피어올라 밤하늘로 상승하는 시네마틱 |
| 모두의 등불 | 우측 상단 게임기 배지 **🏮 모두의 등불 N개** (Supabase 실시간 카운트), 마을 초입부터 정상까지 하늘·산 중턱에 다른 사람들의 소원 등불이 떠다니고 **탭하면 그 소원 말풍선** |
| 소원 게시판 | 마을 초입 눈길 옆 **나무 소원 게시판**(기둥·지붕·코르크 판·색 메모지·따뜻한 불빛·'소원 게시판' 간판). 3.6 이내로 다가가면 `🪧 소원 게시판 보기` 버튼(PC는 `E`) → 크림 UI 모달에 Supabase 소원이 **최신순 메모지**로 붙어 있고 총 개수·번호·날짜 표시 |
| 함께 걷기(멀티플레이) | Supabase Realtime **Presence + Broadcast** 만 사용(DB 쓰기 없음). 같은 채널(`wish-lantern-village-1`)에 접속한 다른 사람의 **양이 마을에 함께 등장**(이름표 `양 #123`, 위치·회전 10Hz 전송 후 정지 시 1회, lerp 보간 + 걷기 애니메이션). 좌하단 왼쪽 위에 **🐑 N명 함께** 배지, 오른쪽 여백에 **👋 안녕 · 🏮 소원 · ❄️ 춥다 · 🐑 메에** 프리셋 리액션(자유 채팅 없음, 머리 위 말풍선 3.2초). 다른 사람이 띄운 등불도 내 화면 하늘에 같이 떠오름. WebSocket 이 막혀도 조용히 싱글플레이로 동작 |
| 카드 | 1080×1350 Canvas **「게임 클리어 증명서」**. **[사진 저장]**(iOS는 길게 눌러 저장 모달) + **[친구에게 공유]**(파일 공유 → 링크 공유 → 링크 복사) 분리 |
| 첫선 응원 | 시작 화면 **투표하고 게임하기!** 버튼(새 탭으로 `https://cheotseon.com/?booth=entry-mxpnkzfh-po8ir` 열기 → 돌아오면 같은 버튼이 **게임 시작**으로 전환) · 증명서 아래 **🏮 첫선에서 한 표 응원하기** 링크(새 탭, `rel="noopener noreferrer"`) |
| UI | 닌텐도/동물의숲풍 게임 대화창: 크림 배경·3px 먹 테두리·하드 섀도·에메랄드/오렌지 포인트·▼ 커서 |
| 저사양 대응 | 품질 4단계(해상도·그림자 크기→그림자 끔). 60프레임 평균이 40fps 미만이면 자동으로 한 단계씩 하향(상향 없음), 마지막 단계는 `localStorage(wl_q)`에 저장. `?q=0~3`으로 강제 지정. 탭을 숨기면 렌더·소리·입력 정지 |
| 사운드 | Web Audio 합성(종소리, 발소리, 점프, 공중제비 휘익, 모닥불, 피날레) |

## 파일

```
index.html                 페이지(마크업 + 게임기 UI CSS)
game.js                    게임 본체 : 씬·이동·카메라·말풍선·엔딩 시네마틱·품질 단계·UI 연결
world.js                   지형 높이·길(pathX)·주요 좌표·난수 헬퍼 (game.js에서 분리)
sheep.js                   아기 양 캐릭터 모델 (game.js에서 분리)
props.js                   마을 소품(선물·썰매·눈토끼·우체통·벤치·장작·항아리)
card.js                    클리어 증명서 카드 캔버스 1080×1350 (game.js에서 분리)
audio.js                   Web Audio 합성 효과음(종소리·발소리·점프·공중제비·모닥불·피날레)
lanterns.js                모두의 등불 : Supabase REST(GET 목록·카운트 / POST 등록) + 시드 폴백
remote-players.js          경량 실시간 멀티플레이 : Presence(접속 양) · Broadcast(위치·리액션·등불) · 원격 양 렌더링 + 연결 실패 시 싱글플레이 폴백
supabase/schema.sql        wish_lanterns 테이블·RLS·서버 스팸 방어 트리거(금칙어·속도 제한)
vendor/three.module.min.js three r170 최소화 빌드(≈0.7MB, 우선 로드)
vendor/three.module.js     three r170 원본(최소화 빌드 로드 실패 시 폴백)
vendor/supabase-js.bundle.mjs  @supabase/supabase-js 2.58.0 의존성 포함 단일 ESM 번들(로컬 · 외부 CDN 없음)
og.jpg                     1200×900 공유 이미지 (tools/make_og.py 로 게임 화면에서 생성)
tools/smoke.py             Playwright 스모크 테스트 (이동·탭 숨김·앞구르기·품질·콘솔 에러·CSP)
tools/make_og.py           공유 이미지 생성
tools/bump-version.sh      캐시 버스팅 ?v= 한 번에 올리기
.github/workflows/smoke.yml  push 마다 스모크 테스트 실행
```

### 개발 도구

```sh
python3 -m http.server 8765        # 로컬 실행
tools/bump-version.sh              # 배포 전 ?v= 올리기 (index.html · 루트 *.js)
python3 tools/make_og.py           # 공유 이미지(og.jpg) 다시 만들기
pip install playwright && playwright install chromium
python3 tools/smoke.py             # 스모크 테스트 (설치된 크롬은 CHROME_PATH 로 지정)
```

## 모두의 등불 (Supabase)

- 프로젝트: `iaalmnpobkbhjruovzvj` · 테이블 `wish_lanterns` (`id int8`, `created_at timestamptz`, `wish text`)
- RLS: anon **SELECT(hidden=false만) / INSERT** 허용 (`supabase/schema.sql`)
- **서버 스팸 방어** (`wish_lanterns_guard` 트리거, SQL Editor에서 `schema.sql` 실행 시 적용):
  공백·제어문자 정규화 → 금칙어(`wish_banned_words` 테이블, 자모/숫자/기호 끼워넣기 우회 대응) → 링크·연락처 차단 →
  기기(브라우저 랜덤 ID) 기준 10분 5개 / 하루 30개 / 같은 문구 1시간 1회, IP는 공유망을 고려해 10분 30개 / 하루 150개 상한(기기 ID 없는 요청은 IP 5개·30개) → 같은 문구 도배·전체 폭주 제한.
  거절 시 HTTP 422(문구) / 429(너무 자주)를 돌려주며, 클라이언트는 토스트로 안내합니다.
- 신고 숨김: `update wish_lanterns set hidden = true where id = ...` (삭제 대신 숨김)
- `lanterns.js` 상단의 `SUPABASE_URL` / `SUPABASE_ANON_KEY`만 바꾸면 다른 프로젝트로 이동합니다.
- 네트워크·키가 없을 때는 `lanterns.js` 안의 시드 26개가 밤하늘과 카운터에 그대로 쓰입니다(안전 폴백).
- 등록은 빈칸·40자·가벼운 욕설 필터를 클라이언트에서 먼저 거릅니다.

## 검증 (2026-12-16, headless Chromium + SwiftShader)

### 소원 게시판 · 하늘 등불 가시성 (v=20261216j)

- 게시판: 멀 때 프롬프트 숨김 → 반경 3.6 이내에서 `소원 게시판 보기` 표시 → 탭/클릭/`E`로 열기, `E`·`ESC`·바깥 탭으로 닫기
- 모달: Supabase `wish_lanterns` GET만 사용(테스트 중 POST 차단), 실제 소원 최신순 표시, 정상에서 띄운 내 소원이 `#1 · 방금 · 내 소원`으로 맨 앞에 붙음
- 하늘 등불: 메시 스케일 1.5~2배 + emissive/후광 강화(안개 무시), 마을 초입에서도 화면 안 하늘에 4~5개 보임, 탭 → 소원 말풍선 유지
- 콘솔 에러 0건

- 로컬: 불빛 5개 수집 → 정상 도착 → 소원 입력 → 등불 상승 → 카드 생성(1080×1350), 콘솔 에러 0건
- 이동 속도 3.6 → 5.2 units/s(1.44배), 걷기 사이클·발자국 간격 동일 비율로 상향
- 말풍선 4곳 정상 표시/자동 소멸, 2연속 점프 앞구르기, 하늘 등불 탭 → 소원 말풍선
- Supabase GET(목록·카운트) / POST(등록) 실제 프로젝트로 확인

## 보안

| 위협 | 방어 |
| --- | --- |
| 데이터 변조·삭제 | anon 은 `wish_lanterns` 에 **select / insert 만** 허용(나머지 권한 전부 회수) · RLS · `hidden`·`created_at` 은 서버가 덮어씀 |
| 스팸·도배·욕설 | DB 트리거 `wish_lanterns_guard` : 금칙어(우회 표현 포함)·링크·연락처 차단 · 기기/IP별 등록 한도 · 같은 문구 중복 · 전체 폭주 한도 · **거절된 시도도 한도에 반영**(전체 한도엔 미반영 → 거절 연타로 남을 막는 DoS 불가) |
| 대용량 입력 공격 | 트리거 맨 앞에서 200자 초과 즉시 거절(테이블 check 보다 먼저 CPU 를 쓰지 않도록) |
| 내부 함수 악용 | `wish_squash`·`wish_to_jamo`·가드 함수의 EXECUTE 를 anon 에서 회수(`/rpc` 호출 불가) |
| 서버 전용 테이블 | `wish_banned_words`·`wish_insert_log` 는 RLS + 권한 회수로 anon 접근 불가. IP 원문은 저장하지 않고 salt 해시만, 하루 뒤 삭제 |
| XSS | 사용자 소원은 전부 `textContent` / canvas `fillText` 로만 출력(`innerHTML` 은 고정 문구뿐) |
| 스크립트 삽입·외부 연결 | `Content-Security-Policy` : 스크립트는 같은 출처만, 연결은 이 사이트와 Supabase 프로젝트만 |
| 공급망 | three.js · supabase-js 모두 `vendor/` 에 자체 호스팅(외부 CDN 없음, `script-src 'self'` 유지) |
| 실시간 멀티플레이 | Supabase Realtime **공개 채널의 Broadcast/Presence 만** 사용(DB 테이블 · RLS 변경 없음). 위치는 좌표·회전·이동 여부만(자유 텍스트 없음), 리액션은 서버에서 안 되는 고정 프리셋 코드만 허용, 이름은 16자·제어문자 제거, 좌표는 범위 클램프. 연결은 `connect-src` 에 Supabase `wss://` 만 추가 |
| 비밀키 | 공개용(publishable) 키만 사용 · 저장소 히스토리에 service_role 등 비밀키 없음(점검 완료) |

### Supabase 대시보드에서 직접 확인할 설정
- **Authentication → Sign In / Providers**: 이메일 가입(`Allow new users to sign up`)과 Anonymous sign-ins 를 **끄기**(로그인 기능을 쓰지 않으므로 공격면 축소)
- **Project Settings → API → Max rows**: 기본 1000 → **200 정도로 낮추기**(전체 소원 긁어가기 완화)
- **Project Settings → Billing**: 요금제가 Free 인지, Pro 라면 **Spend Cap** 이 켜져 있는지 확인
- SQL 변경 후에는 `supabase/schema.sql` 전체를 SQL Editor 에서 다시 실행

### 점검 방법
```sh
python3 tools/smoke.py     # 화면·CSP 위반 0건 포함
```
서버 보안(권한 차단·대용량 입력·거절 한도)은 임시 Postgres 에 `schema.sql` 을 올리고 anon 역할로 공격 시나리오를 돌려 확인했습니다.

## 배포 메모

- GitHub Pages(main / root)에서 index.html을 그대로 서빙합니다. og 이미지 URL은 `https://27lia.github.io/wish-lantern/og.jpg`.
- 정적 파일 캐시 대비 `tools/bump-version.sh` 로 `?v=` 를 올려 주세요(index.html · game.js의 모든 `?v=`가 함께 바뀝니다).
