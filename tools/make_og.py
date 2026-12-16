#!/usr/bin/env python3
"""공유 이미지(og.jpg, 1200×900) 생성 : 실제 게임 화면을 찍고 제목 패널을 얹는다.

  python3 tools/make_og.py            # 결과: ./og.jpg
  CHROME_PATH=/path/to/chrome python3 tools/make_og.py
"""
import os, time, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

OVER = """
(()=>{
 document.querySelectorAll('#app > *').forEach(e=>{ if(e.id!=='scene') e.style.display='none'; });
 const d=document.createElement('div');
 d.innerHTML=`
 <div style="position:fixed;left:44px;bottom:42px;width:880px;font-family:'Apple SD Gothic Neo','AppleSDGothicNeo',sans-serif;z-index:99">
  <div style="position:absolute;left:30px;top:-46px;background:#2c8a57;color:#fff;font-weight:800;font-size:25px;padding:8px 26px;border:4px solid #231a1a;border-radius:14px 14px 0 0;">3D 웹게임 · 설치 X · 3분</div>
  <div style="background:#fdf6e6;border:5px solid #231a1a;border-radius:26px;box-shadow:0 8px 0 #231a1a;padding:22px 34px 20px;display:flex;align-items:center;justify-content:space-between">
   <div>
    <div style="font-size:78px;font-weight:900;color:#231a1a;line-height:1.05;letter-spacing:-2px">🐑 소원 <span style="color:#2c8a57">등불</span></div>
    <div style="font-size:24px;font-weight:700;color:#3a2e2e;margin-top:6px;white-space:nowrap">2027 양의 해 · 눈길 걷고 밤하늘에 소원 띄우기</div>
   </div>
   <div style="background:#e8603a;color:#fff;font-weight:900;font-size:28px;padding:18px 24px;border:5px solid #231a1a;border-radius:20px;box-shadow:0 6px 0 #231a1a;white-space:nowrap;margin-left:16px">▶ 바로 플레이</div>
  </div>
 </div>`;
 document.body.appendChild(d);
})()
"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k): pass

srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
port = srv.server_address[1]

with sync_playwright() as p:
    kw = {"args": ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
    if os.environ.get("CHROME_PATH"): kw["executable_path"] = os.environ["CHROME_PATH"]
    b = p.chromium.launch(**kw)
    ctx = b.new_context(viewport={"width": 1200, "height": 900}, bypass_csp=True)
    pg = ctx.new_page()
    pg.route("**/rest/v1/wish_lanterns*", lambda r: r.abort() if r.request.method == "POST" else r.continue_())
    pg.goto(f"http://127.0.0.1:{port}/index.html?q=0")
    pg.wait_for_function("window.__WW", timeout=60000)
    pg.evaluate("document.getElementById('startBtn').click()")
    time.sleep(9)
    # 아래(카메라 쪽)로 걸어 양의 앞모습이 보이게 한다
    pg.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'s',code:'KeyS'}))")
    time.sleep(2.5)
    pg.evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:'s',code:'KeyS'}))")
    time.sleep(3)
    pg.evaluate(OVER)
    time.sleep(1.5)
    pg.screenshot(path=os.path.join(ROOT, "og.jpg"), type="jpeg", quality=90)
    b.close()
print("og.jpg 생성 완료")
