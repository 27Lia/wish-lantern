# 눈길 소원 등불 산책 (wish-lantern)

눈 덮인 3D 겨울마을을 **아기 여우 캐릭터로 직접 걸어 다니며** 소원 불씨(작은 등불) 5개를 모으고,
산 정상 모닥불에서 **소원을 적어 밤하늘로 등불을 띄우는** Three.js 웹게임입니다.

- 라이브: https://27lia.github.io/wish-lantern/
- 실행: 정적 서버로 열어 주세요 (`vendor/three.module.js` 상대 경로. `file://`은 모듈 로드 차단)

## 게임 내용

| 요소 | 구현 |
| --- | --- |
| 캐릭터 | 로우폴리 아기 여우(비니·목도리·가방). 걷기/팔 흔들기/꼬리 흔들기/점프, 눈 발자국 |
| 맵 | 눈 덮인 소나무 숲, 구불구불한 눈길과 울타리, 나무다리, 가로등, 오두막, 눈사람, 정상 모닥불, 눈 내림 |
| 조작 | 좌하단 아날로그 패드 + 우하단 오렌지 점프 버튼, 드래그로 시점 회전. PC는 WASD·방향키·Space |
| 목표 | 다리 위·오두막 앞 등에 떠 있는 **소원 불씨 5개** 수집, 나침반이 다음 목표 안내 |
| 엔딩 | 정상 도착 → **소원 입력창(한 줄 + 추천 소원 4개)** → '등불 날리기' → 여우 옆에서 황금 등불이 피어올라 밤하늘(별·밤으로 물든 하늘)로 상승하는 시네마틱 |
| 카드 | 1080×1350 Canvas **「게임 클리어 증명서」**(크림 종이·이중 먹 테두리·타이틀 바·등불 일러스트·내 소원 박스·WISH CLEAR 스탬프). 공유는 `navigator.share({files})` 우선, 미지원 시 길게 눌러 저장 |
| UI | 닌텐도/동물의숲풍 게임 대화창: 크림 배경·3px 먹 테두리·하드 섀도·에메랄드/오렌지 포인트·▼ 커서 |
| 사운드 | Web Audio 합성(종소리, 발소리, 점프, 모닥불, 피날레) |

## 파일

```
index.html                 페이지(마크업 + 게임기 UI CSS)
game.js                    Three.js 씬·게임 로직·엔딩 시네마틱·클리어 증명서 캔버스
vendor/three.module.js     three r170
og.jpg                     1200×900 공유 이미지(게임 패키지/타이틀 카드)
tools/og-winter.html       og 텍스트 레이아웃
tools/smoke-winter.py      Playwright 스모크 테스트
screenshots/               검증 캡처(w-card.jpg = 라이브 카드)
```

## 검증 (2026-12-16, headless Chromium + SwiftShader)

- 로컬: 소원 불씨 5개 수집(0→5) → 정상 도착 → 소원 입력 → 등불 상승 → 카드 생성(1080×1350), 콘솔 에러 0건
- 라이브(https://27lia.github.io/wish-lantern/): 아래 라이브 확인 항목 참고

## 배포 메모

- GitHub Pages(main / root)에서 index.html을 그대로 서빙합니다. og 이미지 URL은 `https://27lia.github.io/wish-lantern/og.jpg`.
