/* TALK 내장 회화 DB · 04 식당·카페
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "dining", emoji: "🍽️", name: "식당·카페", desc: "인원·주문·맛 조절·계산",
  items: [
    {
      id: "dining-01", ko: "두 명이요", intent: "식당에서 인원 말하기",
      kw: ["두 명", "2명", "둘이요", "인원", "세 명", "한 명", "몇 명"],
      keys: [["명", "人|닌", "位|웨이", "people|피플", "personnes|페르손", "persone|페르소네", "personas|페르소나스"]],
      tr: {
        ja: ["二人です", "후타리데스"],
        zh: ["两位", "리앙 웨이"],
        en: ["Table for two", "테이블 포 투"],
        fr: ["Deux personnes", "드 페르손"],
        it: ["Due persone", "두에 페르소네"],
        es: ["Dos personas", "도스 페르소나스"]
      }
    },
    {
      id: "dining-02", ko: "메뉴판 좀 주세요", intent: "메뉴 요청",
      kw: ["메뉴", "메뉴판", "차림표", "메뉴 주세요", "메뉴 좀"],
      keys: [["메뉴판", "メニュー|메뉴우", "菜单|차이단", "menu|메뉴", "menu|므뉘", "menù|메누", "menú|메누"]],
      tr: {
        ja: ["メニューをください", "메뉴우오 쿠다사이"],
        zh: ["请给我菜单", "칭 게이 워 차이단"],
        en: ["Could I see the menu, please?", "쿠드 아이 시 더 메뉴 플리즈?"],
        fr: ["La carte, s'il vous plaît", "라 카르트 실 부 플레"],
        it: ["Il menù, per favore", "일 메누 페르 파보레"],
        es: ["El menú, por favor", "엘 메누 포르 파보르"]
      }
    },
    {
      id: "dining-03", ko: "이거 추천해 주실 수 있어요?", intent: "직원에게 추천 메뉴 묻기",
      kw: ["추천", "뭐가 맛있", "인기", "잘 나가는", "추천 메뉴", "뭐 먹지", "뭐가 좋아요"],
      keys: [["추천", "おすすめ|오스스메", "推荐|투이지엔", "recommend|레커멘드", "recommander|르코망데", "consigliare|콘실리아레", "recomendar|레코멘다르"]],
      tr: {
        ja: ["おすすめは何ですか？", "오스스메와 난데스카?"],
        zh: ["你推荐什么？", "니 투이지엔 선머?"],
        en: ["What do you recommend?", "왓 두 유 레커멘드?"],
        fr: ["Que recommandez-vous ?", "케 르코망데 부?"],
        it: ["Cosa consiglia?", "코사 콘실리아?"],
        es: ["¿Qué recomienda?", "케 레코멘다?"]
      }
    },
    {
      id: "dining-04", ko: "매운 거 빼고 덜 짜게 해 주세요", intent: "매운 것 빼고 간을 싱겁게 조절 요청",
      kw: ["매운 거 빼", "맵지 않게", "안 맵게", "덜 짜게", "싱겁게", "매운 거", "짜지 않게", "덜 맵게", "매운거 빼줘"],
      keys: [
        ["매운", "辛い|카라이", "辣|라", "spicy|스파이시", "épicé|에피세", "piccante|피칸테", "picante|피칸테"],
        ["짜다", "しょっぱい|숏파이", "咸|시엔", "salty|솔티", "salé|살레", "salato|살라토", "salado|살라도"],
        ["빼다", "抜く|누쿠", "不要|뿌야오", "without|위다웃", "sans|쌍", "senza|센차", "sin|신"]
      ],
      tr: {
        ja: ["辛いものは抜いて、味付けは薄めにしてください", "카라이 모노와 누이테, 아지츠케와 우스메니 시테 쿠다사이"],
        zh: ["不要辣的，请做得淡一点", "뿌 야오 라 더, 칭 쭈어더 단 이디엔"],
        en: ["No spicy, and please make it less salty", "노 스파이시, 앤드 플리즈 메이크 잇 레스 솔티"],
        fr: ["Sans épices, et moins salé s'il vous plaît", "쌍 제피스, 에 무앵 살레 실 부 플레"],
        it: ["Senza piccante e poco salato, per favore", "센차 피칸테 에 포코 살라토, 페르 파보레"],
        es: ["Sin picante y con menos sal, por favor", "신 피칸테 이 콘 메노스 살, 포르 파보르"]
      }
    },
    {
      id: "dining-05", ko: "물 좀 주세요", intent: "물 부탁",
      kw: ["물", "생수", "물 좀", "물 주세요", "물 한 잔"],
      keys: [["물", "水|미즈", "水|수이", "water|워터", "eau|오", "acqua|아쿠아", "agua|아과"]],
      tr: {
        ja: ["お水をください", "오미즈오 쿠다사이"],
        zh: ["请给我水", "칭 게이 워 수이"],
        en: ["Water, please", "워터 플리즈"],
        fr: ["De l'eau, s'il vous plaît", "드 로 실 부 플레"],
        it: ["Dell'acqua, per favore", "델라쿠아 페르 파보레"],
        es: ["Agua, por favor", "아과 포르 파보르"]
      }
    },
    {
      id: "dining-06", ko: "계산서 주세요", intent: "식사 후 계산 요청",
      kw: ["계산", "계산서", "영수증", "결제", "계산해", "계산해 주세요", "계산 좀"],
      keys: [["계산서", "お会計|오카이케이", "账单|장단", "bill|빌", "addition|아디시옹", "conto|콘토", "cuenta|쿠엔타"]],
      tr: {
        ja: ["お会計をお願いします", "오카이케이오 오네가이시마스"],
        zh: ["请结账", "칭 지에장"],
        en: ["The bill, please", "더 빌 플리즈"],
        fr: ["L'addition, s'il vous plaît", "라디시옹 실 부 플레"],
        it: ["Il conto, per favore", "일 콘토 페르 파보레"],
        es: ["La cuenta, por favor", "라 쿠엔타 포르 파보르"]
      }
    },
    {
      id: "dining-07", ko: "카드로 결제할 수 있어요?", intent: "카드 결제 가능 여부 묻기",
      kw: ["카드", "카드 결제", "신용카드", "카드 돼요", "현금만", "카드 되나요", "카드로"],
      keys: [
        ["카드", "カード|카아도", "信用卡|신융카", "card|카드", "carte|카르트", "carta|카르타", "tarjeta|타르헤타"],
        ["결제", "支払い|시하라이", "付款|푸콴", "payment|페이먼트", "paiement|페이망", "pagamento|파가멘토", "pago|파고"]
      ],
      tr: {
        ja: ["カードで払えますか？", "카아도데 하라에마스카?"],
        zh: ["可以刷卡吗？", "커이 슈아 카 마?"],
        en: ["Can I pay by card?", "캔 아이 페이 바이 카드?"],
        fr: ["Je peux payer par carte ?", "쥬 푸 페이예 파르 카르트?"],
        it: ["Posso pagare con la carta?", "포쏘 파가레 콘 라 카르타?"],
        es: ["¿Puedo pagar con tarjeta?", "푸에도 파가르 콘 타르헤타?"]
      }
    }
  ]
});
