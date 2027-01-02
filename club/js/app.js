/* 사장님 AI 실험실 (sajangtip.com/club/) — 프런트 동작
   서버 없이 100% 정적: 플랜 선택 · 신청 메시지 자동 작성 · 복사 · mailto · 채널 링크 반영 */
(function () {
  "use strict";

  /* ───────── 설정 (config.js 값 + 기본값) ───────── */
  var cfg = Object.assign(
    {
      kakaoOpenChatUrl: "",
      naverCafeUrl: "",
      threadsUrl: "",
      contactEmail: "shootjh@gmail.com",
      pilotSlotsTotal: 10,
      pilotSlotsLabel: "선착순 10매장 모집 중"
    },
    window.CLUB_CONFIG || {}
  );

  var n = function (v) { return Number(v).toLocaleString("ko-KR"); };

  /* 요금 계산 근거 (원) — 화면 표시 숫자는 모두 여기서 나옵니다 */
  var PRICE = {
    liteMonthly: 14900,
    liteSetup: 49000,
    standardMonthly: 29000,
    standardSetup: 79000,
    proMonthly: 79000,
    proSetup: 129000
  };
  var LITE_QUARTER = PRICE.liteMonthly * 3;
  var FIRST_LITE = PRICE.liteMonthly + PRICE.liteSetup;
  var FIRST_STANDARD = PRICE.standardMonthly + PRICE.standardSetup;
  var FIRST_PRO = PRICE.proMonthly + PRICE.proSetup;

  var state = { plan: "standard", liteMode: "monthly", mode: "apply" };
  var lastFocus = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value || "").trim() : ""; }

  /* ───────── 설정값을 페이지에 반영 ───────── */
  $all("[data-pilot-label]").forEach(function (el) { el.textContent = cfg.pilotSlotsLabel || "선착순 10매장 모집 중"; });
  $all("[data-pilot-total]").forEach(function (el) { el.textContent = String(cfg.pilotSlotsTotal || 10); });
  $all("[data-email-link]").forEach(function (el) {
    el.setAttribute("href", "mailto:" + cfg.contactEmail);
    el.textContent = cfg.contactEmail;
  });

  /* ───────── 무료 입장 버튼: 오픈채팅 주소가 있으면 실제 링크(a)로 바꿔 새 창으로 엽니다 ───────── */
  var kakaoOpenUrl = String(cfg.kakaoOpenChatUrl || "").trim();
  if (kakaoOpenUrl) {
    $all("button[data-join-cta]").forEach(function (btn) {
      var a = document.createElement("a");
      a.className = btn.className;
      a.href = kakaoOpenUrl;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = btn.textContent;
      btn.parentNode.replaceChild(a, btn);
    });
  }

  /* ───────── 커뮤니티 채널 카드 ───────── */
  var channelUrls = {
    kakao: cfg.kakaoOpenChatUrl,
    threads: cfg.threadsUrl,
    naver: cfg.naverCafeUrl
  };
  $all("[data-channel]").forEach(function (card) {
    var key = card.getAttribute("data-channel");
    var url = String(channelUrls[key] || "").trim();
    var stateEl = $("[data-state]", card);
    var slot = $("[data-cta-slot]", card);
    if (!stateEl || !slot) return;
    if (url) {
      stateEl.textContent = "지금 입장 가능";
      stateEl.classList.add("on");
      var a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "btn btn-block" + (card.classList.contains("primary") ? "" : " btn-ghost");
      a.textContent = card.getAttribute("data-cta") || "입장하기";
      slot.appendChild(a);
    } else {
      stateEl.textContent = "곧 오픈";
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-block btn-ghost";
      b.setAttribute("data-alarm-cta", "");
      b.textContent = "곧 오픈 · 사전 알림 신청";
      slot.appendChild(b);
    }
  });

  /* ───────── 토스트 ───────── */
  var toastEl = document.getElementById("toast");
  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove("show"); }, 2400);
  }

  /* ───────── 플랜 선택 & 요약 ───────── */
  var sumMain = document.getElementById("sumMain");
  var sumApply = document.getElementById("sumApply");

  function renderLiteCard() {
    var priceEl = $("[data-lite-price]");
    var setupEl = $("[data-lite-setup]");
    if (priceEl) {
      priceEl.innerHTML = state.liteMode === "quarterly"
        ? '<span class="num">' + n(LITE_QUARTER) + '</span><span class="unit">원 / 3개월</span>'
        : '<span class="num">' + n(PRICE.liteMonthly) + '</span><span class="unit">원 / 월</span>';
    }
    if (setupEl) {
      setupEl.innerHTML = state.liteMode === "quarterly"
        ? '초기 세팅비 ' + n(PRICE.liteSetup) + '원 <b>면제</b> · 3개월 뒤부터 월 ' + n(PRICE.liteMonthly) + '원'
        : '초기 세팅비 ' + n(PRICE.liteSetup) + '원 · <b>3개월 선결제 시 면제</b>';
    }
    $all("[data-lite-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-lite-mode") === state.liteMode ? "true" : "false");
    });
  }

  function updateSummary() {
    var html = "";
    if (state.plan === "free") {
      html = '무료 멤버 · 0원<small>무료 도구 3종 + 소통방 입장 · 평생 무료 · 카드 등록 없음</small>';
    } else if (state.plan === "lite") {
      html = state.liteMode === "quarterly"
        ? '라이트 · 3개월 선결제 ' + n(LITE_QUARTER) + '원<small>초기 세팅비 ' + n(PRICE.liteSetup) + '원 면제 · 3개월 뒤부터 월 ' + n(PRICE.liteMonthly) + '원 · 부가세 별도</small>'
        : '라이트 · 월 ' + n(PRICE.liteMonthly) + '원<small>첫 결제 ' + n(FIRST_LITE) + '원 (월 ' + n(PRICE.liteMonthly) + '원 + 초기 세팅 ' + n(PRICE.liteSetup) + '원) · 부가세 별도</small>';
    } else if (state.plan === "standard") {
      html = '스탠다드 · 월 ' + n(PRICE.standardMonthly) + '원<small>첫 결제 ' + n(FIRST_STANDARD) + '원 (월 ' + n(PRICE.standardMonthly) + '원 + 초기 세팅 ' + n(PRICE.standardSetup) + '원) · 부가세 별도</small>';
    } else {
      html = '프로 · 월 ' + n(PRICE.proMonthly) + '원<small>첫 결제 ' + n(FIRST_PRO) + '원 (월 ' + n(PRICE.proMonthly) + '원 + 초기 세팅 ' + n(PRICE.proSetup) + '원) · 부가세 별도</small>';
    }
    if (sumMain) sumMain.innerHTML = html;
    if (sumApply) sumApply.textContent = state.plan === "free" ? "무료 멤버로 입장 신청 →" : "이 플랜으로 신청 문의 →";
  }

  function selectPlan(plan, silent) {
    if (["free", "lite", "standard", "pro"].indexOf(plan) === -1) return;
    state.plan = plan;
    $all(".plan").forEach(function (card) {
      var on = card.getAttribute("data-plan") === plan;
      card.classList.toggle("is-selected", on);
      card.setAttribute("aria-pressed", on ? "true" : "false");
    });
    updateSummary();
    if (!silent) {
      var bar = $(".summary-bar");
      if (bar && typeof bar.scrollIntoView === "function") {
        var r = bar.getBoundingClientRect();
        if (r.bottom > window.innerHeight || r.top < 0) {
          bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    }
  }

  function setLiteMode(mode) {
    if (mode !== "monthly" && mode !== "quarterly") return;
    state.liteMode = mode;
    renderLiteCard();
    if (state.plan === "lite") updateSummary();
  }

  /* ───────── 모달 ───────── */
  var backdrop = document.getElementById("applyModal");
  var modalTitle = document.getElementById("modalTitle");
  var modalSub = document.getElementById("modalSub");
  var form = document.getElementById("applyForm");
  var formError = document.getElementById("formError");
  var previewBox = document.getElementById("previewBox");
  var mailBtn = document.getElementById("mailBtn");
  var copyBtn = document.getElementById("copyBtn");
  var modalOk = document.getElementById("modalOk");
  var planSel = document.getElementById("fPlan");

  var COPY = {
    apply: {
      title: "매장 앱 신청 문의",
      sub: "아래를 채우면 신청 메시지가 만들어집니다. 서버를 쓰지 않아 [내용 복사]·[메일로 보내기] 전에는 입력 내용이 어디에도 전송되지 않습니다.",
      subject: function (store) { return "[사장님 AI 실험실] 매장 앱 신청 문의 — " + (store || "매장"); },
      head: "[사장님 AI 실험실 — 매장 앱 신청 문의]",
      tail: "위 내용으로 상담·신청 부탁드립니다."
    },
    alarm: {
      title: "무료 실험실 사전 입장 알림 신청",
      sub: "소통방(카카오 오픈채팅·스레드·네이버 카페)이 열리면 가장 먼저 알려드립니다. 아래를 채워 [내용 복사] 또는 [메일로 보내기]로 보내 주세요. 서버를 쓰지 않습니다.",
      subject: function (store) { return "[사장님 AI 실험실] 사전 입장 알림 신청 — " + (store || "사장님"); },
      head: "[사장님 AI 실험실 — 사전 입장 알림 신청]",
      tail: "소통방이 열리면 알림 부탁드립니다."
    }
  };

  function planLabelText(value) {
    if (!planSel) return value;
    var opt = planSel.querySelector('option[value="' + value + '"]');
    return opt ? opt.textContent.trim() : value;
  }

  function buildMessage() {
    var store = val("fStore") || "(매장명 미입력)";
    var biz = val("fBiz") || "(업종 미선택)";
    var staff = val("fStaff") || "밝히지 않음";
    var planVal = val("fPlan");
    var plan = planVal ? planLabelText(planVal) : "(플랜 미선택)";
    var contact = val("fContact") || "(연락처 미입력)";
    var note = val("fNote");
    var c = COPY[state.mode] || COPY.apply;
    var lines = [
      c.head,
      "",
      (state.mode === "alarm" ? "· 이름·상호: " : "· 매장명: ") + store,
      "· 업종: " + biz,
      "· 직원 수: " + staff,
      (state.mode === "alarm" ? "· 관심 플랜: " : "· 희망 플랜: ") + plan,
      "· 연락받을 곳: " + contact,
      "· 하고 싶은 말: " + (note || "없음"),
      "",
      c.tail
    ];
    return lines.join("\n");
  }

  function updatePreview() {
    var c = COPY[state.mode] || COPY.apply;
    var msg = buildMessage();
    if (previewBox) previewBox.textContent = msg;
    if (mailBtn) {
      var subject = c.subject(val("fStore"));
      mailBtn.setAttribute("href", "mailto:" + cfg.contactEmail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(msg));
    }
  }

  function hideOk() { if (modalOk) { modalOk.classList.remove("show"); modalOk.textContent = ""; } }
  function showOk(text) { if (modalOk) { modalOk.textContent = text; modalOk.classList.add("show"); } }
  function hideError() { if (formError) formError.classList.remove("show"); }

  function validate() {
    var missing = [];
    if (!val("fStore")) missing.push("fStore");
    if (!val("fBiz")) missing.push("fBiz");
    if (!val("fPlan")) missing.push("fPlan");
    if (!val("fContact")) missing.push("fContact");
    if (missing.length) {
      if (formError) formError.classList.add("show");
      var first = document.getElementById(missing[0]);
      if (first) first.focus();
      return false;
    }
    hideError();
    return true;
  }

  function openModal(mode, planValue) {
    if (!backdrop) return;
    state.mode = mode === "alarm" ? "alarm" : "apply";
    var c = COPY[state.mode];
    if (modalTitle) modalTitle.textContent = c.title;
    if (modalSub) modalSub.textContent = c.sub;
    if (planSel && planValue) planSel.value = planValue;
    hideError();
    hideOk();
    updatePreview();
    lastFocus = document.activeElement;
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    window.setTimeout(function () {
      if (!backdrop.classList.contains("open")) return;
      var target = null;
      ["fStore", "fBiz", "fPlan", "fContact"].some(function (id) {
        var el = document.getElementById(id);
        if (el && !String(el.value || "").trim()) { target = el; return true; }
        return false;
      });
      (target || document.getElementById("fStore") || backdrop.querySelector(".modal-close")).focus({ preventScroll: true });
    }, 60);
  }

  function closeModal() {
    if (!backdrop || !backdrop.classList.contains("open")) return;
    backdrop.classList.remove("open");
    backdrop.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    if (lastFocus && typeof lastFocus.focus === "function") {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }
  }

  function resolveApplyValue(planKey) {
    if (planKey === "lite") return state.liteMode === "quarterly" ? "lite-quarterly" : "lite-monthly";
    return planKey;
  }

  function openApply(planKey) {
    var value = resolveApplyValue(planKey);
    if (planKey === "free") { handleJoin(); return; }
    if (["lite", "standard", "pro"].indexOf(planKey) !== -1) selectPlan(planKey, true);
    openModal("apply", value);
  }

  function handleJoin() {
    var url = String(cfg.kakaoOpenChatUrl || "").trim();
    if (url) {
      window.open(url, "_blank", "noopener");
    } else {
      openModal("alarm", "free");
    }
  }

  /* ───────── 복사 ───────── */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.left = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error("copy failed"));
      } catch (err) { reject(err); }
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      if (!validate()) return;
      updatePreview();
      var text = buildMessage();
      copyText(text).then(function () {
        showOk("복사했습니다. 문자·카톡·메일 중 편한 곳으로 붙여넣어 보내 주세요.");
        showToast("복사되었습니다");
      }).catch(function () {
        showOk("자동 복사가 막혔습니다. 위 메시지 상자를 길게 눌러 전체 선택한 뒤 복사해 주세요.");
      });
    });
  }

  if (mailBtn) {
    mailBtn.addEventListener("click", function (e) {
      if (!validate()) { e.preventDefault(); return; }
      updatePreview();
      showOk("메일 앱이 열리면 받는 사람(" + cfg.contactEmail + ")과 내용을 확인하고 전송 버튼을 눌러 주세요.");
    });
  }

  if (form) {
    form.addEventListener("input", function () { hideError(); hideOk(); updatePreview(); });
    form.addEventListener("change", function () { hideError(); hideOk(); updatePreview(); });
    form.addEventListener("submit", function (e) { e.preventDefault(); if (validate()) { updatePreview(); } });
  }

  /* ───────── 클릭 위임 ───────── */
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!(t instanceof Element)) return;

    var alarm = t.closest("[data-alarm-cta]");
    if (alarm) { e.preventDefault(); openModal("alarm", "free"); return; }

    var join = t.closest("[data-join-cta]");
    if (join) { e.preventDefault(); handleJoin(); return; }

    var apply = t.closest("[data-apply-plan]");
    if (apply) { e.preventDefault(); openApply(apply.getAttribute("data-apply-plan")); return; }

    var lite = t.closest("[data-lite-mode]");
    if (lite) { e.preventDefault(); setLiteMode(lite.getAttribute("data-lite-mode")); return; }

    var modalClose = t.closest("[data-modal-close]");
    if (modalClose) { e.preventDefault(); closeModal(); return; }

    if (t === backdrop) { closeModal(); return; }

    if (t.closest("#sumApply")) {
      e.preventDefault();
      if (state.plan === "free") handleJoin(); else openApply(state.plan);
      return;
    }

    var planCard = t.closest(".plan");
    if (planCard) { selectPlan(planCard.getAttribute("data-plan"), false); return; }
  });

  /* 플랜 카드 키보드 선택 (Enter / Space) */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (t.classList && t.classList.contains("plan")) {
      e.preventDefault();
      selectPlan(t.getAttribute("data-plan"), false);
    }
  });

  /* ───────── 초기 상태 ───────── */
  renderLiteCard();
  selectPlan("standard", true);
  updatePreview();
})();
