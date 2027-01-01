/* TALK 내장 회화 DB · 08 스파·마사지·온천
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "spa", emoji: "💆", name: "스파·마사지·온천", desc: "마사지 코스·강도 조절·온천 이용",
  items: [
    {
      id: "spa-01", ko: "마사지 받고 싶습니다", intent: "마사지 예약·이용 문의",
      kw: ["마사지", "안마", "스파", "마사지 받고", "테라피", "마사지 하고 싶어"],
      keys: [
        ["마사지", "マッサージ|맛사아지", "按摩|안모", "massage|마사지", "massage|마사주", "massaggio|마사조", "masaje|마사헤"],
        ["받다", "受ける|우케루", "做|쭈어", "receive|리시브", "recevoir|르스부아르", "ricevere|리체베레", "recibir|레시비르"]
      ],
      tr: {
        ja: ["マッサージをお願いします", "맛사아지오 오네가이시마스"],
        zh: ["我想做按摩", "워 시앙 쭈어 안모"],
        en: ["I'd like a massage", "아이드 라이크 어 마사지"],
        fr: ["Je voudrais un massage", "쥬 부드레 엉 마사주"],
        it: ["Vorrei un massaggio", "보르레이 운 마사조"],
        es: ["Quisiera un masaje", "키시에라 운 마사헤"]
      }
    },
    {
      id: "spa-02", ko: "어떤 코스가 있어요?", intent: "마사지 종류·코스 묻기",
      kw: ["어떤 마사지", "코스", "종류", "아로마", "스웨디시", "옵션", "어떤 코스"],
      keys: [["코스", "コース|코오스", "项目|시앙무", "course|코스", "forfait|포르페", "opzione|오치오네", "opción|옵시온"]],
      tr: {
        ja: ["どのようなコースがありますか？", "도노요오나 코오스가 아리마스카?"],
        zh: ["有哪些项目？", "여우 나시에 시앙무?"],
        en: ["What kinds of courses do you have?", "왓 카인즈 오브 코시즈 두 유 해브?"],
        fr: ["Quels types de soins proposez-vous ?", "켈 팁 드 스왕 프로포제 부?"],
        it: ["Che tipi di trattamento avete?", "케 티피 디 트라타멘토 아베테?"],
        es: ["¿Qué tipos de tratamientos tienen?", "케 티포스 데 트라타미엔토스 티에넨?"]
      }
    },
    {
      id: "spa-03", ko: "한 시간 마사지 얼마예요?", intent: "1시간 마사지 가격 문의",
      kw: ["한 시간", "1시간", "60분", "가격", "얼마", "한시간 마사지"],
      keys: [
        ["한 시간", "一時間|이치지칸", "一小时|이샤오스", "one hour|원 아워", "une heure|유느 뢰르", "un'ora|우노라", "una hora|우나 오라"],
        ["가격", "料金|료오킨", "价格|지아거", "price|프라이스", "prix|프리", "prezzo|프레초", "precio|프레시오"]
      ],
      tr: {
        ja: ["一時間のマッサージはいくらですか？", "이치지칸노 맛사아지와 이쿠라데스카?"],
        zh: ["一小时的按摩多少钱？", "이샤오스 더 안모 뚜오사오 치엔?"],
        en: ["How much is a one-hour massage?", "하우 머치 이즈 어 원 아워 마사지?"],
        fr: ["Combien coûte un massage d'une heure ?", "콩비엥 쿠트 엉 마사주 뒤느 뢰르?"],
        it: ["Quanto costa un massaggio di un'ora?", "콴토 코스타 운 마사조 디 우노라?"],
        es: ["¿Cuánto cuesta un masaje de una hora?", "콴토 쿠에스타 운 마사헤 데 우나 오라?"]
      }
    },
    {
      id: "spa-04", ko: "조금 약하게 해 주세요", intent: "마사지 강도를 약하게 조절 요청",
      kw: ["약하게", "세게", "덜 세게", "강도", "살살", "약하게 해", "살살 해"],
      keys: [
        ["약하게", "弱く|요와쿠", "轻一点|칭 이디엔", "gently|젠틀리", "doucement|두스망", "piano|피아노", "suave|수아베"],
        ["세게", "強く|츠요쿠", "重一点|쭝 이디엔", "hard|하드", "fort|포르", "forte|포르테", "fuerte|푸에르테"]
      ],
      tr: {
        ja: ["もう少し弱めにお願いします", "모오 스코시 요와메니 오네가이시마스"],
        zh: ["力度轻一点", "리두 칭 이디엔"],
        en: ["Please go a little gentler", "플리즈 고 어 리틀 젠틀러"],
        fr: ["Un peu plus doucement, s'il vous plaît", "엉 푀 플뤼 두스망 실 부 플레"],
        it: ["Un po' più piano, per favore", "운 포 피우 피아노 페르 파보레"],
        es: ["Un poco más suave, por favor", "운 포코 마스 수아베 포르 파보르"]
      }
    },
    {
      id: "spa-05", ko: "어깨를 집중적으로 해 주세요", intent: "원하는 부위를 집중적으로 요청",
      kw: ["어깨", "목", "허리", "다리", "집중", "이 부위", "어깨 집중"],
      keys: [
        ["어깨", "肩|카타", "肩膀|지엔방", "shoulder|숄더", "épaule|에폴", "spalla|스팔라", "hombro|옴브로"],
        ["집중", "集中|슈우츄우", "集中|지중", "focus|포커스", "concentrer|콩상트레", "concentrare|콘센트라레", "concentrar|콘센트라르"]
      ],
      tr: {
        ja: ["肩を重点的にお願いします", "카타오 쥬우텐테키니 오네가이시마스"],
        zh: ["请重点按一下肩膀", "칭 중디엔 안 이시아 지엔방"],
        en: ["Please focus on my shoulders", "플리즈 포커스 온 마이 숄더스"],
        fr: ["Concentrez-vous sur mes épaules, s'il vous plaît", "콩상트레 부 쉬르 메 제폴 실 부 플레"],
        it: ["Si concentri sulle spalle, per favore", "시 콘첸트리 술레 스팔레 페르 파보레"],
        es: ["Concéntrese en mis hombros, por favor", "콘센트레세 엔 미스 옴브로스 포르 파보르"]
      }
    },
    {
      id: "spa-06", ko: "온천은 어떻게 이용하나요?", intent: "온천 이용 방법 문의",
      kw: ["온천", "목욕", "탕", "입욕", "수영복", "문신", "온천 이용"],
      keys: [
        ["온천", "温泉|온센", "温泉|원취엔", "hot spring|핫 스프링", "source chaude|수르스 쇼드", "terme|테르메", "aguas termales|아과스 테르말레스"],
        ["이용", "利用|리요오", "使用|스융", "use|유즈", "utiliser|위틸리제", "usare|우사레", "usar|우사르"]
      ],
      tr: {
        ja: ["温泉はどうやって入るんですか？", "온센와 도오얏테 하이루은데스카?"],
        zh: ["温泉怎么用？", "원취엔 전머 융?"],
        en: ["How do I use the hot spring?", "하우 두 아이 유즈 더 핫 스프링?"],
        fr: ["Comment utilise-t-on les sources chaudes ?", "코망 위틸리즈 퐁 레 수르스 쇼드?"],
        it: ["Come si usano le terme?", "코메 시 우사노 레 테르메?"],
        es: ["¿Cómo se usan las aguas termales?", "코모 세 우산 라스 아과스 테르말레스?"]
      }
    },
    {
      id: "spa-07", ko: "수건은 어디에 있어요?", intent: "탈의실·수건 위치 묻기",
      kw: ["수건 어디", "타월", "탈의실", "라커", "사물함", "수건은 어디"],
      keys: [
        ["수건", "タオル|타오루", "毛巾|마오진", "towel|타월", "serviette|세르비엣", "asciugamano|아슈가마노", "toalla|토아야"],
        ["어디", "どこ|도코", "哪里|나리", "where|웨어", "où|우", "dove|도베", "dónde|돈데"]
      ],
      tr: {
        ja: ["タオルはどこにありますか？", "타오루와 도코니 아리마스카?"],
        zh: ["毛巾在哪里？", "마오진 자이 나리?"],
        en: ["Where are the towels?", "웨어 아 더 타월즈?"],
        fr: ["Où sont les serviettes ?", "우 송 레 세르비엣?"],
        it: ["Dove sono gli asciugamani?", "도베 소노 리 아슈가마니?"],
        es: ["¿Dónde están las toallas?", "돈데 에스탄 라스 토아야스?"]
      }
    }
  ]
});
