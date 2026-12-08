#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""생성된 HTML 전체를 훑어 SEO 요소를 점검하고 결과를 출력한다."""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from html import unescape
from urllib.parse import urlparse, unquote

ROOT = Path(__file__).resolve().parent.parent
SITE_URL = "https://sajangtip.com"

files = sorted(list(ROOT.glob("*.html")) + list((ROOT / "posts").glob("*.html")) + list((ROOT / "category").glob("*.html")))

def get(html, pat, flags=re.S):
    m = re.search(pat, html, flags)
    return unescape(m.group(1).strip()) if m else None

titles = defaultdict(list)
descs = defaultdict(list)
issues = []
rows = []

for f in files:
    rel = str(f.relative_to(ROOT)).replace("\\", "/")
    h = f.read_text(encoding="utf-8")
    title = get(h, r"<title>(.*?)</title>")
    desc = get(h, r'<meta name="description" content="(.*?)">')
    canon = get(h, r'<link rel="canonical" href="(.*?)">')
    ogt = get(h, r'<meta property="og:title" content="(.*?)">')
    ogd = get(h, r'<meta property="og:description" content="(.*?)">')
    ogu = get(h, r'<meta property="og:url" content="(.*?)">')
    ogty = get(h, r'<meta property="og:type" content="(.*?)">')
    ogi = get(h, r'<meta property="og:image" content="(.*?)">')
    tw = get(h, r'<meta name="twitter:card" content="(.*?)">')
    h1s = re.findall(r"<h1[^>]*>(.*?)</h1>", h, re.S)
    ldblocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', h, re.S)
    types = []
    for b in ldblocks:
        try:
            data = json.loads(b)
        except Exception as e:
            issues.append(f"{rel}: JSON-LD 파싱 실패 {e}")
            continue
        items = data if isinstance(data, list) else [data]
        for it in items:
            if "@graph" in it:
                types.extend(n.get("@type") for n in it["@graph"])
            else:
                types.append(it.get("@type"))
    imgs = re.findall(r"<img\b[^>]*>", h)
    noalt = [i for i in imgs if "alt=" not in i]
    titles[title].append(rel)
    descs[desc].append(rel)
    rows.append(dict(rel=rel, title=title, tl=len(title or ""), desc=desc, dl=len(desc or ""),
                     canon=canon, ogt=ogt, ogd=ogd, ogu=ogu, ogty=ogty, ogi=ogi, tw=tw,
                     h1=len(h1s), ld=types, imgs=len(imgs), noalt=len(noalt)))

print(f"파일 {len(files)}개 점검\n")
print(f"{'file':44} {'title':>5} {'desc':>5} h1 imgs alt ld")
for r in rows:
    print(f"{r['rel']:44} {r['tl']:5} {r['dl']:5} {r['h1']:2} {r['imgs']:4} {r['noalt']:3} {','.join(str(t) for t in r['ld'])}")

print("\n== 제목 길이(50자 초과) ==")
for r in rows:
    if r["tl"] > 50:
        print(f"  {r['tl']:3}자 {r['rel']}: {r['title']}")
SKIP = {"googlefdeae84dc79d69c1.html", "404.html"}  # 구글 확인 파일·404는 대상 아님
print("\n== 설명 길이 (110~160 권장) ==")
for r in rows:
    if r["rel"] in SKIP:
        continue
    if not r["desc"] or not (110 <= r["dl"] <= 160):
        print(f"  {r['dl']:3}자 {r['rel']}: {(r['desc'] or '(없음)')[:80]}")
print("\n== 제목 중복 ==")
for t, fs in titles.items():
    if len(fs) > 1:
        print(f"  '{t}' → {fs}")
print("\n== 설명 중복 ==")
for d, fs in descs.items():
    if len(fs) > 1:
        print(f"  '{(d or '')[:60]}' → {fs}")
print("\n== canonical / og:url 불일치 ==")
for r in rows:
    expect = SITE_URL + "/" if r["rel"] == "index.html" else f"{SITE_URL}/{r['rel']}"
    if r["canon"] != expect:
        print(f"  {r['rel']}: canonical={r['canon']} (기대 {expect})")
    if r["ogu"] != r["canon"]:
        print(f"  {r['rel']}: og:url={r['ogu']} != canonical={r['canon']}")
print("\n== 누락된 메타 ==")
for r in rows:
    for k in ("title", "desc", "canon", "ogt", "ogd", "ogu", "ogty", "tw"):
        if not r[k]:
            print(f"  {r['rel']}: {k} 없음")
    if r["ogty"] == "article" and not r["ogi"]:
        print(f"  {r['rel']}: og:image 없음")
    if r["h1"] != 1:
        print(f"  {r['rel']}: h1 {r['h1']}개")

print("\n== 내부 링크 검사 ==")
targets = set()
for f in files:
    h = f.read_text(encoding="utf-8")
    base = f.parent
    for href in re.findall(r'href="([^"]+)"', h):
        if href.startswith(("http://", "https://", "mailto:", "#", "//")):
            continue
        p = href.split("#")[0].split("?")[0]
        if not p:
            continue
        t = (base / unquote(p)).resolve()
        targets.add((str(f.relative_to(ROOT)), href, t))
missing = []
for src, href, t in sorted(targets):
    if not t.exists():
        missing.append((src, href))
print(f"  고유 내부 링크 {len(targets)}개, 깨진 링크 {len(missing)}개")
for src, href in missing:
    print(f"  ✗ {src} → {href}")

print("\n== 기타 ==")
print("  robots.txt:", (ROOT / "robots.txt").read_text().strip().replace("\n", " | "))
print("  ads.txt   :", (ROOT / "ads.txt").read_text().strip())
print("  CNAME     :", (ROOT / "CNAME").read_text().strip())
print("  google 확인 파일:", (ROOT / "googlefdeae84dc79d69c1.html").exists())
print("  sitemap URL 수:", len(re.findall(r"<url>", (ROOT / "sitemap.xml").read_text())))
print("  sitemap lastmod 수:", len(re.findall(r"<lastmod>", (ROOT / "sitemap.xml").read_text())))
print("  feed item 수:", len(re.findall(r"<item>", (ROOT / "feed.xml").read_text())))
print("\n주요 문제:", len(issues))
for i in issues:
    print(" ", i)
