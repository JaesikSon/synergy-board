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
        el("span", { class: "item-meta" }, `${it.auto ? "국토교통부" : (it.company || "")} · ${(it.ts || "").replace("T", " ").slice(0, 16)}`)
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
    let items = [];
    try { periodItems = (await apiGet({ action: "list", days: 31 })).items || []; }
    catch (e) { periodItems = []; if (e.message !== "NO_API") toast("현황을 불러오지 못했습니다."); }
    const today = ymd(new Date());
    items = periodItems.filter(i => i.date === today);
    const human = items.filter(i => !i.auto);
    const sc = $("#today-stats"); sc.replaceChildren();
    [[items.length, "오늘 등록"], [human.filter(i => i.category === "biz").length, "사업정보"],
     [human.filter(i => i.category === "policy").length, "시장·정책"], [items.filter(i => i.auto).length, "자동수집", "auto"]]
      .forEach(([n, l, c]) => sc.append(el("div", { class: "stat" + (c ? " " + c : "") }, el("div", { class: "n" }, String(n)), el("div", { class: "l" }, l))));
    renderStatus();
    loadAutoStatus();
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
    const savedCo = store("sb_company");
    if (savedCo) sel.value = savedCo;
    store("sb_code", null);

    f.addEventListener("submit", async ev => {
      ev.preventDefault();
      const out = $("#upload-result"); out.replaceChildren();
      const file = f.file.files[0];
      if (!file && !f.url.value.trim() && !f.text.value.trim()) { out.append(el("div", { class: "result-err" }, "파일·링크·본문 중 하나 이상 입력하세요.")); return; }
      if (file && file.size > CFG.MAX_FILE_MB * 1048576) { out.append(el("div", { class: "result-err" }, `파일이 ${CFG.MAX_FILE_MB}MB를 넘습니다. PDF로 저장하거나 나눠 올려 주세요.`)); return; }
      const body = {
        action: "upload", company: sel.value, category: f.category.value,
        title: f.title.value.trim(), memo: f.memo.value.trim(), url: f.url.value.trim(), text: f.text.value.trim()
      };
      if (file) body.file = { name: file.name, mime: file.type || "application/octet-stream", b64: await toB64(file) };
      const btn = $("#upload-btn"); btn.disabled = true; btn.textContent = "올리는 중… (AI 요약 포함 최대 1분)";
      try {
        const r = await apiPost(body);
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
      (!q || [i.title, i.memo, ...cleanSummary(i.summary)].join(" ").toLowerCase().includes(q)));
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

  let gongoPromise = null;
  function fetchGongo() {
    if (!gongoPromise) gongoPromise = fetch(CFG.GONGO_URL + "?t=" + Date.now()).then(r => r.json()).then(j => {
      const all = (j.items || []).filter(i => i.kind !== "결과");
      gongoAllCount = all.length; gongoUpdated = j.updated || "-";
      gongo = all.filter(pass).map(withArea).filter(bigEnough);
      return gongo;
    }).catch(e => { gongoPromise = null; throw e; });
    return gongoPromise;
  }
  async function loadGongo() {
    $("#gongo-link").href = CFG.GONGO_SITE;
    try {
      await fetchGongo();
      const sidos = [...new Set(gongo.map(i => i.sido).filter(Boolean))].sort();
      sidos.forEach(s => $("#g-sido").append(el("option", { value: s }, s)));
      renderGongo();
    } catch (e) { $("#gongo-meta").textContent = "공고보드 데이터를 불러오지 못했습니다. 잠시 후 다시 시도하세요."; }
  }
  async function loadArchive() {
    if (gongoArchive) return gongoArchive;
    try {
      const a = await fetch(CFG.GONGO_ARCHIVE_URL + "?t=" + Date.now()).then(r => r.json());
      gongoArchive = (a.items || []).filter(pass).map(withArea).filter(bigEnough);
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
      tb.replaceChildren(el("tr", null, el("td", { colspan: "8", class: "c muted" }, "불러오는 중…")));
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
    if (!list.length) { tb.append(el("tr", null, el("td", { colspan: "8", class: "c muted" }, "해당 공고가 없습니다."))); return; }
    list.forEach(i => {
      const u = safeUrl(i.url);
      const endCell = view === "closed"
        ? el("td", { class: "c" }, (i.closed || i.end || "-").slice(0, 10), resultText(i) ? el("div", { class: "muted small" }, resultText(i)) : null)
        : el("td", { class: "c" }, i.end || "-");
      tb.append(el("tr", null,
        el("td", { class: "c" }, i.ot || i.src || ""), el("td", { class: "c" }, i.cat || ""), el("td", null, i.title || ""), el("td", { class: "c" }, i.sido || ""),
        el("td", { class: "c" }, i._py == null ? el("span", { class: "muted" }, "미확인") : Math.round(i._py).toLocaleString()),
        el("td", { class: "c" }, i.posted || ""), endCell,
        el("td", { class: "c" }, u ? el("a", { href: u, target: "_blank", rel: "noopener" }, "열기") : "")));
    });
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

  // ---------- 시작 ----------
  if (!API) $("#setup-notice").classList.remove("hidden");
  $$("#period-btns button").forEach(b => b.addEventListener("click", () => {
    period = b.dataset.p; $$("#period-btns button").forEach(x => x.classList.toggle("on", x === b)); renderStatus();
  }));
  initUpload(); initFilters(); initReports(); initPicker();
  tick(); setInterval(tick, 30000);
  const start = (location.hash || "#today").slice(1);
  showTab(["today", "upload", "items", "reports", "gongo"].includes(start) ? start : "today");
})();
