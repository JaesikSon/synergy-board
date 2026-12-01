/**
 * 시너지협의체 정보공유 보드 — 서버(Google Apps Script)
 *
 * 하는 일
 *  - 보드 홈페이지에서 올린 자료(파일·링크·본문)를 Google Drive·Sheets에 저장
 *  - 올릴 때마다 Claude API로 3줄 요약 + 핵심항목 추출
 *  - 평일 17:30 일간 보고서, 금요일 주간, 월 마지막 평일 월간 보고서 자동 작성
 *  - 평일 아침(08:30 전) 최신 보고서를 메일로 공지
 *
 * 처음 한 번: 스크립트 속성 입력 → setup() 실행 → 웹 앱 배포. 자세한 순서는 apps-script/설치안내.md
 */

const CFG = {
  ITEMS: 'items',
  REPORTS: 'reports',
  ITEM_COLS: ['id', 'ts', 'date', 'company', 'category', 'title', 'memo', 'url', 'fileName', 'fileId', 'fileUrl', 'status', 'summary', 'facts'],
  REPORT_COLS: ['id', 'type', 'period', 'start', 'end', 'created', 'markdown'],
  DEFAULT_MODEL: 'claude-sonnet-5-5',
  GONGO_URL: 'https://jaesikson.github.io/gongo-board/data/notices.json',
  CATEGORY: { biz: '사업정보', policy: '시장·정책' },
  MAX_TEXT: 60000
};

// ---------------- 설정·준비 ----------------
function prop_(k, def) { const v = PropertiesService.getScriptProperties().getProperty(k); return v == null || v === '' ? def : v; }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }
const TZ = () => Session.getScriptTimeZone() || 'Asia/Seoul';
const fmt_ = (d, p) => Utilities.formatDate(d, TZ(), p);

/** 처음 한 번 실행: 폴더·시트 만들고 자동 실행(트리거)을 등록합니다. */
function setup() {
  if (!prop_('FOLDER_ID')) setProp_('FOLDER_ID', DriveApp.createFolder('시너지협의체 정보공유 원문').getId());
  if (!prop_('SHEET_ID')) {
    const ss = SpreadsheetApp.create('시너지협의체 정보공유 목록');
    const s1 = ss.getSheets()[0]; s1.setName(CFG.ITEMS); s1.appendRow(CFG.ITEM_COLS); s1.setFrozenRows(1);
    const s2 = ss.insertSheet(CFG.REPORTS); s2.appendRow(CFG.REPORT_COLS); s2.setFrozenRows(1);
    DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(prop_('FOLDER_ID')));
    setProp_('SHEET_ID', ss.getId());
  }
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('eveningJob').timeBased().everyDays(1).atHour(17).nearMinute(30).create();
  ScriptApp.newTrigger('morningJob').timeBased().everyDays(1).atHour(8).nearMinute(10).create();
  const miss = ['CLAUDE_API_KEY', 'UPLOAD_CODE', 'MAIL_TO', 'BOARD_URL'].filter(k => !prop_(k));
  Logger.log('준비 완료. 폴더: %s / 시트: %s', prop_('FOLDER_ID'), prop_('SHEET_ID'));
  if (miss.length) Logger.log('아직 비어 있는 스크립트 속성: ' + miss.join(', '));
}

function sheet_(name) { return SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(name); }
function rows_(name, cols) {
  const v = sheet_(name).getDataRange().getValues(); v.shift();
  return v.filter(r => r[0]).map(r => { const o = {}; cols.forEach((c, i) => o[c] = r[i]); return o; });
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function dateStr_(v) { return v instanceof Date ? fmt_(v, 'yyyy-MM-dd') : String(v || ''); }
function tsStr_(v) { return v instanceof Date ? fmt_(v, "yyyy-MM-dd'T'HH:mm:ss") : String(v || ''); }
function parse_(s, def) { try { return s ? JSON.parse(s) : def; } catch (e) { return def; } }
function pubItem_(r) {
  return { id: r.id, ts: tsStr_(r.ts), date: dateStr_(r.date), company: r.company, category: r.category, title: r.title, memo: r.memo,
    url: r.url, fileName: r.fileName, fileUrl: r.fileUrl, status: r.status, summary: parse_(r.summary, []), facts: parse_(r.facts, {}) };
}

// ---------------- 웹 앱 ----------------
function doGet(e) {
  try {
    const p = e.parameter || {};
    if (p.action === 'list') {
      const days = Math.max(1, Math.min(400, Number(p.days) || 7));
      const from = new Date(); from.setDate(from.getDate() - (days - 1));
      const fromStr = fmt_(from, 'yyyy-MM-dd');
      const items = rows_(CFG.ITEMS, CFG.ITEM_COLS).map(pubItem_).filter(i => i.date >= fromStr).sort((a, b) => b.ts.localeCompare(a.ts));
      return json_({ ok: true, items });
    }
    if (p.action === 'reports') {
      const reports = rows_(CFG.REPORTS, CFG.REPORT_COLS).map(r => ({ id: r.id, type: r.type, period: r.period, created: tsStr_(r.created) }))
        .sort((a, b) => b.created.localeCompare(a.created));
      return json_({ ok: true, reports });
    }
    if (p.action === 'report') {
      const r = rows_(CFG.REPORTS, CFG.REPORT_COLS).find(x => x.id === p.id);
      if (!r) return json_({ ok: false, error: '보고서를 찾을 수 없습니다.' });
      return json_({ ok: true, report: { id: r.id, type: r.type, period: r.period, created: tsStr_(r.created), markdown: r.markdown } });
    }
    return json_({ ok: true, service: 'synergy-board' });
  } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents || '{}');
    if (!b.code || b.code !== prop_('UPLOAD_CODE')) return json_({ ok: false, error: '접속코드가 맞지 않습니다.' });
    if (b.action === 'upload') return json_({ ok: true, item: upload_(b) });
    if (b.action === 'generate') {
      const r = makeReport_(b.type || 'daily', new Date());
      return json_({ ok: true, id: r.id });
    }
    return json_({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
}

// ---------------- 올리기 + 건별 요약 ----------------
function upload_(b) {
  if (!b.company || !b.title) throw new Error('회사와 제목은 필수입니다.');
  if (!CFG.CATEGORY[b.category]) throw new Error('분류가 올바르지 않습니다.');
  if (!b.file && !b.url && !b.text) throw new Error('파일·링크·본문 중 하나는 필요합니다.');
  const now = new Date();
  const id = fmt_(now, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 6);
  let fileName = '', fileId = '', fileUrl = '', blob = null;
  if (b.file && b.file.b64) {
    const folder = dayFolder_(now);
    blob = Utilities.newBlob(Utilities.base64Decode(b.file.b64), b.file.mime || 'application/octet-stream', b.file.name || 'file');
    const f = folder.createFile(blob).setName(`[${b.company}] ${b.file.name}`);
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { }
    fileName = b.file.name; fileId = f.getId(); fileUrl = f.getUrl();
  }
  const row = { id, ts: fmt_(now, "yyyy-MM-dd'T'HH:mm:ss"), date: fmt_(now, 'yyyy-MM-dd'), company: b.company, category: b.category,
    title: b.title, memo: b.memo || '', url: b.url || '', fileName, fileId, fileUrl, status: 'pending', summary: '[]', facts: '{}' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { sheet_(CFG.ITEMS).appendRow(CFG.ITEM_COLS.map(c => row[c])); } finally { lock.releaseLock(); }

  try {
    const s = summarizeItem_(b, blob);
    row.summary = JSON.stringify(s.summary || []); row.facts = JSON.stringify(s.facts || {}); row.status = 'done';
  } catch (err) { row.status = 'error'; console.error(err); }
  updateRow_(id, { status: row.status, summary: row.summary, facts: row.facts });
  return pubItem_(row);
}

function dayFolder_(d) {
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const name = fmt_(d, 'yyyy-MM');
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

function updateRow_(id, patch) {
  const sh = sheet_(CFG.ITEMS);
  const ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues().map(r => r[0]);
  const i = ids.indexOf(id); if (i < 0) return;
  Object.keys(patch).forEach(k => sh.getRange(i + 2, CFG.ITEM_COLS.indexOf(k) + 1).setValue(patch[k]));
}

function summarizeItem_(b, blob) {
  const content = [];
  const mime = blob ? blob.getContentType() : '';
  if (blob && mime === 'application/pdf') {
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Utilities.base64Encode(blob.getBytes()) } });
  } else if (blob && /^image\/(png|jpeg|gif|webp)$/.test(mime)) {
    content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: Utilities.base64Encode(blob.getBytes()) } });
  } else if (blob && /^text\//.test(mime)) {
    content.push({ type: 'text', text: '첨부 원문:\n' + blob.getDataAsString().slice(0, CFG.MAX_TEXT) });
  }
  if (b.url) {
    const fetched = fetchUrl_(b.url);
    if (fetched) content.push(fetched);
  }
  if (b.text) content.push({ type: 'text', text: '붙여넣은 본문:\n' + String(b.text).slice(0, CFG.MAX_TEXT) });
  const unsupported = blob && !content.length ? `(첨부 파일 형식 ${b.file.name}은 직접 읽을 수 없어 제목·메모만으로 요약)` : '';
  content.push({ type: 'text', text:
`당신은 부동산 개발회사 시너지협의체의 정보 담당자입니다. 위 원문을 경영진 보고용으로 정리하세요.
분류: ${CFG.CATEGORY[b.category]} / 등록 회사: ${b.company} / 제목: ${b.title} / 메모: ${b.memo || '-'} ${unsupported}

아래 JSON 하나만 출력하세요(설명·코드블록 없이).
{"summary":["핵심 1문장","핵심 1문장","핵심 1문장"],
 "facts":{"위치":"","면적·규모":"","가격·금액":"","일정":"","대상·조건":"","세제·제도 변경":"","시행시기":""}}
- summary는 정확히 3개, 각 60자 이내, 숫자·날짜를 살려서.
- facts는 원문에 있는 항목만 채우고 없는 항목은 빈 문자열.
- 원문에 없는 내용을 추측하지 마세요.` });
  const text = claude_(content, 1200);
  const m = text.match(/\{[\s\S]*\}/);
  const out = m ? JSON.parse(m[0]) : { summary: [text.slice(0, 200)], facts: {} };
  Object.keys(out.facts || {}).forEach(k => { if (!out.facts[k]) delete out.facts[k]; });
  return out;
}

function fetchUrl_(url) {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() >= 400) return { type: 'text', text: `원문 링크(${url})를 열지 못했습니다.` };
    const ct = String(r.getHeaders()['Content-Type'] || '');
    const blob = r.getBlob();
    if (/pdf/i.test(ct) && blob.getBytes().length < 20 * 1048576)
      return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Utilities.base64Encode(blob.getBytes()) } };
    const html = r.getContentText();
    const txt = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    return { type: 'text', text: `원문 링크(${url}) 본문:\n` + txt.slice(0, CFG.MAX_TEXT) };
  } catch (e) { return { type: 'text', text: `원문 링크(${url})를 열지 못했습니다.` }; }
}

function claude_(content, maxTokens) {
  const key = prop_('CLAUDE_API_KEY'); if (!key) throw new Error('CLAUDE_API_KEY가 없습니다.');
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: prop_('MODEL', CFG.DEFAULT_MODEL), max_tokens: maxTokens || 2000, messages: [{ role: 'user', content }] })
  });
  const j = JSON.parse(res.getContentText());
  if (res.getResponseCode() >= 300) throw new Error('Claude API 오류: ' + (j.error && j.error.message || res.getResponseCode()));
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
}

// ---------------- 보고서 ----------------
function period_(type, base) {
  const d = new Date(base); const s = new Date(d), e = new Date(d);
  if (type === 'weekly') { const dow = (d.getDay() + 6) % 7; s.setDate(d.getDate() - dow); }
  else if (type === 'monthly') { s.setDate(1); }
  else if (type === 'daily') {
    // 월요일 일간 보고서는 주말 등록분까지 포함
    if (d.getDay() === 1) s.setDate(d.getDate() - 2);
  }
  const start = fmt_(s, 'yyyy-MM-dd'), end = fmt_(e, 'yyyy-MM-dd');
  const wk = '일월화수목금토'.charAt(d.getDay());
  const label = type === 'monthly' ? fmt_(d, 'yyyy년 M월') : (start === end ? `${fmt_(d, 'yyyy.MM.dd')} (${wk})` : `${fmt_(s, 'yyyy.MM.dd')} ~ ${fmt_(e, 'MM.dd')}`);
  return { start, end, label };
}

function makeReport_(type, base) {
  const p = period_(type, base);
  const items = rows_(CFG.ITEMS, CFG.ITEM_COLS).map(pubItem_).filter(i => i.date >= p.start && i.date <= p.end);
  const gongo = gongoFor_(p, type);
  const name = { daily: '일간', weekly: '주간', monthly: '월간' }[type] || type;
  const lines = items.map((i, n) => `[${n + 1}] (${CFG.CATEGORY[i.category]}) ${i.company} | ${i.title}${i.memo ? ' | 메모: ' + i.memo : ''}
  요약: ${(i.summary || []).join(' / ')}
  핵심: ${Object.entries(i.facts || {}).map(([k, v]) => k + '=' + v).join('; ')}
  원문: ${i.fileUrl || i.url || '-'}`).join('\n');
  const g = gongo.map(x => `- [${x.org}] ${x.title} | ${x.sido || ''} | 게시 ${x.posted || '-'} | 마감 ${x.end || '-'} | ${x.url || ''}`).join('\n');

  const prompt =
`시너지협의체(코리아디앤아이·코리아자산운용·코리아신탁·BS한양·BS산업) ${name} 정보 보고서를 작성하세요.
기간: ${p.label}
경영진이 08:30~09:00에 5분 안에 읽는 보고서입니다. 한국어, Markdown으로만 출력하세요.

구성(이 순서와 제목 그대로):
# 시너지협의체 ${name} 정보 보고 (${p.label})
## 1. 핵심 요약 — 3~5개 불릿, 가장 중요한 것부터, 숫자·날짜 포함
## 2. 사업정보 — 공공택지 등 공급 정보. 표(구분 | 내용 | 일정 | 제공사)로 정리 후 필요 시 짧은 설명
## 3. 시장·정책 — 공급대책·세제대책·시장동향. 항목별 2~3줄, 우리 사업에 미치는 영향 한 줄
## 4. 공공택지 공고 — 아래 공고보드 목록에서 신규·마감임박 중심으로 표(기관 | 공고명 | 지역 | 마감 | 원문). 원문은 [열기](링크) 형식
## 5. 시사점 및 검토 제안 — 시너지협의체에서 검토할 만한 건 2~3개와 담당 제안(회사명)
${type !== 'daily' ? '## 6. 기간 중 흐름 — 주간/월간 반복 주제, 정책 변화 추이' : ''}

규칙: 아래 자료에 없는 사실을 만들지 마세요. 자료가 없는 절은 "해당 기간 등록 자료 없음"이라고 쓰세요. 각 항목 끝에 출처를 [자료번호] 또는 기관명으로 붙이세요. 원문 링크가 있으면 [원문](링크)로 붙이세요.

[각사 등록 자료 ${items.length}건]
${lines || '(없음)'}

[공고보드 공공택지 공고 ${gongo.length}건]
${g || '(없음)'}`;

  const md = items.length || gongo.length ? claude_([{ type: 'text', text: prompt }], 4000)
    : `# 시너지협의체 ${name} 정보 보고 (${p.label})\n\n해당 기간 등록 자료와 신규 공고가 없습니다.`;
  const id = `${type}-${p.end}-${fmt_(new Date(), 'HHmmss')}`;
  const sh = sheet_(CFG.REPORTS);
  sh.appendRow([id, type, p.label, p.start, p.end, fmt_(new Date(), "yyyy-MM-dd'T'HH:mm:ss"), md]);
  return { id, markdown: md, label: p.label };
}

function gongoFor_(p, type) {
  try {
    const j = JSON.parse(UrlFetchApp.fetch(CFG.GONGO_URL, { muteHttpExceptions: true }).getContentText());
    const soon = new Date(p.end); soon.setDate(soon.getDate() + 7);
    const soonStr = fmt_(soon, 'yyyy-MM-dd');
    return (j.items || []).filter(x => x.kind !== '결과').filter(x => {
      const seen = String(x.first_seen || x.posted || '').slice(0, 10);
      const isNew = seen >= p.start && seen <= p.end;
      const closing = x.end && x.end >= p.end && x.end <= soonStr;
      return isNew || (type === 'daily' && closing);
    }).map(x => ({ org: x.ot || x.src || x.org, title: x.title, sido: x.sido, posted: x.posted, end: x.end, url: x.url })).slice(0, 40);
  } catch (e) { return []; }
}

// ---------------- 자동 실행 ----------------
function isWeekday_(d) { const w = d.getDay(); return w >= 1 && w <= 5; }
function isLastWeekdayOfMonth_(d) {
  const n = new Date(d); do { n.setDate(n.getDate() + 1); } while (!isWeekday_(n));
  return n.getMonth() !== d.getMonth();
}

/** 매일 17:30 전후 실행: 일간(평일), 주간(금), 월간(월 마지막 평일) */
function eveningJob() {
  const d = new Date(); if (!isWeekday_(d)) return;
  makeReport_('daily', d);
  if (d.getDay() === 5) makeReport_('weekly', d);
  if (isLastWeekdayOfMonth_(d)) makeReport_('monthly', d);
}

/** 매일 08:00~08:20 실행: 최신 보고서를 메일로 공지 */
function morningJob() {
  const d = new Date(); if (!isWeekday_(d)) return;
  const to = prop_('MAIL_TO'); if (!to) return;
  const reps = rows_(CFG.REPORTS, CFG.REPORT_COLS).sort((a, b) => tsStr_(b.created).localeCompare(tsStr_(a.created)));
  const daily = reps.find(r => r.type === 'daily'); if (!daily) return;
  const extra = reps.filter(r => r.type !== 'daily' && tsStr_(r.created) >= tsStr_(daily.created).slice(0, 10));
  const board = prop_('BOARD_URL', '');
  const html = [daily].concat(extra).map(r => mdToHtml_(r.markdown)).join('<hr>') +
    (board ? `<p style="margin-top:20px">자료 올리기·전체 보고서: <a href="${board}">${board}</a></p>` : '');
  MailApp.sendEmail({ to, subject: `[시너지협의체] 정보 보고 ${daily.period}`, htmlBody: `<div style="font-family:'Malgun Gothic',sans-serif;font-size:14px;line-height:1.6">${html}</div>`, name: '시너지협의체 정보공유 보드' });
}

/** 수동 실행용: 오늘 일간 보고서를 지금 만들고 메일 미리보기를 나에게 보냅니다. */
function testNow() {
  const r = makeReport_('daily', new Date());
  MailApp.sendEmail({ to: Session.getActiveUser().getEmail(), subject: '[테스트] ' + r.label, htmlBody: mdToHtml_(r.markdown) });
}

function mdToHtml_(md) {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const out = []; let list = false, table = null;
  const flush = () => { if (list) { out.push('</ul>'); list = false; } if (table) { out.push('<table style="border-collapse:collapse;width:100%">' + table.join('') + '</table>'); table = null; } };
  String(md || '').split('\n').forEach(line => {
    const t = line.trim();
    if (/^\|/.test(t)) {
      if (/^\|[\s:|-]+\|$/.test(t)) return;
      const cells = t.replace(/^\||\|$/g, '').split('|');
      if (!table) { if (list) { out.push('</ul>'); list = false; } table = []; table.push('<tr>' + cells.map(c => `<th style="background:#DEEBF7;border:1px solid #ccc;padding:4px">${inline(c.trim())}</th>`).join('') + '</tr>'); }
      else table.push('<tr>' + cells.map(c => `<td style="border:1px solid #ccc;padding:4px">${inline(c.trim())}</td>`).join('') + '</tr>');
      return;
    }
    if (table) flush();
    let m;
    if ((m = t.match(/^(#{1,3})\s+(.*)/))) { flush(); const n = m[1].length; out.push(`<h${n} style="color:#1F4E79">${inline(m[2])}</h${n}>`); }
    else if ((m = t.match(/^[-*]\s+(.*)/))) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(m[1])}</li>`); }
    else if (!t) flush();
    else { flush(); out.push(`<p>${inline(t)}</p>`); }
  });
  flush();
  return out.join('\n');
}
