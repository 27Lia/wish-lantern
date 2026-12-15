# 눈길 복주머니 산책 (winter-walk)

눈 덮인 3D 겨울마을을 **아기 여우 캐릭터로 직접 걸어 다니며** 2027 복주머니 5개를 모으고,
산 정상 모닥불에서 **나만의 운세 카드(PNG)** 를 받는 Three.js 웹게임입니다.

- 라이브: https://27lia.github.io/wish-lantern/ (기존 `27Lia/wish-lantern` 저장소의 `main`을 새 게임으로 교체)
- 실행: `index.html`을 정적 서버로 열면 됩니다 (`vendor/three.module.js`를 상대 경로로 불러옵니다. `file://`로는 모듈 로드가 막히니 `python3 -m http.server` 등으로 열어 주세요).

## 게임 내용

| 요소 | 구현 |
| --- | --- |
| 캐릭터 | 로우폴리 아기 여우(비니·목도리·가방). 걷기/팔 흔들기/꼬리 흔들기/점프 자세, 발밑 눈 보풀 파티클 + 눈 발자국 |
| 맵 | 눈 덮인 소나무 숲(인스턴싱), 구불구불한 눈길과 울타리, 나무다리, 따뜻한 가로등, 오두막(벽널·창문 불빛·굴뚝), 눈사람, 정상 모닥불 쉼터, 눈 내림 파티클 |
| 조작 | 좌하단 가상 조이스틱 + 우하단 점프 버튼, 화면 드래그로 시점 회전. PC는 WASD·방향키·Space |
| 목표 | 다리 위·오두막 앞·소나무 아래 등에 떠 있는 2027 복주머니 5개에 부딪혀 수집(종소리 + 반짝임). 나침반이 다음 목표 방향·거리 안내 |
| 엔딩 | 5개를 모두 모으면 모닥불이 크게 타오르고, 도착 시 불꽃놀이 + 운세 카드 오버레이 |
| 운세 카드 | 1080×1350 Canvas 즉시 생성(등급·행운의 색/숫자/장소·한마디). 클릭 시 `navigator.share({files})` 우선, 미지원이면 길게 눌러 저장 모달 + 다운로드 링크 |
| 사운드 | Web Audio API 합성(종소리, 눈 밟는 소리, 점프, 모닥불 점화, 피날레). 음소게 버튼으로 끄기 |
| 성능 | 모바일 우선(390×844), DPR 최대 2, 그림자 1개·1024맵, 인스턴싱, 첫 80프레임이 느리면 픽셀비 자동 하향 |

## 파일

```
index.html                 페이지(마크업 + CSS + HUD/인트로/카드 오버레이)
game.js                    Three.js 씬·게임 로직·카드 캔버스
vendor/three.module.js     three r170 (CDN 실패 시 폴백도 있음)
og.jpg                     1200×900 공유 이미지
tools/smoke.py             Playwright 스모크 테스트(조이스틱·키보드·점프·수집·엔딩·카드, 콘솔 에러 0)
tools/shots.py             화면 캡처(모바일/데스크톱)
tools/make_og.py           og.jpg 생성(3D 캡처 → tools/og.html 텍스트 합성)
tools/og.html              og 텍스트 레이아웃
screenshots/               검증용 캡처
```

## 검증 (2026-12-16, headless Chromium + SwiftShader)

`python3 tools/smoke.py` 결과 — 콘솔 에러 0건, WebGL 렌더 정상, 조이스틱 4.3유닛·키보드 3.6유닛 이동,
점프 상승 0.54, 다섯 개 복주머니를 **걸어가서** 순서대로 수집(0→5), HUD 5/5, 모닥불 도착 → 엔딩 카드 생성(1080px) 확인.

## 라이브 확인 (2026-12-16)

`https://27lia.github.io/wish-lantern/` 에 실제 배포 후 headless Chromium으로 재확인:
페이지 로드 → 시작 → 복주머니 5개 **걸어서** 수집(5/5) → 모닥불 도착 → 엔딩 카드(1080×1350) 표시까지 통과, 콘솔 에러 0건.
`game.js`·`vendor/three.module.js`·`og.jpg`(1200×900) 모두 200 응답.

## 배포 메모

- 이 저장소의 이전 버전(「밤하늘 소원 등불」)은 git 히스토리 커밋 `d1197af`에 남아 있습니다.
- GitHub Pages(`main` / root)에서 `index.html`을 그대로 서빙합니다. og 이미지 URL은 `https://27lia.github.io/wish-lantern/og.jpg`.
