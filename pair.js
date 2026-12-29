/* 모션 → 타격 — 모션 이펙트를 실제로 렌더링해 색·명중 순간·방향을 뽑고,
 * 그 정보로 한 세트인 타격 이펙트의 AI 요청문을 만든다. */
(function (global) {
  'use strict';
  const { Renderer, normalize } = global.PXF;

  // angle 은 화면 좌표 기준(0=오른쪽, 90=아래) — Particles.angle 과 같은 기준
  const DIRS = {
    e: { angle: 0, arrow: '→', label: '왼쪽 → 오른쪽' },
    se: { angle: 45, arrow: '↘', label: '왼쪽 위 → 오른쪽 아래' },
    s: { angle: 90, arrow: '↓', label: '위 → 아래' },
    sw: { angle: 135, arrow: '↙', label: '오른쪽 위 → 왼쪽 아래' },
    w: { angle: 180, arrow: '←', label: '오른쪽 → 왼쪽' },
    nw: { angle: -135, arrow: '↖', label: '오른쪽 아래 → 왼쪽 위' },
    n: { angle: -90, arrow: '↑', label: '아래 → 위' },
    ne: { angle: -45, arrow: '↗', label: '왼쪽 아래 → 오른쪽 위' },
    none: { angle: null, arrow: '✳', label: '방향 없음 (사방으로)' },
  };
  const ORDER = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

  const STYLES = {
    cut: { label: '날카로운 베임', text: (d) => `${d ? '방향을 따라 길게 뻗는 ' : ''}가늘고 양 끝이 뾰족한 섬광 한두 줄, 중심의 작고 강한 별 모양 섬광, 적은 수의 날카로운 파편` },
    blunt: { label: '묵직한 충격', text: () => '중심의 크고 강한 섬광, 빠르게 퍼지며 얇아지는 충격 링, 각진 굵은 파편' },
    burst: { label: '폭발', text: () => '중심에서 부풀었다가 구멍이 뚫리며 흩어지는 불규칙한 덩어리, 짧은 섬광, 사방으로 튀는 불티' },
  };

  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

  function analyzeMotion(graph) {
    const g = normalize(graph), R = new Renderer(g), N = g.settings.size, F = g.settings.frames;
    const first = new Int16Array(N * N).fill(-1), counts = new Map(), energy = [], boxes = [];
    for (let f = 0; f < F; f++) {
      const b = R.renderFrame(f);
      let e = 0, x0 = N, y0 = N, x1 = 0, y1 = 0;
      for (let p = 0, i = 0; p < N * N; p++, i += 4) {
        const a = b[i + 3]; if (a < 0.1) continue;
        const x = p % N, y = (p / N) | 0;
        e += 0.35 * a + 0.65 * lum(b[i], b[i + 1], b[i + 2]);
        if (first[p] < 0) first[p] = f;
        if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; if (y >= y1) y1 = y + 1;
        if (a >= 0.5) { const c = hex(b[i] / a, b[i + 1] / a, b[i + 2] / a); counts.set(c, (counts.get(c) || 0) + 1); }
      }
      energy.push(e); boxes.push(x1 > x0 ? [x0, y0, x1, y1] : null);
      R.invalidate();
    }
    const peak = energy.indexOf(Math.max(...energy));
    const given = g.game?.impactFrame;
    const impactFrame = Number.isInteger(given) && given >= 0 && given < F ? given : Math.max(0, peak);
    const box = boxes[impactFrame] || boxes[peak] || [0, 0, N, N];

    // 색: 많이 쓰인 순서로, 서로 충분히 다른 것만 최대 6개 → 어두운 순
    const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1, picked = [];
    for (const [c, n] of [...counts].sort((a, b) => b[1] - a[1])) {
      if (picked.length >= 6 || n / total < 0.004) break;
      const rgb = global.PXF.hexToRgb(c);
      if (picked.every((q) => Math.hypot(q.rgb[0] - rgb[0], q.rgb[1] - rgb[1], q.rgb[2] - rgb[2]) > 0.16)) picked.push({ c, rgb });
    }
    const palette = picked.sort((a, b) => lum(...a.rgb) - lum(...b.rgb)).map((q) => q.c);

    // 방향: 픽셀이 처음 켜진 시각이 어느 쪽으로 늦어지는지 본다 (명중 이후의 파편은 제외)
    let n = 0, mx = 0, my = 0, mt = 0; const until = Math.max(impactFrame, 2);
    const each = (fn) => { for (let p = 0; p < N * N; p++) if (first[p] >= 0 && first[p] <= until) fn(p % N, (p / N) | 0, first[p]); };
    each((x, y, t) => { n++; mx += x; my += y; mt += t; });
    let direction = 'none', confidence = 0;
    if (n > 3) {
      mx /= n; my /= n; mt /= n;
      let cx = 0, cy = 0, vt = 0;
      each((x, y, t) => { cx += (x - mx) * (t - mt); cy += (y - my) * (t - mt); vt += (t - mt) ** 2; });
      const len = Math.hypot(cx, cy);
      if (len > 0 && vt > 0) {
        const ux = cx / len, uy = cy / len; let vp = 0, c = 0;
        each((x, y, t) => { const q = (x - mx) * ux + (y - my) * uy; vp += q * q; c += q * (t - mt); });
        confidence = vp > 0 ? c / Math.sqrt(vp * vt) : 0;
        if (confidence >= 0.4) direction = ORDER[((Math.round(Math.atan2(uy, ux) / (Math.PI / 4)) % 8) + 8) % 8];
      }
    }
    const outline = g.nodes.find((q) => q.type === 'Outline' && !q.bypass);
    return {
      palette, impactFrame, impactGiven: impactFrame === given, direction, confidence,
      point: [Math.round((box[0] + box[2]) / 2), Math.round((box[1] + box[3]) / 2)],
      outline: outline ? outline.params.color || '#10142e' : null,
    };
  }

  // 타격의 명중·소멸 타이밍
  const hitTiming = (frames) => ({ impact: Math.min(1, frames - 1), hold: Math.min(2, frames - 1), fade: Math.max(2, Math.round((frames - 1) * 0.45)), last: frames - 1 });

  function buildHitRequest(graph, o) {
    const g = normalize(graph), s = g.settings, d = DIRS[o.direction] || DIRS.none, dir = d.angle != null, t = hitTiming(o.frames);
    const mid = Math.max(t.hold + 1, t.fade);
    return `[참고 모션] "${g.name}" 과 한 세트인 타격 이펙트를 새로 만드세요.
모션은 공격이 지나가는 궤적이고, 타격은 그 공격이 맞는 순간 맞은 자리에서 터지는 별도의 이펙트입니다. 모션을 다시 그리지 마세요.

[이어받을 것]
- 색상: ${o.palette.length ? o.palette.join(', ') + ' (어두운 순). 이 색들만 쓰고, 가장 밝은 색은 중심 섬광에 몰아 쓰세요.' : '모션과 같은 계열.'}
- 외곽선: ${o.outline ? `모션처럼 ${o.outline} 색 외곽선을 쓰세요.` : '모션에 없으니 쓰지 마세요.'}
- settings: size ${s.size}, fps ${s.fps}. 픽셀의 굵기와 색 경계의 선명함도 모션과 맞추세요.
${dir ? `- 힘의 방향: ${d.label} (Particles.angle 기준 ${d.angle}도). 파편은 이 방향으로 더 많이, 더 멀리 튀고 섬광도 이 방향으로 더 길게 뻗습니다.` : '- 힘의 방향: 특정 방향 없이 중심에서 사방으로 퍼집니다.'}

[새로 만들 것]
- 형태: ${(STYLES[o.style] || STYLES.cut).text(dir)}. 모션의 궤적 모양과 노드 구성은 따라 하지 마세요.
- 중심: 맞은 지점이 화면 중심 (0.5, 0.5) 입니다. game 에는 pivot [0.5, 0.5], logicalSize ${g.game?.logicalSize ?? s.size}, blend "${g.game?.blend === 'add' ? 'add' : 'normal'}", impactFrame ${t.impact} 을 넣으세요.
- 타이밍: frames ${o.frames}, loop false. 0프레임부터 바로 보이고 ${t.impact === t.hold ? t.hold : `${t.impact}–${t.hold}`}프레임에 가장 크고 밝습니다. 섬광은 ${mid}프레임 전에 사라지고 파편만 남아 흩어지며, ${t.last}프레임은 완전히 투명합니다. 천천히 커지는 준비 동작은 넣지 마세요.
${o.extra ? `\n[추가 요청 — 위 내용과 다르면 이쪽을 우선]\n${o.extra}\n` : ''}${o.withJson ? `\n[참고 모션 JSON — 색과 질감을 확인하는 용도이며 구조를 복제하지 말 것. 명중 순간은 ${o.impactFrame}프레임]\n${JSON.stringify(g)}` : ''}`.trim();
  }

  global.PXFPair = { DIRS, STYLES, analyzeMotion, buildHitRequest };
})(window);
