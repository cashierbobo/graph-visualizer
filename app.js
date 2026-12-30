/* =============================================================
 * app.js —— 把畫面上的操作「接」到 graph.js 的方法上
 *
 *   (1) 圖的資料 G：畫面上有哪些頂點和邊（使用者畫的或輸入的）
 *   (2) 執行演算法：用 G 建一個 MyGraph → 呼叫你的方法 → 播放步驟
 *   (3) 輸入：範例、文字框、讀檔、隨機產生
 *   (4) 在畫布上編輯：拖曳、加頂點、加邊、刪除、改權重
 * ============================================================= */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { byName, edgeKey } = viz;

  /* -----------------------------------------------------------
   * (1) 圖的資料
   * --------------------------------------------------------- */

  let G = { directed: false, weighted: false, nodes: new Map(), edges: [] };
  let ready = false;      // 第一次載入範例時不要捲動畫面
  let start = '';
  let target = '';
  let targetPicked = false;   // 使用者自己選過目標了嗎

  const names = () => [...G.nodes.keys()].sort(byName);
  const findEdge = (u, v) => G.edges.find((e) => edgeKey(e.u, e.v, G.directed) === edgeKey(u, v, G.directed));
  const arrow = () => (G.directed ? '→' : '–');

  // 邊依編號由小到大排好，這樣你的相鄰串列也會是由小到大
  function sortedEdges() {
    const list = G.edges.map((e) => {
      const flip = !G.directed && byName(e.u, e.v) > 0;
      return { u: flip ? e.v : e.u, v: flip ? e.u : e.v, w: e.w };
    });
    return list.sort((a, b) => byName(a.u, b.u) || byName(a.v, b.v));
  }

  let noticeTimer = 0;
  function notice(text) {
    $('notice').textContent = text;
    $('notice').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 6000);
  }

  // 手機上控制面板在畫布下面，按完按鈕要捲回畫布才看得到結果
  function showStage() {
    if (window.matchMedia('(max-width: 1000px)').matches) {
      document.querySelector('.stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // 圖的內容改變之後，把畫面上所有地方都更新一次
  function commit(message, refit) {
    closePopup();
    $('notice').hidden = true;
    if (!G.nodes.has(start)) start = names()[0] || '';
    if (!G.nodes.has(target)) targetPicked = false;
    if (!targetPicked) target = names().at(-1) || '';   // 還沒選過就用編號最大的頂點

    $('chkDirected').checked = G.directed;
    $('chkWeighted').checked = G.weighted;
    const lonely = names().filter((v) => !G.edges.some((e) => e.u === v || e.v === v));
    $('edgeInput').value = [
      ...sortedEdges().map((e) => (G.weighted ? `${e.u} ${e.v} ${e.w}` : `${e.u} ${e.v}`)),
      ...lonely,
    ].join('\n');

    for (const [id, value] of [['startSelect', start], ['targetSelect', target]]) {
      $(id).replaceChildren(...names().map((v) => new Option(v, v)));
      $(id).value = value;
    }
    const adj = previewAdj();
    viz.forget();
    viz.setGraph(G, refit);
    viz.setEnds(start, target);
    viz.idle(message, adj);
  }

  /* -----------------------------------------------------------
   * (2) 執行演算法
   * --------------------------------------------------------- */

  // 用畫面上的圖，建一個「你寫的」MyGraph
  function buildGraph() {
    const graph = new MyGraph(G.directed);
    for (const v of names()) graph.addVertex(v);
    for (const e of sortedEdges()) graph.addEdge(e.u, e.v, G.weighted ? e.w : 1);
    return graph;
  }

  // 先建一次圖，把相鄰串列顯示在右邊，順便檢查跟畫面上的圖是否一致
  function previewAdj() {
    let adj = null;
    let note = null;
    rec.begin('');
    try {
      adj = viz.copyAdj(buildGraph());
      note = checkAdj(adj);
    } catch (err) {
      if (err.todo) {
        note = { text: `${err.todo}() 還沒寫。寫好後，這裡會顯示你建出來的相鄰串列。` };
      } else {
        console.error(err);
        note = { bad: true, text: `建圖時發生錯誤：${err.message}` };
      }
    }
    rec.begin('');
    viz.setAdjNote(note);
    return adj;
  }

  function checkAdj(adj) {
    if (!adj) return { bad: true, text: '找不到 this.adj，請確認建構子裡有 this.adj = {}。' };
    const want = new Map();
    for (const e of G.edges) {
      const w = G.weighted ? e.w : 1;
      want.set(`${e.u} → ${e.v}`, w);
      if (!G.directed) want.set(`${e.v} → ${e.u}`, w);
    }
    const rows = new Set(adj.map((r) => r.v));
    const noRow = names().find((v) => !rows.has(v));
    if (noRow !== undefined) return { bad: true, text: `this.adj 裡沒有頂點 ${noRow}。` };

    const seen = new Set();
    for (const row of adj) {
      for (const e of row.next) {
        if (e.to === 'undefined') return { bad: true, text: `頂點 ${row.v} 的鄰居沒有 to，格式要寫成 { to: v, weight: 權重 }。` };
        const key = `${row.v} → ${e.to}`;
        if (seen.has(key)) return { bad: true, text: `${key} 重複記了兩次。` };
        if (!want.has(key)) return { bad: true, text: `多了 ${key}，畫面上沒有這條邊${G.directed ? '（有向圖只要記一個方向）' : ''}。` };
        if (Number(e.weight) !== want.get(key)) return { bad: true, text: `${key} 的 weight 是 ${e.weight}，應該是 ${want.get(key)}。` };
        seen.add(key);
      }
    }
    for (const key of want.keys()) {
      if (!seen.has(key)) return { bad: true, text: `少了 ${key}${G.directed ? '' : '（無向圖兩個方向都要記）'}。` };
    }
    return null;
  }

  // graph.js 裡沒有的方法，按鈕不會出現（例如沒寫 sollin 就沒有 Sollin 按鈕）
  const ALGORITHMS = [
    // 方法名,        按鈕文字,      標題（依起點 / 目標組出來）,              需要的圖
    ['bfs',          'BFS 廣度',   () => `BFS，從 ${start} 出發`,             ''],
    ['dfs',          'DFS 深度',   () => `DFS，從 ${start} 出發`,             ''],
    ['kruskal',      'Kruskal',    () => 'Kruskal 最小成本展開樹',             'undirected'],
    ['prim',         'Prim',       () => `Prim 最小成本展開樹，從 ${start} 開始`, 'undirected'],
    ['sollin',       'Sollin',     () => 'Sollin 最小成本展開樹',              'undirected'],
    ['dijkstra',     '單一起點\n最短路徑',   () => `Dijkstra 最短路徑，${start} → ${target}`, ''],
    ['topoSort',     '拓樸排序',    () => '拓樸排序',                          'directed'],
    ['criticalPath', '關鍵路徑',    () => 'AOE 關鍵路徑',                      'directed'],
  ];

  function run(method, title, need) {
    closePopup();
    $('notice').hidden = true;
    if (!G.nodes.size) return notice('圖是空的，先選一張範例或畫幾個頂點。');
    if (need === 'undirected' && G.directed) return notice('展開樹要用無向圖。請取消勾選「有向圖」，或選「展開樹」的範例。');
    if (need === 'directed' && !G.directed) return notice('這個演算法要用有向圖。請勾選「有向圖」，或選「拓樸排序」的範例。');

    rec.begin(title);
    try {
      const graph = buildGraph();
      rec.begin(title);                 // 只保留演算法本身的步驟，建圖的步驟不算
      graph[method](start, target);
      if (!rec.steps.length) rec.record(graph, `${method}() 跑完了，但裡面沒有呼叫 rec.record()，所以沒有步驟可以看。`);
    } catch (err) {
      if (err.todo) {
        rec.fail(`${err.todo}() 還沒寫。打開 graph.js，找到 todo('${err.todo}') 那一行，換成你的程式。`);
      } else {
        console.error(err);
        rec.fail(`⚠ 執行時發生錯誤：${err.message}（按 F12 打開 Console 可以看到是哪一行）`);
      }
    }
    viz.load(rec.steps, title);
    showStage();
  }

  $('algoList').append(...ALGORITHMS
    .filter(([method]) => typeof MyGraph.prototype[method] === 'function')
    .map(([method, label, title, need]) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', () => run(method, title(), need));
      return b;
    }));

  if (typeof runDemo === 'function') {
    $('btnDemo').addEventListener('click', () => {
      loadSample(DEMO_SAMPLE);
      rec.begin('示範');
      runDemo();
      viz.load(rec.steps, '示範：顏色與標示');
      showStage();
    });
  } else {
    $('btnDemo').hidden = true;         // 刪掉 demo.js 時按鈕自動隱藏
  }

  function changeEnd(which, v) {
    if (which === 'start') start = v;
    else { target = v; targetPicked = true; }
    $('startSelect').value = start;
    $('targetSelect').value = target;
    viz.setEnds(start, target);
    if (!viz.idleNow) viz.idle('起點或目標改了，請重新按一次演算法按鈕。', previewAdj());
  }
  $('startSelect').addEventListener('change', (ev) => changeEnd('start', ev.target.value));
  $('targetSelect').addEventListener('change', (ev) => changeEnd('target', ev.target.value));

  /* -----------------------------------------------------------
   * (3) 輸入
   * --------------------------------------------------------- */

  const MAX_NAME = 6;

  /**
   * 解析文字格式。一行一條邊「起點 終點 權重」，權重可以省略；
   * 一行只有一個名稱代表孤立的頂點；# 開頭是註解；
   * 可以用一行 directed 或 undirected 指定有向 / 無向。
   */
  function parseText(text) {
    const data = { vertices: [], edges: [] };
    String(text).split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) return;
      if (/^(directed|有向圖?)$/i.test(line)) { data.directed = true; return; }
      if (/^(undirected|無向圖?)$/i.test(line)) { data.directed = false; return; }
      const t = line.split(/\s*(?:->|→)\s*|[\s,，、;；]+/).filter((s) => s !== '');
      if (t.length > 3) throw new Error(`第 ${i + 1} 行「${line}」太多欄了，一行寫一條邊：起點 終點 權重`);
      if (t.length === 1) data.vertices.push(t[0]);
      else data.edges.push(t);
    });
    return data;
  }

  // 把 { directed, weighted, vertices, edges, pos } 變成畫面上的圖
  function applyData(data, message, keepPlace) {
    const problems = [];
    const ids = new Set();
    const addName = (x) => {
      const v = String(x ?? '').trim();
      if (!v) throw new Error('有頂點沒有名稱');
      if (v.length > MAX_NAME) throw new Error(`頂點名稱「${v}」太長，最多 ${MAX_NAME} 個字`);
      ids.add(v);
      return v;
    };
    for (const v of data.vertices || []) addName(v);

    const directed = data.directed ?? G.directed;
    const edges = [];
    const seen = new Set();
    for (const e of data.edges || []) {
      if (!Array.isArray(e) || e.length < 2) throw new Error(`看不懂這條邊：${JSON.stringify(e)}`);
      const u = addName(e[0]);
      const v = addName(e[1]);
      const w = e[2] === undefined ? 1 : Number(e[2]);
      if (!Number.isFinite(w)) throw new Error(`(${u}, ${v}) 的權重「${e[2]}」不是數字`);
      const key = edgeKey(u, v, directed);
      if (u === v) problems.push(`(${u}, ${v}) 自己連自己`);
      else if (seen.has(key)) problems.push(`(${u}, ${v}) 重複`);
      else {
        seen.add(key);
        edges.push({ u, v, w });
      }
    }
    if (!ids.size) throw new Error('沒有讀到任何頂點或邊');

    const list = [...ids].sort(byName);
    const pos = data.pos || {};
    const old = keepPlace ? G.nodes : new Map();
    let nodes;
    if (list.every((v) => pos[v])) {
      nodes = new Map(list.map((v) => [v, { x: Number(pos[v][0]), y: Number(pos[v][1]) }]));
    } else if (list.some((v) => old.has(v))) {
      nodes = new Map(list.filter((v) => old.has(v)).map((v) => [v, old.get(v)]));
      for (const v of list) if (!nodes.has(v)) nodes.set(v, freeSpot(v, nodes, edges));
    } else {
      nodes = viz.autoLayout(list, edges);
    }

    const hasWeight = (data.edges || []).some((e) => e[2] !== undefined);
    G = { directed, weighted: data.weighted ?? (hasWeight || (keepPlace && G.weighted)), nodes, edges };
    start = String(data.start ?? (keepPlace ? start : ''));
    if (!keepPlace) targetPicked = data.target !== undefined;
    target = String(data.target ?? (keepPlace ? target : ''));
    commit(message, true);
    if (ready) showStage();
    if (problems.length) notice(`已略過 ${problems.length} 條邊：${problems.join('、')}。`);
  }

  // 幫新頂點找一個附近的空位
  function freeSpot(v, nodes, edges) {
    const near = edges.filter((e) => e.u === v || e.v === v).map((e) => nodes.get(e.u === v ? e.v : e.u)).filter(Boolean);
    const from = near[0] || [...nodes.values()][0];
    let best = null;
    for (const r of [110, 160, 220]) {
      for (let k = 0; k < 12; k++) {
        const p = { x: from.x + r * Math.cos((k * Math.PI) / 6), y: from.y + r * Math.sin((k * Math.PI) / 6) };
        const room = Math.min(...[...nodes.values()].map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
        const score = Math.min(room, 110) - r * 0.1;
        if (!best || score > best.score) best = { p, score };
      }
    }
    return best.p;
  }

  function loadSample(i) {
    const s = SAMPLES[i];
    $('sampleSelect').value = String(i);
    applyData(s, `已載入「${s.name}」。在左邊選一個演算法開始。`);
  }
  $('sampleSelect').append(
    new Option('── 自己輸入或畫的圖 ──', ''),
    ...SAMPLES.map((s, i) => new Option(s.name, String(i))),
  );
  $('sampleSelect').addEventListener('change', (ev) => {
    if (ev.target.value !== '') loadSample(Number(ev.target.value));
  });

  $('btnBuild').addEventListener('click', () => {
    try {
      const data = parseText($('edgeInput').value);
      // 文字框沒寫權重時，沿用「有權重」勾選框的設定
      const hasWeight = data.edges.some((e) => e.length === 3);
      data.weighted = hasWeight || $('chkWeighted').checked;
      applyData(data, '圖已建立。在左邊選一個演算法開始。', true);
      $('sampleSelect').value = '';
    } catch (err) {
      notice(err.message);
    }
  });
  $('edgeInput').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) $('btnBuild').click();
  });

  $('fileInput').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';               // 讓同一個檔案可以再選一次
    if (!file) return;
    try {
      const text = await file.text();
      let data;
      if (file.name.toLowerCase().endsWith('.json')) {
        data = JSON.parse(text);
        if (Array.isArray(data)) data = { edges: data };
        if (!Array.isArray(data.edges)) throw new Error('JSON 要有 edges，例如 {"directed": false, "edges": [[0, 1, 28]]}');
      } else {
        data = parseText(text);
      }
      if (data.directed === undefined) data.directed = false;
      applyData(data, `已從 ${file.name} 建立圖。在左邊選一個演算法開始。`);
      $('sampleSelect').value = '';
    } catch (err) {
      notice(`讀檔失敗：${err.message}`);
    }
  });

  // 隨機產生：每個頂點都連到前面某一個頂點（保證連通），再多加幾條邊。
  // 有向圖的邊一律從小編號指向大編號，所以不會有環，拓樸排序也能用。
  $('btnRandom').addEventListener('click', () => {
    const rand = (k) => Math.floor(Math.random() * k);
    const n = 6 + rand(3);
    const weights = Array.from({ length: 40 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    const edges = [];
    const add = (u, v) => {
      if (u !== v && !edges.some(([a, b]) => a === Math.min(u, v) && b === Math.max(u, v))) {
        edges.push([Math.min(u, v), Math.max(u, v), weights.pop()]);
      }
    };
    for (let v = 1; v < n; v++) add(rand(v), v);
    for (let k = 0; k < Math.ceil(n / 2); k++) add(rand(n), rand(n));
    applyData({ edges, directed: G.directed, weighted: G.weighted, start: 0, target: n - 1 }, `隨機產生了 ${n} 個頂點、${edges.length} 條邊的圖。`);
    $('sampleSelect').value = '';
  });

  $('btnClear').addEventListener('click', () => {
    G = { directed: G.directed, weighted: G.weighted, nodes: new Map(), edges: [] };
    $('sampleSelect').value = '';
    commit('圖是空的。選一張範例，或用「＋ 頂點」開始畫。', true);
  });

  $('chkWeighted').addEventListener('change', (ev) => {
    G.weighted = ev.target.checked;
    commit(G.weighted ? '改成有權重的圖。用「選取 / 移動」點一條邊可以改權重。' : '改成沒有權重的圖，演算法收到的權重都是 1。');
  });
  $('chkDirected').addEventListener('change', (ev) => {
    G.directed = ev.target.checked;
    const before = G.edges.length;
    if (!G.directed) {                  // 變無向圖時，u→v 和 v→u 會變成同一條邊
      const seen = new Set();
      G.edges = G.edges.filter((e) => {
        const key = edgeKey(e.u, e.v, false);
        return !seen.has(key) && seen.add(key);
      });
    }
    commit(G.directed ? '改成有向圖。' : '改成無向圖。');
    if (G.edges.length < before) notice(`有 ${before - G.edges.length} 組來回的邊合併成一條了。`);
  });

  $('btnLayout').addEventListener('click', () => {
    if (!G.nodes.size) return;
    G.nodes = viz.autoLayout(names(), G.edges);
    closePopup();
    viz.setGraph(G, true);              // 只動位置，不影響正在看的步驟
  });

  /* -----------------------------------------------------------
   * (4) 在畫布上編輯
   * --------------------------------------------------------- */

  const HINTS = {
    select: '拖曳頂點可以移動；點頂點可以改名、設起點或目標；點邊可以改權重',
    vertex: '點空白處新增頂點',
    edge: '先點起點，再點終點',
    delete: '點頂點或邊來刪除',
  };
  let tool = 'select';
  let picked = null;
  let drag = null;
  let justDragged = false;

  function setPicked(v) {
    picked = v;
    viz.setPicked(v);
    $('toolHint').textContent = v === null ? HINTS[tool] : `從 ${v} 連到哪裡？再點一個頂點（再點一次 ${v} 可以取消）`;
  }
  function setTool(name) {
    tool = name;
    closePopup();
    for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === name));
    setPicked(null);
  }
  for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));

  const svg = $('canvas');

  // 拖曳移動頂點
  svg.addEventListener('pointerdown', (ev) => {
    justDragged = false;
    const node = ev.target.closest('.node');
    if (!node || tool !== 'select' || ev.button !== 0) return;
    drag = { v: node.dataset.v, x: ev.clientX, y: ev.clientY, moved: false };
  });
  window.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;   // 手抖不算拖曳
    if (!drag.moved) closePopup();
    drag.moved = true;
    Object.assign(G.nodes.get(drag.v), viz.toWorld(ev));
    viz.place();
  });
  const endDrag = () => {
    justDragged = !!(drag && drag.moved);
    drag = null;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  svg.addEventListener('click', (ev) => {
    if (justDragged) { justDragged = false; return; }
    const node = ev.target.closest('.node');
    const edgeEl = node ? null : ev.target.closest('.edge');
    const v = node ? node.dataset.v : null;
    const edge = edgeEl ? G.edges.find((e) => edgeKey(e.u, e.v, G.directed) === edgeEl.dataset.edge) : null;

    if (tool === 'select') {
      if (v !== null) nodeMenu(v);
      else if (edge) edgeMenu(edge);
      else closePopup();
    } else if (tool === 'vertex') {
      if (v !== null) return;
      let k = 0;
      while (G.nodes.has(String(k))) k++;    // 用還沒用過的最小編號
      G.nodes.set(String(k), viz.toWorld(ev));
      commit(`新增頂點 ${k}。`);
      $('sampleSelect').value = '';
    } else if (tool === 'edge') {
      if (v === null) setPicked(null);
      else if (picked === null) setPicked(v);
      else if (picked === v) setPicked(null);
      else connect(picked, v);
    } else if (tool === 'delete') {
      if (v !== null) removeVertex(v);
      else if (edge) removeEdge(edge);
    }
  });

  function connect(u, v) {
    setPicked(null);
    if (findEdge(u, v)) return notice(`${u} ${arrow()} ${v} 已經有邊了。`);
    const edge = { u, v, w: 1 };
    G.edges.push(edge);
    commit(`新增邊 ${u} ${arrow()} ${v}。`);
    $('sampleSelect').value = '';
    if (G.weighted) edgeMenu(edge);          // 直接跳出來讓人輸入權重
  }
  function removeVertex(v) {
    G.nodes.delete(v);
    G.edges = G.edges.filter((e) => e.u !== v && e.v !== v);
    commit(`刪除頂點 ${v}，和它相連的邊也一起刪掉了。`);
    $('sampleSelect').value = '';
  }
  function removeEdge(edge) {
    G.edges = G.edges.filter((e) => e !== edge);
    commit(`刪除邊 ${edge.u} ${arrow()} ${edge.v}。`);
    $('sampleSelect').value = '';
  }

  /* ---------- 小選單 ---------- */

  function closePopup() { $('popup').hidden = true; }

  function openPopup(title, parts, at) {
    const box = $('popup');
    const head = document.createElement('b');
    head.textContent = title;
    box.replaceChildren(head, ...parts);
    box.hidden = false;
    const p = viz.toPixel(at);               // 放在旁邊，但不能超出畫布
    const wrap = box.parentElement;
    box.style.left = `${Math.max(6, Math.min(wrap.clientWidth - box.offsetWidth - 6, p.x + 28))}px`;
    box.style.top = `${Math.max(6, Math.min(wrap.clientHeight - box.offsetHeight - 6, p.y - 20))}px`;
  }
  function menuButton(text, action, className) {
    const b = document.createElement('button');
    b.textContent = text;
    if (className) b.className = className;
    b.addEventListener('click', () => { closePopup(); action(); });
    return b;
  }

  // 改名：頂點、相連的邊、起點和目標都要一起換
  function renameVertex(v, name) {
    if (name === v) return;
    if (!name) return notice('名稱不能是空的。');
    if (name.length > MAX_NAME) return notice(`名稱「${name}」太長，最多 ${MAX_NAME} 個字。`);
    if (/[\s,，、;；#→]|->/.test(name)) return notice('名稱不能有空格、逗號、分號、# 或箭頭，因為文字框用它們來分隔。');
    if (/^[有無]向圖?$/.test(name)) return notice(`「${name}」是用來設定圖的字，請換一個名稱。`);
    if (G.nodes.has(name)) return notice(`已經有頂點叫「${name}」了。`);
    G.nodes = new Map([...G.nodes].map(([k, p]) => [k === v ? name : k, p]));
    for (const e of G.edges) {
      if (e.u === v) e.u = name;
      if (e.v === v) e.v = name;
    }
    if (start === v) start = name;
    if (target === v) target = name;
    commit(`頂點 ${v} 改名為 ${name}。`);
    $('sampleSelect').value = '';
  }

  function nodeMenu(v) {
    const row = document.createElement('div');
    row.className = 'row';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = v;
    input.maxLength = MAX_NAME;
    input.setAttribute('aria-label', '頂點名稱');
    const save = menuButton('改名', () => renameVertex(v, input.value.trim()), 'primary');
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) save.click(); });   // 注音選字按的 Enter 不算
    row.append(input, save);
    openPopup(`頂點 ${v}`, [
      row,
      menuButton('設為起點', () => changeEnd('start', v)),
      menuButton('設為目標', () => changeEnd('target', v)),
      menuButton('刪除頂點', () => removeVertex(v), 'danger'),
    ], G.nodes.get(v));
  }

  function edgeMenu(edge) {
    const a = G.nodes.get(edge.u);
    const b = G.nodes.get(edge.v);
    const parts = [];
    if (G.weighted) {
      const row = document.createElement('div');
      row.className = 'row';
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.value = edge.w;
      input.setAttribute('aria-label', '權重');
      const save = menuButton('改權重', () => {
        const w = Number(input.value);
        if (input.value === '' || !Number.isFinite(w)) return notice('權重要是數字。');
        edge.w = w;
        commit(`${edge.u} ${arrow()} ${edge.v} 的權重改成 ${w}。`);
      }, 'primary');
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') save.click(); });
      row.append(input, save);
      parts.push(row);
    }
    parts.push(menuButton('刪除這條邊', () => removeEdge(edge), 'danger'));
    openPopup(`邊 ${edge.u} ${arrow()} ${edge.v}`, parts, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const input = $('popup').querySelector('input');
    if (input) input.select();
  }

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { closePopup(); if (picked !== null) setPicked(null); }
  });

  /* ---------- 一開始的畫面 ---------- */
  setTool('select');
  loadSample(0);
  ready = true;
})();
