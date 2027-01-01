/* TALK 내장 회화 DB · 09 병원·약국
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "medical", emoji: "💊", name: "병원·약국", desc: "증상 말하기·약국·복약 방법",
  items: [
    {
      id: "medical-01", ko: "약국이 어디예요?", intent: "약국 위치 묻기",
      kw: ["약국", "약국 어디", "약 사는 곳", "파마시", "약국이 어디"],
      keys: [["약국", "薬局|얏쿄쿠", "药店|야오디엔", "pharmacy|파머시", "pharmacie|파르마시", "farmacia|파르마치아", "farmacia|파르마시아"]],
      tr: {
        ja: ["薬局はどこですか？", "얏쿄쿠와 도코데스카?"],
        zh: ["药店在哪里？", "야오디엔 자이 나리?"],
        en: ["Where is the pharmacy?", "웨어 이즈 더 파머시?"],
        fr: ["Où est la pharmacie ?", "우 에 라 파르마시?"],
        it: ["Dov'è la farmacia?", "도베 라 파르마치아?"],
        es: ["¿Dónde está la farmacia?", "돈데 에스타 라 파르마시아?"]
      }
    },
    {
      id: "medical-02", ko: "머리가 아프고 열이 나요", intent: "증상 말하기(두통·발열)",
      kw: ["아파요", "머리 아파", "두통", "열", "발열", "아프", "머리가 아파"],
      keys: [
        ["머리", "頭|아타마", "头|토우", "head|헤드", "tête|테트", "testa|테스타", "cabeza|카베사"],
        ["열", "熱|네츠", "发烧|파샤오", "fever|피버", "fièvre|피에브르", "febbre|페브레", "fiebre|피에브레"],
        ["아프다", "痛い|이타이", "疼|텅", "hurt|허트", "avoir mal|아부아르 말", "dolere|돌레레", "doler|돌레르"]
      ],
      tr: {
        ja: ["頭が痛くて、熱もあります", "아타마가 이타쿠테, 네츠모 아리마스"],
        zh: ["我头疼，还发烧", "워 토우텅, 하이 파샤오"],
        en: ["I have a headache and a fever", "아이 해브 어 헤드에이크 앤드 어 피버"],
        fr: ["J'ai mal à la tête et de la fièvre", "제 말 아 라 테트 에 드 라 피에브르"],
        it: ["Ho mal di testa e la febbre", "오 말 디 테스타 에 라 페브레"],
        es: ["Me duele la cabeza y tengo fiebre", "메 두엘레 라 카베사 이 텡고 피에브레"]
      }
    },
    {
      id: "medical-03", ko: "배가 아파요", intent: "복통 호소",
      kw: ["배 아파", "복통", "속이 안 좋아", "소화", "설사", "배가 아파요"],
      keys: [
        ["배", "お腹|오나카", "肚子|뚜즈", "stomach|스터머크", "ventre|방트르", "stomaco|스토마코", "estómago|에스토마고"],
        ["아프다", "痛い|이타이", "疼|텅", "hurt|허트", "avoir mal|아부아르 말", "dolere|돌레레", "doler|돌레르"]
      ],
      tr: {
        ja: ["お腹が痛いです", "오나카가 이타이데스"],
        zh: ["肚子疼", "뚜즈 텅"],
        en: ["I have a stomachache", "아이 해브 어 스터머메이크"],
        fr: ["J'ai mal au ventre", "제 말 오 방트르"],
        it: ["Ho mal di stomaco", "오 말 디 스토마코"],
        es: ["Me duele el estómago", "메 두엘레 엘 에스토마고"]
      }
    },
    {
      id: "medical-04", ko: "이 약은 어떻게 먹어요?", intent: "복약 방법 문의",
      kw: ["약", "이 약", "약 먹는", "복용", "어떻게 먹어", "하루 몇 번", "식후", "약 어떻게"],
      keys: [
        ["약", "薬|쿠스리", "药|야오", "medicine|메디신", "médicament|메디카망", "medicina|메디치나", "medicina|메디시나"],
        ["먹다", "飲む|노무", "吃|츠", "take|테이크", "prendre|프랑드르", "prendere|프렌데레", "tomar|토마르"],
        ["어떻게", "どうやって|도오얏테", "怎么|전머", "how|하우", "comment|코망", "come|코메", "cómo|코모"]
      ],
      tr: {
        ja: ["この薬はどのように飲めばいいですか？", "코노 쿠스리와 도노요오니 노메바 이이데스카?"],
        zh: ["这个药怎么吃？", "쩌꺼 야오 전머 츠?"],
        en: ["How do I take this medicine?", "하우 두 아이 테이크 디스 메디신?"],
        fr: ["Comment dois-je prendre ce médicament ?", "코망 두아주 프랑드르 슈 메디카망?"],
        it: ["Come devo prendere questa medicina?", "코메 데보 프렌데레 퀘스타 메디치나?"],
        es: ["¿Cómo se toma esta medicina?", "코모 세 토마 에스타 메디시나?"]
      }
    },
    {
      id: "medical-05", ko: "약에 알레르기가 있어요", intent: "약물 알레르기 알리기",
      kw: ["알레르기", "약 알레르기", "먹으면 안 돼", "부작용", "알러지"],
      keys: [
        ["알레르기", "アレルギー|아레루기이", "过敏|꾸오민", "allergy|앨러지", "allergie|알레르지", "allergia|알레르지아", "alergia|알레르히아"],
        ["약", "薬|쿠스리", "药|야오", "medicine|메디신", "médicament|메디카망", "medicina|메디치나", "medicina|메디시나"]
      ],
      tr: {
        ja: ["薬のアレルギーがあります", "쿠스리노 아레루기이가 아리마스"],
        zh: ["我对药物过敏", "워 뚜이 야오우 꾸오민"],
        en: ["I'm allergic to some medicine", "아임 알레르직 투 썸 메디신"],
        fr: ["Je suis allergique à certains médicaments", "쥬 쉬 알레르지크 아 세르탱 메디카망"],
        it: ["Sono allergico ad alcuni farmaci", "소노 알레르지코 아드 알쿠니 파르마치"],
        es: ["Soy alérgico a algunos medicamentos", "소이 알레르히코 아 알구노스 메디카멘토스"]
      }
    },
    {
      id: "medical-06", ko: "이 근처에 병원이 있어요?", intent: "근처 병원 찾기",
      kw: ["병원", "이 근처 병원", "의사", "진료소", "클리닉", "병원 있어"],
      keys: [
        ["병원", "病院|뵤오인", "医院|이위엔", "hospital|하스피털", "hôpital|오피탈", "ospedale|오스페달레", "hospital|오스피탈"],
        ["근처", "近く|치카쿠", "附近|푸진", "nearby|니어바이", "près d'ici|프레 디시", "qui vicino|퀴 비치노", "cerca de aquí|세르카 데 아키"]
      ],
      tr: {
        ja: ["この近くに病院はありますか？", "코노 치카쿠니 뵤오인와 아리마스카?"],
        zh: ["附近有医院吗？", "푸진 여우 이위엔 마?"],
        en: ["Is there a hospital near here?", "이즈 데어 어 하스피털 니어 히어?"],
        fr: ["Y a-t-il un hôpital près d'ici ?", "야 틸 엉 오피탈 프레 디시?"],
        it: ["C'è un ospedale qui vicino?", "체 운 오스페달레 퀴 비치노?"],
        es: ["¿Hay un hospital cerca de aquí?", "아이 운 오스피탈 세르카 데 아키?"]
      }
    },
    {
      id: "medical-07", ko: "감기약을 주세요", intent: "감기약 구입",
      kw: ["감기약", "감기", "콧물", "기침", "목 아파", "감기 약"],
      keys: [["감기약", "風邪薬|카제구스리", "感冒药|깐마오야오", "cold medicine|콜드 메디신", "médicament contre le rhume|메디카망 콩트르 르 륌", "medicina per il raffreddore|메디치나 페르 일 라프레도레", "medicina para el resfriado|메디시나 파라 엘 레스프리아도"]],
      tr: {
        ja: ["風邪薬をください", "카제구스리오 쿠다사이"],
        zh: ["请给我感冒药", "칭 게이 워 깐마오야오"],
        en: ["Cold medicine, please", "콜드 메디신 플리즈"],
        fr: ["Un médicament contre le rhume, s'il vous plaît", "엉 메디카망 콩트르 르 륌 실 부 플레"],
        it: ["Una medicina per il raffreddore, per favore", "우나 메디치나 페르 일 라프레도레 페르 파보레"],
        es: ["Medicina para el resfriado, por favor", "메디시나 파라 엘 레스프리아도 포르 파보르"]
      }
    }
  ]
});
