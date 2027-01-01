/* TALK 내장 회화 DB · 06 교통·길찾기
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "transport", emoji: "🚇", name: "교통·길찾기", desc: "택시·지하철·버스·소요 시간",
  items: [
    {
      id: "transport-01", ko: "여기서 시내까지 얼마나 걸려요?", intent: "목적지까지 소요 시간 묻기",
      kw: ["얼마나 걸려", "걸리는 시간", "시간이 얼마", "시내까지", "오래 걸려", "몇 분"],
      keys: [
        ["얼마나 걸리다", "どのくらいかかる|도노쿠라이 카카루", "要多长时间|야오 뚜오창 스지엔", "how long|하우 롱", "combien de temps|콩비엥 드 텅", "quanto tempo|콴토 템포", "cuánto tiempo|콴토 티엠포"],
        ["시내", "市内|시나이", "市中心|스중신", "downtown|다운타운", "centre-ville|상트르빌", "centro|첸트로", "centro|첸트로"]
      ],
      tr: {
        ja: ["ここから市内までどのくらいかかりますか？", "코코카라 시나이마데 도노쿠라이 카카리마스카?"],
        zh: ["从这里到市中心要多长时间？", "총 쩌리 따오 스중신 야오 뚜오창 스지엔?"],
        en: ["How long does it take to get downtown from here?", "하우 롱 더즈 잇 테이크 투 겟 다운타운 프롬 히어?"],
        fr: ["Combien de temps faut-il pour aller au centre-ville ?", "콩비엥 드 텅 포틸 푸르 알레 오 상트르빌?"],
        it: ["Quanto tempo ci vuole per andare in centro?", "콴토 템포 치 볼레 페르 안다레 인 첸트로?"],
        es: ["¿Cuánto tiempo se tarda en llegar al centro?", "콴토 티엠포 세 타르다 엔 예가르 알 첸트로?"]
      }
    },
    {
      id: "transport-02", ko: "택시를 불러 주세요", intent: "택시 호출 부탁",
      kw: ["택시", "택시 불러", "택시 잡아", "콜택시", "택시 좀"],
      keys: [
        ["택시", "タクシー|타쿠시이", "出租车|추주처", "taxi|택시", "taxi|택시", "taxi|택시", "taxi|택시"],
        ["부르다", "呼ぶ|요부", "叫|지아오", "call|콜", "appeler|아플레", "chiamare|키아마레", "llamar|야마르"]
      ],
      tr: {
        ja: ["タクシーを呼んでください", "타쿠시이오 욘데 쿠다사이"],
        zh: ["请帮我叫一辆出租车", "칭 방 워 지아오 이량 추주처"],
        en: ["Please call me a taxi", "플리즈 콜 미 어 택시"],
        fr: ["Appelez-moi un taxi, s'il vous plaît", "아플레 무아 엉 택시 실 부 플레"],
        it: ["Mi chiami un taxi, per favore", "미 키아미 운 택시 페르 파보레"],
        es: ["Llame a un taxi, por favor", "야메 아 운 택시 포르 파보르"]
      }
    },
    {
      id: "transport-03", ko: "이 주소로 가 주세요", intent: "택시 기사에게 목적지 주소 제시",
      kw: ["이 주소로", "주소", "여기로 가", "갈 데", "이곳으로", "이 주소"],
      keys: [
        ["주소", "住所|주우쇼", "地址|디즈", "address|어드레스", "adresse|아드레스", "indirizzo|인디리초", "dirección|디렉시온"],
        ["가다", "行く|이쿠", "去|취", "go|고", "aller|알레", "andare|안다레", "ir|이르"]
      ],
      tr: {
        ja: ["この住所までお願いします", "코노 주우쇼마데 오네가이시마스"],
        zh: ["请到这个地址", "칭 따오 쩌꺼 디즈"],
        en: ["Please take me to this address", "플리즈 테이크 미 투 디스 어드레스"],
        fr: ["Emmenez-moi à cette adresse, s'il vous plaît", "앙므네 무아 아 세트 아드레스 실 부 플레"],
        it: ["Mi porti a questo indirizzo, per favore", "미 포르티 아 퀘스토 인디리초 페르 파보레"],
        es: ["Lléveme a esta dirección, por favor", "예베메 아 에스타 디렉시온 포르 파보르"]
      }
    },
    {
      id: "transport-04", ko: "지하철역이 어디예요?", intent: "지하철역 위치 묻기",
      kw: ["지하철", "지하철역", "메트로", "전철", "역", "지하철 어디"],
      keys: [["지하철역", "地下鉄の駅|치카테츠노 에키", "地铁站|디티에잔", "subway station|서브웨이 스테이션", "station de métro|스타시옹 드 메트로", "stazione della metro|스타치오네 델라 메트로", "estación de metro|에스타시온 데 메트로"]],
      tr: {
        ja: ["地下鉄の駅はどこですか？", "치카테츠노 에키와 도코데스카?"],
        zh: ["地铁站在哪里？", "디티에잔 자이 나리?"],
        en: ["Where is the subway station?", "웨어 이즈 더 서브웨이 스테이션?"],
        fr: ["Où est la station de métro ?", "우 에 라 스타시옹 드 메트로?"],
        it: ["Dov'è la stazione della metro?", "도베 라 스타치오네 델라 메트로?"],
        es: ["¿Dónde está la estación de metro?", "돈데 에스타 라 에스타시온 데 메트로?"]
      }
    },
    {
      id: "transport-05", ko: "이 버스가 공항에 가나요?", intent: "버스 행선지 확인",
      kw: ["이 버스", "버스", "공항에 가", "노선", "버스 공항", "이 버스 공항"],
      keys: [
        ["버스", "バス|바스", "公交车|꿍지아오처", "bus|버스", "bus|뷔스", "autobus|아우토부스", "autobús|아우토부스"],
        ["공항", "空港|쿠우코오", "机场|지창", "airport|에어포트", "aéroport|아에로포르", "aeroporto|아에로포르토", "aeropuerto|아에로푸에르토"]
      ],
      tr: {
        ja: ["このバスは空港に行きますか？", "코노 바스와 쿠우코오니 이키마스카?"],
        zh: ["这辆公交车去机场吗？", "쩌 량 꿍지아오처 취 지창 마?"],
        en: ["Does this bus go to the airport?", "더즈 디스 버스 고 투 디 에어포트?"],
        fr: ["Ce bus va-t-il à l'aéroport ?", "슈 뷔스 바 틸 아 라에로포르?"],
        it: ["Questo autobus va all'aeroporto?", "퀘스토 아우토부스 바 알라에로포르토?"],
        es: ["¿Este autobús va al aeropuerto?", "에스테 아우토부스 바 알 아에로푸에르토?"]
      }
    },
    {
      id: "transport-06", ko: "여기서 내려 주세요", intent: "택시·버스에서 하차 지점 요청",
      kw: ["내려", "여기서 내려", "세워", "정류장", "내릴게요", "여기서 세워"],
      keys: [
        ["내리다", "降りる|오리루", "下车|시아처", "get off|겟 오프", "descendre|데상드르", "scendere|셴데레", "bajar|바하르"],
        ["여기", "ここ|코코", "这里|쩌리", "here|히어", "ici|이시", "qui|퀴", "aquí|아키"]
      ],
      tr: {
        ja: ["ここで降ろしてください", "코코데 오로시테 쿠다사이"],
        zh: ["请在这里停车", "칭 자이 쩌리 팅처"],
        en: ["Please let me off here", "플리즈 렛 미 오프 히어"],
        fr: ["Arrêtez-vous ici, s'il vous plaît", "아레테 부 이시 실 부 플레"],
        it: ["Mi lasci scendere qui, per favore", "미 라시 셴데레 퀴 페르 파보레"],
        es: ["Déjeme aquí, por favor", "데헤메 아키 포르 파보르"]
      }
    },
    {
      id: "transport-07", ko: "표를 어디서 사요?", intent: "승차권 구매처 묻기",
      kw: ["표", "티켓", "표 사는", "매표소", "승차권", "표 어디서"],
      keys: [
        ["표", "切符|킷푸", "票|피아오", "ticket|티켓", "billet|비예", "biglietto|빌리에토", "billete|비예테"],
        ["사다", "買う|카우", "买|마이", "buy|바이", "acheter|아슈테", "comprare|콤프라레", "comprar|콤프라르"]
      ],
      tr: {
        ja: ["切符はどこで買えますか？", "킷푸와 도코데 카에마스카?"],
        zh: ["在哪里买票？", "자이 나리 마이 피아오?"],
        en: ["Where can I buy a ticket?", "웨어 캔 아이 바이 어 티켓?"],
        fr: ["Où est-ce que je peux acheter un billet ?", "우 에스케 쥬 푸 아슈테 엉 비예?"],
        it: ["Dove posso comprare un biglietto?", "도베 포쏘 콤프라레 운 빌리에토?"],
        es: ["¿Dónde puedo comprar un billete?", "돈데 푸에도 콤프라르 운 비예테?"]
      }
    }
  ]
});
