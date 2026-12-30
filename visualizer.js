/* =============================================================
 * visualizer.js —— 視覺化外殼（前端表現層）
 *
 *   (1) rec      步驟紀錄器：你的演算法呼叫 rec.record() 拍一張「快照」
 *   (2) 幾何計算  頂點、邊、箭頭、權重文字在 SVG 上的位置，自動排版
 *   (3) 畫布      把圖畫出來，再依照快照幫頂點和邊換顏色
 *   (4) 面板      佇列 / 堆疊 / 距離表，以及相鄰串列
 *   (5) player   上一步 / 下一步 / 播放 / 暫停 / 重新開始 / 直接結束
 *
 * 設計概念跟樹狀結構那份作業一樣（快照佇列 Snapshot Queue）：
 *   你的演算法照平常一樣「一次跑完」，每到關鍵時刻就 rec.record(...)
 *   存一張快照到 steps[]，跑完之後播放器再一張一張播出來。
 *
 * 跟樹的差別：樹的節點位置由樹的形狀決定，所以每一步都要重算座標；
 * 圖的頂點位置是使用者排的，演算法執行中不會動，所以每一步只換顏色和標籤。
 *
 * 對外公開：rec、todo（給 graph.js 用）、viz（給 app.js 用）。
 * ============================================================= */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /* -----------------------------------------------------------
   * 共用小工具
   * --------------------------------------------------------- */

  // 頂點名稱排序：數字照大小，文字照字母
  function byName(a, b) {
    const x = Number(a);
    const y = Number(b);
    if (!Number.isNaN(x) && !Number.isNaN(y)) return x - y;
    return String(a).localeCompare(String(b));
  }

  // 一條邊的名字：有向圖分方向，無向圖不分
  function edgeKey(u, v, directed) {
    if (directed || byName(u, v) <= 0) return `${u}>${v}`;
    return `${v}>${u}`;
  }

  /* -----------------------------------------------------------
   * (1) 步驟紀錄器 rec
   * --------------------------------------------------------- */

  const MAX_STEPS = 3000;
  const MARK_NAMES = [
    'current', 'visited', 'waiting', 'done', 'warn', 'removed',
    'path', 'edges', 'visitedEdges', 'treeEdges', 'rejectEdges', 'removedEdges',
    'labels', 'pointers', 'data', 'table',
  ];

  // 把「一個頂點 / 一堆頂點」統一變成字串陣列
  function vertexList(x) {
    if (x === null || x === undefined) return [];
    if (x instanceof Set) return [...x].map(vertexName);
    if (Array.isArray(x)) return x.filter((v) => v !== null && v !== undefined).map(vertexName);
    return [vertexName(x)];
  }
  function vertexName(v) {
    if (v !== null && typeof v === 'object') {
      if (v.to !== undefined) return String(v.to);         // 直接丟相鄰串列裡的一格也可以
      if (v.id !== undefined) return String(v.id);
    }
    return String(v);
  }

  // 把一條邊讀成 [起點, 終點]：可以是 [u, v]、[u, v, w]、{from, to}、{u, v}
  function edgeEnds(e) {
    if (Array.isArray(e) && e.length >= 2) return [vertexName(e[0]), vertexName(e[1])];
    if (e && typeof e === 'object') {
      const a = e.from ?? e.u;
      const b = e.to ?? e.v;
      if (a !== undefined && b !== undefined) return [String(a), String(b)];
    }
    throw new Error(`看不懂這條邊：${JSON.stringify(e)}。邊請寫成 [起點, 終點]，例如 ['0', '1']`);
  }
  function edgeList(x) {
    if (x === null || x === undefined) return [];
    const list = x instanceof Set ? [...x] : x;
    if (!Array.isArray(list)) return [edgeEnds(list)];
    if (!list.length) return [];
    if (typeof list[0] !== 'object') return [edgeEnds(list)];   // 只給了一條 [u, v]
    return list.filter(Boolean).map(edgeEnds);
  }

  // 一格資料要顯示的文字
  function cellText(x) {
    if (x === null || x === undefined) return '–';
    if (x === Infinity) return '∞';
    if (x === -Infinity) return '-∞';
    if (x === true) return '✓';
    if (x === false) return '✗';
    if (Array.isArray(x)) {
      if (x.length === 3) return `(${x[0]},${x[1]}) ${cellText(x[2])}`;
      return `(${x.map(cellText).join(',')})`;
    }
    if (typeof x === 'object') {
      const w = x.weight ?? x.w;
      const tail = w === undefined ? '' : ` ${cellText(w)}`;
      const a = x.from ?? x.u;
      const b = x.to ?? x.v;
      if (a !== undefined && b !== undefined) return `(${a},${b})${tail}`;
      if (b !== undefined) return `${b}${tail}`;
      return JSON.stringify(x);
    }
    return String(x);
  }

  // data: { 佇列: [...], dist: {...}, 總成本: 99 } → 純文字的快照
  function copyData(data) {
    return Object.entries(data || {}).map(([name, x]) => {
      if (Array.isArray(x) || x instanceof Set) {
        return { name, kind: 'list', cells: [...x].map((v) => ({ text: cellText(v) })) };
      }
      const isMap = x instanceof Map;
      if (isMap || (x !== null && typeof x === 'object')) {
        const pairs = isMap ? [...x.entries()] : Object.entries(x);
        return { name, kind: 'map', cells: pairs.map(([k, v]) => ({ key: String(k), text: cellText(v) })) };
      }
      return { name, kind: 'list', cells: [{ text: cellText(x) }] };
    });
  }

  /**
   * table: [{ 輪: 1, 挑: '5', 距離: { 0: ∞, 1: ∞, ... } }, ...] → 一列一列累積的表格
   * 每一列是一個物件：值是物件的欄位會展開成好幾欄，其他的就是一欄。
   * 有「挑」這一欄時，被挑到的那個頂點的格子會圈起來。
   */
  function copyTable(rows) {
    if (!Array.isArray(rows)) return null;
    return rows.map((row) => {
      const cells = [];
      for (const [name, x] of Object.entries(row)) {
        if (x !== null && typeof x === 'object' && !Array.isArray(x)) {
          for (const [k, v] of Object.entries(x)) cells.push({ key: k, text: cellText(v), sub: true, picked: k === String(row.挑) });
        } else {
          cells.push({ key: name, text: cellText(x) });
        }
      }
      return cells;
    });
  }

  // 讀出 this.adj 目前的內容（純資料）。沒有 adj 就回傳 null
  function copyAdj(graph) {
    const adj = graph && graph.adj;
    if (!adj || typeof adj !== 'object') return null;
    const rows = adj instanceof Map ? [...adj.entries()] : Object.entries(adj);
    return rows.map(([v, list]) => ({
      v: String(v),
      next: (Array.isArray(list) ? list : []).map((e) => {
        if (Array.isArray(e)) return { to: String(e[0]), weight: e[1] };
        if (e && typeof e === 'object') return { to: String(e.to), weight: e.weight };
        return { to: String(e), weight: undefined };
      }),
    }));
  }

  function resolveMarks(m) {
    for (const k of Object.keys(m)) {
      if (!MARK_NAMES.includes(k)) {
        console.warn(`rec.record：不認得標示名稱「${k}」，可用的有 ${MARK_NAMES.join(', ')}`);
      }
    }
    const hl = edgeList(m.edges);
    const path = vertexList(m.path);
    for (let i = 0; i + 1 < path.length; i++) hl.push([path[i], path[i + 1]]);

    const pointers = [];
    for (const [label, target] of Object.entries(m.pointers || {})) {
      for (const v of vertexList(target)) pointers.push({ label, v });
    }
    const labels = new Map();
    const src = m.labels instanceof Map ? [...m.labels.entries()] : Object.entries(m.labels || {});
    for (const [v, text] of src) labels.set(String(v), cellText(text));

    return {
      current: new Set(vertexList(m.current)),
      visited: new Set(vertexList(m.visited)),
      waiting: new Set(vertexList(m.waiting)),
      done: new Set(vertexList(m.done)),
      warn: new Set(vertexList(m.warn)),
      removed: new Set(vertexList(m.removed)),
      hl,
      seen: edgeList(m.visitedEdges),
      tree: edgeList(m.treeEdges),
      reject: edgeList(m.rejectEdges),
      gone: edgeList(m.removedEdges),
      labels,
      pointers,
    };
  }

  const rec = {
    title: '',
    steps: [],

    /** 開始一個新的操作（app.js 會幫你呼叫，你不用管） */
    begin(title) {
      this.title = title;
      this.steps = [];
    },

    /**
     * 拍一張快照，畫面上就會多一個步驟。
     * @param graph   永遠傳 this
     * @param message 這一步的文字說明
     * @param marks   要標示的東西（都可省略），完整清單寫在 graph.js 最上面
     */
    record(graph, message, marks) {
      if (this.steps.length >= MAX_STEPS) {
        throw new Error(`步驟已經超過 ${MAX_STEPS} 步，演算法可能進入無窮迴圈`);
      }
      if (graph !== null && typeof graph !== 'object') {
        throw new Error('rec.record 的第一個參數請傳 this，第二個才是說明文字');
      }
      const m = marks || {};
      this.steps.push({
        message: String(message ?? ''),
        marks: resolveMarks(m),
        data: copyData(m.data),
        table: copyTable(m.table),
        adj: copyAdj(graph),
      });
    },

    /** 發生錯誤時加一個紅字步驟（畫面停在上一張快照的樣子） */
    fail(message) {
      const last = this.steps[this.steps.length - 1];
      this.steps.push({
        message,
        marks: last ? last.marks : resolveMarks({}),
        data: last ? last.data : [],
        table: last ? last.table : null,
        adj: last ? last.adj : null,
        error: true,
      });
    },
  };

  // 骨架裡還沒寫的方法會呼叫這個，畫面就會提示「還沒寫」
  function todo(name) {
    const err = new Error(`${name} 還沒寫`);
    err.todo = name;
    throw err;
  }

  /* -----------------------------------------------------------
   * (2) 幾何計算
   * --------------------------------------------------------- */

  const NODE_R = 22;       // 頂點半徑
  const HEAD = 12;         // 箭頭長度
  const BEND = 34;         // 兩個方向都有邊時，線要彎多少才不會疊在一起

  // 一條邊從 a 到 b 的路徑、箭頭、權重文字位置
  function edgeShape(a, b, bend, arrow) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // 控制點：線段中點往旁邊推（bend = 0 就是直線）
    const c = {
      x: (a.x + b.x) / 2 - (dy / len) * bend,
      y: (a.y + b.y) / 2 + (dx / len) * bend,
    };
    const toward = (p, q, dist) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      return { x: p.x + ((q.x - p.x) / d) * dist, y: p.y + ((q.y - p.y) / d) * dist };
    };
    const s = toward(a, c, NODE_R);                         // 從圓周出發，不是從圓心
    const tip = toward(b, c, NODE_R + 1);
    const e = arrow ? toward(b, c, NODE_R + HEAD - 2) : tip; // 線停在箭頭底部
    const n = (v) => v.toFixed(1);

    let head = '';
    if (arrow) {
      const base = toward(b, c, NODE_R + HEAD);
      const ux = (tip.x - base.x) / (HEAD - 1);
      const uy = (tip.y - base.y) / (HEAD - 1);
      head = `M${n(tip.x)} ${n(tip.y)}L${n(base.x - uy * 6)} ${n(base.y + ux * 6)}L${n(base.x + uy * 6)} ${n(base.y - ux * 6)}Z`;
    }
    const at = (t) => {
      const q = 1 - t;
      return { x: q * q * a.x + 2 * q * t * c.x + t * t * b.x, y: q * q * a.y + 2 * q * t * c.y + t * t * b.y };
    };
    return {
      d: `M${n(s.x)} ${n(s.y)}Q${n(c.x)} ${n(c.y)} ${n(e.x)} ${n(e.y)}`,
      back: `M${n(e.x)} ${n(e.y)}Q${n(c.x)} ${n(c.y)} ${n(s.x)} ${n(s.y)}`,
      head,
      at,
    };
  }

  // 點 p 到線段 ab 的距離
  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  /**
   * 自動排版：把頂點想成互相排斥的磁鐵、把邊想成彈簧，反覆推拉到穩定。
   * 從圓形排列開始，不用隨機數，所以同一張圖每次排出來都一樣。
   */
  function autoLayout(names, edges) {
    const n = names.length;
    const pos = new Map();
    const R = Math.max(90, n * 22);
    names.forEach((v, i) => {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      pos.set(v, { x: Math.cos(ang) * R * 1.25, y: Math.sin(ang) * R });
    });
    if (n < 3) return pos;
    const K = 118;                                  // 理想的邊長
    for (let round = 0; round < 400; round++) {
      const limit = 22 * (1 - round / 400) + 0.5;   // 每回合最多移動多少，慢慢變小
      const move = new Map(names.map((v) => [v, { x: 0, y: 0 }]));
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = pos.get(names[i]);
          const b = pos.get(names[j]);
          const dx = a.x - b.x || 0.1;
          const dy = a.y - b.y || 0.1;
          const d = Math.max(1, Math.hypot(dx, dy));
          const f = Math.min(60, (K * K) / d / d * 6);
          const A = move.get(names[i]);
          const B = move.get(names[j]);
          A.x += (dx / d) * f; A.y += (dy / d) * f;
          B.x -= (dx / d) * f; B.y -= (dy / d) * f;
        }
      }
      for (const e of edges) {
        const a = pos.get(e.u);
        const b = pos.get(e.v);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const f = (d - K) * 0.09;
        const A = move.get(e.u);
        const B = move.get(e.v);
        A.x += (dx / d) * f; A.y += (dy / d) * f;
        B.x -= (dx / d) * f; B.y -= (dy / d) * f;
      }
      for (const v of names) {
        const p = pos.get(v);
        const m = move.get(v);
        m.x -= p.x * 0.012;                         // 輕輕拉向中心，不連通的部分才不會飄走
        m.y -= p.y * 0.02;
        const d = Math.hypot(m.x, m.y);
        const s = d > limit ? limit / d : 1;
        p.x += m.x * s;
        p.y += m.y * s;
      }
    }
    return pos;
  }

  /* -----------------------------------------------------------
   * (3) 畫布
   * --------------------------------------------------------- */

  const svg = $('canvas');
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs, text) {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  let G = null;                 // app.js 給的圖：{ directed, weighted, nodes: Map, edges: [] }
  let ends = { start: '', target: '' };
  let picked = null;            // 正在加邊時，先點的那個頂點
  let view = { x: 0, y: 0, w: 480, h: 340 };
  const nodeEls = new Map();    // 頂點名稱 → SVG 元素
  const edgeEls = new Map();    // 邊的 key → { edge, g, base, flow, ... }
  let ptrLayer = null;

  // 算出剛好放得下整張圖的顯示範圍，長寬比配合畫布
  function fit() {
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (G && G.nodes.size) {
      const ps = [...G.nodes.values()];
      x0 = Math.min(...ps.map((p) => p.x)); x1 = Math.max(...ps.map((p) => p.x));
      y0 = Math.min(...ps.map((p) => p.y)); y1 = Math.max(...ps.map((p) => p.y));
    }
    const padX = 50, padTop = 66, padBottom = 54;   // 上面留給指標標籤，下面留給頂點下方的文字
    let w = Math.max(360, x1 - x0 + padX * 2);
    let h = Math.max(320, y1 - y0 + padTop + padBottom);
    const box = svg.getBoundingClientRect();
    const ratio = box.width && box.height ? box.width / box.height : 1.6;
    if (w / h < ratio) w = h * ratio; else h = w / ratio;
    view = { x: (x0 + x1) / 2 - w / 2, y: (y0 - padTop + y1 + padBottom) / 2 - h / 2, w, h };
    svg.setAttribute('viewBox', `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  }

  // 滑鼠 / 手指位置 → 畫布座標（限制在看得到的範圍內）
  function toWorld(ev) {
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const m = NODE_R + 4;
    return {
      x: Math.max(view.x + m, Math.min(view.x + view.w - m, p.x)),
      y: Math.max(view.y + m, Math.min(view.y + view.h - m, p.y)),
    };
  }
  // 畫布座標 → 相對於畫布左上角的像素（放小選單用）
  function toPixel(p) {
    const q = new DOMPoint(p.x, p.y).matrixTransform(svg.getScreenCTM());
    const box = svg.getBoundingClientRect();
    return { x: q.x - box.left, y: q.y - box.top };
  }

  // 重建所有 SVG 元素（圖的內容有變時才需要）
  function render() {
    nodeEls.clear();
    edgeEls.clear();
    const edgeLayer = svgEl('g');
    const labelLayer = svgEl('g');
    const nodeLayer = svgEl('g');
    ptrLayer = svgEl('g');

    for (const edge of G.edges) {
      const key = edgeKey(edge.u, edge.v, G.directed);
      const g = svgEl('g', { class: 'edge', 'data-edge': key });
      const base = svgEl('path', { class: 'base' });
      const flow = svgEl('path', { class: 'flow', pathLength: 1 });
      const head = svgEl('path', { class: 'head' });
      const hit = svgEl('path', { class: 'hit' });
      g.append(base, flow, head, hit);
      edgeLayer.append(g);

      const label = svgEl('g', { class: 'edge', 'data-edge': key });
      if (G.weighted) {
        const text = String(edge.w);
        const w = text.length * 8.5 + 8;
        label.append(
          svgEl('rect', { class: 'w-bg', x: -w / 2, y: -10, width: w, height: 20, rx: 4 }),
          svgEl('text', { class: 'w', dy: '0.35em' }, text),
        );
        labelLayer.append(label);
      }
      edgeEls.set(key, { edge, g, label, base, flow, head, hit, shape: null });
    }

    for (const v of G.nodes.keys()) {
      const g = svgEl('g', { class: 'node', 'data-v': v });
      g.append(svgEl('circle', { class: 'body', r: NODE_R }));
      g.append(svgEl('text', { class: 'val', dy: '0.35em', 'font-size': v.length > 3 ? 12 : 16 }, v));
      g.append(svgEl('text', { class: 'info', y: NODE_R + 18 }));
      const badges = [];
      if (v === ends.start) badges.push(['起', -1]);
      if (v === ends.target) badges.push(['終', 1]);
      for (const [text, side] of badges) {
        const b = svgEl('g', { class: 'badge', transform: `translate(${side * 19},-17)` });
        b.append(svgEl('circle', { r: 9 }), svgEl('text', { dy: '0.36em' }, text));
        g.append(b);
      }
      nodeLayer.append(g);
      nodeEls.set(v, g);
    }

    const layers = [edgeLayer, labelLayer, nodeLayer, ptrLayer];
    if (!G.nodes.size) {
      layers.push(svgEl('text', { class: 'empty', x: view.x + view.w / 2, y: view.y + view.h / 2 },
        '（空的圖）選一張範例，或用「＋ 頂點」開始畫'));
    }
    svg.replaceChildren(...layers);
    place();
    paint(player.shown);
  }

  // 只更新位置（拖曳時一直呼叫）
  function place() {
    const segs = [];
    for (const [key, el] of edgeEls) {
      const { u, v } = el.edge;
      const twin = G.directed && edgeEls.has(edgeKey(v, u, true));
      el.shape = edgeShape(G.nodes.get(u), G.nodes.get(v), twin ? BEND : 0, G.directed);
      el.base.setAttribute('d', el.shape.d);
      el.hit.setAttribute('d', el.shape.d);
      el.flow.setAttribute('d', el.shape.d);
      el.head.setAttribute('d', el.shape.head);
      segs.push([key, G.nodes.get(u), G.nodes.get(v)]);
    }
    if (G.weighted) {
      // 權重文字：沿著邊試幾個位置，選離其他邊和頂點最遠的
      for (const [key, el] of edgeEls) {
        let best = null;
        for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73]) {
          const p = el.shape.at(t);
          let room = 30;
          for (const [k2, a, b] of segs) if (k2 !== key) room = Math.min(room, distToSegment(p, a, b));
          for (const q of G.nodes.values()) room = Math.min(room, Math.hypot(p.x - q.x, p.y - q.y) - NODE_R);
          const score = room - Math.abs(t - 0.5) * 12;
          if (!best || score > best.score) best = { p, score };
        }
        el.label.setAttribute('transform', `translate(${best.p.x.toFixed(1)},${best.p.y.toFixed(1)})`);
      }
    }
    for (const [v, g] of nodeEls) {
      const p = G.nodes.get(v);
      g.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
    }
    placePointers(player.shown);
  }

  function stateOf(v, m) {
    if (m.warn.has(v)) return 'warn';
    if (m.current.has(v)) return 'current';
    if (m.done.has(v)) return 'done';
    if (m.visited.has(v)) return 'visited';
    if (m.waiting.has(v)) return 'waiting';
    return '';
  }

  // 依照快照幫頂點和邊換顏色。元素沒有重建，所以顏色會平滑變化
  function paint(step) {
    const m = step ? step.marks : resolveMarks({});

    for (const [v, g] of nodeEls) {
      const cls = ['node', stateOf(v, m)];
      if (m.removed.has(v)) cls.push('removed');
      if (v === picked) cls.push('picked');
      g.setAttribute('class', cls.filter(Boolean).join(' '));
      g.querySelector('.info').textContent = m.labels.get(v) ?? '';
    }

    const cls = new Map([...edgeEls.keys()].map((k) => [k, new Set()]));
    const mark = (list, name) => {
      for (const [a, b] of list) {
        const key = edgeKey(a, b, G.directed);
        if (cls.has(key)) cls.get(key).add(name);
        else console.warn(`標示的邊 (${a}, ${b}) 不在圖裡`);
      }
    };
    mark(m.gone, 'removed');
    mark(m.seen, 'seen');
    mark(m.reject, 'reject');
    mark(m.tree, 'tree');
    mark(m.hl, 'hl');
    // 橘色線要從演算法「目前所在的那一端」長出來
    for (const [a, b] of m.hl) {
      const el = edgeEls.get(edgeKey(a, b, G.directed));
      if (el && el.shape) el.flow.setAttribute('d', a === el.edge.u ? el.shape.d : el.shape.back);
    }
    for (const [key, set] of cls) {
      const el = edgeEls.get(key);
      if (set.has('tree')) { set.delete('seen'); set.delete('reject'); }
      if (set.has('reject')) set.delete('seen');
      const text = ['edge', ...set].join(' ');
      if (el.g.getAttribute('class') !== text) {
        el.g.setAttribute('class', text);
        el.label.setAttribute('class', text);
      }
    }
    placePointers(step);
  }

  // 估計文字寬度（中文字比較寬）
  function textWidth(s) {
    let w = 0;
    for (const ch of String(s)) w += ch.charCodeAt(0) > 255 ? 13 : 7.5;
    return w;
  }

  // 頂點上方的指標標籤（同一個頂點有好幾個就往上疊）
  function placePointers(step) {
    if (!ptrLayer) return;
    const stack = new Map();
    const out = [];
    for (const { label, v } of step ? step.marks.pointers : []) {
      const p = G.nodes.get(v);
      if (!p) continue;
      const k = stack.get(v) || 0;
      stack.set(v, k + 1);
      const w = textWidth(label) + 12;
      const g = svgEl('g', { class: 'ptr', transform: `translate(${p.x.toFixed(1)},${(p.y - NODE_R - 12 - 22 * k).toFixed(1)})` });
      g.append(svgEl('rect', { x: (-w / 2).toFixed(1), y: -18, width: w.toFixed(1), height: 18, rx: 4 }));
      g.append(svgEl('text', { y: -5 }, label));
      if (k === 0) g.append(svgEl('path', { d: 'M -5 0 L 5 0 L 0 6 Z' }));
      out.push(g);
    }
    ptrLayer.replaceChildren(...out);
  }

  /* -----------------------------------------------------------
   * (4) 面板：資料結構狀態、相鄰串列
   * --------------------------------------------------------- */

  function html(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // 整次執行用到的欄位固定都顯示，沒有值就留空，換步驟時版面才不會跳
  function renderData(step, prev) {
    const panel = $('dataPanel');
    panel.hidden = player.fields.length === 0 && !player.table;
    if (panel.hidden) return;
    const table = player.table ? [renderTable(step, prev)] : [];
    panel.replaceChildren(...table, ...player.fields.flatMap(({ name, kind }) => {
      const now = step.data.find((d) => d.name === name);
      const old = prev && prev.data.find((d) => d.name === name);
      const box = html('div', `cells ${kind}`);
      const cells = now ? now.cells : [];
      const left = old ? old.cells.map((c) => c.text) : [];   // 清單：用來找出這一步新增的項目
      for (const c of cells) {
        let isNew;
        if (kind === 'map') {
          const before = old && old.cells.find((o) => o.key === c.key);
          isNew = !!before && before.text !== c.text;
        } else {
          const at = left.indexOf(c.text);
          isNew = !!old && at < 0;
          if (at >= 0) left.splice(at, 1);
        }
        const el = html('div', isNew ? 'cell new' : 'cell');
        if (c.key !== undefined) el.append(html('i', '', c.key));
        el.append(c.text);
        box.append(el);
      }
      if (!cells.length) box.append(html('span', 'none', '（空）'));
      return [html('div', 'data-name', name), box];
    }));
    const now = panel.querySelector('tr.now');
    if (now) now.parentElement.parentElement.parentElement.scrollTop = now.offsetTop - 90;
  }

  // 累積的表格：列數一開始就留好，還沒跑到的列先空著
  function renderTable(step, prev) {
    const { head, count } = player.table;
    const rows = step.table || [];
    const old = (prev && prev.table) || [];
    const table = html('table', 'step-table');
    const top = html('tr');
    for (const c of head) top.append(html('th', c.sub ? '' : 'side', c.key));
    table.append(top);
    for (let i = 0; i < count; i++) {
      const tr = html('tr', i === rows.length - 1 ? 'now' : '');
      head.forEach((h, j) => {
        const c = rows[i] && rows[i][j];
        const cls = [];
        if (!h.sub) cls.push('side');
        if (c && c.picked) cls.push('picked');
        if (c && c.sub && i > 0 && rows[i - 1][j].text !== c.text) cls.push('changed');          // 跟上一列不同
        if (c && c.sub && old[i] && old[i][j].text !== c.text) cls.push('changed', 'pop');        // 這一步剛改的
        tr.append(html('td', cls.join(' '), c ? c.text : '\u00a0'));
      });
      table.append(tr);
    }
    const wrap = html('div', 'table-wrap');
    wrap.append(table);
    return wrap;
  }

  let adjNote = null;    // app.js 檢查相鄰串列後要顯示的訊息
  let baseAdj = null;    // 目前這張圖的相鄰串列（步驟沒有自己的快照時用這份）

  function renderAdj(step) {
    const panel = $('adjPanel');
    const rows = [];
    if (adjNote) rows.push(html('p', adjNote.bad ? 'adj-msg bad' : 'adj-msg', adjNote.text));
    for (const row of step.adj || baseAdj || []) {
      const el = html('div', step.marks.current.has(row.v) ? 'adj-row active' : 'adj-row');
      el.append(html('b', '', row.v));
      for (const e of row.next) {
        el.append(html('span', 'arrow', '→'));
        const cell = html('span', '', e.to);
        if (G && G.weighted && e.weight !== undefined) cell.append(html('small', '', String(e.weight)));
        el.append(cell);
      }
      if (!row.next.length) el.append(html('span', 'arrow', '→ ∅'));
      rows.push(el);
    }
    panel.replaceChildren(...rows);
    const active = panel.querySelector('.active');
    if (active) {
      const top = active.offsetTop - panel.offsetTop;
      if (top < panel.scrollTop || top + active.offsetHeight > panel.scrollTop + panel.clientHeight) panel.scrollTop = top - 30;
    }
  }

  /* -----------------------------------------------------------
   * (5) 播放器
   * --------------------------------------------------------- */

  const SPEEDS = [2600, 1800, 1200, 750, 400];   // 自動播放時每一步的間隔（毫秒），對應速度 1~5
  const speedInput = $('speed');
  const stepInterval = () => SPEEDS[Number(speedInput.value) - 1] || 1200;

  const player = {
    steps: [],
    index: -1,
    shown: null,      // 目前畫面上顯示的那張快照
    fields: [],       // 這次執行用到的資料欄位
    table: null,      // 這次執行的累積表格：{ head: 欄位, count: 總列數 }
    timer: null,

    get playing() { return this.timer !== null; },

    load(steps) {
      this.pause();
      this.steps = steps;
      this.index = -1;
      const seen = new Map();
      for (const s of steps) {
        for (const d of s.data) if (!seen.has(d.name)) seen.set(d.name, { name: d.name, kind: d.kind });
      }
      this.fields = [...seen.values()];
      const full = steps.map((s) => s.table || []).reduce((a, b) => (b.length > a.length ? b : a), []);
      this.table = full.length ? { head: full[0], count: full.length } : null;
      renderLog();
      this.go(0);
    },
    go(i) {
      if (!this.steps.length) return;
      i = Math.max(0, Math.min(this.steps.length - 1, i));
      this.index = i;
      this.shown = this.steps[i];
      renderData(this.shown, this.steps[i - 1]);
      renderAdj(this.shown);
      paint(this.shown);
      updatePanel();
    },
    next() {
      if (this.index < this.steps.length - 1) this.go(this.index + 1);
      if (this.index >= this.steps.length - 1) this.pause();   // 播到最後一步就自動停
    },
    prev()  { this.go(this.index - 1); },
    first() { this.go(0); },
    last()  { this.go(this.steps.length - 1); },

    play() {
      if (this.playing || this.steps.length <= 1) return;
      if (this.index >= this.steps.length - 1) this.go(0);   // 已在最後就從頭播
      this.timer = setInterval(() => this.next(), stepInterval());
      updatePanel();
    },
    pause() {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      updatePanel();
    },
    toggle() { this.playing ? this.pause() : this.play(); },
  };

  /* ---------- 文字說明、步驟紀錄、按鈕狀態 ---------- */

  const logEl = $('log');
  const msgEl = $('message');
  const btn = {
    first: $('btnFirst'), prev: $('btnPrev'), play: $('btnPlay'),
    next: $('btnNext'), last: $('btnLast'),
  };

  function renderLog() {
    logEl.replaceChildren(...player.steps.filter((s) => !s.idle).map((s, k) => {
      const li = document.createElement('li');
      li.textContent = s.message;
      if (s.error) li.classList.add('error');
      li.addEventListener('click', () => { player.pause(); player.go(k); });
      return li;
    }));
  }

  function updatePanel() {
    const n = player.steps.length;
    const i = player.index;
    const step = player.steps[i];

    $('stepCount').textContent = step && !step.idle ? `步驟 ${i + 1} / ${n}` : '尚未執行演算法';
    msgEl.textContent = step ? step.message : '';
    msgEl.classList.toggle('error', !!(step && step.error));

    btn.first.disabled = btn.prev.disabled = i <= 0;
    btn.next.disabled = btn.last.disabled = i >= n - 1;
    btn.play.disabled = n <= 1;
    btn.play.textContent = player.playing ? '⏸ 暫停' : '▶ 播放';

    // 步驟紀錄：標出目前這一步，並捲到看得見的位置
    const items = logEl.children;
    for (let k = 0; k < items.length; k++) items[k].classList.toggle('active', k === i);
    const li = items[i];
    if (li) {
      if (li.offsetTop < logEl.scrollTop) logEl.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > logEl.scrollTop + logEl.clientHeight) {
        logEl.scrollTop = li.offsetTop + li.offsetHeight - logEl.clientHeight;
      }
    }
  }

  // 按鈕
  btn.first.addEventListener('click', () => { player.pause(); player.first(); });
  btn.prev.addEventListener('click', () => { player.pause(); player.prev(); });
  btn.next.addEventListener('click', () => { player.pause(); player.next(); });
  btn.last.addEventListener('click', () => { player.pause(); player.last(); });
  btn.play.addEventListener('click', () => player.toggle());
  speedInput.addEventListener('input', () => {
    if (player.playing) {                // 播放中調速度：用新速度重新計時
      clearInterval(player.timer);
      player.timer = setInterval(() => player.next(), stepInterval());
    }
  });

  // 鍵盤：← → 上下一步、空白鍵 播放/暫停、Home / End
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, textarea, select')) return;
    if (ev.key === 'ArrowRight') { player.pause(); player.next(); }
    else if (ev.key === 'ArrowLeft') { player.pause(); player.prev(); }
    else if (ev.key === 'Home') { player.pause(); player.first(); }
    else if (ev.key === 'End') { player.pause(); player.last(); }
    else if (ev.key === ' ' && !ev.target.closest('button')) { ev.preventDefault(); player.toggle(); }
  });

  // 畫布大小改變（視窗縮放、資料面板出現）時重新對齊
  new ResizeObserver(() => { if (G) fit(); }).observe(svg);

  /* -----------------------------------------------------------
   * 對外公開
   * --------------------------------------------------------- */
  window.rec = rec;
  window.todo = todo;
  window.viz = {
    byName,
    edgeKey,
    autoLayout,
    copyAdj,
    toWorld,
    toPixel,
    render,
    place,

    /** 換一張圖（或圖的內容改了）。refit = true 會重新調整顯示範圍 */
    setGraph(graph, refit) {
      G = graph;
      if (refit) fit();
      render();
    },
    /** 圖的內容改了，舊的步驟已經對不上，先丟掉 */
    forget() { player.shown = null; },
    setEnds(start, target) {
      ends = { start, target };
      if (G) render();
    },
    setPicked(v) {
      picked = v;
      paint(player.shown);
    },
    setAdjNote(note) { adjNote = note; },

    /** 載入一次執行的所有步驟 */
    load(steps, title) {
      $('opTitle').textContent = title || '';
      player.load(steps);
    },
    /** 沒有執行演算法時的畫面 */
    idle(message, adj) {
      $('opTitle').textContent = '';
      baseAdj = adj;
      player.load([{ message, marks: resolveMarks({}), data: [], adj, idle: true }]);
    },
    get idleNow() { return !player.shown || !!player.shown.idle; },
  };
})();
