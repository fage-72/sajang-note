/* TALK 상황 롤플레이 · 상황별 상대역(역할)과 첫 마디 (오리지널 창작 문장)
   각 값: [현지어 문장, 한글 발음] — 키 순서 ja/zh/en/fr/it/es */
window.TALK_ROLES = {
  basics: {
    who: "현지인", ko: "안녕하세요, 반갑습니다! 필요한 게 있으면 말씀하세요.",
    ja: ["こんにちは、はじめまして。何かお困りですか？", "콘니치와, 하지메마시테. 나니카 오코마리데스카?"],
    zh: ["你好，很高兴认识你。有什么需要帮忙的吗？", "니하오, 헌 가오싱 런스 니. 여우 선머 슈야오 방망 더 마?"],
    en: ["Hello, nice to meet you. Can I help you with anything?", "헬로, 나이스 투 미트 유. 캔 아이 헬프 유 위드 애니씽?"],
    fr: ["Bonjour, enchanté. Puis-je vous aider ?", "봉주르, 앙샹테. 퓌이즈 부 제데?"],
    it: ["Buongiorno, piacere. Posso aiutarla?", "부온조르노, 피아체레. 포쏘 아유타를라?"],
    es: ["Hola, encantado. ¿Puedo ayudarle en algo?", "올라, 엔칸타도. 푸에도 아유다르레 엔 알고?"]
  },
  airport: {
    who: "입국심사관", ko: "다음 분, 여권 좀 보여 주시겠어요?",
    ja: ["次の方、パスポートを見せてください。", "츠기노 카타, 파스포오토오 미세테 쿠다사이."],
    zh: ["下一位，请出示护照。", "시아 이 웨이, 칭 추스 후자오."],
    en: ["Next, please. May I see your passport?", "넥스트, 플리즈. 메이 아이 시 유어 패스포트?"],
    fr: ["Suivant, s'il vous plaît. Votre passeport ?", "쉬방, 실 부 플레. 보트르 파스포르?"],
    it: ["Il prossimo, per favore. Il passaporto?", "일 프로시모, 페르 파보레. 일 파사포르토?"],
    es: ["El siguiente, por favor. ¿Su pasaporte?", "엘 시기엔테, 포르 파보르. 수 파스포르테?"]
  },
  hotel: {
    who: "호텔 프런트 직원", ko: "어서 오세요. 무엇을 도와드릴까요?",
    ja: ["いらっしゃいませ。ご用件を伺います。", "이랏샤이마세. 고요오켄오 우카가이마스."],
    zh: ["欢迎光临，请问有什么需要？", "환잉 꽝린, 칭원 여우 선머 쉬야오?"],
    en: ["Welcome. How can I help you?", "웰컴. 하우 캔 아이 헬프 유?"],
    fr: ["Bienvenue. Comment puis-je vous aider ?", "비엥브뉘. 코망 퓌이주 부 제데?"],
    it: ["Benvenuto. Come posso aiutarla?", "벤베누토. 코메 포쏘 아유타를라?"],
    es: ["Bienvenido. ¿En qué puedo ayudarle?", "비엔베니도. 엔 케 푸에도 아유다르레?"]
  },
  dining: {
    who: "식당 직원", ko: "어서 오세요. 몇 분이세요?",
    ja: ["いらっしゃいませ。何名様ですか？", "이랏샤이마세. 난메이사마데스카?"],
    zh: ["欢迎光临，请问几位？", "환잉 꽝린, 칭원 지 웨이?"],
    en: ["Welcome! How many people?", "웰컴! 하우 매니 피플?"],
    fr: ["Bienvenue ! Vous êtes combien ?", "비엥브뉘! 부 제트 콩비엥?"],
    it: ["Benvenuti! Quante persone?", "벤베누티! 콴테 페르소네?"],
    es: ["¡Bienvenidos! ¿Cuántas personas?", "비엔베니도스! 콴타스 페르소나스?"]
  },
  shopping: {
    who: "가게 점원", ko: "어서 오세요. 찾으시는 거 있으세요?",
    ja: ["いらっしゃいませ。何かお探しですか？", "이랏샤이마세. 나니카 오사가시데스카?"],
    zh: ["欢迎光临，想找点什么？", "환잉 꽝린, 시앙 자오 띠엔 선머?"],
    en: ["Hello! Are you looking for something?", "헬로! 아 유 루킹 포 섬씽?"],
    fr: ["Bonjour ! Vous cherchez quelque chose ?", "봉주르! 부 셰르셰 켈크 쇼즈?"],
    it: ["Buongiorno! Cerca qualcosa?", "부온조르노! 체르카 콸코사?"],
    es: ["¡Hola! ¿Busca algo?", "올라! 부스카 알고?"]
  },
  transport: {
    who: "택시 기사님", ko: "어디로 모실까요?",
    ja: ["どちらまで行きますか？", "도치라마데 이키마스카?"],
    zh: ["请问去哪里？", "칭원 취 나리?"],
    en: ["Where to?", "웨어 투?"],
    fr: ["Où allez-vous ?", "우 알레 부?"],
    it: ["Dove andiamo?", "도베 안디아모?"],
    es: ["¿A dónde vamos?", "아 돈데 바모스?"]
  },
  car: {
    who: "렌터카 카운터 직원", ko: "안녕하세요, 예약하셨나요?",
    ja: ["こんにちは、ご予約はありますか？", "콘니치와, 고요야쿠와 아리마스카?"],
    zh: ["你好，请问有预订吗？", "니하오, 칭원 여우 위딩 마?"],
    en: ["Hello, do you have a reservation?", "헬로, 두 유 해브 어 레저베이션?"],
    fr: ["Bonjour, avez-vous une réservation ?", "봉주르, 아베부 유느 레제르바시옹?"],
    it: ["Buongiorno, ha una prenotazione?", "부온조르노, 아 우나 프레노타치오네?"],
    es: ["Hola, ¿tiene una reserva?", "올라, 티에네 우나 레세르바?"]
  },
  spa: {
    who: "스파 접수 직원", ko: "어서 오세요. 어떤 관리를 받으러 오셨어요?",
    ja: ["いらっしゃいませ。どのようなコースをご希望ですか？", "이랏샤이마세. 도노요오나 코오스오 고키보오데스카?"],
    zh: ["欢迎光临，您想做什么项目？", "환잉 꽝린, 닌 시앙 쭈어 선머 시앙무?"],
    en: ["Welcome. What kind of treatment would you like?", "웰컴. 왓 카인드 오브 트리트먼트 우드 유 라이크?"],
    fr: ["Bienvenue. Quel soin souhaitez-vous ?", "비엥브뉘. 켈 스왕 수에테 부?"],
    it: ["Benvenuto. Che trattamento desidera?", "벤베누토. 케 트라타멘토 데시데라?"],
    es: ["Bienvenido. ¿Qué tratamiento desea?", "비엔베니도. 케 트라타미엔토 데세아?"]
  },
  medical: {
    who: "약사 · 의료진", ko: "어디가 불편하세요?",
    ja: ["どうされましたか？", "도오사레마시타카?"],
    zh: ["您哪里不舒服？", "닌 나리 부 슈푸?"],
    en: ["What seems to be the problem?", "왓 심즈 투 비 더 프라블럼?"],
    fr: ["Qu'est-ce qui ne va pas ?", "케스케 키 느 바 파?"],
    it: ["Che cosa le disturba?", "케 코사 레 디스투르바?"],
    es: ["¿Qué le pasa?", "케 레 파사?"]
  },
  emergency: {
    who: "긴급 상황 · 현지인", ko: "무슨 일이세요? 도와드릴까요?",
    ja: ["どうしましたか？お手伝いしましょうか？", "도오시마시타카? 오테츠다이시마쇼오카?"],
    zh: ["怎么了？需要帮忙吗？", "전머 러? 쉬야오 방망 마?"],
    en: ["What happened? Can I help you?", "왓 해프든? 캔 아이 헬프 유?"],
    fr: ["Que s'est-il passé ? Puis-je vous aider ?", "케 세 틸 파세? 퓌이즈 부 제데?"],
    it: ["Che è successo? Posso aiutarla?", "케 에 수체소? 포쏘 아유타를라?"],
    es: ["¿Qué pasó? ¿Puedo ayudarle?", "케 파소? 푸에도 아유다르레?"]
  }
};
