#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
사장팁(SajangTip) 정적 블로그 빌더
====================================

posts/*.md 의 글과 content/pages/*.md 의 고정 페이지를 읽어
HTML, 카테고리 페이지, sitemap.xml, robots.txt, feed.xml 을 만든다.

  python3 build.py

외부 라이브러리 없이 표준 라이브러리만 사용한다.
지원하는 마크다운 문법: 제목(#~####), 문단, 목록(-, 1.), 표(| |),
인용(>), 구분선(---), 코드(`), 강조(**), 링크([..](..)),
콜아웃(:::note / :::tip / :::warn ... :::), 체크박스 목록(- [ ]).
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import shutil
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

# ---------------------------------------------------------------- 설정
# 커스텀 도메인(sajangtip.com) 기준. 기본 GitHub Pages 주소로 되돌릴 때는
# SITE_URL 만 "https://fage-72.github.io/sajang-note" 로 바꾸고 다시 빌드하면 된다.
SITE_URL = "https://sajangtip.com"
SITE_PATH = urlparse(SITE_URL).path.rstrip("/")  # "" (루트 도메인)

SITE_NAME = "사장팁"
SITE_NAME_EN = "SajangTip"
SITE_TAGLINE = "소상공인·자영업자를 위한 창업·지원금·세무·매장운영 실전 가이드"
SITE_DESC = (
    "사장팁은 소상공인과 자영업자가 실제로 쓰는 정부지원사업·세무·매장 운영 정보를 "
    "공고문과 1차 자료로 확인해 정리하는 블로그입니다."
)
# 홈 <title> — 검색 결과에서 브랜드와 주제가 함께 보이도록
HOME_TITLE = "사장팁 — 소상공인·자영업 지원금·세무·매장운영 실전 가이드"

HOME_DESC = (
    "사장팁은 소상공인과 자영업자가 실제로 쓰는 정부지원사업·세무·매장 운영 정보를 공고문과 1차 자료로 "
    "확인해 정리하는 블로그입니다. 지원금 신청, 부가세·종소세 신고, 손익분기점과 배달 수수료 계산을 "
    "결정에 쓸 수 있는 숫자로 풀어 씁니다."
)
AUTHOR = "사장팁"
LOCALE = "ko_KR"

# 애드센스(Google AdSense) 게시자 ID. ads.txt·소유권 메타태그·자동 광고 스크립트에 함께 쓴다.
ADSENSE_CLIENT = "ca-pub-6891615433883476"
ORG_ID = f"{SITE_URL}/#organization"
WEBSITE_ID = f"{SITE_URL}/#website"
BLOG_ID = f"{SITE_URL}/#blog"

# 글 본문 하단에 자동으로 붙는 커뮤니티 안내 배너(사장님 AI 실험실 · 카카오톡 오픈채팅).
# 광고 코드와 무관한 일반 콘텐츠 블록이며, 모든 글 페이지에만 들어간다.
CLUB_URL = f"{SITE_URL}/club/"
KAKAO_OPENCHAT_URL = "https://open.kakao.com/o/glKl673i"
BUILD_DATE = date.today().isoformat()

ROOT = Path(__file__).resolve().parent
POSTS_DIR = ROOT / "posts"
PAGES_DIR = ROOT / "content" / "pages"
ASSETS_DIR = ROOT / "assets"
OG_DIR = ASSETS_DIR / "og"

def _asset_version() -> str:
    css = (ROOT / "assets" / "style.css").read_bytes() if (ROOT / "assets" / "style.css").exists() else b""
    return hashlib.md5(css).hexdigest()[:8]


ASSET_V = _asset_version()

CATEGORIES = {
    "support": {
        "name": "지원금·정책자금",
        "short": "지원금",
        "desc": "소상공인 정책자금, 정부·지자체 지원사업을 자격요건과 신청 절차 중심으로 정리합니다.",
        "seo_desc": "소상공인 정책자금과 정부·지자체 지원사업을 자격요건, 제출서류, 신청 일정 중심으로 정리했습니다. 공고문을 읽는 순서와 신청 전 점검 항목, 신청이 탈락하는 흔한 이유까지 함께 확인하세요. 지원 조건은 해마다 바뀌므로 공고일 기준으로 확인해야 합니다.",
    },
    "tax": {
        "name": "세무·절세",
        "short": "세무",
        "desc": "부가가치세·종합소득세 신고와 증빙 관리, 놓치기 쉬운 절세 항목을 다룹니다.",
        "seo_desc": "부가가치세·종합소득세 신고 일정과 매입 증빙 관리, 간이·일반과세 판단, 원천세와 4대보험처럼 자영업자가 한 해에 반복해서 마주치는 세무 일을 순서대로 정리했습니다. 신고 전에 확인할 서류와 절세 항목을 함께 보세요.",
    },
    "operations": {
        "name": "창업·매장운영",
        "short": "매장운영",
        "desc": "손익분기점, 원가·인건비·임차료 관리처럼 매장의 숫자를 다루는 방법을 정리합니다.",
        "seo_desc": "손익분기점과 원가율, 인건비·임차료 비중처럼 매장의 숫자를 계산하는 방법을 예시와 표로 정리했습니다. 사업자등록, 상가 임대차 계약, 위생등급, 폐업과 재기까지 운영 단계별로 확인할 점검 항목을 담았습니다. 우리 가게 숫자를 넣어 바로 계산해 보세요.",
    },
    "marketing": {
        "name": "마케팅·배달",
        "short": "마케팅",
        "desc": "배달앱 수수료 구조, 온라인 노출, 단골을 만드는 홍보를 실전 관점에서 다룹니다.",
        "seo_desc": "배달앱 수수료 구조와 최소 주문가 계산, 네이버 플레이스 리뷰 관리, 쿠폰과 단골 만들기처럼 동네 가게가 바로 시도할 수 있는 홍보 방법을 비용과 측정 지표 중심으로 정리했습니다. 예산 없이 시작할 수 있는 것부터 담았습니다.",
    },
}

# 자동 내부 링크에서 제외할 너무 흔한 표현 (다른 글로 이어도 의미가 약함)
LINK_STOPWORDS = {
    "소상공인", "자영업", "자영업자", "소상공인 지원", "정부지원사업", "정부 지원",
    "지원사업", "지원금", "세금", "매장 운영", "마케팅", "매출", "비용", "신청",
}


# ---------------------------------------------------------------- 유틸
def esc(text: str) -> str:
    return html.escape(text, quote=False)


def attr(text: str) -> str:
    return html.escape(text, quote=True)


def slugify_id(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def read_front_matter(path: Path) -> tuple[dict, str]:
    raw = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    lines = raw.split("\n")
    if not lines or lines[0].strip() != "---":
        return {}, raw
    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end = i
            break
    if end is None:
        return {}, raw
    meta: dict[str, str] = {}
    for line in lines[1:end]:
        if not line.strip() or line.strip().startswith("#"):
            continue
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        meta[key.strip()] = value
    return meta, "\n".join(lines[end + 1 :]).strip("\n")


def plain_chars(md: str) -> int:
    """공백 제외 글자 수(대략). 읽기 시간 계산과 검수에 쓴다."""
    text = re.sub(r"^:::.*$", "", md, flags=re.M)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[#>*`|_~\-]+", " ", text)
    text = re.sub(r"\s+", "", text)
    return len(text)


def reading_minutes(md: str) -> int:
    return max(1, round(plain_chars(md) / 500))


# ---------------------------------------------------------------- 마크다운
def inline(text: str) -> str:
    codes: list[str] = []

    def stash(m: re.Match) -> str:
        codes.append(m.group(1))
        return f"\x00{len(codes) - 1}\x00"

    text = re.sub(r"`([^`]+)`", stash, text)
    text = esc(text)
    text = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)\)",
        lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>',
        text,
    )
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"<em>\1</em>", text)
    text = re.sub(
        r"\x00(\d+)\x00",
        lambda m: "<code>" + esc(codes[int(m.group(1))]) + "</code>",
        text,
    )
    return text


def split_row(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [cell.strip() for cell in line.split("|")]


def is_table_start(lines: list[str], i: int) -> bool:
    if i + 1 >= len(lines):
        return False
    head = lines[i].strip()
    sep = lines[i + 1].strip()
    if not head.startswith("|") or not sep.startswith("|"):
        return False
    return bool(re.match(r"^\|?[\s:|-]+\|?$", sep)) and "-" in sep


def render_table(lines: list[str], i: int) -> tuple[str, int]:
    header = split_row(lines[i])
    aligns = []
    for cell in split_row(lines[i + 1]):
        left = cell.startswith(":")
        right = cell.endswith(":")
        if left and right:
            aligns.append("center")
        elif right:
            aligns.append("right")
        else:
            aligns.append("left")
    i += 2
    rows = []
    while i < len(lines) and lines[i].strip().startswith("|"):
        rows.append(split_row(lines[i]))
        i += 1
    out = ['<div class="table-wrap"><table>', "<thead><tr>"]
    for idx, cell in enumerate(header):
        align = aligns[idx] if idx < len(aligns) else "left"
        out.append(f'<th style="text-align:{align}">{inline(cell)}</th>')
    out.append("</tr></thead><tbody>")
    for row in rows:
        out.append("<tr>")
        for idx, cell in enumerate(row):
            align = aligns[idx] if idx < len(aligns) else "left"
            out.append(f'<td style="text-align:{align}">{inline(cell)}</td>')
        out.append("</tr>")
    out.append("</tbody></table></div>")
    return "".join(out), i


def render_list(items: list[tuple[int, bool, str, bool | None]], start: int, indent: int) -> tuple[str, int]:
    ordered = items[start][1]
    tag = "ol" if ordered else "ul"
    parts = [f"<{tag}>"]
    i = start
    while i < len(items):
        ind, _, text, task = items[i]
        if ind != indent:
            break
        cls = ' class="task"' if task is not None else ""
        i += 1
        children = ""
        if i < len(items) and items[i][0] > indent:
            children, i = render_list(items, i, items[i][0])
        parts.append(f"<li{cls}>{inline(text)}{children}</li>")
    parts.append(f"</{tag}>")
    return "".join(parts), i


LIST_RE = re.compile(r"^([-*+]|\d+\.)\s+(.*)$")
HEADING_RE = re.compile(r"^(#{1,4})\s+(.*)$")
CALLOUT_RE = re.compile(r"^:::(note|tip|warn)\s*(.*)$")


def render_blocks(lines: list[str], state: dict) -> str:
    out: list[str] = []
    i = 0
    while i < len(lines):
        raw = lines[i]
        s = raw.strip()
        if not s:
            i += 1
            continue

        # HTML 주석은 출력하지 않는다(원본 메모용)
        if s.startswith("<!--"):
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
            continue

        m = CALLOUT_RE.match(s)
        if m:
            kind, title = m.group(1), m.group(2).strip()
            i += 1
            buf: list[str] = []
            while i < len(lines) and lines[i].strip() != ":::":
                buf.append(lines[i])
                i += 1
            i += 1
            inner = render_blocks(buf, state)
            title_html = f'<span class="callout-title">{inline(title)}</span>' if title else ""
            extra = "" if kind == "note" else f" {kind}"
            out.append(f'<div class="callout{extra}">{title_html}{inner}</div>')
            continue

        m = HEADING_RE.match(s)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            state["hid"] += 1
            hid = f"sec-{state['hid']}"
            if level in (2, 3):
                state["toc"].append((level, re.sub(r"\*\*|`", "", text), hid))
            out.append(f'<h{level} id="{hid}">{inline(text)}</h{level}>')
            i += 1
            continue

        if is_table_start(lines, i):
            table_html, i = render_table(lines, i)
            out.append(table_html)
            continue

        if re.match(r"^(-{3,}|\*{3,})$", s):
            out.append("<hr>")
            i += 1
            continue

        if s.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                buf.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            out.append("<blockquote>" + render_blocks(buf, state) + "</blockquote>")
            continue

        if LIST_RE.match(s):
            base_indent = len(raw) - len(raw.lstrip())
            items: list[tuple[int, bool, str, bool | None]] = []
            while i < len(lines):
                cur = lines[i]
                cs = cur.strip()
                lm = LIST_RE.match(cs)
                if not lm:
                    break
                indent = len(cur) - len(cur.lstrip())
                if indent < base_indent:
                    break
                ordered = bool(re.match(r"^\d+\.", lm.group(1)))
                text = lm.group(2)
                task: bool | None = None
                tm = re.match(r"^\[( |x|X)\]\s+(.*)$", text)
                if tm:
                    task = tm.group(1).lower() == "x"
                    text = tm.group(2)
                items.append((indent, ordered, text, task))
                i += 1
            list_html, _ = render_list(items, 0, items[0][0])
            out.append(list_html)
            continue

        buf = [s]
        i += 1
        while i < len(lines):
            ns = lines[i].strip()
            if not ns:
                break
            if (
                HEADING_RE.match(ns)
                or CALLOUT_RE.match(ns)
                or ns.startswith(">")
                or ns.startswith("|")
                or LIST_RE.match(ns)
                or re.match(r"^(-{3,}|\*{3,})$", ns)
            ):
                break
            buf.append(ns)
            i += 1
        out.append("<p>" + inline(" ".join(buf)) + "</p>")
    return "\n".join(out)


def render_markdown(md: str) -> tuple[str, list[tuple[int, str, str]]]:
    state = {"hid": 0, "toc": []}
    body = render_blocks(md.split("\n"), state)
    return body, state["toc"]


# ---------------------------------------------------------------- 데이터
def load_posts() -> list[dict]:
    posts = []
    for path in sorted(POSTS_DIR.glob("*.md")):
        meta, body = read_front_matter(path)
        if not meta.get("title") or not meta.get("slug"):
            raise SystemExit(f"front matter 오류: {path.name} (title/slug 필요)")
        category = meta.get("category", "")
        if category not in CATEGORIES:
            raise SystemExit(f"알 수 없는 카테고리 '{category}': {path.name}")
        keywords = [k.strip() for k in meta.get("keywords", "").split(",") if k.strip()]
        sources: list[tuple[str, str]] = []
        for pair in (s.strip() for s in meta.get("sources", "").split(",")):
            if pair and "|" in pair:
                name, url = pair.split("|", 1)
                if url.strip().startswith("http"):
                    sources.append((name.strip(), url.strip()))
        body_html, toc = render_markdown(body)
        og_path = OG_DIR / f"{meta['slug']}.png"
        if not og_path.exists():
            og_path = OG_DIR / "default.png"
        posts.append(
            {
                "slug": meta["slug"],
                "title": meta["title"],
                "category": category,
                "date": meta.get("date") or BUILD_DATE,
                "updated": meta.get("updated") or meta.get("date") or BUILD_DATE,
                "description": meta.get("description", ""),
                "keywords": keywords,
                "sources": sources,
                "body": body,
                "body_html": body_html,
                "toc": toc,
                "chars": plain_chars(body),
                "minutes": reading_minutes(body),
                "og_image": og_path if og_path.exists() else None,
            }
        )
    posts.sort(key=lambda p: (p["date"], p["slug"]), reverse=True)
    return posts


# ---------------------------------------------------------------- 내부 링크
def _linkable(line: str) -> bool:
    """문맥 내부 링크를 삽입해도 되는 줄인지(제목·표·콜아웃·기존 링크 제외)."""
    s = line.strip()
    if not s:
        return False
    if s[0] in "#|>" or s.startswith(":::") or s.startswith("<!--"):
        return False
    if "](" in s or "`" in s:
        return False
    return True


INTERNAL_LINKS: dict[str, list[tuple[str, str]]] = {
    "break-even-fixed-cost": [("중개이용료", "delivery-fee-margin"), ("주휴수당", "labor-cost-calc"), ("객단가", "menu-cost-pricing")],
    "business-registration-30days": [("현금영수증 가맹점", "card-cash-receipt"), ("가산세", "tax-calendar"), ("위생교육", "hygiene-grade")],
    "card-cash-receipt": [("가산세", "tax-calendar"), ("고정비", "break-even-fixed-cost"), ("우대수수료율", "local-card-fee-subsidy")],
    "closure-and-restart": [("노란우산공제", "social-safety-net-three"), ("소상공인24", "local-subsidy-search"), ("상가임대차보호법", "commercial-lease-checklist")],
    "commercial-lease-checklist": [("사업자등록", "business-registration-30days"), ("폐업", "closure-and-restart"), ("보증금", "vat-income-tax-receipts")],
    "coupon-repeat-visit": [("단골", "daangn-biz-profile-guide"), ("플레이스 쿠폰", "naver-place-review"), ("할인 분담", "delivery-fee-margin")],
    "daangn-biz-profile-guide": [("네이버", "naver-place-review"), ("쿠폰", "coupon-repeat-visit"), ("사진", "instagram-reels-store-marketing")],
    "delivery-fee-margin": [("원가율", "menu-cost-pricing"), ("객단가", "break-even-fixed-cost"), ("배달팁 할인", "coupon-repeat-visit")],
    "hiring-subsidy": [("두루누리", "social-safety-net-three"), ("4대보험 사업주 부담", "labor-cost-calc"), ("사업자등록", "business-registration-30days")],
    "hygiene-grade": [("사업자등록", "business-registration-30days"), ("네이버 플레이스", "naver-place-review")],
    "instagram-reels-store-marketing": [("프로필", "naver-place-review"), ("쿠폰", "coupon-repeat-visit"), ("영업시간", "daangn-biz-profile-guide")],
    "labor-cost-calc": [("두루누리", "social-safety-net-three"), ("최저임금", "minimum-wage-2027-guide"), ("4대보험", "vat-income-tax-receipts")],
    "local-card-fee-subsidy": [("기업마당", "local-subsidy-search"), ("카드매출", "card-cash-receipt"), ("예산", "policy-fund-five-checks")],
    "local-subsidy-search": [("고용24", "hiring-subsidy"), ("바우처", "sbiz-voucher-250k-guide"), ("세금계산서", "simplified-vs-general-vat")],
    "menu-cost-pricing": [("배달비", "delivery-fee-margin"), ("원가율", "break-even-fixed-cost"), ("식재료", "vat-income-tax-receipts")],
    "minimum-wage-2027-guide": [("주휴수당", "labor-cost-calc"), ("최저임금", "hiring-subsidy"), ("4대보험료", "social-safety-net-three")],
    "naver-place-review": [("영업시간", "daangn-biz-profile-guide"), ("리뷰", "coupon-repeat-visit"), ("사진", "instagram-reels-store-marketing")],
    "online-shopping-mall-live-commerce": [("소상공인확인서", "product-page-production-6th"), ("중복", "policy-fund-five-checks"), ("가격", "menu-cost-pricing")],
    "policy-fund-five-checks": [("자영업자 고용보험", "social-safety-net-three"), ("지자체 지원사업", "local-subsidy-search"), ("사업자등록", "business-registration-30days")],
    "product-page-production-6th": [("판판대로", "online-shopping-mall-live-commerce"), ("자부담", "local-subsidy-search"), ("한도", "policy-fund-five-checks")],
    "reservation-noshow-deposit": [("부가가치세", "vat-income-tax-receipts")],
    "sbiz-voucher-250k-guide": [("정책자금", "policy-fund-five-checks"), ("4대 보험료", "labor-cost-calc"), ("부가가치세", "vat-income-tax-receipts")],
    "simplified-vs-general-vat": [("사업자등록", "business-registration-30days"), ("가산세", "tax-calendar"), ("부가가치세", "vat-income-tax-receipts")],
    "social-safety-net-three": [("종합소득세", "tax-calendar"), ("소상공인24", "local-subsidy-search"), ("퇴직금", "labor-cost-calc")],
    "tax-calendar": [("간이과세자", "simplified-vs-general-vat"), ("적격증빙", "vat-income-tax-receipts"), ("부가세", "vat-2nd-period-credit")],
    "vat-2nd-period-credit": [("매입세액", "vat-income-tax-receipts"), ("홈택스", "tax-calendar"), ("12월", "year-end-closing-dec31")],
    "vat-income-tax-receipts": [("종합소득세", "tax-calendar"), ("현금영수증", "card-cash-receipt"), ("환산보증금", "commercial-lease-checklist")],
    "year-end-closing-dec31": [("종합소득세", "tax-calendar"), ("노란우산공제", "social-safety-net-three"), ("감가상각", "vat-income-tax-receipts")],
    "year-end-customer-text-ad-rules": [("단골", "coupon-repeat-visit"), ("예약", "reservation-noshow-deposit"), ("리뷰", "naver-place-review")],
}

# 글 하단 "함께 읽으면 좋은 글" 3편을 글마다 직접 연결한다.
# 같은 카테고리 최신 글만 붙던 방식으로는 개설 초기 글이 내부 링크를 거의 받지 못해서,
# 카테고리 안팎을 섞어 서로 주고받도록 표로 정했다.
RELATED_POSTS: dict[str, list[str]] = {
    "break-even-fixed-cost": ["menu-cost-pricing", "delivery-fee-margin", "labor-cost-calc"],
    "business-registration-30days": ["card-cash-receipt", "commercial-lease-checklist", "tax-calendar"],
    "card-cash-receipt": ["business-registration-30days", "vat-income-tax-receipts", "local-card-fee-subsidy"],
    "closure-and-restart": ["commercial-lease-checklist", "social-safety-net-three", "local-subsidy-search"],
    "commercial-lease-checklist": ["business-registration-30days", "closure-and-restart", "vat-income-tax-receipts"],
    "coupon-repeat-visit": ["naver-place-review", "daangn-biz-profile-guide", "reservation-noshow-deposit"],
    "daangn-biz-profile-guide": ["naver-place-review", "coupon-repeat-visit", "instagram-reels-store-marketing"],
    "delivery-fee-margin": ["menu-cost-pricing", "break-even-fixed-cost", "coupon-repeat-visit"],
    "hiring-subsidy": ["labor-cost-calc", "social-safety-net-three", "minimum-wage-2027-guide"],
    "holiday-part-time-pay-calc": ["labor-cost-calc", "minimum-wage-2027-guide", "reservation-noshow-deposit"],
    "hygiene-grade": ["naver-place-review", "business-registration-30days", "coupon-repeat-visit"],
    "instagram-reels-store-marketing": ["naver-place-review", "daangn-biz-profile-guide", "coupon-repeat-visit"],
    "labor-cost-calc": ["minimum-wage-2027-guide", "social-safety-net-three", "hiring-subsidy"],
    "local-card-fee-subsidy": ["local-subsidy-search", "card-cash-receipt", "policy-fund-five-checks"],
    "local-subsidy-search": ["policy-fund-five-checks", "local-card-fee-subsidy", "sbiz-voucher-250k-guide"],
    "menu-cost-pricing": ["break-even-fixed-cost", "delivery-fee-margin", "online-shopping-mall-live-commerce"],
    "minimum-wage-2027-guide": ["labor-cost-calc", "hiring-subsidy", "social-safety-net-three"],
    "naver-place-review": ["hygiene-grade", "coupon-repeat-visit", "reservation-noshow-deposit"],
    "online-shopping-mall-live-commerce": ["product-page-production-6th", "policy-fund-five-checks", "menu-cost-pricing"],
    "policy-fund-five-checks": ["local-subsidy-search", "sbiz-voucher-250k-guide", "product-page-production-6th"],
    "product-page-production-6th": ["online-shopping-mall-live-commerce", "menu-cost-pricing", "policy-fund-five-checks"],
    "reservation-noshow-deposit": ["naver-place-review", "coupon-repeat-visit", "card-cash-receipt"],
    "sbiz-voucher-250k-guide": ["policy-fund-five-checks", "local-subsidy-search", "year-end-closing-dec31"],
    "simplified-vs-general-vat": ["business-registration-30days", "tax-calendar", "vat-2nd-period-credit"],
    "social-safety-net-three": ["labor-cost-calc", "hiring-subsidy", "closure-and-restart"],
    "tax-calendar": ["vat-income-tax-receipts", "vat-2nd-period-credit", "simplified-vs-general-vat"],
    "vat-2nd-period-credit": ["tax-calendar", "vat-income-tax-receipts", "year-end-closing-dec31"],
    "vat-income-tax-receipts": ["tax-calendar", "vat-2nd-period-credit", "simplified-vs-general-vat"],
    "year-end-closing-dec31": ["vat-2nd-period-credit", "vat-income-tax-receipts", "tax-calendar"],
    "year-end-settlement-employer-guide": ["labor-cost-calc", "holiday-part-time-pay-calc", "tax-calendar"],
    "year-end-customer-text-ad-rules": ["coupon-repeat-visit", "reservation-noshow-deposit", "naver-place-review"],
}


def add_contextual_links(md: str, post: dict, posts: list[dict], limit: int = 3) -> str:
    """본문에서 다른 글의 고유 표현이 처음 나오는 자리에 내부 링크를 넣는다.

    링크는 INTERNAL_LINKS 의 (본문 속 표현, 글 slug) 목록으로 정한다.
    글당 최대 limit개, 대상 글당 1회만 연결하고 제목·표·콜아웃·기존 링크는 건드리지 않는다.
    """
    lines = md.split("\n")
    used_targets: set[str] = set()
    used_phrases: list[str] = []

    for phrase, slug in INTERNAL_LINKS.get(post["slug"], []):
        if len(used_targets) >= limit:
            break
        if slug == post["slug"] or slug not in {p["slug"] for p in posts}:
            continue
        if slug in used_targets or any(phrase in used for used in used_phrases):
            continue
        link = f"[{phrase}]({rel_link(post_url({'slug': slug}), '../')})"
        for i, line in enumerate(lines):
            if not _linkable(line) or phrase not in line:
                continue
            idx = line.find(phrase)
            before = line[max(0, idx - 2): idx]
            after = line[idx + len(phrase): idx + len(phrase) + 2]
            if "**" in before or "**" in after:
                continue
            lines[i] = line[:idx] + link + line[idx + len(phrase):]
            used_targets.add(slug)
            used_phrases.append(phrase)
            break
    return "\n".join(lines)


def load_pages() -> dict[str, dict]:
    pages = {}
    for path in sorted(PAGES_DIR.glob("*.md")):
        meta, body = read_front_matter(path)
        body_html, _ = render_markdown(body)
        pages[path.stem] = {
            "key": path.stem,
            "title": meta.get("title", path.stem),
            "desc": meta.get("description", ""),
            "updated": meta.get("updated", BUILD_DATE),
            "body_html": body_html,
        }
    return pages


# ---------------------------------------------------------------- HTML 조각
def kr_date(value: str) -> str:
    try:
        y, m, d = value.split("-")
        return f"{int(y)}년 {int(m)}월 {int(d)}일"
    except ValueError:
        return value


def rfc822(value: str) -> str:
    try:
        stamp = datetime.strptime(value, "%Y-%m-%d").replace(tzinfo=timezone(timedelta(hours=9)))
    except ValueError:
        stamp = datetime.now(timezone(timedelta(hours=9)))
    return stamp.strftime("%a, %d %b %Y %H:%M:%S +0900")


def post_url(post: dict, absolute: bool = False) -> str:
    path = f"/posts/{post['slug']}.html"
    return f"{SITE_URL}{path}" if absolute else path


def cat_url(slug: str, absolute: bool = False) -> str:
    path = f"/category/{slug}.html"
    return f"{SITE_URL}{path}" if absolute else path


def rel_link(path: str, rel: str) -> str:
    """사이트 내부 경로를 페이지 깊이에 맞는 상대 경로로 바꾼다.

    GitHub Pages 저장소 하위 경로(/sajang-note/)에서도 동작하도록
    앞에 '/'를 붙이지 않는다. rel은 루트 페이지에서 "", 하위에서 "../".
    """
    if path.startswith(("http://", "https://", "mailto:", "#")):
        return path
    if path == "/":
        return f"{rel}index.html"
    return rel + path.lstrip("/")


def header_html(rel: str, active: str) -> str:
    items = []
    for slug, cat in CATEGORIES.items():
        current = ' aria-current="page"' if active == slug else ""
        items.append(
            f'<a href="{rel_link(cat_url(slug), rel)}"{current}>{esc(cat["name"])}</a>'
        )
    about_current = ' aria-current="page"' if active == "about" else ""
    items.append(f'<a href="{rel_link("/about.html", rel)}"{about_current}>소개</a>')
    return f"""
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="{rel_link('/', rel)}">{esc(SITE_NAME)}<span class="dot">.</span></a>
    <nav class="site-nav" aria-label="주요 메뉴">
      {''.join(items)}
    </nav>
  </div>
</header>"""


def footer_html(rel: str) -> str:
    return f"""
<footer class="site-footer">
  <div class="wrap">
    <div class="footer-top">
      <div class="footer-brand">
        <a class="brand" href="{rel_link('/', rel)}">{esc(SITE_NAME)}<span class="dot">.</span></a>
        <p>{esc(SITE_DESC)}</p>
      </div>
      <ul class="footer-links">
        <li><a href="{rel_link('/about.html', rel)}">블로그 소개</a></li>
        <li><a href="{rel_link('/contact.html', rel)}">문의</a></li>
        <li><a href="{rel_link('/privacy.html', rel)}">개인정보처리방침</a></li>
        <li><a href="{rel_link('/terms.html', rel)}">이용약관</a></li>
        <li><a href="{rel_link('/feed.xml', rel)}">RSS</a></li>
      </ul>
    </div>
    <div class="footer-bottom">
      <p>© 2026 {esc(SITE_NAME)} ({esc(SITE_NAME_EN)}). All rights reserved.</p>
      <p>본 블로그의 글은 일반적인 정보 제공을 목적으로 하며 법률·세무·금융 자문이 아닙니다. 제도와 기준은 바뀔 수 있으므로 신청·신고 전 공고문과 담당 기관의 안내를 확인하세요.</p>
      <p>이 블로그는 Google AdSense 등 제3자 광고를 게재할 수 있으며, 광고 수익은 운영에 사용됩니다.</p>
    </div>
  </div>
</footer>"""


def club_footer_cta() -> str:
    """글 본문 하단(본문과 글 하단 안내 사이)에 들어가는 '사장님 AI 실험실' 배너.

    플로팅·스티키·팝업이 아닌 본문 흐름 안의 정적 블록이다.
    build_post()에서만 호출하므로 홈·카테고리·페이지·미니앱에는 들어가지 않는다.
    """
    return f"""
        <aside class="club-footer-cta" aria-label="사장님 AI 실험실 · 카카오톡 오픈채팅 안내">
          <p class="club-footer-cta__eyebrow">사장님 무료 실전방 · 사장님 AI 실험실</p>
          <p class="club-footer-cta__title">혼자 고민하지 말고, 현역 사장님들이랑 바로 물어보세요</p>
          <p class="club-footer-cta__body">일원동 돈까스집 5년째 사장이 직접 만든 무료 도구 3종과 매장 운영 팁을 나눕니다. (강의·광고 X)</p>
          <div class="club-footer-cta__actions">
            <a class="club-footer-cta__btn club-footer-cta__btn--primary" href="{KAKAO_OPENCHAT_URL}" target="_blank" rel="noopener">카카오톡 오픈채팅 입장하기</a>
            <a class="club-footer-cta__btn club-footer-cta__btn--ghost" href="{CLUB_URL}" target="_blank" rel="noopener">무료 도구·실험실 보기</a>
          </div>
          <p class="club-footer-cta__note">카카오톡 오픈채팅 방 이름 · 자영업사장님을 위한 AI응용</p>
        </aside>"""


def document(
    *,
    title: str,
    description: str,
    body: str,
    rel: str,
    canonical: str,
    active: str = "",
    og_type: str = "website",
    og_image: str | None = None,
    jsonld: dict | list | None = None,
    extra_head: str = "",
    published: str | None = None,
    modified: str | None = None,
    robots: str = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    image_alt: str = "",
) -> str:
    image = og_image or (f"{SITE_URL}/assets/og/default.png" if (OG_DIR / "default.png").exists() else "")
    og_image_tags = ""
    if image:
        alt = image_alt or f"{SITE_NAME} — {SITE_TAGLINE}"
        og_image_tags = f"""
  <meta property="og:image" content="{attr(image)}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{attr(alt)}">
  <meta name="twitter:image" content="{attr(image)}">
  <meta name="twitter:image:alt" content="{attr(alt)}">"""
    article_meta = ""
    if og_type == "article":
        article_meta = f"""
  <meta property="article:published_time" content="{attr(published or BUILD_DATE)}">
  <meta property="article:modified_time" content="{attr(modified or published or BUILD_DATE)}">
  <meta property="article:section" content="{attr(CATEGORIES[active]['name'] if active in CATEGORIES else '')}">"""
    ld = ""
    if jsonld:
        payload = json.dumps(jsonld, ensure_ascii=False, indent=2)
        ld = f'\n  <script type="application/ld+json">\n{payload}\n  </script>'
    full_title = title if title == SITE_NAME or title.startswith(SITE_NAME) else f"{title} | {SITE_NAME}"
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(full_title)}</title>
  <meta name="description" content="{attr(description)}">
  <link rel="canonical" href="{attr(canonical)}">
  <meta name="robots" content="{attr(robots)}">
  <meta name="author" content="{attr(AUTHOR)}">
  <meta name="google-adsense-account" content="{ADSENSE_CLIENT}">
  <meta name="theme-color" content="#1f5c43">
  <meta property="og:site_name" content="{attr(SITE_NAME)}">
  <meta property="og:locale" content="{LOCALE}">
  <meta property="og:type" content="{attr(og_type)}">
  <meta property="og:title" content="{attr(title)}">
  <meta property="og:description" content="{attr(description)}">
  <meta property="og:url" content="{attr(canonical)}">{og_image_tags}{article_meta}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{attr(title)}">
  <meta name="twitter:description" content="{attr(description)}">
  <link rel="icon" href="{rel_link('/assets/favicon.svg', rel)}?v={ASSET_V}" type="image/svg+xml">
  <link rel="stylesheet" href="{rel_link('/assets/style.css', rel)}?v={ASSET_V}">
  <link rel="alternate" type="application/rss+xml" title="{attr(SITE_NAME)} RSS" href="{rel_link('/feed.xml', rel)}">
  <link rel="sitemap" type="application/xml" href="{rel_link('/sitemap.xml', rel)}">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={ADSENSE_CLIENT}" crossorigin="anonymous"></script>{extra_head}{ld}
</head>
<body>
  <a class="skip-link" href="#main">본문으로 건너뛰기</a>
  {header_html(rel, active)}
  <main id="main">
{body}
  </main>
  {footer_html(rel)}
</body>
</html>
"""


def org_node() -> dict:
    """사이트 공통 Organization 노드."""
    node = {
        "@type": "Organization",
        "@id": ORG_ID,
        "name": SITE_NAME,
        "alternateName": SITE_NAME_EN,
        "url": f"{SITE_URL}/",
        "description": SITE_DESC,
    }
    if (OG_DIR / "logo.png").exists():
        node["logo"] = {
            "@type": "ImageObject",
            "url": f"{SITE_URL}/assets/og/logo.png",
            "width": 512,
            "height": 512,
        }
    if (ASSETS_DIR / "favicon.svg").exists():
        node["image"] = f"{SITE_URL}/assets/favicon.svg"
    return node


def website_node() -> dict:
    return {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        "url": f"{SITE_URL}/",
        "name": SITE_NAME,
        "alternateName": SITE_NAME_EN,
        "description": SITE_DESC,
        "inLanguage": "ko",
        "publisher": {"@id": ORG_ID},
    }


def breadcrumb_node(items: list[tuple[str, str]]) -> dict:
    """items: (이름, 절대 URL) 목록. 홈부터 순서대로."""
    return {
        "@type": "BreadcrumbList",
        "@id": items[-1][1] + "#breadcrumb",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name, "item": url}
            for i, (name, url) in enumerate(items)
        ],
    }


def graph(*nodes: dict) -> dict:
    return {"@context": "https://schema.org", "@graph": [n for n in nodes if n]}


def category_tag(post: dict, rel: str) -> str:
    cat = CATEGORIES[post["category"]]
    return f'<a class="cat-tag" href="{rel_link(cat_url(post["category"]), rel)}">{esc(cat["name"])}</a>'


def post_list_html(posts: list[dict], rel: str) -> str:
    items = []
    for post in posts:
        items.append(
            f"""      <li>
        <a class="post-item" href="{rel_link(post_url(post), rel)}">
          <div class="post-meta">{category_tag(post, rel)}<time datetime="{attr(post['date'])}">{kr_date(post['date'])}</time><span>·</span><span>약 {post['minutes']}분</span></div>
          <h3 class="post-title">{esc(post['title'])}</h3>
          <p class="post-desc">{esc(post['description'])}</p>
        </a>
      </li>"""
        )
    return '<ul class="post-list">\n' + "\n".join(items) + "\n    </ul>"


# ---------------------------------------------------------------- 페이지 생성
def build_index(posts: list[dict]) -> str:
    latest = posts[:6]
    cat_cards = []
    for slug, cat in CATEGORIES.items():
        count = sum(1 for p in posts if p["category"] == slug)
        count_text = f"글 {count}편" if count else "준비 중"
        cat_cards.append(
            f'<a class="cat-card" href="{rel_link(cat_url(slug), "")}"><strong>{esc(cat["name"])}</strong>'
            f"<span>{esc(cat['desc'])} · {count_text}</span></a>"
        )
    ld = graph(
        org_node(),
        website_node(),
        {
            "@type": "Blog",
            "@id": BLOG_ID,
            "name": SITE_NAME,
            "alternateName": SITE_NAME_EN,
            "url": f"{SITE_URL}/",
            "description": SITE_DESC,
            "inLanguage": "ko",
            "isPartOf": {"@id": WEBSITE_ID},
            "publisher": {"@id": ORG_ID},
            "blogPost": [
                {
                    "@type": "BlogPosting",
                    "@id": post_url(p, True) + "#article",
                    "headline": p["title"],
                    "url": post_url(p, True),
                    "datePublished": p["date"],
                    "dateModified": p["updated"],
                    "description": p["description"],
                    "image": f"{SITE_URL}/assets/og/{p['og_image'].name}",
                }
                for p in posts
            ],
        },
    )
    body = f"""
    <section class="hero">
      <div class="wrap">
        <p class="eyebrow">{esc(SITE_NAME_EN)} · 실전 가이드</p>
        <h1>가게 운영에 필요한 제도와 숫자를,<br>현장에서 쓸 수 있게 정리합니다.</h1>
        <p class="lead">
          지원금 공고문은 길고, 세무 용어는 낯설고, 매장 숫자는 어디서부터 봐야 할지 모르겠습니다.
          {esc(SITE_NAME)}은 소상공인·자영업자가 실제로 판단하고 신청할 수 있도록
          자격요건, 서류, 비용 구조를 순서대로 풀어 씁니다.
        </p>
        <div class="hero-chips">
          <a class="chip" href="{rel_link(cat_url('support'), '')}">정책자금 신청 점검</a>
          <a class="chip" href="{rel_link(cat_url('tax'), '')}">증빙·절세 관리</a>
          <a class="chip" href="{rel_link(cat_url('operations'), '')}">손익분기점 계산</a>
          <a class="chip" href="{rel_link(cat_url('marketing'), '')}">배달 수수료 구조</a>
        </div>
      </div>
    </section>

    <section aria-label="사장님 AI 실험실" style="padding:18px 0 0">
      <div class="wrap">
        <a href="club/" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#eef4ef;border:1px solid #cfe0d5;border-radius:12px;padding:14px 18px;text-decoration:none;color:#143d2d">
          <span style="flex:0 0 auto;display:inline-flex;align-items:center;background:#1f5c43;color:#fff;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;letter-spacing:-.01em">NEW · 무료 실전방</span>
          <span style="flex:1 1 320px;font-size:15px;line-height:1.55;letter-spacing:-.01em"><strong style="font-weight:700">사장님 AI 실험실</strong> — AI로 직원 없이 가게·부업을 굴리는 50대 현역 사장님들의 무료 실전방. 무료 도구 3종과 매장 앱 월 구독(월 1.49만~) 안내 보기 <span style="color:#1f5c43;font-weight:700">→</span></span>
        </a>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="section-head">
          <h2>최근 글</h2>
          <a class="more" href="#categories">카테고리 전체 보기</a>
        </div>
        {post_list_html(latest, '')}
      </div>
    </section>

    <section class="section" id="categories">
      <div class="wrap">
        <div class="section-head">
          <h2>주제별로 찾기</h2>
        </div>
        <div class="cat-grid">
          {''.join(cat_cards)}
        </div>
      </div>
    </section>

    <section class="section" id="all-posts">
      <div class="wrap">
        <div class="section-head">
          <h2>전체 글</h2>
          <span style="color:var(--ink-soft);font-size:14px">총 {len(posts)}편</span>
        </div>
        {post_list_html(posts, '')}
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div style="max-width:720px">
          <h2 style="font-size:20px;letter-spacing:-0.03em;margin:0 0 10px">이렇게 씁니다</h2>
          <p style="margin:0 0 12px;color:var(--ink-soft);font-size:16px">
            모든 글은 공고문·국세청 안내·공공기관 자료를 먼저 확인하고, 확인한 날짜와 기준을 밝혀 씁니다.
            제도는 바뀌므로 글에 적힌 숫자는 신청 시점의 공고문과 대조하시길 권합니다.
            광고와 본문은 구분해 표시하며, 광고주가 내용을 정하지 않습니다.
          </p>
          <p style="margin:0;font-size:15px"><a href="about.html">편집 원칙과 블로그 소개 보기 →</a></p>
        </div>
      </div>
    </section>"""
    return document(
        title=HOME_TITLE,
        description=HOME_DESC,
        body=body,
        rel="",
        canonical=f"{SITE_URL}/",
        jsonld=ld,
    )


def build_post(post: dict, posts: list[dict]) -> str:
    rel = "../"
    cat = CATEGORIES[post["category"]]
    toc_html = ""
    if len(post["toc"]) >= 2:
        toc_items = "".join(
            f'<li class="toc-sub"><a href="#{hid}">{esc(text)}</a></li>'
            if level == 3
            else f'<li><a href="#{hid}">{esc(text)}</a></li>'
            for level, text, hid in post["toc"]
        )
        toc_html = f"""
      <nav class="toc" aria-label="글 목차">
        <p class="toc-title">목차</p>
        <ul>{toc_items}</ul>
      </nav>"""

    by_slug = {p["slug"]: p for p in posts}
    related = [
        by_slug[s] for s in RELATED_POSTS.get(post["slug"], [])
        if s in by_slug and s != post["slug"]
    ][:3]
    if not related:
        related = [p for p in posts if p["category"] == post["category"] and p["slug"] != post["slug"]][:2]
        for p in posts:
            if len(related) >= 3:
                break
            if p["slug"] != post["slug"] and p not in related:
                related.append(p)
    related_html = ""
    if related:
        rows = "".join(
            f'<li><a href="{rel_link(post_url(p), rel)}">{esc(p["title"])}'
            f'<span class="meta">{esc(CATEGORIES[p["category"]]["name"])} · {kr_date(p["date"])}</span></a></li>'
            for p in related
        )
        related_html = f"""
      <section class="related">
        <h2>함께 읽으면 좋은 글</h2>
        <ul class="related-list">{rows}</ul>
      </section>"""

    tags = "".join(f'<span class="tag">#{esc(k)}</span>' for k in post["keywords"])
    tags_html = f'<div class="tags">{tags}</div>' if tags else ""

    sources_html = ""
    if post.get("sources"):
        src_rows = "".join(
            f'<li><a href="{attr(url)}" target="_blank" rel="noopener">{esc(name)}</a></li>'
            for name, url in post["sources"]
        )
        sources_html = f"""
      <section class="sources">
        <h2>글에서 확인한 자료</h2>
        <ul>{src_rows}</ul>
        <p>각 기관의 공식 홈페이지입니다. 제도와 기준은 해마다 바뀌므로 신청·신고 전에 최신 공고와 안내를 다시 확인하세요.</p>
      </section>"""

    image_url = f"{SITE_URL}/assets/og/{post['og_image'].name}" if post["og_image"] else ""
    cover_rel = f"../assets/og/{post['og_image'].name}" if post["og_image"] else ""
    cover_html = ""
    if cover_rel:
        cover_html = (
            f'\n        <figure class="article-cover">\n'
            f'          <img src="{cover_rel}" alt="{attr(post["title"])} 표지 이미지" '
            f'width="1200" height="630" decoding="async">\n        </figure>'
        )

    ld = {
        "@type": "Article",
        "@id": post_url(post, True) + "#article",
        "headline": post["title"],
        "description": post["description"],
        "datePublished": post["date"],
        "dateModified": post["updated"],
        "inLanguage": "ko",
        "articleSection": cat["name"],
        "keywords": ", ".join(post["keywords"]),
        "author": {"@type": "Organization", "@id": ORG_ID, "name": AUTHOR, "url": f"{SITE_URL}/about.html"},
        "publisher": {"@id": ORG_ID},
        "isPartOf": {"@id": BLOG_ID},
        "mainEntityOfPage": {"@type": "WebPage", "@id": post_url(post, True)},
        "url": post_url(post, True),
        "timeRequired": f"PT{post['minutes']}M",
        "isAccessibleForFree": True,
    }
    if post.get("sources"):
        ld["citation"] = [url for _, url in post["sources"]]
    if image_url:
        ld["image"] = {
            "@type": "ImageObject",
            "url": image_url,
            "width": 1200,
            "height": 630,
        }
    breadcrumb = breadcrumb_node(
        [
            ("홈", f"{SITE_URL}/"),
            (cat["name"], cat_url(post["category"], True)),
            (post["title"], post_url(post, True)),
        ]
    )

    body = f"""
    <div class="wrap">
      <article class="article-wrap">
        <nav class="breadcrumb" aria-label="위치">
          <a href="{rel_link('/', rel)}">홈</a><span class="sep">›</span>
          <a href="{rel_link(cat_url(post['category']), rel)}">{esc(cat['name'])}</a><span class="sep crumb-sep-last">›</span>
          <span class="crumb-current">{esc(post['title'])}</span>
        </nav>
        <header class="article-header">
          <h1>{esc(post['title'])}</h1>
          <div class="article-meta">
            {category_tag(post, rel)}
            <time datetime="{attr(post['date'])}">{kr_date(post['date'])}</time>
            <span class="sep">·</span>
            <span>약 {post['minutes']}분 분량</span>
            <span class="sep sep-author">·</span>
            <span class="meta-author">{esc(AUTHOR)}</span>
          </div>
          <p class="article-lead">{esc(post['description'])}</p>
        </header>{cover_html}
        {toc_html}
        <div class="prose">
          <!-- 광고 영역(승인 후): 목차 아래에 애드센스 광고 단위를 넣으면 됩니다. -->
{post['body_html']}
        </div>{club_footer_cta()}
        <footer class="article-foot">
          <p>이 글은 {kr_date(post['date'])} 기준으로 작성했습니다. 이후 제도나 기준이 바뀌었다면
          댓글 대신 <a href="{rel_link('/contact.html', rel)}">문의 페이지</a>로 알려주세요. 확인 후 본문을 수정하고 수정일을 남깁니다.</p>
          {tags_html}
          <p class="disclaimer">본 글은 일반적인 정보 제공을 목적으로 하며, 개별 사업장의 상황에 대한 법률·세무·금융 자문이 아닙니다.
          지원사업과 세법은 해마다 바뀌므로 신청·신고 전 공고문, 국세청 안내, 담당 기관에 최종 확인하시기 바랍니다.</p>
        </footer>
        {sources_html}
        {related_html}
      </article>
    </div>"""
    return document(
        title=post["title"],
        description=post["description"],
        body=body,
        rel=rel,
        canonical=post_url(post, True),
        active=post["category"],
        og_type="article",
        og_image=image_url or None,
        image_alt=f"{post['title']} 표지 이미지",
        jsonld=graph(org_node(), ld, breadcrumb),
        published=post["date"],
        modified=post["updated"],
    )


def build_category(slug: str, posts: list[dict]) -> str:
    cat = CATEGORIES[slug]
    cat_posts = [p for p in posts if p["category"] == slug]
    if cat_posts:
        listing = post_list_html(cat_posts, "../")
    else:
        listing = (
            '<p class="empty-note">이 주제의 첫 글을 준비하고 있습니다. '
            "그동안 다른 주제의 글을 읽어보시거나, 다뤄주었으면 하는 내용을 문의 페이지로 보내주세요.</p>"
        )
    other = "".join(
        f'<a class="chip" href="{other_slug}.html">{esc(other_cat["name"])}</a>'
        for other_slug, other_cat in CATEGORIES.items()
        if other_slug != slug
    )
    body = f"""
    <div class="wrap">
      <header class="cat-hero">
        <p class="eyebrow">카테고리</p>
        <h1>{esc(cat['name'])}</h1>
        <p>{esc(cat['desc'])}</p>
      </header>
      <div class="cat-posts">
        {listing}
        <div class="hero-chips" style="margin-top:34px">{other}</div>
      </div>
    </div>"""
    return document(
        title=cat["name"],
        description=cat["seo_desc"],
        body=body,
        rel="../",
        canonical=cat_url(slug, True),
        active=slug,
        image_alt=f"{cat['name']} 카테고리 — {SITE_NAME}",
        jsonld=graph(
            org_node(),
            breadcrumb_node([("홈", f"{SITE_URL}/"), (cat["name"], cat_url(slug, True))]),
            {
                "@type": "CollectionPage",
                "@id": cat_url(slug, True) + "#collection",
                "name": cat["name"],
                "description": cat["seo_desc"],
                "url": cat_url(slug, True),
                "isPartOf": {"@id": BLOG_ID},
                "inLanguage": "ko",
                "mainEntity": {
                    "@type": "ItemList",
                    "numberOfItems": len(cat_posts),
                    "itemListElement": [
                        {
                            "@type": "ListItem",
                            "position": i + 1,
                            "url": post_url(p, True),
                            "name": p["title"],
                        }
                        for i, p in enumerate(cat_posts)
                    ],
                },
                "publisher": {"@id": ORG_ID},
            },
        ),
    )


def build_page(page: dict) -> str:
    body = f"""
    <div class="wrap">
      <article class="page-wrap">
        <header>
          <h1>{esc(page['title'])}</h1>
          <p class="page-desc">{esc(page['desc'])}</p>
        </header>
        <div class="prose page-body">
{page['body_html']}
        </div>
      </article>
    </div>"""
    return document(
        title=page["title"],
        description=page["desc"] or SITE_DESC,
        body=body,
        rel="",
        canonical=f"{SITE_URL}/{page['key']}.html",
        active="about" if page["key"] == "about" else "",
        jsonld=graph(
            org_node(),
            breadcrumb_node([("홈", f"{SITE_URL}/"), (page["title"], f"{SITE_URL}/{page['key']}.html")]),
            {
                "@type": "WebPage",
                "@id": f"{SITE_URL}/{page['key']}.html",
                "name": page["title"],
                "description": page["desc"] or SITE_DESC,
                "url": f"{SITE_URL}/{page['key']}.html",
                "isPartOf": {"@id": BLOG_ID},
                "inLanguage": "ko",
                "dateModified": page["updated"],
                "publisher": {"@id": ORG_ID},
            },
        ),
    )


def build_404() -> str:
    body = """
    <div class="wrap">
      <div class="page-wrap" style="text-align:center;padding-top:90px">
        <p class="eyebrow">404</p>
        <h1>페이지를 찾을 수 없습니다</h1>
        <p style="color:var(--ink-soft)">주소가 바뀌었거나 글이 이동했을 수 있습니다.</p>
        <p style="margin-top:26px"><a class="chip" href="index.html">홈으로 돌아가기</a></p>
      </div>
    </div>"""
    return document(
        title="페이지를 찾을 수 없습니다",
        description="요청한 페이지를 찾을 수 없습니다. 주소가 바뀌었거나 글이 이동했을 수 있습니다. 홈에서 전체 글 목록을 확인하세요.",
        body=body,
        rel="",
        canonical=f"{SITE_URL}/404.html",
        robots="noindex, follow",
    )


def build_sitemap(posts: list[dict], pages: dict[str, dict]) -> str:
    # 홈·카테고리 lastmod 는 해당 영역의 최신 글 수정일로 둔다(재빌드만으로 날짜가 바뀌지 않게)
    newest = max((p["updated"] for p in posts), default=BUILD_DATE)
    urls = [
        (f"{SITE_URL}/", newest, "1.0", "daily"),
    ]
    for slug in CATEGORIES:
        cat_newest = max((p["updated"] for p in posts if p["category"] == slug), default=newest)
        urls.append((cat_url(slug, True), cat_newest, "0.7", "weekly"))
    for page in pages.values():
        urls.append((f"{SITE_URL}/{page['key']}.html", page["updated"], "0.5", "yearly"))
    urls.append((f"{SITE_URL}/club/", "2027-01-02", "0.8", "weekly"))
    for post in posts:
        urls.append((post_url(post, True), post["updated"], "0.9", "monthly"))
    rows = "\n".join(
        f"  <url>\n    <loc>{esc(loc)}</loc>\n    <lastmod>{mod}</lastmod>\n"
        f"    <changefreq>{freq}</changefreq>\n    <priority>{prio}</priority>\n  </url>"
        for loc, mod, prio, freq in urls
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{rows}\n</urlset>\n"
    )


def build_feed(posts: list[dict]) -> str:
    items = []
    for post in posts[:20]:
        items.append(
            f"""    <item>
      <title>{esc(post['title'])}</title>
      <link>{esc(post_url(post, True))}</link>
      <guid isPermaLink="true">{esc(post_url(post, True))}</guid>
      <pubDate>{rfc822(post['date'])}</pubDate>
      <category>{esc(CATEGORIES[post['category']]['name'])}</category>
      <description>{esc(post['description'])}</description>
    </item>"""
        )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{esc(SITE_NAME)}</title>
    <link>{esc(SITE_URL)}/</link>
    <description>{esc(SITE_DESC)}</description>
    <language>ko</language>
    <lastBuildDate>{rfc822(BUILD_DATE)}</lastBuildDate>
    <atom:link href="{esc(SITE_URL)}/feed.xml" rel="self" type="application/rss+xml"/>
{chr(10).join(items)}
  </channel>
</rss>
"""


# ---------------------------------------------------------------- 실행
def write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def main() -> None:
    posts = load_posts()
    pages = load_pages()

    # 글 본문에 다른 글로 이어지는 문맥 내부 링크를 넣고 다시 렌더링한다.
    for post in posts:
        linked = add_contextual_links(post["body"], post, posts)
        if linked != post["body"]:
            post["body_html"], _ = render_markdown(linked)

    write(ROOT / "index.html", build_index(posts))
    for post in posts:
        write(POSTS_DIR / f"{post['slug']}.html", build_post(post, posts))
    for slug in CATEGORIES:
        write(ROOT / "category" / f"{slug}.html", build_category(slug, posts))
    for page in pages.values():
        write(ROOT / f"{page['key']}.html", build_page(page))
    write(ROOT / "404.html", build_404())

    write(ROOT / "sitemap.xml", build_sitemap(posts, pages))
    write(ROOT / "feed.xml", build_feed(posts))
    write(ROOT / ".nojekyll", "")

    robots = f"""User-agent: *
Allow: /

Sitemap: {SITE_URL}/sitemap.xml
"""
    write(ROOT / "robots.txt", robots)

    ads = """google.com, pub-6891615433883476, DIRECT, f08c47fec0942fa0
"""
    write(ROOT / "ads.txt", ads)

    # assets 는 그대로 배포되므로 복사할 필요 없음. 상태만 확인.
    missing = [p["slug"] for p in posts if not p["og_image"]]
    print(f"빌드 완료: 글 {len(posts)}편, 페이지 {len(pages)}개")
    for post in sorted(posts, key=lambda p: p["date"]):
        print(
            f"  - [{CATEGORIES[post['category']]['short']}] {post['title']} "
            f"({post['chars']:,}자, 약 {post['minutes']}분) → posts/{post['slug']}.html"
        )
    short = [p["slug"] for p in posts if p["chars"] < 1800]
    if short:
        print(f"  ! 1,800자 미만: {', '.join(short)}")
    if missing:
        print(f"  · OG 이미지 없음(기본 이미지 사용): {', '.join(missing)}")


if __name__ == "__main__":
    main()
