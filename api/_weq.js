// Shared WEQ20 index engine. Used by /api/weq (live, cached at the edge) and scripts/weq-snapshot.mjs (static fallback).
// Methodology: equal-weighted, rebalanced daily, price return (Yahoo adjusted closes), base 1,000 on the last close of 2025.

export const CONSTITUENTS = [
  // US multi-state operators
  { s: "GTBIF", n: "Green Thumb Industries", sec: "US Operators" },
  { s: "CURLF", n: "Curaleaf", sec: "US Operators" },
  { s: "TRLV", n: "Trulieve", sec: "US Operators" },
  { s: "VRNO", n: "Verano Holdings", sec: "US Operators" },
  { s: "CRLBF", n: "Cresco Labs", sec: "US Operators" },
  { s: "GLAS", n: "Glass House Brands", sec: "US Operators" },
  // Canadian licensed producers & retail
  { s: "TLRY", n: "Tilray Brands", sec: "Canada" },
  { s: "CGC", n: "Canopy Growth", sec: "Canada" },
  { s: "CRON", n: "Cronos Group", sec: "Canada" },
  { s: "SNDL", n: "SNDL", sec: "Canada" },
  { s: "OGI", n: "Organigram", sec: "Canada" },
  { s: "ACB", n: "Aurora Cannabis", sec: "Canada" },
  { s: "VFF", n: "Village Farms", sec: "Canada" },
  { s: "HITI", n: "High Tide", sec: "Canada" },
  // Real estate & lenders
  { s: "IIPR", n: "Innovative Industrial Properties", sec: "Capital" },
  { s: "NLCP", n: "NewLake Capital Partners", sec: "Capital" },
  { s: "AFCG", n: "Advanced Flower Capital", sec: "Capital" },
  // Picks & shovels
  { s: "SMG", n: "Scotts Miracle-Gro", sec: "Ancillary" },
  { s: "GRWG", n: "GrowGeneration", sec: "Ancillary" },
  { s: "MAPS", n: "WM Technology (Weedmaps)", sec: "Ancillary" },
];
export const BENCHMARK = "MSOS";
const BASE = 1000;

async function history(sym, range = "2y") {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d&includePrePost=false`;
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; WeedEquityBot/1.0)" } });
  if (!r.ok) throw new Error(`${sym}: HTTP ${r.status}`);
  const j = await r.json();
  const res = j?.chart?.result?.[0];
  if (!res?.timestamp) throw new Error(`${sym}: no data`);
  const adj = res.indicators?.adjclose?.[0]?.adjclose;
  const close = adj || res.indicators?.quote?.[0]?.close || [];
  const out = new Map();
  res.timestamp.forEach((t, i) => {
    const c = close[i];
    if (c != null && c > 0) out.set(new Date(t * 1000).toISOString().slice(0, 10), c);
  });
  return { sym, name: res.meta?.longName || res.meta?.shortName || sym, closes: out, last: res.meta?.regularMarketPrice };
}

function buildIndex(series, dates) {
  // series: array of Map(date->close). Equal-weight daily-rebalanced chain.
  const lvl = [];
  let v = BASE;
  for (let i = 0; i < dates.length; i++) {
    if (i > 0) {
      const rets = [];
      for (const m of series) {
        const a = m.get(dates[i - 1]), b = m.get(dates[i]);
        if (a && b) rets.push(Math.max(-0.6, Math.min(0.6, b / a - 1)));
      }
      if (rets.length) v *= 1 + rets.reduce((x, y) => x + y, 0) / rets.length;
    }
    lvl.push(v);
  }
  return lvl;
}

function rebase(lvl, dates, baseDate) {
  let k = dates.findIndex((d) => d > baseDate) - 1;
  if (k < 0) k = 0;
  const f = BASE / lvl[k];
  return lvl.map((x) => +(x * f).toFixed(2));
}

const pct = (a, b) => (a && b ? +((b / a - 1) * 100).toFixed(2) : null);

function stats(h, dates) {
  const ds = dates.filter((d) => h.closes.has(d));
  const cl = ds.map((d) => h.closes.get(d));
  const last = cl[cl.length - 1], prev = cl[cl.length - 2];
  const yStart = (() => { const k = ds.findIndex((d) => d >= "2026-01-01") - 1; return k >= 0 ? cl[k] : cl[0]; })();
  const yearAgo = cl[Math.max(0, cl.length - 252)];
  const last252 = cl.slice(-252);
  return {
    last: last != null ? +last.toFixed(4) : null,
    d1: pct(prev, last),
    ytd: pct(yStart, last),
    y1: pct(yearAgo, last),
    hi52: last252.length ? +Math.max(...last252).toFixed(4) : null,
    lo52: last252.length ? +Math.min(...last252).toFixed(4) : null,
    spark: cl.slice(-90).map((x) => +x.toFixed(4)),
    asOf: ds[ds.length - 1],
  };
}

export async function computeWEQ({ extra = [] } = {}) {
  extra = [BENCHMARK, ...extra.filter((x) => x !== BENCHMARK)];
  const syms = [...CONSTITUENTS.map((c) => c.s), ...extra.filter((x) => !CONSTITUENTS.some((c) => c.s === x))];
  const settled = await Promise.allSettled(syms.map((s) => history(s)));
  const H = {};
  settled.forEach((r, i) => { if (r.status === "fulfilled") H[syms[i]] = r.value; });

  const members = CONSTITUENTS.filter((c) => H[c.s]);
  // trading calendar = dates on which the benchmark (or most members) traded
  const dset = new Set();
  (H[BENCHMARK] ? [H[BENCHMARK]] : members.map((c) => H[c.s])).forEach((h) => h.closes.forEach((_, d) => dset.add(d)));
  const dates = [...dset].sort();

  const idx = rebase(buildIndex(members.map((c) => H[c.s].closes), dates), dates, "2025-12-31");
  const sectors = {};
  for (const sec of [...new Set(CONSTITUENTS.map((c) => c.sec))]) {
    const ms = members.filter((c) => c.sec === sec).map((c) => H[c.s].closes);
    if (ms.length) sectors[sec] = rebase(buildIndex(ms, dates), dates, "2025-12-31");
  }
  let bench = null;
  if (H[BENCHMARK]) {
    const b = H[BENCHMARK].closes; let lastv = null;
    const raw = dates.map((d) => (lastv = b.get(d) ?? lastv));
    const k = Math.max(0, dates.findIndex((d) => d > "2025-12-31") - 1);
    bench = raw.map((x) => (x && raw[k] ? +((x / raw[k]) * BASE).toFixed(2) : null));
  }

  const holdings = CONSTITUENTS.map((c) => (H[c.s] ? { s: c.s, n: c.n, sec: c.sec, ...stats(H[c.s], dates) } : { s: c.s, n: c.n, sec: c.sec, missing: true }));
  const extras = extra.filter((x) => H[x] && !CONSTITUENTS.some((c) => c.s === x)).map((x) => ({ s: x, n: H[x].name, sec: x === BENCHMARK ? "ETF" : "Watchlist", ...stats(H[x], dates) }));

  const L = idx.length;
  return {
    name: "WEQ20",
    base: BASE,
    baseDate: "2025-12-31",
    asOf: dates[L - 1],
    level: idx[L - 1],
    d1: pct(idx[L - 2], idx[L - 1]),
    ytd: pct(BASE, idx[L - 1]),
    dates,
    index: idx,
    benchmark: { s: BENCHMARK, series: bench },
    sectors,
    holdings,
    extras,
    generatedAt: new Date().toISOString(),
  };
}
