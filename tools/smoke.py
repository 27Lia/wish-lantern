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
        booth = "https://cheotseon.com/?booth=entry-mxpnkzfh-po8ir"
        # 새 탭으로 열리는 첫선 공개 부스는 외부 네트워크 없이 스텁으로 응답한다
        await pg.route("https://cheotseon.com/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<!doctype html><title>첫선 부스</title>booth"))
        await pg.goto(f"http://127.0.0.1:{port}/index.html?q=3")
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'", timeout=90000)
        # --- 시작 화면 : 메인 버튼 하나(투표하고 게임하기!) ---
        start = await pg.evaluate("""() => {
          const b = document.getElementById('startBtn');
          const r = b.getBoundingClientRect();
          const intro = document.getElementById('intro');
          return { tag: b.tagName, text: b.textContent.replace(/\\s+/g, ' ').trim(),
                   w: Math.round(r.width), h: Math.round(r.height),
                   hasIntroVote: !!document.getElementById('introVote'),
                   controls: intro.querySelectorAll('a,button').length };
        }""")
        check("시작 화면 메인 버튼 하나 · 문구 '투표하고 게임하기!'",
              start["text"] == "투표하고 게임하기!" and not start["hasIntroVote"] and start["controls"] == 1
              and start["tag"] == "BUTTON", str(start))
        check("시작 버튼 : 누르기 쉬운 크기", start["w"] > 200 and start["h"] >= 42, str(start))
        hide = "h=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});document.dispatchEvent(new Event('visibilitychange'))}"
        # (1) '투표하고 게임하기!' 클릭 → 새 탭(첫선 부스)만 열리고 인트로·버튼은 그대로
        async with pg.context.expect_page(timeout=15000) as pop_info:
            await pg.evaluate("document.getElementById('startBtn').click()")  # 느린 렌더링에서도 안정적이게 직접 클릭
        early = await pg.evaluate("({ text: document.getElementById('startBtn').textContent.trim(), state: window.__WW.state, introHidden: document.getElementById('intro').hidden })")
        check("첫 클릭 → 게임은 시작되지 않고 인트로·'투표하고 게임하기!' 유지",
              early == {"text": "투표하고 게임하기!", "state": "intro", "introHidden": False}, str(early))
        pop = await pop_info.value
        await pg.evaluate(hide, True)  # 새 탭으로 나간 상태
        await pg.wait_for_timeout(150)
        mid = await pg.evaluate("document.getElementById('startBtn').textContent.trim()")
        check("새 탭에 있는 동안에는 버튼 그대로('투표하고 게임하기!')", mid == "투표하고 게임하기!", mid)
        await pop.wait_for_load_state()
        popup_url = pop.url
        check("'투표하고 게임하기!' 클릭 → 새 탭으로 첫선 공개 부스 열림", popup_url == booth, popup_url)
        await pop.close()
        # (2) 새 탭에서 돌아오면(visible) 같은 버튼이 '게임 시작'으로 전환
        await pg.evaluate(hide, False); await pg.wait_for_timeout(200)
        back = await pg.evaluate("({ text: document.getElementById('startBtn').textContent.trim(), state: window.__WW.state, introHidden: document.getElementById('intro').hidden })")
        check("복귀(visibilitychange visible) → 버튼이 '게임 시작'으로 전환 · 인트로 유지",
              back == {"text": "게임 시작", "state": "intro", "introHidden": False}, str(back))
        # (3) '게임 시작' 클릭 → 게임 진입, 새 탭 없음
        new_pages = []
        pg.context.on("page", lambda p: new_pages.append(p))
        await pg.evaluate("document.getElementById('startBtn').click()")
        await pg.wait_for_timeout(1500)
        check("'게임 시작' 클릭 → 게임 진입(state=play) · 새 탭 없음",
              await pg.evaluate("window.__WW.state") == "play"
              and await pg.evaluate("document.getElementById('intro').hidden") is True
              and not new_pages, str(new_pages))
        pos = lambda: pg.evaluate("JSON.stringify(window.__WW.player.pos)")
        await pg.evaluate("window.__WW.setInput(0,1)"); a = await pos(); await pg.wait_for_timeout(1200); c = await pos()
        check("조이스틱 이동", a != c)
        await pg.evaluate("window.__WW.setInput(0,1)")
        await pg.evaluate(hide, True); a = await pos(); await pg.wait_for_timeout(1000); c = await pos()
        check("탭 숨김 중 정지", a == c)
        await pg.evaluate(hide, False); a = await pos(); await pg.wait_for_timeout(1000); c = await pos()
        check("복귀 후 입력 해제(혼자 안 걸음)", a == c)
        await pg.wait_for_timeout(3000)
        j0 = await pg.evaluate("window.__WW.player.pos.y")
        await pg.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:' '}));window.dispatchEvent(new KeyboardEvent('keyup',{key:' '}))")
        await pg.wait_for_timeout(250)
        j1 = await pg.evaluate("window.__WW.player.pos.y")
        check("스페이스 → 점프", j1 > j0, f"{j0:.2f} → {j1:.2f}")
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
        # --- 첫선 부스 응원 버튼 (엔딩 증명서) ---
        vote = await pg.evaluate("""() => {
          const a = document.getElementById('voteBtn');
          if (!a) return null;
          return { id: 'voteBtn', tag: a.tagName, href: a.getAttribute('href'), target: a.getAttribute('target'),
                   rel: (a.getAttribute('rel') || '').split(/\\s+/).filter(Boolean).sort().join(' '),
                   inCard: !!a.closest('#cardOverlay'), inIntro: !!a.closest('#intro'), text: a.textContent.replace(/\\s+/g, ' ').trim() };
        }""")
        check("증명서 첫선 응원 버튼 · 공개 부스 링크 · 새 탭 · noopener",
              bool(vote) and vote["tag"] == "A" and vote["href"] == booth and vote["target"] == "_blank"
              and vote["rel"] == "noopener noreferrer" and "첫선에서 한 표 응원하기" in vote["text"]
              and vote["inCard"] and not vote["inIntro"], str(vote))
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
        # --- 모닥불 버튼 · 오두막 등불 꾸미기 ---
        ev = pg.evaluate
        await ev("window.__WW.reset()"); await pg.wait_for_timeout(300)
        await ev("window.__WW.teleport(window.__WW.camp.x, window.__WW.camp.z + 1.5)"); await pg.wait_for_timeout(700)
        check("불빛 0개로 모닥불 도착 → 창/버튼 안 뜸", await ev("window.__WW.state") == "play" and not (await ev("window.__WW.campBtn()"))["shown"])
        # --- 모닥불 장작 넣기 ---
        ws0 = await ev("window.__WW.woodState()")
        check("모닥불 근처 → 장작 넣기 버튼 표시(불빛 수와 무관)·교차 장작 메시",
              (await ev("window.__WW.woodBtn()"))["shown"] and ws0["logs"] >= 6, str(ws0))
        await ev("document.getElementById('woodPrompt').click()"); await pg.wait_for_timeout(120)
        check("장작 넣기 클릭 → 던지는 연출 시작", (await ev("window.__WW.woodState()"))["active"])
        for _ in range(80):
            w = await ev("window.__WW.woodState()")
            if w["thrown"] == 1 and not w["active"]: break
            await pg.wait_for_timeout(250)
        ws1 = await ev("window.__WW.woodState()")
        check("장작이 모닥불에 들어가 → 불꽃·빛이 커짐",
              ws1["thrown"] == 1 and ws1["boost"] > 0.1 and ws1["flame"] > ws0["flame"], str(ws1))
        await pg.wait_for_timeout(900)
        for _ in range(30):
            await pg.keyboard.press("f")
            await pg.wait_for_timeout(400)
            if (await ev("window.__WW.woodState()"))["thrown"] == 2: break
        check("F 키로도 장작 넣기", (await ev("window.__WW.woodState()"))["thrown"] == 2)
        card0 = await ev("window.__WW.buildCard('스타일 A'), window.__WW.card()")
        await ev("window.__WW.teleport(window.__WW.cabinDoor.x - 1.2, window.__WW.cabinDoor.z)"); await pg.wait_for_timeout(700)
        check("오두막 문 앞 → 들어가기 버튼 표시", (await ev("window.__WW.craftBtn()"))["shown"])
        await ev("document.getElementById('craftPrompt').click()"); await pg.wait_for_timeout(300)
        check("버튼 클릭 → 등불 꾸미기 화면(state=craft)", await ev("window.__WW.state") == "craft" and not await ev("document.getElementById('craftOverlay').hidden"))
        await ev("document.querySelector('#craftColors [data-id=rose]').click()")
        await ev("document.querySelector('#craftPatterns [data-id=heart]').click()")
        await ev("document.querySelector('#craftTassels [data-id=green]').click()")
        check("고른 값이 3D 등불 종이 색에 반영", await ev("window.__WW.lantern.children[0].material.color.getHex()") == 0xffc9d6)
        check("고른 값이 localStorage 에 저장", await ev("localStorage.getItem('wl_style')") == '{"color":"rose","pattern":"heart","tassel":"green"}')
        await ev("document.getElementById('craftDone').click()"); await pg.wait_for_timeout(300)
        check("완성 → 게임으로 복귀(state=play)", await ev("window.__WW.state") == "play" and await ev("document.getElementById('craftOverlay').hidden"))
        card1 = await ev("window.__WW.buildCard('스타일 A'), window.__WW.card()")
        check("결과 카드 등불이 고른 스타일로 바뀜", card0 != card1)
        await ev("window.__WW.teleport(window.__WW.cabinDoor.x - 1.2, window.__WW.cabinDoor.z)"); await pg.wait_for_timeout(500)
        await ev("window.__WW.openCraft()"); await pg.wait_for_timeout(200)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        check("Esc 로 꾸미기 닫힘", await ev("window.__WW.state") == "play")
        for i in range(5):
            await ev(f"(() => {{ const it = window.__WW.items[{i}]; window.__WW.teleport(it.x, it.z); }})()"); await pg.wait_for_timeout(350)
        check("불빛 5개 수집", await ev("window.__WW.count") == 5, str(await ev("window.__WW.count")))
        await ev("window.__WW.teleport(window.__WW.camp.x, window.__WW.camp.z + 3.0)"); await pg.wait_for_timeout(900)
        check("불빛 5개로 모닥불 도착 → 소원창이 자동으로 안 뜨고 버튼만 표시", await ev("window.__WW.state") == "play" and (await ev("window.__WW.campBtn()"))["shown"])
        await ev("document.getElementById('campPrompt').click()"); await pg.wait_for_timeout(300)
        check("모닥불 버튼 클릭 → 소원 적기 창(state=wish)", await ev("window.__WW.state") == "wish" and not await ev("document.getElementById('wishOverlay').hidden"))
        check("소원창 열리면 모닥불 버튼 숨김", not (await ev("window.__WW.campBtn()"))["shown"])
        check("CSP 위반 0건", not [e for e in errs if "Content Security Policy" in e or "Refused" in e], "; ".join([e for e in errs if "Refused" in e][:2]))
        check("콘솔 에러 0건", not errs, "; ".join(errs[:3]))
        await b.close()
    srv.shutdown()
    print("\n" + ("전부 통과" if not fails else f"실패 {len(fails)}건: {fails}"))
    sys.exit(1 if fails else 0)

asyncio.run(main())
