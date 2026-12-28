/* 地図の表示（国土地理院 最適化ベクトルタイル＋自前の重ね描き） */
(function () {
  "use strict";
  const STYLE_URL = "https://gsi-cyberjapan.github.io/optimal_bvmap/style/std.json";
  const COLORS = { ring: "#2F86D6", radial: "#E0485F", other: "#7A8494" };

  let protocolAdded = false;

  function GeoMap(container) {
    if (!protocolAdded && window.pmtiles) {
      const protocol = new pmtiles.Protocol();
      maplibregl.addProtocol("pmtiles", protocol.tile);
      protocolAdded = true;
    }
    this.markers = [];
    this.labelsVisible = true;
    this.ready = false;
    this.queue = [];
    this.map = new maplibregl.Map({
      container: container,
      style: STYLE_URL,
      center: [139.75, 35.68],
      zoom: 13,
      minZoom: 8,
      maxZoom: 17.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      cooperativeGestures: false
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    this.map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a> | 位置データ © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
    }), "bottom-right");
    this.map.on("load", () => {
      this.map.addSource("route", { type: "geojson", data: emptyFC() });
      this.map.addLayer({ id: "route-casing", type: "line", source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 7, 16, 14] } });
      this.map.addLayer({ id: "route-line", type: "line", source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 4, 16, 9] } });
      const attrib = container.querySelector(".maplibregl-ctrl-attrib");
      if (attrib) attrib.classList.remove("maplibregl-compact-show"); /* 出典は「i」ボタンとページ下部に表示 */
      this.ready = true;
      this.applyLabels();
      this.queue.splice(0).forEach((fn) => fn());
    });
    this.map.on("style.load", () => this.tone());
    this.initMini(container);
    this.map.on("styledata", () => this.applyLabels());
  }

  /* 地理院の標準配色を、問題の線が目立つ落ち着いた配色に変える */
  const TONE = {
    fill: { BldA: "#E8E5E0", StrctArea: "#E2DFD9" },
    line: { BldA: "#D5D1CB", StrctArea: "#CFCBC4", RdEdg: "#C2C7CE", RdCompt: "#C2C7CE", AdmBdry: "#A796C9" },
    hide: { Cntr: 1, PwrTrnsmL: 1, SpcfArea: 1 }
  };
  GeoMap.prototype.tone = function () { toneMap(this.map); };
  function toneMap(m) {
    const style = m.getStyle();
    if (!style || !style.layers) return;
    style.layers.forEach((l) => {
      const src = l["source-layer"];
      if (!src) return;
      try {
        if (TONE.hide[src]) { m.setLayoutProperty(l.id, "visibility", "none"); return; }
        if (l.type === "fill" && TONE.fill[src]) m.setPaintProperty(l.id, "fill-color", TONE.fill[src]);
        if (l.type === "line" && TONE.line[src]) m.setPaintProperty(l.id, "line-color", TONE.line[src]);
        if (l.type === "line" && src === "RailCL" && l.paint && l.paint["line-color"]) {
          /* 地下鉄は地上の道路と関係ないので消す（環状道路の青とまぎらわしいため） */
          const c = JSON.stringify(l.paint["line-color"]);
          if (c.indexOf("0,155,191") >= 0 || c.indexOf("200,160,60") >= 0) {
            m.setPaintProperty(l.id, "line-color", JSON.parse(c.replace(/rgba\(0,155,191,1\)|rgba\(200,160,60,1\)/g, "rgba(0,0,0,0)")));
          }
        }
        if (l.type === "line" && src === "RdCL") {
          const isCasing = l.id.indexOf("ククリ") >= 0;
          const low = l.id.indexOf("ZL4-10") >= 0;
          m.setPaintProperty(l.id, "line-color", isCasing ? "#BCC2CA" : low ? "#C9CED6" : ["step", ["zoom"], "#CDD2D9", 14, "#FFFFFF"]);
        }
      } catch (e) { /* 配色変更に失敗しても地図はそのまま使う */ }
    });
  }
  function hideLabels(m) {
    const style = m.getStyle();
    if (!style || !style.layers) return;
    style.layers.forEach((l) => { if (l.type === "symbol") m.setLayoutProperty(l.id, "visibility", "none"); });
  }

  function emptyFC() { return { type: "FeatureCollection", features: [] }; }

  /* 地図の隅に出す東京全体の小さな地図（いま見ている範囲を赤い枠で示す） */
  GeoMap.prototype.initMini = function (container) {
    const el = document.createElement("div");
    el.className = "minimap";
    el.setAttribute("aria-hidden", "true");
    container.appendChild(el);
    const mini = new maplibregl.Map({
      container: el, style: STYLE_URL, center: [139.725, 35.69], zoom: 9.05,
      interactive: false, attributionControl: false, fadeDuration: 0
    });
    this.mini = mini;
    mini.on("style.load", () => { toneMap(mini); hideLabels(mini); });
    mini.on("load", () => {
      mini.addSource("view", { type: "geojson", data: emptyFC() });
      mini.addLayer({ id: "view-fill", type: "fill", source: "view", paint: { "fill-color": "#D7372F", "fill-opacity": 0.18 } });
      mini.addLayer({ id: "view-line", type: "line", source: "view", paint: { "line-color": "#D7372F", "line-width": 2 } });
      mini.addLayer({ id: "view-dot", type: "circle", source: "view", filter: ["==", "$type", "Point"],
        paint: { "circle-radius": 4, "circle-color": "#D7372F", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      this.updateMini();
    });
    /* 位置の手がかりになる主な地名（問題の答えとは関係のない大きな地名だけ） */
    [["皇居", 139.7528, 35.6852], ["新宿", 139.7006, 35.6896], ["渋谷", 139.7016, 35.658], ["池袋", 139.7109, 35.7295], ["上野", 139.777, 35.7138]]
      .forEach(([name, lng, lat]) => {
        const t = document.createElement("span");
        t.className = "minimap-label" + (name === "皇居" ? " is-palace" : "");
        t.textContent = name;
        new maplibregl.Marker({ element: t, anchor: "center" }).setLngLat([lng, lat]).addTo(mini);
      });
    this.map.on("moveend", () => this.updateMini());
    this.map.on("resize", () => this.updateMini());
  };
  GeoMap.prototype.updateMini = function () {
    const mini = this.mini;
    if (!mini || !mini.getSource || !mini.getSource("view")) return;
    const b = this.map.getBounds();
    const w = b.getWest(), e = b.getEast(), n = b.getNorth(), so = b.getSouth();
    const c = this.map.getCenter();
    mini.getSource("view").setData({ type: "FeatureCollection", features: [
      { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[w, n], [e, n], [e, so], [w, so], [w, n]]] } },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [c.lng, c.lat] } }
    ] });
    mini.resize();
  };

  /* 目印（答えが分からない近くの施設・交差点名） */
  GeoMap.prototype.addContext = function (items) {
    (items || []).forEach((it) => {
      if (it.kind === "intersection") this.addIntersection(it, { context: true });
      else this.addFacility(it, true, true);
    });
  };


  GeoMap.prototype.whenReady = function (fn) { if (this.ready) fn(); else this.queue.push(fn); };

  GeoMap.prototype.setLabels = function (visible) { this.labelsVisible = visible; this.applyLabels(); };
  GeoMap.prototype.applyLabels = function () {
    const m = this.map;
    if (!m.isStyleLoaded || !m.getStyle()) return;
    const style = m.getStyle();
    if (!style || !style.layers) return;
    style.layers.forEach((l) => {
      if (l.type === "symbol") m.setLayoutProperty(l.id, "visibility", this.labelsVisible ? "visible" : "none");
    });
  };

  GeoMap.prototype.clear = function () {
    this.markers.forEach((mk) => mk.remove());
    this.markers = [];
    /* 地図の読み込み前にためていた前の問題の描画は捨てる（前の問題の線やラベルが残らないように） */
    this.queue.length = 0;
    if (this.ready) this.map.getSource("route").setData(emptyFC());
  };

  GeoMap.prototype.addMarker = function (el, lngLat, anchor) {
    const mk = new maplibregl.Marker({ element: el, anchor: anchor || "center" }).setLngLat(lngLat).addTo(this.map);
    this.markers.push(mk);
    return mk;
  };

  /* 交差点の青い四角（name が空なら「？」の白地図表示） */
  GeoMap.prototype.addIntersection = function (ix, opts) {
    opts = opts || {};
    const el = document.createElement(opts.onClick ? "button" : "div");
    el.className = "ix-sign" + (opts.blank ? " is-blank" : "") + (opts.state ? " is-" + opts.state : "") + (opts.context ? " is-context" : "");
    el.textContent = opts.label != null ? opts.label : ix.name;
    if (opts.onClick) {
      el.type = "button";
      el.setAttribute("aria-label", "候補 " + el.textContent);
      el.addEventListener("click", (e) => { e.stopPropagation(); opts.onClick(); });
    }
    const dot = document.createElement("div");
    dot.className = "ix-dot";
    const wrap = document.createElement("div");
    wrap.className = "ix-wrap";
    wrap.appendChild(el);
    wrap.appendChild(dot);
    return this.addMarker(wrap, [ix.lng, ix.lat], "bottom");
  };

  /* 施設の点（警察署＝紺、消防署＝赤、ほか＝青） */
  GeoMap.prototype.addFacility = function (f, showName, isContext) {
    const wrap = document.createElement("div");
    wrap.className = "fa-wrap" + (isContext ? " is-context" : "");
    const dot = document.createElement("span");
    dot.className = "fa-dot " + (f.genre === "警察署" ? "is-police" : f.genre === "消防署" ? "is-fire" : "is-other");
    wrap.appendChild(dot);
    if (showName) {
      const name = document.createElement("span");
      name.className = "fa-name";
      name.textContent = f.name;
      wrap.appendChild(name);
    }
    return this.addMarker(wrap, [f.lng, f.lat], "left");
  };

  /* 矢印付きの道路（教本と同じく両端に矢印） */
  GeoMap.prototype.addRoad = function (road, showName) {
    const color = COLORS[road.kind] || COLORS.other;
    const coords = road.path.map((p) => [p[1], p[0]]);
    this.whenReady(() => {
      this.map.getSource("route").setData({ type: "FeatureCollection", features: [
        { type: "Feature", properties: { color: color }, geometry: { type: "LineString", coordinates: coords } }
      ] });
      const ends = [[coords[1], coords[0]], [coords[coords.length - 2], coords[coords.length - 1]]];
      ends.forEach(([from, to]) => {
        const a = this.map.project(from), b = this.map.project(to);
        const deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        const el = document.createElement("div");
        el.className = "road-arrow";
        el.style.setProperty("--c", color);
        const inner = document.createElement("div");
        inner.className = "road-arrow-head";
        inner.style.transform = "rotate(" + deg + "deg)";
        el.appendChild(inner);
        this.addMarker(el, to, "center");
      });
      if (showName) {
        const mid = coords[Math.floor(coords.length / 2)];
        const el = document.createElement("div");
        el.className = "road-name";
        el.style.setProperty("--c", color);
        el.textContent = road.name;
        this.addMarker(el, mid, "center");
      }
    });
  };

  /* 通りの全体（いくつもの線）。両端に矢印 */
  GeoMap.prototype.addRoadFull = function (road, showName) {
    const color = COLORS[road.kind] || COLORS.other;
    const full = road.full;
    const lines = full.lines.map((l) => l.map((p) => [p[1], p[0]]));
    this.whenReady(() => {
      this.map.getSource("route").setData({ type: "FeatureCollection", features: [
        { type: "Feature", properties: { color: color }, geometry: { type: "MultiLineString", coordinates: lines } }
      ] });
      full.ends.forEach((e) => {
        const from = [e[0][1], e[0][0]], to = [e[1][1], e[1][0]];
        const a = this.map.project(from), b = this.map.project(to);
        const deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        const el = document.createElement("div");
        el.className = "road-arrow";
        el.style.setProperty("--c", color);
        const inner = document.createElement("div");
        inner.className = "road-arrow-head";
        inner.style.transform = "rotate(" + deg + "deg)";
        el.appendChild(inner);
        this.addMarker(el, to, "center");
      });
      if (showName) {
        const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), lines[0]);
        const el = document.createElement("div");
        el.className = "road-name";
        el.style.setProperty("--c", color);
        el.textContent = road.name;
        this.addMarker(el, longest[Math.floor(longest.length / 2)], "center");
      }
    });
  };

  GeoMap.prototype.fit = function (points, opts) {
    opts = opts || {};
    const go = () => {
      this.map.resize();
      if (points.length === 1) {
        this.map.getContainer().classList.remove("is-overview");
        this.map.jumpTo({ center: [points[0][1], points[0][0]], zoom: opts.zoom || 15 });
        return;
      }
      const b = new maplibregl.LngLatBounds();
      points.forEach((p) => b.extend([p[1], p[0]]));
      let padding = opts.padding || 48;
      /* 環七・環八のような長い通りは、東京全体が映るので小さな地図を隠し、その分も使って大きく見せる */
      const cam = opts.widePadding && this.map.cameraForBounds(b, { padding: padding });
      const wide = !!cam && cam.zoom < 10;
      if (wide) padding = opts.widePadding;
      this.map.getContainer().classList.toggle("is-overview", wide);
      this.map.fitBounds(b, { padding: padding, maxZoom: opts.maxZoom || 16, duration: 0 });
    };
    this.whenReady(go);
  };

  GeoMap.prototype.resize = function () { this.map.resize(); };

  window.GeoMap = GeoMap;
})();
