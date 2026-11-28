# 布鲁斯 / 爵士音阶页面端到端测试：无头 Chrome + 假麦克风（合成 WAV，不是真吉他）
#   python3 tests/e2e_blues.py [URL] [截图目录]
#   Chrome 路径：环境变量 CHROME_PATH（默认 /usr/bin/google-chrome）
# 需要 playwright（python）；不给 URL 时会先起本地静态服务器
import sys, os, subprocess, threading, http.server, functools, json
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = (sys.argv[2] if len(sys.argv) > 2 else "/workspace/blues-shots").rstrip("/") + "/"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
TMP = "/tmp/gp-blues-e2e"; os.makedirs(TMP, exist_ok=True); os.makedirs(SHOT, exist_ok=True)
subprocess.run(["node", os.path.join(ROOT, "tests/e2e_blues_wav.mjs"), TMP], check=True)
WAV = TMP + "/blues-run.wav"
if len(sys.argv) > 1 and sys.argv[1].startswith("http"): URL = sys.argv[1].rstrip("/") + "/"
else:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Quiet, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f"http://127.0.0.1:{srv.server_address[1]}/"
FAILS = []
def check(cond, msg):
    print(("  ✓ " if cond else "  ✗ ") + msg)
    if not cond: FAILS.append(msg)

def session(fn, vp, mobile=False):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
            f"--use-file-for-fake-audio-capture={WAV}", "--autoplay-policy=no-user-gesture-required"])
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1, permissions=["microphone"])
        pg = ctx.new_page(); logs = []
        pg.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        pg.goto(URL)
        pg.evaluate("localStorage.clear(); localStorage.setItem('guitar-practice:settings', JSON.stringify({checked:{mic:true,heard:true,click:true}}))")
        pg.goto(URL + "#blues"); pg.reload(); pg.wait_for_timeout(600)
        r = fn(pg)
        b.close()
        check(not logs, "没有页面错误 / 控制台报错 " + ("; ".join(logs[:3]) if logs else ""))
        return r

DBG = "window.__bl = window.__bl || (async()=>{window.__core=await import('./js/core.js'); window.__bp=await import('./js/blues-page.js'); window.__bth=await import('./js/blues.js'); return 1;})()"

def desktop(pg):
    pg.evaluate(DBG); pg.wait_for_timeout(300)
    check(pg.is_visible("#v-blues") and "布鲁斯" in pg.inner_text("#view-title"), "进入 #blues，标题正确")
    check(pg.inner_text("#bl-notes") .replace("\n", " ").startswith("A"), "默认调 A：" + pg.inner_text("#bl-notes").replace("\n", " "))
    check(pg.eval_on_selector("#bl-key", "e=>e.value") == "A", "默认调 = A")
    check(pg.eval_on_selector_all("#bl-scales .chip", "e=>e.length") == 5, "5 个音阶按钮")
    check(pg.eval_on_selector_all("#bl-pos button", "e=>e.length") == 6, "全指板 + 5 个位置")
    check(pg.eval_on_selector_all("#bl-licks .bl-lick", "e=>e.length") == 4, "4 条乐句")
    # 指板：布鲁斯 A 位置 1 = 14 个点在位置内，其中 root 和蓝调音有标记
    inside = pg.eval_on_selector_all("#bl-board .bl-dot.in", "e=>e.length")
    check(inside == 14, f"布鲁斯 A 位置 1 指板上有 14 个位置内的音，实际 {inside}")
    check(pg.eval_on_selector_all("#bl-board .bl-dot.root.in", "e=>e.length") == 3, "位置 1 里有 3 个主音（6 弦 5 品、4 弦 7 品、1 弦 5 品）")
    blue = pg.eval_on_selector_all("#bl-board .bl-dot.blue.in", "e=>e.length")
    check(blue == 2, f"位置 1 里有 2 个蓝调音（5 弦 6 品、3 弦 8 品），实际 {blue}")
    labs = pg.eval_on_selector_all("#bl-board .bl-dot.in text", "e=>e.map(x=>x.textContent)")
    check(set(labs) == {"1", "♭3", "4", "♭5", "5", "♭7"}, f"位置内的级数标签 {sorted(set(labs))}")
    pg.screenshot(path=SHOT + "blues-desktop-top.png")
    pg.screenshot(path=SHOT + "blues-desktop-full.png", full_page=True)
    # 切换位置 / 音阶 / 调
    pg.click("#bl-pos button[data-v='0']"); pg.wait_for_timeout(100)
    check(pg.eval_on_selector_all("#bl-board .bl-dot", "e=>e.length") > 40, "全指板：显示全部音阶音")
    pg.screenshot(path=SHOT + "blues-desktop-fullneck.png", full_page=False)
    pg.click("#bl-pos button[data-v='2']"); pg.wait_for_timeout(100)
    check("位置 2" in pg.inner_text("#bl-board-info") and "7–10" in pg.inner_text("#bl-board-info"), "位置 2：7–10 品 · " + pg.inner_text("#bl-board-info"))
    pg.click("#bl-scales .chip[data-id='mixolydian']"); pg.wait_for_timeout(100)
    check("混合利底亚" in pg.inner_text("#bl-scale-desc") or "Mixolydian" in pg.inner_text("#bl-scale-desc"), "切到混合利底亚")
    pg.select_option("#bl-key", "E"); pg.wait_for_timeout(100)
    check(pg.inner_text("#bl-notes").replace("\n", " ").startswith("E"), "切到 E 调：" + pg.inner_text("#bl-notes").replace("\n", " "))
    pg.click("#bl-scales .chip[data-id='blues']"); pg.select_option("#bl-key", "A"); pg.click("#bl-pos button[data-v='1']"); pg.wait_for_timeout(100)
    # 试听
    pg.evaluate("(()=>{window.__cnt={pluck:0,bass:0}; const e=window.__core.engine; const p=e.pluck.bind(e), b=e.bass.bind(e); e.pluck=(...a)=>{window.__cnt.pluck++; return p(...a)}; e.bass=(...a)=>{window.__cnt.bass++; return b(...a)};})()")
    pg.click("#bl-hear"); pg.wait_for_timeout(900)
    d = pg.evaluate("window.__bp.bluesDebug()")
    check(d["hearing"] >= 13 and pg.inner_text("#bl-hear").startswith("■"), f"试听中：排了 {d['hearing']} 个音（上行 7 + 下行 6）")
    check(pg.inner_text("#bl-now") != "", "「现在」条显示当前音：" + pg.inner_text("#bl-now"))
    check(pg.evaluate("window.__core.engine.ctx.state") == "running", "AudioContext 在运行")
    pg.click("#bl-hear"); pg.wait_for_timeout(200)
    check(pg.evaluate("window.__bp.bluesDebug().hearing") == 0, "再点一次停止试听")
    # 伴奏：12 小节布鲁斯，A7 开头；用 RMS 确认真的出声
    pg.evaluate("(()=>{const e=window.__core.engine; const an=e.ctx.createAnalyser(); an.fftSize=2048; e.master.connect(an); window.__an=an; window.__peak=0; setInterval(()=>{const a=new Float32Array(2048); an.getFloatTimeDomainData(a); let r=0; for(const v of a) r+=v*v; r=Math.sqrt(r/a.length); if(r>window.__peak) window.__peak=r;},50);})()")
    pg.click("#bl-back"); pg.wait_for_timeout(1500)
    check(pg.inner_text("#bl-chord") == "A7", "伴奏第 1 小节显示 A7：" + pg.inner_text("#bl-chord"))
    check(pg.eval_on_selector_all("#bl-bars .bl-bar", "e=>e.length") == 12 and pg.eval_on_selector_all("#bl-bars .bl-bar.on", "e=>e.length") == 1, "12 个小节格，当前小节高亮")
    check(pg.evaluate("window.__peak") > 0.01, f"伴奏有声音输出（峰值 RMS {pg.evaluate('window.__peak'):.3f}）")
    c = pg.evaluate("window.__cnt"); check(c["bass"] >= 2 and c["pluck"] >= 4, f"调度了低音 {c['bass']} 个、和弦音 {c['pluck']} 个")
    pg.screenshot(path=SHOT + "blues-desktop-backing.png")
    pg.fill("#bl-tempo", "180") if False else pg.evaluate("(()=>{const t=document.querySelector('#bl-tempo'); t.value=180; t.dispatchEvent(new Event('input'))})()")
    seen = set()
    for _ in range(40):
        seen.add(pg.inner_text("#bl-chord")); pg.wait_for_timeout(250)
        if {"A7", "D7"} <= seen: break
    check({"A7", "D7"} <= seen, f"和弦随小节变化（180 BPM 下看到 {sorted(seen)}）")
    # ii–V–I
    pg.click("#bl-prog button[data-v='iivi']"); pg.wait_for_timeout(300)
    check(pg.eval_on_selector_all("#bl-bars .bl-bar", "e=>e.length") == 4, "ii–V–I 是 4 个小节")
    seen = set(); 
    for _ in range(60):
        seen.add(pg.inner_text("#bl-chord")); pg.wait_for_timeout(200)
        if {"Bm7", "E7", "Amaj7"} <= seen: break
    check({"Bm7", "E7", "Amaj7"} <= seen, f"A 调 ii–V–I 依次出现 {sorted(seen)}")
    pg.screenshot(path=SHOT + "blues-desktop-iivi.png")
    # 离开页面：全部停下
    c0 = pg.evaluate("JSON.stringify(window.__cnt)")
    pg.evaluate("location.hash='#home'"); pg.wait_for_timeout(600)
    d = pg.evaluate("window.__bp.bluesDebug()")
    check(not d["backing"] and not d["clockRunning"] and d["hearing"] == 0 and d["timers"] == 0 and d["subs"] == 0, f"离开页面：伴奏/时钟/试听/定时器/订阅全停 {json.dumps({k: d[k] for k in ['backing','clockRunning','hearing','timers','subs']})}")
    c1 = pg.evaluate("JSON.stringify(window.__cnt)"); pg.wait_for_timeout(800); c2 = pg.evaluate("JSON.stringify(window.__cnt)")
    check(c1 == c2, f"离开后不再排音 {c1} → {c2}")
    return True

def lifecycle(pg):
    # await 期间离开页面：开麦克风被拖慢 1.5 秒，点「开始弹」后立刻离开
    pg.evaluate(DBG); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{const e=window.__core.engine, o=e.startMic.bind(e); e.startMic=async(...a)=>{await new Promise(r=>setTimeout(r,1500)); return o(...a)};})()")
    pg.click("#bl-go"); pg.wait_for_timeout(200)
    pg.evaluate("location.hash='#songs'"); pg.wait_for_timeout(2500)
    d = pg.evaluate("window.__bp.bluesDebug()")
    check(not d["guided"] and d["subs"] == 0, f"开麦克风 await 期间离开：不会进入引导练习，也没有残留订阅 {json.dumps({k: d[k] for k in ['guided','subs']})}")
    # 回来再进、再离开多次，订阅不累加
    for _ in range(3):
        pg.evaluate("location.hash='#blues'"); pg.wait_for_timeout(200); pg.evaluate("location.hash='#home'"); pg.wait_for_timeout(200)
    check(pg.evaluate("window.__bp.bluesDebug().subs") == 0, "反复进出后订阅数 = 0")
    # 伴奏 await unlock 期间离开
    pg.evaluate("location.hash='#blues'"); pg.wait_for_timeout(200)
    pg.click("#bl-back"); pg.evaluate("location.hash='#home'"); pg.wait_for_timeout(600)
    d = pg.evaluate("window.__bp.bluesDebug()")
    check(not d["backing"] and not d["clockRunning"], "点播放后立刻离开：伴奏不会在后台启动")
    return True

def guided(pg):
    pg.evaluate(DBG); pg.wait_for_timeout(300)
    # 先把麦克风开好（假麦克风循环播放 A 布鲁斯 Box 1 上行），再开始
    pg.click("#mic-chip"); pg.wait_for_timeout(1200)
    pg.click(".bl-start-scale")
    pg.wait_for_function("window.__bp.bluesDebug().guided", timeout=8000)
    check(pg.inner_text("#bl-target") == "A" and "6 弦 5 品" in pg.inner_text("#bl-target-sub"), "第 1 个目标：A · " + pg.inner_text("#bl-target-sub"))
    pg.screenshot(path=SHOT + "blues-desktop-guided.png", full_page=True)
    pg.wait_for_selector("#bl-result:not([hidden])", timeout=60000)
    res = pg.inner_text("#bl-result").replace("\n", " ")
    check("分" in res and "/ 14" in res, "弹完 14 个音，出现成绩：" + res[:60])
    n = pg.evaluate("document.querySelectorAll('#bl-steps span.hit, #bl-steps span.retry').length")
    check(n == 14, f"14 个音全部判对（合成音）：{n}")
    h = pg.evaluate("JSON.parse(localStorage.getItem('guitar-practice:history')).slice(-1)[0]")
    check(h and h.get("type") == "blues" and h.get("total") == 14, "写入练习记录 " + json.dumps({k: h.get(k) for k in ['type','score','total','firstTry']}, ensure_ascii=False))
    pg.screenshot(path=SHOT + "blues-desktop-result.png", full_page=True)
    # 乐句：选「爬楼梯」，目标音序列 = 6 个音；再试「一问一答」换调 E
    pg.evaluate("location.hash='#home'"); pg.wait_for_timeout(300); pg.evaluate("location.hash='#blues'"); pg.wait_for_timeout(300)
    pg.click("#bl-licks .bl-lick[data-id='climb'] .bl-lick-try"); pg.wait_for_timeout(300)
    seq = pg.evaluate("window.__bp.bluesDebug().seq")
    check(seq == [45, 48, 50, 51, 52, 57], f"选乐句「爬楼梯」：目标音 {seq}")
    check(pg.eval_on_selector_all("#bl-board .bl-dot text", "e=>e.map(x=>x.textContent).filter(x=>/^[1-6]$/.test(x)).length") >= 6, "指板上标出乐句的顺序编号")
    pg.select_option("#bl-key", "E"); pg.wait_for_timeout(300)
    seq = pg.evaluate("window.__bp.bluesDebug().seq")
    check(seq == [40, 43, 45, 46, 47, 52], f"换到 E 调：乐句整体平移 {seq}")
    pg.click("#bl-licks .bl-lick[data-id='climb'] .bl-lick-play"); pg.wait_for_timeout(500)
    check(pg.evaluate("window.__bp.bluesDebug().hearing") >= 6, "乐句可以试听")
    return True

def phone(pg):
    pg.evaluate(DBG); pg.wait_for_timeout(300)
    pg.screenshot(path=SHOT + "blues-phone-top.png")
    pg.screenshot(path=SHOT + "blues-phone-full.png", full_page=True)
    ov = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(ov <= 1, f"手机宽度没有横向溢出（{ov}px）")
    pg.click("#bl-pos button[data-v='0']"); pg.wait_for_timeout(100)
    pg.screenshot(path=SHOT + "blues-phone-fullneck.png")
    return True

print("== 桌面 1280×900：看、听、伴奏、离开页面")
session(desktop, {"width": 1280, "height": 900})
print("== 生命周期：await 期间离开")
session(lifecycle, {"width": 1280, "height": 900})
print("== 引导练习（假麦克风 = 合成音）")
session(guided, {"width": 1280, "height": 900})
print("== 手机 390×844")
session(phone, {"width": 390, "height": 844}, mobile=True)
print("\n" + (f"{len(FAILS)} 项失败" if FAILS else "全部通过"))
sys.exit(1 if FAILS else 0)
