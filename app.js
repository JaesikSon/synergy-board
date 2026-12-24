(function () {
  "use strict";
  const CFG = window.BOARD_CONFIG || {};
  const API = (CFG.APPS_SCRIPT_URL || "").trim();
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const catName = id => (CFG.CATEGORIES.find(c => c.id === id) || {}).name || id || "";

  // ---------- 공통 ----------
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const safeUrl = u => (typeof u === "string" && /^https:\/\//i.test(u)) ? u : null;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), 3000); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function md(text) {
    const html = window.marked ? window.marked.parse(text || "") : (text || "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    return window.DOMPurify ? window.DOMPurify.sanitize(html) : html.replace(/<script[\s\S]*?<\/script>/gi, "");
  }

  // ---------- 빠른 조회 ----------
  // 첫 화면에 필요한 것을 서버에서 한 번(home)에 받고, 직전 내용을 이 브라우저에 보관했다가 먼저 보여 줍니다.
  const HOME_KEY = "sb_home1", HOME_FRESH = 60e3, HOME_STALE = 3 * 86400e3;
  let homeP = null, homeAt = 0;
  const reportCache = new Map();
  function getHome() {
    if (homeP && Date.now() - homeAt < HOME_FRESH) return homeP;
    const pre = window.__home; window.__home = null; // index.html 머리에서 미리 시작한 요청
    homeAt = Date.now();
    const p = (pre || rawGet({ action: "home" })).then(j => {
      if (!j || !j.ok || !j.list) throw new Error("NO_HOME");
      if (homeP === p) store(HOME_KEY, JSON.stringify({ at: Date.now(), j }));
      return j;
    });
    homeP = p; p.catch(() => { if (homeP === p) homeP = null; });
    return p;
  }
  function dropHome() { homeP = null; window.__home = null; store(HOME_KEY, null); }
  function pickHome(j, q) {
    if (!j) return null;
    if (q.action === "list") {
      const n = Number(q.days) || 7; if (n > 31) return null;
      const d = new Date(); d.setDate(d.getDate() - (n - 1)); const from = ymd(d);
      return { items: j.list.items.filter(i => i.date >= from) };
    }
    if (q.action === "report") return j.report && j.report.report.id === q.id ? j.report : null;
    return ["auto", "reports", "meetings", "briefing", "gongoHide", "rules"].includes(q.action) ? j[q.action] : null;
  }
  function staleGet(q) {
    try { const c = JSON.parse(store(HOME_KEY) || "null"); return c && Date.now() - c.at < HOME_STALE ? pickHome(c.j, q) : null; } catch (e) { return null; }
  }
  // 직전 내용을 즉시 그리고, 최신 내용이 다르면 다시 그립니다.
  async function swr(q, render) {
    const old = staleGet(q); let shown = null;
    if (old) { try { render(old); shown = JSON.stringify(old); } catch (e) { shown = null; } }
    let now;
    try { now = await apiGet(q); } catch (e) { if (shown) { toast("최신 내용을 불러오지 못해 직전 내용을 표시합니다."); return; } throw e; }
    if (JSON.stringify(now) !== shown) render(now);
  }
  async function apiGet(params) {
    if (!API) throw new Error("NO_API");
    if (params.action === "report" && reportCache.has(params.id)) return reportCache.get(params.id);
    let r = null;
    if (!(params.action === "list" && Number(params.days) > 31)) { try { r = pickHome(await getHome(), params); } catch (e) { } }
    if (!r) r = await rawGet(params);
    if (params.action === "report") reportCache.set(params.id, r);
    return r;
  }
  async function rawGet(params) {
    if (!API) throw new Error("NO_API");
    const qs = new URLSearchParams(params).toString();
    const r = await fetch(API + "?" + qs, { redirect: "follow" });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "요청 실패");
    return j;
  }
  async function apiPost(body) {
    if (!API) throw new Error("NO_API");
    const r = await fetch(API, { method: "POST", body: JSON.stringify(body), redirect: "follow" });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "요청 실패");
    const a = body.action || "";
    if (!/^(meetGet|meetAuth|adminAuth|itemInit|meetInit)$/.test(a) && !(/Chunk$/.test(a) && !j.done)) dropHome();
    return j;
  }

  // ---------- 탭 ----------
  const loaded = {};
  function showTab(name) {
    $$("#tabs button[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
    $$(".panel").forEach(p => p.classList.toggle("hidden", p.id !== "tab-" + name));
    if (!loaded[name]) { loaded[name] = true; ({ today: loadToday, items: loadItems, reports: loadReports, gongo: loadGongo, meet: loadMeetings, diy: () => openDiy() })[name]?.(); }
    try { history.replaceState(null, "", "#" + name); } catch (e) { }
  }
  $$("#tabs button[data-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
  // 공공택지 공고: 매각공고 웹사이트를 새 창으로 열기(보드 화면은 그대로)
  $$("#tabs button[data-link='gongo']").forEach(b => b.addEventListener("click", () => window.open(CFG.GONGO_SITE, "_blank", "noopener")));

  // ---------- 사업성 DIY (공고보드 diy.html을 그대로 넣어 사용, 같은 사이트 주소라 높이 자동 맞춤) ----------
  const DIY_URL = "https://jaesikson.github.io/gongo-board/diy.html";
  let diyObs = null;
  function openDiy(noticeId) {
    const f = $("#diy-frame"); if (!f) return;
    const q = "?embed=1" + (noticeId ? "&notice=" + encodeURIComponent(noticeId) : "");
    if (noticeId || !f.src) f.src = DIY_URL + q;
    $("#diy-open").href = DIY_URL + (noticeId ? "?notice=" + encodeURIComponent(noticeId) : "");
    f.onload = () => {
      try {
        const d = f.contentDocument; const fit = () => { f.style.height = Math.max(700, d.documentElement.scrollHeight + 20) + "px"; };
        fit(); if (diyObs) diyObs.disconnect(); diyObs = new ResizeObserver(fit); diyObs.observe(d.body);
      } catch (e) { f.style.height = "1400px"; }
    };
  }
  function diyFor(i) { showTab("diy"); openDiy(i.id); }

  // ---------- 시계 ----------
  function tick() {
    const n = new Date();
    const [h, m] = (CFG.DEADLINE || "17:00").split(":").map(Number);
    const dl = new Date(n); dl.setHours(h, m, 0, 0);
    const left = dl - n;
    const wk = "일월화수목금토"[n.getDay()];
    $("#clock").textContent = `${ymd(n)} (${wk}) ${pad(n.getHours())}:${pad(n.getMinutes())}`;
    $("#deadline-text").textContent = left > 0
      ? `오늘 등록 마감 ${CFG.DEADLINE}까지 ${Math.floor(left / 3600000)}시간 ${Math.floor(left % 3600000 / 60000)}분 남았습니다.`
      : `오늘 등록 마감(${CFG.DEADLINE})이 지났습니다. 지금 올린 자료는 다음 일간 보고서에 들어갑니다.`;
  }

  // ---------- 자료 카드 ----------
  // 예전에 요약이 잘려 {"summary":[…] 글자가 그대로 저장된 경우, 문장만 꺼내 보여줍니다.
  function cleanSummary(sum) {
    const arr = Array.isArray(sum) ? sum.map(String) : [];
    if (arr.length === 1 && /^\s*\{\s*"summary"/.test(arr[0])) {
      const t = arr[0];
      try { const j = JSON.parse(t); if (Array.isArray(j.summary)) return j.summary.map(String); } catch (e) { }
      const seg = t.slice(t.indexOf('"summary"')).split("]")[0];
      const got = (seg.match(/"((?:[^"\\]|\\.)*)"/g) || []).slice(1).map(x => x.slice(1, -1));
      if (got.length) return got;
    }
    return arr.filter(x => x && !/^\s*[{\[]/.test(x));
  }
  function itemCard(it) {
    const facts = it.facts && typeof it.facts === "object" ? Object.entries(it.facts).filter(([, v]) => v) : [];
    const sum = cleanSummary(it.summary);
    const links = [];
    if (safeUrl(it.fileUrl)) links.push(el("a", { href: it.fileUrl, target: "_blank", rel: "noopener" }, "원문 파일" + (it.fileName ? ` (${it.fileName})` : "")));
    if (safeUrl(it.url)) links.push(el("a", { href: it.url, target: "_blank", rel: "noopener" }, "원문 링크"));
    return el("div", { class: "item" },
      el("div", { class: "item-head" },
        el("span", { class: "badge " + (it.category === "policy" ? "policy" : "biz") }, catName(it.category)),
        it.auto ? el("span", { class: "auto-pill sm" }, el("span", { class: "pulse" }), "자동수집") : null,
        el("span", { class: "item-title" }, it.title || "(제목 없음)"),
        el("span", { class: "item-meta" }, `${it.auto ? "국토교통부" : (it.company || "")} · ${(it.ts || "").replace("T", " ").slice(0, 16)}`),
        el("button", { type: "button", class: "hide-btn admin-only", title: "보드와 보고서에서 뺍니다", onclick: ev => hideItem(it, ev.currentTarget) }, "제외")
      ),
      it.memo ? el("div", { class: "muted small" }, it.memo) : null,
      it.status === "pending" ? el("div", { class: "muted small" }, "AI 요약 작성 중…") : null,
      it.status === "error" ? el("div", { class: "muted small" }, "AI 요약 실패 — 원문을 확인하세요.") : null,
      sum.length ? el("ul", null, sum.map(s => el("li", null, s))) : null,
      facts.length ? el("div", { class: "facts" }, facts.map(([k, v]) => el("span", null, `${k}: ${v}`))) : null,
      links.length ? el("div", { class: "item-links" }, links) : null
    );
  }
  function renderItems(box, items, emptyMsg) {
    box.replaceChildren();
    if (!items.length) { box.append(el("div", { class: "empty" }, emptyMsg)); return; }
    items.forEach(it => box.append(itemCard(it)));
  }

  // ---------- 오늘 현황 ----------
  // 오늘은 종합 건수만, 회사별은 이번 주/이번 달로 집계
  let periodItems = [], period = "week";
  function periodRange(p) {
    const n = new Date(); const s = new Date(n); s.setHours(0, 0, 0, 0);
    if (p === "month") s.setDate(1); else s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
    return { from: ymd(s), to: ymd(n), label: p === "month" ? `${n.getFullYear()}년 ${n.getMonth() + 1}월 1일 ~ 오늘` : `${ymd(s).slice(5).replace("-", ".")}(월) ~ 오늘` };
  }
  function renderStatus() {
    const tb = $("#status-table tbody"); tb.replaceChildren();
    const r = periodRange(period);
    $("#period-text").textContent = `집계 기간: ${r.label} · 등록일은 자료를 올린 날 수`;
    const inP = periodItems.filter(i => i.date >= r.from && i.date <= r.to);
    const row = (name, list, extra) => {
      const b = list.filter(i => i.category === "biz").length, p = list.filter(i => i.category === "policy").length;
      const days = new Set(list.map(i => i.date)).size;
      const td = (v, cls) => el("td", { class: "c" + (v ? "" : " zero") + (cls ? " " + cls : "") }, String(v));
      return el("tr", extra || null, name, td(b), td(p), td(b + p), el("td", { class: "c" + (days ? "" : " zero") }, days ? `${days}일` : "-"));
    };
    CFG.COMPANIES.forEach(c => tb.append(row(el("td", null, c), inP.filter(i => i.company === c))));
    const auto = inP.filter(i => i.auto);
    const nameCell = el("td", null, el("div", { class: "auto-name" }, "국토교통부 보도자료"),
      el("div", { class: "auto-sub" }, el("span", { class: "auto-pill sm", id: "auto-pill" }, el("span", { class: "pulse" }), "자동수집"), " ", el("span", { id: "auto-sub" }, autoSubText)));
    tb.append(row(nameCell, auto, { class: "auto-row" }));
  }
  let autoSubText = "확인 중…";
  async function loadAutoStatus() {
    try {
      const a = await apiGet({ action: "auto" });
      const st = a.auto, sched = a.schedule || [];
      const n = new Date(), nowHM = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
      const next = sched.find(t => t > nowHM) || (sched[0] ? "내일 " + sched[0] : "");
      autoSubText = !st ? `첫 확인 예정 ${next}` : `최근 ${(st.lastRun || "").slice(11, 16)} · 다음 ${next}`;
      const sub = $("#auto-sub"); if (sub) sub.textContent = autoSubText;
      if (st && !st.ok) { const pill = $("#auto-pill"); if (pill) { pill.classList.add("err"); pill.lastChild.textContent = "확인 필요"; pill.title = st.error || ""; } }
    } catch (e) { autoSubText = ""; const sub = $("#auto-sub"); if (sub) sub.textContent = ""; }
  }
  async function loadToday() {
    loadAutoStatus(); loadLatestReport();
    try { await swr({ action: "list", days: 31 }, d => { periodItems = d.items || []; renderToday(); }); }
    catch (e) { periodItems = []; renderToday(); if (e.message !== "NO_API") toast("현황을 불러오지 못했습니다."); }
  }
  function renderToday() {
    const today = ymd(new Date());
    const items = periodItems.filter(i => i.date === today);
    const human = items.filter(i => !i.auto);
    const sc = $("#today-stats"); sc.replaceChildren();
    [[items.length, "오늘 등록"], [human.filter(i => i.category === "biz").length, "사업정보"],
     [human.filter(i => i.category === "policy").length, "시장·정책"], [items.filter(i => i.auto).length, "자동수집", "auto"]]
      .forEach(([n, l, c]) => sc.append(el("div", { class: "stat" + (c ? " " + c : "") }, el("div", { class: "n" }, String(n)), el("div", { class: "l" }, l))));
    renderStatus();
    renderItems($("#today-items"), items, API ? "오늘 올라온 자료가 아직 없습니다." : "보드 저장소 연결 후 표시됩니다.");
  }
  async function loadLatestReport() {
    const lr = $("#latest-report");
    const show = r => { lr.classList.remove("muted"); lr.innerHTML = md(r.report.markdown); };
    try {
      const old = (staleGet({ action: "reports" }) || {}).reports || [];
      const oldR = old.length ? staleGet({ action: "report", id: old[0].id }) : null;
      if (oldR) show(oldR);
      const reps = (await apiGet({ action: "reports" })).reports || [];
      if (!reps.length) { lr.textContent = "아직 만들어진 보고서가 없습니다."; return; }
      if (oldR && reps[0].id === old[0].id) return;
      show(await apiGet({ action: "report", id: reps[0].id }));
    } catch (e) { if (lr.classList.contains("muted")) lr.textContent = API ? "보고서를 불러오지 못했습니다." : "보드 저장소 연결 후 표시됩니다."; }
  }

  // ---------- 올리기 ----------
  function initUpload() {
    const f = $("#upload-form");
    const sel = f.company;
    sel.append(el("option", { value: "" }, "선택"));
    CFG.COMPANIES.forEach(c => sel.append(el("option", { value: c }, c)));
    const seg = $("#cat-seg");
    CFG.CATEGORIES.forEach((c, i) => seg.append(el("label", null,
      el("input", { type: "radio", name: "category", value: c.id, required: true, checked: i === 0 ? "checked" : null }),
      c.name, el("small", null, c.hint))));
    const savedCo = store("sb_company");
    if (savedCo) sel.value = savedCo;
    store("sb_code", null);

    f.addEventListener("submit", async ev => {
      ev.preventDefault();
      const out = $("#upload-result"); out.replaceChildren();
      const file = f.file.files[0];
      if (!file && !f.url.value.trim() && !f.text.value.trim()) { out.append(el("div", { class: "result-err" }, "파일·링크·본문 중 하나 이상 입력하세요.")); return; }
      if (file && file.size > CFG.ITEM_MAX_MB * 1048576) { out.append(el("div", { class: "result-err" }, `파일이 ${CFG.ITEM_MAX_MB}MB를 넘습니다. 나눠 올리거나 압축해 주세요.`)); return; }
      const body = {
        action: "upload", company: sel.value, category: f.category.value,
        title: f.title.value.trim(), memo: f.memo.value.trim(), url: f.url.value.trim(), text: f.text.value.trim()
      };
      const big = file && file.size > CFG.MAX_FILE_MB * 1048576;
      if (file && !big) body.file = { name: file.name, mime: file.type || "application/octet-stream", b64: await toB64(file) };
      const btn = $("#upload-btn"); btn.disabled = true; btn.textContent = "올리는 중… (AI 요약 포함 최대 1분)";
      try {
        const r = big ? await uploadBig(body, file, btn) : await apiPost(body);
        if (f.remember.checked) store("sb_company", sel.value); else store("sb_company", null);
        out.append(el("div", { class: "result-ok" }, "등록했습니다."), itemCard(r.item));
        const keepCo = sel.value;
        f.reset(); sel.value = keepCo; $("#pick-result").replaceChildren();
        loaded.today = false; loaded.items = false;
      } catch (e) {
        out.append(el("div", { class: "result-err" }, e.message === "NO_API" ? "보드 저장소가 아직 연결되지 않았습니다." : "등록 실패: " + e.message));
      } finally { btn.disabled = false; btn.textContent = "올리기"; }
    });
  }
  // 15MB 초과 파일: 8MB 조각으로 나눠 올림(정기회의 자료와 같은 방식). 중복 확인용 지문은 브라우저에서 계산.
  async function uploadBig(body, file, btn) {
    btn.textContent = "파일 확인 중…";
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())))
      .map(x => x.toString(16).padStart(2, "0")).join("");
    const init = await apiPost(Object.assign({}, body, { action: "itemInit", fileName: file.name, mime: file.type || "application/octet-stream", size: file.size, hash }));
    const CH = init.chunk; let r = null;
    for (let start = 0; start < file.size; start += CH) {
      const last = start + CH >= file.size;
      btn.textContent = last ? "마지막 조각 전송 + AI 요약 중… (최대 1~2분)" : `올리는 중… ${Math.floor(start / file.size * 100)}%`;
      const b64 = await toB64(file.slice(start, start + CH));
      let tries = 0;
      while (true) { try { r = await apiPost({ action: "itemChunk", uploadId: init.uploadId, start, b64 }); break; } catch (e) { if (++tries >= 3) throw e; await new Promise(z => setTimeout(z, 1500)); } }
    }
    if (!r || !r.done) throw new Error("업로드가 끝나지 않았습니다. 다시 시도해 주세요.");
    return r;
  }
  function toB64(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(file); });
  }

  // ---------- 목록 ----------
  let allItems = [];
  function initFilters() {
    CFG.COMPANIES.forEach(c => $("#f-company").append(el("option", { value: c }, c)));
    CFG.CATEGORIES.forEach(c => $("#f-cat").append(el("option", { value: c.id }, c.name)));
    $("#f-days").addEventListener("change", loadItems);
    ["#f-company", "#f-cat"].forEach(s => $(s).addEventListener("change", filterItems));
    $("#f-q").addEventListener("input", filterItems);
  }
  async function loadItems() {
    const box = $("#items-list");
    box.replaceChildren(el("div", { class: "empty" }, "불러오는 중…"));
    const days = $("#f-days").value;
    try { await swr({ action: "list", days }, d => { if ($("#f-days").value !== days) return; allItems = d.items || []; filterItems(); }); }
    catch (e) { allItems = []; box.replaceChildren(el("div", { class: "empty" }, e.message === "NO_API" ? "보드 저장소 연결 후 표시됩니다." : "목록을 불러오지 못했습니다.")); }
  }
  function filterItems() {
    const co = $("#f-company").value, cat = $("#f-cat").value, q = $("#f-q").value.trim().toLowerCase();
    const list = allItems.filter(i => (!co || i.company === co) && (!cat || i.category === cat) &&
      (!q || [i.title, i.memo, ...cleanSummary(i.summary)].join(" ").toLowerCase().includes(q)));
    renderItems($("#items-list"), list, "조건에 맞는 자료가 없습니다.");
  }

  // ---------- 보고서 ----------
  let reports = [], repType = "";
  async function loadReports() {
    const ul = $("#report-list");
    ul.replaceChildren(el("li", { class: "muted" }, "불러오는 중…"));
    let opened = null;
    try {
      await swr({ action: "reports" }, d => {
        const wasFirst = !opened || !$("#report-list li.on") || $("#report-list li.on").dataset.id === opened;
        reports = d.reports || []; renderReportList();
        if (reports.length && wasFirst && reports[0].id !== opened) { opened = reports[0].id; openReport(opened); }
      });
    }
    catch (e) { ul.replaceChildren(el("li", { class: "muted" }, e.message === "NO_API" ? "보드 저장소 연결 후 표시됩니다." : "목록을 불러오지 못했습니다.")); }
  }
  const typeName = { daily: "일간", weekly: "주간", monthly: "월간" };
  function renderReportList() {
    const ul = $("#report-list"); ul.replaceChildren();
    const list = reports.filter(r => !repType || r.type === repType);
    if (!list.length) { ul.append(el("li", { class: "muted" }, "보고서가 없습니다.")); return; }
    list.forEach(r => ul.append(el("li", { "data-id": r.id, onclick: () => openReport(r.id) },
      el("span", { class: "badge biz" }, typeName[r.type] || r.type), el("span", null, r.period))));
  }
  let openId = null;
  async function openReport(id) {
    openId = id;
    $$("#report-list li").forEach(li => li.classList.toggle("on", li.dataset.id === id));
    const v = $("#report-view");
    const show = r => { if (openId !== id) return; $("#report-title").textContent = `${typeName[r.type] || ""} 보고서 · ${r.period}`; v.classList.remove("muted"); v.innerHTML = md(r.markdown); };
    const old = staleGet({ action: "report", id }); // 보고서는 만들어진 뒤 바뀌지 않으므로 보관본을 그대로 사용
    if (old) { show(old.report); return; }
    v.textContent = "불러오는 중…"; v.classList.add("muted");
    try { show((await apiGet({ action: "report", id })).report); }
    catch (e) { if (openId === id) v.textContent = "보고서를 불러오지 못했습니다."; }
  }
  function initReports() {
    $$("#rep-filter button").forEach(b => b.addEventListener("click", () => {
      repType = b.dataset.type; $$("#rep-filter button").forEach(x => x.classList.toggle("on", x === b)); renderReportList();
    }));
    $("#print-btn").addEventListener("click", () => window.print());
    const gf = $("#gen-form");
    gf.addEventListener("submit", async ev => {
      ev.preventDefault();
      const out = $("#gen-result"); out.textContent = "만드는 중… (1~2분)";
      const btn = gf.querySelector("button"); btn.disabled = true;
      try { const r = await apiPost({ action: "generate", type: gf.type.value }); out.textContent = "완료"; loaded.reports = true; await loadReports(); openReport(r.id); }
      catch (e) { out.textContent = e.message === "NO_API" ? "보드 저장소가 아직 연결되지 않았습니다." : "실패: " + e.message; }
      finally { btn.disabled = false; }
    });
  }

  // ---------- 공공택지 공고 ----------
  let gongo = [], gongoArchive = null, gongoAllCount = 0, gongoUpdated = "-";
  const pass = i => (CFG.GONGO_CATS || []).includes(i.cat);
  // 대지면적(평): 필지 목록이 있으면 가장 큰 필지, 없으면 공고 면적. 둘 다 없으면 null(면적 미확인)
  function siteArea(i) {
    const plots = ((i.sum && i.sum.plots) || []).map(p => Number(p.area)).filter(n => n > 0);
    const m2 = plots.length ? Math.max(...plots) : (Number(i.area) > 0 ? Number(i.area) : null);
    return m2 == null ? null : m2 / 3.305785;
  }
  const bigEnough = i => i._py == null || i._py >= (CFG.GONGO_MIN_PYEONG || 0);
  const withArea = i => Object.assign({}, i, { _py: siteArea(i) });
  // 마감 시각: '2026-12-18 16:00'은 그 시각, 날짜만 있으면 그날 23:59
  function endTime(i) {
    const e = String(i.end || "").trim(); if (!e) return null;
    const t = Date.parse(e.length > 10 ? e.replace(" ", "T") : e + "T23:59:59");
    return isNaN(t) ? null : t;
  }
  const isClosed = i => { const t = endTime(i); return t != null && t < Date.now(); };

  // 관리자가 '관심 없음'으로 뺀 공고(건별 ID + 키워드). 모든 사용자 화면에 적용
  let gHide = { items: [], kw: [] }, gongoRaw = [];
  const gHidden = i => (CFG.GONGO_NONLAND || []).some(k => String(i.title || "").includes(k)) ||
    gHide.items.some(h => h.id === String(i.id)) ||
    gHide.kw.some(k => [i.title, i.org, i.ot, i.sido, i.sgg, i.addr, i.cat].join(" ").includes(k));
  function applyHide() { gongo = gongoRaw.filter(i => !gHidden(i)); if (gongoArchive) gongoArchive = gongoArchive.filter(i => !gHidden(i)); }
  let gongoPromise = null;
  function fetchGongo() {
    if (!gongoPromise) gongoPromise = Promise.all([
      fetch(CFG.GONGO_URL + "?t=" + Date.now()).then(r => r.json()),
      apiGet({ action: "gongoHide" }).catch(() => ({ items: [], kw: [] }))
    ]).then(([j, h]) => {
      const all = (j.items || []).filter(i => i.kind !== "결과");
      gongoAllCount = all.length; gongoUpdated = j.updated || "-";
      setGongoLive(j);
      gHide = { items: h.items || [], kw: h.kw || [] };
      gongoRaw = all.filter(pass).map(withArea).filter(bigEnough);
      applyHide(); renderHideAdmin();
      return gongo;
    }).catch(e => { gongoPromise = null; throw e; });
    return gongoPromise;
  }
  function renderHideAdmin() {
    const box = $("#g-hidden"); if (!box) return;
    $("#g-kw").value = gHide.kw.join(", ");
    $("#g-hidden-n").textContent = gHide.items.length;
    box.replaceChildren();
    gHide.items.slice().reverse().forEach(h => {
      const b = el("button", { type: "button", class: "ghost bf-btn" }, "되돌리기");
      b.addEventListener("click", () => setHide({ id: h.id, title: h.title }, false));
      box.append(el("div", { class: "bf-rule" }, el("span", null, `${h.title} `, el("span", { class: "muted small" }, (h.ts || "").slice(0, 10))), b));
    });
  }
  async function setHide(i, hide) {
    try {
      const r = await adminCall({ action: "gongoHide", id: String(i.id), title: i.title || "", hide });
      gHide = { items: r.items || [], kw: r.kw || [] };
      if (gongoArchive) gongoArchive = null;
      applyHide(); renderHideAdmin(); renderGongo(); loaded.today = false;
      toast(hide ? "제외했습니다. 보고서·브리핑에도 다음 생성부터 빠집니다." : "되돌렸습니다.");
    } catch (e) { toast("실패: " + e.message); }
  }
  // 공고보드(GitHub Actions) 수집 연결 상태: 마지막 수집 시각이 16시간 안이면 가동중
  const GONGO_RUNS = ["08:00", "14:00", "18:00"];
  function setGongoLive(j) {
    const pill = $("#gongo-live"), sub = $("#gongo-live-sub"); if (!pill) return;
    const t = Date.parse(String(j && j.updated || "").replace(" ", "T") + ":00+09:00");
    const fresh = !isNaN(t) && Date.now() - t < 16 * 3600e3;
    pill.classList.toggle("err", !fresh);
    pill.lastChild.textContent = fresh ? "실시간 모니터링 가동중" : "수집 지연 · 확인 필요";
    const n = new Date(), hm = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
    const next = GONGO_RUNS.find(x => x > hm) || "내일 " + GONGO_RUNS[0];
    if (sub) sub.textContent = `최근 수집 ${isNaN(t) ? "-" : String(j.updated).slice(5)} · 다음 ${next} (매일 08·14·18시)`;
    pill.title = "공고보드(GitHub)에서 LH·지방공사 공고를 매일 3회 자동 수집합니다";
  }
  async function loadGongo() {
    $("#gongo-link").href = CFG.GONGO_SITE;
    try {
      await fetchGongo();
      const sidos = [...new Set(gongo.map(i => i.sido).filter(Boolean))].sort();
      sidos.forEach(s => $("#g-sido").append(el("option", { value: s }, s)));
      renderGongo();
    } catch (e) {
      $("#gongo-meta").textContent = "공고보드 데이터를 불러오지 못했습니다. 잠시 후 다시 시도하세요.";
      const pill = $("#gongo-live"); if (pill) { pill.classList.add("err"); pill.lastChild.textContent = "연결 끊김 · 확인 필요"; }
    }
  }
  async function loadArchive() {
    if (gongoArchive) return gongoArchive;
    try {
      const a = await fetch(CFG.GONGO_ARCHIVE_URL + "?t=" + Date.now()).then(r => r.json());
      gongoArchive = (a.items || []).filter(pass).map(withArea).filter(bigEnough).filter(i => !gHidden(i));
    } catch (e) { gongoArchive = []; }
    return gongoArchive;
  }
  function resultText(i) {
    const r = i.res; if (!r || typeof r !== "object") return "";
    const parts = [r.stat];
    if (r.amt) parts.push(`${(Number(r.amt) / 1e8).toLocaleString(undefined, { maximumFractionDigits: 1 })}억`);
    if (r.rate) parts.push(`${r.rate}%`);
    return parts.filter(Boolean).join(" ");
  }
  async function renderGongo() {
    const view = $("#g-view").value, sido = $("#g-sido").value;
    const today = ymd(new Date()), now = Date.now();
    const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return ymd(x); };
    const tb = $("#gongo-table tbody");
    const crit = `${(CFG.GONGO_CATS || []).join("·")} · 대지 ${Number(CFG.GONGO_MIN_PYEONG || 0).toLocaleString()}평 이상`;
    let list;
    if (view === "closed") {
      tb.replaceChildren(el("tr", null, el("td", { colspan: "9", class: "c muted" }, "불러오는 중…")));
      const arch = await loadArchive();
      const seen = new Set(arch.map(i => i.id));
      list = arch.concat(gongo.filter(i => isClosed(i) && !seen.has(i.id)));
      const ct = i => String(i.closed || i.end || "");
      list.sort((a, b) => ct(b).localeCompare(ct(a)));
      $("#gongo-meta").textContent = `마감·종료 공고(최근 90일) · ${crit}`;
    } else {
      list = gongo.filter(i => !isClosed(i));
      if (view === "new") list = list.filter(i => (i.first_seen || i.posted || "").slice(0, 10) >= add(today, -3));
      else if (view === "soon") list = list.filter(i => { const t = endTime(i); return t != null && t <= now + 7 * 864e5; });
      list.sort((a, b) => view === "new" ? String(b.first_seen || b.posted).localeCompare(String(a.first_seen || a.posted)) : String(a.end || "9").localeCompare(String(b.end || "9")));
      $("#gongo-meta").textContent = `공고보드 갱신: ${gongoUpdated} · ${crit} · 진행 중 ${gongo.filter(i => !isClosed(i)).length}건 (공고보드 전체 ${gongoAllCount}건)`;
    }
    if (sido) list = list.filter(i => i.sido === sido);
    tb.replaceChildren();
    if (!list.length) { tb.append(el("tr", null, el("td", { colspan: "9", class: "c muted" }, "해당 공고가 없습니다."))); return; }
    list.forEach(i => {
      const u = safeUrl(i.url);
      const endCell = view === "closed"
        ? el("td", { class: "c" }, (i.closed || i.end || "-").slice(0, 10), resultText(i) ? el("div", { class: "muted small" }, resultText(i)) : null)
        : el("td", { class: "c" }, i.end || "-");
      tb.append(el("tr", null,
        el("td", { class: "c" }, i.ot || i.src || ""), el("td", { class: "c" }, i.cat || ""), el("td", null, i.title || ""), el("td", { class: "c" }, i.sido || ""),
        el("td", { class: "c" }, i._py == null ? el("span", { class: "muted" }, "미확인") : Math.round(i._py).toLocaleString()),
        el("td", { class: "c" }, i.posted || ""), endCell,
        el("td", { class: "c" }, u ? el("a", { href: u, target: "_blank", rel: "noopener" }, "열기") : "", " ", diyBtn(i)),
        el("td", { class: "c admin-only" }, hideBtn(i))));
    });
  }
  function diyBtn(i) {
    const b = el("button", { type: "button", class: "diy-btn", title: "이 공고로 사업성 DIY 시작" }, "DIY");
    b.addEventListener("click", () => diyFor(i));
    return b;
  }
  function hideBtn(i) {
    const b = el("button", { type: "button", class: "hide-btn" }, "제외");
    b.addEventListener("click", () => {
      if (!b.classList.contains("arm")) { b.classList.add("arm"); b.textContent = "한 번 더"; setTimeout(() => { b.classList.remove("arm"); b.textContent = "제외"; }, 3000); return; }
      setHide(i, true);
    });
    return b;
  }
  $("#g-view").addEventListener("change", renderGongo);
  $("#g-sido").addEventListener("change", renderGongo);

  // ---------- 자료 올리기: 공공택지 공고에서 불러오기 ----------
  let pickList = [];
  const fmtWon = v => { const n = Number(v); return n > 0 ? (n >= 1e8 ? `${(n / 1e8).toLocaleString(undefined, { maximumFractionDigits: 1 })}억원` : `${n.toLocaleString()}원`) : ""; };
  const pyStr = m2 => { const n = Number(m2); return n > 0 ? `${Math.round(n).toLocaleString()}㎡(${Math.round(n / 3.305785).toLocaleString()}평)` : ""; };
  function pickLabel(i) {
    const end = i.end ? `마감 ${String(i.end).slice(5, 10)}` : "마감 미정";
    const py = i._py == null ? "면적 미확인" : `${Math.round(i._py).toLocaleString()}평`;
    return `[${end}] ${i.title} · ${i.ot || i.org || ""} · ${py}`;
  }
  function renderPick() {
    const q = $("#pick-q").value.trim().toLowerCase();
    const sel = $("#pick-sel");
    const list = pickList.filter(i => !q || [i.title, i.org, i.ot, i.sido, i.addr, i.cat].join(" ").toLowerCase().includes(q));
    sel.replaceChildren(el("option", { value: "" }, `공고 선택 (${list.length}건)`));
    list.forEach(i => sel.append(el("option", { value: i.id }, pickLabel(i))));
  }
  function gongoText(i) {
    const L = [];
    L.push(`[공공택지 공고] ${i.title}`);
    L.push(`기관: ${i.org || i.ot || "-"} / 지역: ${[i.sido, i.addr].filter(Boolean).join(" ") || "-"} / 용지유형: ${i.cat || "-"}`);
    if (i.status) L.push(`상태: ${i.status}`);
    L.push(`게시: ${i.posted || "-"} / 마감: ${i.end || "-"}`);
    if (Number(i.area) > 0) L.push(`공고 면적 합계: ${pyStr(i.area)}`);
    if (Number(i.supply) > 0) L.push(`공급가격 합계: ${fmtWon(i.supply)}`);
    const sum = i.sum || {};
    const plots = Array.isArray(sum.plots) ? sum.plots : [];
    if (plots.length) {
      L.push(`필지 ${plots.length}개:`);
      plots.slice(0, 15).forEach(p => {
        const parts = [p.block, p.use, [p.addr, p.jibun].filter(Boolean).join(" "), pyStr(p.area), fmtWon(p.price),
          p.zone, p.bcr && `건폐율 ${p.bcr}`, p.far && `용적률 ${p.far}`, p.floors, p.units && `세대 ${p.units}`, p.method, p.use_from && `사용가능 ${p.use_from}`].filter(Boolean);
        L.push(`- ${parts.join(" / ")}`);
      });
      if (plots.length > 15) L.push(`- 외 ${plots.length - 15}필지`);
    }
    if (sum.schedule && typeof sum.schedule === "object") {
      const sc = Object.entries(sum.schedule).filter(([, v]) => v && v !== "~");
      if (sc.length) { L.push("일정:"); sc.forEach(([k, v]) => L.push(`- ${k}: ${v}`)); }
    }
    if (Array.isArray(sum.files) && sum.files.length) L.push(`첨부: ${sum.files.slice(0, 5).map(f => f.name).join(", ")}`);
    L.push(`출처: 공공택지 개발용지 공고보드 (${CFG.GONGO_SITE})`);
    return L.join("\n");
  }
  async function initPicker() {
    const sel = $("#pick-sel");
    try {
      const list = await fetchGongo();
      pickList = list.filter(i => !isClosed(i)).sort((a, b) => String(a.end || "9").localeCompare(String(b.end || "9")));
      renderPick();
    } catch (e) { sel.replaceChildren(el("option", { value: "" }, "공고를 불러오지 못했습니다")); }
    $("#pick-q").addEventListener("input", renderPick);
    $("#pick-btn").addEventListener("click", () => {
      const i = pickList.find(x => x.id === sel.value);
      if (!i) { toast("불러올 공고를 고르세요."); return; }
      const f = $("#upload-form");
      const biz = f.querySelector('input[name=category][value="biz"]'); if (biz) biz.checked = true;
      f.title.value = i.title.slice(0, 120);
      f.url.value = safeUrl(i.url) || "";
      f.text.value = gongoText(i);
      f.memo.value = "";
      $("#upload-result").replaceChildren();
      $("#pick-result").replaceChildren(el("span", { class: "picked" }, `✓ 「${i.title.slice(0, 40)}」 불러옴 — 회사를 고르고 한 줄 메모를 남긴 뒤 올리세요`));
      f.memo.focus();
    });
  }

  // ---------- 정기회의 자료 ----------
  const fmtSize = n => n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;
  const extKind = f => { const e = (String(f).split(".").pop() || "").toLowerCase(); return /^pptx?$/.test(e) ? ["ppt", "PPT"] : e === "pdf" ? ["pdf", "PDF"] : /^xlsx?$/.test(e) ? ["xls", "XLS"] : /^(docx?|hwpx?)$/.test(e) ? ["doc", e.slice(0, 3).toUpperCase()] : ["etc", e.slice(0, 3).toUpperCase() || "FILE"]; };
  const readB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(blob); });
  function setBar(p, txt) { const b = $("#meet-bar"); b.classList.remove("hidden"); b.firstElementChild.style.width = Math.round(p * 100) + "%"; b.lastElementChild.textContent = txt; }

  function initMeetings() {
    const f = $("#meet-form");
    f.company.append(el("option", { value: "" }, "선택"));
    CFG.COMPANIES.forEach(c => f.company.append(el("option", { value: c }, c)));
    const saved = store("sb_company"); if (saved) f.company.value = saved;
    f.date.value = ymd(new Date());
    const drop = $("#meet-drop"), input = $("#meet-file");
    const showName = () => { const x = input.files[0]; $("#meet-fname").textContent = x ? `${x.name} (${fmtSize(x.size)})` : ""; if (x && !f.title.value) f.title.value = x.name.replace(/\.[^.]+$/, ""); };
    input.addEventListener("change", showName);
    ["dragenter", "dragover"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(e => drop.addEventListener(e, () => drop.classList.remove("over")));
    drop.addEventListener("drop", ev => { ev.preventDefault(); if (ev.dataTransfer.files.length) { input.files = ev.dataTransfer.files; showName(); } });

    f.addEventListener("submit", async ev => {
      ev.preventDefault();
      const file = input.files[0], out = $("#meet-result"), btn = $("#meet-btn");
      out.replaceChildren();
      if (!file) { out.append(el("div", { class: "result-err" }, "파일을 선택하세요.")); return; }
      if (file.size > 300 * 1048576) { out.append(el("div", { class: "result-err" }, "300MB 이하 파일만 올릴 수 있습니다.")); return; }
      btn.disabled = true; btn.textContent = "올리는 중…";
      try {
        const init = await apiPost({ action: "meetInit", date: f.date.value, kind: f.kind.value, title: f.title.value.trim(), company: f.company.value,
          memo: f.memo.value.trim(), fileName: file.name, mime: file.type || "application/octet-stream", size: file.size });
        const CH = init.chunk; let done = null;
        for (let start = 0; start < file.size; start += CH) {
          setBar(start / file.size, `${fmtSize(start)} / ${fmtSize(file.size)}`);
          const b64 = await readB64(file.slice(start, Math.min(file.size, start + CH)));
          let r, tries = 0;
          while (true) { try { r = await apiPost({ action: "meetChunk", uploadId: init.uploadId, start, b64 }); break; } catch (e) { if (++tries >= 3) throw e; await new Promise(z => setTimeout(z, 1500)); } }
          if (r.done) done = r;
        }
        setBar(1, "완료");
        out.append(el("div", { class: "result-ok" }, `올렸습니다: ${file.name}`));
        if (f.company.value) store("sb_company", f.company.value);
        const keep = { date: f.date.value, kind: f.kind.value, company: f.company.value };
        f.reset(); Object.assign(f.date, { value: keep.date }); f.kind.value = keep.kind; f.company.value = keep.company; $("#meet-fname").textContent = "";
        loadMeetings();
      } catch (e) { out.append(el("div", { class: "result-err" }, "업로드 실패: " + e.message)); }
      finally { btn.disabled = false; btn.textContent = "올리기"; setTimeout(() => $("#meet-bar").classList.add("hidden"), 2500); }
    });

    $("#pw-cancel").addEventListener("click", () => closePw(null));
    $("#pw-ok").addEventListener("click", submitPw);
    $("#pw-input").addEventListener("keydown", e => { if (e.key === "Enter") submitPw(); if (e.key === "Escape") closePw(null); });
  }

  async function loadMeetings() {
    const box = $("#meet-list");
    box.replaceChildren(el("div", { class: "empty" }, "불러오는 중…"));
    try { await swr({ action: "meetings" }, renderMeetings); }
    catch (e) { box.replaceChildren(el("div", { class: "empty" }, e.message === "NO_API" ? "보드 저장소 연결 후 표시됩니다." : "목록을 불러오지 못했습니다.")); }
  }
  function renderMeetings(data) {
    const box = $("#meet-list");
    $("#lock-note").textContent = data.protected ? "🔒 내려받기는 패스워드 필요" : "패스워드 미설정";
    const list = data.meetings || [];
    box.replaceChildren();
    if (!list.length) { box.append(el("div", { class: "empty" }, "아직 올라온 회의자료가 없습니다.")); return; }
    const groups = {};
    list.forEach(m => { const k = `${m.date}|${m.kind}`; (groups[k] = groups[k] || []).push(m); });
    Object.keys(groups).sort().reverse().forEach(k => {
      const [d, kind] = k.split("|");
      const wk = "일월화수목금토"[new Date(d + "T00:00:00").getDay()] || "";
      box.append(el("div", { class: "meet-group" },
        el("h3", null, `${d.replace(/-/g, ".")} (${wk})`, kind ? el("span", { class: "badge biz" }, kind) : null),
        groups[k].map(m => { const [cls, lab] = extKind(m.fileName);
          return el("div", { class: "meet-file" },
            el("div", { class: "meet-ico " + cls }, lab),
            el("div", { class: "meet-main" }, el("div", { class: "meet-title", title: m.title }, m.title),
              el("div", { class: "meet-sub" }, [m.fileName, fmtSize(m.size), m.company, m.ts.replace("T", " ").slice(5, 16)].filter(Boolean).join(" · ")),
              m.memo ? el("div", { class: "meet-sub" }, m.memo) : null),
            el("button", { class: "ghost", type: "button", onclick: ev => downloadMeeting(m, ev.currentTarget) }, "내려받기"),
            el("button", { class: "hide-btn admin-only", type: "button", title: "목록에서 지우고 파일은 Drive 휴지통으로 옮깁니다", onclick: ev => deleteMeeting(m, ev.currentTarget) }, "삭제"));
        })));
    });
  }

  async function deleteMeeting(m, btn) {
    if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "정말 삭제?"; setTimeout(() => { btn.classList.remove("arm"); btn.textContent = "삭제"; }, 4000); return; }
    btn.disabled = true;
    try {
      await adminCall({ action: "meetDelete", id: m.id });
      const row = btn.closest(".meet-file"), grp = row && row.parentElement;
      if (row) row.remove();
      if (grp && !grp.querySelector(".meet-file")) grp.remove();
      toast("삭제했습니다. 파일은 Drive 휴지통에서 30일간 복구할 수 있습니다.");
    } catch (e) { toast("삭제 실패: " + e.message); btn.disabled = false; }
  }
  let pwResolve = null, pwAction = "meetAuth", pwKey = "sb_dl";
  function askPw(name, mode) {
    const admin = mode === "admin";
    pwAction = admin ? "adminAuth" : "meetAuth"; pwKey = admin ? "sb_admin" : "sb_dl";
    $("#pw-title").textContent = admin ? "관리자 패스워드" : "다운로드 패스워드";
    $("#pw-file").textContent = name; $("#pw-err").textContent = ""; $("#pw-input").value = "";
    $("#pw-modal").classList.remove("hidden"); setTimeout(() => $("#pw-input").focus(), 50);
    return new Promise(r => { pwResolve = r; });
  }
  function closePw(v) { $("#pw-modal").classList.add("hidden"); if (pwResolve) { pwResolve(v); pwResolve = null; } }
  async function submitPw() {
    const pw = $("#pw-input").value; if (!pw) return;
    $("#pw-ok").disabled = true;
    try { const r = await apiPost({ action: pwAction, password: pw }); try { sessionStorage.setItem(pwKey, r.token); } catch (e) { } closePw(r.token); }
    catch (e) { $("#pw-err").textContent = e.message; }
    finally { $("#pw-ok").disabled = false; }
  }
  async function getToken(name, force) {
    let t = null; if (!force) { try { t = sessionStorage.getItem("sb_dl"); } catch (e) { } }
    return t || await askPw(name);
  }
  async function downloadMeeting(m, btn) {
    let token = await getToken(m.fileName, false); if (!token) return;
    const label = btn.textContent; btn.disabled = true;
    try {
      // 첫 조각으로 패스워드를 확인한 뒤, 나머지는 4개씩 동시에 받습니다.
      let mime = "application/octet-stream", got = 0;
      const get = async start => {
        for (let tries = 0; ; ) {
          try {
            const r = await apiPost({ action: "meetGet", token, id: m.id, start });
            const bin = atob(r.b64), u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            got += u8.length; btn.textContent = `${Math.min(99, Math.round(got / r.size * 100))}%`;
            return { u8, r };
          } catch (e) {
            if (/만료|확인/.test(e.message)) throw e;
            if (++tries >= 3) throw e;
            await new Promise(z => setTimeout(z, 1200 * tries));
          }
        }
      };
      btn.textContent = "0%";
      let first;
      while (!first) {
        try { first = await get(0); }
        catch (e) {
          if (!/만료|확인/.test(e.message)) throw e;
          try { sessionStorage.removeItem("sb_dl"); } catch (x) { }
          token = await getToken(m.fileName, true); if (!token) return;
        }
      }
      mime = first.r.mime || mime;
      const step = first.r.end + 1, size = first.r.size, parts = [first.u8], starts = [];
      for (let p = step; p < size; p += step) starts.push(p);
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(4, starts.length) }, async () => {
        while (next < starts.length) { const k = next++; parts[k + 1] = (await get(starts[k])).u8; }
      }));
      if (parts.reduce((n, p) => n + p.length, 0) !== size) throw new Error("파일이 완전히 받아지지 않았습니다. 다시 시도해 주세요.");
      const url = URL.createObjectURL(new Blob(parts, { type: mime }));
      const a = el("a", { href: url, download: m.fileName }); document.body.append(a); a.click(); a.remove();
      // 자동 저장이 막히는 브라우저 대비: 직접 누르는 저장 링크를 함께 띄움(10분 유지)
      const old = document.getElementById("dl-ready"); if (old) old.remove();
      const box = el("div", { id: "dl-ready", class: "dl-ready" },
        el("span", null, "다운로드가 시작되지 않으면 → "),
        el("a", { href: url, download: m.fileName }, `${m.fileName} 저장`),
        el("button", { type: "button", class: "ghost", onclick: () => box.remove() }, "닫기"));
      document.body.append(box);
      setTimeout(() => { URL.revokeObjectURL(url); box.remove(); }, 600000);
    } catch (e) { toast("내려받기 실패: " + e.message); }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  // ---------- 관리자 모드 ----------
  const adminToken = () => { try { return sessionStorage.getItem("sb_admin"); } catch (e) { return null; } };
  function setAdmin(on) {
    document.body.classList.toggle("admin", !!on);
    $("#admin-btn").textContent = on ? "관리자 모드 ON" : "관리자";
    if (on) loadRules();
    document.dispatchEvent(new CustomEvent("sb-admin", { detail: !!on }));
  }
  async function adminCall(body) {
    try { return await apiPost(Object.assign({ token: adminToken() }, body)); }
    catch (e) {
      if (/만료|로그인/.test(e.message)) { try { sessionStorage.removeItem("sb_admin"); } catch (x) { } setAdmin(false); toast("관리자 확인이 만료되었습니다. 다시 켜 주세요."); }
      throw e;
    }
  }
  async function hideItem(it, btn) {
    if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "정말 제외?"; setTimeout(() => { btn.classList.remove("arm"); btn.textContent = "제외"; }, 4000); return; }
    btn.disabled = true;
    try { await adminCall({ action: "hideItem", id: it.id }); const card = btn.closest(".item"); if (card) card.remove(); allItems = allItems.filter(x => x.id !== it.id); periodItems = periodItems.filter(x => x.id !== it.id); toast("제외했습니다."); }
    catch (e) { toast("제외 실패: " + e.message); btn.disabled = false; }
  }
  async function loadRules() {
    try { const r = (await apiGet({ action: "rules" })).rules || {}; $("#rule-inc").value = (r.include || []).join(", "); $("#rule-exc").value = (r.exclude || []).join(", "); }
    catch (e) { $("#rule-msg").textContent = "기준을 불러오지 못했습니다."; }
  }
  function initAdmin() {
    if (adminToken()) setAdmin(true);
    $("#admin-btn").addEventListener("click", async () => {
      if (document.body.classList.contains("admin")) { try { sessionStorage.removeItem("sb_admin"); } catch (e) { } setAdmin(false); return; }
      const t = await askPw("자료 제외·자동수집 기준·브리핑 편집", "admin");
      if (t) { setAdmin(true); toast("관리자 모드를 켰습니다."); }
    });
    $("#g-kw-save").addEventListener("click", async () => {
      const msg = $("#g-kw-msg"); msg.textContent = "저장 중…";
      try {
        const r = await adminCall({ action: "gongoKw", kw: $("#g-kw").value });
        gHide = { items: r.items || [], kw: r.kw || [] }; gongoArchive = null;
        applyHide(); renderHideAdmin(); renderGongo(); loaded.today = false;
        msg.textContent = `저장했습니다 (키워드 ${gHide.kw.length}개).`;
      } catch (e) { msg.textContent = "저장 실패: " + e.message; }
    });
    $("#rule-save").addEventListener("click", async () => {
      const msg = $("#rule-msg"); msg.textContent = "저장 중…";
      try { const r = await adminCall({ action: "setRules", include: $("#rule-inc").value, exclude: $("#rule-exc").value }); msg.textContent = `저장했습니다 (관심 ${r.rules.include.length}개 · 제외 ${r.rules.exclude.length}개). 다음 수집부터 적용됩니다.`; }
      catch (e) { msg.textContent = "저장 실패: " + e.message; }
    });
  }

  // ---------- 시작 ----------
  if (!API) $("#setup-notice").classList.remove("hidden");
  $$("#period-btns button").forEach(b => b.addEventListener("click", () => {
    period = b.dataset.p; $$("#period-btns button").forEach(x => x.classList.toggle("on", x === b)); renderStatus();
  }));
  // 일일 브리핑(briefing.js)에서 쓰는 공용 함수
  window.SB = { apiGet, staleGet, adminCall, toast, isAdmin: () => document.body.classList.contains("admin") };
  initUpload(); initFilters(); initReports(); initPicker(); initMeetings(); initAdmin();
  // 카카오톡 등 앱 안 브라우저는 파일 저장이 막힘 → 카카오톡이면 외부 브라우저로 다시 열기, 그 밖의 인앱 브라우저는 안내
  (function () {
    const ua = navigator.userAgent || "";
    if (/KAKAOTALK/i.test(ua)) { location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href); return; }
    if (/(NAVER\(inapp|Line\/|Instagram|FBAN|FBAV|; wv\))/i.test(ua)) {
      const n = $("#lock-note"); if (n) n.textContent = "⚠ 앱 안 브라우저에서는 내려받기가 안 됩니다. 크롬·엣지·사파리로 열어 주세요.";
    }
  })();
  // 주소 끝에 #meet-auth: 정기회의 탭을 열고 다운로드 패스워드 창을 바로 띄움(회의 직전 일괄 내려받기용)
  if (location.hash === "#meet-auth") setTimeout(() => {
    const t = document.querySelector('[data-tab="meet"]'); if (t) t.click();
    let have = null; try { have = sessionStorage.getItem("sb_dl"); } catch (e) { }
    if (!have) askPw("정기회의 자료 전체", "dl").then(tok => { if (tok) toast("확인되었습니다. 1시간 동안 패스워드 없이 내려받을 수 있습니다."); });
  }, 300);
  tick(); setInterval(tick, 30000);
  const start = (location.hash || "#today").slice(1);
  showTab(["today", "upload", "items", "reports", "meet", "diy"].includes(start) ? start : "today");
})();
