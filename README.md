# 사장팁 (SajangTip)

소상공인·자영업자를 위한 창업·지원금·세무·매장운영 실전 가이드 블로그입니다.
빌드 도구 없이 GitHub Pages에 그대로 올릴 수 있는 정적 사이트입니다.

- 라이브(GitHub Pages 기본 주소): https://fage-72.github.io/sajang-note/
- 도메인: https://sajangtip.com (카페24에서 구매, GitHub Pages 연결·HTTPS 발급 완료)

## 구조

```
.
├── build.py                  # 빌더 (표준 라이브러리만 사용)
├── posts/                    # 글 원본(.md) + 생성된 글(.html)
├── content/pages/            # 고정 페이지 원본(.md)
├── assets/
│   ├── style.css             # 전체 스타일
│   ├── favicon.svg
│   └── og/                   # OG 이미지(1200×630)
├── tools/make_og.py          # OG 이미지·로고 생성(선택, Pillow 필요)
├── tools/seo_audit.py        # 생성된 HTML의 SEO 요소 점검 스크립트
├── index.html                # 생성물
├── category/                 # 카테고리 페이지(생성물)
├── about.html / contact.html / privacy.html / terms.html
├── sitemap.xml / robots.txt / ads.txt / feed.xml / 404.html
├── .nojekyll                 # GitHub Pages의 Jekyll 처리 비활성화
└── content/                  # 페이지 원본
```

## 새 글 추가하기

1. `posts/` 안에 마크다운 파일을 만듭니다. 파일명은 자유, `slug`가 주소가 됩니다.
2. 아래 front matter를 채웁니다.

```markdown
---
title: "글 제목"
slug: "url-slug"                # 영문 소문자·하이픈 권장
category: "support"              # support | tax | operations | marketing
date: 2026-12-07
updated: 2026-12-07              # 선택
description: "검색 결과와 SNS에 표시될 1~2문장 요약"
keywords: "키워드1, 키워드2"
---

본문...
```

3. 본문 문법

| 문법 | 결과 |
| --- | --- |
| `## 제목`, `### 소제목` | 목차(TOC)에 자동 반영 |
| `**강조**`, `*형광*`, `` `코드` `` | 인라인 서식 |
| `- 항목`, `1. 항목` | 목록 (2칸 들여쓰기로 하위 목록) |
| `- [ ] 할 일` | 체크박스 목록 |
| `\| 표 \|` | 표 (모바일에서 가로 스크롤) |
| `> 인용` | 인용문 |
| `:::note 제목` … `:::` | 초록 안내 박스 (`tip`, `warn`도 가능) |

4. OG 이미지가 필요하면 `python3 tools/make_og.py` (Pillow와 한글 폰트 필요).
   없으면 `assets/og/default.png`가 자동으로 쓰입니다.

## 빌드

```bash
python3 build.py
```

`index.html`, `posts/*.html`, `category/*.html`, 고정 페이지, `sitemap.xml`,
`feed.xml`, `robots.txt`, `ads.txt`, `.nojekyll`을 생성합니다.
빌드 로그에 글별 글자 수(공백 제외)와 예상 읽기 시간이 출력됩니다.

## 배포

```bash
git add .
git commit -m "글 추가: ..."
git push origin main
```

GitHub Pages가 `main` 브랜치 루트(`/`)를 배포합니다.
저장소 → Settings → Pages에서 Source가 `Deploy from a branch` / `main` / `/ (root)`인지 확인하세요.

## SEO 점검

```bash
python3 build.py            # 재빌드
python3 tools/seo_audit.py  # 제목·설명 길이/중복, canonical, OG, JSON-LD, 이미지 alt, 내부 링크 404 검사
```

`build.py`가 만드는 SEO 요소:

- 페이지별 `title`(고유) / `description`(120~155자) / `canonical` / OG·Twitter 카드
- JSON-LD `@graph`: 홈 = Organization + WebSite + Blog(글 전체), 글 = Organization + Article + BreadcrumbList,
  카테고리 = Organization + BreadcrumbList + CollectionPage(ItemList), 고정 페이지 = Organization + BreadcrumbList + WebPage
- 글 본문 문맥 내부 링크(`INTERNAL_LINKS` 표 기준, 글당 최대 3개) + 글 하단 관련 글 3편
- 글 표지 이미지(`assets/og/{slug}.png`, 글별 고유) + `alt`, `width`/`height`
- `sitemap.xml`(lastmod = 해당 영역 최신 수정일), `feed.xml`, `robots.txt`, `ads.txt`, 404 `noindex`

## 애드센스 승인 체크리스트

- [x] 개인정보처리방침에 쿠키·Google 광고 고지
- [x] about / contact / terms 페이지
- [x] 글 18편(각 2,500자 이상) + 목차·표·체크리스트
- [x] 모바일 반응형, 외부 스크립트는 애드센스 하나뿐
- [x] `sitemap.xml`, `robots.txt`, canonical, OpenGraph, JSON-LD
- [x] `ads.txt` publisher ID(`pub-6891615433883476`) 입력
- [x] 소유권 확인: `googlefdeae84dc79d69c1.html` + `google-adsense-account` 메타태그
- [x] 애드센스 자동 광고 스크립트(`adsbygoogle.js`) 삽입
- [ ] AdSense 승인 후 `posts/*.html`의 `<!-- 광고 영역 -->` 주석 위치에 광고 단위 삽입
- [ ] Search Console·네이버 서치어드바이저에 sitemap 제출
- [ ] 소상공인24 공고 등 외부 출처 링크(outbound) 보강

## 도메인 연결 (sajangtip.com)

1. 도메인 구매 후 DNS에 CNAME `www` → `fage-72.github.io`, A 레코드(apex) 4개:
   `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
2. 저장소에 `CNAME` 파일 추가(내용: `sajangtip.com`) 또는 Settings → Pages → Custom domain 입력
3. `build.py` 상단의 두 줄을 수정하고 다시 빌드

```python
SITE_URL = "https://sajangtip.com"
```

`SITE_PATH`는 `SITE_URL`에서 자동 계산되므로 canonical·sitemap·OG 주소가
모두 새 도메인으로 바뀝니다. HTTPS 인증서 발급까지 최대 수십 분 걸릴 수 있습니다.
※ 도메인·DNS 연결 전에는 `CNAME` 파일을 만들지 마세요(깃허브 페이지가 404가 될 수 있음).

## 주의

- 이 저장소는 공개됩니다. 실명, 전화번호, 개인 이메일, 매장명 등 개인정보를 글·이미지·커밋 메시지에 넣지 마세요.
- 문의 창구는 `content/pages/contact.md`의 TODO 주석 위치에 도메인 메일이나 Google Forms 링크를 넣으면 됩니다.
- 세무·법률 내용은 일반 정보이며, 게시 전 해당 분야 전문가의 검토를 권장합니다.
- `사장팁`은 가칭입니다. 상표 사용 가능 여부는 별도로 확인하세요.
