/* 길뷰 RoadView — 경로 로드뷰 미리보기 (v1)
 * 한국: 카카오맵 JS SDK(Roadview) + roadview-proxy Worker(REST: 지오코딩/길찾기)
 * 해외: Google Maps JavaScript API (사용자 브라우저 localStorage의 API 키)
 */
(() => {
'use strict';

const CFG = Object.assign({ kakaoJsKey: '', workerUrl: '' }, window.ROADVIEW_CONFIG || {});
const WORKER = String(CFG.workerUrl || '').replace(/\/+$/, '');
const KAKAO_KEY = String(CFG.kakaoJsKey || '').trim();
const LS_LANG = 'roadview.lang';
const LS_GKEY = 'roadview.googleKey';

/* ============================================================
 * i18n
 * ============================================================ */
const T = {
  ko: {
    brand: '길뷰', brandEn: 'RoadView', tagline: '경로 로드뷰 미리보기',
    modeKakao: '한국 · 카카오 로드뷰', modeGoogle: '해외 · 구글 스트리트뷰',
    modeKakaoShort: '🇰🇷 카카오', modeGoogleShort: '🌍 구글',
    settings: '설정 안내', install: '앱 설치',
    routeTitle: '경로 입력', fromLbl: '출발 주소', toLbl: '도착 주소',
    fromPh: '예: 일원역', toPh: '예: 서울 강남구 일원로9길 22', swapTitle: '출발↔도착 바꾸기',
    samplesLbl: '빠른 예시', tCar: '자동차', tWalk: '도보', tBike: '자전거',
    go: '경로 미리보기', goBusy: '불러오는 중…', copy: '링크 복사', copied: '링크를 복사했어요',
    shareRv: '로드뷰만 공유', shareMap: '지도만 공유',
    shareRvTitle: '로드뷰만 전체화면으로 보는 링크 복사', shareMapTitle: '지도만 전체화면으로 보는 링크 복사',
    shareRvDone: '로드뷰만 보기 링크를 복사했어요', shareMapDone: '지도만 보기 링크를 복사했어요',
    exitView: '전체 보기', exitViewTitle: '전체 보기(로드뷰+지도)로 돌아가기',
    guideBtn: '설정 안내', guideBtn2: '발급·설정 방법 보기', guideTitle: '키 발급 · 설정 안내',
    distanceLbl: '거리', timeLbl: '예상 시간', pointsLbl: '로드뷰 지점',
    mapTitle: '경로 지도', mapEmpty: '경로를 불러오면 여기에 경로가 표시됩니다',
    gKeyTitle: '구글 스트리트뷰 API 키', gKeyPh: 'AIza... 로 시작하는 API 키', save: '저장', del: '삭제',
    keySaved: '키를 저장했어요 (이 브라우저에만)', keySavedReload: '키를 저장했어요 — 키를 바꾼 뒤에는 새로고침이 필요해요', keyCleared: '키를 삭제했어요',
    gKeyHint: '키는 이 브라우저(localStorage)에만 저장되고 서버로 보내지 않습니다. 지도·스트리트뷰는 이 키로 구글에 직접 요청합니다.',
    privacy: '주소는 선택한 지도 서비스에만 전달됩니다(카카오: 이 사이트의 Worker를 거쳐 카카오 API로 · 구글: 브라우저에서 구글로 직접). 구글 API 키는 이 브라우저(localStorage)에만 저장되고 서버로 보내지 않습니다.',
    prev: '이전 지점', next: '다음 지점', play: '재생', pause: '일시정지',
    speedLbl: '속도', stepLbl: '간격',
    kakaoRoadview: '카카오 로드뷰', googleStreetview: '구글 스트리트뷰', demoLabel: '데모 미리보기',
    badgeKakaoMap: '카카오맵', badgeGoogleMap: '구글 지도',
    remaining: '남은 거리 {d} · 약 {t}', remainEnd: '도착 지점',
    stopLabel: '지점 {i} / {n} · 출발지에서 {d}',
    demoRoad: '샘플 경로 {i} / {n}', demoNote: '실제 스트리트뷰 아님',
    actDemo: '데모 미리보기', actRetry: '다시 시도',
    idleKakaoT: '경로를 입력하고 ‘경로 미리보기’를 눌러 보세요',
    idleKakaoD: '한국은 카카오 로드뷰로, 해외는 구글 스트리트뷰로 경로를 따라 자동으로 이동합니다. 왼쪽의 빠른 예시를 눌러도 됩니다.',
    idleGoogleT: '해외 주소를 입력하고 ‘경로 미리보기’를 눌러 보세요',
    idleGoogleD: '구글 스트리트뷰로 경로를 따라 자동 이동합니다. 경로의 샘플 지점마다 스트리트뷰 사진을 찾아 가장 가까운 곳으로 맞춥니다.',
    loadingRoute: '경로를 찾는 중…',
    matching: '로드뷰 사진 위치를 맞추는 중… {n} / {total}',
    cappedNote: '경로가 길어 간격을 {m}m로 넓혔어요',
    noKeyKakaoT: '카카오 키 연결 대기 중',
    noKeyKakaoD: '카카오 개발자 콘솔에서 카카오맵 API를 활성화하고 JavaScript 키를 이 앱에 연결하면 로드뷰가 바로 나타납니다. 그동안에도 카카오맵 길찾기로 경로를 확인할 수 있어요.',
    noKeyGoogleT: '구글 API 키를 넣어 주세요',
    noKeyGoogleD: '해외 모드는 사용자의 Google Maps API 키로 동작합니다. 키는 이 브라우저에만 저장되고 서버로 보내지 않습니다. 키 없이도 아래 ‘데모 미리보기’로 화면 구성을 볼 수 있어요.',
    noPanoT: '이 경로에는 로드뷰 사진이 없어요',
    noPanoD: '촬영되지 않은 구간(공원·건물 안쪽 등)이거나, 경로가 로드뷰 촬영 도로에서 너무 멀리 떨어져 있어요. 다른 이동 수단이나 다른 주소로 다시 시도해 보세요.',
    pointLoading: '이 위치의 로드뷰를 찾는 중…',
    pointFinding: '주변 로드뷰 사진을 확인하는 중…',
    pointDefaultLabel: '매물 주변 위치',
    pointPin: '이 위치',
    pointDist: '도로까지 {d}m',
    pointDistHere: '도로변 바로',
    openKakaoPoint: '카카오맵 거리뷰 열기',
    noPanoPointT: '이 위치 주변에는 로드뷰가 없어요',
    noPanoPointD: '좌표에서 150m 안에 촬영된 도로가 없습니다. 카카오맵 거리뷰로 확인해 보세요.',
    errNoKakaoKeyT: '카카오 JavaScript 키가 아직 연결되지 않았어요',
    errNoKakaoKeyD: '운영 설정(js/config.js)에 카카오 JavaScript 키와 Worker 주소가 필요합니다. 카카오맵에서 같은 경로를 확인해 보세요.',
    errNoRestT: '카카오 REST 키가 Worker에 아직 없어요',
    errNoRestD: 'roadview-proxy Worker에 KAKAO_REST_KEY 비밀값이 등록되어야 주소 검색·길찾기가 동작합니다. 그동안 카카오맵 링크로 확인할 수 있어요.',
    errNoWorkerT: '프록시 주소가 설정되지 않았어요',
    errNoWorkerD: 'js/config.js의 workerUrl이 비어 있습니다.',
    errKakaoAuthT: '카카오 키 인증에 실패했어요',
    errKakaoAuthD: 'REST 키가 맞는지, 카카오맵 API가 활성화된 앱인지 확인해 주세요.',
    errQuotaT: '카카오 무료 쿼터를 다 사용했어요',
    errQuotaD: '오늘의 무료 쿼터(도보·자전거 1,000회/일 등)를 소진했습니다. 내일 다시 시도하거나 다른 이동 수단을 골라 주세요.',
    errNoRouteT: '경로를 찾지 못했어요',
    errNoRouteD: '출발지와 도착지 사이에 이동 가능한 길이 없거나 너무 가깝습니다. 주소를 바꿔 보세요.',
    errTooFarT: '도보·자전거로 너무 먼 거리예요',
    errTooFarD: '도보·자전거 경로는 가까운 거리만 찾을 수 있어요. 자동차로 바꿔 보세요.',
    errSameT: '출발지와 도착지가 같아요',
    errSameD: '출발지와 도착지가 같은 곳으로 잡혔어요. 다른 주소를 입력해 보세요.',
    errNotFoundT: '주소를 찾지 못했어요',
    errNotFoundD: '‘{q}’에 해당하는 장소가 없습니다. 더 구체적인 주소나 장소 이름으로 입력해 보세요.',
    errNoGoogleKeyT: '구글 API 키가 필요해요',
    errNoGoogleKeyD: '오른쪽 ‘구글 스트리트뷰 API 키’ 칸에 키를 넣고 저장해 주세요.',
    errGoogleSdkT: '구글 지도를 불러오지 못했어요',
    errGoogleSdkD: '네트워크 상태나 API 키 제한(HTTP 리퍼러)을 확인해 주세요. 오른쪽 설정 안내를 참고하세요.',
    errGoogleAuthT: '구글 API 키가 거부됐어요',
    errGoogleAuthD: '키 제한(HTTP 리퍼러), API 사용 설정(Maps JavaScript API·Geocoding·Directions), 결제 계정 연결을 확인해 주세요.',
    errGoogleDirT: '구글에서 경로를 찾지 못했어요',
    errGoogleDirD: '이 지역은 구글 길찾기 데이터가 없을 수 있어요(한국은 카카오 모드를 권장합니다). 다른 주소나 이동 수단을 시도해 보세요.',
    errNetworkT: '네트워크 연결을 확인해 주세요',
    errNetworkD: '요청을 보내지 못했습니다. 잠시 뒤 다시 시도해 보세요.',
    errGenericT: '문제가 생겼어요', errGenericD: '잠시 뒤 다시 시도해 보세요.',
    openKakao: '카카오맵에서 길찾기 열기', openGoogle: '구글 지도에서 길찾기 열기',
    pinStart: '출발', pinEnd: '도착',
    gAuthFail: '구글 API 키가 거부됐어요 (도메인 제한·API 설정 확인)',
    exportTitle: '내보내기', exportBadge: '경로 저장 · 공유',
    expGpx: 'GPX', expKml: 'KML', expCsv: 'CSV', expCard: '경로 카드 PNG',
    expGpxTitle: 'GPX 경로 파일 저장 (.gpx)',
    expKmlTitle: 'KML 저장 (.kml · 구글 어스 3D)',
    expCsvTitle: 'CSV 지점 표 저장 (.csv · Excel UTF-8 BOM)',
    expCardTitle: '경로 카드 PNG 저장 (1080×1350 · 지도 타일 없음)',
    exportHint: '경로 좌표로 직접 만든 파일이라 로드뷰·스트리트뷰·지도 타일 이미지는 담지 않아요.',
    savedGpx: 'GPX 파일을 저장했어요', savedKml: 'KML 파일을 저장했어요', savedCsv: 'CSV 파일을 저장했어요', savedCard: '경로 카드 PNG를 저장했어요',
    exportFail: '파일을 만들지 못했어요',
    cleanBtn: '클린 재생', cleanTitle: '클린 재생 — 조작 버튼을 숨기고 전체화면으로 재생',
    cleanNote: '개인 감상·기기 화면 녹화용 클린 화면 · 홍보/공개 영상은 직접 촬영 권장',
    cleanPause: '일시정지', cleanResume: '계속 재생', cleanExit: '클린 재생 종료',
    cardBadge: '경로 카드', cardStart: '출발', cardEnd: '도착', cardPoints: '{n}개 지점',
    guideExpH: '📥 내보내기 · 클린 재생',
    guideExpP: '경로를 불러오면 왼쪽 <b>내보내기</b>에서 <b>GPX · KML · CSV · 경로 카드 PNG(1080×1350)</b>를 저장할 수 있어요. 모두 브라우저에서 경로 좌표로만 만드는 파일이라 서버 비용이 없고, 로드뷰·스트리트뷰 이미지나 지도 타일은 담지 않습니다. <b>클린 재생</b>은 조작 버튼·배지를 숨기고 전체화면으로 재생하며(Esc 또는 ✕로 종료), 개인 감상·기기 화면 녹화용입니다.',
    guideExpNote: '개인 감상·기기 화면 녹화용 클린 화면 · 홍보/공개 영상은 직접 촬영 권장',
  },
  en: {
    brand: 'RoadView', brandEn: '', tagline: 'Route street-view preview',
    modeKakao: 'Korea · Kakao Roadview', modeGoogle: 'Global · Google Street View',
    modeKakaoShort: '🇰🇷 Kakao', modeGoogleShort: '🌍 Google',
    settings: 'Setup guide', install: 'Install app',
    routeTitle: 'Route', fromLbl: 'Start address', toLbl: 'Destination',
    fromPh: 'e.g. Times Square, New York', toPh: 'e.g. Central Park, New York', swapTitle: 'Swap start and destination',
    samplesLbl: 'Quick samples', tCar: 'Car', tWalk: 'Walk', tBike: 'Bike',
    go: 'Preview route', goBusy: 'Loading…', copy: 'Copy link', copied: 'Link copied',
    shareRv: 'Share Roadview only', shareMap: 'Share Map only',
    shareRvTitle: 'Copy a link that opens Roadview only in fullscreen', shareMapTitle: 'Copy a link that opens the map only in fullscreen',
    shareRvDone: 'Roadview-only link copied', shareMapDone: 'Map-only link copied',
    exitView: 'Full view', exitViewTitle: 'Back to full view (Roadview + map)',
    guideBtn: 'Setup guide', guideBtn2: 'How to get & restrict a key', guideTitle: 'Keys & setup guide',
    distanceLbl: 'Distance', timeLbl: 'Est. time', pointsLbl: 'Pano points',
    mapTitle: 'Route map', mapEmpty: 'Load a route to see it on the map',
    gKeyTitle: 'Google Street View API key', gKeyPh: 'API key starting with AIza...', save: 'Save', del: 'Delete',
    keySaved: 'Key saved (this browser only)', keySavedReload: 'Key saved — reload to use a new key', keyCleared: 'Key deleted',
    gKeyHint: 'Stored only in this browser (localStorage), never sent to our server. Maps and Street View are requested directly from Google with this key.',
    privacy: 'Addresses go only to the selected map provider (Kakao via this site’s proxy Worker; Google directly from your browser). Your Google API key stays in this browser’s localStorage and is never sent to a server.',
    prev: 'Previous point', next: 'Next point', play: 'Play', pause: 'Pause',
    speedLbl: 'Speed', stepLbl: 'Step',
    kakaoRoadview: 'Kakao Roadview', googleStreetview: 'Google Street View', demoLabel: 'Demo preview',
    badgeKakaoMap: 'Kakao Map', badgeGoogleMap: 'Google Maps',
    remaining: '{d} left · about {t}', remainEnd: 'Destination',
    stopLabel: 'Point {i} / {n} · {d} from start',
    demoRoad: 'Sample route {i} / {n}', demoNote: 'Not a real Street View',
    actDemo: 'Demo preview', actRetry: 'Try again',
    idleKakaoT: 'Enter a route and press “Preview route”',
    idleKakaoD: 'Korea uses Kakao Roadview; overseas uses Google Street View. Try a quick sample on the left.',
    idleGoogleT: 'Enter an address and press “Preview route”',
    idleGoogleD: 'Street View follows the route and snaps each sampled point to the nearest panorama.',
    loadingRoute: 'Finding route…',
    matching: 'Matching street-view photos… {n} / {total}',
    cappedNote: 'Long route — step widened to {m}m',
    noKeyKakaoT: 'Kakao key pending',
    noKeyKakaoD: 'Enable Kakao Map API in the Kakao Developers console and hook the JavaScript key into this app to see live Roadview. You can still open the route in Kakao Map below.',
    noKeyGoogleT: 'Enter your Google API key',
    noKeyGoogleD: 'Global mode uses your own Google Maps API key. It stays in this browser only. You can still try the demo preview below.',
    noPanoT: 'No street-view coverage on this route',
    noPanoD: 'This section has no panoramas (parks, building interiors, or too far from a mapped road). Try another mode or address.',
    pointLoading: 'Finding the street view for this spot…',
    pointFinding: 'Checking nearby panoramas…',
    pointDefaultLabel: 'Location',
    pointPin: 'This spot',
    pointDist: '{d}m to the road',
    pointDistHere: 'At the roadside',
    openKakaoPoint: 'Open Kakao Map road view',
    noPanoPointT: 'No street view around this spot',
    noPanoPointD: 'No panorama was found within 150m of these coordinates. Try Kakao Map road view instead.',
    errNoKakaoKeyT: 'Kakao JavaScript key is not connected yet',
    errNoKakaoKeyD: 'js/config.js needs the Kakao JavaScript key and Worker URL. Try the route in Kakao Map meanwhile.',
    errNoRestT: 'Kakao REST key is not on the Worker yet',
    errNoRestD: 'The roadview-proxy Worker needs the KAKAO_REST_KEY secret for geocoding and directions.',
    errNoWorkerT: 'Proxy URL is not configured',
    errNoWorkerD: 'workerUrl is empty in js/config.js.',
    errKakaoAuthT: 'Kakao key rejected',
    errKakaoAuthD: 'Check the REST key and that Kakao Map API is enabled on the app.',
    errQuotaT: 'Kakao free quota exhausted',
    errQuotaD: 'Today’s free quota (walk/bike 1,000/day etc.) is used up. Try again tomorrow or another travel mode.',
    errNoRouteT: 'No route found',
    errNoRouteD: 'There is no travel path between these points, or they are too close. Try other addresses.',
    errTooFarT: 'Too far to walk or bike',
    errTooFarD: 'Walking and bike routes only cover short distances. Switch to Car.',
    errSameT: 'Start and destination are the same',
    errSameD: 'The start and destination resolved to the same spot. Try a different address.',
    errNotFoundT: 'Address not found',
    errNotFoundD: 'No place matches “{q}”. Try a more specific address or place name.',
    errNoGoogleKeyT: 'A Google API key is required',
    errNoGoogleKeyD: 'Paste your key into “Google Street View API key” on the right and save.',
    errGoogleSdkT: 'Could not load Google Maps',
    errGoogleSdkD: 'Check your network or the API key restrictions (HTTP referrers).',
    errGoogleAuthT: 'Google API key rejected',
    errGoogleAuthD: 'Check key restrictions (HTTP referrers), enabled APIs (Maps JavaScript API, Geocoding, Directions) and billing.',
    errGoogleDirT: 'Google could not find a route',
    errGoogleDirD: 'Directions data may be missing here (use Kakao mode for Korea). Try another address or travel mode.',
    errNetworkT: 'Check your network',
    errNetworkD: 'The request could not be sent. Try again in a moment.',
    errGenericT: 'Something went wrong', errGenericD: 'Please try again in a moment.',
    openKakao: 'Open directions in Kakao Map', openGoogle: 'Open directions in Google Maps',
    pinStart: 'Start', pinEnd: 'End',
    gAuthFail: 'Google API key rejected (check referrer & API settings)',
    exportTitle: 'Export', exportBadge: 'Save · share',
    expGpx: 'GPX', expKml: 'KML', expCsv: 'CSV', expCard: 'Route card PNG',
    expGpxTitle: 'Download GPX route file (.gpx)',
    expKmlTitle: 'Download KML (.kml · Google Earth 3D)',
    expCsvTitle: 'Download CSV point table (.csv · UTF-8 BOM for Excel)',
    expCardTitle: 'Download route card PNG (1080×1350 · no map tiles)',
    exportHint: 'Built from route coordinates only — no Roadview, Street View or map tile images included.',
    savedGpx: 'GPX file saved', savedKml: 'KML file saved', savedCsv: 'CSV file saved', savedCard: 'Route card PNG saved',
    exportFail: 'Could not create the file',
    cleanBtn: 'Clean View', cleanTitle: 'Clean View — hide controls and play fullscreen',
    cleanNote: 'Clean screen for personal viewing & screen recording · shoot publicly shared videos yourself',
    cleanPause: 'Pause', cleanResume: 'Resume', cleanExit: 'Exit Clean View',
    cardBadge: 'Route card', cardStart: 'Start', cardEnd: 'End', cardPoints: '{n} points',
    guideExpH: '📥 Export · Clean View',
    guideExpP: 'Once a route is loaded, the <b>Export</b> card on the left saves <b>GPX · KML · CSV · route card PNG (1080×1350)</b>. All files are made in your browser from coordinates alone — no server cost, and no Roadview/Street View images or map tiles. <b>Clean View</b> hides controls and badges for fullscreen playback (exit with Esc or ✕); it is for personal viewing and device screen recording.',
    guideExpNote: 'Clean screen for personal viewing & device screen recording · shoot publicly shared videos yourself',
  }
};

const ICO = {
  route: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 19c5-1 2-8 7-10 4-1.6 2.5-4 5-5.5"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="3.5" r="2"/></svg>',
  key: '<svg class="ico" viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M17 6l2.5 2.5M14.5 8.5 17 11"/></svg>',
  warn: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3.5 22 20H2L12 3.5Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>'
};

/* ============================================================
 * state
 * ============================================================ */
const S = {
  lang: 'ko',
  mode: 'kakao',
  transport: 'car',
  step: 25,
  speed: 1,
  playing: false,
  stops: [],
  cur: 0,
  route: null,
  geo: { from: null, to: null },
  job: 0,
  busy: false,
  msgType: null,
  msgExtra: {},
  fromTxt: '',
  toTxt: '',
  googleKey: '',
  workerConfigured: null,
  demo: null,
  view: 'split',
  point: null,      // single-point mode (?lat=&lng=): { lat, lng, label } | null
  pointMeta: null,  // { panoLat, panoLng, dist, heading } after the panorama loads
};
const K = { ready: false, sdkPromise: null, map: null, roadview: null, rvClient: null, overlays: null, curOverlay: null, pointOverlay: null, lastPano: null, pendingPan: null };
const G = { loadedKey: null, loaded: false, promise: null, map: null, pano: null, overlays: null, curMarker: null, lastPano: null, svService: null, authFailed: false };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;

function t(key, vars) {
  let v = (T[S.lang] && T[S.lang][key]) != null ? T[S.lang][key] : (T.ko[key] != null ? T.ko[key] : key);
  if (vars) for (const k in vars) v = v.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
  return v;
}

const SAMPLES = {
  kakao: [
    { from: '일원역', to: '서울 강남구 일원로9길 22', label: '일원역 → 돈 프리미어' },
    { from: '강남역', to: '코엑스', label: '강남역 → 코엑스' },
    { from: '서울역', to: '광화문광장', label: '서울역 → 광화문광장' },
  ],
  google: [
    { from: 'Times Square, New York', to: 'Central Park, New York', label: 'Times Sq → Central Park' },
    { from: 'Eiffel Tower, Paris', to: 'Louvre Museum, Paris', label: 'Eiffel → Louvre' },
    { from: 'Shibuya Station, Tokyo', to: 'Tokyo Tower', label: 'Shibuya → Tokyo Tower' },
  ],
};

/* ============================================================
 * geo utils
 * ============================================================ */
const R_EARTH = 6371008.8;
function hav(a, b) {
  const f1 = a.lat * Math.PI / 180, f2 = b.lat * Math.PI / 180;
  const df = (b.lat - a.lat) * Math.PI / 180, dl = (b.lng - a.lng) * Math.PI / 180;
  const s = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
function bearingOf(a, b) {
  const f1 = a.lat * Math.PI / 180, f2 = b.lat * Math.PI / 180, dl = (b.lng - a.lng) * Math.PI / 180;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function fmtDist(m) {
  if (m == null) return '–';
  if (m < 1000) return Math.round(m) + ' m';
  return (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km';
}
function fmtDur(sec) {
  if (sec == null || !isFinite(sec)) return '–';
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return (S.lang === 'ko' ? Math.max(1, sec) + '초' : Math.max(1, sec) + ' s');
  const min = Math.round(sec / 60);
  if (min < 60) return (S.lang === 'ko' ? min + '분' : min + ' min');
  const h = Math.floor(min / 60), mm = min % 60;
  return S.lang === 'ko' ? `${h}시간 ${mm}분` : `${h} h ${mm} min`;
}

/* ============================================================
 * i18n apply
 * ============================================================ */
function applyI18n() {
  document.documentElement.lang = S.lang;
  document.title = S.lang === 'ko' ? '길뷰 RoadView — 경로 로드뷰 미리보기' : 'RoadView 길뷰 — Route street-view preview';
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  $('langLbl').textContent = S.lang === 'ko' ? 'EN' : '한';
  $('goLbl').textContent = S.busy ? t('goBusy') : t('go');
  document.querySelector('.bname').firstElementChild.textContent = t('brand');
  const ben = document.querySelector('.bname .ben');
  if (ben) { ben.textContent = t('brandEn'); ben.hidden = !t('brandEn'); }
  $('mapBadge').textContent = S.mode === 'kakao' ? t('badgeKakaoMap') : t('badgeGoogleMap');
  if (!S.demo) $('vProviderTxt').textContent = S.mode === 'kakao' ? t('kakaoRoadview') : t('googleStreetview');
  if (!$('mapMsg').hidden) $('mapMsg').textContent = t('mapEmpty');
  buildChips();
  renderViewerMsg();
  renderInfo();
  updatePlayUI();
  updateMapChip();
  if (S.view === 'roadview') updateExitUi();
  if (!$('guideModal').hidden) $('guideBody').innerHTML = guideHtml();
}

function setLang(lang) {
  S.lang = lang === 'en' ? 'en' : 'ko';
  try { localStorage.setItem(LS_LANG, S.lang); } catch (_) {}
  applyI18n();
}

/* ============================================================
 * toast
 * ============================================================ */
let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

/* ============================================================
 * Worker API
 * ============================================================ */
function rerr(code, extra) {
  const e = new Error(code);
  e.code = code;
  if (extra) Object.assign(e, extra);
  return e;
}
async function api(path) {
  if (!WORKER) throw rerr('no_worker');
  let res;
  try { res = await fetch(WORKER + path, { method: 'GET' }); } catch (e) { throw rerr('network'); }
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) {
    let code = (data && data.error) || ('http_' + res.status);
    if (code === 'not_configured') code = 'worker_not_configured';
    const ex = { status: res.status, data };
    if (data && data.status === 'TOO_FAR_AWAY') ex.reason = 'too_far';
    else if (data && data.code === 104) ex.reason = 'same_place';
    throw rerr(code, ex);
  }
  return data;
}

/* ============================================================
 * viewer message
 * ============================================================ */
function showMsg(type, extra) { S.msgType = type; S.msgExtra = extra || {}; renderViewerMsg(); }
function hideMsg() {
  S.msgType = null; $('viewerMsg').hidden = true; $('viewerMsg').innerHTML = '';
  if (S.view === 'map') { const mm = $('mapMsg'); if (mm) mm.hidden = true; }
}

function renderViewerMsg() {
  const el = $('viewerMsg');
  const type = S.msgType;
  if (!type) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  const fb = `<a class="lnk" href="${esc(fallbackHref(S.mode))}" target="_blank" rel="noopener">${esc(S.mode === 'kakao' ? (S.point ? t('openKakaoPoint') : t('openKakao')) : t('openGoogle'))}</a>`;
  const bGuide = `<button type="button" class="bigbtn ghost" data-act="guide">${esc(t('guideBtn'))}</button>`;
  const bDemo = `<button type="button" class="bigbtn ghost" data-act="demo">${esc(t('actDemo'))}</button>`;
  const bRetry = `<button type="button" class="bigbtn primary" data-act="retry">${esc(t('actRetry'))}</button>`;
  let inner = '';
  if (type === 'idle') {
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.route}</div>
      <h3>${esc(S.mode === 'kakao' ? t('idleKakaoT') : t('idleGoogleT'))}</h3>
      <p>${esc(S.mode === 'kakao' ? t('idleKakaoD') : t('idleGoogleD'))}</p>
      <div class="msg-actions">${S.mode === 'google' ? bDemo : ''}${bGuide}</div></div>`;
  } else if (type === 'loading') {
    inner = `<div class="msg-box"><div class="spin"></div><p>${esc((S.msgExtra && S.msgExtra.text) || t('loadingRoute'))}</p></div>`;
  } else if (type === 'matching') {
    const n = S.msgExtra.n || 0, total = S.msgExtra.total || 1;
    inner = `<div class="msg-box"><div class="spin"></div><p id="matchTxt">${esc(t('matching', { n, total }))}</p>
      <div class="prog"><i id="matchBar" style="width:${Math.round(n / total * 100)}%"></i></div></div>`;
  } else if (type === 'noKeyKakao') {
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.key}</div><h3>${esc(t('noKeyKakaoT'))}</h3><p>${esc(t('noKeyKakaoD'))}</p>
      <div class="msg-actions">${fb}${bGuide}</div></div>`;
  } else if (type === 'noKeyGoogle') {
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.key}</div><h3>${esc(t('noKeyGoogleT'))}</h3><p>${esc(t('noKeyGoogleD'))}</p>
      <div class="msg-actions">${bDemo}${bGuide}</div></div>`;
  } else if (type === 'noPano') {
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.warn}</div><h3>${esc(t('noPanoT'))}</h3><p>${esc(t('noPanoD'))}</p>
      <div class="msg-actions">${fb}${bRetry}</div></div>`;
  } else if (type === 'noPanoPoint') {
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.warn}</div><h3>${esc(t('noPanoPointT'))}</h3><p>${esc(t('noPanoPointD'))}</p>
      <div class="msg-actions">${fb}${bRetry}</div></div>`;
  } else if (type === 'error') {
    const ex = S.msgExtra || {};
    inner = `<div class="msg-box"><div class="msg-ico">${ICO.warn}</div><h3>${esc(ex.title || t('errGenericT'))}</h3><p>${esc(ex.desc || '')}</p>
      <div class="msg-actions">${ex.guide ? bGuide : ''}${ex.fallback === false ? '' : fb}${bRetry}</div></div>`;
  } else {
    inner = '';
  }
  el.innerHTML = inner;
  syncMapMsgOverlay(type);
}

/* In map-only view the viewer message panel is hidden; surface loading/error text over the map instead. */
function syncMapMsgOverlay(type) {
  const mm = $('mapMsg');
  if (!mm || S.view !== 'map') return;
  if (type === 'error') {
    const ex = S.msgExtra || {};
    mm.hidden = false;
    mm.textContent = [ex.title || t('errGenericT'), ex.desc || ''].filter(Boolean).join('\n');
  } else if (type === 'noPano') {
    mm.hidden = false;
    mm.textContent = t('noPanoT') + '\n' + t('noPanoD');
  } else if (type === 'noPanoPoint') {
    mm.hidden = false;
    mm.textContent = t('noPanoPointT') + '\n' + t('noPanoPointD');
  } else if (type === 'noKeyKakao' || type === 'noKeyGoogle') {
    mm.hidden = false;
    mm.textContent = [t(type === 'noKeyKakao' ? 'noKeyKakaoT' : 'noKeyGoogleT'), t(type === 'noKeyKakao' ? 'noKeyKakaoD' : 'noKeyGoogleD')].join('\n');
  } else if (type === 'idle') {
    mm.hidden = false;
    mm.textContent = t(S.mode === 'kakao' ? 'idleKakaoT' : 'idleGoogleT');
  }
}

function updateMatchProgress(n, total) {
  S.msgExtra = { n, total };
  if (S.msgType !== 'matching') return;
  const tx = $('matchTxt'), bar = $('matchBar');
  if (tx) tx.textContent = t('matching', { n, total });
  if (bar) bar.style.width = Math.round(n / Math.max(1, total) * 100) + '%';
}

/* ============================================================
 * fallback links
 * ============================================================ */
function fallbackHref(mode) {
  if (S.point && mode === 'kakao') return 'https://map.kakao.com/link/roadview/' + S.point.lat.toFixed(6) + ',' + S.point.lng.toFixed(6);
  const from = (S.geo && S.geo.from) || null;
  const to = (S.geo && S.geo.to) || null;
  const ft = S.fromTxt || '', tt = S.toTxt || '';
  if (mode === 'google') {
    const tm = S.transport === 'walk' ? 'walking' : S.transport === 'bike' ? 'bicycling' : 'driving';
    return 'https://www.google.com/maps/dir/?api=1&origin=' + enc(ft) + '&destination=' + enc(tt) + '&travelmode=' + tm;
  }
  if (from && to) {
    if (S.route && S.route.landingUrl) return S.route.landingUrl;
    const by = S.transport === 'walk' ? 'walk' : S.transport === 'bike' ? 'bike' : 'car';
    return 'https://map.kakao.com/link/by/' + by + '/' + enc(from.name) + ',' + from.lat + ',' + from.lng + '/' + enc(to.name) + ',' + to.lat + ',' + to.lng;
  }
  const q = [ft, tt].filter(Boolean).join(' ');
  return 'https://map.kakao.com/?q=' + enc(q);
}

/* ============================================================
 * route model
 * ============================================================ */
function prepareRoute(res) {
  const pts = (res.points || []).map((p) => ({ lat: +p.lat, lng: +p.lng })).filter((p) => isFinite(p.lat) && isFinite(p.lng));
  if (pts.length < 2) throw rerr('no_route');
  let acc = 0;
  const cum = [{ lat: pts[0].lat, lng: pts[0].lng, d: 0 }];
  for (let i = 1; i < pts.length; i++) {
    acc += hav(pts[i - 1], pts[i]);
    cum.push({ lat: pts[i].lat, lng: pts[i].lng, d: acc });
  }
  return {
    provider: res.provider, mode: res.mode,
    points: cum, cumTotal: acc,
    totalDistance: res.distance || acc,
    totalDuration: res.duration || 0,
    landingUrl: res.landingUrl || '',
  };
}

function pointAt(route, d) {
  const pts = route.points;
  const n = pts.length;
  const total = pts[n - 1].d;
  if (d <= 0) return { lat: pts[0].lat, lng: pts[0].lng, heading: bearingOf(pts[0], pts[1]) };
  if (d >= total) return { lat: pts[n - 1].lat, lng: pts[n - 1].lng, heading: bearingOf(pts[n - 2], pts[n - 1]) };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid].d <= d) lo = mid; else hi = mid; }
  const a = pts[lo], b = pts[hi];
  const seg = (b.d - a.d) || 1;
  const f = (d - a.d) / seg;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, heading: bearingOf(a, b) };
}

function buildSamples(route, step) {
  const total = route.points[route.points.length - 1].d;
  const maxStops = S.mode === 'google' ? 80 : 150;
  let eff = step;
  if (total / eff > maxStops) eff = Math.ceil(total / maxStops);
  const out = [];
  for (let d = 0; d < total; d += eff) out.push(Object.assign({ d }, pointAt(route, d)));
  out.push(Object.assign({ d: total }, pointAt(route, total)));
  return { samples: out, effStep: eff, capped: eff !== step };
}

/* ============================================================
 * Kakao SDK + map + roadview
 * ============================================================ */
function ensureKakao() {
  if (K.ready) return Promise.resolve();
  if (!KAKAO_KEY) return Promise.reject(rerr('no_kakao_key'));
  if (K.sdkPromise) return K.sdkPromise;
  K.sdkPromise = new Promise((resolve, reject) => {
    let settled = false;
    const done = (ok, code) => { if (settled) return; settled = true; ok ? resolve() : reject(rerr(code)); };
    const s = document.createElement('script');
    s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + enc(KAKAO_KEY) + '&autoload=false&libraries=services';
    s.onload = () => {
      if (!window.kakao || !window.kakao.maps) { done(false, 'kakao_sdk_load_failed'); return; }
      try {
        window.kakao.maps.load(() => { K.ready = true; done(true); });
      } catch (e) { done(false, 'kakao_sdk_load_failed'); }
    };
    s.onerror = () => done(false, 'kakao_sdk_load_failed');
    document.head.appendChild(s);
    setTimeout(() => done(false, 'kakao_sdk_timeout'), 9000);
  });
  return K.sdkPromise;
}

function kakaoInit() {
  if (K.map) return;
  const { kakao } = window;
  K.map = new kakao.maps.Map($('map'), { center: new kakao.maps.LatLng(37.5665, 126.978), level: 4 });
  K.roadview = new kakao.maps.Roadview($('pano'));
  K.rvClient = new kakao.maps.RoadviewClient();
  kakao.maps.event.addListener(K.roadview, 'init', () => {
    if (K.pendingPan != null) { try { K.roadview.setViewpoint({ pan: K.pendingPan, tilt: 0, zoom: 0 }); } catch (e) {} }
    if (S.point) applyPointHeading(S.point);
  });
}

function kakaoNearest(lat, lng, radius) {
  return new Promise((resolve) => {
    if (!K.rvClient) { resolve(null); return; }
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 6000);
    try {
      K.rvClient.getNearestPanoId(new window.kakao.maps.LatLng(lat, lng), radius || 50, (panoId) => {
        if (done) return; done = true; clearTimeout(timer);
        resolve(panoId == null ? null : { panoId: String(panoId) });
      });
    } catch (e) { clearTimeout(timer); resolve(null); }
  });
}

function makePin(text, cls) {
  const d = document.createElement('div');
  d.className = 'map-pin ' + cls;
  if (text) d.textContent = text;
  return d;
}

function kakaoDrawRoute(route) {
  const { kakao } = window;
  kakaoClearOverlays();
  const path = route.points.map((p) => new kakao.maps.LatLng(p.lat, p.lng));
  const poly = new kakao.maps.Polyline({ path, strokeWeight: 5, strokeColor: '#3b9dff', strokeOpacity: 0.92, strokeStyle: 'solid' });
  poly.setMap(K.map);
  const g = S.geo;
  const start = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(g.from.lat, g.from.lng), content: makePin(t('pinStart') || (S.lang === 'ko' ? '출발' : 'Start'), 'start'), yAnchor: 1, xAnchor: 0.5 });
  start.setMap(K.map);
  const end = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(g.to.lat, g.to.lng), content: makePin(t('pinEnd') || (S.lang === 'ko' ? '도착' : 'End'), 'end'), yAnchor: 1, xAnchor: 0.5 });
  end.setMap(K.map);
  const curEl = makePin('', 'cur');
  const cur = new kakao.maps.CustomOverlay({ position: path[0], content: curEl, yAnchor: 0.5, xAnchor: 0.5 });
  cur.setMap(K.map);
  const bounds = new kakao.maps.LatLngBounds();
  path.forEach((p) => bounds.extend(p));
  K.overlays = { poly, start, end, bounds };
  K.curOverlay = cur;
  fitMapToRoute();
  $('mapMsg').hidden = true;
}

function kakaoClearOverlays() {
  try {
    if (K.overlays) { K.overlays.poly.setMap(null); K.overlays.start.setMap(null); K.overlays.end.setMap(null); }
    if (K.curOverlay) K.curOverlay.setMap(null);
    if (K.pointOverlay) K.pointOverlay.setMap(null);
  } catch (e) {}
  K.overlays = null; K.curOverlay = null; K.pointOverlay = null; K.lastPano = null; K.pendingPan = null;
  if (!G.overlays) $('mapMsg').hidden = false;
}

function fitMapToRoute() {
  const full = S.view === 'map';
  try {
    if (S.mode === 'kakao' && K.map && K.overlays && K.overlays.bounds) {
      if (full) { try { K.map.setBounds(K.overlays.bounds, 72, 40, 48, 40); } catch (e) { K.map.setBounds(K.overlays.bounds); } }
      else { try { K.map.setBounds(K.overlays.bounds, 30, 30, 30, 30); } catch (e) { K.map.setBounds(K.overlays.bounds); } }
    }
  } catch (e) {}
  try {
    if (S.mode === 'google' && G.map && G.overlays && G.overlays.bounds) {
      if (full) { try { G.map.fitBounds(G.overlays.bounds, { top: 72, right: 40, bottom: 48, left: 40 }); } catch (e) { G.map.fitBounds(G.overlays.bounds, 48); } }
      else G.map.fitBounds(G.overlays.bounds, 40);
    }
  } catch (e) {}
}

function kakaoShowStop(i) {
  const s = S.stops[i];
  if (!s || !K.roadview) return;
  const { kakao } = window;
  const pos = new kakao.maps.LatLng(s.lat, s.lng);
  K.pendingPan = s.heading;
  if (K.lastPano !== s.panoId) {
    K.lastPano = s.panoId;
    try { K.roadview.setPanoId(Number(s.panoId), pos); } catch (e) { try { K.roadview.setPanoId(s.panoId, pos); } catch (e2) {} }
  }
  const apply = () => { try { K.roadview.setViewpoint({ pan: s.heading, tilt: 0, zoom: 0 }); } catch (e) {} };
  apply();
  setTimeout(apply, 120);
  setTimeout(apply, 420);
  if (K.curOverlay) K.curOverlay.setPosition(pos);
  if (K.map) K.map.panTo(pos);
}

/* ============================================================
 * single-point mode (?mode=kakao&lat=<lat>&lng=<lng>&view=roadview)
 *   — one exact coordinate (e.g. a listing pin): no route, no geocoding,
 *     no auto-play; the nearest panorama is shown stopped and the camera
 *     faces the pin from wherever that panorama sits.
 * ============================================================ */
function readPointFromUrl(p) {
  const rawLat = p.get('lat'), rawLng = p.get('lng');
  if (rawLat == null || rawLng == null || rawLat === '' || rawLng === '') return null;
  const lat = Number(rawLat), lng = Number(rawLng);
  if (!isFinite(lat) || !isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < 1e-7 && Math.abs(lng) < 1e-7) return null;
  const label = String(p.get('label') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return { lat, lng, label };
}

function clearPointMeta() {
  S.pointMeta = null;
  const v = $('viewer');
  if (!v) return;
  ['pointLat', 'pointLng', 'panoLat', 'panoLng', 'panoDist', 'panoHeading', 'panoId', 'panoRadius'].forEach((k) => { delete v.dataset[k]; });
}

function endPointMode() {
  S.point = null;
  document.body.classList.remove('point-mode');
  const b = $('pointBanner'); if (b) b.hidden = true;
  clearPointMeta();
}

function renderPointBanner(pt, meta) {
  const b = $('pointBanner'), lbl = $('pointLabel'), dist = $('pointDist');
  if (!b || !lbl) return;
  lbl.textContent = (pt && pt.label) || t('pointDefaultLabel'); // textContent: never injects HTML
  if (dist) {
    let txt = '';
    if (meta && meta.dist != null) txt = meta.dist < 1.5 ? t('pointDistHere') : t('pointDist', { d: Math.round(meta.dist) });
    dist.textContent = txt;
    dist.hidden = !txt;
  }
  b.hidden = false;
}

function showPointBadges() {
  const vb = $('vBadge'); if (vb) vb.hidden = false;
  const vc = $('vCompass'); if (vc) vc.hidden = false;
  const va = $('vActions'); if (va) va.hidden = true;
  const vbot = $('vBottom'); if (vbot) vbot.hidden = true;
}

function kakaoDrawPoint(pt) {
  const { kakao } = window;
  kakaoClearOverlays();
  const pos = new kakao.maps.LatLng(pt.lat, pt.lng);
  K.map.setCenter(pos);
  K.map.setLevel(3);
  const pin = new kakao.maps.CustomOverlay({ position: pos, content: makePin(t('pointPin'), 'point'), yAnchor: 1, xAnchor: 0.5 });
  pin.setMap(K.map);
  K.pointOverlay = pin;
  $('mapMsg').hidden = true;
}

/* Face the camera at the pin: pan = bearing from the panorama position to (lat,lng). */
function applyPointHeading(pt) {
  if (!pt || !K.roadview) return;
  let pos = null;
  try { pos = K.roadview.getPosition(); } catch (e) {}
  if (!pos || typeof pos.getLat !== 'function') return;
  const p = { lat: pos.getLat(), lng: pos.getLng() };
  if (!isFinite(p.lat) || !isFinite(p.lng)) return;
  const dist = hav(p, pt);
  const face = dist > 1.5 ? Math.round(bearingOf(p, pt)) % 360 : null;
  if (face != null) { try { K.roadview.setViewpoint({ pan: face, tilt: 0, zoom: 0 }); } catch (e) {} }
  let pan = face;
  if (pan == null) {
    try { const vp = K.roadview.getViewpoint(); if (vp && isFinite(vp.pan)) pan = Math.round(((vp.pan % 360) + 360) % 360); } catch (e) {}
  }
  S.pointMeta = { panoLat: p.lat, panoLng: p.lng, dist, heading: pan };
  const v = $('viewer');
  if (v) {
    v.dataset.pointLat = pt.lat.toFixed(6); v.dataset.pointLng = pt.lng.toFixed(6);
    v.dataset.panoLat = p.lat.toFixed(6); v.dataset.panoLng = p.lng.toFixed(6);
    v.dataset.panoDist = dist.toFixed(2);
    if (pan != null) v.dataset.panoHeading = String(pan);
  }
  if (pan != null) {
    const arrow = $('vCompassArrow'); if (arrow) arrow.style.transform = 'rotate(' + pan + 'deg)';
    $('vHeading').textContent = pan + '°';
  }
  renderPointBanner(pt, S.pointMeta);
  updateMapChip();
}

function kakaoShowPointPano(pt, panoId, radius) {
  const { kakao } = window;
  const target = new kakao.maps.LatLng(pt.lat, pt.lng);
  K.lastPano = null; K.pendingPan = null;
  try { K.roadview.setPanoId(Number(panoId), target); }
  catch (e) { try { K.roadview.setPanoId(panoId, target); } catch (e2) {} }
  const v = $('viewer');
  if (v) { v.dataset.panoId = String(panoId); v.dataset.panoRadius = String(radius); }
  hideMsg();
  showPointBadges();
  updatePlayUI();
  // the panorama position is only known once loaded → re-apply while it settles
  [0, 180, 450, 900, 1500].forEach((ms) => setTimeout(() => { if (S.point === pt) applyPointHeading(pt); }, ms));
}

async function runPoint() {
  const pt = S.point;
  if (!pt) return;
  clearRouteView();
  document.body.classList.add('point-mode');
  renderPointBanner(pt, null);
  const job = ++S.job;
  setBusy(true);
  S.msgExtra = {};
  $('mapMsg').textContent = t('pointLoading'); $('mapMsg').hidden = false;
  showMsg('loading', { text: t('pointLoading') });
  try {
    if (S.mode !== 'kakao' || !KAKAO_KEY) throw rerr('no_kakao_key');
    await ensureKakao();
    if (job !== S.job || !S.point) return;
    kakaoInit();
    kakaoDrawPoint(pt);
    showMsg('loading', { text: t('pointFinding') });
    let radius = 50;
    let r = await kakaoNearest(pt.lat, pt.lng, radius);
    if (job !== S.job || !S.point) return;
    if (!r) {
      radius = 150;
      r = await kakaoNearest(pt.lat, pt.lng, radius);
      if (job !== S.job || !S.point) return;
    }
    if (!r || r.panoId == null) { showMsg('noPanoPoint'); updatePlayUI(); return; }
    kakaoShowPointPano(pt, r.panoId, radius);
  } catch (e) {
    if (job !== S.job) return;
    if (e && String(e.message || '').indexOf('Failed to fetch') >= 0) e = rerr('network');
    handleError(e);
  } finally {
    if (job === S.job) setBusy(false);
  }
}

/* ============================================================
 * Google Maps + Street View
 * ============================================================ */
function loadGoogle(key) {
  if (window.google && window.google.maps && G.loaded) { G.loadedKey = G.loadedKey || key; return Promise.resolve(); }
  if (G.promise && G.loadedKey === key) return G.promise;
  G.loadedKey = key;
  G.promise = new Promise((resolve, reject) => {
    let settled = false;
    const done = (ok, code) => {
      if (settled) return;
      settled = true;
      if (ok) resolve();
      else { G.promise = null; G.loadedKey = null; reject(rerr(code)); }
    };
    window.gm_authFailure = () => { G.authFailed = true; toast(t('gAuthFail')); };
    const cb = '__rvGoogleReady_' + Math.random().toString(36).slice(2);
    window[cb] = () => { G.loaded = true; done(true); };
    const s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=' + enc(key) + '&v=weekly&libraries=geometry&loading=async&callback=' + cb;
    s.async = true;
    s.onerror = () => done(false, 'google_sdk_load_failed');
    document.head.appendChild(s);
    setTimeout(() => done(false, 'google_sdk_timeout'), 12000);
  });
  return G.promise;
}

function googleInit() {
  if (G.map) return;
  G.map = new google.maps.Map($('map'), {
    center: { lat: 37.5665, lng: 126.978 }, zoom: 13,
    streetViewControl: false, mapTypeControl: false, fullscreenControl: false, clickableIcons: false,
  });
  G.pano = new google.maps.StreetViewPanorama($('gpano'), {
    position: { lat: 37.5665, lng: 126.978 },
    pov: { heading: 0, pitch: 0 }, zoom: 1,
    addressControl: false, fullscreenControl: false, motionTracking: false,
    linksControl: true, enableCloseButton: false, showRoadLabels: false,
  });
}

function googleNearest(lat, lng) {
  return new Promise((resolve) => {
    try {
      if (!G.svService) G.svService = new google.maps.StreetViewService();
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 8000);
      const req = { location: { lat, lng }, radius: 50 };
      try { req.preference = google.maps.StreetViewPreference.NEAREST; } catch (e) {}
      try { req.sources = [google.maps.StreetViewSource.OUTDOOR]; } catch (e) {}
      G.svService.getPanorama(req, (data, status) => {
        if (done) return; done = true; clearTimeout(timer);
        if (status === 'OK' && data && data.location && data.location.pano) {
          resolve({ panoId: String(data.location.pano) });
        } else resolve(null);
      });
    } catch (e) { resolve(null); }
  });
}

function googleDrawRoute(route) {
  googleClearOverlays();
  const path = route.points.map((p) => ({ lat: p.lat, lng: p.lng }));
  const poly = new google.maps.Polyline({ path, strokeColor: '#3b9dff', strokeOpacity: 0.92, strokeWeight: 5, map: G.map });
  const g = S.geo;
  const start = new google.maps.Marker({ position: { lat: g.from.lat, lng: g.from.lng }, map: G.map, zIndex: 5, label: { text: S.lang === 'ko' ? '출' : 'S', color: '#04210f', fontSize: '11px', fontWeight: '800' }, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 10, fillColor: '#39d98a', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2 } });
  const end = new google.maps.Marker({ position: { lat: g.to.lat, lng: g.to.lng }, map: G.map, zIndex: 5, label: { text: S.lang === 'ko' ? '도' : 'E', color: '#2a0d02', fontSize: '11px', fontWeight: '800' }, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 10, fillColor: '#ff6b3d', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2 } });
  const cur = new google.maps.Marker({ position: path[0], map: G.map, zIndex: 10, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: '#3b9dff', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 3 } });
  const bounds = new google.maps.LatLngBounds();
  path.forEach((p) => bounds.extend(p));
  G.overlays = { poly, start, end, bounds };
  G.curMarker = cur;
  fitMapToRoute();
  $('mapMsg').hidden = true;
}

function googleClearOverlays() {
  try {
    if (G.overlays) { G.overlays.poly.setMap(null); G.overlays.start.setMap(null); G.overlays.end.setMap(null); }
    if (G.curMarker) G.curMarker.setMap(null);
  } catch (e) {}
  G.overlays = null; G.curMarker = null; G.lastPano = null;
  if (!K.overlays) $('mapMsg').hidden = false;
}

function googleShowStop(i) {
  const s = S.stops[i];
  if (!s || !G.pano) return;
  try {
    if (G.lastPano !== s.panoId) {
      G.lastPano = s.panoId;
      G.pano.setPano(s.panoId);
      G.pano.setPov({ heading: s.heading, pitch: 0 });
      G.pano.setZoom(1);
    } else {
      G.pano.setPov({ heading: s.heading, pitch: 0 });
    }
  } catch (e) {}
  if (G.curMarker) G.curMarker.setPosition({ lat: s.lat, lng: s.lng });
  if (G.map) G.map.panTo({ lat: s.lat, lng: s.lng });
}

async function googleGeocode(q) {
  const geocoder = new google.maps.Geocoder();
  const out = await new Promise((resolve) => {
    try {
      geocoder.geocode({ address: q }, (res, status) => resolve({ res, status }));
    } catch (e) { resolve({ res: null, status: 'ERROR' }); }
  });
  if (out.status === 'OK' && out.res && out.res[0]) {
    const r = out.res[0];
    const loc = r.geometry.location;
    return { name: r.formatted_address, lat: loc.lat(), lng: loc.lng() };
  }
  if (out.status === 'ZERO_RESULTS') throw rerr('not_found', { query: q });
  if (out.status === 'REQUEST_DENIED' || out.status === 'OVER_QUERY_LIMIT') throw rerr('google_auth');
  throw rerr('google_dir_fail');
}

async function googleRoute(from, to, mode) {
  const travelMode = mode === 'walk' ? 'WALKING' : mode === 'bike' ? 'BICYCLING' : 'DRIVING';
  // (1) Routes API via the routes library, when available
  try {
    if (google.maps.importLibrary) {
      const lib = await google.maps.importLibrary('routes');
      if (lib && lib.DirectionsService) {
        const ds = new lib.DirectionsService();
        const out = await ds.route({
          origin: { location: { latLng: { lat: from.lat, lng: from.lng } } },
          destination: { location: { latLng: { lat: to.lat, lng: to.lng } } },
          travelMode,
          fields: ['path', 'legs', 'distanceMeters', 'durationMillis'],
        });
        const r = (out && out.routes && out.routes[0]) || (out && (out.path || out.legs) ? out : null);
        if (r) {
          let path = [];
          if (Array.isArray(r.path)) path = r.path.filter((p) => p && p.lat).map((p) => ({ lat: p.lat(), lng: p.lng() }));
          if (!path.length && Array.isArray(r.legs)) {
            for (const leg of r.legs) for (const st of (leg.steps || [])) for (const p of (st.path || [])) path.push({ lat: p.lat(), lng: p.lng() });
          }
          const dist = r.distanceMeters || (r.legs || []).reduce((a, l) => a + (l.distanceMeters || 0), 0);
          const durMs = r.durationMillis || (r.legs || []).reduce((a, l) => a + (l.durationMillis || 0), 0);
          if (path.length > 1 && dist) return { provider: 'google', mode, points: path, distance: dist, duration: Math.round(durMs / 1000) };
        }
      }
    }
  } catch (e) { /* fall through to Directions API (legacy) */ }

  // (2) Directions API via the classic DirectionsService
  const svc = new google.maps.DirectionsService();
  const res = await new Promise((resolve, reject) => {
    svc.route({ origin: { lat: from.lat, lng: from.lng }, destination: { lat: to.lat, lng: to.lng }, travelMode }, (result, status) => {
      if (status === 'OK' && result) resolve(result);
      else if (status === 'ZERO_RESULTS' || status === 'NOT_FOUND') reject(rerr('no_route'));
      else if (status === 'REQUEST_DENIED' || status === 'OVER_QUERY_LIMIT') reject(rerr('google_auth'));
      else reject(rerr('google_dir_fail'));
    });
  });
  const route = res.routes && res.routes[0];
  const leg = route && route.legs && route.legs[0];
  if (!leg) throw rerr('no_route');
  let path = [];
  for (const st of (leg.steps || [])) for (const p of (st.path || [])) path.push({ lat: p.lat(), lng: p.lng() });
  if (path.length < 2) path = (route.overview_path || []).map((p) => ({ lat: p.lat(), lng: p.lng() }));
  return { provider: 'google', mode, points: path, distance: leg.distance ? leg.distance.value : 0, duration: leg.duration ? leg.duration.value : 0 };
}

/* ============================================================
 * stop snapping (shared)
 * ============================================================ */
async function snapStops(samples, job) {
  const nearest = S.mode === 'kakao' ? kakaoNearest : googleNearest;
  const total = samples.length;
  const results = new Array(total).fill(null);
  let idx = 0, done = 0;
  const worker = async () => {
    while (true) {
      const i = idx++;
      if (i >= total || job !== S.job) return;
      let r = null;
      try { r = await nearest(samples[i].lat, samples[i].lng); } catch (e) { r = null; }
      results[i] = r;
      done++;
      if (job === S.job) updateMatchProgress(done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker));
  if (job !== S.job) return null;
  const stops = [];
  let lastId = null;
  for (let i = 0; i < total; i++) {
    const r = results[i];
    if (!r || r.panoId == null) continue;
    if (r.panoId === lastId) continue;
    lastId = r.panoId;
    stops.push({ lat: samples[i].lat, lng: samples[i].lng, panoId: r.panoId, d: samples[i].d, heading: samples[i].heading });
  }
  // look-ahead heading for every kept stop
  const route = S.route;
  const totalD = route.points[route.points.length - 1].d;
  for (const s of stops) {
    const look = pointAt(route, Math.min(totalD, s.d + Math.max(18, S.step)));
    if (hav(s, look) > 1.5) s.heading = bearingOf(s, look);
  }
  return stops;
}

/* ============================================================
 * run preview (main flow)
 * ============================================================ */
async function runPreview() {
  stopPlayback();
  stopDemo();
  const fromTxt = $('inFrom').value.trim();
  const toTxt = $('inTo').value.trim();
  S.fromTxt = fromTxt; S.toTxt = toTxt;
  if (!fromTxt || !toTxt) {
    toast(S.lang === 'ko' ? '출발 주소와 도착 주소를 모두 입력해 주세요' : 'Enter both start and destination');
    (!fromTxt ? $('inFrom') : $('inTo')).focus();
    return;
  }
  const mode = S.mode;
  if (S.point) endPointMode();
  clearRouteView();
  const job = ++S.job;
  updateUrl();
  setBusy(true);
  showMsg('loading');

  try {
    let from, to, routeRes;
    if (mode === 'kakao') {
      if (!KAKAO_KEY) throw rerr('no_kakao_key');
      await ensureKakao();
      if (job !== S.job) return;
      const [g1, g2] = await Promise.all([
        api('/geocode?q=' + enc(fromTxt)),
        api('/geocode?q=' + enc(toTxt)),
      ]);
      if (job !== S.job) return;
      if (!g1.results || !g1.results.length) throw rerr('not_found', { query: fromTxt });
      if (!g2.results || !g2.results.length) throw rerr('not_found', { query: toTxt });
      from = g1.results[0]; to = g2.results[0];
      S.geo = { from, to };
      routeRes = await api('/route/' + S.transport + '?from=' + from.lng.toFixed(6) + ',' + from.lat.toFixed(6) + '&to=' + to.lng.toFixed(6) + ',' + to.lat.toFixed(6));
      if (job !== S.job) return;
      if (routeRes.error) {
        const code = routeRes.error === 'quota_exceeded' ? 'quota_exceeded' : (routeRes.error || 'no_route');
        const ex = { data: routeRes };
        if (routeRes.status === 'TOO_FAR_AWAY') ex.reason = 'too_far';
        else if (routeRes.code === 104) ex.reason = 'same_place';
        throw rerr(code, ex);
      }
      routeRes.points = (routeRes.points || []).map((p) => ({ lat: +p[0], lng: +p[1] }));
      routeRes.provider = 'kakao';
      routeRes.mode = S.transport;
      kakaoInit();
    } else {
      const key = S.googleKey;
      if (!key) throw rerr('no_google_key');
      await loadGoogle(key);
      if (job !== S.job) return;
      if (G.authFailed) throw rerr('google_auth');
      const [gfrom, gto] = await Promise.all([googleGeocode(fromTxt), googleGeocode(toTxt)]);
      if (job !== S.job) return;
      from = gfrom; to = gto;
      S.geo = { from, to };
      routeRes = await googleRoute(from, to, S.transport);
      if (job !== S.job) return;
      googleInit();
    }

    S.route = prepareRoute(routeRes);
    if (mode === 'kakao') kakaoDrawRoute(S.route); else googleDrawRoute(S.route);

    // sample + snap
    const smp = buildSamples(S.route, S.step);
    if (smp.capped) toast(t('cappedNote', { m: smp.effStep }));
    showMsg('matching', { n: 0, total: smp.samples.length });
    const stops = await snapStops(smp.samples, job);
    if (job !== S.job || stops == null) return;

    S.stops = stops;
    S.cur = 0;
    renderInfo();
    if (!stops.length) {
      showMsg('noPano');
      updatePlayUI();
      return;
    }
    hideMsg();
    showBadges(true);
    gotoStop(0, true);
    if (S.view === 'roadview') autoStartPlayback();
  } catch (e) {
    if (job !== S.job) return;
    if (e && String(e.message || '').indexOf('Failed to fetch') >= 0) e = rerr('network');
    handleError(e);
  } finally {
    if (job === S.job) setBusy(false);
  }
}

function handleError(e) {
  const code = (e && e.code) || 'generic';
  const map = {
    no_kakao_key: ['errNoKakaoKeyT', 'errNoKakaoKeyD', true],
    worker_not_configured: ['errNoRestT', 'errNoRestD', true],
    no_worker: ['errNoWorkerT', 'errNoWorkerD', false],
    kakao_auth_error: ['errKakaoAuthT', 'errKakaoAuthD', true],
    quota_exceeded: ['errQuotaT', 'errQuotaD', false],
    no_route: ['errNoRouteT', 'errNoRouteD', false],
    not_found: ['errNotFoundT', 'errNotFoundD', false],
    no_google_key: ['errNoGoogleKeyT', 'errNoGoogleKeyD', true],
    google_sdk_load_failed: ['errGoogleSdkT', 'errGoogleSdkD', true],
    google_sdk_timeout: ['errGoogleSdkT', 'errGoogleSdkD', true],
    google_auth: ['errGoogleAuthT', 'errGoogleAuthD', true],
    google_dir_fail: ['errGoogleDirT', 'errGoogleDirD', false],
    kakao_sdk_load_failed: ['errNoKakaoKeyT', 'errNoKakaoKeyD', true],
    kakao_sdk_timeout: ['errNoKakaoKeyT', 'errNoKakaoKeyD', true],
    network: ['errNetworkT', 'errNetworkD', false],
  };
  const m = map[code] || ['errGenericT', 'errGenericD', false];
  let pick = m;
  if (code === 'no_route' && e && e.reason === 'too_far') pick = ['errTooFarT', 'errTooFarD', false];
  else if (code === 'no_route' && e && e.reason === 'same_place') pick = ['errSameT', 'errSameD', false];
  let desc = t(pick[1]);
  if (code === 'not_found') desc = t('errNotFoundD', { q: (e && e.query) || '' });
  showMsg('error', { title: t(pick[0]), desc, guide: pick[2], fallback: true });
  updatePlayUI();
}

/* ============================================================
 * stops / playback / UI sync
 * ============================================================ */
function showBadges(on) {
  ['vBadge', 'vActions', 'vCompass', 'vBottom'].forEach((id) => { const el = $(id); if (el) el.hidden = !on; });
}

function gotoStop(i, force) {
  const n = S.stops.length;
  if (!n) return;
  i = Math.max(0, Math.min(n - 1, i));
  S.cur = i;
  if (S.mode === 'kakao') kakaoShowStop(i); else googleShowStop(i);
  updatePlayUI();
  if (force) updateUrl();
}

const BASE_MS = 1500;
let playTimer = null, playAcc = 0, playLast = 0;
function startPlay() {
  if (!S.stops.length || S.playing) return;
  if (S.cur >= S.stops.length - 1) gotoStop(0);
  S.playing = true;
  playAcc = 0; playLast = performance.now();
  updatePlayUI();
  playTimer = setInterval(() => {
    const now = performance.now();
    playAcc += (now - playLast) * S.speed;
    playLast = now;
    if (playAcc >= BASE_MS) {
      playAcc = 0;
      if (S.cur < S.stops.length - 1) gotoStop(S.cur + 1);
      else stopPlayback();
    }
  }, 50);
}
function stopPlayback() {
  if (playTimer) clearInterval(playTimer);
  playTimer = null;
  if (S.playing) { S.playing = false; }
  updatePlayUI();
}

/* ============================================================
 * clean fullscreen playback (CSS fixed overlay + optional Fullscreen API)
 *      hides sidebar / inputs / topbar / playbar / our badges;
 *      leaves only the roadview or street view and the provider's own attribution
 * ============================================================ */
let cleanOn = false, cleanTimer = null, cleanFsTried = false;
function wakeCleanHud() {
  if (!cleanOn) return;
  const hud = $('cleanHud');
  if (!hud) return;
  hud.classList.remove('dim');
  clearTimeout(cleanTimer);
  cleanTimer = setTimeout(() => { if (cleanOn) hud.classList.add('dim'); }, 2500);
}
function updateCleanHud() {
  const n = S.stops.length;
  const pct = n > 1 ? (S.cur / (n - 1)) * 100 : 0;
  const bar = $('cleanProg');
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
  const ip = $('cIcoPause'), il = $('cIcoPlay'), bp = $('btnCleanPause'), bc = $('btnCleanClose');
  if (ip && il) { ip.hidden = !S.playing; il.hidden = S.playing; }
  if (bp) {
    const lbl = S.playing ? t('cleanPause') : t('cleanResume');
    bp.title = lbl; bp.setAttribute('aria-label', lbl);
  }
  if (bc) { bc.title = t('cleanExit'); bc.setAttribute('aria-label', t('cleanExit')); }
}
function relayoutAfterLayoutChange(reapply) {
  const run = () => {
    try { if (K.roadview && K.roadview.relayout) K.roadview.relayout(); if (K.map && K.map.relayout) K.map.relayout(); } catch (_) {}
    try {
      if (window.google && google.maps && google.maps.event) {
        if (G.pano) google.maps.event.trigger(G.pano, 'resize');
        if (G.map) google.maps.event.trigger(G.map, 'resize');
      }
    } catch (_) {}
    if (S.route) fitMapToRoute();
  };
  requestAnimationFrame(() => { run(); requestAnimationFrame(run); });
  setTimeout(run, 120);
  setTimeout(run, 420);
  if (reapply) {
    setTimeout(() => {
      if (S.demo || !S.stops.length) return;
      try { if (S.mode === 'kakao' && K.roadview) kakaoShowStop(S.cur); else if (S.mode === 'google' && G.pano) googleShowStop(S.cur); } catch (_) {}
    }, 480);
  }
}
async function enterClean() {
  if (cleanOn || !S.stops.length || S.demo) return;
  cleanOn = true;
  // start from 0 when at the end, otherwise from the current stop
  if (S.cur >= S.stops.length - 1) gotoStop(0);
  document.body.classList.add('clean-mode');
  const hud = $('cleanHud');
  if (hud) { hud.hidden = false; hud.classList.remove('dim'); }
  updateCleanHud();
  wakeCleanHud();
  relayoutAfterLayoutChange(true);
  // Try the Fullscreen API; if unsupported or rejected the CSS fixed overlay still fills the screen.
  try {
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) {
      cleanFsTried = true;
      const p = el.requestFullscreen();
      if (p && p.catch) p.catch(() => { cleanFsTried = false; });
    }
  } catch (_) { cleanFsTried = false; }
  setTimeout(relayoutAfterLayoutChange, 600);
  if (!S.playing) startPlay();
}
function exitClean(fromFullscreenExit) {
  if (!cleanOn) return;
  cleanOn = false;
  clearTimeout(cleanTimer); cleanTimer = null;
  document.body.classList.remove('clean-mode');
  const hud = $('cleanHud');
  if (hud) { hud.hidden = true; hud.classList.remove('dim'); }
  const wasFs = cleanFsTried;
  cleanFsTried = false;
  if (!fromFullscreenExit && wasFs && document.fullscreenElement) {
    try { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
  }
  relayoutAfterLayoutChange(true);
  setTimeout(() => relayoutAfterLayoutChange(true), 260);
}

function updatePlayUI() {
  const n = S.stops.length;
  const has = n > 0 && !S.demo;
  const play = $('btnPlay');
  if (play) {
    play.disabled = !has;
    $('icoPlay').hidden = S.playing;
    $('icoPause').hidden = !S.playing;
    play.title = S.playing ? t('pause') : t('play');
  }
  $('btnPrev').disabled = !has || S.cur <= 0;
  $('btnNext').disabled = !has || S.cur >= n - 1;
  const scrub = $('scrub');
  scrub.disabled = !has;
  scrub.max = Math.max(0, n - 1);
  scrub.value = S.cur;
  if (!S.demo) {
    $('pbCount').textContent = n ? `${S.cur + 1} / ${n}` : '0 / 0';
    $('vIndex').textContent = n ? `${S.cur + 1} / ${n}` : '';
  }
  let remainTxt = '';
  let stopTxt = '';
  if (n && S.route) {
    const s = S.stops[S.cur];
    const remD = Math.max(0, S.route.totalDistance - s.d);
    const ratio = S.route.totalDistance ? remD / S.route.totalDistance : 0;
    const remT = Math.round((S.route.totalDuration || 0) * ratio);
    remainTxt = remD <= 5 ? t('remainEnd') : t('remaining', { d: fmtDist(remD), t: fmtDur(remT) });
    stopTxt = t('stopLabel', { i: S.cur + 1, n, d: fmtDist(s.d) });
    const h = Math.round(s.heading || 0) % 360;
    const arrow = $('vCompassArrow');
    if (arrow) arrow.style.transform = 'rotate(' + h + 'deg)';
    $('vHeading').textContent = h + '°';
  }
  if (!S.demo) {
    $('vRoadName').textContent = stopTxt;
    $('vRemain').textContent = remainTxt;
    $('pbRemain').textContent = remainTxt;
  }
  const cb = $('btnClean');
  if (cb) cb.hidden = !has;
  if (cleanOn) updateCleanHud();
}

function renderInfo() {
  const card = $('infoCard');
  const xcard = $('exportCard');
  const exBtns = ['btnGpx', 'btnKml', 'btnCsv', 'btnCard'];
  const exportReady = !!(S.route && S.route.points && S.route.points.length >= 2);
  if (!S.route) {
    card.hidden = true;
    if (xcard) xcard.hidden = true;
    exBtns.forEach((id) => { const b = $(id); if (b) b.disabled = true; });
    updateMapChip();
    return;
  }
  card.hidden = false;
  if (xcard) xcard.hidden = false;
  exBtns.forEach((id) => { const b = $(id); if (b) b.disabled = !exportReady; });
  $('infoDist').textContent = fmtDist(S.route.totalDistance);
  $('infoTime').textContent = S.route.totalDuration ? fmtDur(S.route.totalDuration) : '–';
  $('infoPts').textContent = String(S.stops.length);
  $('infoResolved').textContent = S.geo.from ? `${t('fromLbl')}: ${S.geo.from.name} → ${t('toLbl')}: ${S.geo.to.name}` : '';
  const a = $('linkFallback');
  a.href = fallbackHref(S.mode);
  a.textContent = S.mode === 'kakao' ? t('openKakao') : t('openGoogle');
  updateMapChip();
}

function updateMapChip() {
  const chip = $('mapChip');
  if (!chip || S.view !== 'map') return;
  if (S.point && !S.route) {
    const lbl = S.point.label || t('pointDefaultLabel');
    const m = S.pointMeta;
    const distTxt = m && m.dist != null ? (m.dist < 1.5 ? t('pointDistHere') : t('pointDist', { d: Math.round(m.dist) })) : '';
    chip.innerHTML = `<span class="mc-route"><i class="fdot end"></i><span>${esc(lbl)}</span></span>` +
      (distTxt ? `<span class="mc-sep">·</span><span class="mc-meta">${esc(distTxt)}</span>` : '');
    return;
  }
  if (!S.route || !S.geo.from || !S.geo.to) {
    const f0 = $('inFrom').value.trim(), t0 = $('inTo').value.trim();
    if (S.busy) chip.innerHTML = `<span class="mc-load">${esc(t('loadingRoute'))}</span>`;
    else if (f0 && t0) chip.innerHTML = `<span class="mc-route"><i class="fdot start"></i><span>${esc(f0)}</span><span class="mc-arrow">→</span><i class="fdot end"></i><span>${esc(t0)}</span></span>`;
    else chip.innerHTML = `<span class="mc-load">${esc(t('mapTitle'))}</span>`;
    return;
  }
  const nm = routeNames(), m = routeModeInfo();
  const dist = fmtDist(S.route.totalDistance);
  const dur = S.route.totalDuration ? fmtDur(S.route.totalDuration) : '–';
  chip.innerHTML =
    `<span class="mc-route"><i class="fdot start"></i><span>${esc(nm.fromName)}</span><span class="mc-arrow">→</span><i class="fdot end"></i><span>${esc(nm.toName)}</span></span>` +
    `<span class="mc-sep">·</span><span class="mc-meta">${esc(m.emoji + ' ' + dist)}</span>` +
    `<span class="mc-sep">·</span><span class="mc-meta">${esc(dur)}</span>`;
}

function clearRouteView() {
  stopPlayback(); stopDemo();
  if (cleanOn) exitClean();
  S.job++;
  S.route = null; S.stops = []; S.cur = 0; S.geo = { from: null, to: null };
  if (K.overlays || K.curOverlay) kakaoClearOverlays();
  if (G.overlays || G.curMarker) googleClearOverlays();
  $('infoCard').hidden = true;
  const xc = $('exportCard'); if (xc) xc.hidden = true;
  ['btnGpx', 'btnKml', 'btnCsv', 'btnCard'].forEach((id) => { const b = $(id); if (b) b.disabled = true; });
  showBadges(false);
  const scrub = $('scrub'); scrub.max = 0; scrub.value = 0; scrub.disabled = true;
  $('pbCount').textContent = '0 / 0';
  $('pbRemain').textContent = '';
  $('vIndex').textContent = '0 / 0';
  $('vRemain').textContent = '';
  $('vRoadName').textContent = '';
  $('mapMsg').hidden = false;
  $('mapMsg').textContent = t('mapEmpty');
}

function setBusy(on) {
  S.busy = on;
  $('btnGo').disabled = on;
  $('goLbl').textContent = on ? t('goBusy') : t('go');
  updateMapChip();
}

/* ============================================================
 * resample (step change on existing route)
 * ============================================================ */
async function resample() {
  if (!S.route || !S.geo.from) { return; }
  const job = ++S.job;
  stopPlayback(); stopDemo();
  const keepD = S.stops[S.cur] ? S.stops[S.cur].d : 0;
  setBusy(true);
  showMsg('matching', { n: 0, total: 1 });
  showBadges(false);
  try {
    const smp = buildSamples(S.route, S.step);
    if (smp.capped) toast(t('cappedNote', { m: smp.effStep }));
    const stops = await snapStops(smp.samples, job);
    if (job !== S.job || stops == null) return;
    S.stops = stops;
    if (!stops.length) { showMsg('noPano'); renderInfo(); updatePlayUI(); return; }
    let best = 0;
    for (let i = 0; i < stops.length; i++) if (Math.abs(stops[i].d - keepD) < Math.abs(stops[best].d - keepD)) best = i;
    hideMsg();
    showBadges(true);
    gotoStop(best, true);
    renderInfo();
  } catch (e) {
    if (job === S.job) handleError(e);
  } finally {
    if (job === S.job) setBusy(false);
  }
}

/* ============================================================
 * demo (Google mode without key)
 * ============================================================ */
function startDemo() {
  stopDemo();
  stopPlayback();
  S.demo = { i: 0, t: null };
  $('viewerMsg').hidden = true;
  $('demoPano').hidden = false;
  showBadges(true);
  $('vProviderTxt').textContent = t('demoLabel');
  $('vCount').hidden = false;
  const sky = document.querySelector('#demoPano .demo-sky');
  const headings = [30, 75, 120, 100, 60, 140, 175, 150, 105, 70, 40, 10];
  const N = headings.length;
  const tick = () => {
    if (!S.demo) return;
    const i = S.demo.i % N;
    const h = headings[i];
    $('vCompassArrow').style.transform = 'rotate(' + h + 'deg)';
    $('vHeading').textContent = h + '°';
    $('vIndex').textContent = `${i + 1} / ${N}`;
    $('vRoadName').textContent = t('demoRoad', { i: i + 1, n: N });
    $('vRemain').textContent = t('demoNote');
    $('pbCount').textContent = `${i + 1} / ${N}`;
    $('pbRemain').textContent = t('demoNote');
    if (sky) sky.style.filter = 'hue-rotate(' + Math.round(h * 0.9) + 'deg)';
    S.demo.i++;
    S.demo.t = setTimeout(tick, 1300);
  };
  tick();
  updatePlayUI();
}
function stopDemo() {
  if (S.demo && S.demo.t) clearTimeout(S.demo.t);
  S.demo = null;
  const dp = $('demoPano');
  if (dp) { dp.hidden = true; }
  const sky = document.querySelector('#demoPano .demo-sky');
  if (sky) sky.style.filter = '';
  if (S.msgType) {
    $('viewerMsg').hidden = false;
  } else if (!S.stops.length) {
    showBadges(false);
  }
}

/* ============================================================
 * mode / transport / chips / url
 * ============================================================ */
function resetContainers() {
  ['map', 'pano', 'gpano'].forEach((id) => {
    const old = $(id);
    if (!old) return;
    const nw = old.cloneNode(false);
    old.replaceWith(nw);
  });
  K.map = null; K.roadview = null; K.rvClient = null; K.overlays = null; K.curOverlay = null; K.lastPano = null; K.pendingPan = null;
  G.map = null; G.pano = null; G.overlays = null; G.curMarker = null; G.lastPano = null; G.svService = null;
  const mode = S.mode;
  const pano = $('pano'), gpano = $('gpano');
  if (pano) pano.hidden = mode !== 'kakao';
  if (gpano) gpano.hidden = mode !== 'google';
  const mm = $('mapMsg');
  if (mm) { mm.hidden = false; mm.textContent = t('mapEmpty'); }
}

function setMode(mode) {
  if (mode !== 'kakao' && mode !== 'google') return;
  S.mode = mode;
  document.querySelectorAll('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  clearRouteView();
  resetContainers();
  $('mapBadge').textContent = mode === 'kakao' ? t('badgeKakaoMap') : t('badgeGoogleMap');
  $('vProviderTxt').textContent = mode === 'kakao' ? t('kakaoRoadview') : t('googleStreetview');
  buildChips();
  if (mode === 'kakao') {
    showMsg(KAKAO_KEY ? 'idle' : 'noKeyKakao');
  } else {
    showMsg(S.googleKey ? 'idle' : 'noKeyGoogle');
  }
  updatePlayUI();
  updateUrl();
}

function buildChips() {
  const box = $('sampleChips');
  if (!box) return;
  box.innerHTML = '';
  const list = SAMPLES[S.mode] || SAMPLES.kakao;
  list.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = s.label;
    b.addEventListener('click', () => {
      $('inFrom').value = s.from;
      $('inTo').value = s.to;
      runPreview();
    });
    box.appendChild(b);
  });
}

function viewParam(v) { return v === 'roadview' || v === 'map' ? v : ''; }
function shareUrl(overrideView) {
  const p = new URLSearchParams();
  p.set('mode', S.mode);
  if (S.point && !S.route) {
    p.set('lat', S.point.lat.toFixed(6));
    p.set('lng', S.point.lng.toFixed(6));
    if (S.point.label) p.set('label', S.point.label);
    const vp = viewParam(overrideView !== undefined ? overrideView : S.view);
    if (vp) p.set('view', vp);
    return location.origin + location.pathname + '?' + p.toString();
  }
  const f = $('inFrom').value.trim(), tt = $('inTo').value.trim();
  if (f) p.set('from', f);
  if (tt) p.set('to', tt);
  p.set('t', S.transport);
  if (S.step !== 25) p.set('step', String(S.step));
  const v = viewParam(overrideView !== undefined ? overrideView : S.view);
  if (v) p.set('view', v);
  return location.origin + location.pathname + '?' + p.toString();
}
function updateUrl() {
  try { history.replaceState(null, '', shareUrl()); } catch (e) {}
}
function copyText(url, done) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(() => fallbackCopy(url, done));
  } else fallbackCopy(url, done);
}
function copyLink() { copyText(shareUrl(), () => toast(t('copied'))); }
function shareView(view) {
  const v = viewParam(view);
  if (!v) return;
  copyText(shareUrl(v), () => toast(t(v === 'roadview' ? 'shareRvDone' : 'shareMapDone')));
}

/* views: split (default) · roadview (pane only) · map (map only) */
function updateExitUi() {
  const ex = $('btnExitView'); if (ex) ex.hidden = S.view !== 'roadview';
  const mx = $('btnMapExit'); if (mx) mx.hidden = S.view !== 'map';
  const chip = $('mapChip'); if (chip) chip.hidden = S.view !== 'map';
}
let autoPlayTimer = null;
function autoStartPlayback() {
  clearTimeout(autoPlayTimer);
  // wait until the first panorama frame is ready, then start playing (JS timer — no browser autoplay block)
  autoPlayTimer = setTimeout(() => {
    if (S.view === 'roadview' && S.stops.length && !S.playing && !S.demo && !cleanOn) startPlay();
  }, 450);
}
function applyView(view) {
  S.view = viewParam(view) || 'split';
  document.body.classList.toggle('view-roadview', S.view === 'roadview');
  document.body.classList.toggle('view-map', S.view === 'map');
  updateExitUi();
  updateMapChip();
  relayoutAfterLayoutChange(true);
}
function setView(view) {
  const v = viewParam(view) || 'split';
  if (v === S.view) return;
  if (v !== 'roadview') { clearTimeout(autoPlayTimer); autoPlayTimer = null; }
  applyView(v);
  updateUrl();
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (e) {}
  ta.remove();
}

/* ============================================================
 * export: GPX / KML / CSV / route card PNG
 *      all built in the browser from route coordinates only (no server, no tiles,
 *      no roadview / street view imagery)
 * ============================================================ */
function routeReady() {
  return !!(S.route && S.route.points && S.route.points.length >= 2);
}
function routeNames() {
  const g = S.geo || {};
  const ko = S.lang === 'ko';
  const fromName = (g.from && g.from.name) || S.fromTxt || (ko ? '출발' : 'Start');
  const toName = (g.to && g.to.name) || S.toTxt || (ko ? '도착' : 'End');
  return { fromName: String(fromName), toName: String(toName) };
}
function routeModeInfo() {
  const mode = (S.route && S.route.mode) || S.transport;
  const lbl = mode === 'walk' ? t('tWalk') : mode === 'bike' ? t('tBike') : t('tCar');
  const emoji = mode === 'walk' ? '🚶' : mode === 'bike' ? '🚲' : '🚗';
  return { mode, lbl, emoji };
}
function routeInfoText(sep) {
  const r = S.route, m = routeModeInfo();
  const n = (S.stops || []).length;
  const parts = S.lang === 'ko'
    ? [m.lbl, '거리 ' + fmtDist(r.totalDistance), '예상 시간 ' + fmtDur(r.totalDuration), '로드뷰 지점 ' + n + '개']
    : [m.lbl, 'Distance ' + fmtDist(r.totalDistance), 'Est. time ' + fmtDur(r.totalDuration), 'Pano points ' + n];
  return parts.join(sep || ' · ');
}
function sanitizeFilePart(s, fallback) {
  let out = String(s == null ? '' : s);
  try { out = out.normalize('NFC'); } catch (_) {}
  out = out.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  out = Array.from(out).slice(0, 40).join('').replace(/[-.]+$/g, '');
  return out || fallback;
}
function exportBaseName() {
  if (!routeReady()) return null;
  const g = S.geo || {};
  const f = S.fromTxt || (g.from && g.from.name) || 'start';
  const tt = S.toTxt || (g.to && g.to.name) || 'end';
  const a = sanitizeFilePart(f, 'start'), b = sanitizeFilePart(tt, 'end');
  const m = routeModeInfo();
  let name = 'roadview-' + a + '-' + b + '-' + m.mode;
  if (name.length > 110) name = name.slice(0, 110).replace(/[-.]+$/g, '');
  return name;
}
function xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}
function buildGpx() {
  const r = S.route, pts = r.points, ko = S.lang === 'ko';
  const first = pts[0], last = pts[pts.length - 1];
  const names = routeNames(), m = routeModeInfo();
  const title = names.fromName + ' → ' + names.toName;
  const desc = routeInfoText(' · ');
  const l = [];
  l.push('<?xml version="1.0" encoding="UTF-8"?>');
  l.push('<gpx version="1.1" creator="RoadView — sajangtip.com/roadview" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">');
  l.push('  <metadata>');
  l.push('    <name>' + xmlEsc(title) + '</name>');
  l.push('    <desc>' + xmlEsc(desc) + '</desc>');
  l.push('    <time>' + new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') + '</time>');
  l.push('  </metadata>');
  l.push('  <wpt lat="' + first.lat.toFixed(6) + '" lon="' + first.lng.toFixed(6) + '"><name>' + xmlEsc((ko ? '출발 · ' : 'Start · ') + names.fromName) + '</name></wpt>');
  l.push('  <wpt lat="' + last.lat.toFixed(6) + '" lon="' + last.lng.toFixed(6) + '"><name>' + xmlEsc((ko ? '도착 · ' : 'End · ') + names.toName) + '</name></wpt>');
  l.push('  <trk>');
  l.push('    <name>' + xmlEsc(title) + '</name>');
  l.push('    <type>' + xmlEsc(m.mode) + '</type>');
  l.push('    <trkseg>');
  for (let i = 0; i < pts.length; i++) {
    l.push('      <trkpt lat="' + pts[i].lat.toFixed(6) + '" lon="' + pts[i].lng.toFixed(6) + '"></trkpt>');
  }
  l.push('    </trkseg>');
  l.push('  </trk>');
  l.push('</gpx>');
  return l.join('\n') + '\n';
}
function buildKml() {
  const r = S.route, pts = r.points, ko = S.lang === 'ko';
  const first = pts[0], last = pts[pts.length - 1];
  const names = routeNames(), m = routeModeInfo();
  const title = names.fromName + ' → ' + names.toName;
  const desc = routeInfoText(' · ');
  const coords = pts.map((p) => p.lng.toFixed(6) + ',' + p.lat.toFixed(6) + ',0').join(' ');
  const l = [];
  l.push('<?xml version="1.0" encoding="UTF-8"?>');
  l.push('<kml xmlns="http://www.opengis.net/kml/2.2">');
  l.push('  <Document>');
  l.push('    <name>' + xmlEsc(title) + '</name>');
  l.push('    <description>' + xmlEsc(desc) + '</description>');
  l.push('    <Style id="rvRoute"><LineStyle><color>ff3b9dff</color><width>4</width></LineStyle></Style>');
  l.push('    <Style id="rvStart"><IconStyle><color>ff8ad939</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>');
  l.push('    <Style id="rvEnd"><IconStyle><color>ff3d6bff</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>');
  l.push('    <Placemark>');
  l.push('      <name>' + xmlEsc((ko ? '경로 · ' : 'Route · ') + title) + '</name>');
  l.push('      <description>' + xmlEsc(desc) + '</description>');
  l.push('      <styleUrl>#rvRoute</styleUrl>');
  l.push('      <LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode>');
  l.push('        <coordinates>' + coords + '</coordinates>');
  l.push('      </LineString>');
  l.push('    </Placemark>');
  l.push('    <Placemark><name>' + xmlEsc((ko ? '출발 · ' : 'Start · ') + names.fromName) + '</name><styleUrl>#rvStart</styleUrl><Point><altitudeMode>clampToGround</altitudeMode><coordinates>' + first.lng.toFixed(6) + ',' + first.lat.toFixed(6) + ',0</coordinates></Point></Placemark>');
  l.push('    <Placemark><name>' + xmlEsc((ko ? '도착 · ' : 'End · ') + names.toName) + '</name><styleUrl>#rvEnd</styleUrl><Point><altitudeMode>clampToGround</altitudeMode><coordinates>' + last.lng.toFixed(6) + ',' + last.lat.toFixed(6) + ',0</coordinates></Point></Placemark>');
  l.push('  </Document>');
  l.push('</kml>');
  return l.join('\n') + '\n';
}
function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function buildCsv() {
  const r = S.route, names = routeNames(), m = routeModeInfo();
  const ko = S.lang === 'ko';
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate()) + ' ' + p2(now.getHours()) + ':' + p2(now.getMinutes()) + ':' + p2(now.getSeconds());
  const rows = [];
  rows.push([ko ? '경로 정보' : 'Route info']);
  rows.push(ko ? ['항목', '값'] : ['Field', 'Value']);
  rows.push([ko ? '출발' : 'Start', names.fromName]);
  rows.push([ko ? '도착' : 'Destination', names.toName]);
  rows.push([ko ? '이동수단' : 'Mode', m.lbl + ' (' + m.mode + ')']);
  rows.push([ko ? '거리(m)' : 'Distance (m)', Math.round(r.totalDistance || 0)]);
  rows.push([ko ? '소요시간(초)' : 'Duration (sec)', Math.round(r.totalDuration || 0)]);
  rows.push([ko ? '소요시간' : 'Duration', fmtDur(r.totalDuration)]);
  rows.push([ko ? '지점 수' : 'Points', (S.stops || []).length]);
  rows.push([ko ? '생성시각' : 'Generated', stamp]);
  rows.push([]);
  rows.push(['index', 'lat', 'lng', 'dist_m', 'heading_deg', 'pano_id']);
  (S.stops || []).forEach((s, i) => {
    rows.push([
      i + 1,
      (+s.lat).toFixed(6),
      (+s.lng).toFixed(6),
      Math.round(s.d || 0),
      (Math.round((+s.heading || 0) * 10) / 10).toFixed(1),
      s.panoId,
    ]);
  });
  // UTF-8 BOM so Excel reads Korean text correctly
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { try { a.remove(); } catch (_) {} try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
}
function exportFile(kind) {
  const base = exportBaseName();
  if (!base) return;
  try {
    if (kind === 'gpx') {
      downloadBlob(new Blob([buildGpx()], { type: 'application/gpx+xml;charset=utf-8' }), base + '.gpx');
      toast(t('savedGpx'));
    } else if (kind === 'kml') {
      downloadBlob(new Blob([buildKml()], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }), base + '.kml');
      toast(t('savedKml'));
    } else if (kind === 'csv') {
      downloadBlob(new Blob([buildCsv()], { type: 'text/csv;charset=utf-8' }), base + '.csv');
      toast(t('savedCsv'));
    } else if (kind === 'card') {
      exportRouteCard(base);
    }
  } catch (e) { toast(t('exportFail')); }
}

/* ---------- route card PNG (1080×1350, pure coordinates — no map tiles, no provider imagery) ---------- */
const CARD_W = 1080, CARD_H = 1350;
const CN_FONT = "'Pretendard Variable', Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
function cnFont(weight, size) { return weight + ' ' + size + 'px ' + CN_FONT; }
function rrPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function ellipsize(ctx, text, maxW) {
  const s = String(text == null ? '' : text);
  if (ctx.measureText(s).width <= maxW) return s;
  const chars = Array.from(s);
  while (chars.length && ctx.measureText(chars.join('').trimEnd() + '…').width > maxW) chars.pop();
  return chars.join('').trimEnd() + '…';
}
function wrapLines(ctx, text, maxW, maxLines) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!raw) return [''];
  const words = raw.split(' ');
  const lines = [];
  let cur = '';
  const pushLine = () => { lines.push(cur); cur = ''; };
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
    if (cur) pushLine();
    if (ctx.measureText(w).width <= maxW) { cur = w; continue; }
    let chunk = '';
    for (const ch of Array.from(w)) {
      if (!chunk || ctx.measureText(chunk + ch).width <= maxW) chunk += ch;
      else { lines.push(chunk); chunk = ch; }
    }
    cur = chunk;
  }
  if (cur) pushLine();
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(ctx, kept[maxLines - 1] + '…', maxW);
  return kept;
}
function buildCardProjection(pts, rx, ry, rw, rh, pad) {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  const avgLat = ((minLat + maxLat) / 2) * Math.PI / 180;
  const kx = Math.max(0.05, Math.cos(avgLat));
  const spanX = (maxLng - minLng) * kx, spanY = (maxLat - minLat);
  const aw = rw - pad * 2, ah = rh - pad * 2;
  let scale;
  if (spanX < 1e-12 && spanY < 1e-12) scale = 1;
  else scale = Math.min(spanX > 1e-12 ? aw / spanX : Infinity, spanY > 1e-12 ? ah / spanY : Infinity);
  if (!isFinite(scale)) scale = 1;
  const usedW = spanX * scale, usedH = spanY * scale;
  const ox = rx + (rw - usedW) / 2 - minLng * kx * scale;
  const oy = ry + (rh - usedH) / 2 + maxLat * scale;
  return {
    scale, kx,
    project: (lat, lng) => ({ x: lng * kx * scale + ox, y: oy - lat * scale }),
  };
}
function drawCardArrow(ctx, x, y, ang) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.shadowColor = 'rgba(4,10,22,.9)'; ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(13, 0); ctx.lineTo(-9, -9); ctx.lineTo(-3.5, 0); ctx.lineTo(-9, 9); ctx.closePath();
  ctx.fill();
  ctx.restore();
}
function drawRouteCard(ctx) {
  const W = CARD_W, H = CARD_H;
  const r = S.route, pts = r.points, names = routeNames(), mode = routeModeInfo();
  const ko = S.lang === 'ko';
  ctx.clearRect(0, 0, W, H);
  // outer backdrop
  let bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070b14'); bg.addColorStop(1, '#04060b');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // rounded card
  const cx = 36, cy = 36, cw = W - 72, ch = H - 72, cr = 52;
  ctx.save();
  rrPath(ctx, cx, cy, cw, ch, cr); ctx.clip();
  let g = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  g.addColorStop(0, '#121e33'); g.addColorStop(0.55, '#0c1526'); g.addColorStop(1, '#0a101c');
  ctx.fillStyle = g; ctx.fillRect(cx, cy, cw, ch);
  let rg = ctx.createRadialGradient(cx + cw * 0.5, cy + ch * 0.42, 40, cx + cw * 0.5, cy + ch * 0.42, cw * 0.78);
  rg.addColorStop(0, 'rgba(59,157,255,0.10)'); rg.addColorStop(1, 'rgba(59,157,255,0)');
  ctx.fillStyle = rg; ctx.fillRect(cx, cy, cw, ch);
  ctx.restore();
  rrPath(ctx, cx + 1, cy + 1, cw - 2, ch - 2, cr - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 2; ctx.stroke();

  const X = 96, RW = W - X * 2;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // top brand row
  const lg = ctx.createLinearGradient(X, 0, X + 34, 0);
  lg.addColorStop(0, '#3b9dff'); lg.addColorStop(1, '#5fe3c0');
  ctx.fillStyle = lg; rrPath(ctx, X, 100, 36, 36, 11); ctx.fill();
  ctx.save();
  ctx.strokeStyle = '#06101c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(X + 9, 127); ctx.bezierCurveTo(X + 18, 126, X + 14, 112, X + 27, 108); ctx.stroke();
  ctx.fillStyle = '#06101c';
  ctx.beginPath(); ctx.arc(X + 9, 127, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(X + 27, 108, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.font = cnFont(700, 26); ctx.fillStyle = 'rgba(255,255,255,0.64)';
  ctx.fillText(ko ? '길뷰 RoadView' : 'RoadView', X + 50, 128);
  ctx.font = cnFont(700, 22);
  const badgeTxt = t('cardBadge');
  const bw = ctx.measureText(badgeTxt).width + 36, bh = 44;
  const bx = X + RW - bw, by0 = 96;
  rrPath(ctx, bx, by0, bw, bh, bh / 2);
  ctx.fillStyle = 'rgba(59,157,255,.14)'; ctx.fill();
  ctx.strokeStyle = 'rgba(59,157,255,.42)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#9dd3ff'; ctx.fillText(badgeTxt, bx + 18, by0 + 30);

  // start / end timeline header
  const DOTX = X + 12, TX = X + 46, TW = X + RW - TX;
  ctx.font = cnFont(800, 44);
  const fromLines = wrapLines(ctx, names.fromName, TW, 2);
  const toLines = wrapLines(ctx, names.toName, TW, 2);
  const LH = 50;
  const startLabelY = 214, startDotY = startLabelY - 8;
  let fy = startLabelY + 52;
  ctx.fillStyle = '#f2f6ff';
  fromLines.forEach((ln) => { ctx.fillText(ln, TX, fy); fy += LH; });
  const fromLast = fy - LH;
  const endLabelY = fromLast + 82, endDotY = endLabelY - 8;
  let ty = endLabelY + 52;
  ctx.fillStyle = '#f2f6ff';
  toLines.forEach((ln) => { ctx.fillText(ln, TX, ty); ty += LH; });
  const toLast = ty - LH;
  // connector + dots
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.24)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.setLineDash([2, 10]);
  ctx.beginPath(); ctx.moveTo(DOTX, startDotY + 17); ctx.lineTo(DOTX, endDotY - 17); ctx.stroke();
  ctx.restore();
  const drawDot = (dy, fill, glow) => {
    ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 18;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(DOTX, dy, 11, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(DOTX, dy, 11, 0, Math.PI * 2); ctx.stroke();
  };
  drawDot(startDotY, '#39d98a', 'rgba(57,217,138,.75)');
  drawDot(endDotY, '#ff6b3d', 'rgba(255,107,61,.75)');
  ctx.font = cnFont(800, 22);
  ctx.fillStyle = '#6ff0b4'; ctx.fillText(ko ? '출발' : 'START', TX, startLabelY);
  ctx.fillStyle = '#ff9a6b'; ctx.fillText(ko ? '도착' : 'END', TX, endLabelY);

  // map area (drawing is coordinate-only: faint grid + glowing polyline)
  const mapY = Math.max(432, toLast + 46);
  const M = { x: 64, y: mapY, w: 952, h: 1080 - mapY, r: 34 };
  ctx.save();
  rrPath(ctx, M.x, M.y, M.w, M.h, M.r); ctx.clip();
  let mg = ctx.createLinearGradient(M.x, M.y, M.x, M.y + M.h);
  mg.addColorStop(0, '#0d1729'); mg.addColorStop(1, '#0a1120');
  ctx.fillStyle = mg; ctx.fillRect(M.x, M.y, M.w, M.h);
  ctx.strokeStyle = 'rgba(255,255,255,.045)'; ctx.lineWidth = 1;
  ctx.beginPath();
  const gs = 38;
  for (let gx = M.x + gs; gx < M.x + M.w; gx += gs) { ctx.moveTo(gx + 0.5, M.y); ctx.lineTo(gx + 0.5, M.y + M.h); }
  for (let gy2 = M.y + gs; gy2 < M.y + M.h; gy2 += gs) { ctx.moveTo(M.x, gy2 + 0.5); ctx.lineTo(M.x + M.w, gy2 + 0.5); }
  ctx.stroke();
  let cg = ctx.createRadialGradient(M.x + M.w / 2, M.y + M.h / 2, 10, M.x + M.w / 2, M.y + M.h / 2, Math.max(M.w, M.h) * 0.62);
  cg.addColorStop(0, 'rgba(59,157,255,.16)'); cg.addColorStop(1, 'rgba(59,157,255,0)');
  ctx.fillStyle = cg; ctx.fillRect(M.x, M.y, M.w, M.h);
  ctx.restore();
  rrPath(ctx, M.x + 1, M.y + 1, M.w - 2, M.h - 2, M.r - 1);
  ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 2; ctx.stroke();

  // projection (cos(lat) corrected, preserved aspect ratio)
  const pr = buildCardProjection(pts, M.x, M.y, M.w, M.h, 74);
  const xy = pts.map((p) => pr.project(p.lat, p.lng));
  const p0 = xy[0], p1 = xy[xy.length - 1];

  ctx.save();
  rrPath(ctx, M.x + 2, M.y + 2, M.w - 4, M.h - 4, M.r - 2); ctx.clip();
  const strokeTrace = () => {
    ctx.beginPath();
    ctx.moveTo(xy[0].x, xy[0].y);
    for (let i = 1; i < xy.length; i++) ctx.lineTo(xy[i].x, xy[i].y);
    ctx.stroke();
  };
  const lineGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
  lineGrad.addColorStop(0, '#5fe3c0'); lineGrad.addColorStop(0.55, '#3b9dff'); lineGrad.addColorStop(1, '#7f9bff');
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.save();
  ctx.shadowColor = 'rgba(59,157,255,.85)'; ctx.shadowBlur = 30;
  ctx.strokeStyle = lineGrad; ctx.lineWidth = 14; ctx.globalAlpha = 0.9;
  strokeTrace(); ctx.restore();
  ctx.save(); ctx.strokeStyle = lineGrad; ctx.lineWidth = 9; strokeTrace(); ctx.restore();
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.5; strokeTrace(); ctx.restore();

  // direction arrows
  let pathLen = 0;
  for (let i = 1; i < xy.length; i++) pathLen += Math.hypot(xy[i].x - xy[i - 1].x, xy[i].y - xy[i - 1].y);
  const totalD = r.points[r.points.length - 1].d || 0;
  if (totalD > 0 && pathLen > 120) {
    const nArr = Math.max(1, Math.min(6, Math.floor(pathLen / 260)));
    for (let i = 0; i < nArr; i++) {
      const f = (i + 0.5) / nArr;
      const a = pointAt(r, totalD * Math.max(0, f - 0.01));
      const b = pointAt(r, totalD * Math.min(1, f + 0.01));
      const pa = pr.project(a.lat, a.lng), pb = pr.project(b.lat, b.lng);
      const dx = pb.x - pa.x, dy = pb.y - pa.y;
      if (Math.hypot(dx, dy) < 1) continue;
      drawCardArrow(ctx, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2, Math.atan2(dy, dx));
    }
  }

  // start / end pins + label chips
  const drawPin = (pt, fill, glow) => {
    ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 22;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(8,14,26,.9)'; ctx.beginPath(); ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2); ctx.fill();
  };
  drawPin(p0, '#39d98a', 'rgba(57,217,138,.8)');
  drawPin(p1, '#ff6b3d', 'rgba(255,107,61,.8)');
  const drawChip = (pt, text, bgc, fgc, preferAbove) => {
    ctx.font = cnFont(800, 23);
    const w = ctx.measureText(text).width + 30, h = 42;
    let px0 = pt.x - w / 2;
    let py0 = preferAbove ? pt.y - 34 - h : pt.y + 34;
    if (preferAbove && py0 < M.y + 10) py0 = pt.y + 34;
    if (!preferAbove && py0 + h > M.y + M.h - 10) py0 = pt.y - 34 - h;
    px0 = Math.max(M.x + 10, Math.min(M.x + M.w - w - 10, px0));
    py0 = Math.max(M.y + 10, Math.min(M.y + M.h - h - 10, py0));
    rrPath(ctx, px0, py0, w, h, h / 2);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    ctx.fillStyle = bgc; ctx.fill(); ctx.restore();
    ctx.fillStyle = fgc; ctx.fillText(text, px0 + 15, py0 + 30);
  };
  drawChip(p0, ko ? '출발' : 'Start', '#39d98a', '#04210f', true);
  drawChip(p1, ko ? '도착' : 'End', '#ff6b3d', '#2a0d02', false);
  ctx.restore();

  // summary badges
  const items = [
    fmtDist(r.totalDistance),
    r.totalDuration ? fmtDur(r.totalDuration) : '–',
    mode.emoji + ' ' + mode.lbl,
    t('cardPoints', { n: (S.stops || []).length }),
  ];
  const bx0 = 96, maxW = W - 96 * 2, startBy = 1108;
  for (let size = 27; size >= 19; size -= 2) {
    ctx.font = cnFont(700, size);
    const padX = size >= 25 ? 22 : 18, gap = 14, hh = size >= 25 ? 62 : 54;
    const widths = items.map((s2) => ctx.measureText(s2).width + padX * 2);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
    if (total <= maxW || size <= 19) {
      let x = bx0, y = startBy;
      for (let i = 0; i < items.length; i++) {
        if (x + widths[i] > bx0 + maxW && x > bx0) { x = bx0; y += hh + 12; }
        rrPath(ctx, x, y, widths[i], hh, hh / 2);
        ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#eaf1ff';
        ctx.fillText(items[i], x + padX, y + hh / 2 + size * 0.36);
        x += widths[i] + gap;
      }
      break;
    }
  }

  // footer
  ctx.font = cnFont(600, 22); ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.42)';
  ctx.fillText('길뷰 RoadView · sajangtip.com/roadview', 96, 1288);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.30)';
  const dd = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  ctx.fillText(dd.getFullYear() + '.' + p2(dd.getMonth() + 1) + '.' + p2(dd.getDate()), W - 96, 1288);
  ctx.textAlign = 'left';
}
async function exportRouteCard(base) {
  if (!routeReady()) return;
  try {
    try {
      if (document.fonts && document.fonts.load) {
        await Promise.race([
          document.fonts.load("800 44px 'Pretendard Variable'", '가나다 ABC 123'),
          new Promise((res) => setTimeout(res, 1800)),
        ]);
      }
    } catch (_) {}
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W; canvas.height = CARD_H;
    const ctx = canvas.getContext('2d');
    drawRouteCard(ctx);
    const blob = await new Promise((res) => { try { canvas.toBlob(res, 'image/png'); } catch (_) { res(null); } });
    if (!blob) throw new Error('toBlob failed');
    downloadBlob(blob, base + '.png');
    toast(t('savedCard'));
  } catch (e) {
    toast(t('exportFail'));
  }
}

/* ============================================================
 * guide modal
 * ============================================================ */
function statusTag(ok, pendingTxt) {
  if (ok === true) return `<span class="tag on">${S.lang === 'ko' ? '연결됨' : 'Connected'}</span>`;
  if (ok === false) return `<span class="tag off">${pendingTxt || (S.lang === 'ko' ? '대기 중' : 'Pending')}</span>`;
  return `<span class="tag">${S.lang === 'ko' ? '확인 중…' : 'Checking…'}</span>`;
}

function guideHtml() {
  const ko = S.lang === 'ko';
  const jsOk = !!KAKAO_KEY;
  const wkOk = S.workerConfigured === true;
  const gkOk = !!S.googleKey;
  if (ko) {
    return `
<h3 class="g-h">🌍 구글 스트리트뷰 API 키 <span class="tag ${gkOk ? 'on' : 'off'}">${gkOk ? '이 브라우저에 키 저장됨' : '사용자 키 필요'}</span></h3>
<p class="g-p">해외 모드는 사용자의 Google Maps API 키로 동작합니다. 키는 이 브라우저의 <code>localStorage</code>에만 저장되고 서버로 전송·보관되지 않습니다.</p>
<ol class="g-ol">
  <li><b>Google Cloud Console</b>(console.cloud.google.com) → 상단 프로젝트 선택 → <b>새 프로젝트</b>(예: <code>sajangtip-roadview</code>). 이미 쓰는 Firebase 프로젝트 <code>yeogi-community-mvp</code>(Blaze 요금제)를 그대로 써도 되지만, 이 앱 전용 프로젝트로 분리하면 사용량·권한·예산을 따로 관리할 수 있어요. (Maps Platform은 결제 계정 연결이 필요합니다 — 무료 한도 안에서도 결제 수단 등록은 필요해요.)</li>
  <li><b>API 및 서비스 → 라이브러리</b>에서 사용 설정: <b>Maps JavaScript API</b>(지도·스트리트뷰), <b>Geocoding API</b>(주소→좌표), <b>Directions API</b> 또는 <b>Routes API</b>(경로 계산)</li>
  <li><b>API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → API 키</b> → 생성된 키 복사</li>
  <li>같은 화면에서 <b>키 제한</b>:
    <ul class="g-ul">
      <li>애플리케이션 제한사항 → <b>HTTP 리퍼러(웹사이트)</b> → <code>https://sajangtip.com/roadview/*</code>, <code>https://sajangtip.com/*</code> 추가 (로컬 테스트용 <code>http://localhost:*</code>는 필요할 때만)</li>
      <li>API 제한사항 → 위 3개 API만 선택</li>
    </ul>
  </li>
  <li><b>결제 → 예산 및 알림</b>에서 월 예산(예: $1) 알림을 걸어 두면 실수로 과금될 때 바로 알 수 있어요.</li>
  <li>오른쪽 <b>「구글 스트리트뷰 API 키」</b> 칸에 키를 붙여넣고 <b>저장</b> → 상단에서 <b>🌍 해외 · 구글 스트리트뷰</b> 선택 → 주소 입력 → <b>경로 미리보기</b>.</li>
</ol>
<p class="g-p"><b>무료 한도 (2025-03-01 이후, 매월 · SKU별)</b></p>
<table class="g-tbl">
  <tr><th>항목</th><th>무료 한도</th><th>분류</th></tr>
  <tr><td>지도 로드 (Maps JavaScript API · Dynamic Maps)</td><td>월 10,000회</td><td>Essentials</td></tr>
  <tr><td>동적 스트리트뷰 (Dynamic Street View)</td><td>월 5,000회</td><td>Pro</td></tr>
  <tr><td>정적 스트리트뷰 (Static Street View)</td><td>월 10,000회</td><td>Essentials</td></tr>
  <tr><td>지오코딩 (Geocoding)</td><td>월 10,000회</td><td>Essentials</td></tr>
  <tr><td>길찾기 (Routes: Compute Routes Essentials)</td><td>월 10,000회</td><td>Essentials</td></tr>
</table>
<p class="g-p">한도 초과 시(2026-12 가격표, 1,000회당): 동적 스트리트뷰 $14 · 길찾기 $5 · 지오코딩 $5 · 지도 로드 $7.</p>
<div class="g-note warn">스트리트뷰 모드는 경로의 샘플 지점마다 스트리트뷰 조회가 일어납니다. 간격 10m로 긴 경로를 자주 미리보기하면 무료 한도를 빨리 쓰니 <b>25~50m 간격</b>을 권장해요. (경로가 길면 자동으로 간격을 넓히고 최대 80개 지점까지만 조회합니다.)</div>
<div class="g-note warn"><b>한국은 카카오 로드뷰를 쓰세요.</b> 구글 스트리트뷰는 한국 커버리지가 제한적이고 오래된 사진이 많습니다. 구글 모드는 해외 주소용입니다.</div>

<h3 class="g-h">🇰🇷 카카오 로드뷰 <span class="tag ${jsOk && wkOk ? 'on' : 'off'}">${jsOk && wkOk ? '연결됨' : '설정 확인'}</span></h3>
<p class="g-p">한국 모드는 이 사이트에 연결된 카카오 키로 동작합니다. 운영자가 한 번 설정하면 사용자는 키를 넣지 않아도 됩니다.</p>
<div class="g-status">
  <div><span>JavaScript 키 (도메인 <code>https://sajangtip.com</code> 제한)</span><span class="st ${jsOk ? 'ok' : 'wait'}">${jsOk ? '연결됨' : '미연결'}</span></div>
  <div><span>REST 프록시 Worker (<code>roadview-proxy</code>)</span><span class="st ${wkOk ? 'ok' : 'wait'}">${wkOk ? '연결됨' : (S.workerConfigured === false ? '키 미등록' : '확인 중')}</span></div>
</div>
<p class="g-p"><b>카카오 개발자 콘솔에서 하는 일 (운영자용)</b></p>
<ol class="g-ol">
  <li>developers.kakao.com → 내 앱 → 앱 선택(또는 앱 생성)</li>
  <li>제품 설정 → <b>카카오맵</b> → 사용 설정 <b>ON</b>. 개발자 계정에서 <b>첫 번째로 활성화한 앱</b>에만 무료 쿼터가 제공됩니다.</li>
  <li>앱 → <b>플랫폼 키</b> → JavaScript 키 수정 → <b>JavaScript SDK 도메인</b>에 <code>https://sajangtip.com</code> 등록</li>
  <li>JavaScript 키는 <code>roadview/js/config.js</code>에, REST API 키는 Cloudflare Worker <code>roadview-proxy</code>의 비밀값 <code>KAKAO_REST_KEY</code>로 보관</li>
</ol>
<p class="g-p"><b>카카오 무료 쿼터 (첫 활성화 앱, 2026-07-21 이후)</b></p>
<table class="g-tbl">
  <tr><th>API</th><th>무료 쿼터</th></tr>
  <tr><td>지도 Web(JavaScript) SDK</td><td>일 300,000회</td></tr>
  <tr><td>주소→좌표 · 키워드로 장소 검색</td><td>일 100,000회</td></tr>
  <tr><td>자동차 길찾기 (카카오내비)</td><td>일 10,000회</td></tr>
  <tr><td>도보 · 자전거 · 대중교통 경로 조회</td><td>각 일 1,000회</td></tr>
</table>
<div class="g-note ok">Biz Wallet 연결과 유료 API 사용 설정은 켜지 않습니다(무료 쿼터만 사용).</div>

<h3 class="g-h">📥 내보내기 · 클린 재생</h3>
<p class="g-p">${t('guideExpP')}</p>
<div class="g-note ok">${t('guideExpNote')}</div>
`;
  }
  return `
<h3 class="g-h">🌍 Google Street View API key <span class="tag ${gkOk ? 'on' : 'off'}">${gkOk ? 'Key saved in this browser' : 'Your own key needed'}</span></h3>
<p class="g-p">Global mode runs on your own Google Maps API key. It is kept only in this browser’s <code>localStorage</code> and never sent to or stored on any server.</p>
<ol class="g-ol">
  <li>Open <b>Google Cloud Console</b> (console.cloud.google.com) → pick or create a project (e.g. <code>sajangtip-roadview</code>). You may reuse your existing Firebase project <code>yeogi-community-mvp</code> (Blaze), but a dedicated project keeps usage, permissions and budget separate. Maps Platform requires a linked billing account (a payment method is required even within the free tier).</li>
  <li><b>APIs &amp; Services → Library</b>: enable <b>Maps JavaScript API</b>, <b>Geocoding API</b>, and <b>Directions API</b> or <b>Routes API</b>.</li>
  <li><b>APIs &amp; Services → Credentials → Create credentials → API key</b>, then copy the key.</li>
  <li><b>Restrict the key</b>: Application restriction → <b>HTTP referrers (websites)</b> → add <code>https://sajangtip.com/roadview/*</code> and <code>https://sajangtip.com/*</code>; API restriction → the 3 APIs above only.</li>
  <li><b>Billing → Budgets &amp; alerts</b>: set a monthly budget alert (e.g. $1).</li>
  <li>Paste the key into <b>“Google Street View API key”</b> on the right and save, then pick <b>🌍 Global · Google Street View</b> at the top and preview a route.</li>
</ol>
<p class="g-p"><b>Free monthly caps (since 2025-03-01, per SKU)</b></p>
<table class="g-tbl">
  <tr><th>SKU</th><th>Free / month</th><th>Tier</th></tr>
  <tr><td>Map loads (Maps JavaScript API · Dynamic Maps)</td><td>10,000</td><td>Essentials</td></tr>
  <tr><td>Dynamic Street View</td><td>5,000</td><td>Pro</td></tr>
  <tr><td>Static Street View</td><td>10,000</td><td>Essentials</td></tr>
  <tr><td>Geocoding</td><td>10,000</td><td>Essentials</td></tr>
  <tr><td>Routes: Compute Routes Essentials</td><td>10,000</td><td>Essentials</td></tr>
</table>
<p class="g-p">Beyond the cap (Dec 2026 price list, per 1,000): Dynamic Street View $14 · Routes $5 · Geocoding $5 · Map loads $7.</p>
<div class="g-note warn">Street View mode looks up a panorama for every sampled point. Use a <b>25–50 m step</b> for long routes (the app widens the step automatically and caps lookups at 80 points).</div>
<div class="g-note warn"><b>Use Kakao Roadview for Korea.</b> Google Street View coverage in Korea is limited and often outdated.</div>

<h3 class="g-h">🇰🇷 Kakao Roadview <span class="tag ${jsOk && wkOk ? 'on' : 'off'}">${jsOk && wkOk ? 'Connected' : 'Check setup'}</span></h3>
<div class="g-status">
  <div><span>JavaScript key (restricted to <code>https://sajangtip.com</code>)</span><span class="st ${jsOk ? 'ok' : 'wait'}">${jsOk ? 'Connected' : 'Missing'}</span></div>
  <div><span>REST proxy Worker (<code>roadview-proxy</code>)</span><span class="st ${wkOk ? 'ok' : 'wait'}">${wkOk ? 'Connected' : (S.workerConfigured === false ? 'Key missing' : 'Checking…')}</span></div>
</div>
<table class="g-tbl">
  <tr><th>Kakao API (first activated app)</th><th>Free quota</th></tr>
  <tr><td>Map Web (JavaScript) SDK</td><td>300,000 / day</td></tr>
  <tr><td>Address · keyword search (Local REST)</td><td>100,000 / day each</td></tr>
  <tr><td>Car directions</td><td>10,000 / day</td></tr>
  <tr><td>Walk · bike · transit routes</td><td>1,000 / day each</td></tr>
</table>
<div class="g-note ok">Biz Wallet and paid APIs stay off — free quota only.</div>

<h3 class="g-h">📥 Export · Clean View</h3>
<p class="g-p">${t('guideExpP')}</p>
<div class="g-note ok">${t('guideExpNote')}</div>
`;
}

function openGuide() {
  $('guideBody').innerHTML = guideHtml();
  $('guideModal').hidden = false;
}
function closeGuide() { $('guideModal').hidden = true; }

/* ============================================================
 * URL params
 * ============================================================ */
function readUrl() {
  const p = new URLSearchParams(location.search);
  if (p.get('mode') === 'google' || p.get('mode') === 'kakao') S.mode = p.get('mode');
  const tr = p.get('t');
  if (tr === 'car' || tr === 'walk' || tr === 'bike') S.transport = tr;
  const st = +p.get('step');
  if ([10, 25, 50, 100].indexOf(st) >= 0) S.step = st;
  if (p.get('from')) S.fromTxt = p.get('from');
  if (p.get('to')) S.toTxt = p.get('to');
  S.view = viewParam(p.get('view')) || 'split';
  const hasRoute = !!(S.fromTxt && S.toTxt);
  // single-point coordinates win only when no route is given (Kakao only)
  S.point = (!hasRoute && S.mode === 'kakao') ? readPointFromUrl(p) : null;
  return hasRoute;
}

function syncSeg() {
  document.querySelectorAll('#transportSeg button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.transport));
  document.querySelectorAll('#speedSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.s === S.speed));
  document.querySelectorAll('#stepSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.st === S.step));
  document.querySelectorAll('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode));
}

/* ============================================================
 * health
 * ============================================================ */
function checkWorkerHealth() {
  if (!WORKER) { S.workerConfigured = false; return; }
  fetch(WORKER + '/health').then((r) => r.json()).then((d) => {
    S.workerConfigured = !!(d && d.configured);
    if (!$('guideModal').hidden) $('guideBody').innerHTML = guideHtml();
  }).catch(() => { S.workerConfigured = false; });
}

/* ============================================================
 * events & init
 * ============================================================ */
function bindEvents() {
  $('btnLang').addEventListener('click', () => setLang(S.lang === 'ko' ? 'en' : 'ko'));

  $('modeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (b && b.dataset.mode !== S.mode) { if (S.point) endPointMode(); setMode(b.dataset.mode); }
  });

  $('transportSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b || b.dataset.t === S.transport) return;
    S.transport = b.dataset.t;
    syncSeg();
    updateUrl();
    if (S.route && $('inFrom').value.trim() && $('inTo').value.trim()) runPreview();
  });

  $('speedSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-s]');
    if (!b) return;
    S.speed = +b.dataset.s;
    syncSeg();
    updateUrl();
  });

  $('stepSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-st]');
    if (!b) return;
    const st = +b.dataset.st;
    if (st === S.step) return;
    S.step = st;
    syncSeg();
    updateUrl();
    if (S.route) resample();
  });

  $('btnSwap').addEventListener('click', () => {
    const a = $('inFrom').value, b = $('inTo').value;
    $('inFrom').value = b; $('inTo').value = a;
    S.fromTxt = b; S.toTxt = a;
    updateUrl();
    if (S.route) runPreview();
  });

  $('btnGo').addEventListener('click', () => runPreview());
  $('btnCopy').addEventListener('click', copyLink);
  $('btnShareRv').addEventListener('click', () => shareView('roadview'));
  $('btnShareMap').addEventListener('click', () => shareView('map'));
  $('btnExitView').addEventListener('click', () => setView('split'));
  $('btnMapExit').addEventListener('click', () => setView('split'));

  $('inFrom').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('inTo').focus(); } });
  $('inTo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runPreview(); } });
  ['inFrom', 'inTo'].forEach((id) => $(id).addEventListener('input', () => { S.fromTxt = $('inFrom').value; S.toTxt = $('inTo').value; }));

  $('btnPlay').addEventListener('click', () => { if (S.playing) stopPlayback(); else startPlay(); });
  $('btnPrev').addEventListener('click', () => { stopPlayback(); gotoStop(S.cur - 1); });
  $('btnNext').addEventListener('click', () => { stopPlayback(); gotoStop(S.cur + 1); });
  $('scrub').addEventListener('input', (e) => { const v = +e.target.value; stopPlayback(); gotoStop(v, true); });

  // export (route coordinates only)
  $('btnGpx').addEventListener('click', () => exportFile('gpx'));
  $('btnKml').addEventListener('click', () => exportFile('kml'));
  $('btnCsv').addEventListener('click', () => exportFile('csv'));
  $('btnCard').addEventListener('click', () => exportFile('card'));

  // clean fullscreen playback
  $('btnClean').addEventListener('click', enterClean);
  $('btnCleanPause').addEventListener('click', () => {
    if (S.playing) stopPlayback(); else startPlay();
    updateCleanHud(); wakeCleanHud();
  });
  $('btnCleanClose').addEventListener('click', () => exitClean());
  document.addEventListener('pointermove', () => { if (cleanOn) wakeCleanHud(); }, { passive: true });
  document.addEventListener('pointerdown', () => { if (cleanOn) wakeCleanHud(); }, { passive: true });
  document.addEventListener('fullscreenchange', () => {
    if (cleanOn && cleanFsTried && !document.fullscreenElement) exitClean(true);
  });

  $('viewerMsg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'guide') openGuide();
    else if (act === 'demo') startDemo();
    else if (act === 'retry') { if (S.point) runPoint(); else if (S.route && S.geo.from && !S.stops.length) resample(); else runPreview(); }
  });

  $('btnSettings').addEventListener('click', openGuide);
  $('btnGuide').addEventListener('click', openGuide);
  $('btnGuide2').addEventListener('click', openGuide);
  $('btnGuideClose').addEventListener('click', closeGuide);
  $('guideModal').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeGuide(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (cleanOn) { e.preventDefault(); exitClean(); return; }
    if (!$('guideModal').hidden) closeGuide();
  });

  // Google key card
  $('btnSaveKey').addEventListener('click', () => {
    const v = $('inGKey').value.trim();
    if (!v) { toast(t('gKeyPh')); $('inGKey').focus(); return; }
    const changed = G.loaded && G.loadedKey && G.loadedKey !== v;
    S.googleKey = v;
    try { localStorage.setItem(LS_GKEY, v); } catch (_) {}
    toast(changed ? t('keySavedReload') : t('keySaved'));
    if (S.mode === 'google' && S.msgType === 'noKeyGoogle') { if (changed) location.reload(); else showMsg('idle'); }
  });
  $('btnClearKey').addEventListener('click', () => {
    S.googleKey = '';
    $('inGKey').value = '';
    try { localStorage.removeItem(LS_GKEY); } catch (_) {}
    toast(t('keyCleared'));
    if (S.mode === 'google') { clearRouteView(); resetContainers(); showMsg('noKeyGoogle'); }
  });

  // resize → relayout Kakao roadview/map
  let rt = null;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      try { if (K.roadview) K.roadview.relayout(); if (K.map) K.map.relayout(); } catch (e) {}
    }, 180);
  });

  // PWA install
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    S.installEvt = e;
    $('btnInstall').hidden = false;
  });
  $('btnInstall').addEventListener('click', () => {
    if (S.installEvt) { S.installEvt.prompt(); S.installEvt = null; $('btnInstall').hidden = true; }
  });
}

function init() {
  try { S.lang = localStorage.getItem(LS_LANG) || ((navigator.language || 'ko').toLowerCase().indexOf('ko') === 0 ? 'ko' : 'en'); } catch (_) { S.lang = 'ko'; }
  if (S.lang !== 'en') S.lang = 'ko';
  try { S.googleKey = localStorage.getItem(LS_GKEY) || ''; } catch (_) { S.googleKey = ''; }

  const hasRoute = readUrl();
  $('inFrom').value = S.fromTxt || '';
  $('inTo').value = S.toTxt || '';
  $('inGKey').value = S.googleKey || '';
  syncSeg();
  bindEvents();
  applyI18n();
  setMode(S.mode);
  applyView(S.view);
  checkWorkerHealth();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }

  if (hasRoute) {
    const ready = (S.mode === 'kakao' && KAKAO_KEY) || (S.mode === 'google' && S.googleKey);
    if (ready) { setTimeout(() => runPreview(), 80); }
    else showMsg(S.mode === 'kakao' ? 'noKeyKakao' : 'noKeyGoogle');
  } else if (S.point) {
    if (KAKAO_KEY) setTimeout(() => runPoint(), 80);
    else showMsg('noKeyKakao');
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
