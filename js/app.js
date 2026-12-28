/* 画面（ホーム・問題・結果・チェックモード） */
(function () {
  "use strict";
  const E = window.GeoEngine;
  const APP_NAME = "東京タクシー地理ドリル";
  const REPORT_X_ACCOUNT = "@NgskT3";
  const DAILY_COUNT = 10;
  const course = window.GEO_COURSES[0];
  const allQuestions = E.buildQuestions(course);
  const qById = {};
  allQuestions.forEach((q) => (qById[q.id] = q));
  let store = E.load(course.id);
  const app = document.getElementById("app");
  /* チェックモードは手元のパソコン（localhost）でだけ開ける */
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const isCheck = isLocal && new URLSearchParams(location.search).has("check");

  let geo = null; /* 地図は1つを使い回す */
  let mapHost = null;
  let session = null;

  /* ---------- 小物 ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function h(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function ruby(text, reading) { return reading ? "<ruby>" + esc(text) + "<rt>" + esc(reading) + "</rt></ruby>" : esc(text); }
  function persist() { return E.save(course.id, store); }
  function setWide(on) { app.classList.toggle("is-wide", !!on); }
  function scrollTop() { window.scrollTo({ top: 0 }); }

  function ensureMap() {
    if (!mapHost) {
      mapHost = document.createElement("div");
      mapHost.className = "map";
      mapHost.setAttribute("role", "region");
      mapHost.setAttribute("aria-label", "地図");
    }
    return mapHost;
  }
  function mountMap(slot) {
    slot.appendChild(ensureMap());
    if (!geo) geo = new window.GeoMap(mapHost);
    else geo.resize();
  }

  /* ---------- ホーム画面への追加 ---------- */
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(navigator.userAgent);
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let installEvent = null; /* Android・パソコンの Chrome / Edge は、ボタンから追加できる */
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; refreshInstall(); });
  window.addEventListener("appinstalled", () => { installEvent = null; refreshInstall(); });
  /* 空き容量が足りないときに記録が自動で消されにくくなるよう、ブラウザに頼む（Firefox は確認画面が出るので頼まない） */
  if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(() => {});

  if (REPORT_X_ACCOUNT) {
    const r = document.getElementById("report-link");
    r.hidden = false;
    r.innerHTML = '間違いを見つけたら X の <a href="https://x.com/' + esc(REPORT_X_ACCOUNT.replace(/^@/, "")) + '" target="_blank" rel="noopener">' + esc(REPORT_X_ACCOUNT) + "</a> までお知らせください。";
  }

  /* ================= ホーム ================= */
  const homeState = { type: "all", pool: "random" };

  function renderHome() {
    session = null;
    setWide(false);
    app.innerHTML = "";
    const today = E.todayJST();
    const done = store.daily.history[today];
    const streak = E.currentStreak(store);
    const totals = E.dailyTotals(store);
    const weakCount = allQuestions.filter((q) => E.isWeak(store, q.id)).length;

    app.appendChild(h(
      '<section class="card"><div class="course-head">' +
      '<div class="course-sign">' + esc(course.title) + "<small>" + esc(course.subtitle) + "</small></div>" +
      '<div class="muted small">全' + allQuestions.length + "問<br>交差点・幹線道路・施設を地図で覚える</div>" +
      "</div></section>"
    ));

    const daily = h(
      '<section class="card"><div class="daily-top"><h2>今日の' + DAILY_COUNT + "問</h2>" +
      '<span class="small muted">' + today.replace(/-/g, "/") + (streak ? '　<span class="streak">連続 ' + streak + "日</span>" : "") + "</span></div>" +
      '<p class="lead">毎日みんな同じ問題です。結果は X や LINE でシェアできます。</p>' +
      (totals.days ? '<p class="totals"><span>通算 <strong>' + totals.days + "</strong>日</span><span>最長連続 <strong>" + totals.best + "</strong>日</span></p>" : "") +
      (done
        ? '<p>今日の結果：<strong>' + done.score + " / " + done.total + '問正解</strong></p><div class="btn-row"><button class="btn" data-act="daily-share">結果をシェア</button><button class="btn" data-act="daily-again">もう一度解く（記録されません）</button></div>'
        : '<button class="btn btn-primary btn-block" data-act="daily">今日の' + DAILY_COUNT + "問をはじめる</button>") +
      "</section>"
    );
    app.appendChild(daily);

    const practice = h(
      '<section class="card"><h2>練習</h2><p class="lead">好きなだけ解けます。やめたいときは「終える」を押してください。</p>' +
      '<p class="field-label">分野</p><div class="chips" data-group="type">' +
      chip("type", "all", "すべて") + chip("type", "intersection", "交差点") + chip("type", "road", "幹線道路") + chip("type", "facility", "施設") + "</div>" +
      '<p class="field-label">出し方</p><div class="chips" data-group="pool">' +
      chip("pool", "random", "ランダム") + chip("pool", "weak", "苦手だけ（" + weakCount + "問）") + "</div>" +
      '<p class="field-label">答え方</p><div class="chips" data-group="answerMode">' +
      chip("answerMode", "choice", "4択") + chip("answerMode", "input", "文字で入力") + "</div>" +
      '<p class="input-error" data-role="practice-error" hidden></p>' +
      '<button class="btn btn-primary btn-block" data-act="practice">練習をはじめる</button></section>'
    );
    app.appendChild(practice);

    app.appendChild(renderStats());
    app.appendChild(renderRecords());
    refreshInstall();

    app.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => {
      const g = c.dataset.group, v = c.dataset.value;
      if (g === "answerMode") { store.settings.answerMode = v; persist(); } else homeState[g] = v;
      c.parentElement.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      const err = app.querySelector('[data-role="practice-error"]'); err.hidden = true;
    }));
    app.querySelector('[data-act="practice"]').addEventListener("click", () => {
      const pool = practicePool();
      if (!pool.length) {
        const err = app.querySelector('[data-role="practice-error"]');
        err.textContent = homeState.pool === "weak" ? "苦手な問題はまだありません。まずはランダムで解いてみましょう。" : "この条件の問題はまだありません。";
        err.hidden = false;
        return;
      }
      startSession({ mode: "practice", label: "練習", pool: pool, infinite: true });
    });
    const d = app.querySelector('[data-act="daily"]');
    if (d) d.addEventListener("click", () => startDaily(true));
    const da = app.querySelector('[data-act="daily-again"]');
    if (da) da.addEventListener("click", () => startDaily(false));
    const ds = app.querySelector('[data-act="daily-share"]');
    if (ds) ds.addEventListener("click", () => {
      const r = store.daily.history[today];
      renderResult({ mode: "daily", label: "今日の" + DAILY_COUNT + "問", results: null, summary: r, date: today });
    });
  }

  function chip(group, value, label) {
    const cur = group === "answerMode" ? store.settings.answerMode : homeState[group];
    return '<button type="button" class="chip" data-group="' + group + '" data-value="' + value + '" aria-pressed="' + (cur === value) + '">' + esc(label) + "</button>";
  }

  function practicePool() {
    return allQuestions.filter((q) =>
      (homeState.type === "all" || q.type === homeState.type) &&
      (homeState.pool !== "weak" || E.isWeak(store, q.id)));
  }

  function renderStats() {
    const rows = ["intersection", "road", "facility"].map((t) => {
      let c = 0, w = 0;
      allQuestions.filter((q) => q.type === t).forEach((q) => { const s = store.stats[q.id]; if (s) { c += s.c; w += s.w; } });
      const n = c + w, pct = n ? Math.round((c / n) * 100) : 0;
      return '<div class="stat-row"><span>' + E.TYPE_LABEL[t] + '</span><div class="bar"><span style="width:' + pct + '%"></span></div><span class="stat-num">' + (n ? pct + "%" : "—") + "</span></div>";
    }).join("");
    return h('<section class="card"><h2>分野別の正答率</h2><p class="lead">これまでに解いた全部の回答から計算しています（この端末のブラウザに保存）。</p>' + rows + "</section>");
  }

  /* ================= 出題 ================= */
  function startDaily(counts) {
    const date = E.todayJST();
    const rand = E.rng(E.hashStr(course.id + ":" + date));
    const pool = E.shuffle(allQuestions, rand).slice(0, DAILY_COUNT);
    startSession({ mode: "daily", label: "今日の" + DAILY_COUNT + "問", pool: pool, infinite: false, counts: counts, date: date });
  }

  function startSession(opts) {
    session = {
      mode: opts.mode, label: opts.label, infinite: opts.infinite, counts: opts.counts !== false, date: opts.date,
      basePool: opts.pool, queue: opts.infinite ? E.shuffle(opts.pool) : opts.pool.slice(),
      idx: 0, results: []
    };
    renderQuestion();
  }

  function nextQuestion() {
    session.idx++;
    if (!session.infinite && session.idx >= session.queue.length) return finishSession();
    if (session.infinite && session.idx >= session.queue.length) {
      let more = E.shuffle(session.basePool);
      if (more.length > 1 && more[0].id === session.queue[session.queue.length - 1].id) more.push(more.shift());
      session.queue = session.queue.concat(more);
    }
    renderQuestion();
  }

  function renderQuestion() {
    const q = session.queue[session.idx];
    const answerMode = q.inputable && store.settings.answerMode === "input" && session.mode !== "daily" ? "input" : "choice";
    setWide(true);
    app.innerHTML = "";
    scrollTop();
    const correctSoFar = session.results.filter((r) => r.ok).length;
    const progressText = session.infinite
      ? (session.idx + 1) + "問目（正解 " + correctSoFar + "）"
      : (session.idx + 1) + " / " + session.queue.length;
    const pct = session.infinite ? 0 : (session.idx / session.queue.length) * 100;

    const view = h(
      "<section>" +
      '<div class="quiz-bar"><span><strong>' + esc(session.label) + "</strong>　" + progressText + "</span>" +
      '<button class="btn" data-act="quit">' + (session.infinite ? "終える" : "中断") + "</button></div>" +
      (session.infinite ? "" : '<div class="progress"><span style="width:' + pct + '%"></span></div>') +
      '<div class="quiz-layout"><div data-slot="map"></div><div>' +
      '<span class="q-tag">' + E.TYPE_LABEL[q.type] + "</span>" +
      '<p class="q-text">' + esc(q.prompt) + "</p>" +
      '<div data-slot="hint"></div><div data-slot="answer"></div><div data-slot="feedback"></div>' +
      "</div></div></section>"
    );
    app.appendChild(view);
    mountMap(view.querySelector('[data-slot="map"]'));
    view.querySelector('[data-act="quit"]').addEventListener("click", () => {
      if (session.results.length && session.infinite) finishSession();
      else if (session.results.length && confirm("ここで中断しますか？（今日の" + DAILY_COUNT + "問は最初からやり直しになります）")) renderHome();
      else if (!session.results.length) renderHome();
    });

    drawQuestionMap(q, false);

    const slot = view.querySelector('[data-slot="answer"]');
    let answered = false;
    let hintUsed = false;
    const onAnswer = (given, ok) => {
      if (answered) return;
      answered = true;
      const hintSlot = view.querySelector('[data-slot="hint"]');
      if (hintSlot && !hintUsed) hintSlot.innerHTML = "";
      session.results.push({ id: q.id, ok: ok, given: given, hint: hintUsed });
      if (session.counts) { E.record(store, q.id, ok, hintUsed); persist(); }
      revealAnswer(q, given, ok, view, hintUsed);
    };
    const hintText = hintFor(q);
    if (hintText) {
      const hs = view.querySelector('[data-slot="hint"]');
      const hb = h('<button class="btn btn-hint" type="button">ヒントを見る</button>');
      hb.addEventListener("click", () => {
        hintUsed = true;
        hs.innerHTML = "";
        hs.appendChild(h('<p class="hint-box"><span class="hint-label">ヒント</span>' + esc(hintText) + "</p>"));
      });
      hs.appendChild(hb);
    }

    if (q.format === "name2pin") {
      const grid = h('<div class="choices"></div>');
      q._order = E.shuffle(q.pins);
      q._order.forEach((p, i) => {
        const b = h('<button class="choice is-pin" type="button"><span class="num">' + (i + 1) + "</span>この場所</button>");
        b.addEventListener("click", () => onAnswer(p.name, p.name === q.answer));
        grid.appendChild(b);
      });
      slot.appendChild(grid);
      slot.appendChild(h('<p class="input-hint">地図の番号を押しても答えられます。</p>'));
      drawPins(q, null, (p) => onAnswer(p.name, p.name === q.answer));
    } else if (answerMode === "input") {
      const form = h('<form class="input-form" novalidate><div class="input-row"><input type="text" autocomplete="off" enterkeyhint="done" aria-label="答えを入力" placeholder="' + esc(q.type === "facility" && q.format === "facility2ward" ? "例：港区" : q.format === "facility2station" ? "例：新宿駅" : q.type === "road" ? "例：外堀通り" : "例：赤坂見附") + '"><button class="btn btn-primary" type="submit">答える</button></div>' +
        '<p class="input-error" hidden></p><p class="input-hint">ひらがなでもOK。「交差点」は付けても付けなくても大丈夫です。</p></form>');
      const input = form.querySelector("input"), err = form.querySelector(".input-error");
      input.addEventListener("input", () => { err.hidden = true; });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!input.value.trim()) { err.textContent = "答えを入力してください。"; err.hidden = false; return; }
        input.disabled = true;
        form.querySelector("button").disabled = true;
        giveUp.remove();
        onAnswer(input.value.trim(), E.isCorrectInput(input.value, q));
      });
      const giveUp = h('<button class="btn" type="button" style="margin-top:8px">わからない（答えを見る）</button>');
      giveUp.addEventListener("click", () => { input.disabled = true; form.querySelector("button").disabled = true; giveUp.remove(); onAnswer("", false); });
      slot.appendChild(form);
      slot.appendChild(giveUp);
      setTimeout(() => input.focus({ preventScroll: true }), 50);
    } else {
      const grid = h('<div class="choices"></div>');
      E.shuffle(q.choices).forEach((c, i) => {
        const b = h('<button class="choice" type="button"><span class="num">' + (i + 1) + "</span>" + esc(c) + "</button>");
        b.dataset.value = c;
        b.addEventListener("click", () => onAnswer(c, c === q.answer));
        grid.appendChild(b);
      });
      slot.appendChild(grid);
    }
  }

  /* 交差点の問題のヒント：「六本木通りと外苑東通りの交差点」 */
  function hintFor(q) {
    if (q.type === "intersection" && q.entity.roads && q.entity.roads.length) {
      return q.entity.roads.join("と") + "の交差点";
    }
    return "";
  }

  /* 表示範囲の余白：目印の名前は点の右側に出るので右を広めに、左下の全体地図に隠れないよう下も広めにとる */
  function labelPad(noMini) {
    const w = mapHost ? mapHost.clientWidth : 600, hgt = mapHost ? mapHost.clientHeight : 400;
    const mini = !noMini && mapHost && mapHost.querySelector(".minimap");
    const mw = mini ? mini.offsetWidth + 16 : 0, mh = mini ? mini.offsetHeight + 16 : 0;
    const base = { top: 40, left: 40, right: Math.min(140, Math.round(w * 0.26)), bottom: 40 };
    /* 全体地図は左下にあるので、左か下のどちらかを空ける。地図が広く使える方を選ぶ */
    const areaLeft = (w - Math.max(base.left, mw) - base.right) * (hgt - base.top - base.bottom);
    const areaBottom = (w - base.left - base.right) * (hgt - base.top - Math.max(base.bottom, mh));
    if (areaLeft >= areaBottom) base.left = Math.max(base.left, mw); else base.bottom = Math.max(base.bottom, mh);
    return base;
  }

  function drawQuestionMap(q, revealed) {
    geo.clear();
    geo.setLabels(revealed);
    const ent = q.entity;
    const ctx = ent.context || [];
    const ctxPts = ctx.map((c) => [c.lat, c.lng]);
    if (q.type === "intersection" && q.format === "pin2name") {
      geo.addContext(ctx);
      geo.addIntersection(ent, revealed ? {} : { blank: true, label: "？" });
      geo.fit([[ent.lat, ent.lng]].concat(ctxPts), { padding: labelPad(), maxZoom: 15.3 });
    } else if (q.format === "name2pin") {
      geo.addContext(ctx);
      geo.fit(q.pins.map((p) => [p.lat, p.lng]), { padding: labelPad(), maxZoom: 16 });
    } else if (q.format === "road2name_full") {
      const fctx = ent.full.context || [];
      geo.addContext(fctx);
      geo.addRoadFull(ent, revealed);
      const pts = [];
      ent.full.lines.forEach((l) => l.forEach((p) => pts.push(p)));
      geo.fit(pts.concat(fctx.map((c) => [c.lat, c.lng])), { padding: labelPad(), widePadding: labelPad(true), maxZoom: 14 });
    } else if (q.type === "road") {
      geo.addContext(ctx);
      geo.addRoad(ent, revealed);
      geo.fit(ent.path.concat(ctxPts), { padding: labelPad(), maxZoom: 15.5 });
    } else if (q.type === "facility") {
      geo.addFacility(ent, true);
      geo.fit([[ent.lat, ent.lng]], { zoom: q.format === "facility2ward" ? 13.8 : 15.5 });
    }
  }

  function drawPins(q, given, onPick) {
    const order = q._order || q.pins;
    order.forEach((p, i) => {
      if (given == null) {
        geo.addIntersection(p, { blank: true, label: String(i + 1), onClick: () => onPick(p) });
      } else {
        const state = p.name === q.answer ? "correct" : p.name === given ? "wrong" : "dim";
        geo.addIntersection(p, { state: state, label: (i + 1) + " " + p.name });
      }
    });
  }

  function revealAnswer(q, given, ok, view, hintUsed) {
    view.querySelectorAll(".choice").forEach((b) => {
      b.disabled = true;
      const v = b.dataset.value;
      if (q.format === "name2pin") return;
      if (v === q.answer) b.classList.add("is-correct");
      else if (v === given) b.classList.add("is-wrong");
    });
    if (q.format === "name2pin") {
      const order = q._order || q.pins;
      view.querySelectorAll(".choice").forEach((b, i) => {
        const p = order[i];
        b.innerHTML = '<span class="num">' + (i + 1) + "</span>" + esc(p.name);
        if (p.name === q.answer) b.classList.add("is-correct");
        else if (p.name === given) b.classList.add("is-wrong");
      });
      geo.clear();
      geo.setLabels(true);
      geo.addContext(q.entity.context);
      drawPins(q, given);
    } else {
      drawQuestionMap(q, true);
    }

    const fb = view.querySelector('[data-slot="feedback"]');
    fb.appendChild(feedbackPanel(q, given, ok, hintUsed));
    const isLast = !session.infinite && session.idx >= session.queue.length - 1;
    const row = h('<div class="btn-row" style="margin-top:12px"></div>');
    const next = h('<button class="btn btn-primary" type="button">' + (isLast ? "結果を見る" : "次の問題へ") + "</button>");
    next.addEventListener("click", nextQuestion);
    row.appendChild(next);
    if (session.infinite) {
      const end = h('<button class="btn" type="button">ここで終える</button>');
      end.addEventListener("click", finishSession);
      row.appendChild(end);
    }
    fb.appendChild(row);
    if (window.matchMedia("(max-width: 899px)").matches) fb.scrollIntoView({ behavior: "smooth", block: "start" });
    next.focus({ preventScroll: true });
  }

  function feedbackPanel(q, given, ok, hintUsed) {
    const ent = q.entity;
    let sign;
    if (q.type === "intersection") sign = '<div class="answer-sign">' + ruby(q.answer, q.reading) + "</div>";
    else if (q.type === "road") sign = '<div class="answer-pill" style="background:' + (ent.kind === "ring" ? "var(--ring)" : ent.kind === "radial" ? "var(--radial)" : "var(--road-other)") + '">' + ruby(q.answer, q.reading) + "</div>";
    else if (q.format === "facility2road") sign = '<div class="answer-pill" style="background:var(--sign)">' + ruby(q.answer, q.reading) + "</div>";
    else sign = '<div class="answer-pill" style="background:var(--sign)">' + ruby(q.answer, q.reading) + "</div>";

    let note = "";
    if (q.type === "intersection" && given && ok && E.norm(given) === E.norm(q.answer) && given !== q.answer) {
      note = '<p class="your-answer">正解です。標識の表記は「' + esc(q.answer) + "」です。</p>";
    } else if (!ok) {
      note = '<p class="your-answer">あなたの答え：' + (given ? esc(given) : "（答えを見た）") + "</p>";
    }

    const rows = [];
    if (q.type === "intersection") {
      rows.push(["所在", ent.ward], ["交わる道路", (ent.roads || []).join(" × ")], ["目印", ent.landmarks]);
    } else if (q.type === "road") {
      const kindRow = ["区分", (E.KIND_LABEL[ent.kind] || "") + (ent.number ? "（" + ent.number + "）" : "（放射・環状の番号なし）")];
      if (q.format === "road2name_full") rows.push(kindRow, ["示した範囲", ent.full.section], ["通る区・市", ent.full.ward], ["別名", (ent.aliases || []).join("・")]);
      else rows.push(kindRow, ["示した区間", ent.section], ["通る主な交差点", (ent.via || []).join("・")], ["別名", (ent.aliases || []).join("・")]);
    } else {
      rows.push(["施設", ent.name + (ent.genre ? "（" + ent.genre + "）" : "")], ["所在", ent.ward], ["面する通り", (ent.faces || []).join("・")], ["最寄りの交差点", ent.nearest], ["最寄り駅", ent.station], ["目印", ent.landmarks], ["補足", ent.memo]);
    }
    const dl = rows.filter((r) => r[1]).map((r) => "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>").join("");
    const center = q.type === "road" ? ent.path[Math.floor(ent.path.length / 2)] : [ent.lat, ent.lng];
    const gmaps = "https://www.google.com/maps/search/?api=1&query=" + center[0] + "," + center[1];
    const flag = q.status && q.status !== "OK" ? '<span class="status-flag">この問題は' + esc(q.status) + "（原案）</span>" : "";

    return h('<div class="feedback"><p class="verdict ' + (ok ? "ok" : "ng") + '">' + (ok ? "○ 正解" + (hintUsed ? '<span class="hint-tag">ヒントあり</span>' : "") : "× 不正解") + "</p>" +
      sign + note + '<dl class="explain">' + dl + "</dl>" + flag +
      '<p class="small" style="margin:0"><a href="' + gmaps + '" target="_blank" rel="noopener">Googleマップで開く ↗</a></p></div>');
  }

  /* ================= 記録の書き出し・読み込み、ホーム画面への追加 ================= */
  function renderRecords() {
    const el = h('<section class="card"><h2>記録を残す</h2>' +
      '<p class="lead">記録はこの端末のブラウザの中だけにあります。機種変更などに備えて、ときどきファイルに書き出しておくと安心です。</p>' +
      '<div class="btn-row"><button class="btn" type="button" data-act="rec-export">記録を書き出す</button>' +
      '<button class="btn" type="button" data-act="rec-import">記録を読み込む</button></div>' +
      '<input type="file" accept=".txt,.json,text/plain,application/json" data-role="rec-file" aria-label="記録のファイル" hidden>' +
      '<p class="small rec-msg" data-role="rec-msg" role="status" hidden></p>' +
      '<p class="small muted rec-note">読み込んでも、今の記録は消えません。両方の記録を合わせます。</p>' +
      '<div class="install" data-role="install" hidden></div></section>');
    const file = el.querySelector('[data-role="rec-file"]');
    el.querySelector('[data-act="rec-export"]').addEventListener("click", exportRecords);
    el.querySelector('[data-act="rec-import"]').addEventListener("click", () => file.click());
    file.addEventListener("change", () => { if (file.files[0]) importRecords(file.files[0]); file.value = ""; });
    return el;
  }
  function recordMessage(text, isError) {
    const p = app.querySelector('[data-role="rec-msg"]');
    if (!p) return;
    p.textContent = text;
    p.classList.toggle("is-error", !!isError);
    p.hidden = false;
  }
  async function exportRecords() {
    if (!Object.keys(store.stats).length && !Object.keys(store.daily.history).length) { recordMessage("まだ記録がありません。問題を解いてから書き出してください。", true); return; }
    const name = "地理ドリルの記録_" + E.todayJST() + ".txt";
    const blob = new Blob([E.exportRecords(store, course.id)], { type: "text/plain" });
    /* iPhone・iPad は共有の画面から「"ファイル"に保存」を選んでもらう */
    if (isIOS && navigator.canShare) {
      const f = new File([blob], name, { type: "text/plain" });
      if (navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f] }); recordMessage("書き出しました。"); return; }
        catch (e) { if (e && e.name === "AbortError") return; }
      }
    }
    downloadBlob(blob, name);
    recordMessage("「" + name + "」を書き出しました。ダウンロードのフォルダに入っています。");
  }
  async function importRecords(file) {
    let rec = null;
    try { if (file.size < 5e6) rec = E.parseRecords(await file.text(), course.id); } catch (e) { rec = null; }
    if (!rec) { recordMessage("このファイルは読み込めませんでした。「記録を書き出す」で作ったファイルを選んでください。", true); return; }
    store = E.load(course.id); /* 別のタブで進んだ分を消さないように、最新の記録に合わせる */
    const n = E.mergeRecords(store, rec);
    const saved = persist();
    renderHome();
    if (!saved) recordMessage("このブラウザには記録を保存できません。SafariやChromeで開いてください。", true);
    else if (!n.questions && !n.days) recordMessage("読み込みました。新しく増えた記録はありませんでした。");
    else recordMessage("読み込みました（問題 " + n.questions + "問分、今日の" + DAILY_COUNT + "問 " + n.days + "日分）。");
    app.querySelector('[data-role="rec-msg"]').scrollIntoView({ block: "center" });
  }
  function refreshInstall() {
    const box = app.querySelector('[data-role="install"]');
    if (!box) return;
    box.innerHTML = "";
    box.hidden = isInstalled || !(installEvent || isIOS || isAndroid);
    if (box.hidden) return;
    const steps = isIOS
      ? "<li>上の「記録を書き出す」で、今の記録を「ファイル」に保存します。</li><li>Safariの共有ボタン（四角に上向き矢印）から「ホーム画面に追加」を選びます。</li><li>ホーム画面のアイコンから開いて、「記録を読み込む」で保存したファイルを選びます。</li>"
      : "<li>Chromeのメニュー（︙）から「ホーム画面に追加」を選びます。</li>";
    box.appendChild(h("<h3>ホーム画面に追加</h3>"));
    box.appendChild(h('<p class="small muted">アイコンからアプリのように開けます。' + (isIOS ? "Safariでは7日以上使わないと記録が自動で消えることがありますが、追加するとその対象から外れます。" : "") + "</p>"));
    if (installEvent && !isIOS) {
      const b = h('<button class="btn btn-block" type="button">' + (isAndroid ? "ホーム画面に追加する" : "アプリとして追加する") + "</button>");
      b.addEventListener("click", async () => { const ev = installEvent; if (!ev) return; installEvent = null; ev.prompt(); await ev.userChoice; refreshInstall(); });
      box.appendChild(b);
    } else {
      box.appendChild(h('<ol class="small">' + steps + "</ol>"));
    }
    if (isIOS || isAndroid) box.appendChild(h('<p class="small muted">XやLINEの中の画面で開いているときは、先にSafariやChromeで開き直してください。</p>'));
  }
  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ================= 結果 ================= */
  function finishSession() {
    const s = session;
    const score = s.results.filter((r) => r.ok).length;
    const total = s.results.length;
    const marks = s.results.map((r) => (r.ok ? (r.hint ? 2 : 1) : 0));
    if (s.mode === "daily" && s.counts) { E.finishDaily(store, s.date, score, total, marks); persist(); }
    renderResult({ mode: s.mode, label: s.label, results: s.results, summary: { score: score, total: total, marks: marks }, date: s.date });
  }

  function renderResult(r) {
    setWide(false);
    app.innerHTML = "";
    scrollTop();
    const sum = r.summary;
    const url = location.origin + location.pathname;
    const markStr = sum.marks.map((m) => (m === 2 ? "🟨" : m ? "🟦" : "⬜")).join("");
    /* 点数に合わせたひとこと（10問なら 10／7〜9／4〜6／0〜3 で分かれる） */
    const rate = sum.total ? sum.score / sum.total : 0;
    const cheer = rate >= 1 ? "全問正解！" : rate >= 0.7 ? "あと少しで全問正解！" : rate >= 0.4 ? "まずまず！" : "明日もがんばろう！";
    const streak = r.mode === "daily" ? E.currentStreak(store) : 0;
    const shareText = APP_NAME + "\n" + (r.mode === "daily" ? "今日の" + DAILY_COUNT + "問（" + (r.date || "").replace(/-/g, "/") + "）" : r.label) +
      "　" + sum.score + "/" + sum.total + "問正解\n" + markStr + "\n" +
      (streak ? "連続 " + streak + "日｜" : "") + cheer + "\nあなたは何問わかる？\n#東京タクシー地理ドリル";

    const view = h('<section class="card"><h2>' + esc(r.label) + "の結果</h2>" +
      '<p class="score">' + sum.score + "<small> / " + sum.total + "問正解</small></p>" +
      '<div class="marks">' + sum.marks.map((m) => '<span class="mark ' + (m === 2 ? "hint" : m ? "ok" : "ng") + '"></span>').join("") + "</div>" +
      (sum.marks.indexOf(2) >= 0 ? '<p class="small muted" style="margin:-6px 0 12px">黄色はヒントを使って正解した問題です。苦手リストに残るので、あとでヒントなしで解き直せます。</p>' : "") +
      '<div class="btn-row"><a class="btn btn-x" target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(shareText) + "&url=" + encodeURIComponent(url) + '">X でシェア</a>' +
      '<a class="btn btn-line" target="_blank" rel="noopener" href="https://line.me/R/share?text=' + encodeURIComponent(shareText + "\n" + url) + '">LINE で送る</a></div>' +
      "</section>");
    app.appendChild(view);

    if (r.results && r.results.length) {
      const list = h('<section class="card"><h2>解いた問題</h2><ul class="result-list"></ul></section>');
      const ul = list.querySelector("ul");
      r.results.forEach((x) => {
        const q = qById[x.id];
        ul.appendChild(h('<li><span class="rmark ' + (x.ok ? "ok" : "ng") + '">' + (x.ok ? "○" : "×") + "</span><span>" + esc(q.prompt.replace("地図の", "")) + "<br><strong>" + esc(q.answer) + "</strong>" +
          (x.ok && x.hint ? '<span class="muted">（ヒントあり）</span>' : "") + (!x.ok && x.given ? '<span class="muted">（あなた：' + esc(x.given) + "）</span>" : "") + "</span></li>"));
      });
      app.appendChild(list);
    }

    const wrong = (r.results || []).filter((x) => !x.ok || x.hint).map((x) => qById[x.id]);
    const uniqWrong = wrong.filter((q, i) => wrong.indexOf(q) === i);
    const actions = h('<section class="btn-row"></section>');
    if (uniqWrong.length) {
      const b = h('<button class="btn btn-primary" type="button">間違えた・ヒントを使った' + uniqWrong.length + "問を解き直す</button>");
      b.addEventListener("click", () => startSession({ mode: "retry", label: "解き直し", pool: uniqWrong, infinite: false }));
      actions.appendChild(b);
    }
    const cont = h('<button class="btn' + (uniqWrong.length ? "" : " btn-primary") + '" type="button">続けて練習する</button>');
    cont.addEventListener("click", () => startSession({ mode: "practice", label: "練習", pool: allQuestions, infinite: true }));
    actions.appendChild(cont);
    const home = h('<button class="btn" type="button">ホームへ</button>');
    home.addEventListener("click", renderHome);
    actions.appendChild(home);
    app.appendChild(actions);
  }

  /* ================= チェックモード（?check） ================= */
  let checkIdx = 0;
  let checkAll = false; /* false = まだ OK になっていない問題だけ */
  function checkList() { return checkAll ? allQuestions : allQuestions.filter((q) => q.status !== "OK"); }
  function renderCheck() {
    setWide(true);
    app.innerHTML = "";
    const list = checkList();
    if (!list.length) { checkAll = true; return renderCheck(); }
    if (checkIdx >= list.length) checkIdx = 0;
    const q = list[checkIdx];
    const ent = q.entity;
    const c = store.check[q.id] || {};
    const judged = list.filter((x) => store.check[x.id] && store.check[x.id].judge).length;
    const nUn = allQuestions.filter((x) => x.status !== "OK").length;

    const view = h('<section>' +
      '<div class="check-banner">チェックモード：問題の正しさを確認するための画面です（一般の利用者には表示されません）。判定はこの端末に保存され、最後にCSVでダウンロードできます。</div>' +
      '<div class="chips" style="margin-bottom:10px"><button class="chip" data-scope="un" aria-pressed="' + !checkAll + '">未確認だけ（' + nUn + '問）</button><button class="chip" data-scope="all" aria-pressed="' + checkAll + '">すべて（' + allQuestions.length + "問）</button></div>" +
      '<div class="quiz-bar"><span><strong>' + (checkIdx + 1) + " / " + list.length + "</strong>　判定済み " + judged + "問</span>" +
      '<span class="btn-row" style="flex:none"><button class="btn" data-act="prev">← 前へ</button><button class="btn" data-act="next">次へ →</button></span></div>' +
      '<div class="quiz-layout"><div data-slot="map"></div><div>' +
      '<span class="q-tag">' + E.TYPE_LABEL[q.type] + "　" + esc(q.format) + "</span>" +
      '<p class="q-text">' + esc(q.prompt) + "</p>" +
      '<table class="data-table"><tbody>' + checkRows(q).map((r) => "<tr><th>" + esc(r[0]) + "</th><td>" + esc(r[1]) + "</td></tr>").join("") + "</tbody></table>" +
      '<div class="judge">' +
      '<button class="btn j-ok" data-j="OK" aria-pressed="' + (c.judge === "OK") + '">OK</button>' +
      '<button class="btn j-fix" data-j="修正" aria-pressed="' + (c.judge === "修正") + '">修正が必要</button>' +
      '<button class="btn j-del" data-j="削除" aria-pressed="' + (c.judge === "削除") + '">削除</button></div>' +
      '<textarea class="memo" placeholder="修正内容や気づいたこと（例：標識の表記は「〇〇」）">' + esc(c.memo || "") + "</textarea>" +
      '<div class="btn-row" style="margin-top:12px"><button class="btn btn-primary" data-act="csv">判定をCSVでダウンロード</button><a class="btn" href="./">通常の画面へ</a></div>' +
      "</div></div></section>");
    app.appendChild(view);
    mountMap(view.querySelector('[data-slot="map"]'));
    if (q.format === "name2pin") { geo.clear(); geo.setLabels(true); geo.addContext(q.entity.context); q._order = q.pins; drawPins(q, q.answer); geo.fit(q.pins.map((p) => [p.lat, p.lng]), { padding: labelPad() }); }
    else drawQuestionMap(q, true);

    const memo = view.querySelector(".memo");
    const saveCheck = (patch) => { store.check[q.id] = Object.assign({}, store.check[q.id], patch, { at: new Date().toISOString() }); persist(); };
    memo.addEventListener("input", () => saveCheck({ memo: memo.value }));
    view.querySelectorAll("[data-j]").forEach((b) => b.addEventListener("click", () => {
      saveCheck({ judge: b.dataset.j, memo: memo.value });
      view.querySelectorAll("[data-j]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      const j = list.filter((x) => store.check[x.id] && store.check[x.id].judge).length;
      view.querySelector(".quiz-bar strong").nextSibling.textContent = "　判定済み " + j + "問";
    }));
    view.querySelector('[data-act="prev"]').addEventListener("click", () => { checkIdx = (checkIdx - 1 + list.length) % list.length; renderCheck(); });
    view.querySelector('[data-act="next"]').addEventListener("click", () => { checkIdx = (checkIdx + 1) % list.length; renderCheck(); });
    view.querySelectorAll("[data-scope]").forEach((b) => b.addEventListener("click", () => { checkAll = b.dataset.scope === "all"; checkIdx = 0; renderCheck(); }));
    view.querySelector('[data-act="csv"]').addEventListener("click", downloadCsv);
  }

  function checkRows(q) {
    const e = q.entity;
    const rows = [["正解", q.answer], ["読み", q.reading], ["所在", q.format === "road2name_full" ? e.full.ward : e.ward]];
    if (q.type === "intersection") rows.push(["交わる道路", (e.roads || []).join(" × ")], ["目印", e.landmarks]);
    if (q.type === "road") rows.push(["区分", (E.KIND_LABEL[e.kind] || "") + " " + (e.number || "")], q.format === "road2name_full" ? ["示した範囲", e.full.section + "（" + e.full.ward + "）"] : ["示した区間", e.section], ["別名", (e.aliases || []).join("・")]);
    if (q.type === "facility") rows.push(["ジャンル", e.genre], ["面する通り", (e.faces || []).join("・")], ["最寄りの交差点", e.nearest], ["最寄り駅", e.station], ["目印", e.landmarks], ["補足", e.memo]);
    rows.push(["地図の目印", (q.format === "road2name_full" ? e.full.context || [] : e.context || []).map((c) => c.name).join("・")], ["作成時の注記", e.note]);
    rows.push(["ダミーの選択肢", q.choices.filter((c) => c !== q.answer).join("・")], ["状態", q.status]);
    return rows.filter((r) => r[1] != null && r[1] !== "");
  }

  function downloadCsv() {
    const head = ["問題ID", "分野", "形式", "問題文", "正解", "読み", "所在", "ダミーの選択肢", "元の状態", "判定", "メモ", "判定日時"];
    const lines = [head].concat(checkList().map((q) => {
      const c = store.check[q.id] || {};
      return [q.id, E.TYPE_LABEL[q.type], q.format, q.prompt, q.answer, q.reading, q.entity.ward || "", q.choices.filter((x) => x !== q.answer).join("・"), q.status, c.judge || "", c.memo || "", c.at || ""];
    }));
    const csv = lines.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, "チェック結果_" + course.id + "_" + E.todayJST() + ".csv");
  }

  /* ---------- 起動 ---------- */
  if (isCheck) renderCheck(); else renderHome();
})();
