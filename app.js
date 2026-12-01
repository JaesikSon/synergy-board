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

  async function apiGet(params) {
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
    return j;
  }

  // ---------- 탭 ----------
  const loaded = {};
  function showTab(name) {
    $$("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
    $$(".panel").forEach(p => p.classList.toggle("hidden", p.id !== "tab-" + name));
    if (!loaded[name]) { loaded[name] = true; ({ today: loadToday, items: loadItems, reports: loadReports, gongo: loadGongo })[name]?.(); }
    try { history.replaceState(null, "", "#" + name); } catch (e) { }
  }
  $$("#tabs button").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));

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
  function itemCard(it) {
    const facts = it.facts && typeof it.facts === "object" ? Object.entries(it.facts).filter(([, v]) => v) : [];
    const sum = Array.isArray(it.summary) ? it.summary : [];
    const links = [];
    if (safeUrl(it.fileUrl)) links.push(el("a", { href: it.fileUrl, target: "_blank", rel: "noopener" }, "원문 파일" + (it.fileName ? ` (${it.fileName})` : "")));
    if (safeUrl(it.url)) links.push(el("a", { href: it.url, target: "_blank", rel: "noopener" }, "원문 링크"));
    return el("div", { class: "item" },
      el("div", { class: "item-head" },
        el("span", { class: "badge " + (it.category === "policy" ? "policy" : "biz") }, catName(it.category)),
        el("span", { class: "item-title" }, it.title || "(제목 없음)"),
        el("span", { class: "item-meta" }, `${it.company || ""} · ${(it.ts || "").replace("T", " ").slice(0, 16)}`)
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
  async function loadToday() {
    const tb = $("#status-table tbody");
    tb.replaceChildren();
    let items = [];
    try { items = (await apiGet({ action: "list", days: 1 })).items || []; }
    catch (e) { if (e.message !== "NO_API") toast("현황을 불러오지 못했습니다."); }
    const now = new Date();
    const [h, m] = (CFG.DEADLINE || "17:00").split(":").map(Number);
    const past = now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
    CFG.COMPANIES.forEach(c => {
      const mine = items.filter(i => i.company === c);
      const b = mine.filter(i => i.category === "biz").length, p = mine.filter(i => i.category === "policy").length;
      const st = mine.length ? el("span", { class: "badge ok" }, "등록") : el("span", { class: "badge " + (past ? "no" : "wait") }, past ? "미등록" : "대기");
      tb.append(el("tr", null, el("td", null, c), el("td", { class: "c" }, String(b)), el("td", { class: "c" }, String(p)), el("td", { class: "c" }, st)));
    });
    renderItems($("#today-items"), items, API ? "오늘 올라온 자료가 아직 없습니다." : "보드 저장소 연결 후 표시됩니다.");
    const lr = $("#latest-report");
    try {
      const reps = (await apiGet({ action: "reports" })).reports || [];
      if (!reps.length) { lr.textContent = "아직 만들어진 보고서가 없습니다."; return; }
      const r = await apiGet({ action: "report", id: reps[0].id });
      lr.classList.remove("muted");
      lr.innerHTML = md(r.report.markdown);
    } catch (e) { lr.textContent = API ? "보고서를 불러오지 못했습니다." : "보드 저장소 연결 후 표시됩니다."; }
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
    const savedCo = store("sb_company"), savedCode = store("sb_code");
    if (savedCo) sel.value = savedCo;
    if (savedCode) f.code.value = savedCode;

    f.addEventListener("submit", async ev => {
      ev.preventDefault();
      const out = $("#upload-result"); out.replaceChildren();
      const file = f.file.files[0];
      if (!file && !f.url.value.trim() && !f.text.value.trim()) { out.append(el("div", { class: "result-err" }, "파일·링크·본문 중 하나 이상 입력하세요.")); return; }
      if (file && file.size > CFG.MAX_FILE_MB * 1048576) { out.append(el("div", { class: "result-err" }, `파일이 ${CFG.MAX_FILE_MB}MB를 넘습니다. PDF로 저장하거나 나눠 올려 주세요.`)); return; }
      const body = {
        action: "upload", code: f.code.value.trim(), company: sel.value, category: f.category.value,
        title: f.title.value.trim(), memo: f.memo.value.trim(), url: f.url.value.trim(), text: f.text.value.trim()
      };
      if (file) body.file = { name: file.name, mime: file.type || "application/octet-stream", b64: await toB64(file) };
      const btn = $("#upload-btn"); btn.disabled = true; btn.textContent = "올리는 중… (AI 요약 포함 최대 1분)";
      try {
        const r = await apiPost(body);
        if (f.remember.checked) { store("sb_company", sel.value); store("sb_code", body.code); } else { store("sb_company", null); store("sb_code", null); }
        out.append(el("div", { class: "result-ok" }, "등록했습니다."), itemCard(r.item));
        const keepCo = sel.value, keepCode = f.code.value;
        f.reset(); sel.value = keepCo; f.code.value = keepCode;
        loaded.today = false; loaded.items = false;
      } catch (e) {
        out.append(el("div", { class: "result-err" }, e.message === "NO_API" ? "보드 저장소가 아직 연결되지 않았습니다." : "등록 실패: " + e.message));
      } finally { btn.disabled = false; btn.textContent = "올리기"; }
    });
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
    try { allItems = (await apiGet({ action: "list", days: $("#f-days").value })).items || []; }
    catch (e) { allItems = []; box.replaceChildren(el("div", { class: "empty" }, e.message === "NO_API" ? "보드 저장소 연결 후 표시됩니다." : "목록을 불러오지 못했습니다.")); return; }
    filterItems();
  }
  function filterItems() {
    const co = $("#f-company").value, cat = $("#f-cat").value, q = $("#f-q").value.trim().toLowerCase();
    const list = allItems.filter(i => (!co || i.company === co) && (!cat || i.category === cat) &&
      (!q || [i.title, i.memo, ...(i.summary || [])].join(" ").toLowerCase().includes(q)));
    renderItems($("#items-list"), list, "조건에 맞는 자료가 없습니다.");
  }

  // ---------- 보고서 ----------
  let reports = [], repType = "";
  async function loadReports() {
    const ul = $("#report-list");
    ul.replaceChildren(el("li", { class: "muted" }, "불러오는 중…"));
    try { reports = (await apiGet({ action: "reports" })).reports || []; }
    catch (e) { ul.replaceChildren(el("li", { class: "muted" }, e.message === "NO_API" ? "보드 저장소 연결 후 표시됩니다." : "목록을 불러오지 못했습니다.")); return; }
    renderReportList();
    if (reports.length) openReport(reports[0].id);
  }
  const typeName = { daily: "일간", weekly: "주간", monthly: "월간" };
  function renderReportList() {
    const ul = $("#report-list"); ul.replaceChildren();
    const list = reports.filter(r => !repType || r.type === repType);
    if (!list.length) { ul.append(el("li", { class: "muted" }, "보고서가 없습니다.")); return; }
    list.forEach(r => ul.append(el("li", { "data-id": r.id, onclick: () => openReport(r.id) },
      el("span", { class: "badge biz" }, typeName[r.type] || r.type), el("span", null, r.period))));
  }
  async function openReport(id) {
    $$("#report-list li").forEach(li => li.classList.toggle("on", li.dataset.id === id));
    const v = $("#report-view"); v.textContent = "불러오는 중…"; v.classList.add("muted");
    try {
      const r = (await apiGet({ action: "report", id })).report;
      $("#report-title").textContent = `${typeName[r.type] || ""} 보고서 · ${r.period}`;
      v.classList.remove("muted"); v.innerHTML = md(r.markdown);
    } catch (e) { v.textContent = "보고서를 불러오지 못했습니다."; }
  }
  function initReports() {
    $$("#rep-filter button").forEach(b => b.addEventListener("click", () => {
      repType = b.dataset.type; $$("#rep-filter button").forEach(x => x.classList.toggle("on", x === b)); renderReportList();
    }));
    $("#print-btn").addEventListener("click", () => window.print());
    const gf = $("#gen-form");
    const saved = store("sb_code"); if (saved) gf.code.value = saved;
    gf.addEventListener("submit", async ev => {
      ev.preventDefault();
      const out = $("#gen-result"); out.textContent = "만드는 중… (1~2분)";
      const btn = gf.querySelector("button"); btn.disabled = true;
      try { const r = await apiPost({ action: "generate", type: gf.type.value, code: gf.code.value.trim() }); out.textContent = "완료"; loaded.reports = true; await loadReports(); openReport(r.id); }
      catch (e) { out.textContent = e.message === "NO_API" ? "보드 저장소가 아직 연결되지 않았습니다." : "실패: " + e.message; }
      finally { btn.disabled = false; }
    });
  }

  // ---------- 공공택지 공고 ----------
  let gongo = [];
  async function loadGongo() {
    $("#gongo-link").href = CFG.GONGO_SITE;
    try {
      const j = await fetch(CFG.GONGO_URL + "?t=" + Date.now()).then(r => r.json());
      const all = (j.items || []).filter(i => i.kind !== "결과");
      gongo = all.filter(i => (CFG.GONGO_CATS || []).includes(i.cat)).map(i => Object.assign({}, i, { _py: siteArea(i) }))
        .filter(i => i._py == null || i._py >= (CFG.GONGO_MIN_PYEONG || 0));
      $("#gongo-meta").textContent = `공고보드 갱신: ${j.updated || "-"} · ${(CFG.GONGO_CATS || []).join("·")} 중 대지면적 ${Number(CFG.GONGO_MIN_PYEONG || 0).toLocaleString()}평 이상 ${gongo.length}건 (전체 ${all.length}건)`;
      const sidos = [...new Set(gongo.map(i => i.sido).filter(Boolean))].sort();
      sidos.forEach(s => $("#g-sido").append(el("option", { value: s }, s)));
      renderGongo();
    } catch (e) { $("#gongo-meta").textContent = "공고보드 데이터를 불러오지 못했습니다. 잠시 후 다시 시도하세요."; }
  }
  // 대지면적(평): 필지 목록이 있으면 가장 큰 필지, 없으면 공고 면적. 둘 다 없으면 null(면적 미확인)
  function siteArea(i) {
    const plots = ((i.sum && i.sum.plots) || []).map(p => Number(p.area)).filter(n => n > 0);
    const m2 = plots.length ? Math.max(...plots) : (Number(i.area) > 0 ? Number(i.area) : null);
    return m2 == null ? null : m2 / 3.305785;
  }
  function renderGongo() {
    const view = $("#g-view").value, sido = $("#g-sido").value;
    const today = ymd(new Date());
    const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return ymd(x); };
    let list = gongo.filter(i => !sido || i.sido === sido);
    if (view === "new") list = list.filter(i => (i.first_seen || i.posted || "").slice(0, 10) >= add(today, -3));
    else if (view === "soon") list = list.filter(i => i.end && i.end >= today && i.end <= add(today, 7));
    else list = list.filter(i => !i.end || i.end >= today);
    list.sort((a, b) => view === "new" ? String(b.first_seen || b.posted).localeCompare(String(a.first_seen || a.posted)) : String(a.end || "9").localeCompare(String(b.end || "9")));
    const tb = $("#gongo-table tbody"); tb.replaceChildren();
    if (!list.length) { tb.append(el("tr", null, el("td", { colspan: "8", class: "c muted" }, "해당 공고가 없습니다."))); return; }
    list.forEach(i => {
      const u = safeUrl(i.url);
      tb.append(el("tr", null,
        el("td", { class: "c" }, i.ot || i.src || ""), el("td", { class: "c" }, i.cat || ""), el("td", null, i.title || ""), el("td", { class: "c" }, i.sido || ""),
        el("td", { class: "c" }, i._py == null ? el("span", { class: "muted" }, "미확인") : Math.round(i._py).toLocaleString()),
        el("td", { class: "c" }, i.posted || ""), el("td", { class: "c" }, i.end || "-"),
        el("td", { class: "c" }, u ? el("a", { href: u, target: "_blank", rel: "noopener" }, "열기") : "")));
    });
  }
  $("#g-view").addEventListener("change", renderGongo);
  $("#g-sido").addEventListener("change", renderGongo);

  // ---------- 시작 ----------
  if (!API) $("#setup-notice").classList.remove("hidden");
  initUpload(); initFilters(); initReports();
  tick(); setInterval(tick, 30000);
  const start = (location.hash || "#today").slice(1);
  showTab(["today", "upload", "items", "reports", "gongo"].includes(start) ? start : "today");
})();
