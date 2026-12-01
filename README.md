# 시너지협의체 정보공유 보드

시너지협의체 5개사(코리아디앤아이·코리아자산운용·코리아신탁·BS한양·BS산업)가 매일 수집한 사업정보(공공택지 공급 등)와 시장·정책 정보(공급대책·세제대책 등)를 올리면, AI가 요약해 일·주·월 보고서를 만드는 웹 보드입니다.

- 보드 주소: https://jaesikson.github.io/synergy-board/
- 운영: 매일 17:00까지 등록 → 17:00 일간 보고서 → 익일 08:30~09:00 보드에서 열람 / 금요일 주간 · 월 마지막 평일 월간

## 구성
| 파일 | 역할 |
|---|---|
| `index.html`, `app.js`, `style.css` | 보드 화면 (GitHub Pages) |
| `config.js` | 서버 주소, 회사 목록, 마감 시각 등 설정 |
| `apps-script/Code.gs` | 서버: 업로드 저장(Google Drive·Sheets), Claude API 요약, 보고서 자동 작성 |
| `apps-script/appsscript.json` | 서버 설정(서울 시간대, 웹 앱 공개 범위) |
| `apps-script/설치안내.md` | 서버 설치 순서 |

공공택지 공고는 [공공택지 개발용지 공고보드](https://jaesikson.github.io/gongo-board/)의 `data/notices.json`을 읽어 옵니다.

## 처음 설정
1. `apps-script/설치안내.md` 순서대로 서버를 배포하고 웹 앱 URL을 받습니다.
2. `config.js`의 `APPS_SCRIPT_URL`에 그 URL을 넣습니다.
3. GitHub 저장소 **Settings → Pages → Branch: main / (root) → Save**. 1~2분 뒤 보드 주소가 열립니다.

## 유의사항
- 각사가 올린 원문은 담당자 Google 계정의 Drive에 저장되고, 보드에서 링크로 열람됩니다. 대외비 자료는 올리지 않습니다.
- 접속코드 없이 링크만으로 보기·올리기가 됩니다. 링크는 협의체 담당자에게만 공유하고, 보고서 즉시 생성은 5분에 한 번으로 제한됩니다.
- AI 요약은 참고용입니다. 입찰·투자 판단 전에는 원문을 확인합니다.
