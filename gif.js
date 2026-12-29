/* 최소 GIF89a 인코더 — 투명 배경 애니메이션용 (전역 팔레트 + LZW) */
(function (global) {
  'use strict';
  function encodeGIF(frames, w, h, delayCs, loop = true) {
    // 1) 팔레트 수집 (알파 < 128 → 투명)
    let shift = 0, map, colors;
    for (;;) {
      map = new Map(); colors = [];
      const mask = (0xff << shift) & 0xff;
      let over = false;
      for (const fr of frames) {
        const d = fr.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          const key = ((d[i] & mask) << 16) | ((d[i + 1] & mask) << 8) | (d[i + 2] & mask);
          if (!map.has(key)) { if (colors.length >= 255) { over = true; break; } map.set(key, colors.length + 1); colors.push(key); }
        }
        if (over) break;
      }
      if (!over) break;
      shift++;
    }
    const mask = (0xff << shift) & 0xff;
    let bits = 1; while ((1 << bits) < colors.length + 1) bits++;
    bits = Math.max(2, bits);
    const tableSize = 1 << bits;
    const out = [];
    const b = (v) => out.push(v & 255);
    const w16 = (v) => { b(v); b(v >> 8); };
    const str = (s) => { for (const c of s) b(c.charCodeAt(0)); };
    str('GIF89a'); w16(w); w16(h);
    b(0x80 | ((bits - 1) << 4) | (bits - 1)); b(0); b(0);
    for (let i = 0; i < tableSize; i++) {
      const c = i === 0 ? 0 : colors[i - 1] ?? 0;
      b(c >> 16); b(c >> 8); b(c);
    }
    if (loop) { b(0x21); b(0xff); b(11); str('NETSCAPE2.0'); b(3); b(1); w16(0); b(0); }
    for (const fr of frames) {
      b(0x21); b(0xf9); b(4); b(0b00001001); w16(delayCs); b(0); b(0); // disposal 2 + 투명색 0
      b(0x2c); w16(0); w16(0); w16(w); w16(h); b(0);
      const d = fr.data, idx = new Uint8Array(w * h);
      for (let p = 0, i = 0; p < idx.length; p++, i += 4) {
        idx[p] = d[i + 3] < 128 ? 0 : map.get(((d[i] & mask) << 16) | ((d[i + 1] & mask) << 8) | (d[i + 2] & mask)) || 0;
      }
      lzw(idx, bits, b);
    }
    b(0x3b);
    return new Uint8Array(out);
  }
  function lzw(indices, minBits, b) {
    b(minBits);
    const clear = 1 << minBits, eoi = clear + 1;
    let codeSize = minBits + 1, next = eoi + 1;
    let dict = new Map();
    const bytes = []; let acc = 0, nb = 0;
    const emit = (code) => {
      acc |= code << nb; nb += codeSize;
      while (nb >= 8) { bytes.push(acc & 255); acc >>>= 8; nb -= 8; }
    };
    emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], key = prefix * 4096 + k;
      if (dict.has(key)) { prefix = dict.get(key); continue; }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clear); dict = new Map(); codeSize = minBits + 1; next = eoi + 1;
      }
      prefix = k;
    }
    emit(prefix); emit(eoi);
    if (nb > 0) bytes.push(acc & 255);
    for (let i = 0; i < bytes.length; i += 255) {
      const n = Math.min(255, bytes.length - i);
      b(n); for (let j = 0; j < n; j++) b(bytes[i + j]);
    }
    b(0);
  }
  global.encodeGIF = encodeGIF;
})(window);
