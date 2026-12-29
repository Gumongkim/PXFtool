/* PXF 이펙트 공방 — 그래프 엔진 (pxf.graph@1)
 * 모든 버퍼는 premultiplied RGBA Float32Array(size*size*4), 값 0..1.
 * 생성 노드는 강도 맵(v,v,v,v)을 출력한다. */
(function (global) {
  'use strict';

  const SIZES = [32, 48, 64, 96, 128, 192, 256];
  const EASINGS = ['linear', 'in', 'out', 'inout', 'in3', 'out3', 'pulse', 'wave', 'step'];

  // ---------- 파라미터 정의 헬퍼 ----------
  const num = (d, min, max, label) => ({ type: 'num', default: d, min, max, label });
  const int = (d, min, max, label) => ({ type: 'int', default: d, min, max, label });
  const sel = (d, options, label) => ({ type: 'sel', default: d, options, label });
  const bool = (d, label) => ({ type: 'bool', default: d, label });
  const seed = (d, label = '시드') => ({ type: 'seed', default: d, min: 0, max: 99999, label });
  const color = (d, label) => ({ type: 'color', default: d, label });
  const palette = (d, label) => ({ type: 'palette', default: d, maxColors: 32, label });
  const X = () => num(0.5, 0, 1, 'x');
  const Y = () => num(0.5, 0, 1, 'y');
  const IN = (...labels) => labels.map((label, p) => ({ p, label }));

  const NODE_DEFS = {
    // ---- 생성 ----
    Shape: { label: '도형', cat: 'gen', inputs: [], params: {
      shape: sel('circle', ['circle', 'ring', 'square', 'diamond', 'polygon', 'star', 'shard', 'crescent', 'cross'], '모양'),
      x: X(), y: Y(), size: num(12, 0, 96, '크기(px)'), size2: num(0.4, 0, 1, '보조비율'),
      points: int(5, 2, 12, '꼭짓점'), rot: num(0, -720, 720, '회전°'), aspect: num(1, 0.1, 4, '세로비'),
      stroke: num(0, 0, 32, '외곽선두께'), falloff: num(0, 0, 1, '중심감쇠'), intensity: num(1, 0, 1, '강도') } },
    Noise: { label: '노이즈', cat: 'gen', inputs: [], params: {
      type: sel('fbm', ['fbm', 'ridged', 'cells', 'fractures'], '종류'),
      scaleX: int(4, 1, 32, '가로 셀'), scaleY: int(4, 1, 32, '세로 셀'), octaves: int(3, 1, 5, '옥타브'), seed: seed(1),
      scrollX: num(0, -8, 8, '가로 스크롤(루프당)'), scrollY: num(0, -8, 8, '세로 스크롤(루프당)'),
      contrast: num(1, 0, 4, '대비'), bias: num(0, -1, 1, '밝기') } },
    Gradient: { label: '그라디언트', cat: 'gen', inputs: [], params: {
      type: sel('linear', ['linear', 'radial', 'angular', 'diamond'], '종류'), x: X(), y: Y(),
      angle: num(90, -360, 360, '방향°'), radius: num(24, 1, 128, '반경(px)'), offset: num(0, -2, 2, '위상'),
      repeat: bool(false, '반복'), invert: bool(false, '반전'), aspect: num(1, 0.1, 4, '세로비') } },
    Particles: { label: '파티클', cat: 'gen', inputs: [], params: {
      count: int(30, 1, 600, '개수'), seed: seed(1), emit: sel('burst', ['burst', 'stream'], '방출'),
      start: num(0, 0, 1, '시작 시점'), span: num(1, 0, 1, '방출 구간'), life: num(0.5, 0.02, 1, '수명(루프비)'),
      lifeVar: num(0.3, 0, 1, '수명 편차'), area: sel('point', ['point', 'circle', 'ring', 'box', 'line'], '방출 영역'),
      x: X(), y: Y(), aw: num(8, 0, 96, '영역 폭'), ah: num(8, 0, 96, '영역 높이'),
      dirMode: sel('fixed', ['fixed', 'outward', 'inward'], '방향 모드'), angle: num(-90, -360, 360, '방향°'),
      spread: num(360, 0, 360, '퍼짐°'), speed: num(1, 0, 12, '속도(px/f)'), speedVar: num(0.5, 0, 1, '속도 편차'),
      gravity: num(0, -1, 1, '중력'), drag: num(0, 0, 0.5, '감속'), turb: num(0, 0, 6, '흔들림'),
      sizeA: num(2, 0, 16, '시작 크기'), sizeB: num(1, 0, 16, '끝 크기'),
      pshape: sel('square', ['square', 'diamond', 'shard', 'plus', 'circle', 'dot', 'streak'], '입자 모양'),
      stretch: num(1, 0, 8, '스트릭 늘림'), fade: sel('out', ['out', 'inout', 'flat', 'flicker'], '페이드'),
      bright: num(1, 0, 1, '밝기'), loop: bool(false, '루프'), ground: num(0, 0, 128, '바닥 y(px, 0=없음)'),
      bounce: num(0.35, 0, 1, '튕김'), brightVar: num(0, 0, 1, '밝기 편차') } },
    Lightning: { label: '번개', cat: 'gen', inputs: [], params: {
      x0: num(0.5, 0, 1, '시작 x'), y0: num(0.05, 0, 1, '시작 y'), x1: num(0.5, 0, 1, '끝 x'), y1: num(0.95, 0, 1, '끝 y'),
      detail: int(5, 1, 7, '분할 깊이'), jag: num(0.35, 0, 1, '꺾임'), branch: num(0.25, 0, 1, '가지 확률'),
      branchLen: num(0.35, 0, 1, '가지 길이'), seed: seed(3), rate: int(2, 0, 12, '재생성 주기(f)'),
      thick: int(1, 1, 4, '두께'), grow: num(1, 0, 1, '진행도'), intensity: num(1, 0, 1, '강도') } },
    Arc: { label: '호/참격', cat: 'gen', inputs: [], params: {
      x: X(), y: Y(), radius: num(22, 1, 96, '반경(px)'), thick: num(8, 1, 48, '두께'),
      start: num(-150, -720, 720, '시작각°'), sweep: num(220, -360, 360, '호 길이°'), head: num(1, 0, 1.5, '선두 위치'),
      tail: num(0.7, 0.01, 1, '꼬리 길이'), taper: num(1.2, 0, 4, '꼬리 가늘기'), aspect: num(1, 0.1, 2, '세로 압축'),
      rot: num(0, -360, 360, '회전°'), intensity: num(1, 0, 1, '강도') } },
    Spike: { label: '가시/고드름', cat: 'gen', inputs: [], params: {
      x0: num(0.4, 0, 1, '밑동 x'), y0: num(0.85, 0, 1, '밑동 y'), x1: num(0.6, 0, 1, '끝 x'), y1: num(0.15, 0, 1, '끝 y'),
      width: num(10, 0, 48, '밑동 두께(px)'), taper: num(1, 0, 1, '끝 뾰족함'), grow: num(1, 0, 1, '자라남'),
      base: num(0.45, 0, 1, '밑동 밝기'), tip: num(0.8, 0, 1, '끝 밝기'), facet: num(0.22, -1, 1, '면 대비(부호=밝은 쪽)'),
      ridge: num(0.12, 0, 1, '능선 하이라이트'), shine: num(-1, -1, 1.5, '빛줄기 위치(-1=끔)'), shineW: num(0.1, 0.01, 1, '빛줄기 폭'),
      intensity: num(1, 0, 1, '강도'), taperPow: num(1, 0.2, 4, '가늘어지는 곡선'), shineAmp: num(0.6, 0, 1, '빛줄기 세기') } },
    Stroke: { label: '곡선 획', cat: 'gen', inputs: [], params: {
      x0: num(0.2, -1, 2, '시작 x'), y0: num(0.5, -1, 2, '시작 y'), x1: num(0.4, -1, 2, '조절점1 x'), y1: num(0.3, -1, 2, '조절점1 y'),
      x2: num(0.6, -1, 2, '조절점2 x'), y2: num(0.7, -1, 2, '조절점2 y'), x3: num(0.8, -1, 2, '끝 x'), y3: num(0.5, -1, 2, '끝 y'),
      width: num(2, 0, 64, '두께'), taper: num(1, 0, 1, '양끝 가늘기'), from: num(0, 0, 1, '그리기 시작'), to: num(1, 0, 1, '그리기 끝'),
      span: bool(true, '두께·밝기를 그린 구간에 맞춤'), vA: num(0.6, 0, 1, '시작 밝기'), vM: num(1, 0, 1, '가운데 밝기'),
      vB: num(0.3, 0, 1, '끝 밝기'), intensity: num(1, 0, 1, '강도') } },
    Checker: { label: '체커', cat: 'gen', inputs: [], params: {
      size: num(8, 1, 64, '칸 크기(px)'), iso: bool(false, '아이소메트릭'), ox: num(0, -64, 64, '오프셋 x'), oy: num(0, -64, 64, '오프셋 y'),
      a: num(1, 0, 1, '칸 A 강도'), b: num(0, 0, 1, '칸 B 강도'), pattern: sel('checker', ['checker', 'dots'], '무늬'),
      dot: num(0.35, 0.05, 0.71, '점 반경(칸비)') } },
    Grid: { label: '그리드/판자', cat: 'gen', inputs: [], params: {
      cellW: num(8, 1, 64, '칸 폭(px)'), cellH: num(8, 1, 128, '칸 높이(px)'), gap: num(1, 0, 8, '틈(px)'),
      ox: num(0, -128, 128, '오프셋 x(px)'), oy: num(0, -128, 128, '오프셋 y(px)'), lo: num(0.3, 0, 1, '칸 강도 최소'),
      hi: num(1, 0, 1, '칸 강도 최대'), gapV: num(0.1, 0, 1, '틈 강도'), seed: seed(1) } },
    // ---- 변형 ----
    Transform: { label: '변형', cat: 'xform', inputs: IN('입력'), params: {
      tx: num(0, -96, 96, '이동 x'), ty: num(0, -96, 96, '이동 y'), sx: num(1, -4, 4, '배율 x'), sy: num(1, -4, 4, '배율 y'),
      rot: num(0, -720, 720, '회전°'), px: num(0.5, 0, 1, '피벗 x'), py: num(0.5, 0, 1, '피벗 y') } },
    Repeat: { label: '반복 배치', cat: 'xform', inputs: IN('입력'), params: {
      count: int(6, 1, 32, '개수'), px: num(0.5, 0, 1, '피벗 x'), py: num(0.5, 0, 1, '피벗 y'),
      angle0: num(0, -720, 720, '시작 회전°'), angleStep: num(60, -360, 360, '회전 간격°'), centered: bool(false, '중앙 기준 대칭'),
      dx: num(0, -64, 64, '이동 간격 x'), dy: num(0, -64, 64, '이동 간격 y'), scaleStep: num(0, -1, 1, '크기 감소'),
      fadeStep: num(0, 0, 1, '강도 감소'), delay: num(0, 0, 12, '지연(f/개)'), mode: sel('add', ['add', 'max', 'over'], '합성'),
      posX: num(-1, -1, 1, '첫 위치 x (-1=피벗)'), posY: num(-1, -1, 1, '첫 위치 y (-1=피벗)'), scale0: num(1, 0.05, 4, '첫 배율'),
      rotMin: num(0, -180, 180, '무작위 회전 최소°'), rotMax: num(0, -180, 180, '무작위 회전 최대°'), seed: seed(1),
      layout: sel('step', ['step', 'bezier'], '배치 방식'), sx: num(1, 0.05, 4, '가로 배율'), sy: num(1, 0.05, 4, '세로 배율'),
      jitter: num(0, 0, 1, '크기 무작위'), scale1: num(1, 0.05, 4, '끝 배율(곡선)'), scalePow: num(1, 0.1, 4, '배율 곡선'),
      dist: num(1, 0.2, 4, '곡선 위 분포'), bx0: num(0.5, -1, 2, '곡선 시작 x'), by0: num(0.2, -1, 2, '곡선 시작 y'),
      bx1: num(0.5, -1, 2, '조절점1 x'), by1: num(0.4, -1, 2, '조절점1 y'), bx2: num(0.5, -1, 2, '조절점2 x'),
      by2: num(0.6, -1, 2, '조절점2 y'), bx3: num(0.5, -1, 2, '곡선 끝 x'), by3: num(0.8, -1, 2, '곡선 끝 y') } },
    Echo: { label: '잔상', cat: 'xform', inputs: IN('입력'), params: {
      copies: int(3, 1, 12, '잔상 수'), step: int(1, 1, 8, '간격(f)'), decay: num(0.6, 0, 1, '감쇠') } },
    Displace: { label: '왜곡', cat: 'xform', inputs: IN('입력', '맵'), params: {
      mode: sel('dir', ['dir', 'radial', 'swirl'], '모드'), amount: num(4, -32, 32, '세기(px)'), angle: num(90, -360, 360, '방향°'),
      center: num(0.5, 0, 1, '중립값'), cx: num(0.5, 0, 1, '중심 x'), cy: num(0.5, 0, 1, '중심 y') } },
    Polar: { label: '극좌표', cat: 'xform', inputs: IN('입력'), params: {
      rIn: num(4, 0, 96, '안쪽 반경'), rOut: num(30, 1, 128, '바깥 반경'), spin: num(0, -720, 720, '회전°'),
      cx: num(0.5, 0, 1, 'cx'), cy: num(0.5, 0, 1, 'cy'), invert: bool(true, '아래→바깥') } },
    // ---- 필터 ----
    Blur: { label: '블러', cat: 'filter', inputs: IN('입력'), params: { radius: int(1, 0, 8, '반경'), passes: int(2, 1, 3, '반복') } },
    Glow: { label: '글로우', cat: 'filter', inputs: IN('입력'), params: { radius: int(2, 1, 8, '반경'), strength: num(1, 0, 4, '세기') } },
    Levels: { label: '레벨/계조', cat: 'filter', inputs: IN('입력'), params: {
      lo: num(0, 0, 1, '하한'), hi: num(1, 0, 1, '상한'), gamma: num(1, 0.1, 4, '감마'), steps: int(0, 0, 16, '계조 수(0=연속)') } },
    Dither: { label: '디더', cat: 'filter', inputs: IN('입력'), params: {
      levels: int(4, 2, 12, '단계'), pattern: sel('bayer4', ['bayer4', 'bayer2'], '패턴'), strength: num(1, 0, 1, '세기') } },
    Pixelate: { label: '픽셀화', cat: 'filter', inputs: IN('입력'), params: { block: int(2, 1, 8, '블록') } },
    Outline: { label: '외곽선', cat: 'filter', inputs: IN('입력', '마스크(선택)'), params: {
      color: color('#10142e', '색'), threshold: num(0.5, 0, 1, '기준 알파'), width: int(1, 1, 3, '두께'),
      corners: bool(false, '대각 포함'), mode: sel('outer', ['outer', 'inner'], '위치') } },
    // ---- 합성 ----
    Blend: { label: '합성', cat: 'comp', inputs: IN('아래 A', '위 B'), params: {
      mode: sel('over', ['over', 'add', 'screen', 'max', 'multiply', 'subtract'], '모드'), opacity: num(1, 0, 1, 'B 불투명도') } },
    Mask: { label: '마스크', cat: 'comp', inputs: IN('입력', '마스크'), params: {
      mode: sel('multiply', ['multiply', 'cutout'], '모드'), strength: num(1, 0, 1, '세기') } },
    // ---- 색 ----
    Palette: { label: '팔레트 맵', cat: 'color', inputs: IN('강도'), params: {
      colors: palette(['#4a0d12', '#a3231b', '#e8591c', '#ffb030', '#fff1b8'], '색 램프'), cutoff: num(0.1, 0, 1, '투명 컷'),
      shift: num(0, -1, 1, '밴드 이동'), mode: sel('bands', ['bands', 'smooth'], '보간'), key: sel('alpha', ['alpha', 'luma'], '기준'),
      opacity: num(1, 0, 1, '불투명도') } },
    Tint: { label: '틴트', cat: 'color', inputs: IN('입력', '마스크(선택)'), params: {
      color: color('#ffffff', '색'), amount: num(1, 0, 1, '섞기'), bright: num(1, 0, 3, '밝기'), opacity: num(1, 0, 1, '불투명도') } },
    Quantize: { label: '팔레트 고정', cat: 'color', inputs: IN('입력'), params: {
      colors: palette(['#181425', '#262b44', '#3a4466', '#5a6988', '#8b9bb4', '#c0cbdc', '#ffffff', '#733e39', '#be4a2f', '#e43b44',
        '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#193c3e', '#124e89', '#0099db', '#2ce8f5', '#68386c', '#b55088', '#f6757a'], '허용 색 (최대 32)'),
      alpha: sel('keep', ['keep', 'hard'], '알파'), threshold: num(0.5, 0, 1, '하드 알파 기준') } },
    Output: { label: '출력', cat: 'out', inputs: IN('입력'), params: {
      alpha: sel('hard', ['hard', 'soft'], '알파'), threshold: num(0.5, 0, 1, '하드 알파 기준') } },
  };

  const CATS = { gen: '생성', xform: '변형', filter: '필터', comp: '합성', color: '색', out: '출력' };
  const CAT_COLORS = { gen: '#5fc6e8', xform: '#b48cff', filter: '#7fd99a', comp: '#f0b45a', color: '#ef6f9a', out: '#e8e8ee' };

  // ---------- 수학 / 난수 ----------
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const DEG = Math.PI / 180;
  function mulberry(a) {
    a = (a >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash3(x, y, z) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function hexToRgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(h || ''));
    if (!m) return [1, 1, 1];
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // ---------- 이징 / 애니메이션 ----------
  const EASE = {
    linear: (t) => t,
    in: (t) => t * t,
    out: (t) => 1 - (1 - t) * (1 - t),
    inout: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    in3: (t) => t * t * t,
    out3: (t) => 1 - Math.pow(1 - t, 3),
    pulse: (t) => Math.sin(Math.PI * t),               // 올라갔다 원래 값으로 돌아옴
    wave: (t) => t + Math.sin(t * Math.PI * 3) * 0.18 * (1 - t), // 흔들리며 도착
    step: (t) => (t < 1 ? 0 : 1),                      // 다음 키까지 유지
  };
  function isAnim(v) { return v && typeof v === 'object' && !Array.isArray(v) && ('k' in v || 'a' in v); }
  function normTime(f, settings) {
    const F = settings.frames;
    return settings.loop ? f / F : f / Math.max(1, F - 1);
  }
  function evalAnim(v, f, settings) {
    if (!isAnim(v)) return v;
    if (Array.isArray(v.k)) {
      const k = v.k;
      if (!k.length) return 0;
      if (f <= k[0][0]) return k[0][1];
      for (let i = 0; i < k.length - 1; i++) {
        const a = k[i], b = k[i + 1];
        if (f >= a[0] && f <= b[0]) {
          const t = b[0] === a[0] ? 1 : (f - a[0]) / (b[0] - a[0]);
          const e = EASE[a[2]] || EASE.linear;
          return lerp(a[1], b[1], e(t));
        }
      }
      return k[k.length - 1][1];
    }
    const t = normTime(f, settings);
    const t0 = v.t0 ?? 0, t1 = v.t1 ?? 1;
    const u = t1 <= t0 ? (t >= t1 ? 1 : 0) : clamp((t - t0) / (t1 - t0), 0, 1);
    return lerp(v.a, v.b, (EASE[v.e] || EASE.linear)(u));
  }

  // ---------- 버퍼 ----------
  const newBuf = (N) => new Float32Array(N * N * 4);
  function sampleNearest(src, N, x, y, out, o) {
    const ix = Math.floor(x), iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= N || iy >= N) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; return; }
    const i = (iy * N + ix) * 4;
    out[o] = src[i]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + 2]; out[o + 3] = src[i + 3];
  }
  function putMax(buf, N, x, y, v) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = (y * N + x) * 4;
    if (v > buf[i + 3]) { buf[i] = buf[i + 1] = buf[i + 2] = buf[i + 3] = v; }
  }
  function blendInto(dst, src, mode, op) {
    for (let i = 0; i < dst.length; i += 4) {
      const ba = src[i + 3] * op;
      if (ba <= 0 && mode !== 'multiply') continue;
      const br = src[i] * op, bg = src[i + 1] * op, bb = src[i + 2] * op;
      const ar = dst[i], ag = dst[i + 1], ab = dst[i + 2], aa = dst[i + 3];
      switch (mode) {
        case 'add':
          dst[i] = Math.min(1, ar + br); dst[i + 1] = Math.min(1, ag + bg); dst[i + 2] = Math.min(1, ab + bb); dst[i + 3] = Math.min(1, aa + ba); break;
        case 'screen':
          dst[i] = ar + br - ar * br; dst[i + 1] = ag + bg - ag * bg; dst[i + 2] = ab + bb - ab * bb; dst[i + 3] = aa + ba - aa * ba; break;
        case 'max':
          dst[i] = Math.max(ar, br); dst[i + 1] = Math.max(ag, bg); dst[i + 2] = Math.max(ab, bb); dst[i + 3] = Math.max(aa, ba); break;
        case 'multiply':
          dst[i] = ar * (1 - ba + br); dst[i + 1] = ag * (1 - ba + bg); dst[i + 2] = ab * (1 - ba + bb); break;
        case 'subtract': {
          const na = Math.max(0, aa - ba);
          dst[i] = Math.min(na, Math.max(0, ar - br)); dst[i + 1] = Math.min(na, Math.max(0, ag - bg)); dst[i + 2] = Math.min(na, Math.max(0, ab - bb)); dst[i + 3] = na; break;
        }
        default: { // over
          const k = 1 - ba;
          dst[i] = br + ar * k; dst[i + 1] = bg + ag * k; dst[i + 2] = bb + ab * k; dst[i + 3] = ba + aa * k;
        }
      }
    }
    return dst;
  }
  function boxBlur(src, N, r) {
    if (r <= 0) return src.slice();
    const tmp = newBuf(N), out = newBuf(N), w = 2 * r + 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k; if (xx < 0 || xx >= N) continue;
        const i = (y * N + xx) * 4; s0 += src[i]; s1 += src[i + 1]; s2 += src[i + 2]; s3 += src[i + 3];
      }
      const o = (y * N + x) * 4; tmp[o] = s0 / w; tmp[o + 1] = s1 / w; tmp[o + 2] = s2 / w; tmp[o + 3] = s3 / w;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k; if (yy < 0 || yy >= N) continue;
        const i = (yy * N + x) * 4; s0 += tmp[i]; s1 += tmp[i + 1]; s2 += tmp[i + 2]; s3 += tmp[i + 3];
      }
      const o = (y * N + x) * 4; out[o] = s0 / w; out[o + 1] = s1 / w; out[o + 2] = s2 / w; out[o + 3] = s3 / w;
    }
    return out;
  }
  // 아핀 역변환 샘플링: 출력 좌표 p → 입력 좌표 q
  function affine(src, N, opt, intensity = 1) {
    const { px, py, tx, ty, sx, sy, rot } = opt;
    const out = newBuf(N);
    if (Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4) return out;
    const c = Math.cos(-rot * DEG), s = Math.sin(-rot * DEG);
    const tmp = [0, 0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = x + 0.5 - px - tx, dy = y + 0.5 - py - ty;
      let rx = dx * c - dy * s, ry = dx * s + dy * c;
      rx /= sx; ry /= sy;
      sampleNearest(src, N, rx + px, ry + py, tmp, 0);
      if (tmp[3] <= 0) continue;
      const o = (y * N + x) * 4;
      out[o] = tmp[0] * intensity; out[o + 1] = tmp[1] * intensity; out[o + 2] = tmp[2] * intensity; out[o + 3] = tmp[3] * intensity;
    }
    return out;
  }

  // ---------- SDF ----------
  function sdPolygon(v, px, py) {
    let d = Infinity, inside = false;
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const ax = v[j][0], ay = v[j][1], bx = v[i][0], by = v[i][1];
      const ex = bx - ax, ey = by - ay, wx = px - ax, wy = py - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
      const qx = wx - ex * t, qy = wy - ey * t;
      d = Math.min(d, qx * qx + qy * qy);
      if ((ay > py) !== (by > py) && px < (bx - ax) * (py - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside ? -Math.sqrt(d) : Math.sqrt(d);
  }
  function shapeVerts(shape, r, r2, n) {
    const v = [];
    if (shape === 'polygon') for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; v.push([Math.cos(a) * r, Math.sin(a) * r]); }
    else if (shape === 'star') for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r * Math.max(0.05, r2) : r; v.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
    else if (shape === 'diamond') v.push([0, -r], [r, 0], [0, r], [-r, 0]);
    else if (shape === 'shard') { const w = r * Math.max(0.08, r2) ; v.push([0, -r], [w * 0.9, -r * 0.05], [w * 0.25, r * 0.75], [-w * 0.35, r * 0.45], [-w * 0.7, -r * 0.2]); }
    return v;
  }
  const sdBox = (x, y, hx, hy) => { const qx = Math.abs(x) - hx, qy = Math.abs(y) - hy; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0); };

  // ---------- 노이즈 ----------
  function valueNoise(x, y, px, py, sd) { // 주기 px, py 로 타일링
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (a, p) => ((a % p) + p) % p;
    const h = (i, j) => hash3(m(i, px), m(j, py), sd);
    return lerp(lerp(h(x0, y0), h(x0 + 1, y0), ux), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), ux), uy);
  }
  function worley(x, y, px, py, sd) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let d1 = 9, d2 = 9;
    const m = (a, p) => ((a % p) + p) % p;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = x0 + i, cy = y0 + j;
      const fx = cx + hash3(m(cx, px), m(cy, py), sd), fy = cy + hash3(m(cx, px), m(cy, py), sd + 77);
      const d = Math.hypot(x - fx, y - fy);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return [d1, d2];
  }

  // ---------- 노드 구현 ----------
  const IMPL = {};

  IMPL.Shape = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    const r = P.size; if (r <= 0 || P.intensity <= 0) return out;
    const cx = P.x * N, cy = P.y * N, c = Math.cos(-P.rot * DEG), s = Math.sin(-P.rot * DEG);
    const verts = shapeVerts(P.shape, r, P.size2, P.points);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx0 = x + 0.5 - cx, dy0 = y + 0.5 - cy;
      const dx = dx0 * c - dy0 * s, dy = (dx0 * s + dy0 * c) / P.aspect;
      const len = Math.hypot(dx, dy);
      let d;
      switch (P.shape) {
        case 'ring': { const th = Math.max(1, r * P.size2); d = Math.abs(len - (r - th / 2)) - th / 2; break; }
        case 'square': d = Math.max(Math.abs(dx), Math.abs(dy)) - r; break;
        case 'crescent': { const off = r * (0.25 + P.size2 * 0.9); d = Math.max(len - r, -(Math.hypot(dx - off, dy + off * 0.25) - r * 0.92)); break; }
        case 'cross': { const w = Math.max(0.5, r * P.size2 * 0.5); d = Math.min(sdBox(dx, dy, r, w), sdBox(dx, dy, w, r)); break; }
        case 'polygon': case 'star': case 'diamond': case 'shard': d = sdPolygon(verts, dx, dy); break;
        default: d = len - r;
      }
      if (P.stroke > 0) d = Math.abs(d + P.stroke / 2) - P.stroke / 2;
      if (d > 0) continue;
      const v = P.intensity * (1 - P.falloff * clamp(len / r, 0, 1));
      const o = (y * N + x) * 4; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = v;
    }
    return out;
  };

  IMPL.Noise = (ctx, P) => {
    const N = ctx.N, out = newBuf(N), t = ctx.t;
    const sx = P.scaleX, sy = P.scaleY;
    const ox = P.scrollX * t * sx, oy = P.scrollY * t * sy;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * sx - ox, w = (y + 0.5) / N * sy - oy;
      let v;
      if (P.type === 'cells' || P.type === 'fractures') {
        const [d1, d2] = worley(u, w, sx, sy, P.seed);
        v = P.type === 'cells' ? 1 - clamp(d1, 0, 1) : clamp((d2 - d1) * 2.2, 0, 1);
        if (P.type === 'fractures') v = 1 - v;
      } else {
        let amp = 1, tot = 0, fr = 1; v = 0;
        for (let o = 0; o < P.octaves; o++) {
          let n = valueNoise(u * fr, w * fr, sx * fr, sy * fr, P.seed + o * 101);
          if (P.type === 'ridged') n = 1 - Math.abs(n * 2 - 1);
          v += n * amp; tot += amp; amp *= 0.5; fr *= 2;
        }
        v /= tot;
      }
      v = clamp((v - 0.5) * P.contrast + 0.5 + P.bias, 0, 1);
      const i = (y * N + x) * 4; out[i] = out[i + 1] = out[i + 2] = out[i + 3] = v;
    }
    return out;
  };

  IMPL.Gradient = (ctx, P) => {
    const N = ctx.N, out = newBuf(N), cx = P.x * N, cy = P.y * N;
    const ca = Math.cos(P.angle * DEG), sa = Math.sin(P.angle * DEG);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) / P.aspect;
      let v;
      switch (P.type) {
        case 'radial': v = 1 - Math.hypot(dx, dy) / P.radius; break;
        case 'angular': v = (((Math.atan2(dy, dx) / DEG - P.angle) % 360) + 360) % 360 / 360; break;
        case 'diamond': v = 1 - (Math.abs(dx) + Math.abs(dy)) / P.radius; break;
        default: v = 0.5 + (dx * ca + dy * sa) / (2 * P.radius);
      }
      v += P.offset;
      v = P.repeat ? v - Math.floor(v) : clamp(v, 0, 1);
      if (P.invert) v = 1 - v;
      const i = (y * N + x) * 4; out[i] = out[i + 1] = out[i + 2] = out[i + 3] = v;
    }
    return out;
  };

  function drawLine(buf, N, x0, y0, x1, y1, th, v) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    const h = Math.floor((th - 1) / 2), h2 = th - 1 - h;
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor(lerp(x0, x1, i / steps)), y = Math.floor(lerp(y0, y1, i / steps));
      for (let a = -h; a <= h2; a++) for (let b = -h; b <= h2; b++) putMax(buf, N, x + a, y + b, typeof v === 'function' ? v(i / steps) : v);
    }
  }
  function stampParticle(buf, N, shape, x, y, size, v, vx, vy, stretch) {
    const s = Math.max(0, size);
    if (shape === 'dot' || s < 1) { putMax(buf, N, x, y, v); return; }
    const r = s / 2;
    if (shape === 'streak' || shape === 'shard') {
      const sp = Math.hypot(vx, vy) || 1, ux = vx / sp, uy = vy / sp;
      const L = shape === 'streak' ? Math.max(1, sp * stretch * 2 + s) : s * (1 + stretch);
      if (shape === 'streak') {
        drawLine(buf, N, x, y, x - ux * L, y - uy * L, Math.max(1, Math.round(s * 0.5)), (t) => v * (1 - t * 0.7));
        return;
      }
      const R = Math.ceil(L);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const a = i * ux + j * uy, b = -i * uy + j * ux;
        if (Math.abs(a) / (L / 2) + Math.abs(b) / Math.max(0.6, r * 0.6) <= 1) putMax(buf, N, x + i, y + j, v);
      }
      return;
    }
    const R = Math.ceil(r);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const cx = i, cy = j; let inside;
      switch (shape) {
        case 'diamond': inside = Math.abs(cx) + Math.abs(cy) <= r; break;
        case 'plus': inside = (Math.abs(cx) <= Math.max(0, r / 3) && Math.abs(cy) <= r) || (Math.abs(cy) <= Math.max(0, r / 3) && Math.abs(cx) <= r); break;
        case 'circle': inside = cx * cx + cy * cy <= r * r + 0.25; break;
        default: inside = cx >= -r && cx < r && cy >= -r && cy < r;
      }
      if (inside) putMax(buf, N, x + i, y + j, v);
    }
  }

  IMPL.Particles = (ctx, P) => {
    const N = ctx.N, F = ctx.F, out = newBuf(N), f = ctx.f, k = N / 64;
    const rnd = mulberry(P.seed * 9301 + 49297);
    const cx = P.x * N, cy = P.y * N;
    for (let i = 0; i < P.count; i++) {
      const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), r5 = rnd(), r6 = rnd(), r7 = rnd(), r8 = rnd();
      let spawn = P.start * F;
      if (P.emit === 'stream') spawn += P.span * F * ((i + r7 * 0.8) / P.count);
      const L = Math.max(1, P.life * F * (1 + P.lifeVar * (r1 * 2 - 1)));
      let age = f - spawn;
      if (P.loop) age = ((age % F) + F) % F;
      if (age < 0 || age >= L) continue;
      // 방출 위치
      let x = cx, y = cy;
      const ang = r2 * Math.PI * 2;
      switch (P.area) {
        case 'circle': { const rr = Math.sqrt(r3); x += Math.cos(ang) * P.aw / 2 * rr; y += Math.sin(ang) * P.ah / 2 * rr; break; }
        case 'ring': x += Math.cos(ang) * P.aw / 2; y += Math.sin(ang) * P.ah / 2; break;
        case 'box': x += (r3 - 0.5) * P.aw; y += (r4 - 0.5) * P.ah; break;
        case 'line': x += (r3 - 0.5) * P.aw; break;
      }
      // 방향
      let dir = (P.angle + (r5 - 0.5) * P.spread) * DEG;
      if (P.dirMode !== 'fixed') {
        const dx = x - cx, dy = y - cy;
        if (Math.hypot(dx, dy) > 0.01) {
          dir = Math.atan2(dy, dx) + (r5 - 0.5) * Math.min(P.spread, 60) * DEG;
          if (P.dirMode === 'inward') dir += Math.PI;
        } else dir = r5 * Math.PI * 2;
      }
      const spd = P.speed * k * (1 + P.speedVar * (r6 * 2 - 1));
      let vx = Math.cos(dir) * spd, vy = Math.sin(dir) * spd;
      const g = P.gravity * 0.22 * k, grnd = P.ground > 0 ? P.ground * k : 0;
      const steps = Math.floor(age);
      for (let s = 0; s < steps; s++) {
        x += vx; y += vy;
        vy += g; vx *= 1 - P.drag; vy *= 1 - P.drag;
        if (P.turb > 0) { vx += (hash3(i, s, P.seed) - 0.5) * P.turb * 0.25 * k; vy += (hash3(i, s, P.seed + 1) - 0.5) * P.turb * 0.25 * k; }
        if (grnd && y > grnd) { y = grnd; vy = -Math.abs(vy) * P.bounce; vx *= 0.75; }
      }
      const u = age / L;
      let fade;
      switch (P.fade) {
        case 'inout': fade = Math.sin(Math.PI * Math.min(1, u + 0.5 / L)); break;
        case 'flat': fade = 1; break;
        case 'flicker': fade = (hash3(i, f, P.seed + 5) > 0.35 ? 1 : 0.35) * (1 - u * 0.6); break;
        default: fade = 1 - u;
      }
      const v = clamp(P.bright * (1 - P.brightVar * r8) * fade, 0, 1);
      if (v <= 0) continue;
      stampParticle(out, N, P.pshape, Math.floor(x), Math.floor(y), lerp(P.sizeA, P.sizeB, u), v, vx, vy, P.stretch);
    }
    return out;
  };

  IMPL.Lightning = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    if (P.intensity <= 0 || P.grow <= 0) return out;
    const epoch = P.rate > 0 ? Math.floor(ctx.f / P.rate) : 0;
    const rnd = mulberry(P.seed * 7919 + epoch * 104729 + 1);
    const segs = [];
    function bolt(ax, ay, bx, by, depth, level, order0, order1) {
      if (depth <= 0) { segs.push([ax, ay, bx, by, level, order0, order1]); return; }
      const L = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / (L || 1), ny = (bx - ax) / (L || 1);
      const off = (rnd() - 0.5) * P.jag * L;
      const mx = (ax + bx) / 2 + nx * off, my = (ay + by) / 2 + ny * off;
      const om = (order0 + order1) / 2;
      bolt(ax, ay, mx, my, depth - 1, level, order0, om);
      bolt(mx, my, bx, by, depth - 1, level, om, order1);
      if (level < 2 && depth > 1 && rnd() < P.branch) {
        const a = Math.atan2(by - ay, bx - ax) + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.5);
        const bl = L * P.branchLen * 1.6;
        bolt(mx, my, mx + Math.cos(a) * bl, my + Math.sin(a) * bl, depth - 2, level + 1, om, om + (order1 - order0) * 0.5);
      }
    }
    bolt(P.x0 * N, P.y0 * N, P.x1 * N, P.y1 * N, P.detail, 0, 0, 1);
    for (const [ax, ay, bx, by, level, o0, o1] of segs) {
      if (o0 > P.grow) continue;
      let ex = bx, ey = by;
      if (o1 > P.grow) { const t = (P.grow - o0) / (o1 - o0); ex = lerp(ax, bx, t); ey = lerp(ay, by, t); }
      const th = Math.max(1, P.thick - level);
      drawLine(out, N, ax, ay, ex, ey, th, P.intensity * (level ? 0.6 : 1));
    }
    return out;
  };

  IMPL.Arc = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    if (P.intensity <= 0) return out;
    const cx = P.x * N, cy = P.y * N, c = Math.cos(-P.rot * DEG), s = Math.sin(-P.rot * DEG);
    const sw = P.sweep, sgn = sw < 0 ? -1 : 1, asw = Math.abs(sw) || 1e-6;
    const head = Math.min(P.head, 1), tailStart = P.head - P.tail;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx0 = x + 0.5 - cx, dy0 = y + 0.5 - cy;
      const dx = dx0 * c - dy0 * s, dy = (dx0 * s + dy0 * c) / P.aspect;
      const r = Math.hypot(dx, dy);
      if (r > P.radius + 0.5) continue;
      let a = Math.atan2(dy, dx) / DEG - P.start;
      a = sgn > 0 ? ((a % 360) + 360) % 360 : ((-a % 360) + 360) % 360;
      const u = a / asw;
      if (u > head || u < Math.max(0, tailStart)) continue;
      const sPos = clamp((u - tailStart) / P.tail, 0, 1);
      const w = Math.max(1, P.thick * Math.pow(sPos, P.taper));
      if (r < P.radius - w) continue;
      const v = P.intensity * (0.4 + 0.6 * sPos) * (1 - 0.35 * clamp((P.radius - r) / Math.max(1, w), 0, 1));
      const o = (y * N + x) * 4; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = v;
    }
    return out;
  };

  IMPL.Spike = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    const bx = P.x0 * N, by = P.y0 * N, txx = lerp(bx, P.x1 * N, P.grow), tyy = lerp(by, P.y1 * N, P.grow);
    const L = Math.hypot(txx - bx, tyy - by);
    if (L < 0.5 || P.width <= 0 || P.intensity <= 0) return out;
    const ux = (txx - bx) / L, uy = (tyy - by) / L;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const wx = x + 0.5 - bx, wy = y + 0.5 - by;
      const along = wx * ux + wy * uy, side = -wx * uy + wy * ux;
      const u = along / L;
      if (u < 0 || u > 1) continue;
      const hw = (P.width / 2) * (1 - P.taper * Math.pow(u, P.taperPow));
      if (Math.abs(side) > Math.max(0.5, hw) || hw <= 0.05) continue;
      let v = lerp(P.base, P.tip, u);
      v += P.facet * 0.5 * (side >= 0 ? 1 : -1);
      if (Math.abs(side) < 0.75) v += P.ridge;
      if (P.shine >= 0) v += P.shineAmp * Math.max(0, 1 - Math.abs(u - P.shine) / P.shineW);
      v = clamp(v, 0.02, 1) * P.intensity;
      const o = (y * N + x) * 4; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = v;
    }
    return out;
  };

  IMPL.Stroke = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    if (P.to <= P.from || P.intensity <= 0) return out;
    const pts = [[P.x0, P.y0], [P.x1, P.y1], [P.x2, P.y2], [P.x3, P.y3]].map(([a, b]) => [a * N, b * N]);
    const bez = (t) => {
      const m = 1 - t;
      return [0, 1].map((k) => m * m * m * pts[0][k] + 3 * m * m * t * pts[1][k] + 3 * m * t * t * pts[2][k] + t * t * t * pts[3][k]);
    };
    const steps = Math.ceil(N * 3 * (P.to - P.from)) + 2;
    for (let i = 0; i <= steps; i++) {
      const t = lerp(P.from, P.to, i / steps);
      const s = P.span ? i / steps : t;
      const w = P.width * lerp(1, Math.sin(Math.PI * clamp(s, 0, 1)), P.taper);
      const v = (s < 0.5 ? lerp(P.vA, P.vM, s * 2) : lerp(P.vM, P.vB, (s - 0.5) * 2)) * P.intensity;
      const [x, y] = bez(t);
      if (P.width <= 0) continue;
      const r = Math.max(0.5, w / 2), R = Math.ceil(r);
      for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) {
        if (k * k + j * j <= r * r + 0.3) putMax(out, N, Math.floor(x) + k, Math.floor(y) + j, v);
      }
    }
    return out;
  };

  IMPL.Checker = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let u = x + 0.5 - P.ox, w = y + 0.5 - P.oy;
      if (P.iso) { const a = u / 2 + w, b = w - u / 2; u = a; w = b; }
      const cu = Math.floor(u / P.size), cw = Math.floor(w / P.size);
      let v;
      if (P.pattern === 'dots') {
        const fu = u / P.size - cu - 0.5, fw = w / P.size - cw - 0.5;
        v = Math.hypot(fu, fw) <= P.dot ? P.a : P.b;
      } else v = ((cu + cw) & 1) ? P.b : P.a;
      const i = (y * N + x) * 4; out[i] = out[i + 1] = out[i + 2] = out[i + 3] = v;
    }
    return out;
  };

  IMPL.Grid = (ctx, P) => {
    const N = ctx.N, out = newBuf(N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x - P.ox, w = y - P.oy;
      const cu = Math.floor(u / P.cellW), cw = Math.floor(w / P.cellH);
      const fu = u - cu * P.cellW, fw = w - cw * P.cellH;
      const v = (fu < P.gap || fw < P.gap) ? P.gapV : lerp(P.lo, P.hi, hash3(cu, cw, P.seed));
      const i = (y * N + x) * 4; out[i] = out[i + 1] = out[i + 2] = out[i + 3] = v;
    }
    return out;
  };

  IMPL.Transform = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0);
    if (!src) return newBuf(N);
    return affine(src, N, { px: P.px * N, py: P.py * N, tx: P.tx, ty: P.ty, sx: P.sx, sy: P.sy, rot: P.rot });
  };

  IMPL.Repeat = (ctx, P, inp, inpAt) => {
    const N = ctx.N, F = ctx.F, out = newBuf(N);
    const rnd = mulberry(P.seed * 31337 + 7);
    const pvx = P.px * N, pvy = P.py * N;
    const ox = P.posX < 0 ? pvx : P.posX * N, oy = P.posY < 0 ? pvy : P.posY * N;
    const n = P.count, layers = [];
    const B = [[P.bx0, P.by0], [P.bx1, P.by1], [P.bx2, P.by2], [P.bx3, P.by3]];
    for (let i = 0; i < n; i++) {
      const rr = rnd(), rj = rnd();
      const k = P.centered ? i - (n - 1) / 2 : i;
      let rot = P.angle0 + k * P.angleStep + lerp(P.rotMin, P.rotMax, rr);
      let sc, tx, ty;
      if (P.layout === 'bezier') {
        const u = n > 1 ? Math.pow(i / (n - 1), P.dist) : 0, m = 1 - u;
        const bx = m * m * m * B[0][0] + 3 * m * m * u * B[1][0] + 3 * m * u * u * B[2][0] + u * u * u * B[3][0];
        const by = m * m * m * B[0][1] + 3 * m * m * u * B[1][1] + 3 * m * u * u * B[2][1] + u * u * u * B[3][1];
        sc = lerp(P.scale0, P.scale1, Math.pow(u, P.scalePow));
        tx = bx * N - pvx; ty = by * N - pvy;
      } else {
        sc = P.scale0 * Math.max(0, 1 - P.scaleStep * Math.abs(k));
        tx = ox - pvx + k * P.dx; ty = oy - pvy + k * P.dy;
      }
      sc *= 1 + (rj - 0.5) * P.jitter;
      const fade = Math.pow(1 - P.fadeStep, Math.abs(k));
      let fr = ctx.f - Math.round(i * P.delay);
      if (fr < 0) { if (ctx.loop) fr = ((fr % F) + F) % F; else continue; }
      const src = P.delay ? inpAt(0, fr) : inp(0);
      if (!src || fade <= 0 || sc <= 0) continue;
      layers.push(affine(src, N, { px: pvx, py: pvy, tx, ty, sx: sc * P.sx, sy: sc * P.sy, rot }, fade));
    }
    if (P.mode === 'over') layers.reverse();
    for (const l of layers) blendInto(out, l, P.mode, 1);
    return out;
  };

  IMPL.Echo = (ctx, P, inp, inpAt) => {
    const N = ctx.N, F = ctx.F, out = newBuf(N);
    for (let i = P.copies; i >= 0; i--) {
      let fr = ctx.f - i * P.step;
      if (fr < 0) { if (ctx.loop) fr = ((fr % F) + F) % F; else continue; }
      const src = i === 0 ? inp(0) : inpAt(0, fr);
      if (!src) continue;
      blendInto(out, src, 'over', Math.pow(P.decay, i));
    }
    return out;
  };

  IMPL.Displace = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0), map = inp(1), out = newBuf(N);
    if (!src) return out;
    if (!map) return src.slice();
    const tmp = [0, 0, 0, 0], ca = Math.cos(P.angle * DEG), sa = Math.sin(P.angle * DEG);
    const cx = P.cx * N, cy = P.cy * N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const m = (map[i + 3] > 0 ? (map[i] + map[i + 1] + map[i + 2]) / 3 / map[i + 3] * map[i + 3] : 0);
      const d = (m - P.center) * P.amount;
      let ox, oy;
      if (P.mode === 'dir') { ox = ca * d; oy = sa * d; } else {
        let dx = x + 0.5 - cx, dy = y + 0.5 - cy; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        if (P.mode === 'radial') { ox = dx * d; oy = dy * d; } else { ox = -dy * d; oy = dx * d; }
      }
      sampleNearest(src, N, x + 0.5 - ox, y + 0.5 - oy, tmp, 0);
      out[i] = tmp[0]; out[i + 1] = tmp[1]; out[i + 2] = tmp[2]; out[i + 3] = tmp[3];
    }
    return out;
  };

  IMPL.Polar = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0), out = newBuf(N);
    if (!src) return out;
    const tmp = [0, 0, 0, 0], cx = P.cx * N, cy = P.cy * N, span = Math.max(0.5, P.rOut - P.rIn);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, r = Math.hypot(dx, dy);
      if (r < P.rIn || r > P.rOut) continue;
      let a = (Math.atan2(dy, dx) / DEG + 90 - P.spin) / 360; a -= Math.floor(a);
      const v = (r - P.rIn) / span;
      sampleNearest(src, N, a * N, (P.invert ? v : 1 - v) * (N - 0.001), tmp, 0);
      const i = (y * N + x) * 4; out[i] = tmp[0]; out[i + 1] = tmp[1]; out[i + 2] = tmp[2]; out[i + 3] = tmp[3];
    }
    return out;
  };

  IMPL.Blur = (ctx, P, inp) => {
    let b = inp(0); if (!b) return newBuf(ctx.N);
    for (let i = 0; i < P.passes; i++) b = boxBlur(b, ctx.N, P.radius);
    return b;
  };
  IMPL.Glow = (ctx, P, inp) => {
    const src = inp(0); if (!src) return newBuf(ctx.N);
    let g = boxBlur(boxBlur(src, ctx.N, P.radius), ctx.N, P.radius);
    const out = new Float32Array(g.length);
    for (let i = 0; i < g.length; i++) out[i] = g[i] * P.strength;
    for (let i = 0; i < out.length; i += 4) out[i + 3] = Math.min(1, out[i + 3]);
    blendInto(out, src, 'over', 1);
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i]);
    return out;
  };
  IMPL.Levels = (ctx, P, inp) => {
    const src = inp(0); if (!src) return newBuf(ctx.N);
    const out = new Float32Array(src.length), d = Math.max(1e-4, P.hi - P.lo);
    const f = (v) => {
      let t = clamp((v - P.lo) / d, 0, 1); t = Math.pow(t, 1 / P.gamma);
      if (P.steps > 0) t = Math.round(t * P.steps) / P.steps;
      return t;
    };
    for (let i = 0; i < src.length; i += 4) {
      const a = src[i + 3]; if (a <= 0) continue;
      const na = f(a);
      out[i] = f(src[i] / a) * na; out[i + 1] = f(src[i + 1] / a) * na; out[i + 2] = f(src[i + 2] / a) * na; out[i + 3] = na;
    }
    return out;
  };
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
  const BAYER2 = [0, 2, 3, 1].map((v) => (v + 0.5) / 4 - 0.5);
  IMPL.Dither = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0); if (!src) return newBuf(N);
    const out = new Float32Array(src.length), L = P.levels - 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, a = src[i + 3]; if (a <= 0) continue;
      const th = (P.pattern === 'bayer2' ? BAYER2[(y & 1) * 2 + (x & 1)] : BAYER4[(y & 3) * 4 + (x & 3)]) * P.strength;
      const q = (v) => clamp(Math.round(v * L + th) / L, 0, 1);
      const na = q(a);
      out[i] = q(src[i] / a) * na; out[i + 1] = q(src[i + 1] / a) * na; out[i + 2] = q(src[i + 2] / a) * na; out[i + 3] = na;
    }
    return out;
  };
  IMPL.Pixelate = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0); if (!src) return newBuf(N);
    const b = P.block; if (b <= 1) return src.slice();
    const out = newBuf(N);
    for (let by = 0; by < N; by += b) for (let bx = 0; bx < N; bx += b) {
      const s = [0, 0, 0, 0]; let n = 0;
      for (let y = by; y < Math.min(N, by + b); y++) for (let x = bx; x < Math.min(N, bx + b); x++) {
        const i = (y * N + x) * 4; s[0] += src[i]; s[1] += src[i + 1]; s[2] += src[i + 2]; s[3] += src[i + 3]; n++;
      }
      for (let y = by; y < Math.min(N, by + b); y++) for (let x = bx; x < Math.min(N, bx + b); x++) {
        const i = (y * N + x) * 4; out[i] = s[0] / n; out[i + 1] = s[1] / n; out[i + 2] = s[2] / n; out[i + 3] = s[3] / n;
      }
    }
    return out;
  };
  IMPL.Outline = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0); if (!src) return newBuf(N);
    const mask = inp(1), out = src.slice(), [r, g, b] = hexToRgb(P.color);
    const solid = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) solid[i] = src[i * 4 + 3] >= P.threshold && src[i * 4 + 3] > 0 ? 1 : 0;
    const W = P.width;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const idx = y * N + x;
      if (mask && mask[idx * 4 + 3] <= 0.01) continue;
      const want = P.mode === 'outer' ? 0 : 1;
      if (solid[idx] !== want) continue;
      let hit = false;
      for (let j = -W; j <= W && !hit; j++) for (let i = -W; i <= W; i++) {
        if (!i && !j) continue;
        if (!P.corners && Math.abs(i) + Math.abs(j) > W) continue;
        const xx = x + i, yy = y + j;
        const s = xx < 0 || yy < 0 || xx >= N || yy >= N ? 0 : solid[yy * N + xx];
        if (s !== want) { hit = true; break; }
      }
      if (!hit) continue;
      const o = idx * 4; out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 1;
    }
    return out;
  };
  IMPL.Blend = (ctx, P, inp) => {
    const a = inp(0), b = inp(1), N = ctx.N;
    const out = a ? a.slice() : newBuf(N);
    if (b) blendInto(out, b, P.mode, P.opacity);
    return out;
  };
  IMPL.Mask = (ctx, P, inp) => {
    const src = inp(0), m = inp(1); if (!src) return newBuf(ctx.N);
    if (!m) return src.slice();
    const out = src.slice();
    for (let i = 0; i < out.length; i += 4) {
      const mv = m[i + 3];
      const k = P.mode === 'cutout' ? 1 - mv * P.strength : lerp(1, mv, P.strength);
      out[i] *= k; out[i + 1] *= k; out[i + 2] *= k; out[i + 3] *= k;
    }
    return out;
  };
  IMPL.Palette = (ctx, P, inp) => {
    const N = ctx.N, src = inp(0), out = newBuf(N); if (!src) return out;
    const cols = (Array.isArray(P.colors) && P.colors.length ? P.colors : ['#ffffff']).map(hexToRgb);
    const n = cols.length, cut = P.cutoff;
    for (let i = 0; i < src.length; i += 4) {
      const a = src[i + 3];
      let kv = P.key === 'luma' ? (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) : a;
      if (kv <= cut || kv <= 0) continue;
      let t = cut >= 1 ? 1 : (kv - cut) / (1 - cut);
      t = clamp(t + P.shift, 0, 1);
      let c;
      if (P.mode === 'smooth' && n > 1) {
        const p = t * (n - 1), k = Math.min(n - 2, Math.floor(p)), fr = p - k;
        c = [lerp(cols[k][0], cols[k + 1][0], fr), lerp(cols[k][1], cols[k + 1][1], fr), lerp(cols[k][2], cols[k + 1][2], fr)];
      } else c = cols[Math.min(n - 1, Math.floor(t * n))];
      const al = P.opacity;
      out[i] = c[0] * al; out[i + 1] = c[1] * al; out[i + 2] = c[2] * al; out[i + 3] = al;
    }
    return out;
  };
  IMPL.Tint = (ctx, P, inp) => {
    const src = inp(0); if (!src) return newBuf(ctx.N);
    const m = inp(1), out = new Float32Array(src.length), [cr, cg, cb] = hexToRgb(P.color);
    for (let i = 0; i < src.length; i += 4) {
      const a = src[i + 3]; if (a <= 0) continue;
      const k = P.amount * (m ? m[i + 3] : 1);
      const r = Math.min(1, lerp(src[i] / a, cr, k) * P.bright), g = Math.min(1, lerp(src[i + 1] / a, cg, k) * P.bright), b = Math.min(1, lerp(src[i + 2] / a, cb, k) * P.bright);
      const na = a * P.opacity;
      out[i] = r * na; out[i + 1] = g * na; out[i + 2] = b * na; out[i + 3] = na;
    }
    return out;
  };
  IMPL.Quantize = (ctx, P, inp) => {
    const src = inp(0); if (!src) return newBuf(ctx.N);
    const cols = (Array.isArray(P.colors) && P.colors.length ? P.colors : ['#ffffff']).map(hexToRgb);
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 4) {
      let a = src[i + 3]; if (a <= 0) continue;
      if (P.alpha === 'hard') { if (a < P.threshold) continue; a = 1; }
      const r = src[i] / src[i + 3], g = src[i + 1] / src[i + 3], b = src[i + 2] / src[i + 3];
      let best = cols[0], bd = Infinity;
      for (const c of cols) { const d = (c[0] - r) ** 2 * 0.3 + (c[1] - g) ** 2 * 0.59 + (c[2] - b) ** 2 * 0.11; if (d < bd) { bd = d; best = c; } }
      out[i] = best[0] * a; out[i + 1] = best[1] * a; out[i + 2] = best[2] * a; out[i + 3] = a;
    }
    return out;
  };
  IMPL.Output = (ctx, P, inp, _at, node) => {
    const src = inp(0); if (!src) return newBuf(ctx.N);
    if (node.bypass || P.alpha === 'soft') return src.slice();
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 4) {
      const a = src[i + 3]; if (a < P.threshold || a <= 0) continue;
      out[i] = src[i] / a; out[i + 1] = src[i + 1] / a; out[i + 2] = src[i + 2] / a; out[i + 3] = 1;
    }
    return out;
  };

  // ---------- 그래프 평가기 ----------
  class Renderer {
    constructor(graph) { this.setGraph(graph); }
    setGraph(graph) {
      this.graph = graph;
      this.cache = new Map();
      this.byId = new Map(graph.nodes.map((n) => [n.id, n]));
      this.inputs = new Map();
      for (const l of graph.links) {
        if (!this.inputs.has(l.t)) this.inputs.set(l.t, []);
        this.inputs.get(l.t)[l.p] = l.f;
      }
    }
    invalidate() { this.cache.clear(); }
    get N() { return this.graph.settings.size; }
    param(node, key, f) {
      const def = NODE_DEFS[node.type]?.params[key];
      let v = node.params && key in node.params ? node.params[key] : def?.default;
      v = evalAnim(v, f, this.graph.settings);
      if (def) {
        if (def.type === 'num' || def.type === 'int' || def.type === 'seed') {
          v = Number(v); if (!isFinite(v)) v = def.default;
          v = clamp(v, def.min, def.max);
          if (def.type !== 'num') v = Math.round(v);
        } else if (def.type === 'bool') v = !!v;
        else if (def.type === 'sel' && !def.options.includes(v)) v = def.default;
      }
      return v;
    }
    evalNode(id, f, stack = new Set()) {
      const key = id + '@' + f;
      if (this.cache.has(key)) return this.cache.get(key);
      const node = this.byId.get(id);
      const N = this.N, S = this.graph.settings;
      if (!node || stack.has(id)) return null;
      stack.add(id);
      const ins = this.inputs.get(id) || [];
      const inpAt = (p, fr) => (ins[p] ? this.evalNode(ins[p], fr, stack) : null);
      const inp = (p) => inpAt(p, f);
      let out;
      const impl = IMPL[node.type], def = NODE_DEFS[node.type];
      if (node.bypass && node.type !== 'Output') {
        const s = inp(0); out = s ? s : newBuf(N);
      } else if (!impl || !def) {
        out = newBuf(N);
      } else {
        const P = {};
        for (const k in def.params) P[k] = this.param(node, k, f);
        const ctx = { N, F: S.frames, f, t: normTime(f, S), loop: !!S.loop };
        try { out = impl(ctx, P, inp, inpAt, node); } catch (e) { console.error(node.type, e); out = newBuf(N); }
      }
      stack.delete(id);
      this.cache.set(key, out);
      return out;
    }
    outputNode() { return this.graph.nodes.find((n) => n.type === 'Output'); }
    renderFrame(f) {
      const o = this.outputNode();
      return (o && this.evalNode(o.id, f)) || newBuf(this.N);
    }
    toImageData(buf) {
      const N = this.N, img = new ImageData(N, N), d = img.data;
      for (let i = 0; i < buf.length; i += 4) {
        const a = buf[i + 3];
        if (a <= 0.002) continue;
        d[i] = clamp(buf[i] / a, 0, 1) * 255; d[i + 1] = clamp(buf[i + 1] / a, 0, 1) * 255; d[i + 2] = clamp(buf[i + 2] / a, 0, 1) * 255;
        d[i + 3] = clamp(a, 0, 1) * 255;
      }
      return img;
    }
  }

  // ---------- 검증 / 정규화 ----------
  function validate(g) {
    const errs = [], warns = [];
    if (!g || typeof g !== 'object') return { errs: ['JSON 객체가 아닙니다.'], warns };
    if (g.format !== 'pxf.graph@1') errs.push('format 은 "pxf.graph@1" 이어야 합니다.');
    if (typeof g.name !== 'string' || !g.name.length || g.name.length > 60) errs.push('name 은 1–60자 문자열이어야 합니다.');
    const s = g.settings || {};
    if (!SIZES.includes(s.size)) errs.push('settings.size 는 ' + SIZES.join(',') + ' 중 하나여야 합니다.');
    if (!Number.isInteger(s.frames) || s.frames < 1 || s.frames > 64) errs.push('settings.frames 는 1–64 정수여야 합니다.');
    if (!(s.fps >= 1 && s.fps <= 60)) errs.push('settings.fps 는 1–60 이어야 합니다.');
    if (typeof s.loop !== 'boolean') errs.push('settings.loop 는 boolean 이어야 합니다.');
    const nodes = Array.isArray(g.nodes) ? g.nodes : (errs.push('nodes 배열이 없습니다.'), []);
    const links = Array.isArray(g.links) ? g.links : (errs.push('links 배열이 없습니다.'), []);
    if (nodes.length > 64) errs.push('노드는 최대 64개입니다.');
    if (links.length > 128) errs.push('연결은 최대 128개입니다.');
    const ids = new Set();
    for (const n of nodes) {
      if (!/^[A-Za-z0-9_-]+$/.test(n.id || '')) errs.push(`노드 ID "${n.id}" 형식이 잘못되었습니다.`);
      if (ids.has(n.id)) errs.push(`노드 ID "${n.id}" 가 중복됩니다.`);
      ids.add(n.id);
      const def = NODE_DEFS[n.type];
      if (!def) { warns.push(`"${n.id}": 이 공방이 지원하지 않는 노드 ${n.type} — 투명으로 렌더링합니다.`); continue; }
      for (const [k, v] of Object.entries(n.params || {})) {
        const pd = def.params[k];
        if (!pd) { errs.push(`${n.id}(${n.type}): 알 수 없는 파라미터 "${k}"`); continue; }
        if (isAnim(v)) {
          if (pd.type !== 'num' && pd.type !== 'int') errs.push(`${n.id}.${k}: ${pd.type} 는 애니메이션할 수 없습니다.`);
          if (v.k) {
            let prev = -1;
            for (const kf of v.k) {
              if (!Array.isArray(kf) || kf[0] <= prev || kf[0] < 0 || kf[0] >= (s.frames || 1)) { errs.push(`${n.id}.${k}: 키프레임 번호가 잘못되었습니다.`); break; }
              prev = kf[0];
              if (kf[1] < pd.min || kf[1] > pd.max) warns.push(`${n.id}.${k}: 키 값 ${kf[1]} 이 범위(${pd.min}–${pd.max}) 밖입니다.`);
              if (kf[2] && !EASINGS.includes(kf[2])) errs.push(`${n.id}.${k}: 지원하지 않는 이징 ${kf[2]}`);
            }
            if (v.k.length > 64) errs.push(`${n.id}.${k}: 키프레임은 최대 64개입니다.`);
          }
        } else if ((pd.type === 'num' || pd.type === 'int') && (typeof v !== 'number' || v < pd.min || v > pd.max)) warns.push(`${n.id}.${k}: 값 ${v} 이 범위(${pd.min}–${pd.max}) 밖입니다.`);
        else if (pd.type === 'sel' && !pd.options.includes(v)) errs.push(`${n.id}.${k}: "${v}" 는 선택지에 없습니다.`);
      }
    }
    const outs = nodes.filter((n) => n.type === 'Output');
    if (outs.length !== 1) errs.push('Output 노드는 정확히 하나여야 합니다.');
    const used = new Set();
    for (const l of links) {
      if (!ids.has(l.f) || !ids.has(l.t)) { errs.push(`연결 ${l.f}→${l.t}: 없는 노드입니다.`); continue; }
      const key = l.t + ':' + l.p;
      if (used.has(key)) errs.push(`${l.t} 입력 ${l.p} 에 연결이 둘 이상입니다.`);
      used.add(key);
      const tn = nodes.find((n) => n.id === l.t), def = NODE_DEFS[tn.type];
      if (def && !(l.p >= 0 && l.p < def.inputs.length)) errs.push(`${l.t}(${tn.type}) 에 입력 포트 ${l.p} 가 없습니다.`);
      if (nodes.find((n) => n.id === l.f)?.type === 'Output') errs.push('Output 에서 나가는 연결은 허용되지 않습니다.');
    }
    // 순환 검사
    const adj = new Map(); for (const l of links) { if (!adj.has(l.f)) adj.set(l.f, []); adj.get(l.f).push(l.t); }
    const state = new Map(); let cyc = false;
    const dfs = (u) => { state.set(u, 1); for (const v of adj.get(u) || []) { if (state.get(v) === 1) cyc = true; else if (!state.get(v)) dfs(v); } state.set(u, 2); };
    for (const id of ids) if (!state.get(id)) dfs(id);
    if (cyc) errs.push('순환 연결이 있습니다.');
    if (outs.length === 1) {
      if (!links.some((l) => l.t === outs[0].id && l.p === 0)) errs.push('Output 의 입력 0 이 연결되지 않았습니다.');
      const reach = new Set([outs[0].id]), st = [outs[0].id];
      while (st.length) { const u = st.pop(); for (const l of links) if (l.t === u && !reach.has(l.f)) { reach.add(l.f); st.push(l.f); } }
      const orphan = nodes.filter((n) => !reach.has(n.id)).map((n) => n.id);
      if (orphan.length) warns.push('Output 으로 이어지지 않는 노드: ' + orphan.join(', '));
    }
    return { errs, warns };
  }

  function normalize(g) {
    const s = g.settings || {};
    const size = SIZES.includes(s.size) ? s.size : SIZES.reduce((a, b) => (Math.abs(b - (s.size || 64)) < Math.abs(a - (s.size || 64)) ? b : a), 64);
    const out = {
      format: 'pxf.graph@1',
      name: String(g.name || '이름 없는 이펙트').slice(0, 60),
      settings: { size, frames: clamp(Math.round(s.frames || 24), 1, 64), fps: clamp(s.fps || 24, 1, 60), loop: !!s.loop },
      nodes: (g.nodes || []).map((n, i) => ({ id: String(n.id ?? 'n' + i), type: String(n.type), x: +n.x || 40 + i * 30, y: +n.y || 40, params: n.params && typeof n.params === 'object' ? JSON.parse(JSON.stringify(n.params)) : {}, ...(n.bypass ? { bypass: true } : {}) })),
      links: (g.links || []).map((l) => ({ f: String(l.f ?? l.source), t: String(l.t ?? l.target), p: +(l.p ?? l.input ?? 0) })),
    };
    if (g.game && typeof g.game === 'object') out.game = JSON.parse(JSON.stringify(g.game));
    return out;
  }

  function parseGraphText(text) {
    let t = String(text || '').trim();
    const m = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
    if (m) t = m[1].trim();
    if (!t.startsWith('{')) { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) t = t.slice(a, b + 1); }
    return JSON.parse(t);
  }

  global.PXF = { NODE_DEFS, CATS, CAT_COLORS, SIZES, EASINGS, EASE, Renderer, validate, normalize, parseGraphText, evalAnim, isAnim, hexToRgb, mulberry, clamp };
})(window);
