/* 꽉 채우기 — 전체 프레임에서 실제로 보이는 영역을 재고, 색·외곽선 처리 앞에
 * Transform(id: fit) 을 하나 넣어 화면에 맞춘다. 다시 실행하면 같은 노드를 고쳐 쓴다. */
(function (global) {
  'use strict';
  const { Renderer, normalize, clamp } = global.PXF;

  // 이 노드들은 확대한 뒤에 적용해야 외곽선·블록·글로우 두께가 그대로 유지된다
  const POST = new Set(['Palette', 'Tint', 'Quantize', 'Outline', 'Glow', 'Blur', 'Levels', 'Dither', 'Pixelate']);
  const SPREAD = new Set(['Outline', 'Glow', 'Blur']);
  const VISIBLE = 0.1; // 이보다 옅은 픽셀은 여백으로 본다
  const isFit = (n) => !!n && n.type === 'Transform' && /^fit\d*$/.test(n.id);
  const r4 = (v) => Math.round(v * 1e4) / 1e4;

  // 모든 프레임을 합친 보이는 영역 [x0,y0,x1,y1) — 아무것도 없으면 null
  function bounds(graph) {
    const R = new Renderer(graph), N = graph.settings.size;
    let x0 = N, y0 = N, x1 = 0, y1 = 0;
    for (let f = 0; f < graph.settings.frames; f++) {
      const b = R.renderFrame(f);
      for (let y = 0, i = 3; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
        if (b[i] < VISIBLE) continue;
        if (x < x0) x0 = x; if (x >= x1) x1 = x + 1;
        if (y < y0) y0 = y; if (y >= y1) y1 = y + 1;
      }
      R.invalidate();
    }
    return x1 > x0 ? [x0, y0, x1, y1] : null;
  }

  // Output 에서 거슬러 올라가 Transform 을 끼울 연결을 찾는다
  function findSlot(g) {
    const node = (id) => g.nodes.find((n) => n.id === id);
    const input = (id, p) => g.links.find((l) => l.t === id && l.p === p);
    const out = g.nodes.find((n) => n.type === 'Output');
    if (!out) return null;
    const post = [], seen = new Set();
    let link = input(out.id, 0);
    while (link) {
      const src = node(link.f);
      if (!src || seen.has(src.id)) return null;
      seen.add(src.id);
      if (isFit(src)) return { link, fit: src, post };
      // 마스크가 달렸거나 다른 곳에서도 쓰이는 노드는 통째로 확대한다
      const shared = g.links.filter((l) => l.f === src.id).length > 1;
      if (!POST.has(src.type) || input(src.id, 1) || shared || !input(src.id, 0)) return { link, fit: null, post };
      post.push(src);
      link = input(src.id, 0);
    }
    return null;
  }

  // fit 노드가 p(0..1) 를 옮기는 변환과 그 역변환 (pivot 보정용)
  const fwd = (P, N, p) => [0.5 + P.tx / N + (p[0] - 0.5) * P.sx, 0.5 + P.ty / N + (p[1] - 0.5) * P.sy];
  const inv = (P, N, p) => [0.5 + (p[0] - 0.5 - P.tx / N) / P.sx, 0.5 + (p[1] - 0.5 - P.ty / N) / P.sy];
  const IDENTITY = { tx: 0, ty: 0, sx: 1, sy: 1 };
  function movePivot(g, fn, P) {
    if (!g.game || !Array.isArray(g.game.pivot)) return;
    g.game.pivot = fn({ ...IDENTITY, ...P }, g.settings.size, g.game.pivot).map((v) => r4(clamp(v, 0, 1)));
  }

  const hasFit = (g) => !!findSlot(g)?.fit;

  function removeFit(graph) {
    const g = normalize(graph), slot = findSlot(g);
    if (!slot?.fit) return g;
    const id = slot.fit.id, src = g.links.find((l) => l.t === id && l.p === 0);
    movePivot(g, inv, slot.fit.params);
    g.links = g.links.filter((l) => l.t !== id);
    if (src) g.links.forEach((l) => { if (l.f === id) l.f = src.f; });
    else g.links = g.links.filter((l) => l.f !== id);
    g.nodes = g.nodes.filter((n) => n.id !== id);
    return g;
  }

  /* opts: margin(px), stretch(가로세로 따로)
   * → { graph, before, after, scale:[x,y], cut:[왼,위,오,아래], limited } 또는 { error } */
  function fillGraph(graph, opts = {}) {
    const margin = clamp(Math.round(opts.margin ?? 1), 0, 8);
    const base = removeFit(graph), N = base.settings.size;
    const slot = findSlot(base);
    if (!slot) return { error: 'Output 까지 이어진 노드가 없습니다.' };
    if (base.nodes.length >= 64 || base.links.length >= 128) return { error: '노드나 연결이 한도에 닿아 Transform 을 넣을 수 없습니다.' };
    const full = bounds(base);
    if (!full) return { error: '보이는 픽셀이 없어 맞출 수 없습니다.' };

    // 외곽선·글로우가 바깥으로 번지는 두께는 확대되지 않으니 따로 뺀다
    let core = full, pad = 0;
    const spread = slot.post.filter((n) => SPREAD.has(n.type) && !n.bypass);
    if (spread.length) {
      const bare = normalize(base), ids = new Set(spread.map((n) => n.id));
      bare.nodes.forEach((n) => { if (ids.has(n.id)) n.bypass = true; });
      core = bounds(bare) || full;
      pad = Math.max(0, core[0] - full[0], core[1] - full[1], full[2] - core[2], full[3] - core[3]);
    }
    // 이미 화면 끝에 닿은 변은 잘린 단면이 드러나지 않게 끝에 붙여 둔다
    const cut = [core[0] <= 0, core[1] <= 0, core[2] >= N, core[3] >= N];
    const inset = (i) => (cut[i] ? 0 : margin + pad);
    const t = [inset(0), inset(1), N - inset(2), N - inset(3)];
    let sx = (t[2] - t[0]) / (core[2] - core[0]), sy = (t[3] - t[1]) / (core[3] - core[1]);
    if (!opts.stretch) sx = sy = Math.min(sx, sy);
    const want = [sx, sy];
    sx = clamp(sx, 0.05, 4); sy = clamp(sy, 0.05, 4);

    // 남는 축은 가운데로, 단 잘린 변이 있으면 그 변에 붙인다
    const place = (c0, c1, t0, t1, s, cut0, cut1) => {
      const len = (c1 - c0) * s;
      const start = cut0 && !cut1 ? t0 : cut1 && !cut0 ? t1 - len : t0 + (t1 - t0 - len) / 2;
      return start - N / 2 - (c0 - N / 2) * s;
    };
    const tx = place(core[0], core[2], t[0], t[2], sx, cut[0], cut[2]);
    const ty = place(core[1], core[3], t[1], t[3], sy, cut[1], cut[3]);
    const params = { tx: r4(clamp(tx, -96, 96)), ty: r4(clamp(ty, -96, 96)), sx: r4(sx), sy: r4(sy) };
    const limited = Math.abs(want[0] - sx) > 1e-6 || Math.abs(want[1] - sy) > 1e-6 || Math.abs(tx) > 96 || Math.abs(ty) > 96;

    // 연결 사이에 끼우고 뒤쪽 노드를 오른쪽으로 민다
    const g = base, dst = g.nodes.find((n) => n.id === slot.link.t);
    let id = 'fit', i = 2;
    while (g.nodes.some((n) => n.id === id)) id = 'fit' + i++;
    const at = { x: dst.x, y: dst.y };
    g.nodes.forEach((n) => { if (n.x >= at.x) n.x += 220; });
    g.nodes.push({ id, type: 'Transform', x: at.x, y: at.y, params });
    g.links.push({ f: slot.link.f, t: id, p: 0 });
    slot.link.f = id;
    movePivot(g, fwd, params);
    return { graph: g, before: full, after: bounds(g), scale: [params.sx, params.sy], cut, limited };
  }

  global.PXFFill = { bounds, fillGraph, removeFit, hasFit };
})(window);
