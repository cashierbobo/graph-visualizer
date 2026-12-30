/* =============================================================
 * graph.js —— 圖形結構的核心演算法
 *
 *   建立圖：addVertex、addEdge（相鄰串列表示法）
 *   走訪：bfs、dfs
 *   最小成本展開樹：kruskal、prim、sollin
 *   最短路徑：dijkstra
 *   拓樸排序：topoSort
 *
 * 相鄰串列的格式（頂點名稱一律是字串）：
 *   this.adj = {
 *     '0': [ { to: '1', weight: 28 }, { to: '5', weight: 10 } ],
 *     '1': [ { to: '0', weight: 28 } ],
 *   }
 *
 * 每次執行演算法，app.js 會先建立一個 MyGraph，依編號由小到大
 * 呼叫 addVertex 和 addEdge，再呼叫演算法。
 *
 * rec.record(this, 說明文字, { 標示 }) 會拍下當下的狀態，成為畫面上的一步：
 *   current 處理中、waiting 等待中、visited 已拜訪、done 完成、warn 警告、removed 已移除
 *   edges 正在看的邊、treeEdges 選中的邊、rejectEdges 拒絕的邊、removedEdges 已移除的邊
 *   path 路徑、labels 頂點下方的文字、data 資料結構的內容、table 累積的表格
 * ============================================================= */

class MyGraph {
  constructor(directed) {
    this.directed = directed;   // true = 有向圖，false = 無向圖
    this.adj = {};              // 相鄰串列，一開始是空的
  }

/* ============================== 建立圖 ============================== */

  /**
   * 加入一個頂點 v，一開始沒有任何鄰居。
   */
  addVertex(v) {
    this.adj[v] = [];
  }

  /**
   * 加入一條邊 u → v。無向圖的 (u, v) 和 (v, u) 是同一條邊，所以兩邊都要記。
   */
  addEdge(u, v, weight) {
    this.adj[u].push({ "to": v, "weight": weight });

    if (this.directed === false) {
      this.adj[v].push({ "to": u, "weight": weight });
    }
  }

/* ============================== 走訪（課本 p.279–283） ============================== */

  /**
   * 廣度優先搜尋：用佇列，放進佇列時就標示為已拜訪，避免同一個頂點重複排隊。
   */
  bfs(start) {
    var out = [];
    var visited = new Set();
    var queue = [];
    queue.push(start);
    visited.add(start);

    // 【動畫 1】起點排進佇列
    rec.record(this, `起點 ${start} 標示為已拜訪，放進佇列`, {
      waiting: queue,
      data: { 佇列: queue, 輸出: out },
    });

    while (queue.length > 0) {
      var x = queue.shift();
      out.push(x);

      // 【動畫 2】取出一個頂點
      rec.record(this, `從佇列最前面取出 ${x} 並輸出，接著檢查它的鄰居`, {
        current: x,
        visited: out,
        waiting: queue,
        pointers: { x: x },
        data: { 佇列: queue, 輸出: out },
      });

      for (var y of this.adj[x]) {
        if (!visited.has(y.to)) {
          queue.push(y.to);
          visited.add(y.to);

          // 【動畫 3】發現新的鄰居
          rec.record(this, `${y.to} 是 ${x} 的鄰居，而且還沒拜訪過，標示後放進佇列`, {
            current: x,
            visited: out,
            waiting: queue,
            edges: [x, y.to],
            pointers: { x: x },
            data: { 佇列: queue, 輸出: out },
          });
        }
      }
    }

    // 【動畫 4】結束，順便檢查有沒有走不到的頂點
    var rest = Object.keys(this.adj).length - out.length;
    var note = rest > 0 ? `（還有 ${rest} 個頂點從 ${start} 走不到）` : '';
    rec.record(this, `佇列空了，BFS 順序：${out.join(' ')}${note}`, {
      done: out,
      data: { 佇列: queue, 輸出: out },
    });
  }

  /**
   * 深度優先搜尋：用堆疊，取出時才標示為已拜訪。
   * 鄰居從後面往前放，這樣會先走編號小的。
   */
  dfs(start) {
    var out = [];
    var visited = new Set();
    var stack = [];
    stack.push(start);

    // 【動畫 1】起點放進堆疊
    rec.record(this, `起點 ${start} 放進堆疊`, {
      waiting: stack,
      data: { 堆疊: stack, 輸出: out },
    });

    while (stack.length > 0) {
      var x = stack.pop();

      if (!visited.has(x)) {
        visited.add(x);
        out.push(x);

        // 【動畫 2】取出一個沒拜訪過的頂點
        rec.record(this, `從堆疊最上面取出 ${x}，還沒拜訪過，標示為已拜訪並輸出`, {
          current: x,
          visited: out,
          waiting: stack,
          pointers: { x: x },
          data: { 堆疊: stack, 輸出: out },
        });

        for (var i = this.adj[x].length - 1; i >= 0; i--) {
          var y = this.adj[x][i];
          if (!visited.has(y.to)) {
            stack.push(y.to);

            // 【動畫 3】把鄰居放進堆疊
            rec.record(this, `${y.to} 是 ${x} 的鄰居，而且還沒拜訪過，放進堆疊`, {
              current: x,
              visited: out,
              waiting: stack,
              edges: [x, y.to],
              pointers: { x: x },
              data: { 堆疊: stack, 輸出: out },
            });
          }
        }
      } else {
        // 【動畫 4】取出的頂點之前已經拜訪過
        rec.record(this, `從堆疊最上面取出 ${x}，但它已經拜訪過了，跳過`, {
          warn: x,
          visited: out,
          waiting: stack,
          data: { 堆疊: stack, 輸出: out },
        });
      }
    }

    // 【動畫 5】結束，順便檢查有沒有走不到的頂點
    var rest = Object.keys(this.adj).length - out.length;
    var note = rest > 0 ? `（還有 ${rest} 個頂點從 ${start} 走不到）` : '';
    rec.record(this, `堆疊空了，DFS 順序：${out.join(' ')}${note}`, {
      done: out,
      data: { 堆疊: stack, 輸出: out },
    });
  }

/* ============================== 最小成本展開樹（課本 p.292–298） ============================== */

  /**
   * Kruskal：邊由小到大一條一條看，兩端同一組就會形成環路，拒絕；不同組就加入並合併。
   */
  kruskal() {
    var out = [];
    var edges = [];
    var bad = [];      // 被拒絕的邊（畫紅色虛線用）
    var cost = 0;      // 總成本

    for (var u in this.adj) {
      for (var v of this.adj[u]) {
        if (u < v.to) {
          edges.push([ u, v.to, v.weight ]);
        }
      }
    }
    edges.sort((a, b) => a[2] - b[2]);

    var group = {};
    for (var v in this.adj) {
      group[v] = v;
    }

    // 【動畫 1】邊排好了，每個頂點自己一組
    rec.record(this, `把 ${edges.length} 條邊依權重由小到大排好。每個頂點先自己一組，頂點下面的數字是組別`, {
      labels: group,
      data: { 還沒看的邊: edges, 組別: group, 總成本: cost },
    });

    var total = Object.keys(this.adj).length;   // 頂點數
    var i = 0;

    while (out.length < total - 1 && i < edges.length) {
      var u = edges[i][0];
      var v = edges[i][1];

      // 【動畫 2】拿出目前最小的邊
      rec.record(this, `目前最小的邊是 (${u},${v})，權重 ${edges[i][2]}。${u} 是第 ${group[u]} 組，${v} 是第 ${group[v]} 組`, {
        current: [u, v],
        edges: [u, v],
        treeEdges: out,
        rejectEdges: bad,
        labels: group,
        data: { 還沒看的邊: edges.slice(i), 組別: group, 總成本: cost },
      });

      if (group[v] !== group[u]) {
        // 不同組：加入這條邊，再把兩組合併
        out.push(edges[i]);
        cost += edges[i][2];

        var old = group[v];            // 先記住 v 原本是第幾組
        for (var k in group) {         // 每個人都看一遍
          if (group[k] === old) {      // 他是不是 v 的組員？
            group[k] = group[u];       // 是的話，改成 u 的組別
          }
        }

        // 【動畫 3】加入，並合併組別
        rec.record(this, `不同組，加入 (${u},${v})，並把第 ${old} 組全部改成第 ${group[u]} 組`, {
          done: [u, v],
          treeEdges: out,
          rejectEdges: bad,
          labels: group,
          data: { 還沒看的邊: edges.slice(i + 1), 組別: group, 總成本: cost },
        });
      } else {
        // 同一組：加入會形成環路，拒絕
        bad.push(edges[i]);

        // 【動畫 4】拒絕
        rec.record(this, `${u} 和 ${v} 都是第 ${group[u]} 組，加入會形成環路，拒絕 (${u},${v})`, {
          warn: [u, v],
          treeEdges: out,
          rejectEdges: bad,
          labels: group,
          data: { 還沒看的邊: edges.slice(i + 1), 組別: group, 總成本: cost },
        });
      }

      i++;
    }

    // 【動畫 5】結束，邊數不夠代表圖不連通
    var msg = out.length === total - 1
      ? `選滿 ${out.length} 條邊，最小成本展開樹完成，總成本 ${cost}`
      : `邊都看完了，只選到 ${out.length} 條，不夠 ${total - 1} 條，圖不連通，沒有展開樹`;
    rec.record(this, msg, {
      treeEdges: out,
      rejectEdges: bad,
      labels: group,
      data: { 組別: group, 總成本: cost },
    });
  }

  /**
   * Prim：從 start 開始長一棵樹，每次選「一端在樹裡、一端在樹外」最便宜的邊。
   */
  prim(start) {
    var inTree = new Set();    // 已經在樹裡的頂點，講義的 V(T)
    var out = [];              // 選到的邊，講義的 E(T)
    var cost = 0;
    var total = Object.keys(this.adj).length;   // 頂點數

    // 把 start 放進 inTree
    inTree.add(start);

    // 【動畫 1】起點先放進樹裡
    rec.record(this, `從 ${start} 開始長樹，樹裡一開始只有 ${start}`, {
      done: inTree,
      data: { 候選邊: [], 選到的邊: out, 總成本: cost },
    });

    while (out.length < total - 1) {
      var best = null;         // 這一輪最便宜的邊，格式 [u, v, 權重]
      var list = [];           // 這一輪的候選邊（畫面用）

      for (var u of inTree) {              // 樹裡的每個人
        for (var e of this.adj[u]) {       // 他的每個鄰居
          if (!inTree.has(e.to)) {
            list.push([u, e.to, e.weight]);
          }
          // 如果 e.to 不在樹裡，而且它是目前最便宜的
          if (!inTree.has(e.to) && (best === null || e.weight < best[2])) {
            // 就把 best 換成這條邊
            best = [u, e.to, e.weight];
          }
        }
      }

      if (best === null) {
        break;                 // 沒有邊可以往外接了，圖不連通
      }

      // 【動畫 2】列出所有候選邊
      rec.record(this, `一端在樹裡、一端在樹外的邊有 ${list.length} 條，最便宜的是 (${best[0]},${best[1]})，權重 ${best[2]}`, {
        done: inTree,
        edges: list,
        treeEdges: out,
        data: { 候選邊: list, 選到的邊: out, 總成本: cost },
      });

      // 把新的頂點加進 inTree
      inTree.add(best[1]);
      // 把這條邊放進 out
      out.push(best);
      // cost 加上這條邊的權重
      cost += best[2];

      // 【動畫 3】接上新的頂點
      rec.record(this, `選 (${best[0]},${best[1]})，把 ${best[1]} 接進樹裡，總成本變成 ${cost}`, {
        current: best[1],
        done: inTree,
        treeEdges: out,
        data: { 候選邊: [], 選到的邊: out, 總成本: cost },
      });
    }

    // 【動畫 4】結束，邊數不夠代表圖不連通
    rec.record(this, out.length === total - 1
      ? `選滿 ${out.length} 條邊，最小成本展開樹完成，總成本 ${cost}`
      : `沒有邊可以往外接了，只選到 ${out.length} 條，不夠 ${total - 1} 條，圖不連通，沒有展開樹`, {
      done: inTree,
      treeEdges: out,
      data: { 候選邊: [], 選到的邊: out, 總成本: cost },
    });
  }

  /**
   * Sollin：每一組同時各挑一條最便宜的對外邊，加入並合併，重複到只剩一棵樹。
   */
  sollin() {
    // 收集所有的邊，每條只收一次
    var edges = [];
    for (var u in this.adj) {
      for (var v of this.adj[u]) {
        if (u < v.to) {
          edges.push([ u, v.to, v.weight ]);
        }
      }
    }

    // 每個人自己一組
    var group = {};
    for (var v in this.adj) {
      group[v] = v;
    }

    var out = [];
    var cost = 0;
    var round = 0;                              // 第幾輪（畫面用）
    var total = Object.keys(this.adj).length;   // 頂點數

    // 【動畫 1】每個頂點自己一棵樹
    rec.record(this, `一開始每個頂點自己是一棵樹，共 ${total} 棵。頂點下面的數字是組別`, {
      labels: group,
      data: { 每組最便宜: {}, 選到的邊: out, 總成本: cost },
    });

    while (out.length < total - 1) {
      round++;
      var best = {};     // 每一組目前最便宜的邊，每一輪都要重新挑

      for (var e of edges) {            // e 是 [u, v, 權重]
        var a = group[e[0]];            // 左邊那個人是第幾組
        var b = group[e[1]];            // 右邊那個人是第幾組

        if (a !== b) {                  // 同組的不用看
          if (best[a] === undefined || e[2] < best[a][2]) {
            best[a] = e;
          }
          if (best[b] === undefined || e[2] < best[b][2]) {
            best[b] = e;
          }
        }
      }

      if (Object.keys(best).length === 0) {
        break;           // 每一組都沒有對外的邊了，圖不連通
      }

      // 【動畫 2】每一組各自挑好了
      rec.record(this, `第 ${round} 輪：${Object.keys(best).length} 組同時各挑一條最便宜的對外邊`, {
        edges: Object.values(best),
        treeEdges: out,
        labels: group,
        data: { 每組最便宜: best, 選到的邊: out, 總成本: cost },
      });

      for (var g in best) {             // 走過每一組挑到的邊
        var u = best[g][0];
        var v = best[g][1];

        if (group[v] !== group[u]) {
          out.push(best[g]);
          cost += best[g][2];

          var old = group[v];           // 先記住 v 原本是第幾組
          for (var k in group) {        // 每個人都看一遍
            if (group[k] === old) {     // 他是不是 v 的組員？
              group[k] = group[u];      // 是的話，改成 u 的組別
            }
          }

          // 【動畫 3】加入並合併
          rec.record(this, `第 ${g} 組挑的 (${u},${v})：兩端不同組，加入，並把第 ${old} 組改成第 ${group[u]} 組`, {
            current: [u, v],
            treeEdges: out,
            labels: group,
            data: { 每組最便宜: best, 選到的邊: out, 總成本: cost },
          });
        } else {
          // 【動畫 4】別組已經挑過同一條了
          rec.record(this, `第 ${g} 組挑的 (${u},${v})：剛剛已經加過，兩端同一組了，跳過`, {
            waiting: [u, v],
            treeEdges: out,
            labels: group,
            data: { 每組最便宜: best, 選到的邊: out, 總成本: cost },
          });
        }
      }
    }

    // 【動畫 5】結束，邊數不夠代表圖不連通
    var ok = out.length === total - 1;
    rec.record(this, ok
      ? `只剩一棵樹了，最小成本展開樹完成，總成本 ${cost}`
      : `沒有對外的邊了，只選到 ${out.length} 條，不夠 ${total - 1} 條，圖不連通，沒有展開樹`, {
      done: ok ? Object.keys(group) : [],
      treeEdges: out,
      labels: group,
      data: { 每組最便宜: {}, 選到的邊: out, 總成本: cost },
    });
  }

/* ============================== 最短路徑（課本 p.299–305） ============================== */

  /**
   * 單一起點最短路徑（Dijkstra）：每次挑距離最小的頂點，看經過它會不會更近。
   * prev 記錄每個頂點是從誰過來的，最後從終點往回找出路徑。
   */
  dijkstra(start, target) {
    var dist = {};
    var done = new Set();
    var prev = {};                                // 記每個頂點是從誰過來的
    var table = [];                               // 課本 p.305 那張表，一輪一列（畫面用）
    var total = Object.keys(this.adj).length;     // 頂點數

    // 負的權重會讓「挑過的就不會再變」不成立，所以先擋掉
    for (var v in this.adj) {
      for (var e of this.adj[v]) {
        if (e.weight < 0) {
          rec.record(this, `(${v},${e.to}) 的權重是 ${e.weight}，最短路徑不能有負的權重，請先修改`, {
            warn: [v, e.to],
            edges: [v, e.to],
          });
          return;
        }
      }
    }

    for (var v in this.adj) {
      dist[v] = Infinity;
    }
    dist[start] = 0;                              // 起點自己的距離是 0

    // 【動畫 1】開頭
    rec.record(this, `從 ${start} 出發，自己的距離是 0，其他頂點還不知道怎麼走，先設成 ∞`, {
      labels: dist,
      table: table,
    });

    while (true) {
      var u = null;          // 這一輪挑到誰
      var min = Infinity;    // 目前看到最小的數字

      for (var v in dist) {
        if (!done.has(v) && dist[v] < min) {
          min = dist[v];     // 記住這個比較小的數字
          u = v;             // 記住他是誰
        }
      }

      if (u === null) {
        break;               // 沒有人可以挑了，結束
      }
      done.add(u);

      // 表格多一列（最後一個頂點不用，課本也省略了）
      var row = {
        輪: u === start ? '開始' : done.size - 1,
        挑: u === start ? '–' : u,
        距離: { ...dist },
      };
      if (done.size < total) {
        table.push(row);
      }

      // 【動畫 2】挑到誰
      rec.record(this, `還沒挑過的裡面，${u} 的距離最小（${dist[u]}），挑 ${u}，接著看經過它會不會更近`, {
        current: u,
        done: done,
        labels: dist,
        table: table,
      });

      // 更新 u 的鄰居
      for (var e of this.adj[u]) {
        var w = e.to;                   // 鄰居是誰
        var d = dist[u] + e.weight;     // 經過 u 走到 w，總共多遠
        var old = dist[w] === Infinity ? '∞' : dist[w];
        var text = `${u} → ${w}：${dist[u]} + ${e.weight} = ${d}`;

        if (d < dist[w]) {              // 比 w 原本的數字小嗎？
          dist[w] = d;                  // 換掉
          prev[w] = u;                  // w 是從 u 過來的
          row.距離 = { ...dist };
          text += `，比原本的 ${old} 小，換掉`;
        } else {
          text += `，沒有比原本的 ${old} 小，不換`;
        }

        // 【動畫 3】檢查一個鄰居
        rec.record(this, text, {
          current: u,
          done: done,
          edges: [u, w],
          labels: dist,
          table: table,
        });
      }
    }

    // 從終點一路往回問「你是從誰來的」
    var path = [];
    var x = target;              // 從終點開始往回走
    while (x !== undefined) {    // 起點沒有 prev，查出來是 undefined，就停了
      path.unshift(x);           // 把現在這個人放到最前面
      x = prev[x];               // 往回走一步，去問他是從誰來的
    }

    // 【動畫 4】結束
    var ok = dist[target] !== Infinity;      // 走得到嗎
    rec.record(this, ok
      ? `挑完了，${start} 到 ${target} 的最短距離是 ${dist[target]}，走法是 ${path.join(' → ')}`
      : `挑完了，${start} 走不到 ${target}`, {
      done: ok ? path : done,
      path: ok ? path : [],
      labels: dist,
      table: table,
    });
  }

/* ============================== 拓樸排序（課本 p.314–320） ============================== */

  /**
   * 拓樸排序（用在有向圖）：重複輸出入分支度是 0 的頂點，並刪掉從它出發的邊。
   * 沒有全部輸出，代表圖裡有環。
   */
  topoSort() {
    var count = {};      // 入分支度
    var stack = [];
    var out = [];
    var gone = [];       // 已經刪掉的邊（畫面用）

    for (var v in this.adj) {
      // 一開始每個人都是 0
      count[v] = 0;
    }

    for (var v in this.adj) {
      for (var e of this.adj[v]) {
        // 有一個箭頭 v → e.to，被指到的人 +1
        count[e.to]++;
      }
    }

    // 【動畫 1】入分支度算好了
    rec.record(this, `先算每個頂點的入分支度（有幾個箭頭指向它），寫在頂點下面`, {
      labels: count,
      data: { 入分支度: count, 堆疊: stack, 輸出: out },
    });

    // 走過每個頂點，入分支度是 0 的放進 stack
    for (var v in count) {
      if (count[v] === 0) {
        stack.push(v);
      }
    }

    // 【動畫 2】沒有先修限制的先放進堆疊
    rec.record(this, stack.length > 0
      ? `入分支度是 0 的有 ${stack.join('、')}，前面沒有限制，放進堆疊`
      : `沒有任何頂點的入分支度是 0`, {
      waiting: stack,
      labels: count,
      data: { 入分支度: count, 堆疊: stack, 輸出: out },
    });

    while (stack.length > 0) {
      // 從 stack 取出一個 x，放進 out
      var x = stack.pop();
      out.push(x);

      // 【動畫 3】輸出一個頂點
      rec.record(this, `從堆疊取出 ${x} 並輸出，接著刪掉從 ${x} 出發的邊`, {
        current: x,
        waiting: stack,
        removed: out.slice(0, -1),
        removedEdges: gone,
        labels: count,
        data: { 入分支度: count, 堆疊: stack, 輸出: out },
      });

      for (var e of this.adj[x]) {
        // x 完成了，所以 e.to 的入分支度減 1
        count[e.to]--;

        var text = `刪掉 ${x} → ${e.to}，${e.to} 的入分支度變成 ${count[e.to]}`;
        // 減完剛好變成 0，放進 stack
        if (count[e.to] === 0) {
          stack.push(e.to);
          text += `，沒有限制了，放進堆疊`;
        }

        // 【動畫 4】刪掉一條邊
        rec.record(this, text, {
          current: x,
          waiting: stack,
          removed: out.slice(0, -1),
          edges: [x, e.to],
          removedEdges: gone,
          labels: count,
          data: { 入分支度: count, 堆疊: stack, 輸出: out },
        });
        gone.push([x, e.to]);
      }
    }

    // 【動畫 5】結束，沒有全部輸出代表圖裡有環
    var rest = Object.keys(count).filter((v) => !out.includes(v));
    rec.record(this, rest.length === 0
      ? `全部輸出完，拓樸順序：${out.join(' ')}`
      : `堆疊空了，但 ${rest.join('、')} 的入分支度一直不是 0，代表圖裡有環，排不出拓樸順序`, {
      done: out,
      warn: rest,
      labels: count,
      data: { 入分支度: count, 堆疊: stack, 輸出: out },
    });
  }
}
