/* 일일 브리핑: 공개 JSON만 읽습니다. HTML 삽입 대신 textContent를 사용합니다. */
async function loadDailyBriefing() {
  const container = document.getElementById("daily-briefing");
  if (!container) return;
  try {
    const response = await fetch("./data/daily-briefing.json?t=" + Date.now(), {cache:"no-store"});
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!data || typeof data.content !== "string" || !data.content.trim()) throw new Error("Empty report");
    container.replaceChildren();
    const header = document.createElement("div");
    header.className = "briefing-header";
    const title = document.createElement("h2");
    title.textContent = data.title || "부동산 개발사업 Daily Briefing";
    const date = document.createElement("span");
    date.textContent = "기준일: " + (data.date || "미확인");
    // 자동 생성 상태: 마지막 생성이 26시간 안이면 가동중(매일 08:30 KST 생성)
    const gen = Date.parse(data.generated_at || "");
    const fresh = !isNaN(gen) && Date.now() - gen < 26 * 3600e3;
    const live = document.createElement("span");
    live.className = "auto-pill" + (fresh ? "" : " err");
    const dot = document.createElement("span"); dot.className = "pulse";
    live.append(dot, document.createTextNode(fresh ? "실시간 모니터링 가동중" : "자동 생성 지연 · 확인 필요"));
    live.title = "GitHub에서 매일 08:30 자동으로 웹 검색 후 브리핑을 생성합니다";
    const left = document.createElement("div"); left.className = "briefing-title";
    left.append(title, live);
    date.textContent += " · 매일 08:30 자동 생성";
    header.append(left, date);
    // 3단 구성: 핵심 요약(상단) / 시장정보(좌하) / 사업정보(우하)
    const sec = splitSections(data);
    const panel = (cls, label, md) => {
      const box = document.createElement("section"); box.className = "bf-panel " + cls;
      const h = document.createElement("h3"); h.className = "bf-label"; h.textContent = label;
      const body = document.createElement("div"); body.className = "briefing-body md";
      renderMd(body, md || "특이사항 없음");
      box.append(h, body); return box;
    };
    const grid = document.createElement("div"); grid.className = "bf-grid";
    const cols = document.createElement("div"); cols.className = "bf-cols";
    cols.append(panel("bf-market", "시장정보 · 정책·세제·금융", sec.market), panel("bf-biz", "사업정보 · 공급·공모·마감", sec.business));
    grid.append(panel("bf-sum", "핵심 요약", sec.summary), cols);
    container.append(header, grid);
    if (Array.isArray(data.sources) && data.sources.length) {
      const sources = document.createElement("details");
      sources.className = "briefing-sources";
      const heading = document.createElement("summary");
      heading.textContent = `공식자료 및 참고 출처 (${data.sources.length}건)`;
      sources.append(heading);
      for (const source of data.sources) {
        if (!source || typeof source.url !== "string") continue;
        let url;
        try { url = new URL(source.url); } catch { continue; }
        if (url.protocol !== "https:" && url.protocol !== "http:") continue;
        const link = document.createElement("a");
        link.href = url.href;
        link.textContent = source.title || url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        sources.append(link);
      }
      container.append(sources);
    }
  } catch (error) {
    container.replaceChildren();
    const live = document.createElement("span");
    live.className = "auto-pill err";
    const dot = document.createElement("span"); dot.className = "pulse";
    live.append(dot, document.createTextNode("브리핑 대기 · 확인 필요"));
    container.append(live, document.createTextNode(" 등록된 일일 브리핑이 없습니다. 자동 생성 후 표시됩니다."));
    console.warn("Daily briefing unavailable:", error);
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", loadDailyBriefing);
else loadDailyBriefing();

function renderMd(el, md) {
  if (window.marked && window.DOMPurify) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(md));
    el.querySelectorAll("a").forEach(a => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
  } else { el.classList.remove("md"); el.textContent = md; }
}
// 생성기가 나눠 준 summary/market/business 우선, 없으면 본문 ## 제목으로 분리(이전 형식 호환)
function splitSections(d) {
  if (d.summary || d.market || d.business) return { summary: d.summary, market: d.market, business: d.business };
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
