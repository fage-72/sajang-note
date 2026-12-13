#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
OG(Open Graph) 이미지 생성 — 1200x630 PNG
  python3 tools/make_og.py

build.py 가 참조하는 assets/og/default.png 와 글별 이미지를 만든다.
Pillow와 한글 폰트가 필요하다. (배포된 PNG가 있으면 build.py 는 이 스크립트 없이도 동작)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from build import CATEGORIES, SITE_NAME, read_front_matter  # noqa: E402

OUT = ROOT / "assets" / "og"


def _pick_font(*candidates: str) -> str:
    """환경마다 폰트 확장자가 달라(.otf/.ttf) 존재하는 첫 경로를 쓴다."""
    for path in candidates:
        if Path(path).exists():
            return path
    return candidates[0]


SERIF = _pick_font(
    "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf",
    "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf",
)
SANS = _pick_font(
    "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf",
    "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf",
)

W, H = 1200, 630
GREEN_DEEP = (20, 61, 45)
GREEN = (31, 92, 67)
ACCENT = (180, 98, 47)
INK = (27, 28, 26)
MUTED = (122, 127, 122)
LINE = (231, 233, 229)
TINT = (238, 244, 239)


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


# 숫자와 단위(600만원, 12월, 30%)는 한 덩어리로 취급해 줄바꿈이 숫자 중간에서
# 끊기지 않게 한다. 나머지는 글자 단위로 끊는다.
_TOKEN = re.compile(r"\d[\d,.]*(?:[만억천])?(?:원|명|개|일|분|월|년|%|점)?|.", re.S)


def wrap(draw: ImageDraw.ImageDraw, text: str, f: ImageFont.FreeTypeFont, width: int) -> list[str]:
    """띄어쓰기 단위로 끊고, 한 단어가 폭을 넘을 때만 글자 단위로 쪼갠다."""
    lines: list[str] = []
    for para in text.split("\n"):
        line = ""
        for word in para.split(" "):
            if not word:
                continue
            trial = word if not line else line + " " + word
            if draw.textlength(trial, font=f) <= width:
                line = trial
                continue
            if line:
                lines.append(line)
                line = ""
            if draw.textlength(word, font=f) <= width:
                line = word
                continue
            # 단어 하나가 폭을 넘으면 숫자 덩어리는 붙여 두고 글자 단위로 쪼갠다.
            for token in _TOKEN.findall(word):
                trial = line + token
                if draw.textlength(trial, font=f) <= width:
                    line = trial
                    continue
                if line:
                    lines.append(line)
                line = ""
                for ch in token:
                    trial = line + ch
                    if draw.textlength(trial, font=f) <= width:
                        line = trial
                    else:
                        lines.append(line)
                        line = ch
        if line:
            lines.append(line)
    return lines


def make_image(title: str, category: str, out_path: Path) -> None:
    img = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(img)

    # 왼쪽 세로 강조선
    d.rectangle([0, 0, 14, H], fill=GREEN_DEEP)

    # 브랜드
    d.text((72, 58), SITE_NAME, font=font(SANS, 44), fill=GREEN_DEEP)
    brand_w = d.textlength(SITE_NAME, font=font(SANS, 44))
    d.ellipse([72 + brand_w + 8, 82, 72 + brand_w + 20, 94], fill=ACCENT)

    d.text((72, 118), "SAJANGTIP.COM", font=font(SANS, 19), fill=(170, 176, 170))
    d.text(
        (W - 72, 120),
        "소상공인·자영업 실전 가이드",
        font=font(SANS, 22),
        fill=MUTED,
        anchor="ra",
    )

    # 카테고리 칩
    label = CATEGORIES.get(category, {}).get("name", "실전 가이드")
    f_chip = font(SANS, 24)
    tw = d.textlength(label, font=f_chip)
    d.rounded_rectangle([72, 196, 72 + tw + 36, 246], radius=8, fill=TINT)
    d.text((90, 210), label, font=f_chip, fill=GREEN)

    # 제목
    f_title = font(SERIF, 60)
    lines = wrap(d, title, f_title, W - 150)
    if len(lines) > 3:
        lines = lines[:3]
        lines[-1] = lines[-1][:-1] + "…"
    y = 286
    for line in lines:
        d.text((72, y), line, font=f_title, fill=INK)
        y += 82

    # 하단
    d.line([72, 540, W - 72, 540], fill=LINE, width=2)
    d.text(
        (72, 566),
        "지원금 · 세무 · 매장운영 · 마케팅을 결정에 쓸 수 있는 숫자로",
        font=font(SANS, 24),
        fill=MUTED,
    )
    img.save(out_path, "PNG", optimize=True)
    print(f"  · {out_path.relative_to(ROOT)}")


def make_logo(out_path: Path) -> None:
    """구조화 데이터(Organization.logo)용 정사각 로고 — 512x512."""
    from PIL import ImageDraw as _D  # noqa: F401  (ImageDraw 는 상단에서 이미 import)

    size = 512
    img = Image.new("RGB", (size, size), GREEN_DEEP)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([56, 56, size - 56, size - 56], radius=56, outline=(255, 255, 255), width=6)
    f = font(SANS, 132)
    text = "사장팁"
    w = d.textlength(text, font=f)
    d.text(((size - w) / 2, 150), text, font=f, fill=(255, 255, 255))
    d.ellipse([size / 2 - 13, 320, size / 2 + 13, 346], fill=ACCENT)
    f2 = font(SANS, 34)
    sub = "SAJANGTIP.COM"
    w2 = d.textlength(sub, font=f2)
    d.text(((size - w2) / 2, 372), sub, font=f2, fill=(200, 214, 204))
    img.save(out_path, "PNG", optimize=True)
    print(f"  · {out_path.relative_to(ROOT)}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    make_logo(OUT / "logo.png")
    make_image(
        "가게 운영에 필요한 제도와 숫자를, 현장에서 쓸 수 있게",
        "",
        OUT / "default.png",
    )
    for path in sorted((ROOT / "posts").glob("*.md")):
        meta, _ = read_front_matter(path)
        slug = meta.get("slug")
        title = meta.get("title")
        if not slug or not title:
            continue
        make_image(title, meta.get("category", ""), OUT / f"{slug}.png")


if __name__ == "__main__":
    main()
