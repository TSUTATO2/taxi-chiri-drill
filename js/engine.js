/* 問題の組み立て・採点・記録（画面には関与しない部分） */
(function () {
  "use strict";

  const TYPE_LABEL = { intersection: "交差点", road: "幹線道路", facility: "施設" };
  const KIND_LABEL = { ring: "環状道路", radial: "放射道路", other: "その他の幹線道路" };
  const WARD_READING = {
    "千代田区": "ちよだく", "中央区": "ちゅうおうく", "港区": "みなとく", "新宿区": "しんじゅくく", "文京区": "ぶんきょうく",
    "台東区": "たいとうく", "墨田区": "すみだく", "江東区": "こうとうく", "品川区": "しながわく", "目黒区": "めぐろく",
    "大田区": "おおたく", "世田谷区": "せたがやく", "渋谷区": "しぶやく", "中野区": "なかのく", "杉並区": "すぎなみく",
    "豊島区": "としまく", "北区": "きたく", "荒川区": "あらかわく", "板橋区": "いたばしく", "練馬区": "ねりまく",
    "足立区": "あだちく", "葛飾区": "かつしかく", "江戸川区": "えどがわく", "武蔵野市": "むさしのし", "三鷹市": "みたかし"
  };

  /* ---------- 乱数 ---------- */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    const a = arr.slice();
    rand = rand || Math.random;
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ---------- 日付（日本時間） ---------- */
  function todayJST(offsetDays) {
    const d = new Date(Date.now() + 9 * 3600e3 + (offsetDays || 0) * 86400e3);
    return d.toISOString().slice(0, 10);
  }

  /* ---------- 入力の正規化 ---------- */
  function kataToHira(s) { return s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); }
  function norm(s, opts) {
    if (!s) return "";
    let t = s.normalize("NFKC").toLowerCase();
    t = t.replace(/[\s・･,、。.]/g, "");
    t = t.replace(/[ヶヵ]/g, "ケ");
    t = kataToHira(t);
    t = t.replace(/(交差点|こうさてん)$/, "");
    if (opts && opts.ward) t = t.replace(/(区|く|市|し)$/, "");
    return t;
  }
  function isCorrectInput(input, q) {
    const opts = { ward: q.format === "facility2ward" };
    const v = norm(input, opts);
    if (!v) return false;
    return q.accept.some((a) => norm(a, opts) === v);
  }

  /* ---------- 問題の組み立て ---------- */
  function buildQuestions(course) {
    const ixById = {};
    course.intersections.forEach((x) => (ixById[x.id] = x));
    const qs = [];

    course.intersections.forEach((x) => (x.quiz || []).forEach((fmt) => {
      const base = { id: x.id + ":" + fmt, entity: x, type: "intersection", format: fmt, status: x.status || "" };
      if (fmt === "pin2name") {
        qs.push(Object.assign(base, {
          prompt: "地図の青い四角の交差点名は？",
          answer: x.name, reading: x.reading, choices: [x.name].concat(x.distractors || []),
          accept: [x.name, x.reading].concat(x.aliases || []), inputable: true
        }));
      } else if (fmt === "name2pin") {
        const pins = [x].concat((x.pinDistractors || []).map((id) => ixById[id]).filter(Boolean));
        qs.push(Object.assign(base, {
          prompt: "「" + x.name + "」交差点はどこ？",
          answer: x.name, reading: x.reading, pins: pins, choices: pins.map((p) => p.name),
          accept: [], inputable: false
        }));
      }
    }));

    course.roads.forEach((r) => (r.quiz || []).forEach((fmt) => {
      if (fmt !== "road2name" && !(fmt === "road2name_full" && r.full)) return;
      const full = fmt === "road2name_full";
      qs.push({
        id: r.id + ":" + fmt, entity: r, type: "road", format: fmt, status: (full ? r.fullStatus : r.status) || "",
        prompt: full ? "地図に示した通り（全体）の名前は？" : "地図の矢印で示した通りの名前は？",
        answer: r.name, reading: r.reading, choices: [r.name].concat(r.distractors || []),
        accept: [r.name, r.reading].concat(r.aliases || []), inputable: true
      });
    }));

    course.facilities.forEach((f) => (f.quiz || []).forEach((fmt) => {
      const base = { id: f.id + ":" + fmt, entity: f, type: "facility", format: fmt, status: f.status || "", inputable: true };
      if (fmt === "facility2ward") {
        qs.push(Object.assign(base, {
          prompt: "「" + f.name + "」があるのは何区（市）？",
          answer: f.ward, reading: WARD_READING[f.ward] || "", choices: [f.ward].concat(f.distractors || []),
          accept: [f.ward].concat(WARD_READING[f.ward] ? [WARD_READING[f.ward]] : [])
        }));
      } else if (fmt === "facility2road") {
        const ans = f.faces[0];
        const road = course.roads.find((r) => r.name === ans);
        qs.push(Object.assign(base, {
          prompt: "「" + f.name + "」が面している通りは？",
          answer: ans, reading: road ? road.reading : (f.facesReading || ""), choices: [ans].concat(f.distractors || []),
          accept: [ans].concat(road ? [road.reading].concat(road.aliases || []) : (f.facesReading ? [f.facesReading] : []))
        }));
      } else if (fmt === "facility2station") {
        const st = f.station, rd = f.stationReading || "";
        qs.push(Object.assign(base, {
          prompt: "「" + f.name + "」の最寄り駅は？",
          answer: st, reading: rd, choices: [st].concat(f.distractors || []),
          accept: [st, st.replace(/駅$/, ""), rd, rd.replace(/えき$/, "")].filter(Boolean)
        }));
      } else if (fmt === "facility2nearest") {
        const ix = course.intersections.find((i) => i.name === f.nearest);
        qs.push(Object.assign(base, {
          prompt: "「" + f.name + "」の最寄りの交差点は？",
          answer: f.nearest, reading: ix ? ix.reading : "", choices: [f.nearest].concat(f.distractors || []),
          accept: [f.nearest].concat(ix ? [ix.reading] : [])
        }));
      }
    }));
    return qs;
  }

  /* ---------- 記録（ブラウザ内） ---------- */
  function storeKey(courseId) { return "tgd:v1:" + courseId; }
  function load(courseId) {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(storeKey(courseId)) || "null"); } catch (e) { s = null; }
    s = s || {};
    s.stats = s.stats || {};
    s.daily = s.daily || { lastDate: "", streak: 0, history: {} };
    s.settings = s.settings || { answerMode: "choice" };
    s.check = s.check || {};
    return s;
  }
  function save(courseId, s) {
    try { localStorage.setItem(storeKey(courseId), JSON.stringify(s)); return true; } catch (e) { return false; /* 保存できない環境では記録なしで動く */ }
  }
  /* ヒントを使って正解した問題は正解に数えるが、苦手リストには残す */
  function record(state, qid, ok, hint) {
    const st = state.stats[qid] || { c: 0, w: 0, h: 0, last: null };
    if (ok) st.c++; else st.w++;
    if (hint) st.h = (st.h || 0) + 1;
    st.last = ok && !hint ? 1 : 0;
    state.stats[qid] = st;
  }
  function isWeak(state, qid) { const st = state.stats[qid]; return !!st && st.last === 0; }

  function finishDaily(state, date, score, total, marks) {
    const d = state.daily;
    if (d.history[date]) return false;
    d.history[date] = { score: score, total: total, marks: marks };
    if (d.lastDate === todayJST(-1) || d.lastDate === prevDate(date)) d.streak = (d.streak || 0) + 1;
    else if (d.lastDate !== date) d.streak = 1;
    d.lastDate = date;
    return true;
  }
  function prevDate(date) {
    const t = new Date(date + "T00:00:00Z").getTime() - 86400e3;
    return new Date(t).toISOString().slice(0, 10);
  }
  function currentStreak(state) {
    const d = state.daily;
    if (d.lastDate === todayJST() || d.lastDate === todayJST(-1)) return d.streak || 0;
    return 0;
  }

  /* 今日の10問を解いた日数の合計・最長連続・いちばん新しい日で終わる連続（過去の結果から数える） */
  function dailyTotals(state) {
    const days = Object.keys(state.daily.history).sort();
    let best = 0, run = 0, prev = "";
    days.forEach((d) => { run = prev && prevDate(d) === prev ? run + 1 : 1; if (run > best) best = run; prev = d; });
    return { days: days.length, best: Math.max(best, state.daily.streak || 0), lastRun: run, lastDate: prev };
  }

  /* ---------- 記録の書き出し・読み込み ---------- */
  const RECORD_APP = "taxi-chiri-drill";
  function exportRecords(state, courseId) {
    return JSON.stringify({
      app: RECORD_APP, version: 1, course: courseId, savedAt: new Date().toISOString(),
      stats: state.stats, daily: { history: state.daily.history }
    });
  }
  /* ファイルの中身を確かめて、正しい形のものだけを取り出す。このアプリの記録でなければ null */
  function parseRecords(text, courseId) {
    let o = null;
    try { o = JSON.parse(String(text).replace(/^\uFEFF/, "")); } catch (e) { return null; }
    if (!o || o.app !== RECORD_APP || o.course !== courseId) return null;
    const int = (v) => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 0);
    const obj = (v) => (v && typeof v === "object" ? v : {});
    const out = { stats: {}, history: {} };
    Object.entries(obj(o.stats)).forEach(([id, s]) => {
      if (!/^[a-z]{2}-[0-9a-z]+:\w+$/.test(id) || !s) return;
      const st = { c: int(s.c), w: int(s.w), h: int(s.h), last: s.last === 1 ? 1 : 0 };
      if (st.c + st.w > 0) out.stats[id] = st;
    });
    const limit = todayJST(1);
    Object.entries(obj(obj(o.daily).history)).forEach(([date, r]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + "T00:00:00Z")) || date > limit || !r || !Array.isArray(r.marks)) return;
      const marks = r.marks.slice(0, 50).map((m) => (m === 1 || m === 2 ? m : 0));
      if (marks.length) out.history[date] = { score: marks.filter(Boolean).length, total: marks.length, marks: marks };
    });
    return out;
  }
  /* 今の記録に合わせる。同じ問題は解いた回数が多い方、同じ日の「今日の10問」は今の記録を残す（何度読み込んでも増えない） */
  function mergeRecords(state, rec) {
    const n = { questions: 0, days: 0 };
    Object.keys(rec.stats).forEach((id) => {
      const a = state.stats[id], b = rec.stats[id];
      if (!a || b.c + b.w > a.c + a.w) { state.stats[id] = b; n.questions++; }
    });
    Object.keys(rec.history).forEach((date) => {
      if (!state.daily.history[date]) { state.daily.history[date] = rec.history[date]; n.days++; }
    });
    if (n.days) { const t = dailyTotals(state); state.daily.lastDate = t.lastDate; state.daily.streak = t.lastRun; }
    return n;
  }

  window.GeoEngine = {
    TYPE_LABEL, KIND_LABEL, hashStr, rng, shuffle, todayJST, norm, isCorrectInput,
    buildQuestions, load, save, record, isWeak, finishDaily, currentStreak,
    dailyTotals, exportRecords, parseRecords, mergeRecords
  };
})();
