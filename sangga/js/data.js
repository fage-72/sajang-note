/* 상가온 (SANGGA ON) · 예시 매물 데이터 & 지역 좌표
 * - 이 파일의 SEED_LISTINGS 12건은 모두 화면·기능 시연용 '예시 매물'입니다. 실제 매물·실제 연락처가 아닙니다.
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

  // 지역 프리셋 (등록 폼 빠른 선택 · 지도 이동)
  var DISTRICTS = [
    { id: 'irwon',   name: '일원동', gu: '강남구', lat: 37.4836, lng: 127.0835, station: '수인분당선 일원역' },
    { id: 'gaepo',   name: '개포동', gu: '강남구', lat: 37.4874, lng: 127.0668, station: '수인분당선 개포동역' },
    { id: 'yeoksam', name: '역삼동', gu: '강남구', lat: 37.5006, lng: 127.0365, station: '2호선 강남역·역삼역' },
    { id: 'nonhyeon', name: '논현동', gu: '강남구', lat: 37.5110, lng: 127.0218, station: '7호선·신분당선 논현역' },
    { id: 'samseong', name: '삼성동', gu: '강남구', lat: 37.5088, lng: 127.0631, station: '2호선 삼성역' },
    { id: 'munjeong', name: '문정동', gu: '송파구', lat: 37.4857, lng: 127.1225, station: '8호선 문정역' },
    { id: 'seongsu', name: '성수동', gu: '성동구', lat: 37.5446, lng: 127.0560, station: '2호선 성수역' }
  ];

  // 예시 매물 12건 — 가격 단위: 만원, 면적: ㎡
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
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '카페',
      title: '개포 재건축 단지 앞 카페 양도 — 시설·집기 일체',
      description: '개포동 대단지 아파트 상권 1층 카페를 양도합니다.\n\n· 에스프레소 머신, 그라인더, 쇼케이스, 테이블·의자 일체 인수 조건입니다.\n· 평일 오전부터 단지 주민 발길이 꾸준하고, 테라스 창가석이 잘 나가는 자리입니다.\n· 임대인 동의 완료, 잔여 임대 기간 약 2년 3개월.\n· 양수 희망 시 인테리어·집기 상태를 직접 확인하실 수 있습니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 180, maint: 20, premium: 4000, salePrice: 0,
      areaM2: 59.5, floor: 1, totalFloors: 5, bathrooms: 1, parking: 0,
      moveIn: '2027-03-01', address: '서울 강남구 개포동 12-34', dong: '개포동',
      lat: 37.4825, lng: 127.0640,
      photos: ['img/cafe.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1002', contactMode: 'ansim',
      createdAt: '2027-01-02T08:10:00+09:00'
    },
    {
      id: 'seed-03', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '사무실',
      title: '역삼역 5분 · 35평 사무실 — 무권리, 즉시 입주',
      description: '역삼역에서 도보 5분, 오피스 빌딩 5층 사무실입니다.\n\n· 전용 35평, 사무실 분할 없이 통으로 사용하실 수 있습니다.\n· 냉·난방 개별 제어, 천장형 시스템에어컨 2대 설치되어 있습니다.\n· 엘리베이터 2대, 건물 내 주차 1대 포함.\n· 무권리로 인테리어 후 바로 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 1000, monthly: 220, maint: 40, premium: 0, salePrice: 0,
      areaM2: 115.7, floor: 5, totalFloors: 12, bathrooms: 2, parking: 1,
      moveIn: '즉시입주', address: '서울 강남구 역삼동 825-10', dong: '역삼동',
      lat: 37.5020, lng: 127.0350,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1003', contactMode: 'ansim',
      createdAt: '2027-01-02T07:50:00+09:00'
    },
    {
      id: 'seed-04', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '미용·뷰티',
      title: '논현역 2층 미용실 양도 — 4석, 샴푸대 완비',
      description: '논현역 인근 2층 미용실을 양도합니다.\n\n· 시술대 4석, 샴푸대 2대, 대형 거울·조명 일체 포함입니다.\n· 도로변 큰 간판 노출이 가능한 2층 코너 자리입니다.\n· 단골 고객층이 있어 오픈 즉시 영업이 가능합니다.\n· 2월 중순 입주 협의 가능하며, 임대인 승인 완료 상태입니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 3000, monthly: 250, maint: 25, premium: 5000, salePrice: 0,
      areaM2: 72.7, floor: 2, totalFloors: 6, bathrooms: 1, parking: 1,
      moveIn: '2027-02-15', address: '서울 강남구 논현동 145-8', dong: '논현동',
      lat: 37.5195, lng: 127.0180,
      photos: ['img/salon.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1004', contactMode: 'ansim',
      createdAt: '2027-01-01T21:40:00+09:00'
    },
    {
      id: 'seed-05', seed: true, status: 'active',
      dealType: '매매', registrant: '임대인 본인', industry: '소매·편의',
      title: '삼성역 인근 1층 소매 상가 매매 — 임차인 있는 수익형',
      description: '삼성역 도보 7분, 1층 소매 상가를 매매합니다.\n\n· 전용 28평, 현재 편의 소매점이 임대 중이며 보증금 5,000만 원·월세 220만 원 조건입니다.\n· 월세 수익을 그대로 이어받을 수 있어 수익형 상가로 적합합니다.\n· 토지 지분 포함, 근저당 없는 깨끗한 물건입니다.\n· 임대 승계 또는 실사용 모두 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 5000, monthly: 220, maint: 35, premium: 0, salePrice: 85000,
      areaM2: 92.6, floor: 1, totalFloors: 8, bathrooms: 1, parking: 2,
      moveIn: '즉시입주', address: '서울 강남구 삼성동 159-3', dong: '삼성동',
      lat: 37.5080, lng: 127.0600,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1005', contactMode: 'ansim',
      createdAt: '2027-01-01T20:15:00+09:00'
    },
    {
      id: 'seed-06', seed: true, status: 'active',
      dealType: '매매', registrant: '임대인 본인', industry: '사무실',
      title: '문정역 4층 사무실 매매 — 42평, 월세 수익형',
      description: '문정역 도보 4분, 업무용 빌딩 4층 사무실을 매매합니다.\n\n· 전용 42평, 현재 임대 중으로 보증금 2,000만 원·월세 150만 원입니다.\n· 법원·법무사 등 관련 업종 밀집 지역으로 공실 위험이 낮습니다.\n· 건물 주차 3대 포함, 관리비는 별도입니다.\n· 매매 후 임대 승계 조건입니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 150, maint: 45, premium: 0, salePrice: 62000,
      areaM2: 138.8, floor: 4, totalFloors: 10, bathrooms: 2, parking: 3,
      moveIn: '즉시입주', address: '서울 송파구 문정동 645-2', dong: '문정동',
      lat: 37.4862, lng: 127.1233,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1006', contactMode: 'ansim',
      createdAt: '2027-01-01T19:30:00+09:00'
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
      createdAt: '2027-01-01T18:05:00+09:00'
    },
    {
      id: 'seed-08', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '미용·뷰티',
      title: '일원동 1층 미용실 자리 — 무권리, 16평',
      description: '일원동 주택가 상권 1층, 미용실로 적합한 상가입니다.\n\n· 전용 16평, 수도·전기 증설 완료된 자리입니다.\n· 앞쪽 주차 공간 협의 가능, 배후 아파트 단지가 가깝습니다.\n· 무권리로 보증금·월세만 부담하시면 됩니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 190, maint: 15, premium: 0, salePrice: 0,
      areaM2: 52.9, floor: 1, totalFloors: 5, bathrooms: 1, parking: 0,
      moveIn: '즉시입주', address: '서울 강남구 일원동 712-5', dong: '일원동',
      lat: 37.4865, lng: 127.0935,
      photos: ['img/salon.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1008', contactMode: 'ansim',
      createdAt: '2027-01-01T16:20:00+09:00'
    },
    {
      id: 'seed-09', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '소매·편의',
      title: '개포동 지하 1층 소매 상가 — 무권리, 낮은 월세',
      description: '개포동 단지 상가 지하 1층 소매점 자리입니다.\n\n· 전용 14평, 지하지만 환기·조명이 좋아 쾌적합니다.\n· 보증금 1,500만 원, 월세 160만 원으로 부담이 적습니다.\n· 창고나 무인 매장, 소규모 판매점에 적합합니다.\n· 주차 1대 포함, 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 1500, monthly: 160, maint: 12, premium: 0, salePrice: 0,
      areaM2: 46.3, floor: -1, totalFloors: 5, bathrooms: 1, parking: 1,
      moveIn: '즉시입주', address: '서울 강남구 개포동 185-2', dong: '개포동',
      lat: 37.4750, lng: 127.0720,
      photos: ['img/retail.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1009', contactMode: 'ansim',
      createdAt: '2027-01-01T14:45:00+09:00'
    },
    {
      id: 'seed-10', seed: true, status: 'active',
      dealType: '임차(양도)', registrant: '기존 임차인', industry: '음식점',
      title: '역삼동 1층 음식점 양도 — 30평, 주방 설비 완비',
      description: '역삼동 오피스 상권 1층 음식점을 양도합니다.\n\n· 전용 30평, 홀 40석 규모이며 주방 설비(인덕션·후드·냉장고) 일체 포함입니다.\n· 점심 시간대 직장인 수요가 탄탄한 골목입니다.\n· 권리금 4,500만 원, 시설 상태 양호합니다.\n· 2월 말 입주 협의 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 4000, monthly: 300, maint: 35, premium: 4500, salePrice: 0,
      areaM2: 99.2, floor: 1, totalFloors: 6, bathrooms: 2, parking: 1,
      moveIn: '2027-02-20', address: '서울 강남구 역삼동 736-4', dong: '역삼동',
      lat: 37.4945, lng: 127.0280,
      photos: ['img/food.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1010', contactMode: 'ansim',
      createdAt: '2027-01-01T13:10:00+09:00'
    },
    {
      id: 'seed-11', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '사무실',
      title: '논현동 3층 소형 사무실 — 무권리, 20평',
      description: '논현역 도보 6분, 소형 사무실로 쓰기 좋은 상가입니다.\n\n· 전용 20평, 개인 사무실·스튜디오·상담실로 적합합니다.\n· 보증금 2,000만 원, 월세 150만 원, 무권리입니다.\n· 건물 내 주차 1대 가능합니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 2000, monthly: 150, maint: 20, premium: 0, salePrice: 0,
      areaM2: 66.1, floor: 3, totalFloors: 7, bathrooms: 1, parking: 1,
      moveIn: '즉시입주', address: '서울 강남구 논현동 208-11', dong: '논현동',
      lat: 37.5125, lng: 127.0260,
      photos: ['img/office.jpg', 'img/storefront.jpg'],
      phone: '0507-0000-1011', contactMode: 'ansim',
      createdAt: '2027-01-01T11:30:00+09:00'
    },
    {
      id: 'seed-12', seed: true, status: 'active',
      dealType: '신규임대', registrant: '임대인 본인', industry: '기타',
      title: '삼성동 2층 학원·스터디룸 자리 — 33평, 주차 2대',
      description: '삼성동 대로변 2층, 학원·스터디룸·상담실로 적합한 상가입니다.\n\n· 전용 33평, 강의실 3개로 나눌 수 있는 구조입니다.\n· 주차 2대 포함, 엘리베이터 있습니다.\n· 권리금 2,500만 원, 기존 시설 활용 가능합니다.\n· 즉시 입주 가능합니다.\n\n예시 매물입니다. 실제 매물·연락처가 아닙니다.',
      deposit: 5000, monthly: 350, maint: 40, premium: 2500, salePrice: 0,
      areaM2: 109.1, floor: 2, totalFloors: 10, bathrooms: 2, parking: 2,
      moveIn: '즉시입주', address: '서울 강남구 삼성동 143-20', dong: '삼성동',
      lat: 37.5150, lng: 127.0690,
      photos: ['img/storefront.jpg', 'img/office.jpg'],
      phone: '0507-0000-1012', contactMode: 'ansim',
      createdAt: '2027-01-01T10:00:00+09:00'
    }
  ];

  global.SANGGA_DATA = {
    PYEONG: PYEONG,
    INDUSTRIES: INDUSTRIES,
    DEAL_TYPES: DEAL_TYPES,
    REGISTRANT_BY_DEAL: REGISTRANT_BY_DEAL,
    PHOTO_BY_INDUSTRY: PHOTO_BY_INDUSTRY,
    THUMB_BY_INDUSTRY: THUMB_BY_INDUSTRY,
    DISTRICTS: DISTRICTS,
    SEED_LISTINGS: SEED_LISTINGS
  };
})(window);
