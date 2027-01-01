/* TALK 내장 회화 DB · 05 쇼핑·환불
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "shopping", emoji: "🛍️", name: "쇼핑·환불", desc: "가격·흥정·색상·택스리펀드·반품",
  items: [
    {
      id: "shopping-01", ko: "얼마예요?", intent: "가격 묻기",
      kw: ["얼마", "얼마예요", "가격", "몇 불", "비싸", "얼마에요"],
      keys: [["얼마", "いくら|이쿠라", "多少钱|뚜오사오 치엔", "how much|하우 머치", "combien|콩비엥", "quanto|콴토", "cuánto|콴토"]],
      tr: {
        ja: ["いくらですか？", "이쿠라데스카?"],
        zh: ["多少钱？", "뚜오사오 치엔?"],
        en: ["How much is this?", "하우 머치 이즈 디스?"],
        fr: ["Combien ça coûte ?", "콩비엥 사 쿠트?"],
        it: ["Quanto costa?", "콴토 코스타?"],
        es: ["¿Cuánto cuesta?", "콴토 쿠에스타?"]
      }
    },
    {
      id: "shopping-02", ko: "너무 비싸요. 깎아 주세요", intent: "가격 흥정·할인 요청",
      kw: ["비싸", "깎아", "할인", "에누리", "좀 깎", "너무 비싸요", "비싸요"],
      keys: [
        ["비싸다", "高い|타카이", "贵|꾸이", "expensive|익스펜시브", "cher|셰르", "caro|카로", "caro|카로"],
        ["깎다", "安くする|야스쿠스루", "便宜|피엔이", "discount|디스카운트", "réduire|레듀이트", "scontare|스콘타레", "rebajar|레바하르"]
      ],
      tr: {
        ja: ["高すぎます。少し安くなりませんか？", "타카스기마스. 스코시 야스쿠 나리마센카?"],
        zh: ["太贵了，便宜一点吧", "타이 꾸이 러, 피엔이 이디엔 바"],
        en: ["It's too expensive. Can you give me a discount?", "잇츠 투 익스펜시브. 캔 유 기브 미 어 디스카운트?"],
        fr: ["C'est trop cher. Pouvez-vous baisser le prix ?", "세 트로 셰르. 뿌베부 베세 르 프리?"],
        it: ["È troppo caro. Mi può fare uno sconto?", "에 트로포 카로. 미 뿌오 파레 우노 스콘토?"],
        es: ["Es muy caro. ¿Me puede hacer un descuento?", "에스 무이 카로. 메 푸에데 아세르 운 데스쿠엔토?"]
      }
    },
    {
      id: "shopping-03", ko: "이거 다른 색상 있어요?", intent: "다른 색·사이즈가 있는지 묻기",
      kw: ["다른 색", "다른 사이즈", "다른 거", "색깔", "컬러", "큰 사이즈", "색상"],
      keys: [
        ["다른", "別の|베츠노", "别的|비에더", "other|아더", "autre|오트르", "altro|알트로", "otro|오트로"],
        ["색상", "色|이로", "颜色|옌써", "color|컬러", "couleur|쿨뢰르", "colore|콜로레", "color|콜로르"]
      ],
      tr: {
        ja: ["これの別の色はありますか？", "코레노 베츠노 이로와 아리마스카?"],
        zh: ["这个有别的颜色吗？", "쩌꺼 여우 비에더 옌써 마?"],
        en: ["Do you have this in another color?", "두 유 해브 디스 인 어나더 컬러?"],
        fr: ["Avez-vous une autre couleur pour ceci ?", "아베부 유느 오트르 쿨뢰르 푸르 스시?"],
        it: ["Ce l'ha in un altro colore?", "체 라 인 운 알트로 콜로레?"],
        es: ["¿Lo tiene en otro color?", "로 티에네 엔 오트로 콜로르?"]
      }
    },
    {
      id: "shopping-04", ko: "택스 리펀드(부가세 환급) 받을 수 있어요?", intent: "면세점·세금 환급 문의",
      kw: ["택스", "텍스", "환급", "면세", "부가세", "세금 돌려", "택스리펀드", "택스 리펀드"],
      keys: [
        ["면세", "免税|멘제이", "免税|미엔수이", "tax-free|택스프리", "détaxe|데탁스", "tax-free|택스프리", "libre de impuestos|리브레 데 임푸에스토스"],
        ["영수증", "レシート|레시이토", "小票|샤오피아오", "receipt|리시트", "reçu|르쉬", "ricevuta|리체부타", "recibo|레시보"]
      ],
      tr: {
        ja: ["免税の手続きはできますか？", "멘제이노 테츠즈키와 데키마스카?"],
        zh: ["可以办理退税吗？", "커이 반리 투이수이 마?"],
        en: ["Can I get a tax refund?", "캔 아이 겟 어 택스 리펀드?"],
        fr: ["Puis-je bénéficier de la détaxe ?", "퓌이즈 베네피시에 드 라 데탁스?"],
        it: ["Posso avere il rimborso dell'IVA?", "포쏘 아베레 일 림보르소 델리바?"],
        es: ["¿Puedo pedir la devolución del IVA?", "푸에도 페디르 라 데볼루시온 델 이바?"]
      }
    },
    {
      id: "shopping-05", ko: "이거 반품하고 싶어요", intent: "구입한 물건 반품·환불 요청",
      kw: ["반품", "환불", "돌려주", "교환", "취소", "반품하고 싶어요"],
      keys: [
        ["반품", "返品|헨핀", "退货|투이훠", "return|리턴", "retour|르투르", "reso|레조", "devolución|데볼루시온"],
        ["환불", "返金|헨킨", "退款|투이콴", "refund|리펀드", "remboursement|랑부르스망", "rimborso|림보르소", "reembolso|레엠볼소"]
      ],
      tr: {
        ja: ["これを返品したいです", "코레오 헨핀시타이데스"],
        zh: ["我想退货", "워 시앙 투이훠"],
        en: ["I'd like to return this", "아이드 라이크 투 리턴 디스"],
        fr: ["Je voudrais retourner ceci", "쥬 부드레 르투르네 스시"],
        it: ["Vorrei restituire questo", "보르레이 레스티투이레 퀘스토"],
        es: ["Quisiera devolver esto", "키시에라 데볼베르 에스토"]
      }
    },
    {
      id: "shopping-06", ko: "선물용으로 포장해 주세요", intent: "선물 포장 요청",
      kw: ["포장", "선물", "포장해", "봉투", "선물용", "포장해 주세요"],
      keys: [
        ["포장", "包装|호오소오", "包装|바오좡", "wrapping|래핑", "emballage|앙발라주", "confezione|콘페치오네", "envoltorio|엔볼토리오"],
        ["선물", "プレゼント|푸레젠토", "礼物|리우", "gift|기프트", "cadeau|카도", "regalo|레갈로", "regalo|레갈로"]
      ],
      tr: {
        ja: ["プレゼント用に包んでください", "푸레젠토요오니 츠츤데 쿠다사이"],
        zh: ["请帮我包装成礼物", "칭 방 워 바오좡 청 리우"],
        en: ["Could you gift-wrap it, please?", "쿠드 유 기프트 랩 잇 플리즈?"],
        fr: ["Pourriez-vous l'emballer comme cadeau ?", "뿌리에부 랑발레 콤 카도?"],
        it: ["Può confezionarlo come regalo?", "뿌오 콘페치오나를로 코메 레갈로?"],
        es: ["¿Puede envolverlo para regalo?", "푸에데 엔볼베를로 파라 레갈로?"]
      }
    },
    {
      id: "shopping-07", ko: "면세점은 어디에 있어요?", intent: "면세점 위치 묻기",
      kw: ["면세점", "듀티프리", "면세 숍", "면세점 어디", "duty free"],
      keys: [["면세점", "免税店|멘제이텐", "免税店|미엔수이디엔", "duty-free shop|듀티프리 숍", "boutique duty-free|부티크 듀티프리", "duty-free|듀티프리", "tienda libre de impuestos|티엔다 리브레 데 임푸에스토스"]],
      tr: {
        ja: ["免税店はどこですか？", "멘제이텐와 도코데스카?"],
        zh: ["免税店在哪里？", "미엔수이디엔 자이 나리?"],
        en: ["Where is the duty-free shop?", "웨어 이즈 더 듀티프리 숍?"],
        fr: ["Où est la boutique duty-free ?", "우 에 라 부티크 듀티프리?"],
        it: ["Dov'è il duty-free?", "도베 일 듀티프리?"],
        es: ["¿Dónde está la tienda libre de impuestos?", "돈데 에스타 라 티엔다 리브레 데 임푸에스토스?"]
      }
    }
  ]
});
