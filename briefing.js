/* 일일 브리핑: 원본은 GitHub(data/daily-briefing.json), 관리자 수정본은 Apps Script에 보관하고 우선 표시합니다.
   3단 구성: 핵심 요약(상단) / 시장정보(좌하) / 사업정보(우하). 관리자 모드에서 직접 편집·AI 수정 요청 가능. */
(function () {
  const SECS = [
    ["summary", "핵심 요약", "bf-sum"],
    ["market", "시장정보 · 정책·세제·금융", "bf-market"],
    ["business", "사업정보 · 공급·공모·마감", "bf-biz"],
  ];
  let data = null, edit = null, rules = [], sec = null, editing = false, busy = false;
  const SB = () => window.SB || {};
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const hm = ts => String(ts || "").slice(11, 16);

  function renderMd(el, md) {
    if (window.marked && window.DOMPurify) {
      el.innerHTML = DOMPurify.sanitize(marked.parse(md));
      el.querySelectorAll("a").forEach(a => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    } else { el.classList.remove("md"); el.textContent = md; }
  }
  // 생성기가 나눠 준 summary/market/business 우선, 없으면 본문 ## 제목으로 분리(이전 형식 호환)
  function splitSections(d) {
    if (d.summary || d.market || d.business) return { summary: d.summary || "", market: d.market || "", business: d.business || "" };
    const out = { summary: "", market: "", business: "" };
    const parts = d.content.split(/^##\s+(.+)$/m);
    for (let i = 1; i < parts.length; i += 2) {
      const t = parts[i], x = parts[i + 1] || "";
      const k = /핵심|요약|이슈/.test(t) ? "summary" : /공급|매각|공모|사업|마감|입찰|택지|부지|일정/.test(t) ? "business" : "market";
      out[k] += `### ${t.replace(/^\d+\.\s*/, "")}\n${x}\n`;
    }
    if (!out.summary && !out.market && !out.business) out.summary = d.content;
    return out;
  }
  // 관리자 수정본은 같은 날짜이고, 자동 생성본보다 나중에 고친 경우에만 우선(브리핑을 다시 생성하면 새 생성본이 보임)
  const edited = () => {
    if (!edit || !data || edit.date !== data.date) return false;
    const e = Date.parse(String(edit.editedAt || "") + "+09:00"), g = Date.parse(data.generated_at || "");
    return isNaN(e) || isNaN(g) || e >= g;
  };
  const current = () => edited() ? { summary: edit.summary, market: edit.market, business: edit.business } : splitSections(data);

  function header() {
    const header = mk("div", "briefing-header");
    const left = mk("div", "briefing-title");
    left.append(mk("h2", null, data.title || "부동산 개발사업 Daily Briefing"));
    // 자동 생성 상태: 마지막 생성이 26시간 안이면 가동중(매일 08:30 KST 생성)
    const gen = Date.parse(data.generated_at || "");
    const fresh = !isNaN(gen) && Date.now() - gen < 26 * 3600e3;
    const live = mk("span", "auto-pill" + (fresh ? "" : " err"));
    live.append(mk("span", "pulse"), document.createTextNode(fresh ? "실시간 모니터링 가동중" : "자동 생성 지연 · 확인 필요"));
    live.title = "GitHub에서 매일 08:30 자동으로 웹 검색 후 브리핑을 생성합니다";
    left.append(live);
    if (edited()) { const t = mk("span", "bf-edited", `관리자 수정 ${hm(edit.editedAt)}`); t.title = "관리자가 직접 편집하거나 AI 수정 요청으로 고친 내용입니다"; left.append(t); }
    const right = mk("div", "bf-head-right");
    const src = data.engine === "claude+openai" ? " · Claude+GPT 교차 수집" : data.engine === "openai" ? " · GPT 수집" : data.engine ? " · Claude 수집" : "";
    right.append(mk("span", "muted small", `기준일: ${data.date || "미확인"} · 매일 08:30 자동 생성${src}`));
    const eb = mk("button", "ghost admin-only bf-btn", editing ? "편집 취소" : "직접 편집");
    eb.onclick = () => { editing = !editing; render(); };
    right.append(eb);
    if (edited()) {
      const rb = mk("button", "ghost admin-only bf-btn", "원본으로");
      rb.onclick = async () => {
        if (!rb.classList.contains("arm")) { rb.classList.add("arm"); rb.textContent = "정말 되돌릴까요?"; setTimeout(() => { rb.classList.remove("arm"); rb.textContent = "원본으로"; }, 4000); return; }
        try { await SB().adminCall({ action: "briefReset", date: data.date }); edit = null; editing = false; render(); SB().toast("자동 생성 원본으로 되돌렸습니다."); }
        catch (e) { SB().toast("실패: " + e.message); }
      };
      right.append(rb);
    }
    header.append(left, right);
    return header;
  }

  function grid() {
    const panes = {};
    SECS.forEach(([k, label, cls]) => {
      const box = mk("section", "bf-panel " + cls);
      box.append(mk("h3", "bf-label", label));
      if (editing) {
        const ta = mk("textarea", "bf-edit"); ta.value = sec[k] || ""; ta.dataset.k = k; ta.spellcheck = false;
        box.append(ta);
      } else {
        const body = mk("div", "briefing-body md"); renderMd(body, sec[k] || "특이사항 없음"); box.append(body);
      }
      panes[k] = box;
    });
    const g = mk("div", "bf-grid"), cols = mk("div", "bf-cols");
    cols.append(panes.market, panes.business);
    g.append(panes.summary, cols);
    if (editing) {
      const bar = mk("div", "bf-editbar");
      const save = mk("button", "primary", "저장하고 바로 반영");
      save.onclick = async () => {
        const vals = {}; g.querySelectorAll("textarea.bf-edit").forEach(t => vals[t.dataset.k] = t.value);
        save.disabled = true; save.textContent = "저장 중…";
        try { edit = (await SB().adminCall(Object.assign({ action: "briefSave", date: data.date }, vals))).edit; editing = false; render(); SB().toast("저장했습니다. 모든 사용자에게 바로 보입니다."); }
        catch (e) { SB().toast("저장 실패: " + e.message); save.disabled = false; save.textContent = "저장하고 바로 반영"; }
      };
      bar.append(mk("span", "muted small", "마크다운으로 편집합니다. ### 소제목, - 불릿, **굵게**"), save);
      g.append(bar);
    }
    return g;
  }

  function chatBox() {
    const box = mk("div", "card-sub admin-only bf-chat");
    box.append(mk("h3", "bf-label", "AI에게 수정 요청 (관리자)"));
    const logEl = mk("div", "bf-log");
    const log = edited() ? (edit.log || []) : [];
    if (!log.length) logEl.append(mk("div", "muted small", "예) \"핵심 요약을 3건으로 줄여줘\", \"DMC 부지 건은 사업정보 맨 위로\", \"데이터센터 관련은 빼줘\""));
    log.forEach(l => {
      const q = mk("div", "bf-msg me"); q.append(mk("span", "bf-ts", hm(l.ts)), document.createTextNode(l.kind === "edit" ? "직접 편집" : l.text));
      if (l.persist) q.append(mk("span", "bf-keep", "상시 적용"));
      logEl.append(q);
      if (l.reply) logEl.append(mk("div", "bf-msg ai", l.reply));
    });
    const ta = mk("textarea", "bf-input"); ta.rows = 2; ta.placeholder = "수정할 내용을 입력하세요. Ctrl+Enter로 보내기";
    const keep = mk("label", "small bf-keep-opt"); const cb = mk("input"); cb.type = "checkbox";
    keep.append(cb, document.createTextNode(" 내일 브리핑부터 계속 반영(상시 지시)"));
    const send = mk("button", "primary", "보내기");
    const go = async () => {
      const msg = ta.value.trim(); if (!msg || busy) return;
      busy = true; send.disabled = true; send.textContent = "AI 수정 중… (1분 내외)";
      logEl.append(mk("div", "bf-msg me", msg)); logEl.scrollTop = logEl.scrollHeight;
      try {
        const r = await SB().adminCall({ action: "briefChat", date: data.date, message: msg, persist: cb.checked, base: current() });
        edit = r.edit; rules = r.rules || rules; editing = false; busy = false; render();
        SB().toast("반영했습니다.");
      } catch (e) { busy = false; send.disabled = false; send.textContent = "보내기"; logEl.append(mk("div", "bf-msg err", "실패: " + e.message)); }
    };
    send.onclick = go;
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } });
    const row = mk("div", "bf-send"); row.append(keep, send);
    box.append(logEl, ta, row);
    // 상시 지시 목록(내일 08:30 생성 때 프롬프트에 포함)
    const rb = mk("div", "bf-rules");
    rb.append(mk("div", "small bf-rules-h", `상시 지시 ${rules.length}건 · 매일 자동 생성 때 적용`));
    rules.forEach((r, i) => {
      const li = mk("div", "bf-rule"); li.append(mk("span", null, r));
      const x = mk("button", "hide-btn", "삭제");
      x.onclick = async () => {
        try { rules = (await SB().adminCall({ action: "briefRules", rules: rules.filter((_, j) => j !== i) })).rules; render(); }
        catch (e) { SB().toast("삭제 실패: " + e.message); }
      };
      li.append(x); rb.append(li);
    });
    box.append(rb);
    setTimeout(() => { logEl.scrollTop = logEl.scrollHeight; }, 0);
    return box;
  }

  function sources() {
    if (!Array.isArray(data.sources) || !data.sources.length) return null;
    const d = mk("details", "briefing-sources");
    d.append(mk("summary", null, `공식자료 및 참고 출처 (${data.sources.length}건)`));
    for (const s of data.sources) {
      if (!s || typeof s.url !== "string") continue;
      let url; try { url = new URL(s.url); } catch { continue; }
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      const a = mk("a", null, s.title || url.href); a.href = url.href; a.target = "_blank"; a.rel = "noopener noreferrer";
      d.append(a);
    }
    return d;
  }

  function render() {
    const c = document.getElementById("daily-briefing"); if (!c || !data) return;
    if (!editing) sec = current();
    c.replaceChildren(header(), grid());
    const s = sources(); if (s) c.append(s);
    c.append(chatBox());
  }

  async function load() {
    const c = document.getElementById("daily-briefing"); if (!c) return;
    try {
      const r = await fetch("./data/daily-briefing.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      data = await r.json();
      if (!data || typeof data.content !== "string" || !data.content.trim()) throw new Error("Empty report");
    } catch (error) {
      c.replaceChildren();
      const live = mk("span", "auto-pill err"); live.append(mk("span", "pulse"), document.createTextNode("브리핑 대기 · 확인 필요"));
      c.append(live, document.createTextNode(" 등록된 일일 브리핑이 없습니다. 자동 생성 후 표시됩니다."));
      console.warn("Daily briefing unavailable:", error);
      return;
    }
    const old = SB().staleGet && SB().staleGet({ action: "briefing" });
    if (old) { edit = old.edit; rules = old.rules || []; }
    render();
    try {
      const j = await SB().apiGet({ action: "briefing", date: data.date });
      const same = old && JSON.stringify([old.edit, old.rules]) === JSON.stringify([j.edit, j.rules]);
      edit = j.edit; rules = j.rules || [];
      if (!editing && !same) render();
    } catch (e) { /* 수정본을 못 불러와도 원본은 보임 */ }
  }
  document.addEventListener("sb-admin", () => { if (data) { if (!SB().isAdmin()) editing = false; render(); } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
})();
