/* TALK 내장 회화 DB · 03 호텔·숙소
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "hotel", emoji: "🏨", name: "호텔·숙소", desc: "체크인·객실 요청·짐 보관",
  items: [
    {
      id: "hotel-01", ko: "체크인하고 싶습니다", intent: "호텔 체크인 요청",
      kw: ["체크인", "체크 인", "방 예약", "입실", "체크인 할게요", "체크인하고 싶어요"],
      keys: [["체크인", "チェックイン|체쿠인", "入住|루주", "check-in|체크인", "enregistrement|앙르지스트르망", "check-in|체크인", "registro|레히스트로"]],
      tr: {
        ja: ["チェックインをお願いします", "체쿠인오 오네가이시마스"],
        zh: ["我要办理入住", "워 야오 반리 루주"],
        en: ["I'd like to check in", "아이드 라이크 투 체크 인"],
        fr: ["Je voudrais faire le check-in", "쥬 부드레 페르 르 체크인"],
        it: ["Vorrei fare il check-in", "보르레이 파레 일 체크인"],
        es: ["Quisiera hacer el check-in", "키시에라 아세르 엘 체크인"]
      }
    },
    {
      id: "hotel-02", ko: "예약했습니다. 이름은 이장희입니다", intent: "호텔 예약자 이름 밝히기",
      kw: ["예약했", "예약해", "이름", "예약 확인", "예약자", "예약한 사람", "예약 있어요"],
      keys: [
        ["예약", "予約|요야쿠", "预订|위딩", "reservation|레저베이션", "réservation|레제르바시옹", "prenotazione|프레노타치오네", "reserva|레세르바"],
        ["이름", "名前|나마에", "名字|밍즈", "name|네임", "nom|농", "nome|노메", "nombre|놈브레"]
      ],
      tr: {
        ja: ["予約しています。名前はイ・ジャンヒです", "요야쿠시테이마스. 나마에와 이장히데스"],
        zh: ["我预订了，名字是李章熙", "워 위딩 러, 밍즈 스 리장시"],
        en: ["I have a reservation. My name is Lee Jang-hui", "아이 해브 어 레저베이션. 마이 네임 이즈 리 장후이"],
        fr: ["J'ai une réservation. Mon nom est Lee Jang-hui", "제 유느 레제르바시옹. 몽 농 에 리 장후이"],
        it: ["Ho una prenotazione. Mi chiamo Lee Jang-hui", "오 우나 프레노타치오네. 미 키아모 리 장후이"],
        es: ["Tengo una reserva. Mi nombre es Lee Jang-hui", "텡고 우나 레세르바. 미 놈브레 에스 리 장후이"]
      }
    },
    {
      id: "hotel-03", ko: "방을 좀 더 조용한 쪽으로 바꿀 수 있을까요?", intent: "조용한 방으로 변경 요청",
      kw: ["조용한", "방 바꿔", "방 변경", "조용한 방", "방 좀 바꿔", "바꿀 수 있어요"],
      keys: [
        ["조용한", "静かな|시즈카나", "安静的|안징 더", "quiet|콰이엇", "calme|칼므", "tranquillo|트란퀼로", "tranquilo|트란킬로"],
        ["방", "部屋|헤야", "房间|팡지엔", "room|룸", "chambre|샹브르", "camera|카메라", "habitación|아비타시온"],
        ["바꾸다", "変える|카에루", "换|환", "change|체인지", "changer|샹제", "cambiare|캄비아레", "cambiar|캄비아르"]
      ],
      tr: {
        ja: ["もう少し静かな部屋に変えてもらえますか？", "모오 스코시 시즈카나 헤야니 카에테 모라에마스카?"],
        zh: ["可以换一个安静一点的房间吗？", "커이 환 이꺼 안징 이디엔 더 팡지엔 마?"],
        en: ["Could I change to a quieter room?", "쿠드 아이 체인지 투 어 콰이어터 룸?"],
        fr: ["Pourrais-je changer pour une chambre plus calme ?", "뿌레주 샹제 푸르 유느 샹브르 플뤼 칼므?"],
        it: ["Potrei cambiare con una camera più tranquilla?", "포트레이 캄비아레 콘 우나 카메라 피우 트란퀼라?"],
        es: ["¿Podría cambiar a una habitación más tranquila?", "포드리아 캄비아르 아 우나 아비타시온 마스 트란킬라?"]
      }
    },
    {
      id: "hotel-04", ko: "와이파이 비밀번호가 뭐예요?", intent: "호텔 와이파이 비밀번호 묻기",
      kw: ["와이파이", "와이파이 비번", "인터넷", "비밀번호", "wifi", "wi-fi", "와이파이 비밀번호"],
      keys: [
        ["와이파이", "Wi-Fi|와이파이", "无线网|우시엔왕", "Wi-Fi|와이파이", "Wi-Fi|와이파이", "Wi-Fi|와이파이", "Wi-Fi|와이파이"],
        ["비밀번호", "パスワード|파스와아도", "密码|미마", "password|패스워드", "mot de passe|모 드 파스", "password|패스워드", "contraseña|콘트라세냐"]
      ],
      tr: {
        ja: ["Wi-Fiのパスワードは何ですか？", "와이파이노 파스와아도와 난데스카?"],
        zh: ["无线网的密码是什么？", "우시엔왕 더 미마 스 선머?"],
        en: ["What is the Wi-Fi password?", "왓 이즈 더 와이파이 패스워드?"],
        fr: ["Quel est le mot de passe du Wi-Fi ?", "켈 에 르 모 드 파스 뒤 와이파이?"],
        it: ["Qual è la password del Wi-Fi?", "콸 에 라 패스워드 델 와이파이?"],
        es: ["¿Cuál es la contraseña del Wi-Fi?", "쿠알 에스 라 콘트라세냐 델 와이파이?"]
      }
    },
    {
      id: "hotel-05", ko: "수건을 하나 더 주세요", intent: "객실 비품 추가 요청",
      kw: ["수건", "타월", "毛巾", "더 주세요", "수건 더", "물티슈", "베개"],
      keys: [
        ["수건", "タオル|타오루", "毛巾|마오진", "towel|타월", "serviette|세르비엣", "asciugamano|아슈가마노", "toalla|토아야"],
        ["더", "もう一つ|모오 히토츠", "再一个|자이 이꺼", "more|모어", "encore|앙코르", "ancora|앙코라", "más|마스"]
      ],
      tr: {
        ja: ["タオルをもう一枚ください", "타오루오 모오 이치마이 쿠다사이"],
        zh: ["请再给我一条毛巾", "칭 자이 게이 워 이티아오 마오진"],
        en: ["Could I have one more towel?", "쿠드 아이 해브 원 모어 타월?"],
        fr: ["Puis-je avoir une serviette de plus ?", "퓌이즈 아부아르 유느 세르비엣 드 플뤼?"],
        it: ["Posso avere un altro asciugamano?", "포쏘 아베레 운 알트로 아슈가마노?"],
        es: ["¿Me da otra toalla, por favor?", "메 다 오트라 토아야 포르 파보르?"]
      }
    },
    {
      id: "hotel-06", ko: "체크아웃은 몇 시예요?", intent: "체크아웃 시간 확인",
      kw: ["체크아웃", "체크 아웃", "나가는 시간", "체크아웃 시간", "몇 시에 나가"],
      keys: [
        ["체크아웃", "チェックアウト|체쿠아우토", "退房|투이팡", "check-out|체크아웃", "départ|데파르", "check-out|체크아웃", "salida|살리다"],
        ["몇 시", "何時|난지", "几点|지디엔", "what time|왓 타임", "quelle heure|켈 뢰르", "che ora|케 오라", "qué hora|케 오라"]
      ],
      tr: {
        ja: ["チェックアウトは何時ですか？", "체쿠아우토와 난지데스카?"],
        zh: ["几点退房？", "지디엔 투이팡?"],
        en: ["What time is check-out?", "왓 타임 이즈 체크아웃?"],
        fr: ["À quelle heure est le départ ?", "아 켈 뢰르 에 르 데파르?"],
        it: ["A che ora è il check-out?", "아 케 오라 에 일 체크아웃?"],
        es: ["¿A qué hora es la salida?", "아 케 오라 에스 라 살리다?"]
      }
    },
    {
      id: "hotel-07", ko: "짐을 맡길 수 있을까요?", intent: "체크아웃 후 짐 보관 요청",
      kw: ["짐 맡기", "짐 보관", "캐리어 맡기", "보관", "짐 좀 맡겨", "수하물 보관"],
      keys: [
        ["짐", "荷物|니모츠", "行李|싱리", "luggage|러기지", "bagages|바가주", "bagaglio|바갈료", "equipaje|에키파헤"],
        ["맡기다", "預ける|아즈케루", "寄存|지춘", "leave|리브", "garder|가르데", "lasciare|라시아레", "guardar|과르다르"]
      ],
      tr: {
        ja: ["荷物を預かってもらえますか？", "니모츠오 아즈캇테 모라에마스카?"],
        zh: ["可以寄存行李吗？", "커이 지춘 싱리 마?"],
        en: ["Could you keep my luggage?", "쿠쥬 킵 마이 러기지?"],
        fr: ["Pourriez-vous garder mes bagages ?", "뿌리에부 가르데 메 바가주?"],
        it: ["Potete tenere i miei bagagli?", "포테테 테네레 이 미에이 바갈리?"],
        es: ["¿Pueden guardar mi equipaje?", "푸에덴 과르다르 미 에키파헤?"]
      }
    }
  ]
});
