/* ==========================================================================
   RealCheck — ① 메타데이터·출처(Provenance) 검사기 (순수 JS 바이너리 파서)
   서버 전송 없음. JPEG / PNG / WebP 바이트를 브라우저 안에서 직접 읽는다.
   ========================================================================== */

const AI_RESOLUTIONS = [
  [512, 512], [768, 768], [1024, 1024], [896, 1152], [1152, 896],
  [832, 1216], [1216, 832], [1344, 768], [768, 1344], [1024, 1792],
  [1792, 1024], [1536, 1024], [1024, 1536], [2048, 2048], [1328, 1328],
  [768, 1024], [1024, 768], [1536, 1536], [1024, 1280], [1280, 1024],
];

/* AI 생성기·편집 도구가 메타데이터에 남기는 대표 흔적 */
const AI_PATTERNS = [
  { re: /trainedAlgorithmicMedia/i, label: 'IPTC 디지털 소스: AI 생성 표시(trainedAlgorithmicMedia)', strong: true },
  { re: /compositeWithTrainedAlgorithmicMedia/i, label: 'IPTC 디지털 소스: AI 합성 표시(compositeWithTrainedAlgorithmicMedia)', strong: true },
  { re: /algorithmicMedia/i, label: 'IPTC 디지털 소스: algorithmicMedia(AI 생성 계열)', strong: true },
  { re: /negative\s*prompt\s*:/i, label: 'Stable Diffusion 생성 파라미터(negative prompt)', strong: true },
  { re: /\bsteps\s*:\s*\d+\s*,[^\n]{0,80}\bsampler\s*:/i, label: 'Stable Diffusion 생성 파라미터(Steps/Sampler)', strong: true },
  { re: /\b(KSampler|KSamplerAdvanced|CheckpointLoaderSimple|CLIPTextEncode|VAEEncode|LoraLoader)\b/, label: 'ComfyUI 워크플로 노드', strong: true },
  { re: /"class_type"\s*:/, label: 'ComfyUI API 워크플로 JSON', strong: true },
  { re: /"last_node_id"\s*:|\bcomfyui\b/i, label: 'ComfyUI 워크플로 데이터', strong: true },
  { re: /midjourney/i, label: 'Midjourney 흔적', strong: true },
  { re: /\bdall[\-–—·. ]?e\b|\bdalle[23]\b/i, label: 'DALL·E 흔적', strong: true },
  { re: /\bopenai\b|\bchatgpt\b/i, label: 'OpenAI·ChatGPT 흔적', strong: true },
  { re: /adobe\s*firefly|\bfirefly\s*(image|model)/i, label: 'Adobe Firefly 흔적', strong: true },
  { re: /stable[\s-]?diffusion|\bsdxl\b|\bsd\s?xl\b|\bautomatic1111\b|\bnovelai\b|\bsd[\s-]?webui\b/i, label: 'Stable Diffusion 흔적', strong: true },
  { re: /black\s*forest\s*labs|\bflux[\s-]?(1|pro|dev|schnell|kontext|image)\b/i, label: 'FLUX 흔적', strong: true },
  { re: /imagen[\s-]?[234]\b|\bgemini\s*(image|nano|2)/i, label: 'Google Imagen·Gemini 이미지 흔적', strong: true },
  { re: /\bideogram\b|\bleonardo\.?ai\b|\brunway(m|ml)?\b|\bgrok\b|\bsora\b/i, label: 'AI 이미지 생성 서비스 흔적', strong: true },
  { re: /\baigc\b/i, label: 'AIGC(AI 생성 콘텐츠) 태그', strong: true },
  { re: /ai[\s_-]?generated/i, label: 'AI 생성 표시 문구', strong: true },
  { re: /"workflow"\s*:\s*\{/, label: 'ComfyUI workflow 청크', strong: true },
  { re: /clip\s*skip\s*:/i, label: 'Stable Diffusion 생성 파라미터(Clip skip)', strong: true },
  { re: /denoising[_\s]strength/i, label: 'Stable Diffusion 생성 파라미터(denoising strength)', strong: true },
];

/* ------------------------------------------------------------------ helpers */
function latin1(bytes, start, end) {
  let out = '';
  const CH = 0x8000;
  const e = Math.min(end, bytes.length);
  for (let i = start; i < e; i += CH) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(e, i + CH)));
  }
  return out;
}

function utf8(bytes, start, end) {
  try { return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(start, end)); }
  catch { return latin1(bytes, start, end); }
}

function startsWith(bytes, off, str) {
  if (off + str.length > bytes.length) return false;
  for (let i = 0; i < str.length; i++) if (bytes[off + i] !== str.charCodeAt(i)) return false;
  return true;
}

function findSeq(bytes, seq, start = 0, end = bytes.length) {
  const n = seq.length;
  const lim = Math.min(end, bytes.length) - n;
  outer: for (let i = start; i <= lim; i++) {
    for (let j = 0; j < n; j++) if (bytes[i + j] !== seq.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

async function inflateText(u8) {
  try {
    if (typeof DecompressionStream === 'undefined') return null;
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([u8]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new TextDecoder('utf-8', { fatal: false }).decode(buf);
  } catch { return null; }
}

/* ------------------------------------------------------------------ EXIF/TIFF */
function parseTiff(bytes, t, out) {
  if (t + 8 > bytes.length) return false;
  const le = bytes[t] === 0x49 && bytes[t + 1] === 0x49;
  const be = bytes[t] === 0x4D && bytes[t + 1] === 0x4D;
  if (!le && !be) return false;
  const u16 = (o) => le ? (bytes[o] | (bytes[o + 1] << 8)) : ((bytes[o] << 8) | bytes[o + 1]);
  const u32 = (o) => le
    ? ((bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0)
    : (((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0);
  if (u16(t + 2) !== 42) return false;

  const entries = {};
  const readIFD = (off) => {
    if (off <= t || off + 2 > bytes.length) return;
    const n = u16(off);
    if (n > 400) return;
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12;
      if (e + 12 > bytes.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 12: 8 };
      const sz = (sizes[type] || 1) * count;
      if (count > 100000) continue;
      const voff = sz <= 4 ? e + 8 : t + u32(e + 8);
      if (voff + Math.min(sz, 4) > bytes.length) continue;
      entries[tag] = { type, count, voff, sz };
    }
  };
  const ifd0 = t + u32(t + 4);
  readIFD(ifd0);
  if (entries[0x8769]) readIFD(t + u32(entries[0x8769].voff));
  if (entries[0xA005]) readIFD(t + u32(entries[0xA005].voff));

  const ascii = (tag) => {
    const en = entries[tag]; if (!en) return '';
    const end = Math.min(en.voff + en.sz, bytes.length);
    let s = latin1(bytes, en.voff, end);
    const z = s.indexOf('\0'); if (z >= 0) s = s.slice(0, z);
    return s.trim();
  };
  const num = (tag) => {
    const en = entries[tag]; if (!en) return null;
    const o = en.voff;
    if (o + 4 > bytes.length) return null;
    if (en.type === 3) return u16(o);
    if (en.type === 4) return u32(o);
    if (en.type === 9) return (u32(o) | 0);
    if (en.type === 5 || en.type === 10) {
      const n = en.type === 10 ? (u32(o) | 0) : u32(o);
      const d = en.type === 10 ? (u32(o + 4) | 0) : u32(o + 4);
      return d ? n / d : null;
    }
    return null;
  };

  out.exif = out.exif || {};
  const ex = out.exif;
  ex.make = ascii(0x010F);
  ex.model = ascii(0x0110);
  ex.software = ascii(0x0131);
  ex.datetime = ascii(0x0132);
  ex.description = ascii(0x010E);
  ex.artist = ascii(0x013B);
  ex.copyright = ascii(0x8298);
  ex.dateTimeOriginal = ascii(0x9003) || ascii(0x9004);
  ex.lens = ascii(0xA434);
  ex.exposure = num(0x829A);
  ex.fnumber = num(0x829D);
  ex.iso = num(0x8827);
  ex.focal = num(0x920A);
  ex.focal35 = num(0xA405);
  ex.orientation = num(0x0112);
  const uc = entries[0x9286];
  if (uc) {
    let s = utf8(bytes, uc.voff, Math.min(uc.voff + uc.sz, bytes.length));
    s = s.replace(/^(ASCII|UNICODE|JIS|0*)\0+/i, '').replace(/\0+$/g, '').trim();
    if (s) ex.userComment = s;
  }
  const xp = ascii(0x9C9B) || ascii(0x9C9C) || ascii(0x9C9D) || ascii(0x9C9E) || ascii(0x9C9F);
  if (xp) ex.windowsTags = xp;
  return true;
}

/* ------------------------------------------------------------------ JPEG */
function parseJpeg(bytes, out) {
  let i = 2;
  const len = bytes.length;
  let guard = 0;
  while (i < len - 4 && guard++ < 4096) {
    if (bytes[i] !== 0xFF) { i++; continue; }
    let m = bytes[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0x00) { i += 2; continue; }
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    if (m === 0xDA || m === 0xD9) break; // SOS / EOI
    const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
    if (segLen < 2) break;
    const s = i + 4, e = i + 2 + segLen;
    if (e > len + 2) break;

    if (m === 0xE0) {
      if (startsWith(bytes, s, 'JFIF')) out.jfif = true;
    } else if (m === 0xE1) {
      if (startsWith(bytes, s, 'Exif\0\0')) {
        out.hasExif = parseTiff(bytes, s + 6, out) || out.hasExif;
      } else if (startsWith(bytes, s, 'http://ns.adobe.com/xap/1.0/\0')) {
        out.hasXmp = true;
        out.xmp = utf8(bytes, s + 29, e);
      } else if (startsWith(bytes, s, 'http://ns.adobe.com/xmp/extension/\0')) {
        out.hasXmp = true;
        out.xmp += utf8(bytes, s + 35, e);
      }
    } else if (m === 0xE2) {
      if (startsWith(bytes, s, 'ICC_PROFILE')) out.icc = true;
    } else if (m === 0xEB) { // APP11 — JUMBF / C2PA
      if (startsWith(bytes, s, 'JP')) {
        out.hasC2PA = true;
        out.c2paChunks.push(latin1(bytes, s, Math.min(e, s + 65536)));
      }
    } else if (m === 0xED) { // APP13 — Photoshop IRB / IPTC
      out.iptc.push(latin1(bytes, s, Math.min(e, s + 65536)));
    } else if (m === 0xFE) { // COM
      out.comments.push(utf8(bytes, s, e));
    } else if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      if (s + 5 <= len) {
        out.height = (bytes[s + 1] << 8) | bytes[s + 2];
        out.width = (bytes[s + 3] << 8) | bytes[s + 4];
        out.progressive = (m === 0xC2 || m === 0xC6 || m === 0xCA || m === 0xCE);
      }
    }
    i = e;
  }
}

/* ------------------------------------------------------------------ PNG */
async function parsePng(bytes, out) {
  const len = bytes.length;
  let p = 8, guard = 0;
  while (p + 12 <= len && guard++ < 4096) {
    const clen = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    const type = latin1(bytes, p + 4, p + 8);
    const s = p + 8, e = s + clen;
    if (e > len) break;
    if (type === 'IHDR' && clen >= 8) {
      out.width = ((bytes[s] << 24) | (bytes[s + 1] << 16) | (bytes[s + 2] << 8) | bytes[s + 3]) >>> 0;
      out.height = ((bytes[s + 4] << 24) | (bytes[s + 5] << 16) | (bytes[s + 6] << 8) | bytes[s + 7]) >>> 0;
    } else if (type === 'tEXt') {
      const z = bytes.indexOf(0, s);
      if (z >= 0 && z < e) {
        const key = latin1(bytes, s, z);
        const val = utf8(bytes, z + 1, e);
        out.texts.push({ key, val, where: 'PNG tEXt' });
      }
    } else if (type === 'zTXt') {
      const z = bytes.indexOf(0, s);
      if (z >= 0 && z < e) {
        const key = latin1(bytes, s, z);
        const comp = bytes.subarray(z + 2, e);
        const text = await inflateText(comp);
        if (text !== null) out.texts.push({ key, val: text, where: 'PNG zTXt' });
        else out.texts.push({ key, val: '', where: 'PNG zTXt(압축 해제 실패)' });
      }
    } else if (type === 'iTXt') {
      const z = bytes.indexOf(0, s);
      if (z >= 0 && z < e) {
        const key = latin1(bytes, s, z);
        const compFlag = bytes[z + 1];
        let q = z + 3;
        const langEnd = bytes.indexOf(0, q); q = langEnd >= 0 ? langEnd + 1 : q;
        const transEnd = bytes.indexOf(0, q); q = transEnd >= 0 ? transEnd + 1 : q;
        if (compFlag === 1) {
          const text = await inflateText(bytes.subarray(q, e));
          out.texts.push({ key, val: text !== null ? text : '', where: 'PNG iTXt(압축)' });
        } else {
          out.texts.push({ key, val: utf8(bytes, q, e), where: 'PNG iTXt' });
        }
      }
    } else if (type === 'eXIf') {
      out.hasExif = parseTiff(bytes, s, out) || out.hasExif;
    } else if (type === 'caBX' || type === 'jumb') {
      out.hasC2PA = true;
      out.c2paChunks.push(latin1(bytes, s, Math.min(e, s + 65536)));
    } else if (type === 'IEND') break;
    p = e + 4;
  }
}

/* ------------------------------------------------------------------ WebP */
function parseWebp(bytes, out) {
  const len = bytes.length;
  if (len < 16) return;
  let p = 12, guard = 0;
  while (p + 8 <= len && guard++ < 512) {
    const type = latin1(bytes, p, p + 4);
    const clen = (bytes[p + 4] | (bytes[p + 5] << 8) | (bytes[p + 6] << 16) | (bytes[p + 7] << 24)) >>> 0;
    const s = p + 8, e = Math.min(s + clen, len);
    if (type === 'VP8X' && clen >= 10) {
      out.width = 1 + (bytes[s + 4] | (bytes[s + 5] << 8) | (bytes[s + 6] << 16));
      out.height = 1 + (bytes[s + 7] | (bytes[s + 8] << 8) | (bytes[s + 9] << 16));
    } else if (type === 'EXIF') {
      const off = startsWith(bytes, s, 'Exif\0\0') ? s + 6 : s;
      out.hasExif = parseTiff(bytes, off, out) || out.hasExif;
    } else if (type === 'XMP ') {
      out.hasXmp = true;
      out.xmp = utf8(bytes, s, e);
    } else if (type === 'C2PA' || type === 'JUMB' || type === 'c2pa') {
      out.hasC2PA = true;
      out.c2paChunks.push(latin1(bytes, s, Math.min(e, s + 65536)));
    }
    p = s + clen + (clen & 1);
  }
}

/* ------------------------------------------------------------------ public */
export async function parseImageMetadata(bytes, fileInfo = {}) {
  const out = {
    format: 'unknown', width: null, height: null,
    exif: {}, hasExif: false, hasXmp: false, hasC2PA: false, icc: false, jfif: false,
    xmp: '', comments: [], iptc: [], c2paChunks: [], texts: [], progressive: false,
  };

  if (bytes.length > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8) {
    out.format = 'JPEG'; parseJpeg(bytes, out);
  } else if (startsWith(bytes, 0, '\x89PNG\r\n\x1a\n')) {
    out.format = 'PNG'; await parsePng(bytes, out);
  } else if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) {
    out.format = 'WebP'; parseWebp(bytes, out);
  } else if (startsWith(bytes, 0, 'GIF8')) {
    out.format = 'GIF';
  } else {
    out.format = (fileInfo.type || '').split('/')[1]?.toUpperCase() || '기타';
  }

  if (!out.width || !out.height) {
    if (fileInfo.width) out.width = fileInfo.width;
    if (fileInfo.height) out.height = fileInfo.height;
  }

  /* ---- 텍스트 모아 AI 흔적 검사 ---- */
  const segments = [];
  for (const t of out.texts) segments.push({ where: t.where + ' · ' + t.key, key: t.key, text: t.val });
  if (out.xmp) segments.push({ where: 'XMP', key: 'XMP', text: out.xmp });
  for (const c of out.comments) if (c) segments.push({ where: 'JPEG Comment', text: c });
  if (out.exif.software) segments.push({ where: 'EXIF Software', text: out.exif.software });
  if (out.exif.description) segments.push({ where: 'EXIF ImageDescription', text: out.exif.description });
  if (out.exif.artist) segments.push({ where: 'EXIF Artist', text: out.exif.artist });
  if (out.exif.userComment) segments.push({ where: 'EXIF UserComment', text: out.exif.userComment });
  if (out.exif.copyright) segments.push({ where: 'EXIF Copyright', text: out.exif.copyright });
  for (const c of out.c2paChunks) segments.push({ where: 'C2PA/JUMBF', text: c, binary: true });
  for (const c of out.iptc) segments.push({ where: 'IPTC/APP13', text: c, binary: true });

  // 헤더 첫 512KB + 끝 64KB 원시 스캔 (텍스트 청크 밖에 숨은 마커 대비)
  const headEnd = Math.min(bytes.length, 512 * 1024);
  const headRaw = latin1(bytes, 0, headEnd);
  segments.push({ where: '파일 헤더 원시 스캔', text: headRaw, binary: true });
  if (bytes.length > headEnd + 64 * 1024) {
    segments.push({ where: '파일 끝 원시 스캔', text: latin1(bytes, bytes.length - 64 * 1024, bytes.length), binary: true });
  }

  const signals = [];
  const byLabel = new Map();
  for (const seg of segments) {
    const text = seg.text || '';
    if (!text) continue;
    const isRaw = seg.where.includes('원시 스캔');
    for (const p of AI_PATTERNS) {
      if (p.re.test(text)) {
        const m = text.match(p.re);
        const at = m ? Math.max(0, m.index - 24) : 0;
        let snippet = m ? text.slice(at, at + 110) : '';
        // 제어문자·비인쇄 바이트 제거 (원시 바이너리 스캔에서 깨진 글자 방지)
        snippet = snippet.replace(/[^\x20-\x7E\u00A9-\uFFFF]+/g, ' ').replace(/\s+/g, ' ').trim();
        const prev = byLabel.get(p.label);
        if (prev) {
          // 같은 흔적이 이미 있으면, 더 깔끔한 출처(비원시 스캔)를 우선
          if (prev.raw && !isRaw) { prev.where = seg.where; prev.snippet = snippet; prev.raw = false; }
          continue;
        }
        const item = { label: p.label, where: seg.where, snippet, strong: p.strong, raw: isRaw };
        byLabel.set(p.label, item);
        signals.push(item);
      }
    }
  }

  // C2PA·IPTC 흔적 세부 표시
  const c2paText = out.c2paChunks.join('\n') + '\n' + out.xmp + '\n' + out.iptc.join('\n');
  const c2paActions = [];
  if (/c2pa\.actions|c2pa\.assertions|c2pa\.manifest|urn:uuid:/i.test(c2paText)) c2paActions.push('C2PA 매니페스트 박스(JUMBF) 포함');
  if (/digitalSourceType/i.test(c2paText)) c2paActions.push('IPTC digitalSourceType 항목 있음');
  if (/c2pa\.ingredients|ingredient/i.test(c2paText) && out.hasC2PA) c2paActions.push('편집 이력(ingredient) 항목 있음');
  if (/generator|c2pa\.claim_generator/i.test(c2paText) && out.hasC2PA) {
    const gm = c2paText.match(/(?:c2pa\.claim_generator|claim_generator)[^A-Za-z0-9]{1,8}([A-Za-z0-9 _.·\/-]{2,48})/i);
    if (gm) c2paActions.push('생성 도구: ' + gm[1].trim());
  }
  const xmpCreator = (out.xmp.match(/(?:xmp:)?CreatorTool\s*[=>]\s*["']([^"']+)["']/i) || out.xmp.match(/<xmp:CreatorTool>([^<]+)</i) || [])[1];
  const xmpSource = (out.xmp.match(/digitalSourceType\s*[=>]\s*["']?([^"'\s<>]+)/i) || [])[1];

  /* ---- 카메라 촬영 단서 ---- */
  const ex = out.exif;
  const exifRows = [];
  const push = (label, value, raw) => { if (value !== '' && value !== null && value !== undefined && !Number.isNaN(value)) exifRows.push({ label, value: String(value), raw }); };
  const fmtExposure = (v) => {
    if (v == null) return '';
    if (v > 0 && v < 0.5) { const d = Math.round(1 / v); return `1/${d}초`; }
    return `${(+v).toFixed(2).replace(/\.00$/, '')}초`;
  };
  const fmtDate = (s) => {
    const m = (s || '').match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : (s || '');
  };
  push('카메라 제조사', ex.make);
  push('모델명', ex.model);
  push('렌즈', ex.lens);
  push('촬영일시', fmtDate(ex.dateTimeOriginal || ex.datetime));
  push('ISO', ex.iso ? `ISO ${ex.iso}` : '');
  push('셔터속도', fmtExposure(ex.exposure));
  push('조리개', ex.fnumber ? `f/${(+ex.fnumber).toFixed(1).replace(/\.0$/, '')}` : '');
  push('초점거리', ex.focal ? `${(+ex.focal).toFixed(1).replace(/\.0$/, '')} mm${ex.focal35 ? ` (35mm 환산 ${ex.focal35} mm)` : ''}` : '');
  push('소프트웨어', ex.software);
  if (ex.description) push('이미지 설명', ex.description.slice(0, 120));
  if (ex.artist) push('작성자', ex.artist);
  if (ex.userComment) push('UserComment', ex.userComment.slice(0, 120));
  if (ex.datetime && ex.dateTimeOriginal && ex.datetime !== ex.dateTimeOriginal) push('수정일시', fmtDate(ex.datetime));

  const cameraFields = [ex.make, ex.model, ex.lens, ex.dateTimeOriginal, ex.exposure, ex.fnumber, ex.iso, ex.focal].filter(Boolean).length;
  const cameraEvidence = !!(ex.make && ex.model) || cameraFields >= 3;
  const partialExif = !cameraEvidence && exifRows.length > 0;

  /* ---- 정형 해상도 ---- */
  const w = out.width, h = out.height;
  let stdRes = false, multiple64 = false;
  if (w && h) {
    stdRes = AI_RESOLUTIONS.some(([a, b]) => (a === w && b === h) || (a === h && b === w));
    multiple64 = w % 64 === 0 && h % 64 === 0 && w >= 512 && h >= 512 && w !== h;
  }

  /* ---- 점수 ---- */
  const strongSignals = signals.filter((s) => s.strong);
  const flags = [];
  let score;
  let level = 'neutral';

  if (strongSignals.length > 0) {
    score = 96; level = 'ai';
    flags.push({ type: 'bad', text: `AI·생성 도구 흔적 ${strongSignals.length}건 발견` });
  } else if (cameraEvidence) {
    score = 8; level = 'camera';
    flags.push({ type: 'good', text: `카메라 촬영 정보 확인 (${[ex.make, ex.model].filter(Boolean).join(' ') || cameraFields + '개 EXIF 항목'})` });
  } else if (partialExif) {
    score = 24; level = 'partial';
    flags.push({ type: 'good', text: '촬영 정보(EXIF) 일부 확인' });
  } else {
    score = 50; level = 'none';
    flags.push({ type: 'info', text: '메타데이터(EXIF) 없음 — 카톡·스크린샷 압축 또는 메타데이터 삭제' });
  }

  if (out.hasC2PA) flags.push({ type: 'info', text: 'C2PA / Content Credentials 박스 포함' });
  if (out.hasXmp) flags.push({ type: 'info', text: 'XMP 메타데이터 포함' });
  if (out.icc) flags.push({ type: 'info', text: 'ICC 색상 프로파일 포함' });
  if (out.jfif && !out.hasExif) flags.push({ type: 'info', text: 'JFIF 헤더만 있고 EXIF 없음 — 편집·재저장·압축된 파일' });
  if (xmpCreator) flags.push({ type: 'info', text: `XMP CreatorTool: ${xmpCreator}` });
  if (xmpSource) flags.push({ type: 'info', text: `XMP digitalSourceType: ${xmpSource}` });
  if (stdRes) {
    flags.push({ type: 'warn', text: `AI 생성기가 자주 쓰는 정형 해상도 ${w}×${h}` });
    if (!cameraEvidence && strongSignals.length === 0) score = Math.max(score, 56);
  } else if (multiple64 && !cameraEvidence) {
    flags.push({ type: 'info', text: `해상도 ${w}×${h} (64의 배수 · AI 생성기에서 흔한 격자)` });
    if (score === 50) score = 54;
  }
  const megapixels = w && h ? ((w * h) / 1e6) : null;
  if (megapixels && megapixels < 0.3) flags.push({ type: 'warn', text: `저해상도(${w}×${h}) — 썸네일·압축본 가능성` });

  return {
    format: out.format, width: w, height: h,
    fileSize: bytes.length, fileType: fileInfo.type || '',
    exif: ex, exifRows, flags, signals, strongSignals,
    c2paActions, xmpCreator, xmpSource,
    hasExif: out.hasExif, hasXmp: out.hasXmp, hasC2PA: out.hasC2PA, icc: out.icc, jfif: out.jfif,
    texts: out.texts.map((t) => ({ key: t.key, where: t.where, len: (t.val || '').length, preview: (t.val || '').slice(0, 180) })),
    cameraEvidence, partialExif, stdRes, multiple64,
    score, level,
  };
}
