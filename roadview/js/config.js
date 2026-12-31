/* 길뷰 RoadView — 공개 프런트엔드 설정 (비밀값 아님)
 * kakaoJsKey: 카카오 JavaScript 키 (카카오 개발자 콘솔에서 https://sajangtip.com 도메인 제한).
 *             브라우저에 노출되는 공개 키이며, REST API 키는 Cloudflare Worker(roadview-proxy)의 비밀값으로만 보관한다.
 */
window.ROADVIEW_CONFIG = {
  kakaoJsKey: "e31a5e5ec11a3bfffbc23e615458d2d5",
  workerUrl: "https://roadview-proxy.shootjh.workers.dev",
  build: "2026-12-31"
};
