/* TALK 내장 회화 DB · 10 긴급·경찰
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "emergency", emoji: "🚨", name: "긴급·경찰", desc: "도움 요청·경찰·분실·구급차·대사관",
  items: [
    {
      id: "emergency-01", ko: "도와주세요!", intent: "긴급 상황에서 도움 요청",
      kw: ["도와", "도와주세요", "살려", "헬프", "구해", "도와줘"],
      keys: [["도와주다", "助ける|타스케루", "帮助|방주", "help|헬프", "aider|에데", "aiutare|아유타레", "ayudar|아유다르"]],
      tr: {
        ja: ["助けてください！", "타스케테 쿠다사이!"],
        zh: ["请帮帮我！", "칭 방방 워!"],
        en: ["Help me, please!", "헬프 미 플리즈!"],
        fr: ["Aidez-moi, s'il vous plaît !", "에데 무아 실 부 플레!"],
        it: ["Aiutatemi, per favore!", "아유타테미 페르 파보레!"],
        es: ["¡Ayúdeme, por favor!", "아유데메 포르 파보르!"]
      }
    },
    {
      id: "emergency-02", ko: "경찰을 불러 주세요", intent: "경찰 호출 요청",
      kw: ["경찰", "폴리스", "신고", "경찰 불러", "파출소", "경찰 좀"],
      keys: [
        ["경찰", "警察|케이사츠", "警察|징차", "police|폴리스", "police|폴리스", "polizia|폴리치아", "policía|폴리시아"],
        ["부르다", "呼ぶ|요부", "叫|지아오", "call|콜", "appeler|아플레", "chiamare|키아마레", "llamar|야마르"]
      ],
      tr: {
        ja: ["警察を呼んでください", "케이사츠오 욘데 쿠다사이"],
        zh: ["请叫警察", "칭 지아오 징차"],
        en: ["Please call the police", "플리즈 콜 더 폴리스"],
        fr: ["Appelez la police, s'il vous plaît", "아플레 라 폴리스 실 부 플레"],
        it: ["Chiamate la polizia, per favore", "키아마테 라 폴리치아 페르 파보레"],
        es: ["Llame a la policía, por favor", "야메 아 라 폴리시아 포르 파보르"]
      }
    },
    {
      id: "emergency-03", ko: "여권을 잃어버렸어요", intent: "여권 분실 신고",
      kw: ["여권 잃어", "여권 분실", "잃어버렸", "도난", "소매치기", "여권 없어"],
      keys: [
        ["여권", "パスポート|파스포오토", "护照|후자오", "passport|패스포트", "passeport|파스포르", "passaporto|파사포르토", "pasaporte|파스포르테"],
        ["잃어버리다", "なくす|나쿠스", "丢了|디우 러", "lose|루즈", "perdre|페르드르", "perdere|페르데레", "perder|페르데르"]
      ],
      tr: {
        ja: ["パスポートをなくしました", "파스포오토오 나쿠시마시타"],
        zh: ["我的护照丢了", "워 더 후자오 디우 러"],
        en: ["I lost my passport", "아이 로스트 마이 패스포트"],
        fr: ["J'ai perdu mon passeport", "제 페르듀 몽 파스포르"],
        it: ["Ho perso il passaporto", "오 페르소 일 파사포르토"],
        es: ["He perdido mi pasaporte", "에 페르디도 미 파스포르테"]
      }
    },
    {
      id: "emergency-04", ko: "지갑을 도둑맞았어요", intent: "소매치기·도난 신고",
      kw: ["지갑", "도둑", "소매치기", "잃어버렸", "도난", "가방 뺏겨", "지갑 뺏"],
      keys: [
        ["지갑", "財布|사이후", "钱包|치엔바오", "wallet|월렛", "portefeuille|포르트푀이", "portafoglio|포르타폴리오", "cartera|카르테라"],
        ["도둑맞다", "盗まれる|누스마레루", "被偷|뻬이토우", "stolen|스톨른", "voler|볼레", "rubare|루바레", "robar|로바르"]
      ],
      tr: {
        ja: ["財布を盗まれました", "사이후오 누스마레마시타"],
        zh: ["我的钱包被偷了", "워 더 치엔바오 뻬이 토우 러"],
        en: ["My wallet was stolen", "마이 월렛 워즈 스톨른"],
        fr: ["On m'a volé mon portefeuille", "옹 마 볼레 몽 포르트푀이"],
        it: ["Mi hanno rubato il portafoglio", "미 안노 루바토 일 포르타폴리오"],
        es: ["Me han robado la cartera", "메 안 로바도 라 카르테라"]
      }
    },
    {
      id: "emergency-05", ko: "구급차를 불러 주세요", intent: "구급차 요청",
      kw: ["구급차", "앰뷸런스", "병원 급해", "119", "구급차 불러"],
      keys: [
        ["구급차", "救急車|큐우큐우샤", "救护车|지우후처", "ambulance|앰뷸런스", "ambulance|앙뷜랑스", "ambulanza|암불란차", "ambulancia|암불란시아"],
        ["부르다", "呼ぶ|요부", "叫|지아오", "call|콜", "appeler|아플레", "chiamare|키아마레", "llamar|야마르"]
      ],
      tr: {
        ja: ["救急車を呼んでください", "큐우큐우샤오 욘데 쿠다사이"],
        zh: ["请叫救护车", "칭 지아오 지우후처"],
        en: ["Please call an ambulance", "플리즈 콜 언 앰뷸런스"],
        fr: ["Appelez une ambulance, s'il vous plaît", "아플레 유느 앙뷜랑스 실 부 플레"],
        it: ["Chiamate un'ambulanza, per favore", "키아마테 우남불란차 페르 파보레"],
        es: ["Llame a una ambulancia, por favor", "야메 아 우나 암불란시아 포르 파보르"]
      }
    },
    {
      id: "emergency-06", ko: "대사관에 연락하고 싶어요", intent: "한국 대사관에 연락 요청",
      kw: ["대사관", "영사관", "한국 대사관", "영사", "대사관 연락"],
      keys: [
        ["대사관", "大使館|타이시칸", "大使馆|따스꽌", "embassy|엠버시", "ambassade|앙바사드", "ambasciata|암바시아타", "embajada|엠바하다"],
        ["연락하다", "連絡する|렌라쿠스루", "联系|롄시", "contact|콘택트", "contacter|콩탁테", "contattare|콘타타레", "contactar|콘탁타르"]
      ],
      tr: {
        ja: ["大使館に連絡したいです", "타이시칸니 렌라쿠시타이데스"],
        zh: ["我想联系大使馆", "워 시앙 롄시 따스꽌"],
        en: ["I'd like to contact the embassy", "아이드 라이크 투 콘택트 디 엠버시"],
        fr: ["Je voudrais contacter l'ambassade", "쥬 부드레 콩탁테 랑바사드"],
        it: ["Vorrei contattare l'ambasciata", "보르레이 콘타타레 람바시아타"],
        es: ["Quisiera contactar con la embajada", "키시에라 콘탁타르 콘 라 엠바하다"]
      }
    },
    {
      id: "emergency-07", ko: "여기가 어디예요?", intent: "현재 위치를 묻거나 알리기",
      kw: ["여기가 어디", "현재 위치", "내 위치", "지금 어디", "길을 잃었", "위치"],
      keys: [["위치", "場所|바쇼", "位置|웨이즈", "location|로케이션", "lieu|리외", "posto|포스토", "lugar|루가르"]],
      tr: {
        ja: ["ここはどこですか？", "코코와 도코데스카?"],
        zh: ["这是哪里？", "쩌 스 나리?"],
        en: ["Where am I?", "웨어 앰 아이?"],
        fr: ["Où suis-je ?", "우 쉬이주?"],
        it: ["Dove sono?", "도베 소노?"],
        es: ["¿Dónde estoy?", "돈데 에스토이?"]
      }
    }
  ]
});
