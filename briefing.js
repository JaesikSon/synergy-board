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
    header.append(title, date);
    const body = document.createElement("div");
    body.className = "briefing-body";
    body.textContent = data.content;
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
    container.textContent = "등록된 일일 브리핑이 없습니다. 자동 생성 후 표시됩니다.";
    console.warn("Daily briefing unavailable:", error);
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", loadDailyBriefing);
else loadDailyBriefing();
