// 시너지협의체 정보공유 보드 설정
// Apps Script 웹 앱을 배포한 뒤 나오는 주소(…/exec)를 아래에 붙여 넣으세요.
window.BOARD_CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbyYiO-3DTr_IU7_5VCv23XfLuLWFTqrK_X6uqhZjKERbJfaGLv_vsNOWFFEdXJFMfsm/exec",
  COMPANIES: ["코리아디앤아이", "코리아자산운용", "코리아신탁", "BS한양", "BS산업"],
  CATEGORIES: [
    { id: "biz", name: "사업정보", hint: "공공택지 공급공고, 입찰·매각 정보 등" },
    { id: "policy", name: "시장·정책", hint: "공급대책, 세제대책, 시장동향 등" }
  ],
  GONGO_URL: "https://jaesikson.github.io/gongo-board/data/notices.json",
  GONGO_ARCHIVE_URL: "https://jaesikson.github.io/gongo-board/data/archive.json",
  GONGO_SITE: "https://jaesikson.github.io/gongo-board/",
  // 공공택지 공고 필터: 용지유형(공고보드 분류)과 최소 대지면적(평). 면적이 없는 공고는 '면적 미확인'으로 표시
  GONGO_CATS: ["주상복합·복합", "공동주택", "민관합동 공모"],
  GONGO_MIN_PYEONG: 1500,
  // 토지 공급이 아닌 공고는 용지유형과 관계없이 제외(서버 Code.gs GONGO_NONLAND와 같게 유지)
  GONGO_NONLAND: ['감리', '공공근로', '일자리', '참여자 모집', '용역', '설계공모', '설계 공모', '태양광', '시공사 선정', '시공자 선정', '입주자 모집', '임차인 모집', '분양 취소', '취소 공고', '의료복합', '산업ㆍ복합', '산업·복합'],
  DEADLINE: "17:00",
  MAX_FILE_MB: 15,      // 이하: 한 번에 전송 / 초과: 조각 전송
  ITEM_MAX_MB: 100      // 자료 올리기 최대 용량
};
