/* 기본 제공 이펙트, RANDOM 생성기, AI 프롬프트 빌더 */
(function (global) {
  'use strict';
  const { NODE_DEFS, SIZES, EASINGS, mulberry } = global.PXF;

  const N = (id, type, x, y, params = {}) => ({ id, type, x, y, params });
  const L = (f, t, p = 0) => ({ f, t, p });
  const G = (name, settings, nodes, links, game) => ({ format: 'pxf.graph@1', name, settings, nodes, links, ...(game ? { game } : {}) });
  const k = (...keys) => ({ k: keys });

  const RAMPS = {
    fire: ['#4a0d12', '#a3231b', '#e8591c', '#ffb030', '#fff1b8'],
    ember: ['#5c1a0b', '#c4401a', '#ff8a2a', '#ffd36b', '#fff7d6'],
    ice: ['#173057', '#2f6fb3', '#7cc6f0', '#e6fbff'],
    sky: ['#1b2a6b', '#3a6fe0', '#8fd3ff', '#f2fbff'],
    volt: ['#2a1660', '#6a3df0', '#b7a2ff', '#ffffff'],
    arcane: ['#2b1050', '#6a2fc0', '#b77cff', '#f3e6ff'],
    heal: ['#0f4a2a', '#2fa860', '#8ef08a', '#f0ffe0'],
    mint: ['#165947', '#35b993', '#9bf4ce', '#effff6'],
    smoke: ['#3b3346', '#6e6478', '#a9a0b0', '#e5e0e8'],
    blood: ['#3a0614', '#8c1430', '#e0304e', '#ff9aa6'],
    gold: ['#4d2a06', '#a86a12', '#f0b52a', '#fff0a8'],
    toxic: ['#22320b', '#4f7a12', '#a6d92a', '#efffb0'],
    shadow: ['#120a1e', '#33204f', '#6c4a9a', '#c8b6ee'],
  };

  const SAMPLES = [
    G('푸른 참격', { size: 64, frames: 14, fps: 24, loop: false }, [
      N('arc', 'Arc', 40, 40, { x: 0.5, y: 0.55, radius: 26, thick: 9, start: -165, sweep: 205, head: k([0, 0, 'out3'], [5, 1.1], [13, 1.3]), tail: k([0, 0.3], [5, 0.85], [13, 0.5]), taper: 1.1, aspect: 0.55, rot: -18 }),
      N('spark', 'Particles', 40, 230, { count: 10, seed: 41, start: 0.25, life: 0.45, area: 'line', aw: 30, x: 0.5, y: 0.52, angle: -25, spread: 50, speed: 1.2, pshape: 'streak', stretch: 1.4, sizeA: 1, sizeB: 1, bright: 0.75 }),
      N('mix', 'Blend', 280, 40, { mode: 'max' }),
      N('col', 'Palette', 500, 40, { colors: RAMPS.sky, cutoff: 0.05 }),
      N('fade', 'Tint', 720, 40, { amount: 0, opacity: k([0, 1], [8, 1, 'in'], [13, 0]) }),
      N('out', 'Output', 940, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('arc', 'mix', 0), L('spark', 'mix', 1), L('mix', 'col'), L('col', 'fade'), L('fade', 'out')], { pivot: [0.5, 0.5], logicalSize: 64, blend: 'normal', impactFrame: 4 }),

    G('주황 충격파', { size: 64, frames: 20, fps: 24, loop: false }, [
      N('ring', 'Shape', 40, 40, { shape: 'ring', size: k([0, 2, 'out3'], [10, 25], [19, 27]), size2: k([0, 0.5], [10, 0.1], [19, 0.06]), falloff: 0.3, intensity: 0.85 }),
      N('core', 'Shape', 40, 220, { shape: 'star', points: 4, size2: 0.25, rot: 45, size: k([0, 0, 'out3'], [2, 10], [6, 0]) }),
      N('debris', 'Particles', 40, 400, { count: 14, seed: 88, start: 0.05, life: 0.6, area: 'ring', aw: 6, ah: 6, dirMode: 'outward', speed: 1.4, speedVar: 0.4, drag: 0.08, gravity: 0.15, sizeA: 2, sizeB: 0, pshape: 'square', bright: 0.7 }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.ember, cutoff: 0.06 }),
      N('fade', 'Tint', 930, 40, { amount: 0, opacity: k([0, 1], [11, 1, 'in'], [19, 0]) }),
      N('out', 'Output', 1150, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('ring', 'a', 0), L('core', 'a', 1), L('a', 'b', 0), L('debris', 'b', 1), L('b', 'col'), L('col', 'fade'), L('fade', 'out')], { pivot: [0.5, 0.5], logicalSize: 64, blend: 'add', impactFrame: 2 }),

    G('보랏빛 낙뢰', { size: 64, frames: 16, fps: 24, loop: false }, [
      N('bolt', 'Lightning', 40, 40, { x0: 0.5, y0: 0, x1: 0.5, y1: 0.86, detail: 5, jag: 0.45, branch: 0.35, branchLen: 0.4, seed: 17, rate: 2, thick: 2, grow: k([0, 0, 'out3'], [3, 1], [15, 1]), intensity: k([0, 1], [7, 1], [11, 0.55], [14, 0]) }),
      N('flash', 'Shape', 40, 230, { x: 0.5, y: 0.86, aspect: 0.35, falloff: 0.6, size: k([0, 0], [3, 0, 'out3'], [5, 12], [12, 5], [15, 0]) }),
      N('sparks', 'Particles', 40, 410, { count: 12, seed: 5, start: 0.2, life: 0.55, x: 0.5, y: 0.86, angle: -90, spread: 150, speed: 1.3, gravity: 0.35, ground: 56, bounce: 0.4, sizeA: 1, sizeB: 1, pshape: 'square', fade: 'flicker' }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.volt, cutoff: 0.05 }),
      N('glow', 'Glow', 930, 40, { radius: 1, strength: 0.5 }),
      N('out', 'Output', 1150, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('bolt', 'a', 0), L('flash', 'a', 1), L('a', 'b', 0), L('sparks', 'b', 1), L('b', 'col'), L('col', 'glow'), L('glow', 'out')], { pivot: [0.5, 0.86], logicalSize: 64, blend: 'add', impactFrame: 3 }),

    G('화염 폭발', { size: 64, frames: 24, fps: 24, loop: false }, [
      N('blast', 'Shape', 40, 40, { size: k([0, 2, 'out3'], [6, 20, 'out'], [23, 24]), falloff: 0.7, intensity: k([0, 1], [8, 1], [23, 0.6]) }),
      N('noise', 'Noise', 40, 220, { type: 'fbm', scaleX: 5, scaleY: 5, seed: 7, scrollY: -1, contrast: 1.6 }),
      N('erode', 'Mask', 270, 40, { mode: 'multiply', strength: k([0, 0.2], [10, 0.7], [23, 1]) }),
      N('embers', 'Particles', 40, 400, { count: 24, seed: 31, life: 0.6, area: 'circle', aw: 10, ah: 10, dirMode: 'outward', speed: 1.3, drag: 0.05, gravity: -0.1, sizeA: 2, sizeB: 1, pshape: 'diamond', fade: 'flicker', start: 0.05 }),
      N('mix', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.fire, cutoff: 0.12 }),
      N('line', 'Outline', 930, 40, { color: '#2a0d08', threshold: 0.5 }),
      N('fade', 'Tint', 1150, 40, { amount: 0, opacity: k([0, 1], [14, 1, 'in'], [23, 0]) }),
      N('out', 'Output', 1370, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('blast', 'erode', 0), L('noise', 'erode', 1), L('erode', 'mix', 0), L('embers', 'mix', 1), L('mix', 'col'), L('col', 'line'), L('line', 'fade'), L('fade', 'out')], { pivot: [0.5, 0.5], logicalSize: 64, blend: 'normal', impactFrame: 3 }),

    G('회복 오라', { size: 64, frames: 24, fps: 24, loop: true }, [
      N('cross', 'Particles', 40, 40, { count: 16, seed: 12, emit: 'stream', loop: true, life: 0.6, area: 'box', aw: 34, ah: 6, x: 0.5, y: 0.82, angle: -90, spread: 8, speed: 0.8, speedVar: 0.3, pshape: 'plus', sizeA: 5, sizeB: 2, fade: 'inout' }),
      N('ring', 'Shape', 40, 230, { shape: 'ring', y: 0.82, aspect: 0.3, size: 22, size2: 0.14, intensity: k([0, 0.55, 'inout'], [12, 0.9, 'inout'], [23, 0.57]) }),
      N('glint', 'Particles', 40, 400, { count: 10, seed: 77, emit: 'stream', loop: true, life: 0.4, area: 'box', aw: 40, ah: 30, y: 0.55, speed: 0.3, pshape: 'dot', fade: 'flicker', bright: 0.9 }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.heal, cutoff: 0.08 }),
      N('out', 'Output', 930, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('cross', 'a', 0), L('ring', 'a', 1), L('a', 'b', 0), L('glint', 'b', 1), L('b', 'col'), L('col', 'out')], { pivot: [0.5, 0.82], logicalSize: 64, blend: 'add' }),

    G('얼음 가시 솟구침', { size: 64, frames: 20, fps: 24, loop: false }, [
      N('main', 'Spike', 40, 40, { x0: 0.5, y0: 0.86, x1: 0.5, y1: 0.18, width: 12, grow: k([0, 0, 'out3'], [5, 1], [19, 1]), shine: k([0, -1, 'step'], [6, 0], [12, 1.2]), shineW: 0.12 }),
      N('left', 'Spike', 40, 220, { x0: 0.38, y0: 0.87, x1: 0.2, y1: 0.5, width: 8, grow: k([0, 0], [2, 0, 'out3'], [7, 1], [19, 1]), facet: -0.25 }),
      N('right', 'Spike', 40, 400, { x0: 0.62, y0: 0.87, x1: 0.8, y1: 0.54, width: 8, grow: k([0, 0], [3, 0, 'out3'], [8, 1], [19, 1]) }),
      N('shards', 'Particles', 40, 580, { count: 10, seed: 64, start: 0.12, life: 0.6, x: 0.5, y: 0.84, angle: -90, spread: 120, speed: 1.4, gravity: 0.4, ground: 56, bounce: 0.3, pshape: 'shard', sizeA: 3, sizeB: 2, stretch: 1, fade: 'flat', bright: 0.8 }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('c', 'Blend', 710, 40, { mode: 'max' }),
      N('col', 'Palette', 930, 40, { colors: RAMPS.ice, cutoff: 0.05 }),
      N('line', 'Outline', 1150, 40, { color: '#0b1630' }),
      N('fade', 'Tint', 1370, 40, { amount: 0, opacity: k([0, 1], [13, 1, 'in'], [19, 0]) }),
      N('out', 'Output', 1590, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('main', 'a', 0), L('left', 'a', 1), L('a', 'b', 0), L('right', 'b', 1), L('b', 'c', 0), L('shards', 'c', 1), L('c', 'col'), L('col', 'line'), L('line', 'fade'), L('fade', 'out')], { pivot: [0.5, 0.86], logicalSize: 64, blend: 'normal', impactFrame: 5 }),

    G('비전 마법진', { size: 64, frames: 32, fps: 24, loop: true }, [
      N('ring', 'Shape', 40, 40, { shape: 'ring', y: 0.62, size: 27, size2: 0.08, aspect: 0.45, intensity: 0.8 }),
      N('star', 'Shape', 40, 220, { shape: 'star', points: 6, y: 0.62, size: 23, size2: 0.55, stroke: 1, aspect: 0.45, rot: k([0, 0], [31, 348.75]), intensity: 0.65 }),
      N('runes', 'Particles', 40, 400, { count: 14, seed: 3, emit: 'stream', loop: true, life: 0.5, area: 'ring', aw: 50, ah: 22, y: 0.62, angle: -90, spread: 0, speed: 0.5, speedVar: 0.2, pshape: 'square', sizeA: 2, sizeB: 1, fade: 'inout' }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.arcane, cutoff: 0.05 }),
      N('glow', 'Glow', 930, 40, { radius: 1, strength: 0.45 }),
      N('out', 'Output', 1150, 40, { alpha: 'soft', threshold: 0.1 }),
    ], [L('ring', 'a', 0), L('star', 'a', 1), L('a', 'b', 0), L('runes', 'b', 1), L('b', 'col'), L('col', 'glow'), L('glow', 'out')], { pivot: [0.5, 0.62], logicalSize: 64, blend: 'add' }),

    G('뭉게 연기', { size: 64, frames: 24, fps: 24, loop: false }, [
      N('puff', 'Shape', 40, 40, { size: k([0, 4, 'out3'], [10, 20], [23, 24]), y: k([0, 0.6], [23, 0.45]), falloff: 0.8 }),
      N('noise', 'Noise', 40, 220, { type: 'fbm', scaleX: 4, scaleY: 4, seed: 21, scrollY: 1.2, contrast: 1.4, bias: 0.05 }),
      N('m', 'Mask', 270, 40, { strength: k([0, 0.3], [23, 1]) }),
      N('col', 'Palette', 490, 40, { colors: RAMPS.smoke, cutoff: k([0, 0.1], [14, 0.2, 'in'], [23, 0.95]) }),
      N('line', 'Outline', 710, 40, { color: '#1c1824' }),
      N('out', 'Output', 930, 40, { alpha: 'hard', threshold: 0.5 }),
    ], [L('puff', 'm', 0), L('noise', 'm', 1), L('m', 'col'), L('col', 'line'), L('line', 'out')], { pivot: [0.5, 0.5], logicalSize: 64, blend: 'normal' }),
  ];

  // ---------- 기본 제공 이미지 (1프레임) ----------
  const STILL = { size: 64, frames: 1, fps: 24, loop: false };
  const IMAGES = [
    G('마법 구슬', { ...STILL }, [
      N('light', 'Gradient', 40, 40, { type: 'radial', x: 0.4, y: 0.36, radius: 46 }),
      N('body', 'Shape', 40, 230, { size: 26 }),
      N('ball', 'Mask', 270, 40, { mode: 'multiply' }),
      N('glint', 'Shape', 270, 230, { x: 0.36, y: 0.32, size: 5, aspect: 0.7, rot: -35 }),
      N('mix', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: ['#2b1050', '#4a1f8c', '#6a2fc0', '#9a5cf0', '#c79aff', '#f3e6ff'], cutoff: 0.02 }),
      N('line', 'Outline', 930, 40, { color: '#160828' }),
      N('out', 'Output', 1150, 40, { alpha: 'hard', threshold: 0.5 }),
    ], [L('light', 'ball', 0), L('body', 'ball', 1), L('ball', 'mix', 0), L('glint', 'mix', 1), L('mix', 'col'), L('col', 'line'), L('line', 'out')]),

    G('황금 별', { ...STILL }, [
      N('light', 'Gradient', 40, 40, { type: 'linear', angle: 60, radius: 34, invert: true }),
      N('body', 'Shape', 40, 230, { shape: 'star', points: 5, y: 0.53, size: 30, size2: 0.5 }),
      N('star', 'Mask', 270, 40, { mode: 'multiply' }),
      N('col', 'Palette', 490, 40, { colors: ['#8a4b0c', '#c47d16', '#f0b52a', '#ffd95e', '#fff0a8'], cutoff: 0.02 }),
      N('line', 'Outline', 710, 40, { color: '#4d2a06' }),
      N('out', 'Output', 930, 40, { alpha: 'hard', threshold: 0.5 }),
    ], [L('light', 'star', 0), L('body', 'star', 1), L('star', 'col'), L('col', 'line'), L('line', 'out')]),

    G('얼음 결정', { ...STILL }, [
      N('main', 'Spike', 40, 40, { x0: 0.5, y0: 0.95, x1: 0.5, y1: 0.04, width: 20, taperPow: 1.6, facet: 0.3 }),
      N('left', 'Spike', 40, 220, { x0: 0.38, y0: 0.95, x1: 0.13, y1: 0.4, width: 14, taperPow: 1.5, facet: 0.3 }),
      N('right', 'Spike', 40, 400, { x0: 0.62, y0: 0.95, x1: 0.86, y1: 0.48, width: 13, taperPow: 1.5, facet: 0.3 }),
      N('a', 'Blend', 270, 40, { mode: 'max' }),
      N('b', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.ice, cutoff: 0.05 }),
      N('line', 'Outline', 930, 40, { color: '#0b1630' }),
      N('out', 'Output', 1150, 40, { alpha: 'hard', threshold: 0.5 }),
    ], [L('main', 'a', 0), L('left', 'a', 1), L('a', 'b', 0), L('right', 'b', 1), L('b', 'col'), L('col', 'line'), L('line', 'out')]),

    G('초승달', { ...STILL }, [
      N('light', 'Gradient', 40, 40, { type: 'linear', angle: 55, radius: 36, invert: true }),
      N('body', 'Shape', 40, 230, { shape: 'crescent', x: 0.53, size: 29, size2: 0.3, rot: -10 }),
      N('moon', 'Mask', 270, 40, { mode: 'multiply' }),
      N('stars', 'Particles', 270, 230, { count: 5, seed: 12, x: 0.68, y: 0.45, area: 'box', aw: 20, ah: 26, speed: 0, pshape: 'plus', sizeA: 4, fade: 'flat', bright: 0.95 }),
      N('mix', 'Blend', 490, 40, { mode: 'max' }),
      N('col', 'Palette', 710, 40, { colors: RAMPS.sky, cutoff: 0.02 }),
      N('line', 'Outline', 930, 40, { color: '#0d1538' }),
      N('out', 'Output', 1150, 40, { alpha: 'hard', threshold: 0.5 }),
    ], [L('light', 'moon', 0), L('body', 'moon', 1), L('moon', 'mix', 0), L('stars', 'mix', 1), L('mix', 'col'), L('col', 'line'), L('line', 'out')]),
  ];

  // ---------- RANDOM ----------
  function randomGraph(seedIn) {
    const seed = seedIn ?? Math.floor(Math.random() * 99999);
    const r = mulberry(seed * 7 + 3);
    const pick = (a) => a[Math.floor(r() * a.length)];
    const rf = (a, b, d = 2) => +(a + r() * (b - a)).toFixed(d);
    const ri = (a, b) => Math.floor(a + r() * (b - a + 1));
    const F = pick([16, 18, 20, 24]), last = F - 1, hit = ri(2, 4);
    const rampName = pick(Object.keys(RAMPS)), ramp = RAMPS[rampName];
    const kind = pick(['burst', 'slash', 'bolt', 'nova', 'fountain', 'shatter']);
    const nodes = [], links = [];
    let main;
    switch (kind) {
      case 'slash':
        nodes.push(N('main', 'Arc', 40, 40, { radius: ri(18, 26), thick: ri(5, 10), start: ri(-200, -120), sweep: pick([1, -1]) * ri(160, 240), head: k([0, 0, 'out3'], [hit + 2, 1.1], [last, 1.5]), tail: k([0, 0.3], [hit + 2, rf(0.6, 0.9)], [last, 0.35]), taper: rf(0.8, 2), aspect: rf(0.35, 0.8), rot: ri(-40, 40) }));
        break;
      case 'bolt':
        nodes.push(N('main', 'Lightning', 40, 40, { x0: rf(0.3, 0.7), y0: 0.02, x1: rf(0.35, 0.65), y1: rf(0.75, 0.9), detail: ri(4, 6), jag: rf(0.3, 0.6), branch: rf(0.15, 0.45), seed: ri(0, 9999), rate: ri(1, 3), thick: ri(1, 2), grow: k([0, 0, 'out3'], [hit, 1], [last, 1]), intensity: k([0, 1], [Math.floor(last * 0.5), 1], [last, 0]) }));
        break;
      case 'nova':
        nodes.push(N('main', 'Shape', 40, 40, { shape: pick(['ring', 'star', 'polygon', 'diamond']), points: ri(4, 8), size2: rf(0.1, 0.4), stroke: pick([0, 0, 2]), size: k([0, 2, 'out3'], [Math.floor(last * 0.6), ri(20, 27)], [last, 28]), rot: k([0, 0], [last, ri(-120, 120)]), falloff: rf(0, 0.5) }));
        break;
      case 'fountain':
        nodes.push(N('main', 'Particles', 40, 40, { count: ri(20, 40), seed: ri(0, 9999), emit: 'stream', span: 0.6, life: rf(0.35, 0.6), x: 0.5, y: 0.85, angle: -90, spread: ri(30, 70), speed: rf(1.2, 1.8), gravity: rf(0.25, 0.5), ground: 56, sizeA: ri(2, 3), sizeB: 1, pshape: pick(['square', 'diamond', 'circle']), fade: 'out' }));
        break;
      case 'shatter':
        nodes.push(N('main', 'Particles', 40, 40, { count: ri(12, 22), seed: ri(0, 9999), start: 0.08, life: rf(0.5, 0.8), area: 'circle', aw: 10, ah: 10, dirMode: 'outward', speed: rf(0.8, 1.6), drag: rf(0.02, 0.1), gravity: rf(0, 0.3), sizeA: ri(3, 5), sizeB: ri(1, 2), stretch: rf(0.5, 1.5), pshape: 'shard', fade: 'flat' }));
        break;
      default:
        nodes.push(N('main', 'Shape', 40, 40, { shape: 'circle', size: k([0, 2, 'out3'], [hit + 2, ri(14, 20), 'out'], [last, ri(20, 24)]), falloff: rf(0.4, 0.8) }));
        nodes.push(N('nz', 'Noise', 40, 220, { type: pick(['fbm', 'ridged', 'cells']), scaleX: ri(3, 6), scaleY: ri(3, 6), seed: ri(0, 9999), scrollY: rf(-1.5, 0), contrast: rf(1.2, 2) }));
        nodes.push(N('ms', 'Mask', 270, 40, { strength: k([0, 0.2], [last, 1]) }));
        links.push(L('main', 'ms', 0), L('nz', 'ms', 1));
    }
    main = links.length ? 'ms' : 'main';
    // 보조 레이어: 섬광 + 파편
    nodes.push(N('flash', 'Shape', 40, 400, { shape: pick(['star', 'circle', 'diamond']), points: 4, size2: 0.25, rot: pick([0, 45]), size: k([0, 0], [Math.max(0, hit - 2), 0, 'out3'], [hit, ri(6, 11)], [Math.min(last, hit + 4), 0]) }));
    nodes.push(N('bits', 'Particles', 40, 580, { count: ri(6, 16), seed: ri(0, 9999), start: +(hit / F).toFixed(2), life: rf(0.3, 0.55), area: 'ring', aw: 6, ah: 6, dirMode: 'outward', speed: rf(0.8, 1.6), drag: 0.06, sizeA: ri(1, 2), sizeB: 0, pshape: pick(['square', 'diamond', 'streak', 'dot']), bright: rf(0.5, 0.85) }));
    nodes.push(N('a', 'Blend', 500, 40, { mode: 'max' }), N('b', 'Blend', 720, 40, { mode: 'max' }));
    nodes.push(N('col', 'Palette', 940, 40, { colors: ramp, cutoff: rf(0.04, 0.12), mode: 'bands' }));
    let tail = 'col', x = 1160;
    if (r() < 0.45) { nodes.push(N('line', 'Outline', x, 40, { color: ramp[0] })); links.push(L(tail, 'line')); tail = 'line'; x += 220; }
    nodes.push(N('fade', 'Tint', x, 40, { amount: 0, opacity: k([0, 1], [Math.floor(last * 0.6), 1, 'in'], [last, 0]) }));
    nodes.push(N('out', 'Output', x + 220, 40, { alpha: 'soft', threshold: 0.1 }));
    links.push(L(main, 'a', 0), L('flash', 'a', 1), L('a', 'b', 0), L('bits', 'b', 1), L('b', 'col'), L(tail, 'fade'), L('fade', 'out'));
    const names = { slash: '참격', bolt: '번개', nova: '파동', fountain: '분수', shatter: '파편', burst: '폭발' };
    const tone = { fire: '화염', ember: '불씨', ice: '얼음', sky: '하늘빛', volt: '전격', arcane: '비전', heal: '치유', mint: '민트', smoke: '잿빛', blood: '선홍', gold: '황금', toxic: '맹독', shadow: '그림자' };
    return G(`${tone[rampName]} ${names[kind]} #${seed}`, { size: 64, frames: F, fps: 24, loop: false }, nodes, links, { pivot: [0.5, 0.5], logicalSize: 64, blend: 'normal', impactFrame: hit });
  }

  // ---------- 변형(바리에이션) ----------
  function variation(graph, amt = 0.15) {
    const g = JSON.parse(JSON.stringify(graph));
    const r = mulberry(Math.floor(Math.random() * 1e9));
    for (const n of g.nodes) {
      const def = NODE_DEFS[n.type]; if (!def) continue;
      for (const [key, v] of Object.entries(n.params)) {
        const pd = def.params[key]; if (!pd) continue;
        if (pd.type === 'seed') n.params[key] = Math.floor(r() * 99999);
        else if (pd.type === 'num' && typeof v === 'number' && !/^(x|y|x0|y0|x1|y1|px|py|cx|cy|opacity|amount|threshold|cutoff)$/.test(key)) {
          const span = (pd.max - pd.min) * amt * 0.25;
          n.params[key] = +Math.min(pd.max, Math.max(pd.min, v + (r() * 2 - 1) * span)).toFixed(3);
        }
      }
    }
    g.name = (g.name.replace(/ \(변형\)$/, '') + ' (변형)').slice(0, 60);
    return g;
  }

  // ---------- AI 프롬프트 ----------
  function nodeContract() {
    return Object.entries(NODE_DEFS).map(([type, d]) => {
      const params = {};
      for (const [k2, p] of Object.entries(d.params)) {
        const o = { type: p.type, default: p.default };
        if (p.min !== undefined) { o.min = p.min; o.max = p.max; }
        if (p.options) o.options = p.options;
        params[k2] = o;
      }
      return `${type} (${d.label}) inputs=${JSON.stringify(d.inputs.map((i) => `${i.p}:${i.label}`))} params=${JSON.stringify(params)}`;
    }).join('\n');
  }

  // margin: 가장 큰 프레임에서 각 변에 남길 여백(px)
  function buildPrompt(request, margin = 1) {
    const ex = JSON.parse(JSON.stringify(SAMPLES[1])), rMax = 32 - margin;
    ex.nodes.find((n) => n.id === 'ring').params.size = k([0, 2, 'out3'], [10, rMax - 2], [19, rMax]);
    const example = JSON.stringify(ex);
    const edge = margin ? `각 변의 빈 여백이 ${margin}px 안팎` : '빈 여백 없이 가장자리에 닿기 직전';
    return `역할: 당신은 픽셀 아트 VFX 노드 그래프(pxf.graph@1)를 설계합니다. 아래 계약을 그대로 지켜 마지막 요청을 구현하세요.

[출력 형식]
- 응답 전체를 \`\`\`json 코드 블록 하나로만 출력합니다. 블록 밖 설명·인사 금지. JSON 안에 주석·생략·후행 쉼표 금지.
- 최상위 키: format("pxf.graph@1"), name(1–60자), settings, nodes, links, 그리고 선택적 game.
- settings: size ∈ {${SIZES.join(', ')}}, frames 1–64 정수, fps 1–60, loop boolean. 기본 권장: 64px · 16–24프레임 · 24fps.
- node: {"id","type","x","y","params"} — id 는 영문/숫자/_/- 만, x·y 는 편집기 배치 좌표(왼쪽→오른쪽 흐름). 선택적 "bypass": true.
- link: {"f":출발 id,"t":도착 id,"p":도착 입력 포트 번호}. 한 포트에 연결 하나, 순환 금지.
- Output 노드는 정확히 하나이며 입력 0이 연결되어야 하고, 모든 노드가 Output 으로 이어져야 합니다.
- 한도: 노드 64, 연결 128, 파라미터당 키프레임 64. 필요한 만큼만 쓰세요.
- game(선택): pivot [x,y], logicalSize 8–320, blend "normal"|"add", impactFrame 0..frames-1.

[파라미터 값]
- num/int: 범위 안의 숫자. seed: 0–99999 정수. bool: true/false. sel: options 중 하나. color: "#RRGGBB". palette: "#RRGGBB" 배열(1–32).
- num/int 만 애니메이션 가능:
  · 키프레임 {"k":[[프레임,값,이징?],...]} — 프레임 오름차순, 0..frames-1. 이징은 해당 키에서 다음 키까지 구간에 적용.
  · 구간 보간 {"a":시작값,"b":끝값,"e":이징,"t0":0,"t1":1} — t 는 정규화 시간(loop 이면 f/frames, 아니면 f/(frames-1)).
  · 이징: ${EASINGS.join(', ')} (pulse 는 갔다가 돌아오는 범프, step 은 다음 키까지 유지).
- 좌표 x,y 등은 0–1 화면 비율, 크기·두께·이동은 픽셀, 각도는 도.

[렌더링 규칙]
- 생성 노드는 흰색 강도 맵을 만듭니다. 색은 Palette(강도→색 밴드) 또는 Tint 로 입힙니다. Palette.cutoff 는 0보다 크게.
- 강도 맵끼리는 Blend mode "max"/"add" 로 합친 뒤 Palette 를 적용하는 구성이 기본입니다. 색 레이어끼리는 "over".
- Blend 입력 0=아래 A, 1=위 B. Mask 입력 0=원본, 1=마스크(알파 사용). Tint/Outline 입력 1=선택적 마스크.
- Noise/Gradient/Checker/Grid 는 화면 전체를 채우므로 Mask 로 영역을 제한하세요.
- 전체 페이드아웃은 최종 Tint(amount 0, opacity 애니메이션)로 처리합니다. loop:false 이면 마지막 프레임이 완전히 투명해야 합니다.
- Output.alpha "hard" 는 threshold 미만 알파를 버립니다. 부드러운 소멸에는 "soft".
- 화면을 꽉 채우세요: 가장 크게 펼쳐지는 프레임에서 주된 실루엣이 ${edge}이 되게 하고, 그 선을 넘어 잘리지는 않게 하세요. 요청에 크기나 여백 지시가 따로 있으면 그쪽을 따르세요.
  · Shape.size 와 Arc.radius 는 지름이 아니라 반경입니다. 중심 0.5 기준 최대 반경은 settings.size/2${margin ? ` - ${margin}` : ""} (64px 이면 ${rMax}), Outline 을 쓰면 그 두께만큼 더 줄입니다.
  · 가로나 세로로 긴 형태는 긴 축을 화면에 맞추고, 끝점·중심 좌표(0–1)도 이 범위에 맞춰 배치하세요.
- 배경은 투명. 4–6색의 절제된 팔레트, 선명한 픽셀 덩어리를 우선하세요.

[설계 기준]
- 주된 실루엣 → 핵심 순간(명중/섬광) → 잔광/파편 → 소멸의 타이밍을 구분하고, 역할마다 크기·밝기·등장 시점을 다르게 하세요.
- 고정 seed 를 쓰고, 파티클 수·블러·글로우는 필요한 만큼만.

[노드 계약 — 이 목록 밖의 노드·키·선택지는 쓰지 마세요]
${nodeContract()}

[문법 예시 — 그대로 복제하지 말 것]
\`\`\`json
${example}
\`\`\`

[요청]
${request || '(여기에 만들 이펙트를 설명하세요)'}
`;
  }

  // 정지 이미지 1장용 프롬프트 — frames 1, 애니메이션 값 없음
  function buildImagePrompt(request, margin = 1) {
    const example = JSON.stringify(IMAGES[0]), rMax = 32 - margin;
    const edge = margin ? `각 변의 빈 여백이 ${margin}px 안팎` : '빈 여백 없이 가장자리에 닿기 직전';
    return `역할: 당신은 픽셀 아트 노드 그래프(pxf.graph@1)로 정지 도트 이미지 1장을 설계합니다. 애니메이션이 아닙니다. 아래 계약을 그대로 지켜 마지막 요청을 구현하세요.

[출력 형식]
- 응답 전체를 \`\`\`json 코드 블록 하나로만 출력합니다. 블록 밖 설명·인사 금지. JSON 안에 주석·생략·후행 쉼표 금지.
- 최상위 키: format("pxf.graph@1"), name(1–60자), settings, nodes, links.
- settings: size ∈ {${SIZES.join(', ')}} (기본 권장 64), 나머지는 고정값 "frames":1, "fps":24, "loop":false.
- node: {"id","type","x","y","params"} — id 는 영문/숫자/_/- 만, x·y 는 편집기 배치 좌표(왼쪽→오른쪽 흐름).
- link: {"f":출발 id,"t":도착 id,"p":도착 입력 포트 번호}. 한 포트에 연결 하나, 순환 금지.
- Output 노드는 정확히 하나이며 입력 0이 연결되어야 하고, 모든 노드가 Output 으로 이어져야 합니다.
- 한도: 노드 64, 연결 128. 필요한 만큼만 쓰세요.

[파라미터 값]
- num/int: 범위 안의 고정 숫자. 키프레임({"k":...})이나 구간 보간({"a","b"})은 쓰지 마세요.
- seed: 0–99999 정수. bool: true/false. sel: options 중 하나. color: "#RRGGBB". palette: "#RRGGBB" 배열(1–32).
- 좌표 x,y 등은 0–1 화면 비율, 크기·두께·이동은 픽셀, 각도는 도.

[렌더링 규칙]
- 생성 노드는 흰색 강도 맵을 만듭니다. 색은 Palette(강도→색 밴드) 또는 Tint 로 입힙니다. Palette.cutoff 는 0보다 크게.
- 색이 다른 부위는 부위마다 따로 Palette 를 적용한 뒤 Blend mode "over" 로 쌓습니다. 같은 색 계열의 강도 맵끼리는 "max"/"add" 로 합친 뒤 Palette 를 한 번 적용합니다.
- Blend 입력 0=아래 A, 1=위 B. Mask 입력 0=원본, 1=마스크(알파 사용). Tint/Outline 입력 1=선택적 마스크.
- Noise/Gradient/Checker/Grid 는 화면 전체를 채우므로 Mask 로 영역을 제한하세요. 명암은 Gradient 를 실루엣으로 Mask 하면 넣기 쉽습니다.
- 시간 0의 한 장면만 그려집니다. Particles 는 emit "burst", start 0, fade "flat" 으로 두고 area·aw·ah 로 흩뿌리세요(속도·중력은 효과 없음). Echo 와 시간에 따른 파라미터는 쓰지 마세요.
- Output.alpha 는 "hard" 를 기본으로 하고, 반투명한 빛이나 연기에만 "soft" 를 쓰세요.
- 화면을 꽉 채우세요: 주된 실루엣이 ${edge}이 되게 하고, 그 선을 넘어 잘리지는 않게 하세요. 요청에 크기나 여백 지시가 따로 있으면 그쪽을 따르세요.
  · Shape.size 와 Arc.radius 는 지름이 아니라 반경입니다. 중심 0.5 기준 최대 반경은 settings.size/2${margin ? ` - ${margin}` : ''} (64px 이면 ${rMax}), Outline 을 쓰면 그 두께만큼 더 줄입니다.
- 배경은 투명.

[설계 기준]
- 작은 크기에서도 무엇인지 알아볼 수 있는 실루엣을 먼저 잡고, 광원 방향을 하나로 정해 밝은 면·기본 면·어두운 면을 나누세요.
- 4–8색의 절제된 팔레트, 선명한 픽셀 덩어리, 어두운 외곽선과 작은 하이라이트를 우선하세요.

[노드 계약 — 이 목록 밖의 노드·키·선택지는 쓰지 마세요]
${nodeContract()}

[문법 예시 — 그대로 복제하지 말 것]
\`\`\`json
${example}
\`\`\`

[요청]
${request || '(여기에 만들 이미지를 설명하세요)'}
`;
  }

  global.PXFLib = { SAMPLES, IMAGES, RAMPS, randomGraph, variation, buildPrompt, buildImagePrompt };
})(window);
