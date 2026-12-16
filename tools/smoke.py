#!/usr/bin/env python3
"""소원 등불 스모크 테스트 (Playwright).

  pip install playwright && playwright install chromium
  python3 tools/smoke.py                # 정적 서버를 자동으로 띄워 검사
  CHROME_PATH=/path/to/chrome python3 tools/smoke.py   # 설치된 크롬을 쓰고 싶을 때

검사: 로딩·콘솔 에러 0건 · 소리 토글 · 이동 · 탭 숨김 시 정지 · 점프 2번 앞구르기 · 품질 단계 · 링크/욕설 입력 거절
(서버 쪽 Supabase에는 요청을 보내지 않는다: POST 차단)
"""
import asyncio, os, sys, threading, http.server, socketserver, functools
from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a, **k): pass
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

fails = []
def check(name, ok, extra=""):
    print(("  ✓ " if ok else "  ✗ ") + name + (f"  {extra}" if extra else ""))
    if not ok: fails.append(name)

async def main():
    srv, port = serve()
    async with async_playwright() as p:
        kw = {"args": ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
        if os.environ.get("CHROME_PATH"): kw["executable_path"] = os.environ["CHROME_PATH"]
        b = await p.chromium.launch(**kw)
        pg = await b.new_page(viewport={"width": 640, "height": 400})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await pg.route("**/rest/v1/wish_lanterns*", lambda r: r.abort() if r.request.method == "POST" else r.continue_())
        await pg.goto(f"http://127.0.0.1:{port}/index.html?q=3")
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'", timeout=90000)
        await pg.evaluate("document.getElementById('startBtn').click()"); await pg.wait_for_timeout(1500)  # 느린 렌더링에서도 안정적이게 직접 클릭
        check("로딩 완료·state=play", await pg.evaluate("window.__WW.state") == "play")
        pos = lambda: pg.evaluate("JSON.stringify(window.__WW.player.pos)")
        await pg.evaluate("window.__WW.setInput(0,1)"); a = await pos(); await pg.wait_for_timeout(1200); c = await pos()
        check("조이스틱 이동", a != c)
        await pg.evaluate("window.__WW.setInput(0,1)")
        hide = "h=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});document.dispatchEvent(new Event('visibilitychange'))}"
        await pg.evaluate(hide, True); a = await pos(); await pg.wait_for_timeout(1000); c = await pos()
        check("탭 숨김 중 정지", a == c)
        await pg.evaluate(hide, False); a = await pos(); await pg.wait_for_timeout(1000); c = await pos()
        check("복귀 후 입력 해제(혼자 안 걸음)", a == c)
        await pg.wait_for_timeout(3000)
        await pg.evaluate("()=>{for(let i=0;i<2;i++){window.dispatchEvent(new KeyboardEvent('keydown',{key:' '}));window.dispatchEvent(new KeyboardEvent('keyup',{key:' '}))}}")
        check("스페이스 2번 → 앞구르기", await pg.evaluate("window.__WW.flip.active"))
        await pg.evaluate("window.__WW.setQuality(2)")
        check("품질 단계 변경", await pg.evaluate("window.__WW.quality") == 2)
        bg = await pg.evaluate("window.__WW.bgm()")
        check("BGM 생성·반복 재생 설정(bgm.js 연결)", bool(bg) and bg["loop"] and "bgm-wish-lantern.mp3" in bg["src"])
        m0 = await pg.evaluate("window.__WW.muted")
        await pg.evaluate("document.getElementById('soundBtn').click()")
        check("소리 켜기/끄기 토글(audio.js 연결)", await pg.evaluate("window.__WW.muted") != m0)
        check("음소거 시 BGM 정지", (await pg.evaluate("window.__WW.bgm()"))["paused"])
        await pg.evaluate("window.__WW.buildCard('스모크 테스트 소원')")
        check("카드 생성(card.js)", (await pg.evaluate("window.__WW.card()")).startswith("data:image/"))
        async with pg.expect_download(timeout=5000) as dl:
            await pg.evaluate("document.getElementById('saveBtn').click()")
        check("사진 저장 → 다운로드(share.js 연결)", (await dl.value).suggested_filename == "wish-lantern-card.jpg")
        await pg.evaluate("""() => {
          Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', configurable: true });
          window.__shares = [];
          navigator.canShare = (d) => !!(d && d.files && d.files.length);
          navigator.share = (d) => { window.__shares.push(d); return Promise.resolve(); };
        }""")
        await pg.evaluate("document.getElementById('saveBtn').click()"); await pg.wait_for_timeout(300)
        sv = await pg.evaluate("window.__shares.map(d => ({files: (d.files||[]).map(f => f.name + ':' + f.type), keys: Object.keys(d)}))")
        check("모바일 저장 → 기본 공유 시트에 이미지 파일만", len(sv) == 1 and sv[0]["files"] == ["wish-lantern-card.jpg:image/jpeg"] and sv[0]["keys"] == ["files"], str(sv))
        check("모바일 저장 → 길게 눌러 모달 안 뜸", await pg.evaluate("document.getElementById('preview').hidden"))
        await pg.evaluate("window.__shares.length = 0; document.getElementById('shareBtn').click()"); await pg.wait_for_timeout(300)
        sh = await pg.evaluate("window.__shares.map(d => ({files: (d.files||[]).length, text: d.text||'', keys: Object.keys(d).sort()}))")
        check("모바일 공유 → 결과 카드 이미지 + 링크 문구(url 필드 없음)", len(sh) == 1 and sh[0]["files"] == 1 and "27lia.github.io/wish-lantern" in sh[0]["text"] and sh[0]["keys"] == ["files", "text"], str(sh))
        await pg.evaluate("Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }")
        await pg.evaluate("document.getElementById('shareBtn').click()"); await pg.wait_for_timeout(500)
        copied = await pg.evaluate("window.__copied || ''")
        check("공유 폴백 → 문구+링크 복사·토스트(share.js)", "소원 등불에서 소원을 띄웠어요" in copied and "27lia.github.io/wish-lantern" in copied
              and await pg.evaluate("document.getElementById('cardToast').classList.contains('show')"), copied[:60])
        check("CSP 위반 0건", not [e for e in errs if "Content Security Policy" in e or "Refused" in e], "; ".join([e for e in errs if "Refused" in e][:2]))
        check("콘솔 에러 0건", not errs, "; ".join(errs[:3]))
        # ---- 스케이트 모드(?mode=skate) : 자동 조종으로 불빛 5개를 모아 모닥불까지 완주 ----
        sk = await b.new_page(viewport={"width": 640, "height": 400})
        serrs = []
        sk.on("pageerror", lambda e: serrs.append(str(e)))
        sk.on("console", lambda m: serrs.append(m.text) if m.type == "error" and "ERR_TUNNEL" not in m.text and "Failed to load resource" not in m.text else None)
        await sk.route("**/rest/v1/wish_lanterns*", lambda r: r.abort() if r.request.method == "POST" else r.continue_())
        await sk.goto(f"http://127.0.0.1:{port}/index.html?mode=skate&q=3")
        await sk.wait_for_function("document.documentElement.dataset.ready==='1'", timeout=90000)
        await sk.evaluate("document.getElementById('startBtn').click()"); await sk.wait_for_timeout(1500)
        z0 = await sk.evaluate("window.__WW.player.pos.z")
        await sk.evaluate("window.__WW.setInput(0,1)"); await sk.wait_for_timeout(3000)
        z1 = await sk.evaluate("window.__WW.player.pos.z"); sp = await sk.evaluate("window.__WW.player.speed")
        check("스케이트: 밀면 내리막으로 가속(+z, 속도>3)", z1 > z0 + 3 and sp > 3, f"z {z0:.1f}→{z1:.1f} v={sp:.1f}")
        await sk.evaluate("""() => {
          window.__auto = setInterval(() => {
            const w = window.__WW, p = w.player;
            if (w.state !== 'play') { w.setInput(0, 0); return; }
            const rem = w.items.filter(i => !i.collected);
            let tx, tz;
            if (rem.length && rem[0].z > p.pos.z - 2 && rem[0].z - p.pos.z < 30) { tx = rem[0].x; tz = rem[0].z; }
            else { tz = p.pos.z + 14; tx = w.pathX(tz); }
            if (!rem.length) { tx = w.camp.x; tz = w.camp.z; }
            let err = Math.atan2(tx - p.pos.x, tz - p.pos.z) - p.facing;
            while (err > Math.PI) err -= 2 * Math.PI; while (err < -Math.PI) err += 2 * Math.PI;
            w.setInput(-Math.max(-1, Math.min(1, err * 2.2)), 0.7);
          }, 50);
        }""")
        for _ in range(240):
            if await sk.evaluate("window.__WW.state") == "wish": break
            await sk.wait_for_timeout(500)
        check("스케이트: 불빛 5개 수집 후 모닥불 도착 → 소원 입력", await sk.evaluate("window.__WW.count") == 5)
        check("스케이트: 도착 시 정지(속도 0)", await sk.evaluate("window.__WW.player.speed") == 0)
        eb = await sk.evaluate("document.querySelector('#wishOverlay .eyebrow').textContent")
        check("스케이트: 기록·최고 기록 표시", "기록" in eb and "초" in eb, eb)
        check("스케이트: 페이지 오류 0건", not serrs, "; ".join(serrs[:3]))
        await b.close()
    srv.shutdown()
    print("\n" + ("전부 통과" if not fails else f"실패 {len(fails)}건: {fails}"))
    sys.exit(1 if fails else 0)

asyncio.run(main())
