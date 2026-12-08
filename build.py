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
AUTHOR = "사장팁"
LOCALE = "ko_KR"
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
    },
    "tax": {
        "name": "세무·절세",
        "short": "세무",
        "desc": "부가가치세·종합소득세 신고와 증빙 관리, 놓치기 쉬운 절세 항목을 다룹니다.",
    },
    "operations": {
        "name": "창업·매장운영",
        "short": "매장운영",
        "desc": "손익분기점, 원가·인건비·임차료 관리처럼 매장의 숫자를 다루는 방법을 정리합니다.",
    },
    "marketing": {
        "name": "마케팅·배달",
        "short": "마케팅",
        "desc": "배달앱 수수료 구조, 온라인 노출, 단골을 만드는 홍보를 실전 관점에서 다룹니다.",
    },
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
) -> str:
    image = og_image or (f"{SITE_URL}/assets/og/default.png" if (OG_DIR / "default.png").exists() else "")
    og_image_tags = ""
    if image:
        og_image_tags = f"""
  <meta property="og:image" content="{attr(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:image" content="{attr(image)}">"""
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
    full_title = title if title == SITE_NAME else f"{title} | {SITE_NAME}"
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(full_title)}</title>
  <meta name="description" content="{attr(description)}">
  <link rel="canonical" href="{attr(canonical)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="{attr(AUTHOR)}">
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
  <link rel="sitemap" type="application/xml" href="{rel_link('/sitemap.xml', rel)}">{extra_head}{ld}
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
    ld = {
        "@context": "https://schema.org",
        "@type": "Blog",
        "name": SITE_NAME,
        "alternateName": SITE_NAME_EN,
        "url": f"{SITE_URL}/",
        "description": SITE_DESC,
        "inLanguage": "ko",
        "publisher": {"@type": "Organization", "name": SITE_NAME},
        "blogPost": [
            {
                "@type": "BlogPosting",
                "headline": p["title"],
                "url": post_url(p, True),
                "datePublished": p["date"],
                "description": p["description"],
            }
            for p in latest
        ],
    }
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
        title=SITE_NAME,
        description=SITE_DESC,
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

    related = [p for p in posts if p["category"] == post["category"] and p["slug"] != post["slug"]][:2]
    if len(related) < 2:
        for p in posts:
            if p["slug"] != post["slug"] and p not in related:
                related.append(p)
            if len(related) >= 2:
                break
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

    image = str(post["og_image"]) if post["og_image"] else None
    image_url = f"{SITE_URL}/assets/og/{post['og_image'].name}" if post["og_image"] else ""

    ld = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": post["title"],
        "description": post["description"],
        "datePublished": post["date"],
        "dateModified": post["updated"],
        "inLanguage": "ko",
        "articleSection": cat["name"],
        "keywords": post["keywords"],
        "author": {"@type": "Organization", "name": AUTHOR},
        "publisher": {"@type": "Organization", "name": SITE_NAME},
        "mainEntityOfPage": {"@type": "WebPage", "@id": post_url(post, True)},
        "url": post_url(post, True),
    }
    if image_url:
        ld["image"] = image_url
    breadcrumb = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "홈", "item": f"{SITE_URL}/"},
            {"@type": "ListItem", "position": 2, "name": cat["name"], "item": cat_url(post["category"], True)},
            {"@type": "ListItem", "position": 3, "name": post["title"], "item": post_url(post, True)},
        ],
    }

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
        </header>
        {toc_html}
        <div class="prose">
          <!-- 광고 영역(승인 후): 목차 아래에 애드센스 광고 단위를 넣으면 됩니다. -->
{post['body_html']}
        </div>
        <footer class="article-foot">
          <p>이 글은 {kr_date(post['date'])} 기준으로 작성했습니다. 이후 제도나 기준이 바뀌었다면
          댓글 대신 <a href="{rel_link('/contact.html', rel)}">문의 페이지</a>로 알려주세요. 확인 후 본문을 수정하고 수정일을 남깁니다.</p>
          {tags_html}
          <p class="disclaimer">본 글은 일반적인 정보 제공을 목적으로 하며, 개별 사업장의 상황에 대한 법률·세무·금융 자문이 아닙니다.
          지원사업과 세법은 해마다 바뀌므로 신청·신고 전 공고문, 국세청 안내, 담당 기관에 최종 확인하시기 바랍니다.</p>
        </footer>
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
        jsonld=[ld, breadcrumb],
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
        description=f"{cat['name']} — {cat['desc']}",
        body=body,
        rel="../",
        canonical=cat_url(slug, True),
        active=slug,
        jsonld={
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "name": cat["name"],
            "description": cat["desc"],
            "url": cat_url(slug, True),
            "isPartOf": {"@type": "Blog", "name": SITE_NAME, "url": f"{SITE_URL}/"},
            "inLanguage": "ko",
        },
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
        jsonld={
            "@context": "https://schema.org",
            "@type": "WebPage",
            "name": page["title"],
            "url": f"{SITE_URL}/{page['key']}.html",
            "isPartOf": {"@type": "Blog", "name": SITE_NAME, "url": f"{SITE_URL}/"},
            "inLanguage": "ko",
            "dateModified": page["updated"],
        },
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
        description="요청한 페이지를 찾을 수 없습니다.",
        body=body,
        rel="",
        canonical=f"{SITE_URL}/404.html",
    )


def build_sitemap(posts: list[dict], pages: dict[str, dict]) -> str:
    urls = [
        (f"{SITE_URL}/", BUILD_DATE, "1.0", "weekly"),
    ]
    for slug in CATEGORIES:
        urls.append((cat_url(slug, True), BUILD_DATE, "0.6", "weekly"))
    for page in pages.values():
        urls.append((f"{SITE_URL}/{page['key']}.html", page["updated"], "0.5", "yearly"))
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

    ads = """# ads.txt — Google AdSense 게시자(퍼블리셔) ID
# AdSense 계정: pub-6891615433883476 (shootjh@gmail.com)
# 승인 전에도 이 줄은 그대로 두면 됩니다(AdSense가 ads.txt로 사이트 소유권을 확인).
google.com, pub-6891615433883476, DIRECT, f08c47fec0942fa0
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
