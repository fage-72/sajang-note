/* TALK 내장 회화 DB · 02 공항·입국
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "airport", emoji: "✈️", name: "공항·입국", desc: "여권·입국심사·수하물·탑승구",
  items: [
    {
      id: "airport-01", ko: "여권 여기 있습니다", intent: "입국심사·체크인에서 여권 제시",
      kw: ["여권", "패스포트", "여권 여기", "여권 드릴게요", "여권입니다"],
      keys: [["여권", "パスポート|파스포오토", "护照|후자오", "passport|패스포트", "passeport|파스포르", "passaporto|파사포르토", "pasaporte|파스포르테"]],
      tr: {
        ja: ["パスポートです", "파스포오토데스"],
        zh: ["这是我的护照", "쩌 스 워 더 후자오"],
        en: ["Here is my passport", "히어 이즈 마이 패스포트"],
        fr: ["Voici mon passeport", "부아시 몽 파스포르"],
        it: ["Ecco il mio passaporto", "에코 일 미오 파사포르토"],
        es: ["Aquí está mi pasaporte", "아키 에스타 미 파스포르테"]
      }
    },
    {
      id: "airport-02", ko: "관광하러 왔습니다", intent: "입국 목적이 관광이라고 답하기",
      kw: ["관광", "관광하러", "여행하러", "여행 왔어요", "구경하러", "여행 목적"],
      keys: [["관광", "観光|칸코오", "观光|꽌광", "sightseeing|사이트시잉", "tourisme|투리스므", "turismo|투리스모", "turismo|투리스모"]],
      tr: {
        ja: ["観光で来ました", "칸코오데 키마시타"],
        zh: ["我是来旅游的", "워 스 라이 뤼여우 더"],
        en: ["I'm here for sightseeing", "아임 히어 포 사이트시잉"],
        fr: ["Je viens pour le tourisme", "쥬 비엥 푸르 르 투리스므"],
        it: ["Sono qui per turismo", "소노 퀴 페르 투리스모"],
        es: ["Vengo de turismo", "벵고 데 투리스모"]
      }
    },
    {
      id: "airport-03", ko: "짐을 찾는 곳이 어디예요?", intent: "수하물 수취대(짐 찾는 곳) 묻기",
      kw: ["짐", "수하물", "캐리어", "수취대", "가방 찾는", "짐 찾는 곳", "짐 찾는곳"],
      keys: [
        ["수하물", "荷物|니모츠", "行李|싱리", "luggage|러기지", "bagages|바가주", "bagagli|바갈리", "equipaje|에키파헤"],
        ["찾는 곳", "受け取り所|우케토리쇼", "领取处|링츄이추", "claim|클레임", "retrait|르트레", "ritiro|리티로", "recogida|레코히다"]
      ],
      tr: {
        ja: ["荷物受け取り所はどこですか？", "니모츠 우케토리쇼와 도코데스카?"],
        zh: ["行李提取处在哪里？", "싱리 티츄이추 자이 나리?"],
        en: ["Where is the baggage claim?", "웨어 이즈 더 배기지 클레임?"],
        fr: ["Où est le retrait des bagages ?", "우 에 르 르트레 데 바가주?"],
        it: ["Dov'è il ritiro bagagli?", "도베 일 리티로 바갈리?"],
        es: ["¿Dónde está la recogida de equipajes?", "돈데 에스타 라 레코히다 데 에키파헤스?"]
      }
    },
    {
      id: "airport-04", ko: "환전소가 어디예요?", intent: "공항에서 환전할 곳 찾기",
      kw: ["환전", "환전소", "돈 바꾸", "바꾸는 곳", "익스체인지", "환율", "환전 하는 곳"],
      keys: [["환전소", "両替所|료오가에쇼", "换钱处|환치엔추", "exchange|익스체인지", "bureau de change|뷔로 드 샹주", "cambio|캄비오", "casa de cambio|카사 데 캄비오"]],
      tr: {
        ja: ["両替所はどこですか？", "료오가에쇼와 도코데스카?"],
        zh: ["换钱的地方在哪里？", "환치엔 더 디팡 자이 나리?"],
        en: ["Where is the currency exchange?", "웨어 이즈 더 커런시 익스체인지?"],
        fr: ["Où est le bureau de change ?", "우 에 르 뷔로 드 샹주?"],
        it: ["Dov'è il cambio?", "도베 일 캄비오?"],
        es: ["¿Dónde está la casa de cambio?", "돈데 에스타 라 카사 데 캄비오?"]
      }
    },
    {
      id: "airport-05", ko: "이 비행기를 타는 탑승구가 어디예요?", intent: "탑승구(게이트) 위치 묻기",
      kw: ["탑승구", "게이트", "비행기 타는", "몇 번 게이트", "탑승구 어디"],
      keys: [
        ["탑승구", "搭乗口|토오조오구치", "登机口|덩지코우", "gate|게이트", "porte d'embarquement|포트 당바르크망", "gate|게이트", "puerta de embarque|푸에르타 데 엠바르케"],
        ["비행기", "飛行機|히코오키", "飞机|페이지", "airplane|에어플레인", "avion|아비옹", "aereo|아에레오", "avión|아비온"]
      ],
      tr: {
        ja: ["この飛行機の搭乗口はどこですか？", "코노 히코오키노 토오조오구치와 도코데스카?"],
        zh: ["这个航班的登机口在哪里？", "쩌꺼 항반 더 덩지코우 자이 나리?"],
        en: ["Where is the boarding gate for this flight?", "웨어 이즈 더 보딩 게이트 포 디스 플라이트?"],
        fr: ["Où est la porte d'embarquement de ce vol ?", "우 에 라 포르트 당바르크망 드 슈 볼?"],
        it: ["Dov'è il gate per questo volo?", "도베 일 게이트 페르 퀘스토 볼로?"],
        es: ["¿Dónde está la puerta de embarque de este vuelo?", "돈데 에스타 라 푸에르타 데 엠바르케 데 에스테 부엘로?"]
      }
    },
    {
      id: "airport-06", ko: "비행기가 몇 시에 출발해요?", intent: "항공편 출발 시간 확인",
      kw: ["출발", "몇 시", "비행기 시간", "출발 시간", "지연", "출발해요"],
      keys: [
        ["출발", "出発|슛파츠", "出发|추파", "departure|디파처", "départ|데파르", "partenza|파르텐차", "salida|살리다"],
        ["비행기", "飛行機|히코오키", "飞机|페이지", "airplane|에어플레인", "avion|아비옹", "aereo|아에레오", "avión|아비온"]
      ],
      tr: {
        ja: ["飛行機は何時に出発しますか？", "히코오키와 난지니 슛파츠시마스카?"],
        zh: ["飞机几点出发？", "페이지 지디엔 추파?"],
        en: ["What time does the flight depart?", "왓 타임 더즈 더 플라이트 디파트?"],
        fr: ["À quelle heure part l'avion ?", "아 켈 뢰르 파르 라비옹?"],
        it: ["A che ora parte l'aereo?", "아 케 오라 파르테 라에레오?"],
        es: ["¿A qué hora sale el avión?", "아 케 오라 살레 엘 아비온?"]
      }
    },
    {
      id: "airport-07", ko: "수하물이 나오지 않았어요", intent: "짐이 나오지 않을 때 항공사에 알리기",
      kw: ["수하물", "짐이 안 나와", "캐리어 안 나와", "가방 안 나와", "분실", "짐 안 나옴", "수하물이 안 나와요"],
      keys: [
        ["수하물", "荷物|니모츠", "行李|싱리", "baggage|배기지", "bagage|바가주", "bagaglio|바갈료", "equipaje|에키파헤"],
        ["나오다", "出てくる|데테쿠루", "出来|추라이", "come out|컴 아웃", "sortir|소르티르", "uscire|우시레", "salir|살리르"]
      ],
      tr: {
        ja: ["荷物が出てきません", "니모츠가 데테키마셍"],
        zh: ["我的行李没有出来", "워 더 싱리 메이여우 추라이"],
        en: ["My baggage hasn't come out", "마이 배기지 해즌트 컴 아웃"],
        fr: ["Mon bagage n'est pas sorti", "몽 바가주 네 파 소르티"],
        it: ["Il mio bagaglio non è uscito", "일 미오 바갈료 논 에 우시토"],
        es: ["Mi equipaje no ha salido", "미 에키파헤 노 아 살리도"]
      }
    },
    {
      id: "airport-08", ko: "이 가방 무게가 초과했어요?", intent: "체크인 수하물 무게 초과 여부 확인",
      kw: ["무게", "무게 초과", "짐 무게", "초과", "오버", "무거워요", "가방 무게"],
      keys: [
        ["무게", "重さ|오모사", "重量|쭝량", "weight|웨이트", "poids|푸아", "peso|페조", "peso|페소"],
        ["초과", "超過|초오카", "超重|차오쭝", "overweight|오버웨이트", "excès|엑세", "eccesso|에체소", "exceso|엑세소"]
      ],
      tr: {
        ja: ["この荷物は重量オーバーですか？", "코노 니모츠와 쥬우료오 오오바아데스카?"],
        zh: ["这个行李超重了吗？", "쩌꺼 싱리 차오쭝 러 마?"],
        en: ["Is this bag overweight?", "이즈 디스 백 오버웨이트?"],
        fr: ["Ce bagage est-il en surpoids ?", "슈 바가주 에 틸 앙 쉬르푸아?"],
        it: ["Questo bagaglio è in sovrappeso?", "퀘스토 바갈료 에 인 소브라페소?"],
        es: ["¿Este equipaje tiene exceso de peso?", "에스테 에키파헤 티에네 엑세소 데 페소?"]
      }
    }
  ]
});
