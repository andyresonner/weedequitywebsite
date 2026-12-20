// WEQ kit: data loading, formatting, SVG charts and the GreenView heatmap. Shared by weq.html and dashboard.html.
window.WEQ = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (v, d = 2) => (v == null || isNaN(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d) + "%");
  const px = (v) => (v == null ? "—" : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : v >= 1 ? v.toFixed(2) : v.toFixed(3));
  const lvl = (v) => (v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const dir = (v) => (v == null || Math.abs(v) < 0.005 ? "flat" : v > 0 ? "up" : "dn");
  const fmtDate = (iso, opt = { month: "short", day: "numeric", year: "numeric" }) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", ...opt });

  async function load(extra = []) {
    const q = extra.length ? "?extra=" + encodeURIComponent(extra.join(",")) : "";
    try {
      const r = await fetch("/api/weq" + q);
      if (r.ok) { const j = await r.json(); if (j.index) return { ...j, live: true }; }
    } catch (e) { /* fall through to snapshot */ }
    const r = await fetch("/data/weq.json");
    return { ...(await r.json()), live: false };
  }

  // Real-time quotes (Finnhub) for a short list of symbols; returns {SYM:{c,dp}}
  async function quotes(symbols) {
    if (!symbols.length) return {};
    try {
      const r = await fetch("/api/quotes?symbols=" + encodeURIComponent(symbols.join(",")));
      if (!r.ok) return {};
      const j = await r.json();
      const out = {};
      const data = j.data || {};
      (Array.isArray(data) ? data : Object.entries(data).map(([s, q]) => ({ symbol: s, ...q }))).forEach((q) => {
        const s = q.symbol || q.s; if (s && q.c) out[s] = q;
      });
      return out;
    } catch (e) { return {}; }
  }

  function spark(values, { w = 96, h = 28, color } = {}) {
    const v = (values || []).filter((x) => x != null);
    if (v.length < 2) return `<svg width="${w}" height="${h}"></svg>`;
    const mn = Math.min(...v), mx = Math.max(...v), rg = mx - mn || 1;
    const pts = v.map((y, i) => [(i / (v.length - 1)) * w, h - 2 - ((y - mn) / rg) * (h - 4)]);
    const c = color || (v[v.length - 1] >= v[0] ? "#34D399" : "#F87171");
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
    const id = "sg" + Math.random().toString(36).slice(2, 8);
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${w} ${h}L0 ${h}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  }

  // Diverging heat color: deep red → slate → deep green
  function heat(v, scale) {
    if (v == null) return "#1f2937";
    const t = Math.max(-1, Math.min(1, v / scale));
    const a = Math.pow(Math.abs(t), 0.7);
    const base = [30, 41, 59];
    const tgt = t >= 0 ? [5, 150, 105] : [220, 38, 38];
    const c = base.map((b, i) => Math.round(b + (tgt[i] - b) * a));
    return `rgb(${c.join(",")})`;
  }

  // Line chart with crosshair tooltip. series: [{name, values, color, fill}]
  function lineChart(el, { dates, series, height = 340, fmt = lvl, baseLine = null }) {
    const draw = () => {
      const W = Math.max(280, el.clientWidth), H = height, P = { l: 8, r: 58, t: 14, b: 26 };
      const all = series.flatMap((s) => s.values.filter((x) => x != null));
      if (baseLine != null) all.push(baseLine);
      let mn = Math.min(...all), mx = Math.max(...all);
      const pad = (mx - mn) * 0.08 || 1; mn -= pad; mx += pad;
      const X = (i) => P.l + (i / (dates.length - 1)) * (W - P.l - P.r);
      const Y = (v) => P.t + (1 - (v - mn) / (mx - mn)) * (H - P.t - P.b);
      const ticks = niceTicks(mn, mx, 5);
      const xt = xTicks(dates, W < 600 ? 4 : 7);
      let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="lc">`;
      const lastYs = series.map((se) => se.values[se.values.length - 1]).filter((v) => v != null).map(Y);
      ticks.forEach((t) => { const clash = lastYs.some((y) => Math.abs(y - Y(t)) < 14); s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/>${clash ? "" : `<text x="${W - P.r + 8}" y="${Y(t) + 4}" class="ax">${fmt(t)}</text>`}`; });
      xt.forEach((i) => { s += `<text x="${X(i)}" y="${H - 6}" class="ax" text-anchor="middle">${fmtDate(dates[i], dates.length > 300 ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" })}</text>`; });
      if (baseLine != null && baseLine > mn && baseLine < mx) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(baseLine)}" y2="${Y(baseLine)}" class="base"/>`;
      series.forEach((se, k) => {
        let d = "", started = false;
        se.values.forEach((v, i) => { if (v == null) return; d += (started ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); started = true; });
        if (se.fill) {
          const id = "lf" + k + Math.random().toString(36).slice(2, 6);
          s += `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${se.color}" stop-opacity=".25"/><stop offset="1" stop-color="${se.color}" stop-opacity="0"/></linearGradient></defs>`;
          s += `<path d="${d}L${X(dates.length - 1)} ${H - P.b}L${X(0)} ${H - P.b}Z" fill="url(#${id})"/>`;
        }
        s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.width || 2}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ""} stroke-linejoin="round"/>`;
        const lv = se.values[se.values.length - 1];
        if (lv != null) s += `<circle cx="${X(dates.length - 1)}" cy="${Y(lv)}" r="3.5" fill="${se.color}"/><rect x="${W - P.r + 2}" y="${Y(lv) - 9}" width="${P.r - 4}" height="18" rx="3" fill="${se.color}"/><text x="${W - P.r + 6}" y="${Y(lv) + 4}" class="tag">${fmt(lv)}</text>`;
      });
      s += `<line class="xh" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" style="display:none"/>`;
      series.forEach((se, k) => (s += `<circle class="xd" data-k="${k}" r="4" fill="${se.color}" stroke="#0B1220" stroke-width="2" style="display:none"/>`));
      s += `<rect class="hit" x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" fill="transparent"/></svg><div class="lc-tip" style="display:none"></div>`;
      el.innerHTML = s;
      el.style.position = "relative";
      const svg = el.querySelector("svg"), tip = el.querySelector(".lc-tip"), xh = el.querySelector(".xh");
      const hide = () => { tip.style.display = xh.style.display = "none"; el.querySelectorAll(".xd").forEach((c) => (c.style.display = "none")); };
      const move = (ev) => {
        const r = svg.getBoundingClientRect();
        const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
        const i = Math.max(0, Math.min(dates.length - 1, Math.round(((x - P.l) / (W - P.l - P.r)) * (dates.length - 1))));
        xh.setAttribute("x1", X(i)); xh.setAttribute("x2", X(i)); xh.style.display = "";
        let rows = "";
        series.forEach((se, k) => {
          const v = se.values[i]; const c = el.querySelector(`.xd[data-k="${k}"]`);
          if (v == null) { c.style.display = "none"; return; }
          c.setAttribute("cx", X(i)); c.setAttribute("cy", Y(v)); c.style.display = "";
          rows += `<div><i style="background:${se.color}"></i>${esc(se.name)}<b>${fmt(v)}</b></div>`;
        });
        tip.innerHTML = `<span>${fmtDate(dates[i], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>${rows}`;
        tip.style.display = "";
        const tx = X(i) + 14 + tip.offsetWidth > W ? X(i) - tip.offsetWidth - 14 : X(i) + 14;
        tip.style.left = tx + "px"; tip.style.top = P.t + 6 + "px";
      };
      svg.addEventListener("mousemove", move); svg.addEventListener("touchmove", move, { passive: true });
      svg.addEventListener("mouseleave", hide);
    };
    draw();
    if (!el._ro) { let w = el.clientWidth; el._ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 4) { w = el.clientWidth; draw(); } }); el._ro.observe(el); }
    else el._redraw = draw;
  }

  function niceTicks(mn, mx, n) {
    const raw = (mx - mn) / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const out = []; for (let v = Math.ceil(mn / step) * step; v <= mx; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function xTicks(dates, n) {
    const out = []; for (let k = 0; k < n; k++) out.push(Math.round((k / (n - 1)) * (dates.length - 1) * 0.94 + (dates.length - 1) * 0.03));
    return out;
  }

  // Slice a WEQ payload to a range and rebase each series to 100 at range start (for comparisons)
  function sliceRange(d, range) {
    const n = d.dates.length, last = d.dates[n - 1];
    let start = 0;
    const back = (days) => { const t = new Date(last + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - days); const iso = t.toISOString().slice(0, 10); return Math.max(0, d.dates.findIndex((x) => x >= iso)); };
    if (range === "1M") start = back(31); else if (range === "3M") start = back(92); else if (range === "6M") start = back(183);
    else if (range === "YTD") start = Math.max(0, d.dates.findIndex((x) => x > d.baseDate) - 1); else if (range === "1Y") start = back(365); else start = 0;
    return start;
  }

  const SCALES = { d1: 6, ytd: 60, y1: 70 };
  function heatmap(el, holdings, metric = "d1", { extras = [] } = {}) {
    const groups = {};
    holdings.filter((h) => !h.missing).forEach((h) => (groups[h.sec] = groups[h.sec] || []).push(h));
    if (extras.length) groups["Your watchlist"] = extras;
    const order = ["US Operators", "Canada", "Capital", "Ancillary", "Your watchlist"].filter((k) => groups[k]);
    const label = { "US Operators": "US multi-state operators", Canada: "Canadian LPs & retail", Capital: "REITs & lenders", Ancillary: "Picks & shovels", "Your watchlist": "Your watchlist" };
    el.innerHTML = order.map((sec) => {
      const hs = groups[sec].slice().sort((a, b) => (b[metric] ?? -999) - (a[metric] ?? -999));
      const avg = hs.reduce((s, h) => s + (h[metric] || 0), 0) / hs.length;
      return `<section class="hm-sec" style="flex:${Math.max(hs.length, 2)} 1 ${Math.min(hs.length, 4) * 110}px"><header><span>${esc(label[sec] || sec)}</span><b class="${dir(avg)}">${pct(avg, 1)}</b></header><div class="hm-grid">${hs.map((h) => `<a class="hm-tile" href="https://finance.yahoo.com/quote/${esc(h.s)}" target="_blank" rel="noopener" style="background:${heat(h[metric], SCALES[metric] || 10)}" title="${esc(h.n)} · ${px(h.last)}"><b>${esc(h.s)}</b><span>${pct(h[metric], metric === "d1" ? 2 : 1)}</span><small>${esc(h.n)}</small></a>`).join("")}</div></section>`;
    }).join("");
  }

  function sectorLevels(d) {
    return Object.entries(d.sectors).map(([k, v]) => ({ k, v, last: v[v.length - 1], d1: (v[v.length - 1] / v[v.length - 2] - 1) * 100, ytd: (v[v.length - 1] / d.base - 1) * 100 }));
  }

  return { $, esc, pct, px, lvl, dir, fmtDate, load, quotes, spark, heat, lineChart, sliceRange, heatmap, sectorLevels };
})();
