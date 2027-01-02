/* INTERPRET · 매장 프리셋 레지스트리 (sajangtip.com/interpret/stores.js)
   ────────────────────────────────────────────────────────────────────────
   주소에 ?store=<slug> 를 붙이면 그 매장의 원터치 문구 칩이 아래(나) 패널에 붙는다.
   ?store= 가 없으면 이 파일의 내용은 화면에 전혀 쓰이지 않는다(기본 통역 화면 그대로).

   ▶ 새 매장 추가: stores 안에 항목 하나만 더 넣으면 끝.
       <slug>: {
         slug: '<slug>',                // 주소의 ?store= 값
         name: '매장 이름',              // 배지에 표시
         unit: '2호기',                 // 기기 번호(선택)
         label: '2호기 · 매장 이름',      // 설정 화면 표시용
         phrases: [
           { id: 'greet', label: '칩에 보이는 짧은 이름', text: { ko: '…', en: '…', ja: '…', 'zh-CN': '…', vi: '…', th: '…', es: '…', fr: '…' } },
           …
         ]
       }
   ▶ 문구는 반드시 확인된 사실만 넣는다. 가격·대기시간·알레르기 등 확인되지 않은 정보 금지.
   ▶ 8개 언어를 모두 미리 번역해 두므로, 칩을 누르면 번역 API 호출 없이 즉시 표시·읽기 된다.
   ▶ 언어 코드는 앱 내부 코드(ko, en, ja, zh, vi, th, es, fr)와 표준 코드(zh-CN) 모두 허용한다. */

(function (global) {
  'use strict';

  var LANGS = ['ko', 'en', 'ja', 'zh-CN', 'vi', 'th', 'es', 'fr'];
  var CANON = {
    ko: 'ko', en: 'en', ja: 'ja',
    zh: 'zh-CN', 'zh-cn': 'zh-CN', 'zh-hans': 'zh-CN', 'zh-sg': 'zh-CN',
    vi: 'vi', th: 'th', es: 'es', fr: 'fr'
  };

  function normLang(code) {
    var c = String(code == null ? '' : code).trim().toLowerCase().replace(/_/g, '-');
    return CANON[c] || c;
  }

  var STORES = {
    donpremier: {
      slug: 'donpremier',
      name: '돈 프리미어',
      unit: '1호기',
      label: '1호기 · 돈 프리미어',
      phrases: [
        {
          id: 'greet', label: '어서오세요',
          text: {
            ko: '어서오세요! 일원동 수제 돈카츠 돈 프리미어입니다. 몇 분이세요?',
            en: 'Welcome! This is Don Premier, a handmade tonkatsu restaurant in Irwon-dong. How many people are in your party?',
            ja: 'いらっしゃいませ！イルウォンドンの手作りとんかつのお店、ドン・プレミアです。何名様ですか？',
            'zh-CN': '欢迎光临！这里是位于一院洞的手工炸猪排店“Don Premier”。请问您几位？',
            vi: 'Xin chào quý khách! Đây là Don Premier, quán tonkatsu làm thủ công ở Irwon-dong. Quý khách đi mấy người ạ?',
            th: 'สวัสดีค่ะ ยินดีต้อนรับสู่ Don Premier ร้านทงคัตสึทำมือในอิลวอนดงค่ะ มากันกี่ท่านคะ',
            es: '¡Bienvenidos! Somos Don Premier, restaurante de tonkatsu casero en Irwon-dong. ¿Cuántas personas son?',
            fr: 'Bienvenue ! Ici Don Premier, restaurant de tonkatsu fait maison à Irwon-dong. Vous êtes combien ?'
          }
        },
        {
          id: 'menu', label: '돈카츠·돼지고기',
          text: {
            ko: '수제 등심·안심 돈카츠와 우동을 판매합니다. 돈카츠에는 돼지고기가 들어갑니다.',
            en: 'We serve handmade loin and tenderloin tonkatsu, and udon. Tonkatsu contains pork.',
            ja: '手作りのロース・ヒレとんかつと、うどんをご用意しています。とんかつには豚肉が入っています。',
            'zh-CN': '我们提供手工里脊猪排、猪柳猪排和乌冬面。炸猪排中含有猪肉。',
            vi: 'Quán phục vụ tonkatsu thăn ngoại và thăn nội làm thủ công, cùng mì udon. Tonkatsu có chứa thịt heo.',
            th: 'ทางร้านมีทงคัตสึสันนอกและสันในทำมือ กับอุด้งค่ะ ทงคัตสึมีเนื้อหมูเป็นส่วนผสมค่ะ',
            es: 'Servimos tonkatsu casero de lomo y solomillo, y udon. El tonkatsu contiene carne de cerdo.',
            fr: 'Nous servons des tonkatsu faits maison, longe et filet, ainsi que des udon. Le tonkatsu contient du porc.'
          }
        },
        {
          id: 'spicy', label: '맵기·소스',
          text: {
            ko: '맵기 조절이나 소스를 따로 원하시면 말씀해 주세요.',
            en: 'If you’d like the spiciness adjusted or sauce on the side, please let us know.',
            ja: '辛さの調整や、ソースを別添えにご希望の場合は、お気軽にお申し付けください。',
            'zh-CN': '如果想要调整辣度或把酱汁单独放，请告诉我们。',
            vi: 'Nếu quý khách muốn điều chỉnh độ cay hoặc xin sốt riêng, hãy cho quán biết nhé.',
            th: 'หากต้องการปรับความเผ็ดหรือขอซอสแยกต่างหาก กรุณาแจ้งทางร้านได้เลยค่ะ',
            es: 'Si desea ajustar el picante o la salsa aparte, díganoslo con confianza.',
            fr: 'Si vous souhaitez ajuster le piment ou avoir la sauce à part, dites-le-nous simplement.'
          }
        },
        {
          id: 'takeout', label: '포장 가능',
          text: {
            ko: '포장 주문 가능합니다. 편하게 말씀해 주세요.',
            en: 'Takeout is available. Feel free to ask.',
            ja: 'お持ち帰りも承っております。お気軽にお申し付けください。',
            'zh-CN': '可以打包外带，欢迎随时告诉我们。',
            vi: 'Quán có nhận mang về. Quý khách cứ thoải mái cho quán biết nhé.',
            th: 'ทางร้านมีบริการสั่งกลับบ้านค่ะ แจ้งได้ตามสะดวกเลยนะคะ',
            es: 'Tenemos servicio para llevar. Pregúntenos con confianza.',
            fr: 'La vente à emporter est disponible. N’hésitez pas à nous le demander.'
          }
        },
        {
          id: 'break', label: '브레이크타임',
          text: {
            ko: '브레이크타임은 오후 3시부터 오후 5시까지입니다.',
            en: 'Our break time is from 3:00 p.m. to 5:00 p.m.',
            ja: '中休みは午後3時から午後5時までです。',
            'zh-CN': '午休时间是下午3点到5点。',
            vi: 'Giờ nghỉ của quán là từ 3 giờ chiều đến 5 giờ chiều.',
            th: 'เวลาพักของทางร้านคือตั้งแต่บ่ายสามโมงถึงห้าโมงเย็นค่ะ',
            es: 'Nuestro horario de descanso es de 3:00 p. m. a 5:00 p. m.',
            fr: 'Notre pause est de 15 heures à 17 heures.'
          }
        },
        {
          id: 'closed', label: '월요일 휴무',
          text: {
            ko: '매주 월요일은 정기휴무입니다.',
            en: 'We are closed every Monday.',
            ja: '毎週月曜日は定休日です。',
            'zh-CN': '每周一为固定休息日。',
            vi: 'Quán nghỉ cố định vào thứ Hai hằng tuần.',
            th: 'ทางร้านหยุดทุกวันจันทร์ค่ะ',
            es: 'Cerramos todos los lunes.',
            fr: 'Nous sommes fermés tous les lundis.'
          }
        },
        {
          id: 'hours', label: '21시 마감',
          text: {
            ko: '화요일부터 일요일까지 오전 11시부터 밤 9시까지 영업하며, 라스트오더는 밤 8시 30분입니다.',
            en: 'We are open Tuesday through Sunday from 11:00 a.m. to 9:00 p.m., with last order at 8:30 p.m.',
            ja: '火曜日から日曜日まで午前11時から午後9時まで営業しております。ラストオーダーは午後8時30分です。',
            'zh-CN': '周二至周日营业时间为上午11点到晚上9点，最后点单时间是晚上8点30分。',
            vi: 'Quán mở cửa từ thứ Ba đến Chủ nhật, từ 11 giờ sáng đến 9 giờ tối, và nhận gọi món cuối cùng lúc 8 giờ 30 phút tối.',
            th: 'ทางร้านเปิดวันอังคารถึงวันอาทิตย์ เวลา 11.00 น. ถึง 21.00 น. ออเดอร์สุดท้ายเวลา 20.30 น. ค่ะ',
            es: 'Abrimos de martes a domingo de 11:00 a. m. a 9:00 p. m., con el último pedido a las 8:30 p. m.',
            fr: 'Nous sommes ouverts du mardi au dimanche de 11 heures à 21 heures, avec une dernière commande à 20 h 30.'
          }
        },
        {
          id: 'seat', label: '와이파이·좌석',
          text: {
            ko: '무료 와이파이와 유아의자가 준비되어 있고, 1인석과 단체석도 있습니다.',
            en: 'We have free Wi-Fi and baby chairs, and there are single seats and group seating too.',
            ja: '無料Wi-Fiとベビーチェアをご用意しています。お一人様席と団体席もございます。',
            'zh-CN': '店内提供免费Wi-Fi和婴儿椅，也有一人座位和团体座位。',
            vi: 'Quán có Wi-Fi miễn phí và ghế cho em bé, cùng chỗ ngồi một người và chỗ ngồi cho nhóm.',
            th: 'ทางร้านมี Wi-Fi ฟรีและเก้าอี้เด็กอ่อน พร้อมทั้งที่นั่งสำหรับคนเดียวและที่นั่งสำหรับคณะค่ะ',
            es: 'Tenemos Wi-Fi gratis y sillas para bebé, además de asientos individuales y para grupos.',
            fr: 'Nous avons le Wi-Fi gratuit et des chaises pour bébé, ainsi que des places individuelles et des tables pour les groupes.'
          }
        },
        {
          id: 'group', label: '단체·콜키지',
          text: {
            ko: '단체석 예약과 와인 콜키지도 가능합니다. 문의해 주세요.',
            en: 'Reservations for group seating and wine corkage are also available. Please ask.',
            ja: '団体席のご予約と、ワインのお持ち込み（コルク代）も承っております。お気軽にお問い合わせください。',
            'zh-CN': '团体座位可以预约，也支持自带葡萄酒（需付开瓶费）。欢迎咨询。',
            vi: 'Quán cũng nhận đặt chỗ cho nhóm và cho phép mang rượu vang vào (có phí mở chai). Vui lòng hỏi thêm.',
            th: 'ทางร้านรับจองที่นั่งสำหรับคณะ และสามารถนำไวน์เข้ามาดื่มได้ (มีค่าบริการเปิดขวด) สอบถามได้เลยค่ะ',
            es: 'También puede reservar para grupos y traer su propio vino (con cargo por descorche). Consúltenos.',
            fr: 'Il est aussi possible de réserver pour les groupes et d’apporter son vin (avec droit de bouchon). Renseignez-vous.'
          }
        },
        {
          id: 'thanks', label: '감사 인사',
          text: {
            ko: '맛있게 드셨나요? 감사합니다, 또 방문해 주세요!',
            en: 'Did you enjoy your meal? Thank you, please come again!',
            ja: 'お食事はお楽しみいただけましたか？ありがとうございました。またお越しください！',
            'zh-CN': '吃得还满意吗？谢谢您，欢迎再次光临！',
            vi: 'Quý khách thấy ngon miệng chứ ạ? Cảm ơn quý khách, hẹn gặp lại!',
            th: 'อาหารอร่อยถูกใจไหมคะ? ขอบคุณมากค่ะ แล้วพบกันใหม่นะคะ',
            es: '¿Le gustó la comida? ¡Muchas gracias, vuelva pronto!',
            fr: 'Vous avez bien mangé ? Merci beaucoup, à bientôt !'
          }
        }
      ]
    }
  };

  function getStore(slug) {
    var key = String(slug == null ? '' : slug).trim().toLowerCase();
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(STORES, key)) return STORES[key];
    var flatKey = key.replace(/[-_\s]/g, '');
    var keys = Object.keys(STORES);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.toLowerCase() === key || k.toLowerCase().replace(/[-_\s]/g, '') === flatKey) return STORES[k];
    }
    return null;
  }

  function textOf(phrase, lang) {
    var t = (phrase && phrase.text) || {};
    var k = normLang(lang);
    if (typeof t[k] === 'string' && t[k]) return t[k];
    if (k === 'zh-CN' && typeof t.zh === 'string' && t.zh) return t.zh;
    return typeof t.ko === 'string' ? t.ko : '';
  }

  global.INTERPRET_STORES = {
    version: 1,
    langs: LANGS,
    stores: STORES,
    normalizeLang: normLang,
    getStore: getStore,
    textOf: textOf
  };
})(window);
