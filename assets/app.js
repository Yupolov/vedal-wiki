/* 维代尔百科 · 资料查询器 */
(function () {
  "use strict";

  var LIB = window.__LIB__;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------------- 工具 ---------------- */
  function fold(s) {
    return (s || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function clip(s, n) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  }
  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function store(key, val) {
    try {
      if (val === undefined) { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* 隐私模式 */ }
    return null;
  }

  if (!LIB) {
    document.body.innerHTML = '<div class="empty-state"><h2>还没有生成资料库</h2><p>请先双击运行「打开查阅器.bat」，或运行 build.py 生成数据。</p></div>';
    return;
  }

  var META = LIB.meta || {};
  var MAPS = (LIB.maps || []);

  // 「你知道吗」引导问题：lead 会做成指向 target 篇目的链接，问题本身不出现专有名词
  var START_QA = [
    { lead: "哪个国家", target: "曼查尼亚王国", rest: "的骑士团全由半精灵组成？" },
    { lead: "哪个国家", target: "瓦拉法尼亚大公国", rest: "的统治者其实是不老不死的吸血鬼？" },
    { lead: "哪个国家", target: "神圣巴伦西亚帝国", rest: "的军队里装配了先进的蒸汽坦克？" },
    { lead: "哪个国家", target: "阿弗里乌斯帝国", rest: "是旧世界第一个人类国家？" },
    { lead: "哪个国家", target: "江王朝", rest: "拥有世界上最大的贸易船队？" }
  ];
  var mapsById = new Map();
  MAPS.forEach(function (m) { mapsById.set(m.id, m); });

  /* ---------------- 数据准备 ---------------- */
  var collator = new Intl.Collator("zh-Hans-CN", { numeric: true, sensitivity: "base" });
  var docs = new Map();
  var order = [];

  LIB.docs.forEach(function (d) {
    d.units = [];
    d.headings = [];
    var hay = fold(d.title + " " + (d.epithet || ""));
    d.blocks.forEach(function (b, i) {
      var text = blockText(b);
      if (!text) return;
      var t = b.t === "h" ? (b.l >= 3 ? "h3" : "h2") : b.t;
      d.units.push({ bi: i, text: text, fold: fold(text), head: t === "h2" || t === "h3" });
      if (b.t === "h") {
        var lvl = b.l || 2;
        if (lvl >= 2) d.headings.push({ bi: i, l: lvl, text: b.x });
      }
      hay += "\n" + text;
    });
    d.hay = fold(hay);
    d.key = fold(d.title + (d.epithet || ""));
    docs.set(d.id, d);
  });

  var groups = LIB.groups.map(function (g) {
    return {
      key: g.key, name: g.name, order: g.order, desc: g.desc || "",
      docs: g.docs.map(function (id) { return docs.get(id); }).filter(Boolean)
    };
  }).filter(function (g) { return g.docs.length; });

  groups.forEach(function (g) {
    g.docs.sort(function (a, b) { return collator.compare(a.title, b.title); });
  });
  groups.sort(function (a, b) { return a.order - b.order; });

  groups.forEach(function (g) {
    g.chars = g.docs.reduce(function (n, d) { return n + d.chars; }, 0);
    g.docs.forEach(function (d, i) {
      d.groupName = g.name;
      d.groupKey = g.key;
      d.groupDesc = g.desc;
      d.gno = i + 1;
      if (order.indexOf(d) < 0) order.push(d);
    });
  });

  var groupByKey = {};
  groups.forEach(function (g) { groupByKey[g.key] = g; });
  order.forEach(function (d, i) { d.no = i + 1; });

  /* 地区：内置地区 → 部类 → 篇目 的三级结构，由构建脚本给出归属 */
  var regions = (LIB.regions || []).map(function (r) {
    var gs = (r.groups || []).map(function (g) {
      var list = (g.docs || []).map(function (id) { return docs.get(id); }).filter(Boolean);
      list.sort(function (a, b) { return collator.compare(a.title, b.title); });
      list.forEach(function (d, i) { d.rgno = i + 1; });
      return { key: g.key, name: g.name, desc: groupByKey[g.key] ? groupByKey[g.key].desc : "", docs: list };
    }).filter(function (g) { return g.docs.length; });
    var all = [];
    gs.forEach(function (g) { all = all.concat(g.docs); });
    return {
      key: r.key, name: r.name, order: r.order, desc: r.desc || "",
      groups: gs, docs: all,
      chars: all.reduce(function (n, d) { return n + d.chars; }, 0)
    };
  }).filter(function (r) { return r.docs.length; });
  regions.sort(function (a, b) { return a.order - b.order; });

  var regionByKey = {};
  regions.forEach(function (r) {
    regionByKey[r.key] = r;
    r.groups.forEach(function (g) {
      g.docs.forEach(function (d) {
        d.regionKey = r.key;
        d.regionName = r.name;
        d.regionGroupKey = g.key;
      });
    });
  });
  // 兜底：构建数据缺失地区信息时，至少别让篇目掉队
  groups.forEach(function (g) {
    g.docs.forEach(function (d) { if (!d.regionName) { d.regionName = "全境"; d.regionKey = "all"; } });
  });

  /* 部类（一级）→ 地区（二级）→ 篇目（三级）
     只有「列国方志」「国家兵表」按地区分，其余部类平铺 */
  var REGION_SPLIT = { region: 1, army: 1 };
  var depts = groups.map(function (g) {
    var split = !!REGION_SPLIT[g.key];
    var buckets = {};
    if (split) {
      g.docs.forEach(function (d) {
        var rk = d.regionKey || "all";
        (buckets[rk] = buckets[rk] || []).push(d);
      });
    }
    var subs = split ? regions.filter(function (r) { return buckets[r.key]; }).map(function (r) {
      var list = buckets[r.key];
      list.sort(function (a, b) { return collator.compare(a.title, b.title); });
      list.forEach(function (d, i) { d.rgno = i + 1; });
      return { key: r.key, name: r.name, desc: r.desc || "", docs: list };
    }) : [];
    if (!split) g.docs.forEach(function (d, i) { d.rgno = 0; d.dno = i + 1; });
    return { key: g.key, name: g.name, desc: g.desc, docs: g.docs, chars: g.chars, split: split, regions: subs };
  });
  var deptByKey = {};
  depts.forEach(function (d) { deptByKey[d.key] = d; });

  /* 互链别名：构建时已保证全局唯一 */
  var aliasMap = new Map();
  // 篇名本身也参与自动链接（两个字的名字太容易误伤，跳过）
  LIB.docs.forEach(function (d) {
    var t = d.title || "";
    if (t.length >= 3 && !aliasMap.has(t)) aliasMap.set(t, d.id);
  });
  LIB.docs.forEach(function (d) {
    (d.aliases || []).forEach(function (a) {
      if (a && !aliasMap.has(a)) aliasMap.set(a, d.id);
    });
  });
  var aliasRe = null;
  function buildAliasRe() {
    if (aliasRe) return aliasRe;
    var names = Array.from(aliasMap.keys()).sort(function (a, b) { return b.length - a.length; });
    if (!names.length) { aliasRe = null; return null; }
    aliasRe = new RegExp("(" + names.map(escRe).join("|") + ")", "g");
    return aliasRe;
  }

  function blockText(b) {
    if (b.x) return b.x;
    if (b.t === "chat") return b.items.map(function (m) { return m.w + " " + m.x; }).join("\n");
    if (b.t === "table") return b.rows.map(function (r) { return r.join(" "); }).join("\n");
    return "";
  }

  /* ---------------- 设置 ---------------- */
  var settings = Object.assign(
    { theme: "auto", size: 17, font: "serif", width: 760 },
    store("wd-gaz-settings") || {}
  );
  var darkMQ = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function systemDark() { return !!(darkMQ && darkMQ.matches); }
  // auto 时返回系统当前实际使用的主题
  function resolvedTheme() {
    if (settings.theme === "auto") return systemDark() ? "dark" : "light";
    return settings.theme;
  }
  function applySettings() {
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.setAttribute("data-font", settings.font);
    document.documentElement.style.setProperty("--article-size", settings.size + "px");
    document.documentElement.style.setProperty("--article-width", settings.width + "px");
    var dark = resolvedTheme() === "dark";
    var sun = $(".ico-sun"), moon = $(".ico-moon");
    if (sun) sun.style.display = dark ? "block" : "none";
    if (moon) moon.style.display = dark ? "none" : "block";
    var btn = $("#theme-btn");
    if (btn) {
      btn.title = settings.theme === "auto"
        ? "主题：跟随系统（点击切到" + (dark ? "浅色" : "深色") + "）"
        : "主题：" + (dark ? "深色" : "浅色") + "（点击切换）";
      btn.setAttribute("aria-label", btn.title);
    }
    $$("#text-pop [data-size]").forEach(function (b) {
      b.classList.toggle("on", +b.dataset.size === settings.size);
    });
    $$("#text-pop [data-font]").forEach(function (b) {
      b.classList.toggle("on", b.dataset.font === settings.font);
    });
    $$("#text-pop [data-width]").forEach(function (b) {
      b.classList.toggle("on", +b.dataset.width === settings.width);
    });
    store("wd-gaz-settings", settings);
  }
  if (darkMQ) {
    var onSystemTheme = function () { if (settings.theme === "auto") applySettings(); };
    if (darkMQ.addEventListener) darkMQ.addEventListener("change", onSystemTheme);
    else if (darkMQ.addListener) darkMQ.addListener(onSystemTheme);
  }


  /* ---------------- 搜索 ---------------- */
  var searchCache = new Map();

  function countOcc(hay, tok, cap) {
    var n = 0, i = 0;
    while (n < cap) {
      i = hay.indexOf(tok, i);
      if (i < 0) break;
      n++; i += tok.length;
    }
    return n;
  }

  function search(raw) {
    var q = (raw || "").trim();
    var toks = fold(q).split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    var key = toks.join("\u0001");
    if (searchCache.has(key)) return searchCache.get(key);

    var out = [];
    docs.forEach(function (d) {
      for (var i = 0; i < toks.length; i++) {
        if (d.hay.indexOf(toks[i]) < 0) return;
      }
      var score = 0;
      var fk = d.key;
      toks.forEach(function (t) {
        if (fk === t) score += 240;
        else if (fk.indexOf(t) >= 0) score += 80;
        score += Math.min(48, countOcc(d.hay, t, 24) * 2);
      });
      out.push({ doc: d, score: score });
    });
    out.sort(function (a, b) { return b.score - a.score || collator.compare(a.doc.title, b.doc.title); });
    out = out.slice(0, 200);
    searchCache.set(key, out);
    return out;
  }

  function bestSnippet(d, toks) {
    var best = null, bestScore = -1;
    for (var i = 0; i < d.units.length; i++) {
      var u = d.units[i], s = 0;
      for (var j = 0; j < toks.length; j++) s += countOcc(u.fold, toks[j], 3);
      if (s > bestScore) { bestScore = s; best = u; }
      if (bestScore > 8) break;
    }
    if (!best || bestScore <= 0) return "";
    var text = best.text.replace(/\n+/g, " ");
    var pos = -1;
    for (var k = 0; k < toks.length; k++) {
      var p = text.toLowerCase().indexOf(toks[k]);
      if (p >= 0 && (pos < 0 || p < pos)) pos = p;
    }
    var start = Math.max(0, pos - 26);
    var end = Math.min(text.length, start + 88);
    var snip = (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
    return markHtml(snip, toks);
  }

  function markHtml(text, toks) {
    var html = esc(text);
    toks.forEach(function (t) {
      if (!t) return;
      html = html.replace(new RegExp("(" + escRe(esc(t)) + ")", "gi"), "<mark>$1</mark>");
    });
    return html;
  }

  /* ---------------- 路由器 ---------------- */
  var main = $("#main");
  var view = $("#view");
  var current = { view: "home", id: null };
  var lastQuery = "";

  function parseHash() {
    var h = location.hash || "";
    var m = h.match(/^#\/doc\/([A-Za-z0-9_-]+)(?:\?(.*))?$/);
    if (m) {
      var params = {};
      (m[2] || "").split("&").forEach(function (kv) {
        if (!kv) return;
        var p = kv.split("=");
        params[p[0]] = decodeURIComponent(p[1] || "");
      });
      return { view: "doc", id: m[1], anchor: params.h || null, q: params.q || "" };
    }
    m = h.match(/^#\/q\/([^?]*)(?:\?(.*))?$/);
    if (m) {
      var sp = {};
      (m[2] || "").split("&").forEach(function (kv) {
        if (!kv) return;
        var p = kv.split("=");
        sp[p[0]] = decodeURIComponent(p[1] || "");
      });
      return { view: "search", q: decodeURIComponent(m[1]), region: sp.r || "" };
    }
    m = h.match(/^#\/r\/([A-Za-z0-9_-]+)$/);
    if (m) return { view: "region", key: m[1] };
    m = h.match(/^#\/g\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/);
    if (m) return { view: "deptregion", g: m[1], r: m[2] };
    m = h.match(/^#\/g\/([A-Za-z0-9_-]+)$/);
    if (m) return { view: "group", key: m[1] };
    if (/^#\/maps$/.test(h)) return { view: "maps" };
    m = h.match(/^#\/map\/([A-Za-z0-9_-]+)$/);
    if (m) return { view: "map", id: m[1] };

    return { view: "home" };
  }

  /* 返回原页面：记录在站内走过的路径 */
  var navStack = [];
  var lastHash = "";
  var popping = false;

  function hashLabel(h) {
    if (!h || h === "#/") return "首页";
    var m = h.match(/^#\/doc\/([A-Za-z0-9_-]+)/);
    if (m) { var d = docs.get(m[1]); if (d) return d.title; }
    m = h.match(/^#\/g\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/);
    if (m) {
      var dg = groupByKey[m[1]]; var dr = regionByKey[m[2]];
      if (dg && dr) return dg.name + " · " + dr.name;
    }
    m = h.match(/^#\/g\/([A-Za-z0-9_-]+)/);
    if (m) { var g = groupByKey[m[1]]; if (g) return g.name; }
    m = h.match(/^#\/r\/([A-Za-z0-9_-]+)/);
    if (m) { var rg = regionByKey[m[1]]; if (rg) return rg.name; }
    if (/^#\/maps$/.test(h)) return "地图";
    m = h.match(/^#\/map\/([A-Za-z0-9_-]+)/);
    if (m) { var mm = mapsById.get(m[1]); if (mm) return mm.name; }
    m = h.match(/^#\/idx\/([^?]+)/);
    if (m) return "「" + decodeURIComponent(m[1]) + "」";
    m = h.match(/^#\/q\//);
    if (m) return "搜索结果";
    return "上一页";
  }

  function goBack() {
    if (!navStack.length) return;
    popping = true;
    var target = navStack.pop();
    if (location.hash === target) route();
    else location.hash = target;
  }

  function backTool(cls) {
    if (!navStack.length) return "";
    var label = clip(hashLabel(navStack[navStack.length - 1]), 10);
    return '<button class="tool mid back-tool ' + (cls || "") + '" type="button">← 回到 ' + esc(label) + "</button>";
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function route() {
    var h = location.hash || "#/";
    if (lastHash && h !== lastHash && !popping && h.split("?")[0] !== lastHash.split("?")[0]) {
      navStack.push(lastHash);
      if (navStack.length > 40) navStack.shift();
    }
    popping = false;
    var r = parseHash();
    if (r.view === "doc") renderDoc(r.id, r);
    else if (r.view === "search") renderSearchPage(r.q, r.region);
    else if (r.view === "region") renderRegion(r.key);
    else if (r.view === "group") renderGroup(r.key);
    else if (r.view === "deptregion") renderDeptRegion(r.g, r.r);
    else if (r.view === "maps") renderMaps();
    else if (r.view === "map") renderMap(r.id);
    else renderHome();
    lastHash = h;
    closeNav();
    closeSearchPanel();
  }

  /* ---------------- 首页：四个部类 ---------------- */
  function cardFor(d, regional) {
    var a = el("a", "gaz-card");
    a.href = "#/doc/" + d.id;
    a.innerHTML =
      '<span class="gaz-no">' + pad2(regional ? (d.rgno || d.gno) : d.gno) + "</span>" +
      '<span class="gaz-body">' +
        '<span class="gaz-name">' + esc(d.title) + "</span>" +
        (d.epithet ? '<span class="gaz-epi">' + esc(d.epithet) + "</span>" : "") +
        '<span class="gaz-sum">' + esc(clip(d.summary || "", 62)) + "</span>" +
        '<span class="gaz-meta">' + fmtNum(d.chars) + " 字</span>" +
      "</span>";
    return a;
  }

  function resetSearchBox() {
    var inp = $("#search-input");
    if (inp) inp.value = "";
    var clr = $("#search-clear");
    if (clr) clr.hidden = true;
  }

  function thanksHtml() {
  var list = (META && META.thanks) || [];
  if (!list.length) return "";
  var parts = list.map(function (t) {
    return '<span class="thanks-item">' + esc(t.name) +
      (t.note ? "<i>" + esc(t.note) + "</i>" : "") + "</span>";
  });
  return '<div class="thanks"><span class="thanks-label">鸣谢</span>' +
    '<span class="thanks-list">' + parts.join("") + "</span></div>";
}
function renderHome() {
    current = { view: "home" };
    document.title = META.title + " · 资料查询器";
    resetSearchBox();
    var totalChars = LIB.stats.chars;
    var recent = (store("wd-gaz-recent") || []).map(function (id) { return docs.get(id); }).filter(Boolean).slice(0, 6);

    var wrap = el("div", "home fade-in");

    var hero = el("div", "hero");
    var heroMain = el("div", "hero-main");
    heroMain.innerHTML =
      '<div class="kicker">' + esc(META.kicker || "Vedal Epic · Archive") + "</div>" +
      "<h1>" + esc(META.title) + "</h1>" +
      '<p class="hero-sub">' + esc(META.subtitle || "") + "</p>" +
      thanksHtml() +
      '<ul class="stats">' +
        "<li><b>" + LIB.stats.docs + "</b><span>篇文献</span></li>" +
        "<li><b>" + (totalChars / 10000).toFixed(1) + "</b><span>万字</span></li>" +
        "<li><b>" + regions.length + "</b><span>个地区</span></li>" +
        "<li><b>" + groups.length + "</b><span>个部类</span></li>" +
        "<li><b>" + esc(LIB.generated.slice(0, 10)) + "</b><span>最近更新日期</span></li>" +
      "</ul>" +
      '<div class="home-search" id="home-search">' +
        '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' +
        "<span>搜索国名、组织、兵种、年表、地名……</span><kbd class=\"kbd\">Ctrl K</kbd></div>";
    hero.appendChild(heroMain);

    var side = el("aside", "hero-side");
    var start = el("div", "start-card");
    start.innerHTML =
      '<p class="start-eyebrow">第一次来</p>' +
      '<p class="start-line"><a href="#/maps">第一次了解本世界观，请先从左侧的地图开始</a></p>' +
      '<div class="start-qa"><p class="start-sub">你知道吗</p><ul id="start-qa-list"></ul></div>';
    side.appendChild(start);
    hero.appendChild(side);
    wrap.appendChild(hero);

    // 「你知道吗」：把引导性问题挂在卡片里，问了就点得进去
    var qaList = start.querySelector("#start-qa-list");
    if (qaList) {
      START_QA.forEach(function (item) {
        var target = null;
        docs.forEach(function (d) { if (!target && d.title === item.target) target = d; });
        if (!target) return;
        var li = el("li");
        li.innerHTML = '<a href="#/doc/' + target.id + '">' + esc(item.lead) + "</a>" + esc(item.rest);
        qaList.appendChild(li);
      });
    }

    if (recent.length) {
      var shR = el("div", "section-head");
      shR.innerHTML = "<h2>最近翻阅</h2><span>接着上次继续</span>";
      wrap.appendChild(shR);
      var strip = el("div", "recent-strip");
      recent.forEach(function (d) {
        var a = el("a", "chip-doc");
        a.href = "#/doc/" + d.id;
        a.innerHTML = '<span class="cd-no">' + pad2(d.gno) + "</span>" + esc(d.title) +
          "<i>" + esc(d.groupName) + (d.epithet ? " · " + esc(d.epithet) : "") + "</i>";
        strip.appendChild(a);
      });
      wrap.appendChild(strip);
    }


    depts.forEach(function (dp) {
      var sec = el("section", "dept-sec");
      var head = el("div", "section-head");
      head.innerHTML = "<h2>" + esc(dp.name) + "</h2>" +
        "<span>" + dp.docs.length + " 篇 · " + (dp.chars / 10000).toFixed(1) + " 万字</span>" +
        '<a class="sec-more" href="#/g/' + dp.key + '">查看全部 →</a>';
      sec.appendChild(head);

      if (dp.key === "region") {
        // 列国方志：六个地区大按钮，底图取 assets/regions/<key>.jpg，可被同名图替换
        var hero = el("div", "region-hero-grid");
        dp.regions.forEach(function (r) {
          var a = el("a", "region-hero");
          a.href = "#/g/" + dp.key + "/" + r.key;
          var art = (LIB.regionArt || {})[r.key] || "";
          a.innerHTML =
            '<span class="rh-bg"' + (art ? ' style="background-image:url(&quot;' + art + '&quot;)"' : "") + "></span>" +
            '<span class="rh-shade"></span>' +
            '<span class="rh-body"><span class="rh-name">' + esc(r.name) + "</span>" +
            '<span class="rh-desc">' + esc(r.desc) + "</span>" +
            '<span class="rh-meta">' + r.docs.length + " 篇 · 进入目录 →</span></span>";
          hero.appendChild(a);
        });
        sec.appendChild(hero);
      } else if (dp.split) {
        // 国家兵表：仍按地区分小标题，每节先露六篇
        dp.regions.forEach(function (r) {
          var rh = el("div", "region-sub");
          rh.innerHTML = '<span class="rs-name">' + esc(r.name) + "</span>" +
            '<span class="rs-no">' + r.docs.length + " 篇</span>" +
            '<a class="rs-more" href="#/g/' + dp.key + "/" + r.key + '">全部 →</a>';
          sec.appendChild(rh);
          var grid = el("div", "gaz-grid");
          r.docs.slice(0, 6).forEach(function (d) { grid.appendChild(cardFor(d, true)); });
          sec.appendChild(grid);
        });
      } else {
        var flat = el("div", "gaz-grid");
        dp.docs.slice(0, 6).forEach(function (d) { flat.appendChild(cardFor(d)); });
        sec.appendChild(flat);
        if (dp.docs.length > 6) {
          var more = el("a", "gaz-more", "还有 " + (dp.docs.length - 6) + " 篇，查看「" + dp.name + "」全部 →");
          more.href = "#/g/" + dp.key;
          sec.appendChild(more);
        }
      }
      wrap.appendChild(sec);
    });

    if (MAPS.length) {
      var secM = el("section", "dept-sec");
      var headM = el("div", "section-head");
      headM.innerHTML = "<h2>地图</h2><span>" + MAPS.length + " 幅 · 点开看大图</span>" +
        '<a class="sec-more" href="#/maps">查看全部 →</a>';
      secM.appendChild(headM);
      var gridM = el("div", "map-grid");
      MAPS.slice(0, 4).forEach(function (m) { gridM.appendChild(mapCard(m)); });
      secM.appendChild(gridM);
      wrap.appendChild(secM);
    }

    var foot = el("div", "home-foot");
    foot.innerHTML = "数据生成于 " + esc(LIB.generated) + " · 共 " + LIB.stats.docs + " 篇，" +
      fmtNum(totalChars) + " 字，分属 " + regions.length + " 个地区、" + groups.length + " 个部类。<br>改动资料后重新运行 <code>更新在线和离线百科.bat</code> 即可更新；快捷键 <kbd>Ctrl K</kbd> 搜索，<kbd>←</kbd> <kbd>→</kbd> 翻篇。";
    wrap.appendChild(foot);

    view.replaceChildren(wrap);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);

    var hs = $("#home-search");
    if (hs) hs.addEventListener("click", focusSearch);
  }

  /* ---------------- 部类页 ---------------- */
  function renderGroup(key) {
    var g = groupByKey[key];
    if (!g) { renderNotFound("找不到这个部类"); return; }
    current = { view: "group", key: key };
    document.title = g.name + " · " + META.title;
    resetSearchBox();

    var box = el("div", "home fade-in");
    var head = el("div", "dept-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span><span>' + esc(g.name) + "</span></div>" +
      '<div class="kicker">' + esc(g.name) + "</div>" +
      "<h1>" + esc(g.name) + "</h1>" +
      '<p class="dept-desc">' + esc(g.desc) + "</p>" +
      '<div class="doc-meta"><span>' + g.docs.length + " 篇</span>" +
      '<span class="dot">·</span><span>' + fmtNum(g.chars) + " 字</span>" +
      '<span class="dot">·</span><span>按篇名音序</span></div>';
    box.appendChild(head);

    var dp = deptByKey[key];
    var secs = dp && dp.split ? dp.regions : null;
    if (secs) {
      // 分地区的部类：按地区分节，节内用目录列表
      secs.forEach(function (r) {
        var sec = el("section", "dept-sec");
        var sh = el("div", "section-head");
        sh.innerHTML = "<h2>" + esc(r.name) + "</h2>" +
          "<span>" + r.docs.length + " 条</span>" +
          '<a class="sec-more" href="#/g/' + key + "/" + r.key + '">只看「' + esc(r.name) + '」→</a>';
        sec.appendChild(sh);
        var list = el("div", "toc-list");
        r.docs.forEach(function (d, i) {
          var a = el("a", "toc-row");
          a.href = "#/doc/" + d.id;
          a.dataset.id = d.id;
          a.innerHTML =
            '<span class="toc-no">' + pad2(i + 1) + "</span>" +
            '<span class="toc-main"><span class="toc-title">' + esc(d.title) + "</span>" +
            (d.epithet ? '<span class="toc-epi">' + esc(d.epithet) + "</span>" : "") + "</span>" +
            '<span class="toc-meta">' + fmtNum(d.chars) + " 字</span>" +
            '<span class="toc-go">阅读 →</span>';
          list.appendChild(a);
        });
        sec.appendChild(list);
        box.appendChild(sec);
      });
    } else {
      var grid = el("div", "gaz-grid");
      g.docs.forEach(function (d) { grid.appendChild(cardFor(d)); });
      box.appendChild(grid);
    }

    var back = el("div", "home-foot");
    back.innerHTML = '<a href="#/">← 回到全部部类</a>';
    box.appendChild(back);

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  /* ---------------- 部类 + 地区页 ---------------- */
  function renderDeptRegion(gkey, rkey) {
    var g = groupByKey[gkey];
    var dp = deptByKey[gkey];
    if (!g || !dp) { renderNotFound("找不到这个部类"); return; }
    var r = null;
    dp.regions.forEach(function (x) { if (x.key === rkey) r = x; });
    if (!r) { renderNotFound("这个部类下没有该地区"); return; }
    current = { view: "deptregion", key: gkey + "/" + rkey };
    document.title = g.name + " · " + r.name + " · " + META.title;
    resetSearchBox();

    var box = el("div", "home fade-in");
    var head = el("div", "dept-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span>' +
      '<a href="#/g/' + gkey + '">' + esc(g.name) + '</a><span class="sep">/</span>' +
      '<span>' + esc(r.name) + "</span></div>" +
      '<div class="kicker">' + esc(g.name) + " · " + esc(r.name) + "</div>" +
      "<h1>" + esc(r.name) + "</h1>" +
      (r.desc ? '<p class="dept-desc">' + esc(r.desc) + "</p>" : "") +
      '<div class="doc-meta"><span>' + r.docs.length + " 条" +
      '</span><span class="dot">·</span><span>' +
      fmtNum(r.docs.reduce(function (n, d) { return n + d.chars; }, 0)) + " 字</span>" +
      '<span class="dot">·</span><span>点条目直接阅读</span></div>';
    box.appendChild(head);

    // 目录：一行一条，编号 + 篇名 + 别号 + 字数
    var list = el("div", "toc-list");
    r.docs.forEach(function (d, i) {
      var a = el("a", "toc-row");
      a.href = "#/doc/" + d.id;
      a.dataset.id = d.id;
      a.innerHTML =
        '<span class="toc-no">' + pad2(i + 1) + "</span>" +
        '<span class="toc-main"><span class="toc-title">' + esc(d.title) + "</span>" +
        (d.epithet ? '<span class="toc-epi">' + esc(d.epithet) + "</span>" : "") + "</span>" +
        '<span class="toc-meta">' + fmtNum(d.chars) + " 字</span>" +
        '<span class="toc-go">阅读 →</span>';
      list.appendChild(a);
    });
    box.appendChild(list);

    var back = el("div", "home-foot");
    back.innerHTML = '<a href="#/g/' + gkey + '">← 回到「' + esc(g.name) + '」</a>';
    box.appendChild(back);

    var back = el("div", "home-foot");
    back.innerHTML = '<a href="#/g/' + gkey + '">← 回到「' + esc(g.name) + '」</a>';
    box.appendChild(back);

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  /* ---------------- 地区页 ---------------- */
  function renderRegion(key) {
    var r = regionByKey[key];
    if (!r) { renderNotFound("找不到这个地区"); return; }
    current = { view: "region", key: key };
    document.title = r.name + " · " + META.title;
    resetSearchBox();

    var box = el("div", "home fade-in");
    var head = el("div", "dept-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span>' +
      '<span>地区</span><span class="sep">/</span><span>' + esc(r.name) + "</span></div>" +
      '<div class="kicker">Region · ' + esc(r.name) + "</div>" +
      "<h1>" + esc(r.name) + "</h1>" +
      (r.desc ? '<p class="dept-desc">' + esc(r.desc) + "</p>" : "") +
      '<div class="doc-meta"><span>' + r.docs.length + " 篇</span>" +
      '<span class="dot">·</span><span>' + fmtNum(r.chars) + " 字</span>" +
      '<span class="dot">·</span><span>' + r.groups.map(function (g) {
        return esc(g.name) + " " + g.docs.length;
      }).join(" / ") + "</span></div>";
    box.appendChild(head);

    r.groups.forEach(function (g) {
      var sec = el("section", "dept-sec");
      var sh = el("div", "section-head");
      sh.innerHTML = "<h2>" + esc(g.name) + "</h2>" +
        "<span>" + g.docs.length + " 篇</span>" +
        '<a class="sec-more" href="#/g/' + g.key + '">看全部「' + esc(g.name) + '」→</a>';
      sec.appendChild(sh);
      var grid = el("div", "gaz-grid");
      g.docs.forEach(function (d) { grid.appendChild(cardFor(d, true)); });
      sec.appendChild(grid);
      box.appendChild(sec);
    });

    var back = el("div", "home-foot");
    back.innerHTML = '<a href="#/">← 回到全部地区</a>';
    box.appendChild(back);

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  /* ---------------- 地图 ---------------- */
  function sizeText(n) {
    if (!n) return "";
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
    return Math.max(1, Math.round(n / 1024)) + " KB";
  }

  function mapHref(m) { return encodeURI(m.orig); }

  // 在线版没有本地原图，退到 4200px 的大图；离线版直接给原文件
  function mapOpenHref(m) {
    if (location.protocol === "file:") return mapHref(m);
    return encodeURI(m.large || m.preview);
  }

  function mapCard(m, big) {
    var a = el("a", "map-card" + (big ? " big" : ""));
    a.href = "#/map/" + m.id;
    a.innerHTML =
      '<span class="map-thumb"><img loading="lazy" src="' + m.preview + '" alt="' + esc(m.name) + '"></span>' +
      '<span class="map-info"><b>' + esc(m.name) + "</b><span>" +
      m.w + " × " + m.h + " · " + sizeText(m.bytes) + "</span></span>";
    return a;
  }

  function renderMaps() {
    current = { view: "maps" };
    document.title = "地图 · " + META.title;
    resetSearchBox();

    var box = el("div", "home fade-in");
    var head = el("div", "dept-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span><span>地图</span></div>' +
      '<div class="kicker">地图</div>' +
      "<h1>地图</h1>" +
      '<p class="dept-desc">世界的全图与各处分幅，点开可放大细看。</p>' +
      '<div class="doc-meta"><span>' + MAPS.length + " 幅</span>" +
      '<span class="dot">·</span><span>点图看大图</span></div>';
    box.appendChild(head);

    var grid = el("div", "map-grid");
    MAPS.forEach(function (m, i) { grid.appendChild(mapCard(m, i === 0)); });
    box.appendChild(grid);

    var foot = el("div", "home-foot");
    foot.innerHTML = '<a href="#/">← 回到首页</a>';
    box.appendChild(foot);

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  function openMapLightbox(m) {
    var old = document.getElementById("map-lightbox");
    if (old) old.remove();
    var src = m.large || m.preview;
    var box = el("div", "map-lightbox");
    box.id = "map-lightbox";
    box.innerHTML =
      '<div class="lb-bar"><b>' + esc(m.name) + "</b>" +
      '<span class="lb-hint">点空白处或按 Esc 关闭 · Ctrl+滚轮缩放</span>' +
      '<a class="lb-orig" href="' + mapOpenHref(m) + '" target="_blank" rel="noopener">在新标签打开</a>' +
      '<button class="lb-close" type="button">关闭</button></div>' +
      '<div class="lb-canvas"><img alt="' + esc(m.name) + '" src="' + src + '"></div>';
    document.body.appendChild(box);

    var canvas = box.querySelector(".lb-canvas");
    var pic = box.querySelector("img");
    var scale = 1;

    // 单文件版没有 large 文件，加载失败就退回预览图
    pic.addEventListener("error", function () {
      if (pic.dataset.fallback) return;
      pic.dataset.fallback = "1";
      pic.src = m.preview;
    });

    function fit(width) {
      scale = width;
      pic.style.width = Math.round(width * 100) + "%";
    }

    canvas.addEventListener("wheel", function (ev) {
      if (!ev.ctrlKey) return;  // Ctrl+滚轮缩放，普通滚轮照常滚动
      ev.preventDefault();
      fit(Math.min(4, Math.max(0.4, scale * (ev.deltaY < 0 ? 1.15 : 0.87))));
    }, { passive: false });

    function close() {
      box.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(ev) { if (ev.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    box.querySelector(".lb-close").addEventListener("click", close);
    canvas.addEventListener("click", function (ev) {
      if (ev.target === canvas) close();
    });
    fit(1);
  }

  function renderMap(id) {
    var m = mapsById.get(id);
    if (!m) { renderNotFound("找不到这幅地图"); return; }
    current = { view: "map", id: id };
    var idx = MAPS.indexOf(m);
    document.title = m.name + " · " + META.title;
    resetSearchBox();

    var box = el("div", "home fade-in");
    var head = el("div", "dept-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span>' +
      '<a href="#/maps">地图</a><span class="sep">/</span><span>' + esc(m.name) + "</span></div>" +
      '<div class="kicker">地图</div>' +
      "<h1>" + esc(m.name) + "</h1>" +
      '<div class="doc-meta"><span>' + m.w + " × " + m.h + "</span>" +
      '<span class="dot">·</span><span>' + sizeText(m.bytes) + "</span>" +
      '<span class="dot">·</span><span>' + esc(m.file) + "</span></div>" +
      '<div class="doc-tools">' +
        '<button class="tool mid" id="map-zoom">放大查看</button>' +
        '<a class="tool mid" href="' + mapOpenHref(m) + '" target="_blank" rel="noopener">' +
          (location.protocol === "file:" ? "打开原图" : "看大图") + '</a>' +
        '<a class="tool mid" href="#/maps">全部地图</a>' +
      "</div>";
    box.appendChild(head);

    var stage = el("div", "map-stage");
    var img = el("img");
    img.src = m.preview;
    img.alt = m.name;
    img.className = "map-img";
    img.title = "点一下放大";
    img.addEventListener("click", function () { openMapLightbox(m); });
    stage.appendChild(img);
    box.appendChild(stage);

    var nav = el("div", "map-nav");
    var prev = idx > 0 ? MAPS[idx - 1] : null;
    var next = idx < MAPS.length - 1 ? MAPS[idx + 1] : null;
    nav.innerHTML =
      (prev ? '<a class="map-prev" href="#/map/' + prev.id + '">← ' + esc(prev.name) + "</a>" : "<span></span>") +
      (next ? '<a class="map-next" href="#/map/' + next.id + '">' + esc(next.name) + " →</a>" : "<span></span>");
    box.appendChild(nav);

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  /* ---------------- 文档页 ---------------- */
  function renderDoc(id, opts) {
    var d = docs.get(id);
    if (!d) { renderNotFound(); return; }
    current = { view: "doc", id: id };
    document.title = d.title + (d.epithet ? " · " + d.epithet : "") + " · " + META.title;
    lastQuery = (opts && opts.q) || "";

    var g = groupByKey[d.groupKey];
    var idx = g ? g.docs.indexOf(d) : -1;
    var prev = idx > 0 ? g.docs[idx - 1] : null;
    var next = idx >= 0 && idx < g.docs.length - 1 ? g.docs[idx + 1] : null;

    var article = el("article", "article fade-in");
    var head = el("header", "doc-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span>' +
      '<a href="#/g/' + esc(d.groupKey) + '">' + esc(d.groupName) + "</a><span class=\"sep\">/</span>" +
      (d.regionName ? '<a href="#/g/' + esc(d.groupKey) + "/" + esc(d.regionKey) + '">' + esc(d.regionName) + "</a><span class=\"sep\">/</span>" : "") +
      "<span>" + esc(d.title) + "</span></div>" +
      '<h1 class="doc-title" id="top">' + esc(d.title) + "</h1>" +
      (d.epithet ? '<p class="doc-epithet">' + esc(d.epithet) + '</p>' : "") +
      '<div class="doc-meta"><span>' + fmtNum(d.chars) + " 字</span>" +
      '<span class="dot">·</span><span>' + (d.blocks.length) + " 段</span>" +
      '<span class="dot">·</span><span>更新于 ' + esc(d.updated || "未知") + "</span>" +
      '<span class="dot">·</span><span class="file" title="' + esc(d.file) + '">' + esc(d.file) + "</span></div>" +
      '<div class="doc-tools">' +
        (prev ? '<a class="tool" href="#/doc/' + prev.id + '"><b>←</b><span>' + esc(prev.title) + "</span></a>" : '<span class="tool ghost">已是首篇</span>') +
        '<a class="tool mid" href="#/">返回目录</a>' +
        '<button class="tool mid" id="print-btn">打印 / 存 PDF</button>' +
        (next ? '<a class="tool" href="#/doc/' + next.id + '"><span>' + esc(next.title) + '</span><b>→</b></a>' : '<span class="tool ghost">已是末篇</span>') +
      "</div>";
    article.appendChild(head);

    var body = el("div", "body");
    body.appendChild(renderBlocks(d));
    article.appendChild(body);

    var foot = el("footer", "doc-foot");
    var pager = el("nav", "pager");
    if (prev) {
      var a1 = el("a", "prev");
      a1.href = "#/doc/" + prev.id;
      a1.innerHTML = '<span class="dir">← 上一篇</span><span class="t">' + esc(prev.title) + "</span>";
      pager.appendChild(a1);
    }
    if (next) {
      var a2 = el("a", "next");
      a2.href = "#/doc/" + next.id;
      a2.innerHTML = '<span class="dir">下一篇 →</span><span class="t">' + esc(next.title) + "</span>";
      pager.appendChild(a2);
    }
    if (pager.children.length) foot.appendChild(pager);
    article.appendChild(foot);

    if (navStack.length) {
      var label = hashLabel(navStack[navStack.length - 1]);
      var fb = el("div", "float-back");
      var fbBtn = el("button", "", "← 回到 " + clip(label, 10));
      fbBtn.type = "button";
      fbBtn.title = "回到 " + label;
      fbBtn.addEventListener("click", goBack);
      fb.appendChild(fbBtn);
      article.appendChild(fb);
    }

    view.replaceChildren(article);
    renderOutline(d);
    updateSidebarActive(d.id);
    remember(d.id);

    var pb = $("#print-btn");
    if (pb) pb.addEventListener("click", function () { window.print(); });
    bindBack(article);

    main.scrollTop = 0;
    if (opts) {
      if (opts.q) {
        requestAnimationFrame(function () {
          var first = $(".body mark.hl");
          if (first) first.scrollIntoView({ block: "center" });
        });
      } else if (opts.anchor) {
        requestAnimationFrame(function () {
          var t = document.getElementById("sec-" + opts.anchor);
          if (t) t.scrollIntoView({ block: "start" });
        });
      }
    }
    requestAnimationFrame(updateProgress);
  }

  function bindBack(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".back-tool"), function (b) {
      b.addEventListener("click", goBack);
    });
  }

  function renderNotFound(msg) {
    current = { view: "home" };
    view.innerHTML = '<div class="empty-state"><h2>' + esc(msg || "找不到这篇文献") +
      "</h2><p>它可能已经被重命名或删除，重新构建即可恢复。</p><p><a href=\"#/\">回到首页</a></p></div>";
  }

  function renderBlocks(d) {
    var frag = document.createDocumentFragment();
    var list = null;
    var leadDone = false;

    function closeList() { if (list) { frag.appendChild(list); list = null; } }

    d.blocks.forEach(function (b, i) {
      if (b.t !== "li") closeList();
      switch (b.t) {
        case "h": {
          var lvl = Math.min(4, Math.max(2, b.l || 2));
          var h = el("h" + lvl);
          h.id = "sec-" + i;
          h.appendChild(linkify(b.x || "", d.id));
          frag.appendChild(h);
          break;
        }
        case "p": {
          var p = el("p");
          p.id = "sec-" + i;
          var ptxt = b.x || "";
          p.appendChild(linkify(ptxt, d.id));
          if (!leadDone && !lastQuery && d.groupKey !== "army" && i <= 2 && ptxt.length > 40 && ptxt.indexOf("\n") < 0 &&
              /^[\u4e00-\u9fa5A-Za-z“「]/.test(ptxt)) {
            p.classList.add("lead");
            leadDone = true;
          }
          frag.appendChild(p);
          break;
        }
        case "meta": {
          var m = el("div", "meta-line");
          m.id = "sec-" + i;
          m.appendChild(linkify(b.x || "", d.id));
          frag.appendChild(m);
          break;
        }
        case "li": {
          if (!list) list = el("ul");
          String(b.x || "").split("\n").forEach(function (line) {
            if (!line.trim()) return;
            var li = el("li");
            li.appendChild(linkify(line, d.id));
            list.appendChild(li);
          });
          break;
        }
        case "chat": {
          var box = el("div", "chat");
          b.items.forEach(function (msg) {
            var row = el("div", "chat-msg");
            var av = el("div", "chat-avatar", (msg.w || "?").slice(0, 1));
            var bodyEl = el("div", "chat-body");
            var who = el("div", "chat-who");
            who.appendChild(el("span", null, msg.w || "佚名"));
            who.appendChild(el("time", null, msg.tm || ""));
            bodyEl.appendChild(who);
            var txt = el("div", "chat-text");
            txt.appendChild(linkify(msg.x || "", d.id));
            bodyEl.appendChild(txt);
            row.appendChild(av);
            row.appendChild(bodyEl);
            box.appendChild(row);
          });
          frag.appendChild(box);
          break;
        }
        case "img": {
          var fig = el("figure");
          var img = el("img");
          img.src = b.src;
          img.alt = b.alt || "";
          img.loading = "lazy";
          fig.appendChild(img);
          frag.appendChild(fig);
          break;
        }
        case "table": {
          var tb = el("table");
          b.rows.forEach(function (row, ri) {
            var tr = el("tr");
            row.forEach(function (cell) {
              var td = el(ri === 0 ? "th" : "td");
              td.appendChild(linkify(cell || "", d.id));
              tr.appendChild(td);
            });
            tb.appendChild(tr);
          });
          frag.appendChild(tb);
          break;
        }
        case "hr":
          frag.appendChild(el("hr"));
          break;
      }
    });
    closeList();
    if (lastQuery) highlightMarks(frag, lastQuery);
    return frag;
  }

  function highlightMarks(root, q) {
    var toks = fold(q).split(/\s+/).filter(Boolean);
    if (!toks.length) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = node.parentNode;
        if (!p || p.nodeName === "MARK" || p.nodeName === "A") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var text = node.nodeValue;
      var lower = text.toLowerCase();
      var hit = false;
      toks.forEach(function (t) { if (lower.indexOf(t) >= 0) hit = true; });
      if (!hit) return;
      var frag = document.createDocumentFragment();
      var last = 0;
      while (last < text.length) {
        var bestPos = -1, bestLen = 0;
        toks.forEach(function (t) {
          var p = lower.indexOf(t, last);
          if (p >= 0 && (bestPos < 0 || p < bestPos || (p === bestPos && t.length > bestLen))) {
            bestPos = p; bestLen = t.length;
          }
        });
        if (bestPos < 0) { frag.appendChild(document.createTextNode(text.slice(last))); break; }
        if (bestPos > last) frag.appendChild(document.createTextNode(text.slice(last, bestPos)));
        var mk = el("mark", "hl", text.slice(bestPos, bestPos + bestLen));
        frag.appendChild(mk);
        last = bestPos + bestLen;
      }
      node.parentNode.replaceChild(frag, node);
    });
  }

  /* ---------------- 文本互链 ---------------- */
  function linkify(text, curId) {
    var frag = document.createDocumentFragment();
    var re = buildAliasRe();
    if (!re || !text) { frag.appendChild(document.createTextNode(text || "")); return frag; }
    re.lastIndex = 0;
    var last = 0, m;
    while ((m = re.exec(text))) {
      var name = m[0];
      var id = aliasMap.get(name);
      if (!id || id === curId) continue;
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var a = el("a", "xref", name);
      a.href = "#/doc/" + id;
      frag.appendChild(a);
      last = m.index + name.length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  /* ---------------- 本篇导航 / 进度 ---------------- */
  var outlineDoc = null;
  function renderOutline(d) {
    outlineDoc = d;
    var box = $("#outline");
    var app = document.querySelector(".app");
    if (!d) {
      if (app) app.classList.add("no-outline");
      box.replaceChildren();
      return;
    }
    var items = [];
    if (d.headings.length) {
      d.headings.forEach(function (h) {
        if (h.l <= 4) items.push({ bi: h.bi, text: h.text, lvl: h.l });
      });
    } else {
      d.blocks.forEach(function (b, i) {
        if (b.t === "p" && (b.x || "").length > 24) {
          items.push({ bi: i, text: clip(b.x, 14), lvl: 3 });
        }
      });
    }
    items = items.slice(0, 40);
    if (!items.length) {
      if (app) app.classList.add("no-outline");
      box.replaceChildren();
      return;
    }
    if (app) app.classList.remove("no-outline");
    var inner = el("div", "outline-inner");
    inner.appendChild(el("h6", null, d.headings.length ? "本篇目录" : "段落导航"));
    items.forEach(function (h, k) {
      var a = el("a", "toc-link" + (h.lvl >= 4 ? " lv4" : h.lvl >= 3 ? " lv3" : ""), h.text);
      a.href = "#/doc/" + d.id + "?h=" + h.bi;
      a.dataset.bi = h.bi;
      if (!d.headings.length) a.title = "第 " + (k + 1) + " 段";
      inner.appendChild(a);
    });
    box.replaceChildren(inner);
  }

  function updateProgress() {
    var max = main.scrollHeight - main.clientHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, main.scrollTop / max)) : 0;
    setProgress(p);
    if (!outlineDoc) return;
    var links = $$("#outline .toc-link");
    if (!links.length) return;
    var top = main.scrollTop + 110;
    var active = links[0];
    links.forEach(function (a) {
      var t = document.getElementById("sec-" + a.dataset.bi);
      if (t && t.offsetTop <= top) active = a;
    });
    links.forEach(function (a) { a.classList.toggle("active", a === active); });
  }

  function setProgress(p) {
    var bar = $("#progress");
    if (bar) bar.style.width = (p * 100).toFixed(2) + "%";
  }

  /* ---------------- 侧栏 ---------------- */
  // 折叠状态：部类、部类下的地区各记一层，默认收起
  var openDepts = new Set(store("wd-gaz-open-d") || []);
  var openRegions = new Set(store("wd-gaz-open-r") || []);
  var openGroups = new Set(store("wd-gaz-open") || []);
  function saveOpenDepts() { store("wd-gaz-open-d", Array.from(openDepts)); }
  function saveOpenRegions() { store("wd-gaz-open-r", Array.from(openRegions)); }
  function saveOpenGroups() { store("wd-gaz-open", Array.from(openGroups)); }
  function toggleDept(key) {
    if (openDepts.has(key)) openDepts.delete(key);
    else openDepts.add(key);
    saveOpenDepts();
    renderSidebar($("#tree-filter").value);
  }
  function toggleRegion(key) {
    if (openRegions.has(key)) openRegions.delete(key);
    else openRegions.add(key);
    saveOpenRegions();
    renderSidebar($("#tree-filter").value);
  }
  function toggleGroup(key) {
    if (openGroups.has(key)) openGroups.delete(key);
    else openGroups.add(key);
    saveOpenGroups();
    renderSidebar($("#tree-filter").value);
  }
  var CHEV_SVG = '<svg class="chev2" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">' +
    '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function treeHit(d, f, gname, rname) {
    return (d.key + " " + fold((d.aliases || []).join(" ")) + " " + fold(gname || "") + " " + fold(rname || "")).indexOf(f) >= 0;
  }

  function idxLink(d) {
    var a = el("a", "idx-link");
    a.href = "#/doc/" + d.id;
    a.dataset.id = d.id;
    a.title = d.title + (d.epithet ? " —— " + d.epithet : "");
    a.innerHTML = '<span class="idx-no">' + pad2(d.rgno || d.dno || d.gno) + "</span>" +
      '<span class="idx-text"><span class="idx-name">' + esc(d.title) + "</span>" +
      (d.epithet ? '<span class="idx-epi">' + esc(d.epithet) + "</span>" : "") + "</span>";
    if (current.view === "doc" && current.id === d.id) a.classList.add("active");
    return a;
  }

  function foldableHead(cls, key, name, count, expanded, onToggle) {
    var head = el("div", cls + " tree-head" + (expanded ? " open" : ""));
    head.dataset.key = key;
    head.setAttribute("role", "button");
    head.setAttribute("tabindex", "0");
    head.setAttribute("aria-expanded", expanded ? "true" : "false");
    head.innerHTML = CHEV_SVG + "<span>" + esc(name) + "</span><b>" + count + "</b>";
    head.addEventListener("click", onToggle);
    head.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); }
    });
    return head;
  }

  function renderSidebar(filter) {
    var f = fold(filter || "");
    var tree = $("#tree");
    var frag = document.createDocumentFragment();
    var total = 0;

    if (MAPS.length && !f) {
      var nav = el("a", "nav-map");
      nav.href = "#/maps";
      nav.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
        '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" fill="none" stroke="currentColor" ' +
        'stroke-width="1.6" stroke-linejoin="round"/></svg><span>地图</span><b>' + MAPS.length + "</b>";
      frag.appendChild(nav);
    }

    depts.forEach(function (dp) {
      var hitD = f ? dp.docs.filter(function (d) { return treeHit(d, f, dp.name, d.regionName); }) : dp.docs;
      if (!hitD.length) return;
      total += hitD.length;

      // 筛选时强制展开，方便直接看到结果
      var dOpen = f ? true : openDepts.has(dp.key);
      frag.appendChild(foldableHead("dept-head", dp.key, dp.name, hitD.length, dOpen, function () {
        toggleDept(dp.key);
      }));

      var dbox = el("div", "dp-body");
      if (!dOpen) dbox.hidden = true;

      if (!dp.split) {
        // 不分地区的部类：篇目直接挂在部类下面
        var flatList = el("div", "idx-list");
        hitD.forEach(function (d) { flatList.appendChild(idxLink(d)); });
        dbox.appendChild(flatList);
        frag.appendChild(dbox);
        return;
      }

      dp.regions.forEach(function (r) {
        var hit = f ? r.docs.filter(function (d) { return treeHit(d, f, dp.name, r.name); }) : r.docs;
        if (!hit.length) return;
        var subKey = dp.key + "/" + r.key;
        var rOpen = f ? true : openRegions.has(subKey);
        dbox.appendChild(foldableHead("region-head", subKey, r.name, hit.length, rOpen, function () {
          toggleRegion(subKey);
        }));
        var list = el("div", "idx-list rg-list");
        if (!rOpen) list.hidden = true;
        hit.forEach(function (d) { list.appendChild(idxLink(d)); });
        dbox.appendChild(list);
      });

      frag.appendChild(dbox);
    });

    if (!total) frag.appendChild(el("div", "sr-empty", "没有匹配的篇目"));
    tree.replaceChildren(frag);
  }
  // 把目标条目所在的所有折叠层都掀开
  function revealInTree(node) {
    var p = node.parentElement;
    while (p && p.id !== "tree") {
      if (p.hidden) {
        p.hidden = false;
        var h = p.previousElementSibling;
        if (h && h.classList.contains("dept-head")) {
          h.classList.add("open");
          h.setAttribute("aria-expanded", "true");
          if (h.dataset.key) openDepts.add(h.dataset.key);
        } else if (h && h.classList.contains("region-head")) {
          h.classList.add("open");
          h.setAttribute("aria-expanded", "true");
          if (h.dataset.key) openRegions.add(h.dataset.key);
        } else if (h && h.classList.contains("sub-head")) {
          h.classList.add("open");
          h.setAttribute("aria-expanded", "true");
          if (h.dataset.key) openGroups.add(h.dataset.key);
        }
      }
      p = p.parentElement;
    }
    saveOpenDepts();
    saveOpenRegions();
    saveOpenGroups();
  }

  function updateSidebarActive(id) {
    // 正在看某个部类 / 部类下的地区时，把对应层自动展开
    if (current.view === "group" || current.view === "deptregion") {
      var parts = String(current.key).split("/");
      var changed = false;
      if (!openDepts.has(parts[0])) { openDepts.add(parts[0]); saveOpenDepts(); changed = true; }
      if (parts[1] && !openRegions.has(current.key)) { openRegions.add(current.key); saveOpenRegions(); changed = true; }
      if (changed) renderSidebar($("#tree-filter").value);
    }
    var active = null;
    $$(".idx-link").forEach(function (a) {
      var on = a.dataset.id === id;
      a.classList.toggle("active", on);
      if (on) active = a;
    });
    $$(".dept-head").forEach(function (h) {
      var on = false;
      if (current.view === "group") on = h.dataset.key === current.key;
      else if (current.view === "deptregion") on = String(current.key).indexOf(h.dataset.key + "/") === 0;
      else if (current.view === "doc") {
        var d0 = docs.get(current.id);
        if (d0) on = h.dataset.key === d0.groupKey;
      }
      h.classList.toggle("on", on);
    });
    $$(".region-head").forEach(function (h) {
      var on = false;
      if (current.view === "deptregion") on = h.dataset.key === current.key;
      else if (current.view === "doc") {
        var d1 = docs.get(current.id);
        if (d1) on = h.dataset.key === d1.groupKey + "/" + d1.regionKey;
      }
      h.classList.toggle("on", on);
    });
    $$(".nav-map").forEach(function (a) {
      a.classList.toggle("active", current.view === "maps" || current.view === "map");
    });
    if (active) {
      revealInTree(active);
      requestAnimationFrame(function () { active.scrollIntoView({ block: "nearest" }); });
    }
  }

  /* ---------------- 搜索面板 ---------------- */
  var panel = $("#search-panel");
  var input = $("#search-input");
  var panelResults = $("#panel-results");
  var panelHead = $("#panel-head");
  var activeIdx = -1;
  var panelItems = [];

  function focusSearch() {
    input.focus();
    input.select();
  }

  function snippetFor(d, toks) {
    return bestSnippet(d, toks) || esc(clip(d.summary || "", 88));
  }

  function openSearchPanel(q) {
    var results = search(q);
    panelItems = results.slice(0, 8);
    activeIdx = panelItems.length ? 0 : -1;
    panelHead.textContent = results.length
      ? "找到 " + results.length + " 篇 · " + (results.length > 8 ? "仅显示前 8 条，回车查看全部" : "回车打开")
      : "没有找到相关内容";
    panelResults.replaceChildren();

    if (!results.length) {
      panelResults.appendChild(el("div", "sr-empty", "试试更短的关键词，或换一个说法"));
    } else {
      var toks = fold(q).split(/\s+/).filter(Boolean);
      panelItems.forEach(function (r, i) {
        var a = el("a", "sr-item" + (i === activeIdx ? " active" : ""));
        a.href = "#/doc/" + r.doc.id + "?q=" + encodeURIComponent(q);
        a.innerHTML =
          '<div class="sr-top"><span class="sr-title">' + esc(r.doc.title) + "</span>" +
          (r.doc.epithet ? '<span class="sr-epi">' + esc(r.doc.epithet) + "</span>" : "") +
          '<span class="sr-group">' + esc(r.doc.regionName || "") +
            (r.doc.regionName ? " · " : "") + esc(r.doc.groupName) + "</span></div>" +
          '<div class="sr-snip">' + snippetFor(r.doc, toks) + "</div>";
        a.addEventListener("mouseenter", function () { setActive(i); });
        panelResults.appendChild(a);
      });
    }
    panel.hidden = false;
    $("#search-clear").hidden = !q;
  }

  function closeSearchPanel() {
    panel.hidden = true;
    activeIdx = -1;
    panelItems = [];
  }

  function setActive(i) {
    activeIdx = i;
    $$(".sr-item", panelResults).forEach(function (n, k) { n.classList.toggle("active", k === i); });
    var cur = panelResults.children[i];
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }

  function submitSearch(q) {
    if (!q.trim()) return;
    go("#/q/" + encodeURIComponent(q.trim()));
  }

  function renderSearchPage(q, regionKey) {
    current = { view: "search", q: q };
    document.title = "搜索：" + q + " · " + META.title;
    var inp = $("#search-input");
    if (inp) { inp.value = q; $("#search-clear").hidden = !q; }
    var all = search(q);
    var picked = regionByKey[regionKey] ? regionByKey[regionKey] : null;
    var results = picked ? all.filter(function (r) { return r.doc.regionKey === picked.key; }) : all;
    var toks = fold(q).split(/\s+/).filter(Boolean);

    var box = el("div", "search-page fade-in");
    var head = el("div", "sp-head");
    head.innerHTML =
      '<div class="crumbs"><a href="#/">' + esc(META.title) + '</a><span class="sep">/</span><span>搜索</span></div>' +
      "<h1>“" + esc(q) + "”</h1><p>共命中 " + results.length + " 篇文献" +
      (picked ? "（限定在 " + esc(picked.name) + "）" : "") + "</p>";
    box.appendChild(head);

    if (all.length && regions.length) {
      var counts = {};
      all.forEach(function (r) {
        counts[r.doc.regionKey] = (counts[r.doc.regionKey] || 0) + 1;
      });
      var bar = el("div", "sp-filter");
      var base = "#/q/" + encodeURIComponent(q);
      var allChip = el("a", "sp-chip" + (picked ? "" : " on"));
      allChip.href = base;
      allChip.innerHTML = "全部 <b>" + all.length + "</b>";
      bar.appendChild(allChip);
      regions.forEach(function (r) {
        var n = counts[r.key] || 0;
        if (!n) return;
        var a = el("a", "sp-chip" + (picked && picked.key === r.key ? " on" : ""));
        a.href = base + "?r=" + encodeURIComponent(r.key);
        a.innerHTML = esc(r.name) + " <b>" + n + "</b>";
        bar.appendChild(a);
      });
      box.appendChild(bar);
    }

    if (!results.length) {
      var empty = el("div", "sp-empty");
      empty.innerHTML = "<p>没有找到相关内容。</p><p>试试更短的关键词，例如只搜两个字。</p>";
      box.appendChild(empty);
    } else {
      var list = el("div", "sp-list");
      results.forEach(function (r) {
        var a = el("a", "sp-item");
        a.href = "#/doc/" + r.doc.id + "?q=" + encodeURIComponent(q);
        a.innerHTML =
          '<div class="sp-top"><span class="sp-no">' + pad2(r.doc.gno) + "</span>" +
          '<span class="sp-title">' + esc(r.doc.title) + "</span>" +
          (r.doc.epithet ? '<span class="sp-epi">' + esc(r.doc.epithet) + "</span>" : "") +
          '<span class="sp-gname">' + esc(r.doc.regionName || "") +
            (r.doc.regionName ? " · " : "") + esc(r.doc.groupName) + "</span>" +
          '<span class="sp-group">' + fmtNum(r.doc.chars) + " 字</span></div>" +
          '<div class="sp-snip">' + snippetFor(r.doc, toks) + "</div>";
        list.appendChild(a);
      });
      box.appendChild(list);
    }

    view.replaceChildren(box);
    renderOutline(null);
    setProgress(0);
    main.scrollTop = 0;
    updateSidebarActive(null);
  }

  /* ---------------- 最近阅读 ---------------- */
  function remember(id) {
    var list = store("wd-gaz-recent") || [];
    list = list.filter(function (x) { return x !== id; });
    list.unshift(id);
    store("wd-gaz-recent", list.slice(0, 12));
  }

  /* ---------------- 事件 ---------------- */
  function closeNav() {
    document.body.classList.remove("nav-open");
    $("#scrim").hidden = true;
  }

  function openDocByOffset(delta) {
    if (current.view !== "doc") return;
    var d = docs.get(current.id);
    if (!d) return;
    var g = groupByKey[d.groupKey];
    var idx = g ? g.docs.indexOf(d) : -1;
    if (idx < 0) return;
    var target = g.docs[idx + delta];
    if (target) go("#/doc/" + target.id);
  }

  input.addEventListener("input", debounce(function () {
    var q = input.value.trim();
    if (!q) { closeSearchPanel(); return; }
    openSearchPanel(q);
  }, 110));

  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (panel.hidden) { openSearchPanel(input.value.trim()); return; }
      setActive(Math.min(panelItems.length - 1, activeIdx + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(0, activeIdx - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!panel.hidden && activeIdx >= 0 && panelItems[activeIdx]) {
        location.hash = "#/doc/" + panelItems[activeIdx].doc.id + "?q=" + encodeURIComponent(input.value.trim());
        input.blur();
        closeSearchPanel();
      } else {
        submitSearch(input.value);
        closeSearchPanel();
      }
    } else if (e.key === "Escape") {
      closeSearchPanel();
      input.blur();
    }
  });

  document.addEventListener("click", function (e) {
    if (!e.target.closest(".search-wrap")) closeSearchPanel();
    if (!e.target.closest(".pop-wrap")) $("#text-pop").hidden = true;
    if (e.target.closest(".idx-link, .sp-item, .sr-item, .pager a, .recent-item, .gaz-card, .chip-doc")) closeNav();
  });

  $("#search-clear").addEventListener("click", function () {
    input.value = "";
    closeSearchPanel();
    input.focus();
  });

  document.addEventListener("keydown", function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      focusSearch();
    } else if (e.key === "/" && !typing) {
      e.preventDefault();
      focusSearch();
    } else if (!typing && e.key === "ArrowLeft") {
      openDocByOffset(-1);
    } else if (!typing && e.key === "ArrowRight") {
      openDocByOffset(1);
    } else if (e.key === "Escape") {
      closeSearchPanel();
      $("#text-pop").hidden = true;
      closeNav();
    }
  });

  $("#menu-btn").addEventListener("click", function () {
    var open = document.body.classList.toggle("nav-open");
    $("#scrim").hidden = !open;
  });
  $("#scrim").addEventListener("click", closeNav);

  $("#theme-btn").addEventListener("click", function () {
    // auto → 切到与当前系统相反的固定主题；之后在深/浅之间来回
    settings.theme = resolvedTheme() === "dark" ? "light" : "dark";
    applySettings();
  });

  $("#text-btn").addEventListener("click", function (e) {
    e.stopPropagation();
    var pop = $("#text-pop");
    pop.hidden = !pop.hidden;
  });

  $$("#text-pop [data-size]").forEach(function (b) {
    b.addEventListener("click", function () { settings.size = +b.dataset.size; applySettings(); });
  });
  $$("#text-pop [data-font]").forEach(function (b) {
    b.addEventListener("click", function () { settings.font = b.dataset.font; applySettings(); });
  });
  $$("#text-pop [data-width]").forEach(function (b) {
    b.addEventListener("click", function () { settings.width = +b.dataset.width; applySettings(); });
  });

  $("#random-btn").addEventListener("click", function () {
    var pick = order[Math.floor(Math.random() * order.length)];
    if (pick) go("#/doc/" + pick.id);
  });

  $("#tree-filter").addEventListener("input", debounce(function () {
    renderSidebar($("#tree-filter").value);
  }, 120));

  main.addEventListener("scroll", function () {
    if (main._ticking) return;
    main._ticking = true;
    requestAnimationFrame(function () {
      main._ticking = false;
      updateProgress();
    });
  });

  /* ---------------- 启动 ---------------- */
  applySettings();
  $("#side-foot").innerHTML =
    "<span>" + LIB.stats.docs + " 篇 · " + (LIB.stats.chars / 10000).toFixed(1) + " 万字</span><br>" +
    '<span>建于 ' + esc(LIB.generated) + "</span>";
  renderSidebar("");
  route();
  window.addEventListener("hashchange", route);
})();
