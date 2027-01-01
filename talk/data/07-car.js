/* TALK 내장 회화 DB · 07 렌터카·주차
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "car", emoji: "🚗", name: "렌터카·주차", desc: "렌터카 예약·보험·주유·주차·반납",
  items: [
    {
      id: "car-01", ko: "렌터카를 예약했습니다", intent: "렌터카 카운터에서 예약 확인",
      kw: ["렌터카", "렌트카", "차 빌리", "픽업", "렌터카 예약", "차 예약"],
      keys: [
        ["렌터카", "レンタカー|렌타카아", "租车|주처", "rental car|렌털 카", "voiture de location|부아튀르 드 로카시옹", "auto a noleggio|아우토 아 놀레조", "coche de alquiler|코체 데 알킬레르"],
        ["예약", "予約|요야쿠", "预订|위딩", "reservation|레저베이션", "réservation|레제르바시옹", "prenotazione|프레노타치오네", "reserva|레세르바"]
      ],
      tr: {
        ja: ["レンタカーを予約しています", "렌타카아오 요야쿠시테이마스"],
        zh: ["我预订了租车", "워 위딩 러 주처"],
        en: ["I have a car rental reservation", "아이 해브 어 카 렌털 레저베이션"],
        fr: ["J'ai une réservation de voiture de location", "제 유느 레제르바시옹 드 부아튀르 드 로카시옹"],
        it: ["Ho una prenotazione per l'auto a noleggio", "오 우나 프레노타치오네 페르 라우토 아 놀레조"],
        es: ["Tengo una reserva de coche de alquiler", "텡고 우나 레세르바 데 코체 데 알킬레르"]
      }
    },
    {
      id: "car-02", ko: "보험에 가입하고 싶어요", intent: "렌터카 보험 가입 문의",
      kw: ["보험", "보험료", "완전 면책", "커버", "가입", "차 보험"],
      keys: [
        ["보험", "保険|호켄", "保险|바오시엔", "insurance|인슈어런스", "assurance|아쉬랑스", "assicurazione|아시쿠라치오네", "seguro|세구로"],
        ["가입하다", "加入する|카뉴우스루", "加入|지아루", "join|조인", "souscrire|수스크리르", "sottoscrivere|소토스크리베레", "contratar|콘트라타르"]
      ],
      tr: {
        ja: ["保険に加入したいです", "호켄니 카뉴우시타이데스"],
        zh: ["我想买保险", "워 시앙 마이 바오시엔"],
        en: ["I'd like to get insurance", "아이드 라이크 투 겟 인슈어런스"],
        fr: ["Je voudrais prendre une assurance", "쥬 부드레 프랑드르 유느 아쉬랑스"],
        it: ["Vorrei fare un'assicurazione", "보르레이 파레 우나시쿠라치오네"],
        es: ["Quisiera contratar un seguro", "키시에라 콘트라타르 운 세구로"]
      }
    },
    {
      id: "car-03", ko: "기름은 어떤 걸 넣어요?", intent: "주유 연료 종류 확인",
      kw: ["기름", "주유", "가솔린", "휘발유", "경유", "디젤", "연료"],
      keys: [
        ["기름", "ガソリン|가소린", "汽油|치여우", "gasoline|개솔린", "essence|에상스", "benzina|벤치나", "gasolina|가솔리나"],
        ["주유하다", "給油する|큐우유스루", "加油|지아여우", "refuel|리퓨얼", "faire le plein|페르 르 플렝", "fare benzina|파레 벤치나", "repostar|레포스타르"]
      ],
      tr: {
        ja: ["ガソリンは何を入れればいいですか？", "가소린와 나니오 이레레바 이이데스카?"],
        zh: ["应该加什么油？", "잉가이 지아 선머 여우?"],
        en: ["Which fuel should I use?", "위치 퓨얼 슈드 아이 유즈?"],
        fr: ["Quel carburant dois-je mettre ?", "켈 카르뷔랑 두아주 메트르?"],
        it: ["Che carburante devo mettere?", "케 카르부란테 데보 메테레?"],
        es: ["¿Qué combustible debo usar?", "케 콤부스티블레 데보 우사르?"]
      }
    },
    {
      id: "car-04", ko: "주차장은 어디예요?", intent: "주차장 위치 묻기",
      kw: ["주차장", "주차", "파킹", "주차할 곳", "주차장 어디"],
      keys: [["주차장", "駐車場|츄우샤죠오", "停车场|팅처창", "parking lot|파킹 랏", "parking|파르킹", "parcheggio|파르케조", "aparcamiento|아파르카미엔토"]],
      tr: {
        ja: ["駐車場はどこですか？", "츄우샤죠오와 도코데스카?"],
        zh: ["停车场在哪里？", "팅처창 자이 나리?"],
        en: ["Where is the parking lot?", "웨어 이즈 더 파킹 랏?"],
        fr: ["Où est le parking ?", "우 에 르 파르킹?"],
        it: ["Dov'è il parcheggio?", "도베 일 파르케조?"],
        es: ["¿Dónde está el aparcamiento?", "돈데 에스타 엘 아파르카미엔토?"]
      }
    },
    {
      id: "car-05", ko: "주차비는 얼마예요?", intent: "주차 요금 묻기",
      kw: ["주차비", "주차 요금", "파킹 요금", "주차 얼마", "주차비 얼마"],
      keys: [["주차비", "駐車料金|츄우샤료오킨", "停车费|팅처페이", "parking fee|파킹 피", "frais de parking|프레 드 파르킹", "tariffa parcheggio|타리파 파르케조", "tarifa de aparcamiento|타리파 데 아파르카미엔토"]],
      tr: {
        ja: ["駐車料金はいくらですか？", "츄우샤료오킨와 이쿠라데스카?"],
        zh: ["停车费多少钱？", "팅처페이 뚜오사오 치엔?"],
        en: ["How much is the parking fee?", "하우 머치 이즈 더 파킹 피?"],
        fr: ["Combien coûte le parking ?", "콩비엥 쿠트 르 파르킹?"],
        it: ["Quanto costa il parcheggio?", "콴토 코스타 일 파르케조?"],
        es: ["¿Cuánto cuesta el aparcamiento?", "콴토 쿠에스타 엘 아파르카미엔토?"]
      }
    },
    {
      id: "car-06", ko: "차를 반납하고 싶어요", intent: "렌터카 반납",
      kw: ["반납", "차 돌려", "차 반납", "리턴", "렌터카 반납", "차 반납하고"],
      keys: [
        ["반납", "返却|헨캬쿠", "还车|환처", "return|리턴", "rendre|랑드르", "restituire|레스티투이레", "devolver|데볼베르"],
        ["차", "車|쿠루마", "车|처", "car|카", "voiture|부아튀르", "auto|아우토", "coche|코체"]
      ],
      tr: {
        ja: ["車を返却したいです", "쿠루마오 헨캬쿠시타이데스"],
        zh: ["我想还车", "워 시앙 환처"],
        en: ["I'd like to return the car", "아이드 라이크 투 리턴 더 카"],
        fr: ["Je voudrais rendre la voiture", "쥬 부드레 랑드르 라 부아튀르"],
        it: ["Vorrei restituire l'auto", "보르레이 레스티투이레 라우토"],
        es: ["Quisiera devolver el coche", "키시에라 데볼베르 엘 코체"]
      }
    },
    {
      id: "car-07", ko: "가장 가까운 주유소가 어디예요?", intent: "근처 주유소 찾기",
      kw: ["주유소", "가까운 주유소", "기름 넣는 곳", "주유소 어디", "가까운 주유"],
      keys: [
        ["주유소", "ガソリンスタンド|가소린스탄도", "加油站|지아여우잔", "gas station|개스 스테이션", "station-service|스타시옹 세르비스", "distributore|디스트리부토레", "gasolinera|가솔리네라"],
        ["가까운", "近い|치카이", "最近的|쭈이진 더", "nearest|니어리스트", "le plus proche|르 플뤼 프로슈", "più vicino|피우 비치노", "más cercano|마스 세르카노"]
      ],
      tr: {
        ja: ["一番近いガソリンスタンドはどこですか？", "이치반 치카이 가소린스탄도와 도코데스카?"],
        zh: ["最近的加油站在哪里？", "쭈이진 더 지아여우잔 자이 나리?"],
        en: ["Where is the nearest gas station?", "웨어 이즈 더 니어리스트 개스 스테이션?"],
        fr: ["Où est la station-service la plus proche ?", "우 에 라 스타시옹 세르비스 라 플뤼 프로슈?"],
        it: ["Dov'è il distributore più vicino?", "도베 일 디스트리부토레 피우 비치노?"],
        es: ["¿Dónde está la gasolinera más cercana?", "돈데 에스타 라 가솔리네라 마스 세르카나?"]
      }
    }
  ]
});
