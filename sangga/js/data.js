/* 상가온 (SANGGA ON) · 예시 매물 데이터 & 서울 전역 지역 좌표 (v4)
 * - 이 파일의 SEED_LISTINGS 16건은 모두 화면·기능 시연용 '예시 매물'이며 서울 전역에 고르게 배치했습니다. 실제 매물·실제 연락처가 아닙니다.
 * - 연락처는 안심번호 예시(0507-0000-100X)만 사용합니다.
 * - 실제 공용 매물(대표 실매물 ilwon-real-01 포함)은 상가온 공용 API(Cloudflare Worker + D1)에서 불러옵니다. (js/api.js)
 */
(function (global) {
  'use strict';

  var PYEONG = 3.305785; // 1평 = 3.305785㎡

  var INDUSTRIES = ['음식점', '카페', '미용·뷰티', '소매·편의', '사무실', '기타'];

  var DEAL_TYPES = ['신규임대', '임차(양도)', '매매']; // API 표준(임대(양도) 별칭도 허용)

  // 등록자 구분 기본값
  var REGISTRANT_BY_DEAL = {
    '신규임대': '임대인 본인',
    '임차(양도)': '기존 임차인',
    '매매': '임대인 본인'
  };

  // 업종별 기본 사진(사진 미첨부 시 사용)
  var PHOTO_BY_INDUSTRY = {
    '음식점': ['img/food.jpg', 'img/storefront.jpg'],
    '카페': ['img/cafe.jpg', 'img/storefront.jpg'],
    '미용·뷰티': ['img/salon.jpg', 'img/storefront.jpg'],
    '소매·편의': ['img/retail.jpg', 'img/storefront.jpg'],
    '사무실': ['img/office.jpg', 'img/storefront.jpg'],
    '기타': ['img/storefront.jpg', 'img/office.jpg']
  };
  var THUMB_BY_INDUSTRY = {
    '음식점': 'img/thumb/food.jpg',
    '카페': 'img/thumb/cafe.jpg',
    '미용·뷰티': 'img/thumb/salon.jpg',
    '소매·편의': 'img/thumb/retail.jpg',
    '사무실': 'img/thumb/office.jpg',
    '기타': 'img/thumb/storefront.jpg'
  };

  // 서울 전체 지도 기본 영역 (남서 ~ 북동)
  var SEOUL_BOUNDS = [[37.428, 126.75], [37.705, 127.185]];

  // 메인 필터바 '지역' 셀렉터 — 서울 6개 권역 (gus: 목록 필터용 구 이름, bounds: 지도 이동 영역)
  var ZONES = [
    { id: 'all',     label: '서울 전체',        gus: null, bounds: SEOUL_BOUNDS },
    { id: 'gangnam', label: '강남·서초·송파',    gus: ['강남구', '서초구', '송파구'], bounds: [[37.460, 126.985], [37.536, 127.150]] },
    { id: 'central', label: '마포·용산·종로·중구', gus: ['마포구', '용산구', '종로구', '중구'], bounds: [[37.515, 126.895], [37.605, 127.012]] },
    { id: 'east',    label: '성동·광진·강동',    gus: ['성동구', '광진구', '강동구'], bounds: [[37.520, 127.035], [37.575, 127.165]] },
    { id: 'west',    label: '영등포·구로·강서',  gus: ['영등포구', '구로구', '강서구'], bounds: [[37.485, 126.800], [37.585, 126.945]] },
    { id: 'gwanak',  label: '관악·동작',         gus: ['관악구', '동작구'], bounds: [[37.430, 126.895], [37.515, 126.995]] },
    { id: 'north',   label: '노원·성북·강북',    gus: ['노원구', '성북구', '강북구'], bounds: [[37.585, 126.975], [37.710, 127.110]] }
  ];

  // STEP 2 등록 프리셋 · 미니맵 빠른 이동 (서울 주요 상권 11곳)
  var DISTRICTS = [
    { id: 'gangnam', label: '강남',       gu: '강남구', dong: '역삼동',   addr: '서울 강남구 역삼동',   lat: 37.4979, lng: 127.0276, station: '2호선·신분당선 강남역' },
    { id: 'irwon',   label: '일원동',      gu: '강남구', dong: '일원동',   addr: '서울 강남구 일원동',   lat: 37.4836, lng: 127.0835, station: '수인분당선 일원역' },
    { id: 'seongsu', label: '성수·건대',   gu: '성동구', dong: '성수동',   addr: '서울 성동구 성수동',   lat: 37.5436, lng: 127.0635, station: '2호선 성수역·건대입구역' },
    { id: 'hongdae', label: '홍대·마포',   gu: '마포구', dong: '서교동',   addr: '서울 마포구 서교동',   lat: 37.5573, lng: 126.9237, station: '2호선·경의중앙선 홍대입구역' },
    { id: 'jongno',  label: '종로·을지로', gu: '종로구', dong: '익선동',   addr: '서울 종로구 익선동',   lat: 37.5714, lng: 126.9910, station: '1·3·5호선 종로3가역' },
    { id: 'yongsan', label: '용산',        gu: '용산구', dong: '이태원동', addr: '서울 용산구 이태원동', lat: 37.5345, lng: 126.9946, station: '6호선 이태원역·녹사평역' },
    { id: 'yeouido', label: '여의도·영등포', gu: '영등포구', dong: '여의도동', addr: '서울 영등포구 여의도동', lat: 37.5219, lng: 126.9245, station: '5·9호선 여의도역' },
    { id: 'sillim',  label: '신림',        gu: '관악구', dong: '신림동',   addr: '서울 관악구 신림동',   lat: 37.4842, lng: 126.9295, station: '2호선 신림역·서울대입구역' },
    { id: 'nowon',   label: '노원',        gu: '노원구', dong: '상계동',   addr: '서울 노원구 상계동',   lat: 37.6550, lng: 127.0615, station: '4·7호선 노원역' },
    { id: 'magok',   label: '마곡',        gu: '강서구', dong: '마곡동',   addr: '서울 강서구 마곡동',   lat: 37.5600, lng: 126.8275, station: '9호선 마곡역·양천향교역' },
    { id: 'jamsil',  label: '잠실·문정',   gu: '송파구', dong: '문정동',   addr: '서울 송파구 문정동',   lat: 37.4990, lng: 127.1105, station: '2호선 잠실역·8호선 문정역' }
  ];

  // 동 이름 → 가까운 역 (키워드 검색 매칭용)
  var STATION_BY_DONG = {
    '일원동': '수인분당선 일원역',
    '역삼동': '2호선 강남역·역삼역',
    '논현동': '7호선·신분당선 논현역',
    '삼성동': '2호선 삼성역',
    '문정동': '8호선 문정역',
    '천호동': '5·8호선 천호역',
    '성수동': '2호선 성수역',
    '화양동': '2·7호선 건대입구역',
    '명동': '4호선 명동역',
    '익선동': '1·3·5호선 종로3가역',
    '연남동': '2호선·공항철도 홍대입구역',
    '이태원동': '6호선 이태원역',
    '여의도동': '5·9호선 여의도역',
    '마곡동': '9호선 마곡역',
    '상계동': '4·7호선 노원역',
    '신림동': '2호선 신림역·서울대입구역',
    '서교동': '2호선·경의중앙선 홍대입구역'
  };

  // 예시 매물 16건 (서울 전역) — 가격 단위: 만원, 면적: ㎡
  var SEED_LISTINGS = [
    {
      id: 'seed-01', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '음식점',
      title: '일원역 도보 3분 · 1층 음식점 — 무권리, 즉시 입주',
      description: '일원역 2번 출구에서 도보 3분 거리의 1층 상가입니다.\n\n· 전면 유리로 채광 좋고, 점심·저녁 모두 유동인구가 꾸준한 골목입니다.\n· 급배수·덕트 기본 설비 완비, 주방 배기 덕트 천장 연결 상태입니다.\n· 권리금 없이 보증금·월세만으로 바로 계약 가능하며 즉시 입주됩니다.\n· 주차 1대 가능(건물 뒤 지정 자리).\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2500, monthly: 240, maint: 28, premium: 0, salePrice: 0,
      areaM2: 79.3, floor: 1, totalFloors: 4, bathrooms: 2, parking: 1,
      moveIn: '즉시입주', address: '서울 강남구 일원동 680-12', dong: '일원동',
      lat: 37.4795, lng: 127.0860,
      photos: ['img/food.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1001', contactMode: 'ansim',
      createdAt: '2027-01-02T08:30:00+09:00'
    },
    {
      id: 'seed-02', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '사무실',
      title: '역삼역 5분 · 35평 사무실 — 무권리, 즉시 입주',
      description: '역삼역에서 도보 5분, 오피스 빌딩 5층 사무실입니다.\n\n· 전용 35평, 사무실 분할 없이 통으로 사용하실 수 있습니다.\n· 냉·난방 개별 제어, 천장형 시스템에어컨 2대 설치되어 있습니다.\n· 엘리베이터 2대, 건물 내 주차 1대 포함.\n· 무권리로 인테리어 후 바로 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 1000, monthly: 220, maint: 40, premium: 0, salePrice: 0,
      areaM2: 115.7, floor: 5, totalFloors: 12, bathrooms: 2, parking: 1,
      moveIn: '즉시입주', address: '서울 강남구 역삼동 825-10', dong: '역삼동',
      lat: 37.5020, lng: 127.0350,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1002', contactMode: 'ansim',
      createdAt: '2027-01-02T08:10:00+09:00'
    },
    {
      id: 'seed-03', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '미용·뷰티',
      title: '논현역 2층 미용실 양도 — 4석, 샴푸대 완비',
      description: '논현역 인근 2층 미용실을 양도합니다.\n\n· 시술대 4석, 샴푸대 2대, 대형 거울·조명 일체 포함입니다.\n· 도로변 큰 간판 노출이 가능한 2층 코너 자리입니다.\n· 단골 고객층이 있어 오픈 즉시 영업이 가능합니다.\n· 2월 중순 입주 협의 가능하며, 임대인 승인 완료 상태입니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 250, maint: 25, premium: 5000, salePrice: 0,
      areaM2: 72.7, floor: 2, totalFloors: 6, bathrooms: 1, parking: 1,
      moveIn: '2027-02-15', address: '서울 강남구 논현동 145-8', dong: '논현동',
      lat: 37.5195, lng: 127.0180,
      photos: ['img/salon.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1003', contactMode: 'ansim',
      createdAt: '2027-01-02T07:50:00+09:00'
    },
    {
      id: 'seed-04', seed: true, status: 'active',
      dealType: '매매', registrant: '임대인 본인', industry: '소매·편의',
      title: '삼성역 인근 1층 소매 상가 매매 — 임차인 있는 수익형',
      description: '삼성역 도보 7분, 1층 소매 상가를 매매합니다.\n\n· 전용 28평, 현재 편의 소매점이 임대 중이며 보증금 5,000만 원·월세 220만 원 조건입니다.\n· 월세 수익을 그대로 이어받을 수 있어 수익형 상가로 적합합니다.\n· 토지 지분 포함, 근저당 없는 깨끗한 물건입니다.\n· 임대 승계 또는 실사용 모두 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 5000, monthly: 220, maint: 35, premium: 0, salePrice: 85000,
      areaM2: 92.6, floor: 1, totalFloors: 8, bathrooms: 1, parking: 2,
      moveIn: '즉시입주', address: '서울 강남구 삼성동 159-3', dong: '삼성동',
      lat: 37.5080, lng: 127.0600,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1004', contactMode: 'ansim',
      createdAt: '2027-01-02T07:30:00+09:00'
    },
    {
      id: 'seed-05', seed: true, status: 'active',
      dealType: '매매', registrant: '임대인 본인', industry: '사무실',
      title: '문정역 4층 사무실 매매 — 42평, 월세 수익형',
      description: '문정역 도보 4분, 업무용 빌딩 4층 사무실을 매매합니다.\n\n· 전용 42평, 현재 임대 중으로 보증금 2,000만 원·월세 150만 원입니다.\n· 법원·법무사 등 관련 업종 밀집 지역으로 공실 위험이 낮습니다.\n· 건물 주차 3대 포함, 관리비는 별도입니다.\n· 매매 후 임대 승계 조건입니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 150, maint: 45, premium: 0, salePrice: 62000,
      areaM2: 138.8, floor: 4, totalFloors: 10, bathrooms: 2, parking: 3,
      moveIn: '즉시입주', address: '서울 송파구 문정동 645-2', dong: '문정동',
      lat: 37.4862, lng: 127.1233,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1005', contactMode: 'ansim',
      createdAt: '2027-01-02T07:10:00+09:00'
    },
    {
      id: 'seed-06', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '음식점',
      title: '천호역 1층 음식점 자리 — 무권리, 25평, 즉시 입주',
      description: '천호역 도보 4분, 대로변 1층 음식점 자리입니다.\n\n· 전용 25평, 홀과 주방이 분리된 구조로 배기 덕트 설치되어 있습니다.\n· 인근 오피스·주거 단지 배후 수요가 두텁습니다.\n· 권리금 없이 보증금·월세만으로 계약 가능합니다.\n· 즉시 입주 가능하며, 간단한 내부 수리 후 영업하시면 됩니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 210, maint: 22, premium: 0, salePrice: 0,
      areaM2: 82.6, floor: 1, totalFloors: 5, bathrooms: 1, parking: 0,
      moveIn: '즉시입주', address: '서울 강동구 천호동 455-10', dong: '천호동',
      lat: 37.5384, lng: 127.1244,
      photos: ['img/food.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1006', contactMode: 'ansim',
      createdAt: '2027-01-01T21:40:00+09:00'
    },
    {
      id: 'seed-07', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '카페',
      title: '성수동 1층 카페 양도 — 감성 인테리어, 유동인구 풍부',
      description: '성수역 인근 골목 1층 카페를 양도합니다.\n\n· 붉은 벽돌 외관과 우드 인테리어로 사진 찍기 좋은 자리입니다.\n· 테이블 6조, 바 카운터 4석, 제빙기·냉장고 포함입니다.\n· 주말 유동인구가 많고 평일에도 팝업·촬영 수요가 있습니다.\n· 2월 초 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 320, maint: 18, premium: 3000, salePrice: 0,
      areaM2: 66.1, floor: 1, totalFloors: 3, bathrooms: 1, parking: 0,
      moveIn: '2027-02-01', address: '서울 성동구 성수동2가 315-7', dong: '성수동',
      lat: 37.5452, lng: 127.0568,
      photos: ['img/cafe.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1007', contactMode: 'ansim',
      createdAt: '2027-01-01T20:15:00+09:00'
    },
    {
      id: 'seed-08', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '미용·뷰티',
      title: '건대입구역 상권 2층 미용실 자리 — 무권리, 18평',
      description: '건대입구역 도보 3분, 2층 미용실 자리입니다.\n\n· 전용 18평, 샴푸대 배관과 전기 증설이 되어 있습니다.\n· 대학가·주거 상권이 겹쳐 20~30대 유동인구가 많습니다.\n· 권리금 없이 보증금·월세만 부담하시면 됩니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 200, maint: 15, premium: 0, salePrice: 0,
      areaM2: 59.5, floor: 2, totalFloors: 6, bathrooms: 1, parking: 0,
      moveIn: '즉시입주', address: '서울 광진구 화양동 30-12', dong: '화양동',
      lat: 37.5405, lng: 127.0695,
      photos: ['img/salon.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1008', contactMode: 'ansim',
      createdAt: '2027-01-01T19:30:00+09:00'
    },
    {
      id: 'seed-09', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '소매·편의',
      title: '명동 중심 1층 소매점 양도 — 관광 유동인구 풍부, 15평',
      description: '명동 중심가 1층 소매점을 양도합니다.\n\n· 전용 15평, 쇼케이스·진열장·계산대 일체 포함입니다.\n· 평일·주말 모두 관광객 유동인구가 꾸준한 자리입니다.\n· 임대인 동의 완료, 잔여 임대 기간 약 1년 8개월입니다.\n· 즉시 인수 협의 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 4000, monthly: 380, maint: 25, premium: 4500, salePrice: 0,
      areaM2: 49.6, floor: 1, totalFloors: 4, bathrooms: 1, parking: 0,
      moveIn: '2027-02-10', address: '서울 중구 명동 12-5', dong: '명동',
      lat: 37.5636, lng: 126.9850,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1009', contactMode: 'ansim',
      createdAt: '2027-01-01T18:05:00+09:00'
    },
    {
      id: 'seed-10', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '음식점',
      title: '종로3가·익선동 골목 1층 음식점 양도 — 한옥 감성, 테이블 10조',
      description: '익선동 골목 안 1층 음식점을 양도합니다.\n\n· 전용 22.7평, 한옥을 개조한 감성 인테리어와 테이블 10조가 있습니다.\n· 주방 설비(인덕션·후드·냉장고) 일체 포함입니다.\n· 주말 저녁 웨이팅이 생길 만큼 유동인구가 많은 골목입니다.\n· 3월 초 입주 협의 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 280, maint: 20, premium: 3500, salePrice: 0,
      areaM2: 75.0, floor: 1, totalFloors: 2, bathrooms: 1, parking: 0,
      moveIn: '2027-03-01', address: '서울 종로구 익선동 143-5', dong: '익선동',
      lat: 37.5714, lng: 126.9910,
      photos: ['img/food.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1010', contactMode: 'ansim',
      createdAt: '2027-01-01T16:20:00+09:00'
    },
    {
      id: 'seed-11', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '카페',
      title: '홍대입구·연남동 1층 카페 자리 — 무권리, 19평',
      description: '홍대입구역과 연남동 골목 사이, 1층 카페 자리입니다.\n\n· 전용 19평, 전면 통유리로 채광이 좋습니다.\n· 급배수·전기 5kW 증설 완료, 화장실 내부에 있습니다.\n· 권리금 없이 보증금·월세만으로 계약 가능합니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 230, maint: 15, premium: 0, salePrice: 0,
      areaM2: 62.0, floor: 1, totalFloors: 4, bathrooms: 1, parking: 0,
      moveIn: '즉시입주', address: '서울 마포구 연남동 227-12', dong: '연남동',
      lat: 37.5596, lng: 126.9230,
      photos: ['img/cafe.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1011', contactMode: 'ansim',
      createdAt: '2027-01-01T14:45:00+09:00'
    },
    {
      id: 'seed-12', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '소매·편의',
      title: '이태원·용리단길 1층 소매 상가 양도 — 16평, 주말 유동인구',
      description: '이태원역 도보 5분, 용리단길 초입 1층 소매 상가를 양도합니다.\n\n· 전용 16평, 진열장·피팅룸·계산대 일체 포함입니다.\n· 주말 저녁 유동인구가 많고 외국인 고객 비중이 높습니다.\n· 임대인 승인 완료, 2월 말 입주 협의 가능합니다.\n· 시설 상태 양호해 인수 즉시 영업할 수 있습니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 290, maint: 20, premium: 3500, salePrice: 0,
      areaM2: 52.9, floor: 1, totalFloors: 3, bathrooms: 1, parking: 0,
      moveIn: '2027-02-28', address: '서울 용산구 이태원동 119-8', dong: '이태원동',
      lat: 37.5325, lng: 126.9935,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1012', contactMode: 'ansim',
      createdAt: '2027-01-01T13:10:00+09:00'
    },
    {
      id: 'seed-13', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '사무실',
      title: '여의도역 3분 · 30평 사무실 — 무권리, 오피스 빌딩',
      description: '여의도역 도보 3분, 오피스 빌딩 8층 사무실입니다.\n\n· 전용 30평, 직사각형 구조로 사무실 꾸미기 좋습니다.\n· 시스템에어컨·냉난방 개별 제어, 엘리베이터 3대입니다.\n· 건물 주차 2대 포함, 무권리입니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 330, maint: 45, premium: 0, salePrice: 0,
      areaM2: 99.2, floor: 8, totalFloors: 16, bathrooms: 2, parking: 2,
      moveIn: '즉시입주', address: '서울 영등포구 여의도동 35-6', dong: '여의도동',
      lat: 37.5219, lng: 126.9245,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1013', contactMode: 'ansim',
      createdAt: '2027-01-01T11:30:00+09:00'
    },
    {
      id: 'seed-14', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '사무실',
      title: '마곡역 인근 신축 상가 3층 사무실 — 무권리, 25평',
      description: '마곡역 도보 5분, 신축 상가 건물 3층 사무실입니다.\n\n· 전용 25평, 신축이라 냉난방·전기 설비가 최신입니다.\n· 마곡 연구단지 배후 수요가 있어 사무실 수요가 꾸준합니다.\n· 건물 내 주차 1대 포함, 무권리입니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 200, maint: 30, premium: 0, salePrice: 0,
      areaM2: 82.6, floor: 3, totalFloors: 10, bathrooms: 1, parking: 1,
      moveIn: '즉시입주', address: '서울 강서구 마곡동 797-5', dong: '마곡동',
      lat: 37.5598, lng: 126.8270,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1014', contactMode: 'ansim',
      createdAt: '2027-01-01T10:00:00+09:00'
    },
    {
      id: 'seed-15', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '소매·편의',
      title: '노원역 1층 소매 상가 — 무권리, 22평, 주차 1대',
      description: '노원역 도보 5분, 1층 소매 상가입니다.\n\n· 전용 22평, 넓은 쇼윈도로 노출이 좋습니다.\n· 배후 아파트 단지가 많아 생활 소매·편의 업종에 적합합니다.\n· 권리금 없이 보증금·월세만으로 계약 가능합니다.\n· 건물 주차 1대 포함, 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 1500, monthly: 170, maint: 12, premium: 0, salePrice: 0,
      areaM2: 72.7, floor: 1, totalFloors: 5, bathrooms: 1, parking: 1,
      moveIn: '즉시입주', address: '서울 노원구 상계동 336-4', dong: '상계동',
      lat: 37.6550, lng: 127.0615,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1015', contactMode: 'ansim',
      createdAt: '2027-01-01T09:20:00+09:00'
    },
    {
      id: 'seed-16', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '음식점',
      title: '신림역 1층 음식점 양도 — 20평, 대학가 상권',
      description: '신림역 도보 3분, 대학가 상권 1층 음식점을 양도합니다.\n\n· 전용 20평, 홀 24석과 주방 설비 일체 포함입니다.\n· 저녁·심야 시간대 학생·직장인 유동인구가 많습니다.\n· 권리금 2,500만 원, 시설 상태 양호합니다.\n· 2월 중 입주 협의 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2500, monthly: 230, maint: 18, premium: 2500, salePrice: 0,
      areaM2: 66.1, floor: 1, totalFloors: 4, bathrooms: 1, parking: 0,
      moveIn: '2027-02-15', address: '서울 관악구 신림동 1422-6', dong: '신림동',
      lat: 37.4842, lng: 126.9295,
      photos: ['img/food.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1016', contactMode: 'ansim',
      createdAt: '2027-01-01T08:15:00+09:00'
    }
  ];

  global.SANGGA_DATA = {
    PYEONG: PYEONG,
    INDUSTRIES: INDUSTRIES,
    DEAL_TYPES: DEAL_TYPES,
    REGISTRANT_BY_DEAL: REGISTRANT_BY_DEAL,
    PHOTO_BY_INDUSTRY: PHOTO_BY_INDUSTRY,
    THUMB_BY_INDUSTRY: THUMB_BY_INDUSTRY,
    SEOUL_BOUNDS: SEOUL_BOUNDS,
    ZONES: ZONES,
    DISTRICTS: DISTRICTS,
    STATION_BY_DONG: STATION_BY_DONG,
    SEED_LISTINGS: SEED_LISTINGS
  };
})(window);
