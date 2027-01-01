/* TALK 내장 회화 DB · 01 기본 인사·부탁
   keys 배열 순서: [한국어, ja, zh, en, fr, it, es] — 각 값은 "단어|한글발음" */
(window.TALK_CATS = window.TALK_CATS || []).push({
  id: "basics", emoji: "💬", name: "기본 인사·부탁", desc: "인사·감사·사과·화장실 묻기",
  items: [
    {
      id: "basics-01", ko: "안녕하세요", intent: "처음 만났을 때 가장 기본 인사",
      kw: ["안녕하세요", "안녕", "인사", "하이", "헬로", "반갑습니다"],
      keys: [["인사", "あいさつ|아이사츠", "问候|원허우", "greeting|그리팅", "salutation|살뤼타시옹", "saluto|살루토", "saludo|살루도"]],
      tr: {
        ja: ["こんにちは", "콘니치와"],
        zh: ["你好", "니하오"],
        en: ["Hello", "헬로"],
        fr: ["Bonjour", "봉주르"],
        it: ["Buongiorno", "부온조르노"],
        es: ["Hola", "올라"]
      }
    },
    {
      id: "basics-02", ko: "감사합니다", intent: "고마움을 표현할 때",
      kw: ["감사", "감사합니다", "고마워", "고맙습니다", "땡큐", "thank"],
      keys: [["감사", "感謝|칸샤", "感谢|깐시에", "thanks|땡크스", "remerciement|르므르시망", "ringraziamento|린그라치아멘토", "agradecimiento|아그라데시미엔토"]],
      tr: {
        ja: ["ありがとうございます", "아리가토오 고자이마스"],
        zh: ["谢谢", "시에시에"],
        en: ["Thank you", "땡큐"],
        fr: ["Merci", "메르시"],
        it: ["Grazie", "그라치에"],
        es: ["Gracias", "그라시아스"]
      }
    },
    {
      id: "basics-03", ko: "죄송합니다", intent: "실례를 범했거나 사과할 때",
      kw: ["죄송", "죄송합니다", "미안", "미안해요", "사과", "실례", "쏘리"],
      keys: [["사과", "お詫び|오와비", "道歉|따오치엔", "apology|어폴로지", "excuse|엑스퀴즈", "scusa|스쿠자", "disculpa|디스쿨파"]],
      tr: {
        ja: ["すみません", "스미마셍"],
        zh: ["对不起", "뚜이부치"],
        en: ["I'm sorry", "아임 쏘리"],
        fr: ["Je suis désolé", "쥬 쉬 데졸레"],
        it: ["Mi scusi", "미 스쿠지"],
        es: ["Lo siento", "로 시엔토"]
      }
    },
    {
      id: "basics-04", ko: "잘 모르겠어요. 천천히 다시 말해 주세요", intent: "상대 말을 이해하지 못했을 때 다시 부탁",
      kw: ["잘 모르겠어요", "모르겠어요", "천천히", "다시 말해", "못 알아들었어요", "이해가 안 돼요", "다시 한번"],
      keys: [
        ["천천히", "ゆっくり|윳쿠리", "慢一点|만 이디엔", "slowly|슬로울리", "lentement|랑트망", "lentamente|렌타멘테", "despacio|데스파시오"],
        ["다시 말하다", "もう一度言う|모오 이치도 이우", "再说一遍|자이 슈오 이삔", "say again|세이 어겐", "répéter|레페테", "ripetere|리페테레", "repetir|레페티르"]
      ],
      tr: {
        ja: ["すみません、よく分かりません。もう一度ゆっくり言ってください", "스미마셍, 요쿠 와카리마셍. 모오 이치도 윳쿠리 잇테 쿠다사이"],
        zh: ["不好意思，我听不懂。请再说慢一点", "부하오이스, 워 팅 부 둥. 칭 자이 슈오 만 이디엔"],
        en: ["Sorry, I don't understand. Could you say that again slowly?", "쏘리, 아이 돈트 언더스탠드. 쿠쥬 세이 댓 어겐 슬로울리?"],
        fr: ["Désolé, je ne comprends pas. Pouvez-vous répéter lentement ?", "데졸레, 쥬 느 콩프랑 파. 뿌베부 레페테 랑트망?"],
        it: ["Mi scusi, non capisco. Può ripetere lentamente?", "미 스쿠지, 논 카피스코. 뿌오 리페테레 렌타멘테?"],
        es: ["Perdón, no entiendo. ¿Puede repetir más despacio?", "페르돈, 노 엔티엔도. 푸에데 레페티르 마스 데스파시오?"]
      }
    },
    {
      id: "basics-05", ko: "한국어 할 수 있어요?", intent: "상대가 한국어를 할 수 있는지 묻기",
      kw: ["한국어", "한국말", "우리말", "한국어 할 수 있어요", "한국어 돼요"],
      keys: [["한국어", "韓国語|칸코쿠고", "韩语|한위", "Korean|코리안", "coréen|코레앙", "coreano|코레아노", "coreano|코레아노"]],
      tr: {
        ja: ["韓国語はできますか？", "칸코쿠고와 데키마스카?"],
        zh: ["你会说韩语吗？", "니 후이 슈오 한위 마?"],
        en: ["Do you speak Korean?", "두 유 스피크 코리안?"],
        fr: ["Parlez-vous coréen ?", "파를레 부 코레앙?"],
        it: ["Parla coreano?", "파를라 코레아노?"],
        es: ["¿Habla coreano?", "아블라 코레아노?"]
      }
    },
    {
      id: "basics-06", ko: "잠깐만 기다려 주세요", intent: "잠시만 시간을 달라고 부탁",
      kw: ["잠깐", "잠깐만", "기다려", "기다려 주세요", "잠시만", "기다려줘"],
      keys: [
        ["잠깐", "ちょっと|촛토", "一下|이시아", "a moment|어 모먼트", "un instant|엉 낭스탕", "un momento|운 모멘토", "un momento|운 모멘토"],
        ["기다리다", "待つ|마츠", "等|덩", "wait|웨이트", "attendre|아탕드르", "aspettare|아스페타레", "esperar|에스페라르"]
      ],
      tr: {
        ja: ["ちょっと待ってください", "촛토 맛테 쿠다사이"],
        zh: ["请稍等一下", "칭 샤오덩 이시아"],
        en: ["Please wait a moment", "플리즈 웨이트 어 모먼트"],
        fr: ["Attendez un instant, s'il vous plaît", "아탕데 엉 낭스탕 실 부 플레"],
        it: ["Aspetti un momento, per favore", "아스페티 운 모멘토 페르 파보레"],
        es: ["Espere un momento, por favor", "에스페레 운 모멘토 포르 파보르"]
      }
    },
    {
      id: "basics-07", ko: "화장실이 어디예요?", intent: "화장실 위치 묻기",
      kw: ["화장실", "화장실 어디", "변소", "용변", "똥", "restroom", "toilet", "화장실 어디예요"],
      keys: [
        ["화장실", "トイレ|토이레", "洗手间|시서우찌엔", "restroom|레스트룸", "toilettes|투알레트", "bagno|바뇨", "baño|바뇨"],
        ["어디", "どこ|도코", "哪里|나리", "where|웨어", "où|우", "dove|도베", "dónde|돈데"]
      ],
      tr: {
        ja: ["トイレはどこですか？", "토이레와 도코데스카?"],
        zh: ["洗手间在哪里？", "시서우찌엔 자이 나리?"],
        en: ["Where is the restroom?", "웨어 이즈 더 레스트룸?"],
        fr: ["Où sont les toilettes ?", "우 송 레 투알레트?"],
        it: ["Dov'è il bagno?", "도베 일 바뇨?"],
        es: ["¿Dónde está el baño?", "돈데 에스타 엘 바뇨?"]
      }
    }
  ]
});
