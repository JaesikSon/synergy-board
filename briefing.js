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
    const body = document.createElement("div");
    body.className = "briefing-body";
    // 마크다운(제목·굵게·목록)을 정리된 화면으로: marked + DOMPurify, 없으면 원문 그대로
    if (window.marked && window.DOMPurify) {
      body.classList.add("md");
      body.innerHTML = DOMPurify.sanitize(marked.parse(data.content));
      body.querySelectorAll("a").forEach(a => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    } else body.textContent = data.content;
    container.append(header, body);
    if (Array.isArray(data.sources) && data.sources.length) {
      const sources = document.createElement("div");
      sources.className = "briefing-sources";
      const heading = document.createElement("h3");
      heading.textContent = "공식자료 및 참고 출처";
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
