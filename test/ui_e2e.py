#!/usr/bin/env python3
"""Isolated real-DSH E2E for dsh-composer-ai: real model, real host RPC, real composer slots."""
import json, os, pathlib, sys, time, traceback, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

url, shots = sys.argv[1], pathlib.Path(sys.argv[2])
shots.mkdir(parents=True, exist_ok=True)
log_path = shots / "ui-e2e.log"
log_path.write_text("", encoding="utf-8")
checks = []
info = {}
errors = []


def log(message):
    line = time.strftime("%H:%M:%S ") + str(message)
    print(line, flush=True)
    with open(log_path, "a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def check(cid, ok, detail, evidence=None):
    checks.append({"id": cid, "status": "pass" if ok else "fail", "detail": str(detail), "evidence": evidence})
    log(("PASS " if ok else "FAIL ") + cid + " :: " + str(detail))
    return bool(ok)


def body(page):
    return page.evaluate("() => (document.body && document.body.innerText || '')")


def composer(page):
    return page.evaluate("""() => {
      const el = document.querySelector('[data-composer-seat] [contenteditable="true"]');
      return el ? (el.innerText || '') : null;
    }""")


def state(page):
    return page.evaluate("""() => ({
      guard: !!window.__dshComposerAiV1,
      guardVersion: window.__dshComposerAiV1 && window.__dshComposerAiV1.version,
      internals: !!window.__dshComposerAiInternals,
      dock: !!document.querySelector('[data-dsh-cai-dock]'),
      popover: !!document.querySelector('[data-dsh-cai-popover]'),
      popoverRows: document.querySelectorAll('[data-dsh-cai-prompt-row]').length,
      review: (() => { const p=document.querySelector('[data-dsh-cai-review]'); return p ? p.getAttribute('data-dsh-cai-review') : null; })(),
      reviewText: (() => { const t=document.querySelector('[data-dsh-cai-review-text]'); return t ? t.value : ''; })(),
      reviewLoading: (() => { const r=document.querySelector('[data-dsh-cai-review]'); return !!r && r.getAttribute('data-dsh-cai-review-loading') === '1'; })(),
      reviewStopped: (() => { const r=document.querySelector('[data-dsh-cai-review]'); return !!r && r.getAttribute('data-dsh-cai-review-stopped') === '1'; })(),
      reviewReadOnly: !!document.querySelector('[data-dsh-cai-review-text]') && document.querySelector('[data-dsh-cai-review-text]').readOnly,
      reviewError: (() => { const e=document.querySelector('[data-dsh-cai-review] .dsh-cai-error'); return e ? e.innerText : ''; })(),
      editor: !!document.querySelector('[data-dsh-cai-editor]'),
      settings: !!document.querySelector('[data-dsh-cai-settings]'),
      promptRows: Array.from(document.querySelectorAll('[data-dsh-cai-prompt-row]')).map(e => (e.innerText || '').trim().slice(0,160)),
      userMessages: document.querySelectorAll('[data-chat-flow-kind="user"]').length,
      dialogs: Array.from(document.querySelectorAll('[role="dialog"]')).map(e => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0,80)),
      web: (() => { const e = document.querySelector('[data-dsh-cai-web]'); return e ? { ok: e.getAttribute('data-dsh-cai-web-ok') === '1', text: (e.innerText || '').slice(0, 260), items: e.querySelectorAll('[data-dsh-cai-web-item]').length, links: e.querySelectorAll('[data-dsh-cai-web-link]').length } : null; })(),
      usage: (() => { const e = document.querySelector('[data-dsh-cai-usage]'); return e ? { text: (e.innerText || '').slice(0, 240), output: Number(e.getAttribute('data-dsh-cai-usage-output') || 0) } : null; })(),
      stopButton: !!document.querySelector('[data-dsh-cai-review-stop]'),
      continueButton: !!document.querySelector('[data-dsh-cai-review-continue]'),
      webToggle: (() => { const b = document.querySelector('[data-dsh-cai-web-toggle]'); return b ? b.getAttribute('aria-pressed') === 'true' : null; })(),
      buttons: Array.from(document.querySelectorAll('button')).map(b => (b.getAttribute('aria-label')||b.innerText||'').trim()).filter(Boolean).slice(0,80)
    })""")


def focus_composer(page):
    return page.evaluate("""() => {
      const seat = document.querySelector('[data-composer-seat]');
      const el = seat && seat.querySelector('[contenteditable="true"]');
      if (!el) return false;
      el.focus();
      return true;
    }""")


def set_composer(page, text):
    if not focus_composer(page):
        raise RuntimeError("composer not found")
    page.keyboard.press("Control+A")
    page.wait_for_timeout(60)
    page.keyboard.press("Backspace")
    page.wait_for_timeout(100)
    if text:
        page.keyboard.insert_text(text)
        page.wait_for_timeout(250)
    current = composer(page)
    if (current or "").strip() != (text or "").strip():
        log("set_composer fallback fill (got=%r)" % ((current or "")[:80],))
        page.locator('[data-composer-seat] [contenteditable="true"]').first.fill(text)
        page.wait_for_timeout(250)
        current = composer(page)
    return (current or "")


def click_sel(page, selector):
    return bool(page.evaluate("""(sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.click();
      return true;
    }""", selector))


def wait_for_flag(page, selector, timeout=12, step=200):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if page.evaluate("(sel) => !!document.querySelector(sel)", selector):
            return True
        page.wait_for_timeout(step)
    return False


def wait_review(page, op, timeout=120):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        st = state(page)
        last = st
        if st["review"] == op:
            if not st["reviewLoading"] and (st["reviewText"].strip() or st["reviewError"]):
                return st
        elif st["review"] is None:
            page.wait_for_timeout(350)
            continue
        page.wait_for_timeout(450)
    return last


def wait_idle(page, timeout=150):
    deadline = time.time() + timeout
    saw_stop = False
    while time.time() < deadline:
        stopping = page.evaluate("""() => !!Array.from(document.querySelectorAll('button')).find(b => /停止生成|停止回答|Stop generating|Stop/.test((b.getAttribute('aria-label') || b.innerText || '').trim()))""")
        if stopping:
            saw_stop = True
            page.wait_for_timeout(600)
            continue
        if saw_stop or not stopping:
            return True
    return False


def enter_session(page):
    page.goto(url, wait_until="domcontentloaded", timeout=30000)
    page.wait_for_timeout(3200)
    info["signedIn"] = "预览版说明" in body(page) or "Preview" in body(page) or "新会话" in body(page)
    # Dismiss the preview notice through the real button.
    clicked = page.evaluate("""() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => ['继续','Continue'].includes((x.innerText||'').trim()));
      if (b) { b.click(); return true; }
      return false;
    }""")
    info["noticeClosed"] = bool(clicked)
    page.wait_for_timeout(500)
    set_composer(page, "DOCK_PROBE")
    page.keyboard.press("Enter")
    ok_dock = wait_for_flag(page, "[data-dsh-cai-dock]", timeout=20, step=300)
    wait_idle(page, timeout=150)
    page.wait_for_timeout(400)
    return ok_dock


def open_settings(page):
    for combo in ("Control+Alt+Comma", "Control+Alt+,"):
        page.keyboard.press(combo)
        page.wait_for_timeout(600)
        if page.evaluate("() => !!document.querySelector('[data-dsh-cai-settings]') || Array.from(document.querySelectorAll('button,a,[role=tab],[role=menuitem]')).some(e => (e.innerText||'').trim() === 'Composer AI')"):
            break
    if not page.evaluate("() => !!document.querySelector('[data-dsh-cai-settings]')") and not page.evaluate("() => Array.from(document.querySelectorAll('button,a,[role=tab],[role=menuitem]')).some(e => (e.innerText||'').trim() === 'Composer AI')"):
        page.evaluate("""() => { const b=document.querySelector('button[aria-label="账号菜单"]'); if (b) b.click(); }""")
        page.wait_for_timeout(500)
        page.evaluate("""() => { const els=[...document.querySelectorAll('button,a,[role=menuitem],[role=tab]')]; const e=els.find(x => /^(设置|Settings)$/.test((x.innerText||'').trim())); if (e) e.click(); }""")
        page.wait_for_timeout(700)
    clicked_nav = page.evaluate("""() => { const els=[...document.querySelectorAll('button,a,[role=tab],[role=menuitem]')]; const e=els.find(x => (x.innerText||'').trim() === 'Composer AI'); if (e) { e.click(); return true; } return false; }""")
    page.wait_for_timeout(500)
    return bool(clicked_nav)


def host_prompts():
    home = os.environ.get("DSH_CAI_HOME")
    if not home:
        return None
    fp = pathlib.Path(home) / "composer-ai-prompts.json"
    if not fp.exists():
        return None
    try:
        return json.loads(fp.read_text(encoding="utf-8"))
    except Exception:
        return None


# Negative security check: an unauthenticated caller must not reach the plugin RPC channel.
try:
    base_url = url.split("?")[0].rstrip("/")
    envelope = json.dumps({"type": "client-request", "rpcId": "00000000-0000-4000-8000-000000000000", "method": "prompts/get", "payload": {}}).encode("utf-8")
    auth_req = urllib.request.Request(base_url + "/dsh-composer-ai/prompts/get", data=envelope, method="POST", headers={"content-type": "application/json"})
    try:
        auth_resp = urllib.request.urlopen(auth_req, timeout=8)
        auth_status = auth_resp.status
    except urllib.error.HTTPError as exc:
        auth_status = exc.code
    except Exception as exc:
        auth_status = 0
        info["authProbeError"] = str(exc)[:200]
    check("rpc-requires-auth", auth_status in (401, 403), "Unauthenticated POST to /dsh-composer-ai/prompts/get is refused", {"status": auth_status})
except Exception as exc:
    check("rpc-requires-auth", False, "Unauthenticated RPC probe failed to run", {"error": str(exc)[:200]})

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, args=["--no-proxy-server"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, ignore_https_errors=True)
    page = ctx.new_page()
    page.set_default_timeout(12000)
    page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)[:500]))
    page.on("console", lambda m: errors.append("console:" + m.text[:500]) if m.type == "error" else None)
    try:
        log("stage enter-session")
        ok_dock = enter_session(page)
        st = state(page)
        check("session-and-dock", ok_dock and st["dock"] and st["guard"], "real session created; composer dock mounted with guard", {"state": st, "bodyTail": body(page)[-500:]})
        if not ok_dock:
            raise RuntimeError("dock did not mount")
        dock_geom = page.evaluate("""() => {
          const rect = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
          const c = rect('[data-dsh-cai-action="continue"]');
          const w = rect('[data-dsh-cai-web-toggle]');
          const q = rect('[data-dsh-cai-quick-trigger]');
          const after = w || c;
          return { continueRect: c, webRect: w, quickRect: q, gapContinueToWeb: (c && w) ? w.left - c.right : null, gapWebToQuick: (after && q) ? q.left - after.right : null, spacer: !!document.querySelector('.dsh-cai-spacer') };
        }""")
        gaps = [dock_geom.get("gapContinueToWeb"), dock_geom.get("gapWebToQuick")]
        check("dock-controls-grouped", dock_geom["spacer"] is False and all(g is not None and -0.5 <= g <= 16 for g in gaps), "Polish/continue, optional web toggle and Quick Prompt remain adjacent in one group (each gap 0..16px)", dock_geom)
        geom_js = """() => {
          const ce = document.querySelector('[data-composer-seat] [contenteditable="true"]');
          let card = null;
          if (ce) {
            let el = ce;
            while (el && el !== document.body) {
              const cs = getComputedStyle(el);
              if (cs.maxWidth && cs.maxWidth !== 'none' && el.getBoundingClientRect().width > 0) { card = el; break; }
              el = el.parentElement;
            }
          }
          const dock = document.querySelector('[data-dsh-cai-dock]');
          const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: Math.round(b.left*10)/10, right: Math.round(b.right*10)/10, width: Math.round(b.width*10)/10 }; };
          return { viewport: { width: innerWidth, height: innerHeight }, dock: rect(dock), card: rect(card), cardClass: card ? String(card.className).slice(0, 80) : null };
        }"""
        near = page.evaluate(geom_js)
        ok_near = bool(near["dock"] and near["card"] and abs(near["dock"]["width"] - near["card"]["width"]) <= 1 and abs(near["dock"]["left"] - near["card"]["left"]) <= 1 and abs(near["dock"]["right"] - near["card"]["right"]) <= 1)
        check("dock-matches-composer-card", ok_near, "Dock outer width and left/right edges match the composer card at 1440px", near)
        page.set_viewport_size({"width": 2560, "height": 1200})
        page.wait_for_timeout(600)
        wide = page.evaluate(geom_js)
        ok_wide = bool(wide["dock"] and wide["card"] and abs(wide["dock"]["width"] - wide["card"]["width"]) <= 1 and abs(wide["dock"]["left"] - wide["card"]["left"]) <= 1 and abs(wide["dock"]["right"] - wide["card"]["right"]) <= 1 and wide["card"]["width"] >= 900)
        check("dock-matches-composer-wide", ok_wide, "At 2560px wide the dock stays 912px and centered with the composer card, not full-width", wide)
        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(600)
        ctx_capture = page.evaluate("() => window.__dshComposerAiInternals.collectSessionContext()")
        ctx_sid = page.evaluate("() => window.__dshComposerAiInternals.currentSessionId()")
        check("session-context-captured", "DOCK_PROBE" in (ctx_capture or "") and len(ctx_capture or "") <= 6000 and bool(ctx_sid), "recent session messages and the active session id are captured for generation", {"chars": len(ctx_capture or ""), "hasDockProbe": "DOCK_PROBE" in (ctx_capture or ""), "sessionId": ctx_sid})
        wt_state = state(page)
        check("web-auto-default-on", wt_state.get("webToggle") is True, "Web verification defaults to auto: only cold mixed alphanumeric terms trigger a lookup; ordinary prose skips it", {"webToggle": wt_state.get("webToggle")})
        page.screenshot(path=str(shots / "01-dock.png"), timeout=8000)

        # ---- shortcut injection with default prompts ----
        log("stage shortcut-default")
        set_composer(page, "")
        focus_composer(page)
        page.keyboard.press("Control+Digit1")
        page.wait_for_timeout(500)
        draft = composer(page)
        check("shortcut-ctrl1-default", "请把上面的内容压缩成不超过 5 条要点" in (draft or ""), "Ctrl+1 injects the first default prompt", {"draft": draft})
        set_composer(page, "")
        focus_composer(page)
        page.keyboard.press("Alt+Digit2")
        page.wait_for_timeout(450)
        alt_draft = composer(page)
        check("shortcut-alt2-fallback", "请从反方视角挑刺" in (alt_draft or ""), "Alt+2 also injects the second prompt as the web fallback", {"draft": alt_draft})
        set_composer(page, "")

        # ---- open popover, layout + click injection ----
        log("stage popover")
        click_sel(page, "[data-dsh-cai-quick-trigger]")
        ok_pop = wait_for_flag(page, "[data-dsh-cai-popover]", timeout=6, step=150)
        page.wait_for_timeout(350)
        pop_state = state(page)
        rect = page.evaluate("""() => { const p=document.querySelector('[data-dsh-cai-popover]'); if (!p) return null; const r=p.getBoundingClientRect(); return {left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height, vw:innerWidth, vh:innerHeight}; }""")
        check("popover-opens", ok_pop and pop_state["popoverRows"] == 4, "Clicking the dock trigger opens a four-row quick-prompt window", {"rows": pop_state["popoverRows"], "rect": rect})
        check("popover-in-viewport", bool(rect) and rect["left"] >= 0 and rect["top"] >= 0 and rect["right"] <= rect["vw"] + 0.5 and rect["bottom"] <= rect["vh"] + 0.5, "Quick-prompt window is clamped inside the viewport", rect)
        page.screenshot(path=str(shots / "02-quick-prompts.png"), timeout=8000)
        set_composer(page, "")
        click_sel(page, "[data-dsh-cai-prompt-row='1']")
        page.wait_for_timeout(550)
        draft = composer(page)
        check("popover-click-injects", "请从反方视角挑刺" in (draft or "") and not state(page)["popover"], "Clicking a prompt row injects it and closes the window", {"draft": draft})
        set_composer(page, "")

        # ---- in-session editor + save global ----
        log("stage session-editor")
        click_sel(page, "[data-dsh-cai-quick-trigger]")
        wait_for_flag(page, "[data-dsh-cai-popover]", timeout=5, step=150)
        page.wait_for_timeout(250)
        click_sel(page, "[data-dsh-cai-open-editor]")
        ok_ed = wait_for_flag(page, "[data-dsh-cai-editor]", timeout=5, step=150)
        page.wait_for_timeout(250)
        # Shortcut must not fire while the editor is focused.
        page.locator('[data-dsh-cai-title-input="0"]').click()
        before_title = page.locator('[data-dsh-cai-title-input="0"]').input_value()
        page.keyboard.press("Control+Digit1")
        page.wait_for_timeout(300)
        after_title = page.locator('[data-dsh-cai-title-input="0"]').input_value()
        check("shortcut-ignored-in-editor", before_title == after_title and (composer(page) or "").strip() == "", "Ctrl+1 is ignored inside the plugin editor and does not change the composer", {"before": before_title, "after": after_title, "draft": composer(page)})
        page.locator('[data-dsh-cai-title-input="0"]').fill("测试精简")
        page.locator('[data-dsh-cai-content-input="0"]').fill("E2E_ALPHA：请只回复收到。")
        page.wait_for_timeout(200)
        # Simulate another writer editing prompt 2 while this editor (base revision 0) edits prompt 1.
        external = {"version": 1, "revision": 5, "insertMode": "append", "prompts": [
            {"id": "builtin-summarize", "title": "精简总结", "content": "请把上面的内容压缩成不超过 5 条要点，只保留结论、依据和下一步。"},
            {"id": "builtin-challenge", "title": "外部修改的二号", "content": "请从反方视角挑刺：逐条指出隐含假设、漏洞、遗漏和可验证的反例，不要客套。"},
            {"id": "builtin-next-step", "title": "继续执行", "content": "请直接继续执行下一步；先给一句进度，再完成能做的工作并给出验证结果。"},
            {"id": "builtin-explain", "title": "通俗解释", "content": "请用通俗语言解释上面的内容：先给一句结论，再用一个生活类比，最后列关键限制。"}
        ]}
        (pathlib.Path(os.environ["DSH_CAI_HOME"]) / "composer-ai-prompts.json").write_text(json.dumps(external, ensure_ascii=False), encoding="utf-8")
        click_sel(page, "[data-dsh-cai-save]")
        deadline = time.time() + 10
        merge_seen = False
        while time.time() < deadline:
            if "已自动合并另一处的修改" in body(page):
                merge_seen = True
                break
            page.wait_for_timeout(200)
        page.wait_for_timeout(350)
        merge_kept = (page.locator('[data-dsh-cai-title-input="0"]').input_value() == "测试精简"
                      and page.locator('[data-dsh-cai-content-input="0"]').input_value().startswith("E2E_ALPHA")
                      and page.locator('[data-dsh-cai-title-input="1"]').input_value() == "外部修改的二号")
        check("concurrent-save-merge", merge_seen and merge_kept, "A stale save rebases local edits onto the latest store and keeps both sides' different-prompt changes", {"mergeSeen": merge_seen, "mergedLocalAndRemote": merge_kept})
        click_sel(page, "[data-dsh-cai-save]")
        deadline = time.time() + 10
        saved_msg = False
        while time.time() < deadline:
            if "已保存，全局生效" in body(page):
                saved_msg = True
                break
            page.wait_for_timeout(200)
        page.wait_for_timeout(350)
        stored = host_prompts()
        check("in-session-save-host", ok_ed and saved_msg and stored is not None and stored.get("revision") == 6 and len(stored.get("prompts", [])) == 4 and stored["prompts"][0]["title"] == "测试精简" and stored["prompts"][0]["content"].startswith("E2E_ALPHA") and stored["prompts"][1]["title"] == "外部修改的二号", "Saving the three-way merge writes revision 6 with local prompt 1 and remote prompt 2 edits", {"savedMsg": saved_msg, "stored": stored})
        page.screenshot(path=str(shots / "03-session-editor.png"), timeout=8000)
        click_sel(page, "[data-dsh-cai-editor-cancel]")
        page.wait_for_timeout(350)
        row_state = state(page)
        check("popover-list-reflects-save", any("测试精简" in r for r in row_state["promptRows"]), "Returning to the list shows the saved prompt title", {"rows": row_state["promptRows"]})
        click_sel(page, "[data-dsh-cai-pop-close]")
        page.wait_for_timeout(250)

        set_composer(page, "")
        focus_composer(page)
        page.keyboard.press("Control+Digit1")
        page.wait_for_timeout(450)
        draft = composer(page)
        check("shortcut-after-session-save", "E2E_ALPHA：请只回复收到。" in (draft or ""), "Ctrl+1 uses the prompt saved in the session editor", {"draft": draft})
        focus_composer(page)
        page.keyboard.press("End")
        page.keyboard.press("Control+Digit2")
        page.wait_for_timeout(450)
        draft2 = composer(page)
        check("append-shortcut-second", "E2E_ALPHA" in (draft2 or "") and "请从反方视角挑刺" in (draft2 or ""), "Ctrl+2 appends the next prompt to the existing draft in append mode", {"draft": draft2})
        set_composer(page, "")

        # ---- shortcut must not fire while a non-composer input has focus ----
        log("stage shortcut-focus-scope")
        opened_search = page.evaluate("""() => { const b=document.querySelector('button[aria-label="搜索会话"]'); if (!b) return false; b.click(); return true; }""")
        page.wait_for_timeout(350)
        outside_input = page.evaluate("""() => {
          const seat = document.querySelector('[data-composer-seat]');
          const inputs = Array.from(document.querySelectorAll('input, textarea')).filter(e => (!seat || !seat.contains(e)) && e.offsetParent !== null && !e.disabled);
          const el = inputs.find(e => /search/i.test((e.type||'') + ' ' + (e.placeholder||'') + ' ' + (e.getAttribute('aria-label')||''))) || inputs[0];
          if (!el) return null;
          el.focus();
          return {tag:el.tagName, type:el.type||'', placeholder:el.placeholder||'', aria:el.getAttribute('aria-label')||''};
        }""")
        page.wait_for_timeout(150)
        page.keyboard.press("Control+Digit2")
        page.wait_for_timeout(450)
        scope_draft = composer(page) or ""
        check("shortcut-ignored-outside-composer", bool(outside_input) and scope_draft.strip() == "", "Ctrl+2 is ignored while focus is in a non-composer input", {"searchOpened": opened_search, "outsideInput": outside_input, "draft": scope_draft})
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        set_composer(page, "")

        # ---- Settings section ----
        log("stage settings")
        opened = open_settings(page)
        settings_ready = wait_for_flag(page, "[data-dsh-cai-settings]", timeout=6, step=150) if opened else False
        if not settings_ready:
            info["settingsOpenFailed"] = {"buttons": state(page)["buttons"], "dialogs": state(page)["dialogs"], "bodyTail": body(page)[-1200:]}
        check("settings-section-opens", opened and settings_ready, "Settings opens the Composer AI plugin page", {"opened": opened, "settings": settings_ready})
        if settings_ready:
            page.wait_for_timeout(300)
            page.locator('[data-dsh-cai-title-input="0"]').fill("设置页 Prompt")
            page.locator('[data-dsh-cai-content-input="0"]').fill("SETTINGS_ALPHA：请只回复收到。")
            page.wait_for_timeout(200)
            click_sel(page, "[data-dsh-cai-save]")
            deadline = time.time() + 10
            saved2 = False
            while time.time() < deadline:
                if "已保存，全局生效" in body(page):
                    saved2 = True
                    break
                page.wait_for_timeout(200)
            page.wait_for_timeout(300)
            stored2 = host_prompts()
            check("settings-save-host", saved2 and stored2 is not None and stored2.get("revision") == 7 and stored2["prompts"][0]["title"] == "设置页 Prompt" and stored2["prompts"][0]["content"].startswith("SETTINGS_ALPHA"), "Plugin settings save revision 7 to the same global store", {"saved": saved2, "stored": stored2})
            page.screenshot(path=str(shots / "04-settings.png"), timeout=8000)
            closed_ok = False
            for attempt in range(4):
                if not page.evaluate("() => !!document.querySelector('[data-dsh-cai-settings]')"):
                    closed_ok = True
                    break
                if attempt == 0:
                    page.keyboard.press("Escape")
                else:
                    page.evaluate("""() => {
                      const panel = document.querySelector('[data-dsh-cai-settings]');
                      let root = panel;
                      while (root && root !== document.body) { if (root.getAttribute('role') === 'dialog') break; root = root.parentElement; }
                      const scope = root || document;
                      const b = [...scope.querySelectorAll('button')].find(x => /关闭设置|Close settings|^关闭$|^Close$/i.test((x.getAttribute('aria-label')||x.innerText||'').trim()));
                      if (b) b.click();
                    }""")
                page.wait_for_timeout(400)
            info["settingsClosed"] = closed_ok
            check("settings-closes", closed_ok, "Settings dialog closes after saving so the composer is interactive again", {"closed": closed_ok, "dialogs": state(page)["dialogs"]})
            if not closed_ok:
                raise RuntimeError("settings dialog did not close; aborting before composer steps")
        set_composer(page, "")
        focus_composer(page)
        page.keyboard.press("Control+Digit1")
        page.wait_for_timeout(450)
        draft = composer(page)
        check("shortcut-after-settings-save", "SETTINGS_ALPHA：请只回复收到。" in (draft or ""), "Ctrl+1 uses the prompt saved on the plugin settings page", {"draft": draft})

        # ---- same-prompt conflict blocks blind overwrite; load latest clears the block and allows a new save ----
        log("stage merge-blocked")
        click_sel(page, "[data-dsh-cai-quick-trigger]")
        wait_for_flag(page, "[data-dsh-cai-popover]", timeout=5, step=150)
        page.wait_for_timeout(250)
        click_sel(page, "[data-dsh-cai-open-editor]")
        wait_for_flag(page, "[data-dsh-cai-editor]", timeout=5, step=150)
        page.wait_for_timeout(250)
        page.locator('[data-dsh-cai-title-input="0"]').fill("本地冲突版")
        page.wait_for_timeout(150)
        ext_conflict = host_prompts()
        ext_conflict["revision"] = 20
        ext_conflict["prompts"][0]["title"] = "远端冲突版"
        ext_conflict["prompts"][0]["content"] = "REMOTE_CONFLICT"
        (pathlib.Path(os.environ["DSH_CAI_HOME"]) / "composer-ai-prompts.json").write_text(json.dumps(ext_conflict, ensure_ascii=False), encoding="utf-8")
        click_sel(page, "[data-dsh-cai-save]")
        deadline = time.time() + 10
        blocked_seen = False
        while time.time() < deadline:
            if "无法自动合并" in body(page):
                blocked_seen = True
                break
            page.wait_for_timeout(200)
        blocked_state = page.evaluate("""() => ({ saveDisabled: !!document.querySelector('[data-dsh-cai-save]')?.disabled, title: document.querySelector('[data-dsh-cai-title-input="0"]')?.value || '', reset: !!document.querySelector('[data-dsh-cai-editor-reset]') })""")
        check("merge-conflict-blocks-save", blocked_seen and blocked_state["saveDisabled"] and blocked_state["title"] == "本地冲突版" and blocked_state["reset"], "Same-prompt delete/edit divergence blocks another save and offers a load-latest action", {"blockedSeen": blocked_seen, "state": blocked_state})
        click_sel(page, "[data-dsh-cai-editor-reset]")
        page.wait_for_timeout(450)
        reload_state = page.evaluate("""() => ({ saveDisabled: !!document.querySelector('[data-dsh-cai-save]')?.disabled, title: document.querySelector('[data-dsh-cai-title-input="0"]')?.value || '', content: document.querySelector('[data-dsh-cai-content-input="0"]')?.value || '' })""")
        check("merge-load-latest-clears-block", not reload_state["saveDisabled"] and reload_state["title"] == "远端冲突版" and reload_state["content"] == "REMOTE_CONFLICT", "Load latest refreshes base/state, clears mergeBlocked, and re-enables save", reload_state)
        page.locator('[data-dsh-cai-title-input="0"]').fill("设置页 Prompt")
        page.wait_for_timeout(150)
        click_sel(page, "[data-dsh-cai-save]")
        deadline = time.time() + 10
        saved3 = False
        stored3 = None
        while time.time() < deadline:
            stored3 = host_prompts()
            if stored3 is not None and stored3.get("revision") == 21 and stored3["prompts"][0]["title"] == "设置页 Prompt":
                saved3 = True
                break
            page.wait_for_timeout(200)
        check("merge-manual-retry-saves", saved3 and stored3 is not None and stored3.get("revision") == 21 and stored3["prompts"][0]["title"] == "设置页 Prompt", "After loading latest, a fresh edit can be saved without resurrecting the abandoned conflict", {"saved": saved3, "stored": stored3})
        click_sel(page, "[data-dsh-cai-editor-cancel]")
        page.wait_for_timeout(300)
        click_sel(page, "[data-dsh-cai-pop-close]")
        page.wait_for_timeout(250)
        set_composer(page, "")

        # ---- AI polish: real model, editable float, apply ----
        log("stage polish")
        set_composer(page, "")
        original = "这个功能我觉得是很有用，它可以帮我们写东西的时候更加快，而且还能让文字看起来更加专业。"
        set_composer(page, original)
        before_msgs = state(page)["userMessages"]
        click_sel(page, '[data-dsh-cai-action="polish"]')
        ok_review = wait_for_flag(page, "[data-dsh-cai-review]", timeout=6, step=150)
        page.wait_for_timeout(200)
        during = state(page)
        check("polish-float-opens", ok_review and during["review"] == "polish", "Clicking 润色 opens a floating review box", {"review": during["review"]})
        result = wait_review(page, "polish", timeout=120)
        draft_after = composer(page)
        check("polish-result-arrived", bool(result and result["reviewText"].strip()) and not (result or {}).get("reviewError"), "Real model returns non-empty polish text", {"resultTail": (result or {}).get("reviewText", "")[-220:], "error": (result or {}).get("reviewError", "")})
        check("polish-draft-untouched-while-reviewing", draft_after == original, "Review panel never writes into the draft by itself", {"draftAfter": draft_after})
        rect = page.evaluate("""() => { const p=document.querySelector('[data-dsh-cai-review]'); if (!p) return null; const r=p.getBoundingClientRect(); return {left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height, vw:innerWidth, vh:innerHeight}; }""")
        check("review-in-viewport", bool(rect) and rect["left"] >= 0 and rect["top"] >= 0 and rect["right"] <= rect["vw"] + 0.5 and rect["bottom"] <= rect["vh"] + 0.5, "Floating review box is clamped inside the viewport", rect)
        page.screenshot(path=str(shots / "05-polish-review.png"), timeout=8000)
        html_probe = '<img src=x onerror="window.__dshCaiXss=1">'
        page.locator('[data-dsh-cai-review-text]').fill(html_probe)
        page.wait_for_timeout(350)
        html_state = page.evaluate("""() => ({ value: (document.querySelector('[data-dsh-cai-review-text]') || {}).value || '', xss: window.__dshCaiXss === 1, imgs: document.querySelectorAll('[data-dsh-cai-review] img').length })""")
        check("review-html-rendered-as-text", html_state["value"] == html_probe and not html_state["xss"] and html_state["imgs"] == 0, "HTML in an LLM review result stays plain text and executes nothing", html_state)
        edited_polish = "人工审阅后的润色结果：这个功能很实用，能让写作更快、表达更专业。"
        page.locator('[data-dsh-cai-review-text]').fill(edited_polish)
        page.wait_for_timeout(200)
        click_sel(page, "[data-dsh-cai-review-apply]")
        page.wait_for_timeout(550)
        applied = composer(page)
        after_msgs = state(page)["userMessages"]
        check("polish-apply-edited-result", applied == edited_polish and state(page)["review"] is None, "Applying the edited polish result replaces the draft", {"applied": applied})
        check("apply-does-not-send-message", after_msgs == before_msgs, "Applying a review result does not submit/send the message", {"before": before_msgs, "after": after_msgs})
        page.screenshot(path=str(shots / "06-after-apply.png"), timeout=8000)

        # ---- AI continue: real model, apply ----
        log("stage continue")
        base = "夜里，雨下得很大，"
        set_composer(page, base)
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=6, step=150)
        result_c = wait_review(page, "continue", timeout=120)
        check("continue-result-arrived", bool(result_c and result_c["reviewText"].strip()) and not (result_c or {}).get("reviewError"), "Real model returns non-empty continuation text", {"resultTail": (result_c or {}).get("reviewText", "")[-220:]})
        usage_c = (result_c or {}).get("usage")
        check("continue-usage-reported", bool(usage_c and usage_c.get("output", 0) > 0 and "tokens" in usage_c.get("text", "")), "Completed continuation shows model token usage (output + total)", {"usage": usage_c})
        check("continue-plain-prose-skips-web", state(page)["web"] is None, "Ordinary prose continuation skips web search under default auto mode", {"web": state(page)["web"]})
        check("continue-draft-untouched", composer(page) == base, "Draft stays unchanged while the continuation is under review", {"draft": composer(page)})
        page.locator('[data-dsh-cai-review-text]').fill("屋里传来一阵急促的脚步声。")
        page.wait_for_timeout(200)
        click_sel(page, "[data-dsh-cai-review-apply]")
        page.wait_for_timeout(550)
        applied_continue = composer(page)
        check("continue-apply-joins-naturally", applied_continue == base + "屋里传来一阵急促的脚步声。", "Applying continuation joins it to the end of the Chinese draft without a stray space or newline", {"applied": applied_continue})
        set_composer(page, "")

        # ---- true streaming, stop, edit, continue from edited result, token usage ----
        log("stage stream-stop-continue")
        stream_base = "海风吹过空无一人的码头，"
        set_composer(page, stream_base)
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=100)
        partial = None
        stream_deadline = time.time() + 100
        while time.time() < stream_deadline:
            st = state(page)
            if st["review"] == "continue" and st["reviewLoading"] and st["reviewText"].strip():
                partial = st
                break
            if st["review"] == "continue" and not st["reviewLoading"] and st["reviewText"].strip():
                break
            page.wait_for_timeout(60)
        check("continue-stream-visible-before-done", bool(partial and partial["reviewLoading"] and partial["reviewText"].strip() and partial.get("stopButton") and partial.get("reviewReadOnly")), "Continuation text is visible while the job is still running (before completion) with a Stop button", {"chars": len((partial or {}).get("reviewText", "")), "head": ((partial or {}).get("reviewText", ""))[:90], "loading": (partial or {}).get("reviewLoading"), "stopButton": (partial or {}).get("stopButton")})
        if partial:
            click_sel(page, "[data-dsh-cai-review-stop]")
            page.wait_for_timeout(500)
            stopped = state(page)
            kept = stopped["reviewText"]
            check("continue-stop-keeps-partial", stopped["review"] == "continue" and not stopped["reviewLoading"] and stopped["reviewStopped"] and bool(kept.strip()) and not stopped["reviewReadOnly"] and stopped.get("continueButton") and not (stopped.get("reviewError") or "").strip(), "Stop aborts the job but keeps editable partial text and offers Continue writing", {"chars": len(kept), "stopped": stopped["reviewStopped"], "readOnly": stopped["reviewReadOnly"]})
            edited_stream = kept + "【人工补充：灯塔亮了。】"
            page.locator("[data-dsh-cai-review-text]").fill(edited_stream)
            page.wait_for_timeout(250)
            click_sel(page, "[data-dsh-cai-review-continue]")
            page.wait_for_timeout(250)
            result_after_edit = wait_review(page, "continue", timeout=160)
            final_edit_text = (result_after_edit or {}).get("reviewText", "")
            check("continue-after-edit-continues", bool(result_after_edit) and not (result_after_edit or {}).get("reviewError") and final_edit_text.startswith(edited_stream) and len(final_edit_text.strip()) > len(edited_stream.strip()), "After editing stopped text, Continue writing keeps the edited prefix and appends new text", {"editedChars": len(edited_stream), "finalChars": len(final_edit_text), "tail": final_edit_text[-140:]})
            usage_after_edit = (result_after_edit or {}).get("usage")
            check("continue-after-edit-usage-reported", bool(usage_after_edit and usage_after_edit.get("output", 0) > 0 and "tokens" in usage_after_edit.get("text", "")), "The continuation after edit reports its own model token usage", {"usage": usage_after_edit})
            click_sel(page, "[data-dsh-cai-review-discard]")
            page.wait_for_timeout(350)
        else:
            check("continue-stop-keeps-partial", False, "No streaming partial text was observed before completion; stop/edit flow could not run", {"deadline": 100})
            check("continue-after-edit-continues", False, "No streaming partial text was observed; edit-continue flow could not run")
            check("continue-after-edit-usage-reported", False, "No streaming partial text was observed; edit-continue usage could not be checked")
            if page.locator('[data-dsh-cai-review-discard]').count():
                click_sel(page, "[data-dsh-cai-review-discard]")
                page.wait_for_timeout(300)
        set_composer(page, "")

        # ---- user's real regression: '你好deepseek' must continue as text, not answer as an assistant ----
        log("stage continue-greeting")
        set_composer(page, "你好deepseek")
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=6, step=150)
        result_g = wait_review(page, "continue", timeout=120)
        greeting = (result_g or {}).get("reviewText", "")
        bad_phrases = ["我是写作助手", "很高兴见到你", "有什么需要我帮忙", "有什么可以帮你"]
        assistant_like = any(p in greeting for p in bad_phrases)
        check("continue-does-not-reply-as-assistant", bool(result_g) and bool(greeting.strip()) and not assistant_like and not (result_g or {}).get("reviewError"), "Continue on '你好deepseek' gives continuation text, not an assistant self-introduction", {"textHead": greeting[:140]})
        click_sel(page, "[data-dsh-cai-review-discard]")
        page.wait_for_timeout(350)
        set_composer(page, "")

        # ---- discard while generating ----
        log("stage discard")
        discard_base = "这段文字只是用来测试丢弃操作，不会被修改。"
        set_composer(page, discard_base)
        click_sel(page, '[data-dsh-cai-action="polish"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=5, step=120)
        page.wait_for_timeout(120)
        click_sel(page, "[data-dsh-cai-review-discard]")
        page.wait_for_timeout(350)
        gone = state(page)["review"] is None
        page.wait_for_timeout(1400)
        still = state(page)["review"] is None and composer(page) == discard_base
        check("discard-closes-and-aborts", gone and still, "Discard closes the float during generation and leaves the draft unchanged", {"closed": gone, "stillClosedAndSameDraft": still})

        # ---- apply after the composer is edited during review: direct replace, no conflict block ----
        log("stage direct-apply-after-draft-edit")
        direct_base = "请把这句话改得更清楚：这个东西不太好用。"
        set_composer(page, direct_base)
        click_sel(page, '[data-dsh-cai-action="polish"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=6, step=150)
        result_x = wait_review(page, "polish", timeout=120)
        check("draft-change-review-has-result", bool(result_x and result_x["reviewText"].strip()), "Real polish returns text for the draft-edit apply test", {"tail": (result_x or {}).get("reviewText", "")[-160:]})
        if result_x and result_x["review"] == "polish":
            # User edits the composer while the review is open.
            focus_composer(page)
            page.keyboard.press("End")
            page.keyboard.insert_text("（我改过）")
            page.wait_for_timeout(350)
            edited_draft = composer(page)
            expected_polish = result_x["reviewText"]
            click_sel(page, "[data-dsh-cai-review-apply]")
            page.wait_for_timeout(550)
            st_after = state(page)
            applied_now = composer(page)
            check("draft-change-applies-anyway", st_after["review"] is None and applied_now == expected_polish and "草稿在你审阅时已变化" not in body(page), "Apply directly replaces the latest draft with the polished result after the composer was edited during review; the float closes", {"editedDraft": edited_draft, "applied": applied_now, "review": st_after["review"]})
            page.screenshot(path=str(shots / "07-draft-change-applied.png"), timeout=8000)

        # ---- no 2dhd context, default web off: writing must help write, not lecture about ambiguity ----
        log("stage continue-no-context-no-lecture")
        ctx_before = page.evaluate("() => window.__dshComposerAiInternals.collectSessionContext()")
        set_composer(page, "2dHD是一种")
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=150)
        result_noctx = wait_review(page, "continue", timeout=120)
        noctx_text = (result_noctx or {}).get("reviewText", "")
        noctx_state = state(page)
        lecture_phrases = ["不同圈子", "各有所指", "抢先下定义", "读者以为", "稳妥的做法", "不依赖这个词", "视为歧义", "得先确认", "指的是哪一个", "别急着", "光看见这四个字符", "随文档", "准确含义", "单凭缩写", "谨慎承接", "结合该材料", "语境里"]
        lectured = any(p in noctx_text for p in lecture_phrases)
        game_ok_nc = any(w in noctx_text for w in ["游戏", "HD-2D", "hd-2d", "美术", "旅人", "RPG", "八方旅人", "歧路旅人"])
        protein_nc = any(w in noctx_text.lower() for w in ["haloalkane", "dehalogenase", "蛋白", "酶", "结构生物学"])
        web_ok_nc = bool(noctx_state["web"] and noctx_state["web"]["ok"] and noctx_state["web"]["items"] >= 1)
        ctx_before_lower = (ctx_before or "").lower()
        ctx_has_2dhd = "2dhd" in ctx_before_lower
        check("continue-no-context-writes-not-lectures", bool(result_noctx) and bool(noctx_text.strip()) and not (result_noctx or {}).get("reviewError") and not lectured and game_ok_nc and not protein_nc and web_ok_nc, "With no 2dhd draft context, auto term lookup finds game-art sources and writes game art; no ambiguity lecture", {"textHead": noctx_text[:260], "lectured": lectured, "web": noctx_state["web"], "contextChars": len(ctx_before or ""), "ctxHas2dhd": ctx_has_2dhd, "contextHead": (ctx_before or "")[:320], "reviewError": (result_noctx or {}).get("reviewError", "")})
        if page.locator('[data-dsh-cai-review-discard]').count():
            click_sel(page, '[data-dsh-cai-review-discard]')
            page.wait_for_timeout(350)
        set_composer(page, "")

        # ---- session context only (web still off): 2dhd in game art ----
        log("stage web-context-2dhd")
        set_composer(page, "补充一下：2dhd是一种游戏美术风格。")
        page.keyboard.press("Enter")
        page.wait_for_timeout(900)
        wait_idle(page, timeout=150)
        page.wait_for_timeout(700)
        ctx_seed = page.evaluate("() => window.__dshComposerAiInternals.collectSessionContext()")
        ctx_seed_lower = (ctx_seed or "").lower()
        ctx_seed_ok = "2dhd" in ctx_seed_lower and any(w in (ctx_seed or "") for w in ["游戏", "美术", "HD-2D", "HD‑2D", "像素"])
        check("session-context-seeded", ctx_seed_ok, "captured session context includes a 2dhd game-art reference (seed or its acknowledgement)", {"chars": len(ctx_seed or ""), "head": (ctx_seed or "")[:220]})
        click_sel(page, '[data-dsh-cai-web-toggle]')
        page.wait_for_timeout(200)
        set_composer(page, "2dhd是一种")
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=150)
        result_ctx = wait_review(page, "continue", timeout=120)
        ctx_text = (result_ctx or {}).get("reviewText", "")
        ctx_state = state(page)
        ctx_wrong = any(word in ctx_text.lower() for word in ["haloalkane", "dehalogenase", "蛋白", "酶", "结构生物学"])
        ctx_right = any(word in ctx_text for word in ["游戏", "HD-2D", "hd-2d", "美术", "旅人", "RPG"])
        ctx_lectured = any(p in ctx_text for p in lecture_phrases)
        check("continue-context-only-2dhd", bool(result_ctx) and bool(ctx_text.strip()) and not (result_ctx or {}).get("reviewError") and ctx_right and not ctx_wrong and not ctx_lectured and ctx_state["web"] is None, "With the session context and web still off, 2dhd continues as game art without any search call", {"textHead": ctx_text[:220], "web": ctx_state["web"], "contextChars": len(ctx_seed or "")})
        if page.locator('[data-dsh-cai-review-discard]').count():
            click_sel(page, '[data-dsh-cai-review-discard]')
            page.wait_for_timeout(350)

        # ---- optional web toggle on: focused sources, still game art, no ambiguity lecture ----
        click_sel(page, '[data-dsh-cai-web-toggle]')
        page.wait_for_timeout(250)
        web_on_state = state(page)
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=150)
        result_web = wait_review(page, "continue", timeout=160)
        web_text = (result_web or {}).get("reviewText", "")
        web_state = state(page)["web"]
        wrong_domain = any(word in web_text.lower() for word in ["haloalkane", "dehalogenase", "蛋白", "酶", "结构生物学"])
        right_domain = any(word in web_text for word in ["游戏", "HD-2D", "hd-2d", "美术", "旅人", "RPG"])
        hedged = any(p in web_text for p in lecture_phrases)
        web_ok = bool(web_state and web_state["ok"] and web_state["items"] >= 1)
        check("continue-web-grounded-2dhd", web_on_state.get("webToggle") is True and bool(result_web) and bool(web_text.strip()) and right_domain and not wrong_domain and not hedged and web_ok, "With web verification back in auto mode, '2dhd是一种' continues as game-art style with focused sources shown, not PDB protein", {"textHead": web_text[:220], "web": web_state, "contextChars": len(ctx_seed or ""), "webToggle": web_on_state.get("webToggle")})
        if page.locator('[data-dsh-cai-review-discard]').count():
            click_sel(page, '[data-dsh-cai-review-discard]')
            page.wait_for_timeout(400)
        # ---- meta complaint in chat must not poison context; GTA and 2hHD-with-context must write ----
        log("stage meta-context-contamination")
        meta_msg = "GTA 和 2hHD 这种缩写总是被模型写成“语境不唯一，可能是金融代号或仓库目录名，读者得自己判断”。别再说教了，直接顺着作者的稿子写。"
        set_composer(page, meta_msg)
        page.keyboard.press("Enter")
        page.wait_for_timeout(900)
        wait_idle(page, timeout=120)
        page.wait_for_timeout(700)
        ctx_gta = page.evaluate("() => window.__dshComposerAiInternals.collectSessionContext('GTA 是一种')")
        meta_ctx_words = ["缩写", "不唯一", "读者", "写作者", "金融", "代号", "说教"]
        ctx_is_clean = not any(w in (ctx_gta or "") for w in meta_ctx_words) and "GTA" not in (ctx_gta or "")
        check("meta-chat-not-fed-to-continuation-context", ctx_is_clean, "Meta complaints and assistant analysis are excluded; only short user domain hints remain in context", {"contextChars": len(ctx_gta or ""), "head": (ctx_gta or "")[:200]})
        set_composer(page, "GTA 是一种")
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=150)
        result_gta = wait_review(page, "continue", timeout=120)
        gta_text = (result_gta or {}).get("reviewText", "")
        gta_web = state(page)["web"]
        gta_lecture = any(w in gta_text for w in ["金融", "贸易协定", "代号", "读者", "写作者", "缩写", "歧义", "不唯一", "各有所指", "网格", "多义"])
        gta_game = any(w in gta_text for w in ["侠盗猎车手", "Grand Theft Auto", "洛圣都", "Rockstar", "R星", "开放世界", "犯罪", "游戏"])
        check("continue-gta-writes-not-lectures", bool(result_gta) and bool(gta_text.strip()) and not (result_gta or {}).get("reviewError") and gta_game and not gta_lecture and gta_web is None, "After the meta complaint is in chat, 'GTA 是一种' still writes as the game series instead of lecturing about ambiguity", {"textHead": gta_text[:240], "lectured": gta_lecture, "web": gta_web, "contextChars": len(ctx_gta or "")})
        if page.locator('[data-dsh-cai-review-discard]').count():
            click_sel(page, '[data-dsh-cai-review-discard]')
            page.wait_for_timeout(350)
        set_composer(page, "")
        hhd_draft = "2hHD 是一种把像素美术与现代光影、景深、粒子效果叠在一起的视觉风格，"
        set_composer(page, hhd_draft)
        click_sel(page, '[data-dsh-cai-action="continue"]')
        wait_for_flag(page, "[data-dsh-cai-review]", timeout=8, step=150)
        result_hhd = wait_review(page, "continue", timeout=120)
        hhd_text = (result_hhd or {}).get("reviewText", "")
        hhd_web = state(page)["web"]
        hhd_lecture = any(w in hhd_text for w in ["金融", "贸易协定", "代号", "读者", "写作者", "缩写", "歧义", "不唯一", "各有所指", "多义", "说教"])
        check("continue-2hhd-with-context-skips-web-and-writes", bool(result_hhd) and bool(hhd_text.strip()) and not (result_hhd or {}).get("reviewError") and not hhd_lecture and hhd_web is None, "When the draft already carries its pixel/lighting domain, '2hHD 是一种…' does not web-search (avoiding the PDB 2HHD mismatch) and just keeps writing", {"textHead": hhd_text[:240], "web": hhd_web, "lectured": hhd_lecture})
        if page.locator('[data-dsh-cai-review-discard]').count():
            click_sel(page, '[data-dsh-cai-review-discard]')
            page.wait_for_timeout(350)
        set_composer(page, "")

        info["finalState"] = state(page)
        info["finalBodyTail"] = body(page)[-700:]
        info["hostStore"] = host_prompts()
    except Exception:
        info["fatal"] = traceback.format_exc()[-3000:]
        log("FATAL " + traceback.format_exc()[-2000:])
        try:
            page.screenshot(path=str(shots / "99-fatal.png"), timeout=5000)
        except Exception:
            pass
    finally:
        info["errors"] = errors
        try:
            browser.close()
        except Exception:
            pass

ok = bool(checks) and all(c["status"] == "pass" for c in checks) and not info.get("fatal")
report = {"ok": ok, "checks": checks, "info": info}
log("RESULT ok=" + str(ok) + " checks=" + str(len(checks)))
print("RESULT_JSON=" + json.dumps(report, ensure_ascii=False))
sys.exit(0 if ok else 1)
