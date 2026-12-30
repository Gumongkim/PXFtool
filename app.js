/* PXF 이펙트 공방 — UI (피드 · 라이브러리 · 노드 편집기) */
(function () {
  'use strict';
  const { NODE_DEFS, CATS, CAT_COLORS, SIZES, EASINGS, Renderer, validate, normalize, parseGraphText, evalAnim, isAnim } = window.PXF;
  const { SAMPLES, IMAGES, randomGraph, variation, buildPrompt, buildImagePrompt } = window.PXFLib;
  const { bounds, fillGraph, removeFit, hasFit } = window.PXFFill;
  const { DIRS, STYLES, analyzeMotion, buildHitRequest } = window.PXFPair;

  // ---------- 유틸 ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const icon = (n) => `<svg class="i"><use href="#ic-${n}"/></svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function toast(msg, err) {
    const t = el(`<div class="toast${err ? ' err' : ''}">${esc(msg)}</div>`);
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }
  function download(name, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const fileName = (g, ext) => (g.name || 'effect').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 50) + '.' + ext;
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch {
      const ta = el('<textarea style="position:fixed;opacity:0"></textarea>'); ta.value = t; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* 무시 */ } ta.remove(); return ok;
    }
  }
  const fmtDate = (ts) => { const d = new Date(ts); return `${d.getMonth() + 1}. ${d.getDate()}.`; };

  // ---------- 저장소 ----------
  const KEY = 'pxf-studio.items.v1';
  let memStore = null;
  const Store = {
    load() {
      try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return memStore || []; }
    },
    save(items) {
      memStore = items;
      try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { toast('브라우저 저장소에 쓸 수 없어 이번 세션에만 보관합니다.', true); }
    },
  };
  // 꽉 채우기와 AI 프롬프트가 함께 쓰는 여백(px)
  const MARGIN_KEY = 'pxf-studio.margin.v1', MARGINS = [0, 1, 2, 3, 4];
  let fillMargin = 1;
  try { const v = localStorage.getItem(MARGIN_KEY); if (v !== null && MARGINS.includes(+v)) fillMargin = +v; } catch { /* 기본값 사용 */ }
  const setMargin = (v) => { fillMargin = v; try { localStorage.setItem(MARGIN_KEY, v); } catch { /* 이번 세션만 */ } };
  const marginOptions = () => MARGINS.map((v) => `<option value="${v}" ${v === fillMargin ? 'selected' : ''}>${v ? v + 'px' : '0px (여백 없음)'}</option>`).join('');
  let items = Store.load();
  // meta: { kind: 'motion' | 'hit' | '', pair: { ref, start, x, y } | null } — PXF JSON 에는 넣지 않고 항목에만 둔다
  const putItem = (graph, id, meta) => {
    const now = Date.now(), extra = meta ? { kind: meta.kind || '', pair: meta.pair ? clone(meta.pair) : null } : {};
    if (id) { const it = items.find((i) => i.id === id); if (it) { Object.assign(it, { graph: clone(graph), updated: now }, extra); Store.save(items); return id; } }
    const nid = uid(); items.unshift({ id: nid, graph: clone(graph), created: now, updated: now, ...extra }); Store.save(items); return nid;
  };

  // 1프레임 작품은 애니메이션이 아니라 도트 이미지로 다룬다
  const isStill = (g) => g.settings.frames === 1;

  // ---------- 모션 / 타격 분류 ----------
  const KINDS = { motion: '모션', hit: '타격', '': '미분류' };
  const SYS_KIND = { '푸른 참격': 'motion', '보랏빛 낙뢰': 'motion', '얼음 가시 솟구침': 'motion', '주황 충격파': 'hit', '화염 폭발': 'hit' };
  const sysMeta = (g) => ({ kind: SYS_KIND[g.name] || '', pair: null, ref: 's:' + g.name });
  const itemMeta = (i) => ({ kind: i.kind || '', pair: i.pair || null, ref: 'i:' + i.id });
  // ref 는 내 작품 i:<id>, 기본 제공 s:<이름>
  function resolveRef(ref) {
    if (!ref) return null;
    return ref[0] === 'i' ? items.find((i) => 'i:' + i.id === ref)?.graph || null : SAMPLES.find((g) => 's:' + g.name === ref) || null;
  }
  const motionWorks = () => [...items.filter((i) => i.kind === 'motion' && !isStill(i.graph)).map((i) => ({ ref: 'i:' + i.id, graph: i.graph })),
    ...SAMPLES.filter((g) => SYS_KIND[g.name] === 'motion').map((g) => ({ ref: 's:' + g.name, graph: g }))];
  const badge = (kind) => (kind ? `<span class="badge ${kind}">${KINDS[kind]}</span>` : '');
  const defaultPair = (ref, graph) => { const a = analyzeMotion(graph); return { ref, start: a.impactFrame, x: a.point[0], y: a.point[1] }; };

  // ---------- 프레임 렌더 ----------
  function renderFrames(graph) {
    const r = new Renderer(normalize(graph));
    const N = r.N, out = [];
    for (let f = 0; f < r.graph.settings.frames; f++) {
      const c = document.createElement('canvas'); c.width = c.height = N;
      c.getContext('2d').putImageData(r.toImageData(r.renderFrame(f)), 0, 0);
      out.push(c);
    }
    return out;
  }
  function sheetCanvas(frames, scale, layout) {
    const N = frames[0].width, n = frames.length;
    const cols = layout === 'grid' ? Math.ceil(Math.sqrt(n)) : n, rows = Math.ceil(n / cols);
    const c = document.createElement('canvas'); c.width = cols * N * scale; c.height = rows * N * scale;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    frames.forEach((fr, i) => x.drawImage(fr, (i % cols) * N * scale, Math.floor(i / cols) * N * scale, N * scale, N * scale));
    return c;
  }
  async function exportAs(graph, kind, scale = 1, layout = 'strip') {
    const g = normalize(graph);
    if (kind === 'json') return download(fileName(g, 'json'), JSON.stringify(g, null, 2), 'application/json');
    const frames = renderFrames(g);
    if (kind === 'gif') {
      const N = g.settings.size * scale;
      const imgs = frames.map((fr) => { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(fr, 0, 0, N, N); return x.getImageData(0, 0, N, N); });
      const bytes = window.encodeGIF(imgs, N, N, Math.max(2, Math.round(100 / g.settings.fps)), true);
      return download(fileName(g, 'gif'), new Blob([bytes], { type: 'image/gif' }));
    }
    const c = sheetCanvas(frames, scale, layout);
    c.toBlob((b) => download(fileName(g, 'png'), b), 'image/png');
  }

  // 공유 링크(#g=...) — 서버 없이 그래프를 URL 에 압축해 담는다
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  async function packGraph(g) {
    const raw = new TextEncoder().encode(JSON.stringify(normalize(g)));
    if (window.CompressionStream) {
      const buf = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
      return 'z' + b64u(new Uint8Array(buf));
    }
    return 'j' + b64u(raw);
  }
  async function unpackGraph(s) {
    let bytes = unb64u(s.slice(1));
    if (s[0] === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function shareLink(g) {
    const url = location.href.split('#')[0] + '#g=' + (await packGraph(g));
    if (await copyText(url)) toast('공유 링크를 복사했습니다'); else prompt('공유 링크', url);
  }

  // ---------- 카드 애니메이션 ----------
  const live = new Map(); // canvas → {frames,fps,loop,t0}
  const pending = [];
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      const c = e.target;
      if (e.isIntersecting) { if (!c._frames) pending.push(c); else live.set(c, c._anim); } else live.delete(c);
    }
  }, { rootMargin: '200px' });
  function pump() {
    const c = pending.shift();
    if (c && c.isConnected && !c._frames) {
      try {
        c._frames = renderFrames(c._graph);
        const s = c._graph.settings;
        c._anim = { fps: s.fps, loop: s.loop, t0: performance.now() };
        live.set(c, c._anim);
      } catch (err) { console.error(err); }
    }
    setTimeout(pump, pending.length ? 0 : 120);
  }
  pump();
  (function tick(now) {
    for (const [c, a] of live) {
      if (!c.isConnected) { live.delete(c); continue; }
      const fr = c._frames, n = fr.length, cyc = a.loop || n === 1 ? n : n + Math.ceil(a.fps * 0.45);
      const i = Math.floor(Math.max(0, now - a.t0) / 1000 * a.fps) % cyc;
      if (c._last === i) continue;
      c._last = i;
      const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
      if (i < n) x.drawImage(fr[i], 0, 0);
    }
    requestAnimationFrame(tick);
  })(performance.now());
  function stageCanvas(graph) {
    const g = normalize(graph);
    const c = document.createElement('canvas'); c.width = c.height = g.settings.size;
    c._graph = g; io.observe(c);
    return c;
  }

  // ---------- 메뉴 / 모달 ----------
  let openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
  function popMenu(x, y, entries, tall) {
    closeMenu();
    const m = el(`<div class="popmenu${tall ? ' tall' : ''}"></div>`);
    for (const e of entries) {
      if (e.group) { m.appendChild(el(`<div class="grp">${esc(e.group)}</div>`)); continue; }
      const b = el(`<button class="${e.danger ? 'danger' : ''}">${e.icon ? icon(e.icon) : ''}${esc(e.label)}</button>`);
      b.onclick = () => { closeMenu(); e.run(); };
      m.appendChild(b);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    openMenu = m;
    return m;
  }
  document.addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);

  function modal({ title, body, buttons = [], wide }) {
    const back = el(`<div class="modal-back"><div class="modal${wide ? ' wide' : ''}" role="dialog" aria-label="${esc(title)}">
      <header><h2>${esc(title)}</h2><button class="icon-btn" data-x aria-label="닫기">${icon('x')}</button></header>
      <div class="body"></div><footer></footer></div></div>`);
    const bodyEl = $('.body', back);
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    $('[data-x]', back).onclick = close;
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    const foot = $('footer', back);
    for (const b of buttons) {
      const btn = el(`<button class="btn${b.primary ? ' primary' : ''}">${b.icon ? icon(b.icon) : ''}${esc(b.label)}</button>`);
      btn.onclick = () => b.run({ close, body: bodyEl, btn });
      foot.appendChild(btn);
    }
    if (!buttons.length) foot.remove();
    document.body.appendChild(back);
    return { close, body: bodyEl, root: back };
  }
  function reportHTML(rep) {
    if (!rep.errs.length && !rep.warns.length) return '<div class="msg ok">계약 검사를 통과했습니다.</div>';
    let h = '';
    if (rep.errs.length) h += `<div class="msg err"><b>오류 ${rep.errs.length}</b><ul>${rep.errs.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    if (rep.warns.length) h += `<div class="msg warn"><b>경고 ${rep.warns.length}</b><ul>${rep.warns.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    return h;
  }

  // ---------- 가져오기 ----------
  function openGraphFromText(text, after, meta) {
    let g;
    try { g = parseGraphText(text); } catch (e) { toast('JSON 을 읽을 수 없습니다: ' + e.message, true); return false; }
    if (meta?.still && g?.settings?.frames > 1) toast(`${g.settings.frames}프레임 JSON 이라 이미지가 아닌 애니메이션으로 엽니다`, true);
    const rep = validate(g);
    if (rep.errs.length) {
      const m = modal({ title: '검사 결과', body: reportHTML(rep) + '<div class="hint">오류가 있어도 가능한 범위에서 보정해 열 수 있습니다.</div>', buttons: [
        { label: '취소', run: ({ close }) => close() },
        { label: '보정해서 열기', primary: true, run: ({ close }) => { close(); after && after(); Editor.open(normalize(g), null, meta); } },
      ] });
      return m;
    }
    after && after();
    Editor.open(normalize(g), null, meta);
    if (rep.warns.length) toast(`경고 ${rep.warns.length}건 — 편집기의 '검사'에서 확인하세요`);
    return true;
  }
  function pasteDialog(prefill = '', meta = null) {
    const m = modal({ title: 'JSON 붙여넣기', wide: true,
      body: `<label class="f">pxf.graph@1 JSON 또는 AI 응답 전체 (\`\`\`json 블록 자동 인식)<textarea class="code" id="pasteArea" spellcheck="false" placeholder='{"format":"pxf.graph@1", ...}'></textarea></label>`,
      buttons: [
        { label: '취소', run: ({ close }) => close() },
        { label: '불러오기', primary: true, run: ({ close, body }) => openGraphFromText($('#pasteArea', body).value, close, meta) },
      ] });
    const ta = $('#pasteArea', m.body); ta.value = prefill; ta.focus();
  }
  const fileInput = $('#fileInput');
  fileInput.onchange = async () => {
    const files = [...fileInput.files]; fileInput.value = '';
    if (!files.length) return;
    if (files.length === 1) { openGraphFromText(await files[0].text()); return; }
    let ok = 0;
    for (const f of files) {
      try { const g = parseGraphText(await f.text()); if (!validate(g).errs.length) { putItem(normalize(g)); ok++; } } catch { /* 건너뜀 */ }
    }
    toast(`${ok}/${files.length}개 파일을 내 공방에 추가했습니다`);
    renderView();
  };
  // 드래그 앤 드롭
  document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', async (e) => {
    const f = e.dataTransfer?.files?.[0]; if (!f) return;
    e.preventDefault(); openGraphFromText(await f.text());
  });

  function aiDialog(still = false) {
    const text = (body) => (still ? buildImagePrompt : buildPrompt)($('#aiReq', body).value.trim(), fillMargin);
    const m = modal({ title: 'AI에게 전달할 프롬프트', wide: true,
      body: `<label class="f">결과물<select id="aiKind"><option value="anim">애니메이션 이펙트</option><option value="still" ${still ? 'selected' : ''}>도트 이미지 1장</option></select></label>
        <label class="f"><span id="aiWhat"></span><textarea id="aiReq"></textarea></label>
        <label class="f">화면 여백 — 가장 큰 프레임 기준, 꽉 채우기와 같은 값을 씁니다<select id="aiMargin">${marginOptions()}</select></label>
        <div class="msg">이 공방의 노드 계약과 규칙이 담긴 프롬프트를 만듭니다. Claude 같은 AI 에 붙여넣어 보내고, 받은 <b>\`\`\`json</b> 코드 블록을 그대로 공방에 붙여넣으세요.</div>
        <div class="hint" id="aiLen"></div>`,
      buttons: [
        { label: '일반 AI용 TXT', icon: 'save', run: ({ body }) => download(still ? 'pxf-image-prompt.txt' : 'pxf-prompt.txt', text(body), 'text/plain') },
        { label: '프롬프트 복사', icon: 'copy', run: async ({ body }) => { const ok = await copyText(text(body)); toast(ok ? '프롬프트를 복사했습니다' : '복사하지 못했습니다', !ok); } },
        { label: '받은 JSON 붙여넣기 →', primary: true, run: ({ close }) => { close(); pasteDialog('', still ? { still } : null); } },
      ] });
    const upd = () => { $('#aiLen', m.body).textContent = `프롬프트 길이 약 ${text(m.body).length.toLocaleString()}자`; };
    const setKind = () => {
      $('#aiWhat', m.body).textContent = still ? '만들 이미지' : '만들 이펙트';
      $('#aiReq', m.body).placeholder = still ? '빨간 물약이 담긴 유리병 아이콘. 64px, 왼쪽 위에서 빛이 들어오게.' : '보랏빛 번개가 바닥에서 솟고 작은 파편이 흩어지는 효과. 64px, 24프레임, 반복 없이.';
      upd();
    };
    $('#aiKind', m.body).onchange = (e) => { still = e.target.value === 'still'; setKind(); };
    $('#aiReq', m.body).addEventListener('input', upd); setKind();
    $('#aiMargin', m.body).onchange = (e) => { setMargin(+e.target.value); upd(); };
    $('#aiReq', m.body).focus();
  }

  // 모션을 분석해 한 세트인 타격의 프롬프트를 만든다. ref 가 있으면 결과를 그 모션과 짝지어 연다
  function hitDialog(graph, ref) {
    const g = normalize(graph), a = analyzeMotion(g), F = g.settings.frames;
    const st = { palette: [...a.palette], direction: a.direction, impactFrame: a.impactFrame, outline: a.outline, style: a.direction === 'none' ? 'burst' : 'cut', frames: 9, extra: '', withJson: true };
    const request = () => buildHitRequest(g, st), full = () => buildPrompt(request(), fillMargin);
    const m = modal({ title: '이 모션으로 타격 만들기', wide: true,
      body: `<div class="hit-grid">
        <div class="hit-col"><div class="stage"><span class="meta">${g.settings.size}px · ${F}f</span></div><div><b>${esc(g.name)}</b><div class="hint">${a.outline ? '외곽선 있음' : '외곽선 없음'} · ${g.settings.fps}fps</div></div></div>
        <div class="hit-col">
          <div><div class="cap">이어받을 색</div><div class="swatches" id="hPal"></div></div>
          <div class="row2">
            <div><div class="cap">힘의 방향</div><div class="dirpad" id="hDir">${['nw', 'n', 'ne', 'w', 'none', 'e', 'sw', 's', 'se'].map((k) => `<button data-d="${k}" title="${DIRS[k].label}" aria-label="${DIRS[k].label}">${DIRS[k].arrow}</button>`).join('')}</div><div class="hint" id="hDirText" style="margin-top:6px"></div></div>
            <div class="hit-col"><label class="f">모션의 명중 프레임 (0–${F - 1})<input type="number" id="hImpact" min="0" max="${F - 1}" value="${st.impactFrame}"></label>
              <label class="f">타격 길이 (프레임)<input type="number" id="hFrames" min="4" max="32" value="${st.frames}"></label></div>
          </div>
          <div class="row2"><label class="f">타격 느낌<select id="hStyle">${Object.entries(STYLES).map(([k, v]) => `<option value="${k}" ${k === st.style ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
            <label class="f">화면 여백<select id="hMargin">${marginOptions()}</select></label></div>
          <label class="f">추가 요청 (선택)<textarea id="hExtra" style="min-height:64px" placeholder="예: 파편은 3개만, 섬광은 십자 모양으로"></textarea></label>
          <label><input type="checkbox" id="hJson" checked> 모션 JSON 도 참고 자료로 넣기</label>
        </div></div>
        <div class="hint">색·명중 프레임·방향은 모션을 렌더링해 추정한 값입니다. 다르면 고쳐 주세요. <span id="hLen"></span></div>`,
      buttons: [
        { label: '일반 AI용 TXT', icon: 'save', run: () => download('pxf-hit-prompt.txt', full(), 'text/plain') },
        { label: '프롬프트 복사', icon: 'copy', run: async () => { const ok = await copyText(full()); toast(ok ? '타격 프롬프트를 복사했습니다' : '복사하지 못했습니다', !ok); } },
        { label: '받은 JSON 붙여넣기 →', primary: true, run: ({ close }) => { close(); pasteDialog('', { kind: 'hit', fresh: true, pair: ref ? { ref, start: st.impactFrame, x: a.point[0], y: a.point[1] } : null }); } },
      ] });
    const q = (s) => $(s, m.body);
    $('.stage', m.body).prepend(stageCanvas(g));
    const upd = () => {
      $$('#hDir button', m.body).forEach((b) => { const on = b.dataset.d === st.direction; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      q('#hDirText').textContent = DIRS[st.direction].label;
      q('#hLen').textContent = `프롬프트 길이 약 ${full().length.toLocaleString()}자`;
    };
    const drawPal = () => {
      const box = q('#hPal'); box.innerHTML = '';
      st.palette.forEach((c, i) => {
        const s = el(`<span><input type="color" aria-label="색 ${i + 1}"><button title="이 색 빼기" aria-label="색 ${i + 1} 빼기">×</button></span>`);
        $('input', s).value = c; $('input', s).oninput = (e) => { st.palette[i] = e.target.value; upd(); };
        $('button', s).onclick = () => { st.palette.splice(i, 1); drawPal(); upd(); };
        box.append(s);
      });
      if (st.palette.length < 8) { const add = el('<button title="색 추가" aria-label="색 추가">+</button>'); add.onclick = () => { st.palette.push(st.palette.at(-1) || '#ffffff'); drawPal(); upd(); }; box.append(add); }
    };
    $$('#hDir button', m.body).forEach((b) => (b.onclick = () => { st.direction = b.dataset.d; upd(); }));
    const int = (id, key, lo, hi) => { q(id).onchange = (e) => { const v = e.target.value === '' ? st[key] : Math.max(lo, Math.min(hi, Math.round(+e.target.value))); st[key] = v; e.target.value = v; upd(); }; };
    int('#hImpact', 'impactFrame', 0, F - 1); int('#hFrames', 'frames', 4, 32);
    q('#hStyle').onchange = (e) => { st.style = e.target.value; upd(); };
    q('#hMargin').onchange = (e) => { setMargin(+e.target.value); upd(); };
    q('#hExtra').oninput = (e) => { st.extra = e.target.value.trim(); upd(); };
    q('#hJson').onchange = (e) => { st.withJson = e.target.checked; upd(); };
    drawPal(); upd();
  }

  // 모션 위에 타격을 겹쳐 재생한다. 바뀐 짝 정보는 onChange 로 돌려준다
  function overlayDialog(hitGraph, pair, onChange) {
    const hit = normalize(hitGraph), hf = renderFrames(hit), H = hit.settings.size, hs = hit.settings;
    const works = motionWorks();
    if (pair && !works.some((w) => w.ref === pair.ref) && resolveRef(pair.ref)) works.unshift({ ref: pair.ref, graph: resolveRef(pair.ref) });
    if (pair && !resolveRef(pair.ref)) pair = null;
    let P = pair ? clone(pair) : null, mo = null, mf = null, M = 64, ms = null;
    const m = modal({ title: '모션과 겹쳐 보기', wide: true,
      body: `<label class="f">기준 모션<select id="oRef"><option value="">모션을 고르세요</option>${works.map((w) => `<option value="${esc(w.ref)}">${esc(w.graph.name)}${w.ref[0] === 's' ? ' (기본 제공)' : ''}</option>`).join('')}</select></label>
        <div class="ov"><canvas></canvas><i></i></div>
        <div class="ov-bar"><button class="sq" id="oPlay" aria-label="재생/정지"></button><input type="range" id="oScrub" min="0" step="1" aria-label="프레임">
          <select id="oSpeed" aria-label="재생 속도"><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select><span class="fr" id="oFr"></span></div>
        <div class="row3"><label class="f">타격 시작 (모션 프레임)<input type="number" id="oStart" min="0" max="63"></label>
          <label class="f">맞는 위치 x (px)<input type="number" id="oX"></label><label class="f">맞는 위치 y (px)<input type="number" id="oY"></label></div>
        <div class="hint">화면을 클릭하면 그 자리가 맞는 위치가 됩니다. ${onChange ? '값은 이 타격 작품과 함께 저장됩니다.' : '기본 제공 작품이라 값은 저장되지 않습니다.'}</div>`,
      buttons: [{ label: '닫기', primary: true, run: ({ close }) => close() }] });
    const q = (s) => $(s, m.body), cv = $('.ov canvas', m.body), cross = $('.ov i', m.body);
    let playing = true, tick = 0, acc = 0, last = performance.now(), shown = -1;
    // 시간 단위는 모션 프레임. 타격은 자기 fps 로 환산한다
    const hitEnd = () => P.start + Math.ceil(hf.length / hs.fps * ms.fps);
    const total = () => Math.max(ms.loop ? 0 : mf.length, hitEnd());
    const draw = () => {
      const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height);
      if (!mf) return;
      const o = H / 2, fi = ms.loop ? tick % mf.length : tick;
      x.globalCompositeOperation = 'source-over'; if (fi < mf.length) x.drawImage(mf[fi], o, o);
      const h = tick >= P.start ? Math.floor((tick - P.start) / ms.fps * hs.fps + 1e-6) : -1;
      if (h >= 0 && h < hf.length) { x.globalCompositeOperation = hit.game?.blend === 'add' ? 'lighter' : 'source-over'; x.drawImage(hf[h], Math.round(o + P.x - H / 2), Math.round(o + P.y - H / 2)); }
      q('#oScrub').max = total() - 1; q('#oScrub').value = Math.min(tick, total() - 1);
      q('#oFr').textContent = `모션 ${fi < mf.length ? fi : '끝'} · 타격 ${h < 0 ? '–' : h < hf.length ? h : '끝'}`;
      q('#oPlay').innerHTML = icon(playing ? 'pause' : 'play');
    };
    const sync = (save) => {
      const off = !P; for (const id of ['#oStart', '#oX', '#oY', '#oScrub', '#oPlay']) q(id).disabled = off;
      cross.style.display = off ? 'none' : '';
      if (!off) { q('#oStart').value = P.start; q('#oX').value = P.x; q('#oY').value = P.y; cross.style.left = (H / 2 + P.x) / (M + H) * 100 + '%'; cross.style.top = (H / 2 + P.y) / (M + H) * 100 + '%'; }
      shown = -1; draw(); if (save && onChange) onChange(P ? clone(P) : null);
    };
    const load = () => {
      mo = P && resolveRef(P.ref); mf = null; tick = 0; acc = 0;
      if (mo) { mo = normalize(mo); ms = mo.settings; M = ms.size; mf = renderFrames(mo); } else P = null;
      cv.width = cv.height = M + H;
    };
    q('#oRef').value = P?.ref || '';
    q('#oRef').onchange = (e) => { const ref = e.target.value; P = ref ? defaultPair(ref, resolveRef(ref)) : null; load(); sync(true); };
    const num = (id, key, hi) => { q(id).onchange = (e) => { if (!P) return; P[key] = Math.max(0, Math.min(hi(), Math.round(+e.target.value) || 0)); sync(true); }; };
    num('#oStart', 'start', () => 63); num('#oX', 'x', () => M); num('#oY', 'y', () => M);
    $('.ov', m.body).onclick = (e) => {
      if (!P) return; const r = cv.getBoundingClientRect(), at = (v, o, s) => Math.max(0, Math.min(M, Math.round((v - o) / s * (M + H) - H / 2)));
      P.x = at(e.clientX, r.left, r.width); P.y = at(e.clientY, r.top, r.height); sync(true);
    };
    q('#oPlay').onclick = () => { playing = !playing; shown = -1; };
    q('#oScrub').oninput = (e) => { playing = false; tick = +e.target.value; shown = -1; };
    load(); sync(false);
    (function loop(now) {
      if (!m.root.isConnected) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      if (mf && playing) { acc += dt * ms.fps * +q('#oSpeed').value; while (acc >= 1) { acc--; tick++; } if (tick >= total() + Math.ceil(ms.fps * 0.4)) tick = 0; }
      if (mf && shown !== tick) { shown = tick; draw(); }
      requestAnimationFrame(loop);
    })(performance.now());
  }

  function exportDialog(graph) {
    const g = normalize(graph), still = isStill(g);
    const m = modal({ title: still ? '이미지 내보내기' : '내보내기',
      body: `<div class="row2">
        <label class="f">형식<select id="exKind">${still ? '<option value="strip">PNG 이미지 1장 (투명 배경)</option>' : '<option value="strip">PNG 스프라이트 시트 (가로 한 줄)</option><option value="grid">PNG 스프라이트 시트 (격자)</option><option value="gif">GIF 애니메이션</option>'}<option value="json">PXF JSON</option></select></label>
        <label class="f">배율<select id="exScale">${[1, 2, 3, 4, 6, 8].map((s) => `<option value="${s}">${s}× (${g.settings.size * s}px)</option>`).join('')}</select></label></div>
        <div class="hint">${g.settings.size}×${g.settings.size}px${still ? ' 원본을 픽셀이 번지지 않게 정수배로 키웁니다.' : ` · ${g.settings.frames}프레임 · ${g.settings.fps}fps${g.game?.impactFrame != null ? ' · 명중 프레임 ' + g.game.impactFrame : ''}. GIF 는 알파 50% 기준으로 투명 처리됩니다.`}</div>`,
      buttons: [{ label: '취소', run: ({ close }) => close() }, { label: '내려받기', primary: true, run: ({ body, close }) => {
        const k = $('#exKind', body).value, s = +$('#exScale', body).value;
        exportAs(g, k === 'strip' || k === 'grid' ? 'png' : k, s, k);
        if (still) close();
      } }] });
    return m;
  }

  // ---------- 피드 / 라이브러리 ----------
  let view = 'feed', query = '', kindFilter = 'all';
  const content = $('#content');
  function renameItem(id) {
    const it = items.find((i) => i.id === id), n = prompt('새 이름 (1–60자)', it.graph.name);
    if (n && n.trim()) { it.graph.name = n.trim().slice(0, 60); Store.save(items); renderView(); }
  }
  function deleteItem(id) {
    const it = items.find((i) => i.id === id);
    if (confirm(`"${it.graph.name}" 을(를) 삭제할까요? 되돌릴 수 없습니다.`)) { items = items.filter((i) => i.id !== id); Store.save(items); renderView(); }
  }
  function postCard(graph, opts) {
    const g = normalize(graph), s = g.settings, { kind, pair, ref } = opts.meta;
    const overlay = () => overlayDialog(g, opts.id ? items.find((i) => i.id === opts.id)?.pair : pair, opts.id ? (p) => { const it = items.find((i) => i.id === opts.id); if (it) { it.pair = p; Store.save(items); } } : null);
    const card = el(`<article class="post">
      <div class="avatar${opts.sys ? ' sys' : ''}">${opts.sys ? 'PX' : '나'}</div>
      <div style="min-width:0">
        <div class="post-head"><b>${opts.sys ? '기본 제공' : '내 작품'}</b><span class="date">${opts.date ? fmtDate(opts.date) : ''}</span>
          <button class="icon-btn menu-btn" aria-label="${esc(g.name)} 메뉴">${icon('more')}</button></div>
        <p class="post-title">${esc(g.name)}${badge(kind)}</p>
        <div class="stage" role="button" tabindex="0" aria-label="${esc(g.name)} 편집하기"><span class="meta">${s.size} × ${s.size} · ${s.frames}프레임${s.loop ? ' · 루프' : ''}</span></div>
        <div class="post-actions">
          <button class="primary" data-a="edit">${icon('edit')}${opts.sys ? '이 작품 바꿔 만들기' : '편집'}</button>
          ${kind === 'motion' ? `<button class="primary" data-a="hit">${icon('spark')}타격 만들기</button>` : kind === 'hit' ? `<button class="primary" data-a="overlay">${icon('play')}겹쳐 보기</button>` : ''}
          <button data-a="json">${icon('json')}JSON</button>
          <button data-a="png">${icon('img')}PNG</button>
          <button data-a="gif">${icon('img')}GIF</button>
          <span class="spacer"></span>
          <button data-a="link" title="공유 링크 복사">${icon('copy')}</button>
        </div>
      </div></article>`);
    $('.stage', card).prepend(stageCanvas(g));
    const edit = () => Editor.open(clone(g), opts.id, opts.id ? itemMeta(items.find((i) => i.id === opts.id)) : opts.meta);
    $('.stage', card).onclick = edit;
    $('.stage', card).onkeydown = (e) => { if (e.key === 'Enter') edit(); };
    card.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'edit') edit();
      if (a === 'hit') hitDialog(g, ref);
      if (a === 'overlay') overlay();
      if (a === 'json') exportAs(g, 'json');
      if (a === 'png') exportAs(g, 'png', 1, 'strip');
      if (a === 'gif') exportAs(g, 'gif', 4);
      if (a === 'link') shareLink(g);
    });
    $('.menu-btn', card).onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const entries = [
        { label: '편집', icon: 'edit', run: edit },
        { label: '복제해서 내 공방에 저장', icon: 'copy', run: () => { const c = clone(g); c.name = (c.name + ' 사본').slice(0, 60); putItem(c, null, opts.id ? itemMeta(items.find((i) => i.id === opts.id)) : opts.meta); toast('복제했습니다'); renderView(); } },
        { label: '내보내기…', icon: 'save', run: () => exportDialog(g) },
      ];
      if (kind !== 'hit') entries.splice(1, 0, { label: '이 모션으로 타격 만들기', icon: 'spark', run: () => hitDialog(g, ref) });
      if (kind !== 'motion') entries.splice(1, 0, { label: '모션과 겹쳐 보기', icon: 'play', run: overlay });
      if (opts.id) {
        for (const [k2, label] of Object.entries(KINDS)) if (k2 !== kind) entries.push({ label: `분류: ${label}`, icon: 'lib', run: () => { items.find((i) => i.id === opts.id).kind = k2; Store.save(items); renderView(); } });
        entries.push({ label: '이름 바꾸기', icon: 'edit', run: () => renameItem(opts.id) });
        entries.push({ label: '삭제', danger: true, run: () => deleteItem(opts.id) });
      }
      popMenu(r.right - 180, r.bottom + 4, entries);
    };
    return card;
  }
  function tile(graph, opts) {
    const g = normalize(graph);
    const t = el(`<button class="tile"><div class="stage"><span class="meta">${g.settings.size}·${g.settings.frames}f</span>${badge(opts.meta.kind)}</div><div class="name">${esc(g.name)}</div></button>`);
    $('.stage', t).prepend(stageCanvas(g));
    t.onclick = () => Editor.open(clone(g), opts.id, opts.meta);
    return t;
  }
  function imageCard(graph, id) {
    const g = normalize(graph), N = g.settings.size;
    const card = el(`<article class="image-card">
      <div class="stage" role="button" tabindex="0" aria-label="${esc(g.name)} 편집하기"><span class="meta">${N} × ${N}</span></div>
      <div class="name" title="${esc(g.name)}">${esc(g.name)}</div>
      <div class="post-actions"><button class="primary" data-a="png">${icon('save')}PNG 저장</button><button data-a="edit">${icon('edit')}편집</button>
        <span class="spacer"></span><button data-a="menu" aria-label="${esc(g.name)} 메뉴">${icon('more')}</button></div></article>`);
    const stage = $('.stage', card), edit = () => Editor.open(clone(g), id);
    stage.prepend(stageCanvas(g));
    stage.onclick = edit;
    stage.onkeydown = (e) => { if (e.key === 'Enter') edit(); };
    $('[data-a=png]', card).onclick = () => exportDialog(g);
    $('[data-a=edit]', card).onclick = edit;
    $('[data-a=menu]', card).onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const entries = [
        { label: '복제해서 내 공방에 저장', icon: 'copy', run: () => { const c = clone(g); c.name = (c.name + ' 사본').slice(0, 60); putItem(c); toast('복제했습니다'); renderView(); } },
        { label: 'JSON 저장', icon: 'json', run: () => exportAs(g, 'json') },
        { label: '공유 링크 복사', icon: 'copy', run: () => shareLink(g) },
      ];
      if (id) entries.push({ label: '이름 바꾸기', icon: 'edit', run: () => renameItem(id) }, { label: '삭제', danger: true, run: () => deleteItem(id) });
      popMenu(r.right - 180, r.bottom + 4, entries);
    };
    return card;
  }
  function renderImages(match) {
    content.appendChild(el(`<div class="image-bar">
      <button class="btn primary" data-act="ai">${icon('spark')}이미지용 AI 프롬프트</button>
      <button class="btn" data-act="paste">${icon('clip')}JSON 붙여넣기</button>
      <button class="btn" data-act="new-image">${icon('plus')}새 이미지</button>
      <div class="hint">애니메이션 없이 도트 이미지 1장을 만들고 투명 배경 PNG 로 저장합니다.</div></div>`));
    const mine = items.filter((i) => isStill(i.graph) && match(i.graph)), sys = IMAGES.filter(match);
    const section = (title, cards) => {
      if (!cards.length) return;
      const grid = el('<div class="grid image-grid"></div>'); grid.append(...cards);
      content.append(el(`<div class="section-title">${title}</div>`), grid);
    };
    section('내 이미지', mine.map((i) => imageCard(i.graph, i.id)));
    section('기본 제공 이미지', sys.map((g) => imageCard(g)));
    if (!mine.length && !sys.length) content.appendChild(el('<div class="empty">검색 결과가 없습니다.</div>'));
  }
  function renderView() {
    for (const c of $$('canvas', content)) io.unobserve(c);
    content.innerHTML = '';
    const q = query.trim().toLowerCase();
    const match = (g) => !q || g.name.toLowerCase().includes(q);
    $('#viewTitle').textContent = { feed: 'PXF 이펙트 공방', grid: '썸네일', library: '이펙트 라이브러리', image: '도트 이미지' }[view];
    $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $$('.banner, .quick').forEach((b) => b.classList.toggle('hidden', view === 'image'));
    if (view === 'image') { renderImages(match); return; }
    const anims = items.filter((i) => !isStill(i.graph));
    const inKind = (k) => kindFilter === 'all' || k === kindFilter;
    const mineQ = anims.filter((i) => match(i.graph)), sysQ = SAMPLES.filter(match);
    const mine = mineQ.filter((i) => inKind(i.kind || '')), sys = sysQ.filter((g) => inKind(SYS_KIND[g.name] || ''));
    const pool = [...(view === 'library' ? [] : mineQ.map((i) => i.kind || '')), ...sysQ.map((g) => SYS_KIND[g.name] || '')];
    const chips = el(`<div class="chips" role="group" aria-label="분류">${[['all', '전체'], ...Object.entries(KINDS)].map(([k, label]) => `<button data-k="${k}" class="${k === kindFilter ? 'on' : ''}" aria-pressed="${k === kindFilter}">${label} ${k === 'all' ? pool.length : pool.filter((p) => p === k).length}</button>`).join('')}</div>`);
    $$('button', chips).forEach((b) => (b.onclick = () => { kindFilter = b.dataset.k; renderView(); }));
    content.appendChild(chips);
    const none = () => el(`<div class="empty">${q ? '검색 결과가 없습니다.' : '이 분류에 해당하는 작품이 없습니다.'}</div>`);
    if (view === 'library') {
      content.appendChild(el('<div class="section-title">기본 제공 이펙트 — 눌러서 열고 바꿔 저장하세요</div>'));
      const grid = el('<div class="grid"></div>'); sys.forEach((g) => grid.appendChild(tile(g, { meta: sysMeta(g) }))); content.appendChild(grid);
      if (!sys.length) content.appendChild(none());
      return;
    }
    if (view === 'grid') {
      const grid = el('<div class="grid"></div>');
      mine.forEach((i) => grid.appendChild(tile(i.graph, { id: i.id, meta: itemMeta(i) })));
      sys.forEach((g) => grid.appendChild(tile(g, { meta: sysMeta(g) })));
      content.appendChild(grid);
      if (!mine.length && !sys.length) content.appendChild(none());
      return;
    }
    const feed = el('<div class="feed"></div>');
    if (!anims.length && !q && kindFilter === 'all') {
      feed.appendChild(el(`<div class="empty"><div>아직 저장한 이펙트가 없습니다.<br>새 이펙트를 만들거나 RANDOM, AI 프롬프트로 시작해 보세요.</div>
        <button class="cta" data-act="new">${icon('nodes')}새 이펙트 만들기</button></div>`));
    }
    mine.forEach((i) => feed.appendChild(postCard(i.graph, { id: i.id, date: i.updated, meta: itemMeta(i) })));
    if (sys.length) {
      feed.appendChild(el('<div class="section-title">기본 제공 이펙트</div>'));
      sys.forEach((g) => feed.appendChild(postCard(g, { sys: true, meta: sysMeta(g) })));
    }
    if (!mine.length && !sys.length) feed.appendChild(none());
    content.appendChild(feed);
  }

  function blankGraph() {
    return {
      format: 'pxf.graph@1', name: '새 이펙트', settings: { size: 64, frames: 16, fps: 24, loop: false },
      nodes: [
        { id: 'shape', type: 'Shape', x: 40, y: 60, params: { size: { k: [[0, 2, 'out3'], [6, 14], [15, 18]] }, falloff: 0.4 } },
        { id: 'color', type: 'Palette', x: 280, y: 60, params: {} },
        { id: 'fade', type: 'Tint', x: 520, y: 60, params: { amount: 0, opacity: { k: [[0, 1], [9, 1, 'in'], [15, 0]] } } },
        { id: 'out', type: 'Output', x: 760, y: 60, params: { alpha: 'soft', threshold: 0.1 } },
      ],
      links: [{ f: 'shape', t: 'color', p: 0 }, { f: 'color', t: 'fade', p: 0 }, { f: 'fade', t: 'out', p: 0 }],
    };
  }

  function blankImage() {
    return {
      format: 'pxf.graph@1', name: '새 이미지', settings: { size: 64, frames: 1, fps: 24, loop: false },
      nodes: [
        { id: 'shape', type: 'Shape', x: 40, y: 60, params: { size: 24, falloff: 0.6 } },
        { id: 'color', type: 'Palette', x: 280, y: 60, params: {} },
        { id: 'line', type: 'Outline', x: 520, y: 60, params: {} },
        { id: 'out', type: 'Output', x: 760, y: 60, params: { alpha: 'hard', threshold: 0.5 } },
      ],
      links: [{ f: 'shape', t: 'color', p: 0 }, { f: 'color', t: 'line', p: 0 }, { f: 'line', t: 'out', p: 0 }],
    };
  }

  // 전역 액션
  document.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v && !e.target.closest('.editor')) { view = v.dataset.view; renderView(); scrollTo(0, 0); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a || e.target.closest('.editor')) return;
    if (a === 'home') { view = 'feed'; query = ''; $('#searchInput').value = ''; renderView(); }
    if (a === 'ai') aiDialog(view === 'image');
    if (a === 'import') fileInput.click();
    if (a === 'paste') pasteDialog('', view === 'image' ? { still: true } : null);
    if (a === 'new') Editor.open(blankGraph());
    if (a === 'new-image') Editor.open(blankImage());
    if (a === 'random') Editor.open(randomGraph());
    if (a === 'search') { const s = $('#searchBar'); s.classList.toggle('hidden'); if (!s.classList.contains('hidden')) $('#searchInput').focus(); }
  });
  $('#searchInput').addEventListener('input', (e) => { query = e.target.value; renderView(); });

  // =====================================================================
  //  노드 편집기
  // =====================================================================
  const Editor = (() => {
    let root, G, itemId, R, frame = 0, playing = true, speed = 1, sel = null, selLink = null, dirty = false;
    let meta = { kind: '', pair: null, ref: null };
    let tab = 'nodes', bg = 'checker', tlMode = 'node';
    let vx = 40, vy = 40, vz = 1; // 뷰 변환
    let hist = [], fut = [], lastKey = null, lastT = 0;
    let raf = 0, needDraw = true, needNodes = true, needProps = true, needTL = true, acc = 0, lastNow = 0, gapLeft = 0;
    let propUpdaters = [];
    const nodeEls = new Map();

    function open(graph, id, info) {
      if (root) close(true);
      G = normalize(graph); itemId = id || null; frame = 0; playing = true; sel = null; selLink = null; dirty = !!info?.fresh;
      meta = { kind: info?.kind || '', pair: info?.pair ? clone(info.pair) : null, ref: id ? 'i:' + id : info?.ref || null };
      hist = []; fut = []; tab = 'nodes';
      R = new Renderer(G);
      build();
      fit();
      document.body.style.overflow = 'hidden';
      lastNow = performance.now();
      raf = requestAnimationFrame(loop);
      const rep = validate(G);
      if (rep.warns.some((w) => w.includes('지원하지 않는 노드'))) toast('지원하지 않는 노드는 투명으로 표시됩니다', true);
    }
    function close(force) {
      if (!root) return;
      if (!force && dirty && !confirm('저장하지 않은 변경이 있습니다. 닫을까요?')) return;
      cancelAnimationFrame(raf); root.remove(); root = null; nodeEls.clear();
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      renderView();
    }

    // ---------- 변경 / 히스토리 ----------
    function edit(fn, key) {
      const now = performance.now();
      if (!(key && key === lastKey && now - lastT < 900)) { hist.push(JSON.stringify(G)); if (hist.length > 120) hist.shift(); fut = []; }
      lastKey = key; lastT = now;
      fn();
      dirty = true;
      changed(!key);
    }
    function changed(structural = true) {
      R.setGraph(G);
      needDraw = true; needTL = true;
      if (structural) { needNodes = true; needProps = true; }
      updateHead();
    }
    function undo() { if (!hist.length) return; fut.push(JSON.stringify(G)); G = JSON.parse(hist.pop()); afterSwap(); }
    function redo() { if (!fut.length) return; hist.push(JSON.stringify(G)); G = JSON.parse(fut.pop()); afterSwap(); }
    function afterSwap() {
      lastKey = null; dirty = true;
      if (sel && !G.nodes.find((n) => n.id === sel)) sel = null;
      frame = Math.min(frame, G.settings.frames - 1);
      changed(true);
    }
    function replaceGraph(g, keepView) {
      edit(() => { G = normalize(g); }, null);
      sel = null; selLink = null; frame = 0; changed(true);
      if (!keepView) setTimeout(fit, 0);
    }

    // ---------- DOM ----------
    function build() {
      root = el(`<div class="editor">
        <div class="ed-head">
          <input class="name" aria-label="이펙트 이름" maxlength="60">
          <div class="tabs"><button data-tab="nodes">${icon('nodes')}노드뷰</button><button data-tab="preview">${icon('play')}미리보기</button></div>
          <div class="grow"></div>
          <button class="btn sm" data-e="json">${icon('json')}JSON</button>
          <button class="btn sm" data-e="link">${icon('copy')}링크</button>
          <button class="btn sm primary" data-e="save">${icon('save')}저장</button>
          <button class="icon-btn" data-e="close" aria-label="닫기">${icon('x')}</button>
        </div>
        <div class="ed-tools">
          <select data-e="load" aria-label="이펙트 불러오기"></select>
          <button class="btn sm" data-e="newg">새 그래프</button>
          <button class="btn sm anim-only" data-e="random">⚄ RANDOM</button>
          <button class="btn sm" data-e="vary">변형</button>
          <button class="btn sm" data-e="add">노드 추가</button>
          <button class="btn sm" data-e="fill" title="이펙트가 화면에 꽉 차도록 크기와 위치를 맞춥니다">꽉 채우기</button>
          <span class="sep"></span>
          <button class="btn sm" data-e="undo" title="실행 취소 (Ctrl+Z)">↶</button>
          <button class="btn sm" data-e="redo" title="다시 실행 (Ctrl+Shift+Z)">↷</button>
          <span class="sep"></span>
          <button class="btn sm" data-e="check">검사</button>
          <button class="btn sm" data-e="export">내보내기</button>
          <button class="btn sm" data-e="settings">설정</button>
          <span class="sep"></span>
          <select class="anim-only" data-e="kind" aria-label="분류" title="분류">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
          <button class="btn sm" data-e="hit">타격 만들기</button>
          <button class="btn sm" data-e="overlay">겹쳐 보기</button>
          <span class="hint" data-e="info" style="margin-left:auto"></span>
        </div>
        <div class="ed-body" data-pane="nodes">
          <div class="ed-left">
            <div class="canvas-wrap">
              <div class="world"><svg class="wires"></svg></div>
              <div class="canvas-hint">휠: 확대 · 빈 곳 끌기: 이동 · 더블클릭: 노드 추가 · Del: 삭제</div>
              <div class="canvas-btns"><button class="btn sm" data-e="arrange">자동 정렬</button><button class="btn sm" data-e="fit">화면 맞춤</button></div>
            </div>
            <div class="timeline">
              <div class="tl-head"><b>▾ 타임라인</b>
                <div class="tabs"><button data-tl="node">선택 노드</button><button data-tl="all">애니메이션 전체</button></div>
                <span class="hint">클릭: 프레임 이동 · 더블클릭: 키 추가 · 키 끌기: 이동 · 우클릭: 삭제</span></div>
              <div class="tl-scroll"></div>
            </div>
          </div>
          <div class="ed-right">
            <div class="pv" data-pv><canvas></canvas><svg class="guide"></svg></div>
            ${transportHTML()}
            <div class="pv-opts">배경 <select data-e="bg"><option value="checker">체커</option><option value="dark">어두움</option><option value="light">밝음</option><option value="grass">풀밭</option></select>
              <label><input type="checkbox" data-e="pivot"> 피벗</label><span class="grow"></span><span class="anim-only" data-e="dur"></span></div>
            <div class="props"></div>
          </div>
        </div>
        <div class="bigpv hidden" data-pane="preview">
          <div class="pv" data-pv><canvas></canvas><svg class="guide"></svg></div>
          <div class="side-info">${transportHTML()}<div class="kv" data-e="kv"></div><div class="hint anim-only">프레임</div><div class="strip anim-only" data-e="strip"></div></div>
        </div>
      </div>`);
      document.body.appendChild(root);
      // 헤더/도구
      const nameIn = $('.name', root);
      nameIn.value = G.name;
      nameIn.addEventListener('input', () => edit(() => { G.name = nameIn.value.slice(0, 60) || '이름 없음'; }, 'name'));
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
      root.addEventListener('input', onInput);
      $$('[data-tab]', root).forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
      $$('[data-tl]', root).forEach((b) => (b.onclick = () => { tlMode = b.dataset.tl; needTL = true; }));
      fillLoadSelect();
      setupCanvas();
      document.addEventListener('keydown', onKey);
      setTab('nodes');
      updateHead();
    }
    function transportHTML() {
      return `<div class="transport">
        <button class="sq" data-e="prev" aria-label="이전 프레임">${icon('prev')}</button>
        <button class="sq" data-e="play" aria-label="재생/정지">${icon('pause')}</button>
        <button class="sq" data-e="next" aria-label="다음 프레임">${icon('next')}</button>
        <input type="range" min="0" value="0" data-e="scrub" aria-label="프레임">
        <span class="fr" data-e="fr"></span>
        <select data-e="speed" aria-label="재생 속도"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
      </div>`;
    }
    function setTab(t) {
      tab = t;
      $$('[data-tab]', root).forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
      $$('[data-pane]', root).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t));
      needDraw = true;
      if (t === 'preview') buildStrip();
    }
    function fillLoadSelect() {
      const s = $('[data-e=load]', root), still = isStill(G), mine = items.filter((i) => isStill(i.graph) === still);
      s.innerHTML = `<option value="">${still ? '이미지' : '이펙트'} 불러오기</option>` +
        (mine.length ? '<optgroup label="내 공방">' + mine.map((i) => `<option value="i:${i.id}">${esc(i.graph.name)}</option>`).join('') + '</optgroup>' : '') +
        '<optgroup label="기본 제공">' + (still ? IMAGES : SAMPLES).map((g, i) => `<option value="${still ? 'p' : 's'}:${i}">${esc(g.name)}</option>`).join('') + '</optgroup>';
    }
    function updateHead() {
      if (!root) return;
      const s = G.settings, still = isStill(G);
      if (root.classList.contains('still') !== still) { root.classList.toggle('still', still); fillLoadSelect(); setTimeout(fit, 0); }
      $('[data-e=info]', root).textContent = `${s.size}px · ${still ? '이미지 1장' : `${s.frames}f · ${s.fps}fps${s.loop ? ' · 루프' : ''}`} · 노드 ${G.nodes.length} · 연결 ${G.links.length}${dirty ? ' · 수정됨' : ''}`;
      $$('[data-e=scrub]', root).forEach((r) => (r.max = s.frames - 1));
      $('[data-e=dur]', root).textContent = `${(s.frames / s.fps).toFixed(2)}초`;
      const nameIn = $('.name', root); if (document.activeElement !== nameIn) nameIn.value = G.name;
      $('[data-e=kind]', root).value = meta.kind;
      $('[data-e=hit]', root).classList.toggle('hidden', still || meta.kind !== 'motion');
      $('[data-e=overlay]', root).classList.toggle('hidden', still || meta.kind !== 'hit');
    }

    function onClick(e) {
      const t = e.target.closest('[data-e]'); if (!t) return;
      const a = t.dataset.e;
      switch (a) {
        case 'close': close(); break;
        case 'save': save(); break;
        case 'json': jsonDialog(); break;
        case 'link': shareLink(G); break;
        case 'newg': if (confirm('현재 그래프를 비우고 새로 시작할까요? (실행 취소 가능)')) replaceGraph(isStill(G) ? blankImage() : blankGraph()); break;
        case 'random': replaceGraph(randomGraph()); break;
        case 'vary': replaceGraph(variation(G), true); toast('수치와 시드를 조금씩 흔들었습니다'); break;
        case 'add': { const r = t.getBoundingClientRect(); addNodeMenu(r.left, r.bottom + 4); break; }
        case 'fill': fillDialog(); break;
        case 'hit':
          // 짝으로 연결하려면 모션이 저장되어 있어야 한다
          if (dirty || !meta.ref) { if (!confirm('타격과 짝으로 연결하려면 이 모션을 먼저 저장해야 합니다. 저장하고 계속할까요?') || !save()) break; }
          hitDialog(G, meta.ref); break;
        case 'overlay': overlayDialog(G, meta.pair, (p) => { meta.pair = p; dirty = true; updateHead(); }); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'check': modal({ title: '계약 검사', body: reportHTML(validate(G)), buttons: [{ label: '닫기', run: ({ close: c }) => c() }] }); break;
        case 'export': exportDialog(G); break;
        case 'settings': settingsDialog(); break;
        case 'arrange': edit(() => arrange(), null); setTimeout(fit, 0); break;
        case 'fit': fit(); break;
        case 'prev': playing = false; setFrame(frame - 1); break;
        case 'next': playing = false; setFrame(frame + 1); break;
        case 'play': playing = !playing; gapLeft = 0; syncTransport(); break;
      }
    }
    function onChange(e) {
      const a = e.target.dataset.e;
      if (a === 'load' && e.target.value) {
        const v = e.target.value; e.target.value = '';
        if (dirty && !confirm('현재 변경을 버리고 불러올까요? (실행 취소 가능)')) return;
        if (v[0] === 'i') { const it = items.find((i) => 'i:' + i.id === v); if (it) { replaceGraph(it.graph); itemId = it.id; meta = clone(itemMeta(it)); dirty = false; updateHead(); } }
        else { const g = (v[0] === 'p' ? IMAGES : SAMPLES)[+v.slice(2)]; replaceGraph(g); itemId = null; meta = sysMeta(g); dirty = false; updateHead(); }
      }
      if (a === 'kind') { meta.kind = e.target.value; dirty = true; updateHead(); }
      if (a === 'speed') { speed = +e.target.value; $$('[data-e=speed]', root).forEach((s) => (s.value = e.target.value)); }
      if (a === 'bg') { bg = e.target.value; $$('[data-pv]', root).forEach((p) => { p.className = 'pv' + (bg === 'checker' ? '' : ' bg-' + bg); }); }
      if (a === 'pivot') needDraw = true;
    }
    function onInput(e) {
      if (e.target.dataset.e === 'scrub') { playing = false; setFrame(+e.target.value); }
    }
    function onKey(e) {
      if (!root || document.querySelector('.modal-back')) return;
      const ae = document.activeElement;
      const typing = /^(TEXTAREA|SELECT)$/.test(ae?.tagName) || (ae?.tagName === 'INPUT' && !/^(range|checkbox|color)$/.test(ae.type));
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { if (typing) return; e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { if (typing) return; e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'd' && sel) { e.preventDefault(); duplicate(sel); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selLink) { const L0 = selLink; edit(() => { G.links = G.links.filter((l) => !(l.f === L0.f && l.t === L0.t && l.p === L0.p)); }, null); selLink = null; }
        else if (sel) removeNode(sel);
      }
      if (e.key === ' ') { e.preventDefault(); playing = !playing; syncTransport(); }
      if (e.key === 'ArrowLeft') { playing = false; setFrame(frame - 1); }
      if (e.key === 'ArrowRight') { playing = false; setFrame(frame + 1); }
      if (e.key === 'Escape') { if (openMenu) closeMenu(); else close(); }
    }
    function save() {
      const rep = validate(G);
      if (rep.errs.length && !confirm(`검사 오류 ${rep.errs.length}건이 있습니다. 그래도 저장할까요?`)) return false;
      itemId = putItem(G, itemId, meta); meta.ref = 'i:' + itemId; dirty = false; updateHead(); fillLoadSelect();
      toast(isStill(G) ? '도트 이미지에 저장했습니다' : '내 공방에 저장했습니다');
      return true;
    }

    // ---------- 재생 ----------
    function setFrame(f) {
      const F = G.settings.frames;
      frame = ((Math.round(f) % F) + F) % F;
      needDraw = true;
    }
    function loop(now) {
      if (!root) return;
      const dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
      if (playing && !isStill(G)) {
        if (gapLeft > 0) { gapLeft -= dt; if (gapLeft <= 0) setFrame(0); }
        else {
          acc += dt * G.settings.fps * speed;
          while (acc >= 1) {
            acc -= 1;
            if (frame + 1 >= G.settings.frames) { if (G.settings.loop) setFrame(0); else { gapLeft = 0.45; acc = 0; break; } }
            else setFrame(frame + 1);
          }
        }
      }
      if (needNodes) { renderNodes(); needNodes = false; needDraw = true; }
      if (needProps) { renderProps(); needProps = false; }
      if (needDraw) { draw(); needDraw = false; }
      if (needTL) { renderTimeline(); needTL = false; }
      raf = requestAnimationFrame(loop);
    }
    function syncTransport() {
      const F = G.settings.frames;
      $$('[data-e=scrub]', root).forEach((r) => { r.max = F - 1; r.value = frame; });
      $$('[data-e=fr]', root).forEach((s) => (s.textContent = `${frame} / ${F - 1}`));
      $$('[data-e=play]', root).forEach((b) => (b.innerHTML = icon(playing ? 'pause' : 'play')));
    }
    const tmpCanvas = document.createElement('canvas');
    function blit(canvas, buf) {
      const N = G.settings.size;
      if (canvas.width !== N) { canvas.width = canvas.height = N; }
      canvas.getContext('2d').putImageData(R.toImageData(buf), 0, 0);
    }
    function draw() {
      const out = R.renderFrame(frame);
      for (const pv of $$('[data-pv]', root)) {
        if (pv.closest('.hidden')) continue;
        blit($('canvas', pv), out);
        const svg = $('.guide', pv), showPivot = $('[data-e=pivot]', root).checked;
        if (showPivot) {
          const pc = $('canvas', pv).getBoundingClientRect(), pr = pv.getBoundingClientRect();
          const S = Math.min(pc.width, pc.height), ox = (pc.width - S) / 2 + pc.left - pr.left, oy = (pc.height - S) / 2 + pc.top - pr.top;
          const pvt = G.game?.pivot || [0.5, 0.5];
          const x = ox + pvt[0] * S, y = oy + pvt[1] * S;
          svg.innerHTML = `<rect x="${ox}" y="${oy}" width="${S}" height="${S}" fill="none" stroke="rgba(201,242,107,.35)" stroke-dasharray="4 4"/><path d="M${x - 8} ${y}H${x + 8}M${x} ${y - 8}V${y + 8}" stroke="#c9f26b" stroke-width="1.5"/>`;
        } else svg.innerHTML = '';
      }
      if (tab === 'nodes') {
        for (const [id, nel] of nodeEls) {
          const buf = R.evalNode(id, frame);
          if (buf) blit(nel._thumb, buf);
        }
        for (const u of propUpdaters) u();
        updateTimelineHead();
      } else {
        $$('[data-e=strip] canvas', root).forEach((c, i) => c.classList.toggle('cur', i === frame));
      }
      syncTransport();
    }
    function buildStrip() {
      const strip = $('[data-e=strip]', root); strip.innerHTML = '';
      for (let f = 0; f < G.settings.frames; f++) {
        const c = document.createElement('canvas'); blit(c, R.renderFrame(f));
        c.title = `프레임 ${f}`; c.onclick = () => { playing = false; setFrame(f); };
        strip.appendChild(c);
      }
      const s = G.settings, g = G.game || {};
      $('[data-e=kv]', root).innerHTML = `<span>이름</span><span>${esc(G.name)}</span><span>크기</span><span>${s.size} × ${s.size}px</span>` + (isStill(G) ? '' : `
        <span>프레임</span><span>${s.frames} (${(s.frames / s.fps).toFixed(2)}초 @ ${s.fps}fps)</span><span>반복</span><span>${s.loop ? '루프' : '일회성'}</span>
        <span>명중 프레임</span><span>${g.impactFrame ?? '—'}</span><span>합성</span><span>${g.blend || 'normal'}</span>`);
    }

    // ---------- 노드 캔버스 ----------
    let wrap, world, wires;
    function applyView() { world.style.transform = `translate(${vx}px, ${vy}px) scale(${vz})`; }
    function toWorld(cx, cy) { const r = wrap.getBoundingClientRect(); return [(cx - r.left - vx) / vz, (cy - r.top - vy) / vz]; }
    function fit() {
      if (!root || !G.nodes.length) return;
      const r = wrap.getBoundingClientRect();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const n of G.nodes) { const h = nodeEls.get(n.id)?.offsetHeight || 140; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + 168); y1 = Math.max(y1, n.y + h); }
      vz = Math.max(0.3, Math.min(1.2, Math.min((r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0))));
      vx = (r.width - (x1 - x0) * vz) / 2 - x0 * vz; vy = (r.height - (y1 - y0) * vz) / 2 - y0 * vz;
      applyView(); drawWires();
    }
    function arrange() {
      const depth = new Map(), ids = G.nodes.map((n) => n.id);
      const ins = (id) => G.links.filter((l) => l.t === id).map((l) => l.f);
      const d = (id, seen = new Set()) => {
        if (depth.has(id)) return depth.get(id);
        if (seen.has(id)) return 0; seen.add(id);
        const v = Math.max(-1, ...ins(id).map((s) => d(s, seen))) + 1; depth.set(id, v); return v;
      };
      ids.forEach((id) => d(id));
      const cols = new Map();
      for (const n of G.nodes) { const c = depth.get(n.id); if (!cols.has(c)) cols.set(c, []); cols.get(c).push(n); }
      for (const [c, list] of cols) {
        list.sort((a, b) => a.y - b.y);
        let y = 40;
        list.forEach((n) => { n.x = 40 + c * 230; n.y = y; y += (nodeEls.get(n.id)?.offsetHeight || 150) + 30; });
      }
    }
    function nodeHTML(n) {
      const def = NODE_DEFS[n.type], cat = def?.cat || 'gen', col = CAT_COLORS[cat];
      return `<div class="node${def ? '' : ' unknown'}${n.bypass ? ' bypass' : ''}" style="--c:${col};left:${n.x}px;top:${n.y}px" data-id="${esc(n.id)}">
        <div class="nh">${esc(n.type)}<span class="id">${esc(n.id)}</span>${n.type !== 'Output' ? `<span class="port out" data-port="out"></span>` : ''}</div>
        <div class="ins">${(def?.inputs || []).map((i) => `<div class="in"><span class="port" data-port="in" data-p="${i.p}"></span>${esc(i.label)}</div>`).join('')}</div>
        <canvas class="thumb"></canvas></div>`;
    }
    function renderNodes() {
      $$('.node', world).forEach((n) => n.remove()); nodeEls.clear();
      for (const n of G.nodes) {
        const ne = el(nodeHTML(n)); ne._thumb = $('.thumb', ne);
        if (n.id === sel) ne.classList.add('sel');
        world.appendChild(ne); nodeEls.set(n.id, ne);
      }
      drawWires();
    }
    function portPos(id, kind, p) {
      const ne = nodeEls.get(id); if (!ne) return null;
      const pe = kind === 'out' ? $('.port.out', ne) : $(`.port[data-p="${p}"]`, ne); if (!pe) return null;
      const wr = world.getBoundingClientRect(), r = pe.getBoundingClientRect();
      return [(r.left + r.width / 2 - wr.left) / vz, (r.top + r.height / 2 - wr.top) / vz];
    }
    const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) / 2); return `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`; };
    let ghost = null;
    function drawWires() {
      let h = '';
      G.links.forEach((l, i) => {
        const a = portPos(l.f, 'out'), b = portPos(l.t, 'in', l.p);
        if (!a || !b) return;
        const s = selLink && selLink.f === l.f && selLink.t === l.t && selLink.p === l.p;
        h += `<path d="${curve(a, b)}" data-li="${i}" class="${s ? 'sel' : ''}"/>`;
      });
      if (ghost) h += `<path class="ghost" d="${curve(ghost.a, ghost.b)}"/>`;
      wires.innerHTML = h;
    }
    function select(id) {
      sel = id; selLink = null;
      nodeEls.forEach((ne, nid) => ne.classList.toggle('sel', nid === id));
      drawWires(); needProps = true; needTL = true;
    }
    function wouldCycle(from, to) {
      if (from === to) return true;
      const st = [to], seen = new Set();
      while (st.length) { const u = st.pop(); if (u === from) return true; if (seen.has(u)) continue; seen.add(u); G.links.filter((l) => l.f === u).forEach((l) => st.push(l.t)); }
      return false;
    }
    function connect(f, t, p) {
      if (wouldCycle(f, t)) { toast('순환 연결은 만들 수 없습니다', true); return; }
      edit(() => { G.links = G.links.filter((l) => !(l.t === t && l.p === p)); G.links.push({ f, t, p }); }, null);
    }
    function setupCanvas() {
      wrap = $('.canvas-wrap', root); world = $('.world', root); wires = $('.wires', root);
      applyView();
      let drag = null;
      wrap.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        closeMenu();
        const port = e.target.closest('.port'), node = e.target.closest('.node'), path = e.target.closest('path[data-li]');
        if (path) { selLink = { ...G.links[+path.dataset.li] }; sel = null; nodeEls.forEach((ne) => ne.classList.remove('sel')); drawWires(); needProps = true; return; }
        wrap.setPointerCapture(e.pointerId);
        if (port && port.dataset.port === 'out') {
          const id = node.dataset.id; drag = { kind: 'link', from: id }; ghost = { a: portPos(id, 'out'), b: toWorld(e.clientX, e.clientY) }; return;
        }
        if (port && port.dataset.port === 'in') {
          const id = node.dataset.id, p = +port.dataset.p, ex = G.links.find((l) => l.t === id && l.p === p);
          if (ex) {
            edit(() => { G.links = G.links.filter((l) => l !== ex); }, null);
            drag = { kind: 'link', from: ex.f }; ghost = { a: portPos(ex.f, 'out'), b: toWorld(e.clientX, e.clientY) }; drawWires();
          }
          return;
        }
        if (node) {
          const id = node.dataset.id; if (sel !== id) select(id);
          const n = G.nodes.find((q) => q.id === id), [wx, wy] = toWorld(e.clientX, e.clientY);
          drag = { kind: 'node', id, dx: wx - n.x, dy: wy - n.y, moved: false }; return;
        }
        if (sel || selLink) select(null);
        drag = { kind: 'pan', sx: e.clientX - vx, sy: e.clientY - vy }; wrap.classList.add('panning');
      });
      wrap.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (drag.kind === 'pan') { vx = e.clientX - drag.sx; vy = e.clientY - drag.sy; applyView(); }
        else if (drag.kind === 'node') {
          const [wx, wy] = toWorld(e.clientX, e.clientY), n = G.nodes.find((q) => q.id === drag.id);
          if (!drag.moved) { hist.push(JSON.stringify(G)); fut = []; drag.moved = true; }
          n.x = Math.round((wx - drag.dx) / 10) * 10; n.y = Math.round((wy - drag.dy) / 10) * 10;
          const ne = nodeEls.get(n.id); ne.style.left = n.x + 'px'; ne.style.top = n.y + 'px';
          drawWires();
        } else if (drag.kind === 'link') {
          ghost.b = toWorld(e.clientX, e.clientY);
          $$('.port.hot', world).forEach((p) => p.classList.remove('hot'));
          const tp = document.elementFromPoint(e.clientX, e.clientY)?.closest('.port[data-port="in"]'); if (tp) tp.classList.add('hot');
          drawWires();
        }
      });
      const end = (e) => {
        if (!drag) return;
        if (drag.kind === 'link') {
          const tp = document.elementFromPoint(e.clientX, e.clientY)?.closest('.port[data-port="in"]');
          ghost = null;
          if (tp) connect(drag.from, tp.closest('.node').dataset.id, +tp.dataset.p); else drawWires();
          $$('.port.hot', world).forEach((p) => p.classList.remove('hot'));
        }
        if (drag.kind === 'node' && drag.moved) { dirty = true; updateHead(); }
        wrap.classList.remove('panning');
        drag = null;
      };
      wrap.addEventListener('pointerup', end); wrap.addEventListener('pointercancel', end);
      wrap.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = wrap.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        const nz = Math.max(0.25, Math.min(2.5, vz * Math.exp(-e.deltaY * 0.0015)));
        vx = mx - (mx - vx) * nz / vz; vy = my - (my - vy) * nz / vz; vz = nz; applyView();
      }, { passive: false });
      wrap.addEventListener('dblclick', (e) => {
        if (e.target.closest('.node')) return;
        const [wx, wy] = toWorld(e.clientX, e.clientY);
        addNodeMenu(e.clientX, e.clientY, wx, wy);
      });
      wrap.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const node = e.target.closest('.node');
        if (!node) { const [wx, wy] = toWorld(e.clientX, e.clientY); addNodeMenu(e.clientX, e.clientY, wx, wy); return; }
        const id = node.dataset.id, n = G.nodes.find((q) => q.id === id); select(id);
        popMenu(e.clientX, e.clientY, [
          { label: '복제 (Ctrl+D)', icon: 'copy', run: () => duplicate(id) },
          { label: n.bypass ? '바이패스 끄기' : '바이패스 켜기', icon: 'nodes', run: () => edit(() => { if (n.bypass) delete n.bypass; else n.bypass = true; }, null) },
          { label: '삭제 (Del)', danger: true, run: () => removeNode(id) },
        ]);
      });
    }
    function newId(type) { let i = 1; const b = type.toLowerCase(); while (G.nodes.some((n) => n.id === b + i)) i++; return b + i; }
    function addNode(type, x, y) {
      if (type === 'Output' && G.nodes.some((n) => n.type === 'Output')) { toast('Output 은 하나만 둘 수 있습니다', true); return; }
      if (G.nodes.length >= 64) { toast('노드는 최대 64개입니다', true); return; }
      const id = newId(type);
      if (x == null) { const r = wrap.getBoundingClientRect(); [x, y] = toWorld(r.left + r.width / 2 - 84, r.top + r.height / 2 - 60); }
      edit(() => { G.nodes.push({ id, type, x: Math.round(x), y: Math.round(y), params: {} }); }, null);
      select(id);
    }
    function addNodeMenu(cx, cy, wx, wy) {
      const entries = [];
      for (const [cat, label] of Object.entries(CATS)) {
        entries.push({ group: label });
        for (const [type, d] of Object.entries(NODE_DEFS)) if (d.cat === cat) entries.push({ label: `${type} · ${d.label}`, run: () => addNode(type, wx, wy) });
      }
      popMenu(cx, cy, entries, true);
    }
    function removeNode(id) {
      const n = G.nodes.find((q) => q.id === id);
      if (n?.type === 'Output' && !confirm('Output 을 삭제하면 결과가 비게 됩니다. 삭제할까요?')) return;
      edit(() => { G.nodes = G.nodes.filter((q) => q.id !== id); G.links = G.links.filter((l) => l.f !== id && l.t !== id); }, null);
      if (sel === id) sel = null;
    }
    function duplicate(id) {
      const n = G.nodes.find((q) => q.id === id); if (!n || n.type === 'Output') return;
      const nid = newId(n.type);
      edit(() => { G.nodes.push({ ...clone(n), id: nid, x: n.x + 30, y: n.y + 30 }); }, null);
      select(nid);
    }

    // ---------- 속성 패널 ----------
    const curVal = (n, key) => R.param(n, key, frame);
    function keysOf(v) {
      if (!isAnim(v)) return null;
      if (v.k) return v.k.map((k) => [...k]);
      const F = G.settings.frames, span = G.settings.loop ? F : Math.max(1, F - 1);
      const f0 = Math.min(F - 1, Math.round((v.t0 ?? 0) * span)), f1 = Math.min(F - 1, Math.round((v.t1 ?? 1) * span));
      return f0 === f1 ? [[f0, v.b]] : [[f0, v.a, v.e || 'linear'], [f1, v.b]];
    }
    function setValue(n, key, value, coalesce = true) {
      const def = NODE_DEFS[n.type].params[key];
      if (def.type === 'num') value = round(value);
      if (def.type === 'int' || def.type === 'seed') value = Math.round(value);
      edit(() => {
        const cur = n.params[key];
        if (isAnim(cur) && (def.type === 'num' || def.type === 'int')) {
          const k = keysOf(cur), i = k.findIndex((q) => q[0] === frame);
          if (i >= 0) k[i][1] = value; else { k.push([frame, value]); k.sort((a, b) => a[0] - b[0]); }
          n.params[key] = { k };
        } else n.params[key] = value;
      }, coalesce ? n.id + '.' + key + '@' + frame : null);
    }
    function toggleKey(n, key) {
      const v = curVal(n, key), cur = n.params[key];
      edit(() => {
        if (!isAnim(cur)) { n.params[key] = { k: [[frame, v]] }; return; }
        const k = keysOf(cur), i = k.findIndex((q) => q[0] === frame);
        if (i >= 0) { k.splice(i, 1); n.params[key] = k.length ? { k } : v; }
        else { k.push([frame, v]); k.sort((a, b) => a[0] - b[0]); n.params[key] = { k }; }
      }, null);
    }
    function renderProps() {
      const box = $('.props', root); propUpdaters = [];
      box.innerHTML = '';
      if (selLink) {
        box.appendChild(el(`<div><h3>연결</h3><div class="sub">${esc(selLink.f)} → ${esc(selLink.t)} · 입력 ${selLink.p}</div><button class="btn sm" data-x>연결 삭제</button></div>`));
        $('[data-x]', box).onclick = () => { const L0 = selLink; edit(() => { G.links = G.links.filter((l) => !(l.f === L0.f && l.t === L0.t && l.p === L0.p)); }, null); selLink = null; };
        return;
      }
      const n = G.nodes.find((q) => q.id === sel);
      if (!n) { box.innerHTML = '<div class="empty-p">노드를 선택하면 속성이 표시됩니다.<br><br>그래프 설정(크기·프레임·fps·루프)은 상단 <b>설정</b>에서 바꿉니다.</div>'; return; }
      const def = NODE_DEFS[n.type];
      const head = el(`<div><h3 style="--c:${CAT_COLORS[def?.cat] || '#999'}">${esc(def?.label || n.type)} <span class="tag">${esc(n.type)}</span></h3>
        <div class="sub"><span>id</span><input type="text" value="${esc(n.id)}" style="width:110px;padding:2px 6px;border:1px solid var(--line2);border-radius:6px;background:#121215;font-size:12px" data-id>
        <label><input type="checkbox" data-byp ${n.bypass ? 'checked' : ''}> 바이패스</label></div></div>`);
      box.appendChild(head);
      $('[data-id]', head).onchange = (e) => {
        const nid = e.target.value.trim();
        if (!/^[A-Za-z0-9_-]+$/.test(nid) || G.nodes.some((q) => q.id === nid)) { toast('영문·숫자·_·- 로 된 겹치지 않는 ID 를 쓰세요', true); e.target.value = n.id; return; }
        const old = n.id;
        edit(() => { n.id = nid; G.links.forEach((l) => { if (l.f === old) l.f = nid; if (l.t === old) l.t = nid; }); }, null);
        sel = nid;
      };
      $('[data-byp]', head).onchange = (e) => edit(() => { if (e.target.checked) n.bypass = true; else delete n.bypass; }, null);
      if (!def) { box.appendChild(el(`<div class="msg warn">이 공방은 <b>${esc(n.type)}</b> 노드를 지원하지 않아 투명으로 렌더링합니다. 파라미터는 그대로 보존됩니다.</div>`)); return; }
      for (const [key, pd] of Object.entries(def.params)) box.appendChild(propRow(n, key, pd));
      const reset = el('<button class="btn sm" style="margin-top:10px">모든 파라미터 기본값으로</button>');
      reset.onclick = () => edit(() => { n.params = {}; }, null);
      box.appendChild(reset);
    }
    function propRow(n, key, pd) {
      const row = el(`<div class="prop"><button class="kf" title="키프레임">◇</button><div class="pl">${esc(pd.label || key)}<small>${esc(key)}</small></div><div class="ctl"></div></div>`);
      const ctl = $('.ctl', row), kf = $('.kf', row);
      const animatable = pd.type === 'num' || pd.type === 'int';
      if (!animatable) kf.style.visibility = 'hidden';
      kf.onclick = () => toggleKey(n, key);
      if (animatable || pd.type === 'seed') {
        const step = pd.type === 'num' ? (pd.max - pd.min > 20 ? 0.5 : 0.01) : 1;
        const rng = el(`<input type="range" min="${pd.min}" max="${pd.max}" step="${step}">`);
        const nb = el(`<input type="number" min="${pd.min}" max="${pd.max}" step="${step}">`);
        ctl.append(rng, nb);
        if (pd.type === 'seed') { const d = el('<button class="kf" title="무작위 시드" style="color:var(--dim)">⚄</button>'); d.onclick = () => setValue(n, key, Math.floor(Math.random() * 99999), false); ctl.append(d); }
        rng.oninput = () => { nb.value = rng.value; setValue(n, key, +rng.value); };
        nb.onchange = () => { const v = Math.max(pd.min, Math.min(pd.max, +nb.value || 0)); setValue(n, key, v, false); };
        let easeRow = null;
        const upd = () => {
          const v = curVal(n, key), raw = n.params[key];
          if (document.activeElement !== rng) rng.value = v;
          if (document.activeElement !== nb) nb.value = round(v, 3);
          const anim = isAnim(raw), k = anim ? keysOf(raw) : null, here = k ? k.find((q) => q[0] === frame) : null;
          kf.textContent = here ? '◆' : '◇';
          kf.className = 'kf' + (here ? ' on' : anim ? ' anim' : '');
          kf.title = here ? '이 프레임의 키 삭제' : anim ? '이 프레임에 키 추가' : '애니메이션 시작 (이 프레임에 키)';
          const showEase = here && k.indexOf(here) < k.length - 1;
          if (showEase && !easeRow) {
            easeRow = el(`<div class="ease-row">↳ 다음 키까지 이징 <select>${EASINGS.map((e) => `<option>${e}</option>`).join('')}</select></div>`);
            $('select', easeRow).onchange = (e) => edit(() => { const kk = keysOf(n.params[key]); const q = kk.find((z) => z[0] === frame); if (q) { if (e.target.value === 'linear') q.length = 2; else q[2] = e.target.value; } n.params[key] = { k: kk }; }, null);
            row.appendChild(easeRow);
          } else if (!showEase && easeRow) { easeRow.remove(); easeRow = null; }
          if (easeRow) { const s = $('select', easeRow); if (document.activeElement !== s) s.value = here[2] || 'linear'; }
        };
        propUpdaters.push(upd); upd();
      } else if (pd.type === 'sel') {
        const s = el(`<select>${pd.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`);
        s.value = curVal(n, key); s.onchange = () => setValue(n, key, s.value, false); ctl.append(s);
      } else if (pd.type === 'bool') {
        const c = el('<input type="checkbox">'); c.checked = !!curVal(n, key); c.onchange = () => setValue(n, key, c.checked, false); ctl.append(c);
      } else if (pd.type === 'color') {
        const c = el('<input type="color">'); c.value = curVal(n, key) || pd.default;
        const t = el(`<input type="text" style="width:76px">`); t.value = c.value;
        c.oninput = () => { t.value = c.value; setValue(n, key, c.value); };
        t.onchange = () => { if (/^#[0-9a-f]{6}$/i.test(t.value)) { c.value = t.value; setValue(n, key, t.value.toLowerCase(), false); } else t.value = c.value; };
        ctl.append(c, t);
      } else if (pd.type === 'palette') {
        const pal = el('<div class="pal"></div>'); ctl.append(pal); row.style.gridTemplateColumns = '18px 92px minmax(0,1fr)';
        const cols = () => [...(Array.isArray(n.params[key]) ? n.params[key] : pd.default)];
        const draw = () => {
          pal.innerHTML = '';
          cols().forEach((cv, i) => {
            const c = el('<input type="color" title="클릭: 색 변경 · 우클릭: 삭제">'); c.value = cv;
            c.oninput = () => { const a = cols(); a[i] = c.value; setValue(n, key, a); };
            c.oncontextmenu = (e) => { e.preventDefault(); const a = cols(); if (a.length > 1) { a.splice(i, 1); setValue(n, key, a, false); draw(); } };
            pal.append(c);
          });
          const add = el('<button title="색 추가">+</button>');
          add.onclick = () => { const a = cols(); if (a.length < 32) { a.push(a[a.length - 1] || '#ffffff'); setValue(n, key, a, false); draw(); } };
          pal.append(add);
          const rev = el('<button title="순서 뒤집기">⇄</button>');
          rev.onclick = () => { setValue(n, key, cols().reverse(), false); draw(); };
          pal.append(rev);
        };
        draw();
      }
      return row;
    }

    // ---------- 타임라인 ----------
    function animatedRows() {
      const rows = [];
      const nodes = tlMode === 'all' ? G.nodes : G.nodes.filter((n) => n.id === sel);
      for (const n of nodes) {
        const def = NODE_DEFS[n.type]; if (!def) continue;
        for (const key of Object.keys(def.params)) if (isAnim(n.params[key])) rows.push({ n, key });
      }
      return rows;
    }
    function renderTimeline() {
      $$('[data-tl]', root).forEach((b) => b.classList.toggle('on', b.dataset.tl === tlMode));
      const box = $('.tl-scroll', root), F = G.settings.frames;
      const pos = (f) => `${((f + 0.5) / F) * 100}%`;
      box.innerHTML = '';
      const ruler = el(`<div class="tl-row tl-ruler"><div class="lab">프레임</div><div class="tl-track"></div></div>`);
      const rt = $('.tl-track', ruler);
      const every = F <= 24 ? 1 : F <= 48 ? 2 : 4;
      for (let f = 0; f < F; f += every) rt.appendChild(el(`<span class="tl-tick" data-f="${f}" style="left:${pos(f)}">${f}</span>`));
      if (G.game?.impactFrame != null) rt.appendChild(el(`<span class="tl-tick" style="left:${pos(G.game.impactFrame)};top:-2px;color:#ff8a5c" title="명중 프레임">▾</span>`));
      box.appendChild(ruler);
      const rows = animatedRows();
      if (!rows.length) box.appendChild(el(`<div class="tl-empty">${tlMode === 'all' ? '애니메이션된 파라미터가 없습니다.' : sel ? '이 노드에는 애니메이션된 파라미터가 없습니다. 속성 옆 ◇ 를 눌러 키를 만드세요.' : '노드를 선택하면 숫자 파라미터의 키가 트랙으로 보입니다.'}</div>`));
      for (const { n, key } of rows) {
        const row = el(`<div class="tl-row"><div class="lab${n.id === sel ? ' sel' : ''}" title="${esc(n.id)}.${esc(key)}">${tlMode === 'all' ? esc(n.id) + '.' : ''}${esc(key)}</div><div class="tl-track"></div></div>`);
        const tr = $('.tl-track', row), k = keysOf(n.params[key]);
        for (let i = 0; i < k.length - 1; i++) {
          const a = k[i][0], b = k[i + 1][0];
          tr.appendChild(el(`<span class="tl-bar" title="${k[i][2] || 'linear'}" style="left:${pos(a)};width:calc(${pos(b)} - ${pos(a)});${k[i][2] === 'step' ? 'background:#555' : ''}"></span>`));
        }
        k.forEach((kk) => {
          const d = el(`<span class="tl-key" style="left:${pos(kk[0])}" title="f${kk[0]} = ${round(kk[1], 3)}${kk[2] ? ' · ' + kk[2] : ''}"></span>`);
          d._f = kk[0]; tr.appendChild(d);
        });
        $('.lab', row).onclick = () => { if (sel !== n.id) select(n.id); };
        bindTrack(tr, n, key);
        box.appendChild(row);
      }
      box.querySelectorAll('.tl-track').forEach((t) => t.appendChild(el('<span class="tl-head-line"></span>')));
      if (!rows.length) {
        // 눈금 행에서도 프레임 이동 가능
      }
      bindRuler(rt);
      updateTimelineHead();
    }
    function frameAt(track, clientX) {
      const r = track.getBoundingClientRect(), F = G.settings.frames;
      return Math.max(0, Math.min(F - 1, Math.floor(((clientX - r.left) / r.width) * F)));
    }
    function bindRuler(tr) {
      tr.onpointerdown = (e) => {
        playing = false; setFrame(frameAt(tr, e.clientX)); tr.setPointerCapture(e.pointerId);
        tr.onpointermove = (ev) => setFrame(frameAt(tr, ev.clientX));
        tr.onpointerup = () => { tr.onpointermove = null; };
      };
    }
    function bindTrack(tr, n, key) {
      tr.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const keyEl = e.target.closest('.tl-key');
        playing = false;
        if (!keyEl) { setFrame(frameAt(tr, e.clientX)); return; }
        const from = keyEl._f; setFrame(from);
        let cur = from, started = false;
        tr.setPointerCapture(e.pointerId);
        tr.onpointermove = (ev) => {
          const f = frameAt(tr, ev.clientX);
          if (f === cur) return;
          const k = keysOf(n.params[key]);
          if (k.some((q) => q[0] === f)) return;
          const q = k.find((z) => z[0] === cur); q[0] = f; k.sort((a, b) => a[0] - b[0]);
          if (!started) { hist.push(JSON.stringify(G)); fut = []; started = true; }
          n.params[key] = { k }; cur = f; keyEl.style.left = `${((f + 0.5) / G.settings.frames) * 100}%`; keyEl._f = f;
          dirty = true; R.setGraph(G); setFrame(f);
        };
        tr.onpointerup = () => { tr.onpointermove = null; needTL = true; };
      });
      tr.addEventListener('dblclick', (e) => {
        if (e.target.closest('.tl-key')) return;
        const f = frameAt(tr, e.clientX), v = R.param(n, key, f);
        edit(() => { const k = keysOf(n.params[key]); if (!k.some((q) => q[0] === f)) { k.push([f, v]); k.sort((a, b) => a[0] - b[0]); } n.params[key] = { k }; }, null);
        setFrame(f);
      });
      tr.addEventListener('contextmenu', (e) => {
        const keyEl = e.target.closest('.tl-key'); if (!keyEl) return;
        e.preventDefault(); e.stopPropagation();
        const f = keyEl._f;
        popMenu(e.clientX, e.clientY, [
          ...EASINGS.map((es) => ({ label: '이징: ' + es, run: () => edit(() => { const k = keysOf(n.params[key]); const q = k.find((z) => z[0] === f); if (es === 'linear') q.length = 2; else q[2] = es; n.params[key] = { k }; }, null) })),
          { label: '키 삭제', danger: true, run: () => edit(() => { const v = R.param(n, key, f); const k = keysOf(n.params[key]).filter((q) => q[0] !== f); n.params[key] = k.length ? { k } : v; }, null) },
        ], true);
      });
    }
    function updateTimelineHead() {
      const F = G.settings.frames, p = `${((frame + 0.5) / F) * 100}%`;
      $$('.tl-head-line', root).forEach((l) => (l.style.left = p));
      $$('.tl-tick[data-f]', root).forEach((t) => t.classList.toggle('cur', +t.dataset.f === frame));
    }

    // ---------- 대화상자 ----------
    function fillDialog() {
      const N = G.settings.size, b = bounds(G), on = hasFit(G);
      const gap = (q) => `왼쪽 ${q[0]} · 위 ${q[1]} · 오른쪽 ${N - q[2]} · 아래 ${N - q[3]}px`;
      const apply = ({ body, close: c }) => {
        const r = fillGraph(G, { margin: fillMargin, stretch: $('#fStretch', body).checked });
        if (r.error) { $('#fMsg', body).innerHTML = `<div class="msg err">${esc(r.error)}</div>`; return; }
        const keep = sel; replaceGraph(r.graph, true); if (G.nodes.some((n) => n.id === keep)) select(keep);
        setTimeout(fit, 50); if (tab === 'preview') buildStrip(); c();
        const [x, y] = r.scale;
        toast(`${x === y ? round(x, 2) + '배' : `가로 ${round(x, 2)}배 · 세로 ${round(y, 2)}배`}로 맞췄습니다` + (r.limited ? ' — 배율 한도에 걸려 다 채우지 못했습니다' : r.cut.some(Boolean) ? ' — 화면 끝에 닿은 변은 그대로 붙여 두었습니다' : ''), r.limited);
      };
      const undoFit = ({ close: c }) => { replaceGraph(removeFit(G), true); setTimeout(fit, 50); if (tab === 'preview') buildStrip(); c(); toast('꽉 채우기를 해제했습니다'); };
      const m = modal({ title: '꽉 채우기',
        body: `<div class="msg">${b ? `현재 여백: <b>${gap(b)}</b>` : '보이는 픽셀이 없습니다.'}</div>
          <label class="f">남길 여백<select id="fMargin">${marginOptions()}</select></label>
          <label><input type="checkbox" id="fStretch"> 비율을 무시하고 가로세로를 모두 채우기</label>
          <div class="hint">모든 프레임을 합친 영역을 재서 Transform 노드(fit) 하나로 맞춥니다. 외곽선 두께는 그대로이고 피벗도 함께 옮깁니다. 이펙트를 고친 뒤 다시 누르면 새로 맞춥니다. 여백 값은 AI 프롬프트에도 쓰입니다.</div><div id="fMsg"></div>`,
        buttons: [...(on ? [{ label: '해제', run: undoFit }] : []), { label: '취소', run: ({ close: c }) => c() }, { label: on ? '다시 맞추기' : '적용', primary: true, run: apply }] });
      $('#fMargin', m.body).onchange = (e) => setMargin(+e.target.value);
    }
    function jsonDialog() {
      const m = modal({ title: 'PXF JSON', wide: true,
        body: `<textarea class="code" spellcheck="false" id="jsonArea"></textarea><div id="jsonMsg"></div>`,
        buttons: [
          { label: '복사', icon: 'copy', run: async ({ body }) => toast((await copyText($('#jsonArea', body).value)) ? '복사했습니다' : '복사하지 못했습니다') },
          { label: '다운로드', icon: 'save', run: () => exportAs(G, 'json') },
          { label: '적용', primary: true, run: ({ body, close: c }) => {
            let g; try { g = parseGraphText($('#jsonArea', body).value); } catch (e) { $('#jsonMsg', body).innerHTML = `<div class="msg err">${esc(e.message)}</div>`; return; }
            const rep = validate(g);
            if (rep.errs.length && !confirm(`오류 ${rep.errs.length}건이 있습니다. 보정해서 적용할까요?`)) { $('#jsonMsg', body).innerHTML = reportHTML(rep); return; }
            replaceGraph(g); c();
          } },
        ] });
      $('#jsonArea', m.body).value = JSON.stringify(G, null, 2);
    }
    function settingsDialog() {
      const s = G.settings, g = G.game || {};
      const m = modal({ title: '그래프 설정',
        body: `<label class="f">이름 (1–60자)<input type="text" id="sName" maxlength="60"></label>
          <div class="row3"><label class="f">크기<select id="sSize">${SIZES.map((v) => `<option ${v === s.size ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label class="f">프레임 (1–64)<input type="number" id="sFrames" min="1" max="64" value="${s.frames}"></label>
          <label class="f">fps (1–60)<input type="number" id="sFps" min="1" max="60" value="${s.fps}"></label></div>
          <label><input type="checkbox" id="sLoop" ${s.loop ? 'checked' : ''}> 반복(loop) — 지속형 효과에만 사용</label>
          <label><input type="checkbox" id="sRescale" checked> 프레임 수를 바꾸면 키프레임과 명중 프레임도 비율대로 맞추기</label>
          <hr style="border:0;border-top:1px solid var(--line);width:100%">
          <label><input type="checkbox" id="gOn" ${G.game ? 'checked' : ''}> 게임 배치 정보(game) 포함</label>
          <div class="row2"><label class="f">피벗 x<input type="number" id="gPx" step="0.05" min="0" max="1" value="${g.pivot?.[0] ?? 0.5}"></label>
          <label class="f">피벗 y<input type="number" id="gPy" step="0.05" min="0" max="1" value="${g.pivot?.[1] ?? 0.5}"></label></div>
          <div class="row3"><label class="f">논리 크기 (8–320)<input type="number" id="gLs" min="8" max="320" value="${g.logicalSize ?? s.size}"></label>
          <label class="f">합성<select id="gBl"><option ${g.blend !== 'add' ? 'selected' : ''}>normal</option><option ${g.blend === 'add' ? 'selected' : ''}>add</option></select></label>
          <label class="f">명중 프레임 (빈칸=없음)<input type="number" id="gIf" min="0" max="${s.frames - 1}" value="${g.impactFrame ?? ''}"></label></div>`,
        buttons: [{ label: '취소', run: ({ close: c }) => c() }, { label: '적용', primary: true, run: ({ body, close: c }) => {
          const v = (id) => $('#' + id, body);
          const nf = Math.max(1, Math.min(64, Math.round(+v('sFrames').value || s.frames)));
          const fps = Math.max(1, Math.min(60, +v('sFps').value || s.fps));
          edit(() => {
            const of = G.settings.frames;
            G.name = (v('sName').value.trim() || G.name).slice(0, 60);
            G.settings = { size: +v('sSize').value, frames: nf, fps, loop: v('sLoop').checked };
            const sc = (f) => Math.max(0, Math.min(nf - 1, Math.round(f * (nf - 1) / Math.max(1, of - 1))));
            if (nf !== of && v('sRescale').checked) {
              for (const n of G.nodes) for (const [k, p] of Object.entries(n.params)) {
                if (isAnim(p) && p.k) { const m2 = new Map(); p.k.forEach((q) => m2.set(sc(q[0]), [sc(q[0]), ...q.slice(1)])); n.params[k] = { k: [...m2.values()].sort((a, b) => a[0] - b[0]) }; }
              }
            } else if (nf < of) {
              for (const n of G.nodes) for (const [k, p] of Object.entries(n.params)) if (isAnim(p) && p.k) { const kk = p.k.filter((q) => q[0] < nf); n.params[k] = kk.length ? { k: kk } : p.k[0][1]; }
            }
            if (v('gOn').checked) {
              const imp = v('gIf').value === '' ? null : Math.round(+v('gIf').value);
              G.game = { pivot: [Math.max(0, Math.min(1, +v('gPx').value)), Math.max(0, Math.min(1, +v('gPy').value))], logicalSize: Math.max(8, Math.min(320, Math.round(+v('gLs').value || nf))), blend: v('gBl').value };
              if (imp != null) G.game.impactFrame = Math.max(0, Math.min(nf - 1, nf !== of && v('sRescale').checked ? sc(imp) : imp));
            } else delete G.game;
          }, null);
          frame = Math.min(frame, nf - 1); c(); if (tab === 'preview') buildStrip();
        } }] });
      $('#sName', m.body).value = G.name;
    }

    return { open, close, get isOpen() { return !!root; } };
  })();

  // ---------- 시작 ----------
  renderView();
  async function fromHash() {
    const m = /#g=([\w-]+)/.exec(location.hash);
    if (!m) return;
    try { const g = await unpackGraph(m[1]); history.replaceState(null, '', location.pathname + location.search); openGraphFromText(JSON.stringify(g)); }
    catch (e) { toast('공유 링크를 읽지 못했습니다', true); }
  }
  fromHash();
  window.addEventListener('hashchange', fromHash);
})();
