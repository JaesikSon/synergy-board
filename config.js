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
  GONGO_SITE: "https://jaesikson.github.io/gongo-board/",
  DEADLINE: "17:00",
  MAX_FILE_MB: 15
};
