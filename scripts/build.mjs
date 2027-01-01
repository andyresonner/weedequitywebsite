#!/usr/bin/env node
// Weed Equity article builder.
// Reads content/articles/*.md and writes:
//   intel/<slug>.html        one page per article
//   intel/img/<slug>.svg     hero / card graphic
//   intel/articles.json      index used by the dashboard
//   feed.xml, sitemap.xml
// and refreshes the article lists in market-intel.html and index.html
// between <!-- ARTICLES:...:START --> / <!-- ARTICLES:...:END --> markers.
//
// No dependencies. Run: npm run articles

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.weedequity.com";
const CONTENT = path.join(ROOT, "content/articles");
const OUT = path.join(ROOT, "intel");
const IMG = path.join(OUT, "img");

// ---------------------------------------------------------------- helpers
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const CATEGORY_COLORS = {
  markets: "#34D399",
  regulation: "#8B5CF6",
  policy: "#8B5CF6",
  earnings: "#FBBF24",
  culture: "#F472B6",
  international: "#60A5FA",
};
const catColor = (c) => CATEGORY_COLORS[(c || "").toLowerCase()] || "#34D399";

function fmtDate(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// ---------------------------------------------------------------- front matter
// Small YAML subset: `key: value`, and lists of `- item` under a `key:` line.
function parseFrontMatter(src, file) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = {};
  let listKey = null;
  for (const raw of m[1].split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const item = raw.match(/^\s+-\s+(.*)$/);
    if (item && listKey) { meta[listKey].push(unquote(item[1])); continue; }
    const kv = raw.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) throw new Error(`${file}: can't read front matter line: ${raw}`);
    const [, k, v] = kv;
    if (v === "") { meta[k] = []; listKey = k; }
    else { meta[k] = unquote(v); listKey = null; }
  }
  return { meta, body: m[2] };
}
const unquote = (v) => v.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");

// ---------------------------------------------------------------- markdown
function inline(s) {
  let out = esc(s);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
    const ext = /^https?:/.test(href);
    return `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/==([^=]+)==/g, '<mark class="hl">$1</mark>');
  return out;
}

// Media blocks:
//   :::figure <side|wide|full|cartoon> /path.jpg      (lines: alt:, caption:, credit:, quote:)
//   :::meme /path.jpg                                  (lines: top:, bottom:, alt:)
//   :::signup [headline]                               newsletter box
//   :::chart                                           the article's data graphic
//   :::figure cartoon-left|side-left ...               same, floated left and tilted the other way
//   :::pull [left|right]                               pull quote that breaks the column (lines: text, optional "cite: ...")
//   :::stat [left|right]                               giant number (lines: value:, label:)
//   :::scribble                                        handwritten margin note (lines: text)
//   :::gif <giphy-id | /path.mp4 | /path.gif>          reaction GIF (lines: caption:, alt:)
//   :::hottake Title                                   contrarian-take box (markdown inside)
//   ==text==                                           highlighter marker
const CURRENT = { article: null };
function kv(lines) {
  const o = {};
  for (const l of lines) { const m = l.match(/^\s*(\w+):\s*(.*)$/); if (m) o[m[1]] = m[2].trim(); }
  return o;
}
function mediaBlock(name, args, inner) {
  const o = kv(inner);
  if (name === "figure") {
    const [layout, src] = args.split(/\s+/);
    const cap = o.caption || o.credit
      ? `<figcaption>${o.caption ? inline(o.caption) : ""}${o.credit ? ` <span class="credit">${esc(o.credit)}</span>` : ""}</figcaption>` : "";
    if (layout === "full") {
      return `<figure class="fig fig-full bleed" data-parallax>
  <div class="fig-full-media"><img src="${src}" alt="${esc(o.alt || "")}" loading="lazy"></div>
  ${o.quote ? `<blockquote class="fig-full-quote"><p>${inline(o.quote)}</p></blockquote>` : ""}
  ${cap}
</figure>`;
    }
    const cls = layout.replace(/-left$/, " fig-left").replace(/^/, "fig-");
    return `<figure class="fig ${cls}"><img src="${src}" alt="${esc(o.alt || "")}" loading="lazy">${cap}</figure>`;
  }
  if (name === "meme") {
    return `<figure class="fig fig-meme"><div class="meme"><img src="${args.trim()}" alt="${esc(o.alt || "")}" loading="lazy">${o.top ? `<span class="meme-t">${esc(o.top)}</span>` : ""}${o.bottom ? `<span class="meme-b">${esc(o.bottom)}</span>` : ""}</div>${o.caption ? `<figcaption>${inline(o.caption)}</figcaption>` : ""}</figure>`;
  }
  if (name === "signup") return signupBox(args || "Somebody always knows first.");
  if (name === "pull") {
    const side = /right/.test(args) ? "right" : "left";
    const text = inner.filter((l) => l.trim() && !/^cite:/i.test(l.trim())).join(" ").trim();
    return `<aside class="pull pull-${side}"><p>${inline(text)}</p>${o.cite ? `<cite>${inline(o.cite)}</cite>` : ""}</aside>`;
  }
  if (name === "stat") {
    const side = /left/.test(args) ? "left" : "right";
    return `<aside class="bigstat bigstat-${side}"><div class="v">${esc(o.value || "")}</div><div class="l">${inline(o.label || "")}</div></aside>`;
  }
  if (name === "scribble") {
    return `<aside class="scribble">${inline(inner.join(" ").trim())}</aside>`;
  }
  if (name === "gif") {
    const src = args.trim();
    const cap = o.caption ? `<figcaption>${inline(o.caption)}</figcaption>` : "";
    if (/\.(mp4|webm)$/i.test(src)) return `<figure class="fig fig-gif"><video src="${src}" autoplay muted loop playsinline preload="none" aria-label="${esc(o.alt || "")}"></video>${cap}</figure>`;
    if (/\.(gif|webp)$/i.test(src)) return `<figure class="fig fig-gif"><img src="${src}" alt="${esc(o.alt || "")}" loading="lazy">${cap}</figure>`;
    // Giphy id: play Giphy's MP4 rendition (lighter and more reliable than the iframe embed), credited to GIPHY
    const credit = ` <a class="credit" href="https://giphy.com/gifs/${esc(src)}" target="_blank" rel="noopener">via GIPHY</a>`;
    return `<figure class="fig fig-gif"><video src="https://media.giphy.com/media/${esc(src)}/giphy.mp4" autoplay muted loop playsinline preload="metadata" aria-label="${esc(o.alt || "Reaction GIF")}"></video><figcaption>${o.caption ? inline(o.caption) : ""}${credit}</figcaption></figure>`;
  }
  if (name === "chart") {
    const a = CURRENT.article;
    return `<figure class="fig fig-wide fig-data"><img src="/intel/img/${a.slug}.svg" alt="${esc(a.hero_alt || a.title)}" loading="lazy">${o.caption ? `<figcaption>${inline(o.caption)}</figcaption>` : ""}</figure>`;
  }
  return null;
}
function signupBox(headline, source = "article") {
  return `<div class="signup" id="weekly">
  <div class="signup-text">
    <h3>${esc(headline)}</h3>
    <p>What the filings say, before it's a headline. Free, and the first letter hasn't gone out yet.</p>
    <form data-subscribe data-source="${source}" class="invite-form" novalidate>
      <input type="email" name="email" placeholder="your email" autocomplete="email" required aria-label="Email address">
      <button type="submit">Break the seal</button>
    </form>
    <p class="signup-msg" role="status"></p>
  </div>
  <div class="signup-pic" aria-hidden="true"><img src="/images/invite/sealed-sq.jpg" alt="" loading="lazy"><img class="is-open" src="/images/invite/open-sq.jpg" alt="" loading="lazy"></div>
</div>`;
}

function markdown(src) {
  const lines = src.replace(/\r/g, "").split("\n");
  const html = [];
  let i = 0;
  const headings = [];
  const slugify = (t) => t.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    // ::: callout blocks  (:::takeaways Title / :::note Title ... :::)
    const box = line.match(/^:::(\w+)\s*(.*)$/);
    if (box) {
      const inner = [];
      i++;
      while (i < lines.length && !/^:::\s*$/.test(lines[i])) inner.push(lines[i++]);
      i++;
      const special = mediaBlock(box[1], box[2], inner);
      if (special !== null) { html.push(special); continue; }
      const title = box[2] ? `<p class="box-title">${inline(box[2])}</p>` : "";
      html.push(`<div class="box box-${box[1]}">${title}${markdown(inner.join("\n")).html}</div>`);
      continue;
    }

    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const text = inline(h[2]);
      const id = slugify(h[2]);
      if (level === 2) headings.push({ id, text: h[2] });
      html.push(`<h${level} id="${id}">${text}</h${level}>`);
      i++; continue;
    }

    if (/^---+\s*$/.test(line)) { html.push("<hr>"); i++; continue; }

    if (line.startsWith(">")) {
      const q = [];
      while (i < lines.length && lines[i].startsWith(">")) q.push(lines[i++].replace(/^>\s?/, ""));
      html.push(`<blockquote>${markdown(q.join("\n")).html}</blockquote>`);
      continue;
    }

    if (/^\|.*\|\s*$/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      const align = cells(rows[1]).map((c) => (c.endsWith(":") ? "right" : "left"));
      html.push(
        `<div class="table-wrap"><table><thead><tr>${head.map((c, k) => `<th style="text-align:${align[k]}">${inline(c)}</th>`).join("")}</tr></thead><tbody>` +
          body.map((r) => `<tr>${r.map((c, k) => `<td style="text-align:${align[k]}">${inline(c)}</td>`).join("")}</tr>`).join("") +
          `</tbody></table></div>`
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      while (i < lines.length && (ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/).test(lines[i])) {
        items.push(lines[i++].replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, ""));
      }
      const tag = ordered ? "ol" : "ul";
      html.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${tag}>`);
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,4}\s|:::|>|\||\s*[-*]\s|\s*\d+\.\s|---)/.test(lines[i])) para.push(lines[i++]);
    if (para.length) html.push(`<p>${inline(para.join(" "))}</p>`);
    else i++;
  }
  return { html: html.join("\n"), headings };
}

// ---------------------------------------------------------------- hero graphic
// A bar chart of `chart:` items ("Label | value"), or a big stat if there's no chart.
function heroSvg(a) {
  const W = 1200, H = 630;
  const accent = catColor(a.category);
  const items = (a.chart || []).map((s) => {
    const [label, val] = s.split("|").map((x) => x.trim());
    return { label, val: parseFloat(val) };
  });
  const grid = [];
  for (let x = 0; x <= W; x += 60) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}"/>`);
  for (let y = 0; y <= H; y += 60) grid.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);

  let chart = "";
  // Timeline variant: `timeline:` items "Date | Label | done" (third field optional; "now" highlights)
  const tl = (a.timeline || []).map((s) => {
    const [date, label, state] = s.split("|").map((x) => x.trim());
    return { date, label, state: state || "" };
  });
  if (tl.length) {
    const left = 620, top = 120, rowH = Math.min(78, 440 / tl.length);
    chart += `<text x="${left}" y="${top - 34}" class="cap">${esc(a.chart_title || "")}</text>`;
    chart += `<line x1="${left + 8}" y1="${top + 10}" x2="${left + 8}" y2="${top + (tl.length - 1) * rowH + 10}" stroke="#374151" stroke-width="3"/>`;
    tl.forEach((d, k) => {
      const y = top + k * rowH + 10;
      const hot = d.state === "now";
      const done = d.state === "done";
      const col = hot ? "#FBBF24" : done ? accent : "#6B7280";
      chart += `<circle cx="${left + 8}" cy="${y}" r="${hot ? 11 : 8}" fill="${done || hot ? col : "#0B1220"}" stroke="${col}" stroke-width="3"/>`;
      chart += `<text x="${left + 36}" y="${y - 4}" class="val" fill="${col}">${esc(d.date)}</text>`;
      chart += `<text x="${left + 36}" y="${y + 22}" class="note" style="font-size:17px;fill:#D1D5DB">${esc(d.label)}</text>`;
    });
  }
  if (items.length) {
    const max = Math.max(...items.map((d) => Math.abs(d.val)), 1);
    const left = 600, right = 1130, top = 120, rowH = Math.min(62, 400 / items.length);
    const zero = a.chart_negative === "true" ? right : left;
    chart += `<text x="${left}" y="${top - 34}" class="cap">${esc(a.chart_title || "")}</text>`;
    items.forEach((d, k) => {
      const y = top + k * rowH;
      const w = (Math.abs(d.val) / max) * (right - left - 260);
      const neg = d.val < 0;
      const color = neg ? "#F87171" : "#34D399";
      const x = left + 165;
      chart += `<text x="${left}" y="${y + rowH * 0.55}" class="lbl">${esc(d.label)}</text>`;
      chart += `<rect x="${x}" y="${y + rowH * 0.18}" width="${Math.max(w, 3).toFixed(1)}" height="${(rowH * 0.5).toFixed(1)}" rx="4" fill="${color}" opacity="0.9"/>`;
      chart += `<text x="${(x + Math.max(w, 3) + 10).toFixed(1)}" y="${y + rowH * 0.55}" class="val" fill="${color}">${d.val > 0 && a.chart_signed !== "no" ? "+" : ""}${d.val}${a.chart_unit ?? "%"}</text>`;
    });
    if (a.chart_note) chart += `<text x="${left}" y="${top + items.length * rowH + 30}" class="note">${esc(a.chart_note)}</text>`;
  }

  const statBlock = a.hero_stat
    ? `<text x="60" y="${(items.length || tl.length) ? 330 : 360}" class="stat" fill="${a.hero_stat.trim().startsWith("-") ? "#F87171" : accent}">${esc(a.hero_stat)}</text>
       <text x="64" y="${(items.length || tl.length) ? 380 : 410}" class="statlbl">${esc(a.hero_stat_label || "")}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(a.title)}">
  <defs>
    <radialGradient id="g1" cx="0.12" cy="0.1" r="0.8"><stop offset="0" stop-color="${accent}" stop-opacity="0.35"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.95" cy="0.9" r="0.7"><stop offset="0" stop-color="#8B5CF6" stop-opacity="0.35"/><stop offset="1" stop-color="#8B5CF6" stop-opacity="0"/></radialGradient>
    <style>
      .cap{font:700 15px Inter,Arial,sans-serif;letter-spacing:.14em;fill:#9CA3AF;text-transform:uppercase}
      .lbl{font:700 22px Inter,Arial,sans-serif;fill:#E5E7EB}
      .val{font:800 22px Inter,Arial,sans-serif}
      .note{font:500 14px Inter,Arial,sans-serif;fill:#6B7280}
      .stat{font:900 150px 'Playfair Display',Georgia,serif}
      .statlbl{font:600 22px Inter,Arial,sans-serif;fill:#D1D5DB}
      .brand{font:900 26px 'Playfair Display',Georgia,serif;letter-spacing:.12em;fill:#F9FAFB}
      .kick{font:800 16px Inter,Arial,sans-serif;letter-spacing:.2em}
    </style>
  </defs>
  <rect width="${W}" height="${H}" fill="#0B1220"/>
  <rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>
  <g stroke="#34D399" stroke-opacity="0.06">${grid.join("")}</g>
  <text x="60" y="84" class="brand">WEED EQUITY</text>
  <text x="60" y="122" class="kick" fill="${accent}">${esc((a.kicker || a.category || "").toUpperCase())}</text>
  ${statBlock}
  ${chart}
  <rect x="0" y="${H - 6}" width="${W}" height="6" fill="${accent}"/>
</svg>`;
}

// ---------------------------------------------------------------- shared chrome
const NAV = (active = "") => `
    <header class="bg-gray-900/80 backdrop-blur-lg sticky top-0 z-50 border-b border-color">
        <nav class="container mx-auto px-6 py-4 flex justify-between items-center">
            <a href="/index.html" class="font-display text-2xl md:text-3xl font-bold tracking-wider">WEED EQUITY</a>
            <div class="hidden md:flex items-center space-x-8">
                <a href="/market-intel.html" class="text-sm ${active === "intel" ? "font-bold text-emerald-400" : "font-medium text-gray-300"} hover:text-white transition-colors">Market Intel</a>
                <a href="/index.html#research" class="text-sm font-medium text-gray-300 hover:text-white transition-colors">Deep Dives</a>
                <a href="/weq.html" class="text-sm font-medium text-gray-300 hover:text-white transition-colors">WEQ20 Index</a>
                <a id="navLogin" href="/login.html" class="text-sm font-medium text-gray-300 hover:text-white transition-colors">Login</a>
                <button id="navLogout" class="hidden text-sm font-medium text-gray-300 hover:text-white transition-colors">Logout</button>
                <a href="/login.html?mode=signup" class="bg-emerald-500 hover:bg-emerald-600 text-black font-bold py-2 px-5 rounded-md transition-colors text-sm">JOIN FREE</a>
            </div>
            <a id="navLoginMobile" href="/login.html" class="md:hidden text-sm font-semibold text-emerald-400">Login</a>
            <button id="navLogoutMobile" class="hidden"></button>
        </nav>
    </header>`;

const FOOTER = `
    <footer class="bg-black py-16">
        <div class="container mx-auto px-6">
            <div class="grid grid-cols-1 md:grid-cols-4 gap-8">
                <div class="col-span-1 md:col-span-2">
                    <h4 class="font-display text-xl font-bold mb-4">WEED EQUITY</h4>
                    <p class="text-gray-400 text-sm max-w-md">Independent research and market intelligence on cannabis equities, policy and capital markets.</p>
                </div>
                <div>
                    <h4 class="text-lg font-semibold mb-4">Quick Links</h4>
                    <ul class="space-y-2 text-sm">
                        <li><a href="/market-intel.html" class="text-gray-400 hover:text-white">Market Intel</a></li>
                        <li><a href="/index.html#research" class="text-gray-400 hover:text-white">Deep Dives</a></li>
                        <li><a href="/weq.html" class="text-gray-400 hover:text-white">WEQ20 Index</a></li>
                        <li><a href="/about.html" class="text-gray-400 hover:text-white">About Us</a></li>
                        <li><a href="/privacy.html" class="text-gray-400 hover:text-white">Privacy</a></li>
                        <li><a href="/feed.xml" class="text-gray-400 hover:text-white">RSS</a></li>
                    </ul>
                </div>
                <div>
                    <h4 class="text-lg font-semibold mb-4">Reach Us</h4>
                    <ul class="space-y-2 text-sm text-gray-400">
                        <li><i class="fas fa-envelope mr-2"></i> hi@weedequity.com</li>
                    </ul>
                </div>
            </div>
            <div class="mt-12 border-t border-color pt-8 text-center text-sm text-gray-500">
                <p>&copy; <span class="js-year">${new Date().getFullYear()}</span> Weed Equity. All rights reserved. Nothing on this site is financial advice.</p>
            </div>
        </div>
    </footer>`;

const HEAD = ({ title, description, url, image, type = "website", extra = "" }) => `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="${type}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${url}">
    ${image ? `<meta property="og:image" content="${image}">` : ""}
    <meta name="twitter:card" content="summary_large_image">
    <link rel="alternate" type="application/rss+xml" title="Weed Equity" href="${SITE}/feed.xml">
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=Inter:wght@400;500;600;700;800&family=Anton&family=Caveat:wght@600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <link rel="stylesheet" href="/assets/css/intel.css">
    <link rel="stylesheet" href="/assets/css/invite.css">
    ${extra}
    <script defer src="/assets/js/analytics.js"></script>
    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7843425746194989" crossorigin="anonymous"></script>
</head>`;

// ---------------------------------------------------------------- article page
function heroHeader(a, img) {
  const meta = `
                        <div class="flex items-center gap-3 text-xs font-bold uppercase tracking-widest">
                            <a href="/market-intel.html" class="text-gray-400 hover:text-white">Market Intel</a><span class="text-gray-600">/</span>
                            <span style="color:${catColor(a.category)}">${esc(a.category)}</span>
                            ${a.breaking === "true" ? '<span class="pill-live">Developing</span>' : ""}
                        </div>
                        <h1 class="font-display text-4xl md:text-5xl lg:text-6xl font-black mt-4 leading-tight">${esc(a.title)}</h1>
                        <p class="mt-5 text-lg md:text-xl text-gray-200 leading-relaxed">${inline(a.dek)}</p>
                        <div class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-300">
                            <span>By <strong class="text-white">${esc(a.author || "Weed Equity Research")}</strong></span>
                            <span>·</span><time datetime="${a.date}">${fmtDate(a.date)}</time>
                            ${a.updated ? `<span>·</span><span>Updated ${fmtDate(a.updated)}</span>` : ""}
                            <span>·</span><span>${a.minutes} min read</span>
                        </div>
                        <div class="mt-6 flex gap-3">
                            <button id="saveBtn" class="btn-ghost"><i class="fa-regular fa-bookmark"></i><span id="saveBtnText">Save</span></button>
                            <button class="btn-ghost js-copy"><i class="fas fa-link"></i><span>Copy link</span></button>
                        </div>`;
  if (a.hero_image) {
    return `<header class="art-hero art-hero-img" data-parallax>
                <div class="art-hero-media"><img src="${a.hero_image}" alt="${esc(a.hero_image_alt || "")}" fetchpriority="high"></div>
                <div class="art-hero-shade"></div>
                <div class="relative container mx-auto px-6 max-w-6xl pt-40 md:pt-64 pb-12 md:pb-16">
                    <div class="max-w-3xl">${meta}
                    </div>
                </div>
            </header>`;
  }
  return `<header class="art-hero">
                <div class="container mx-auto px-6 max-w-6xl py-12 md:py-16 grid lg:grid-cols-12 gap-10 items-center">
                    <div class="lg:col-span-6">${meta}
                    </div>
                    <div class="lg:col-span-6">
                        <img src="${img}" alt="${esc(a.hero_alt || a.title)}" class="w-full rounded-xl border border-color shadow-2xl" width="1200" height="630">
                    </div>
                </div>
            </header>`;
}

function articlePage(a, all) {
  const url = `${SITE}/intel/${a.slug}.html`;
  const img = `/intel/img/${a.slug}.svg`;
  const related = all.filter((x) => x.slug !== a.slug).slice(0, 3);
  const toc = a.headings.length > 2
    ? `<div><h4 class="side-h">In this analysis</h4><ol class="toc">${a.headings.map((h) => `<li><a href="#${h.id}">${inline(h.text)}</a></li>`).join("")}</ol></div>`
    : "";
  const sources = (a.sources || []).length
    ? `<section class="sources"><h2 id="sources">Sources</h2><ol>${a.sources.map((s) => {
        const [label, href] = s.split("|").map((x) => x.trim());
        return `<li>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label)}</li>`;
      }).join("")}</ol></section>`
    : "";
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: a.title,
    description: a.dek,
    datePublished: a.date,
    dateModified: a.updated || a.date,
    author: { "@type": "Organization", name: a.author || "Weed Equity Research" },
    publisher: { "@type": "Organization", name: "Weed Equity" },
    mainEntityOfPage: url,
    image: [`${SITE}/intel/og/${a.slug}.jpg`],
    articleSection: a.category,
    keywords: a.keywords || undefined,
  };
  const crumbs = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Market Intel", item: `${SITE}/market-intel.html` },
      { "@type": "ListItem", position: 3, name: a.title, item: url },
    ],
  };
  const faqs = (a.faq || []).map((q) => { const [Q, A] = q.split("|").map((x) => x.trim()); return { Q, A }; });
  const faqLd = faqs.length ? { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faqs.map(({ Q, A }) => ({ "@type": "Question", name: Q, acceptedAnswer: { "@type": "Answer", text: A } })) } : null;
  const faqHtml = faqs.length ? `<section class="faq"><h2 id="faq">Quick answers</h2>${faqs.map(({ Q, A }) => `<details><summary>${esc(Q)}</summary><p>${inline(A)}</p></details>`).join("")}</section>` : "";

  return `${HEAD({
    title: `${a.seo_title || a.title} | Weed Equity`,
    description: a.description || a.dek,
    url,
    image: `${SITE}/intel/og/${a.slug}.jpg`,
    type: "article",
    extra: `<meta property="article:published_time" content="${a.date}">
    <meta property="article:section" content="${esc(a.category)}">
    <meta name="twitter:image" content="${SITE}/intel/og/${a.slug}.jpg">
    <script type="application/ld+json">${JSON.stringify(jsonld)}</script>
    <script type="application/ld+json">${JSON.stringify(crumbs)}</script>
    ${faqLd ? `<script type="application/ld+json">${JSON.stringify(faqLd)}</script>` : ""}`,
  })}
<body class="antialiased">
${NAV("intel")}
    <div id="progress" aria-hidden="true"></div>
    <main>
        <article data-article-slug="intel/${a.slug}.html">
            ${heroHeader(a, img)}

            <div class="bg-light pb-24">
                <div class="container mx-auto px-6 max-w-6xl">
                    <div class="py-12 grid grid-cols-1 lg:grid-cols-12 gap-12">
                        <div class="lg:col-span-8 article-content">
${a.html}
${faqHtml}
${signupBox("Get the next one before the market does", "article-end")}
${sources}
                            <p class="disclaimer">This article is for information only and is not investment advice. Weed Equity does not hold positions in the securities mentioned unless stated. Prices are closing quotes unless noted and may be delayed.</p>
                            <div class="cta">
                                <h3 class="font-display text-3xl font-bold text-emerald-400">Track the names in this story.</h3>
                                <p class="mt-3 text-lg text-gray-300">Create a free account to build a watchlist and save analysis like this for later.</p>
                                <a href="/login.html?mode=signup&next=${encodeURIComponent(`intel/${a.slug}.html`)}" class="inline-block mt-5 bg-emerald-500 hover:bg-emerald-600 text-black font-bold py-3 px-8 rounded-md transition-colors">Create a free account</a>
                            </div>
                        </div>
                        <aside class="lg:col-span-4">
                            <div class="sticky top-28 space-y-10">
                                ${toc}
                                <div>
                                    <h4 class="side-h">Share</h4>
                                    <div class="flex gap-3">
                                        <a class="share" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(a.title)}&url=${encodeURIComponent(url)}" aria-label="Share on X"><i class="fab fa-x-twitter"></i></a>
                                        <a class="share" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}" aria-label="Share on LinkedIn"><i class="fab fa-linkedin-in"></i></a>
                                        <button class="share js-copy" aria-label="Copy link"><i class="fas fa-link"></i></button>
                                    </div>
                                </div>
                                ${related.length ? `<div><h4 class="side-h">More intel</h4><div class="space-y-5">${related.map((r) => `
                                    <a href="/intel/${r.slug}.html" class="block group">
                                        <span class="text-xs font-bold uppercase" style="color:${catColor(r.category)}">${esc(r.category)}</span>
                                        <p class="font-semibold text-gray-200 group-hover:text-emerald-400 mt-1 leading-snug">${esc(r.title)}</p>
                                        <span class="text-xs text-gray-500">${fmtDate(r.date)}</span>
                                    </a>`).join("")}</div></div>` : ""}
                            </div>
                        </aside>
                    </div>
                </div>
            </div>
        </article>
    </main>
${FOOTER}
    <div id="toast" role="status"></div>
    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
    <script src="/assets/js/supabaseClient.js"></script>
    <script src="/assets/js/authNav.js"></script>
    <script src="/assets/js/article.js"></script>
    <script src="/assets/js/subscribe.js"></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------- plain pages (content/pages/*.html)
const PAGES = [
  { slug: "about", title: "About | Weed Equity", description: "Weed Equity is independent research on cannabis stocks, policy and capital markets. Who we are, how we work and how to reach us.", image: `${SITE}/intel/media/map/hero.jpg` },
  { slug: "privacy", title: "Privacy Policy | Weed Equity", description: "What weedequity.com collects, why, who handles it, how ads and cookies work here, and how to have your data deleted." },
];
// Google: a privacy policy page linked from the consent message must not carry ad code.
const noAds = (html) => html.replace(/^.*adsbygoogle\.js.*\n/m, "");
const plainPage = (p) => `${(p.slug === "privacy" ? noAds : (h) => h)(HEAD({ ...p, url: `${SITE}/${p.slug}.html` }))}
<body class="antialiased">
${NAV()}
    <main>
${fs.readFileSync(path.join(ROOT, "content/pages", `${p.slug}.html`), "utf8").trim()}
    </main>
${FOOTER}
    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
    <script src="/assets/js/supabaseClient.js"></script>
    <script src="/assets/js/authNav.js"></script>
</body>
</html>
`;

// ---------------------------------------------------------------- cards
const card = (a, { big = false } = {}) => `
                    <div class="bg-gray-900 rounded-lg overflow-hidden article-card border border-gray-800 hover:border-emerald-500/60 transition-colors" data-category="${esc((a.category || "").toLowerCase())}">
                        <a href="${a.href}" class="block group h-full">
                            <img src="${a.image}" alt="" class="w-full aspect-[1200/630] object-cover" loading="lazy">
                            <div class="p-6">
                                <div class="flex items-center justify-between text-xs font-bold uppercase">
                                    <span style="color:${catColor(a.category)}">${esc(a.category)}</span>
                                    <span class="text-gray-500 normal-case font-medium">${fmtDate(a.date)}</span>
                                </div>
                                <h3 class="font-display text-2xl font-bold mt-2 group-hover:text-emerald-400 transition-colors leading-snug">${esc(a.title)}</h3>
                                <p class="text-gray-400 mt-3 text-sm leading-relaxed">${esc(a.dek)}</p>
                            </div>
                        </a>
                    </div>`;

function replaceBetween(file, name, html) {
  const p = path.join(ROOT, file);
  const src = fs.readFileSync(p, "utf8");
  const start = `<!-- ARTICLES:${name}:START -->`;
  const end = `<!-- ARTICLES:${name}:END -->`;
  const i = src.indexOf(start), j = src.indexOf(end);
  if (i < 0 || j < 0) throw new Error(`${file}: missing ${start} / ${end} markers`);
  fs.writeFileSync(p, src.slice(0, i + start.length) + "\n" + html + "\n" + src.slice(j));
}

// ---------------------------------------------------------------- build
function build() {
  fs.mkdirSync(IMG, { recursive: true });
  const files = fs.readdirSync(CONTENT).filter((f) => f.endsWith(".md"));
  const articles = files.map((f) => {
    const { meta, body } = parseFrontMatter(fs.readFileSync(path.join(CONTENT, f), "utf8"), f);
    for (const k of ["title", "slug", "date", "category", "dek"]) if (!meta[k]) throw new Error(`${f}: missing "${k}"`);
    if (meta.draft === "true") return null;
    CURRENT.article = meta;
    const { html, headings } = markdown(body);
    const words = body.split(/\s+/).filter(Boolean).length;
    return { ...meta, html, headings, minutes: Math.max(1, Math.round(words / 230)), href: `/intel/${meta.slug}.html`, image: meta.card_image || meta.hero_image || `/intel/img/${meta.slug}.svg` };
  }).filter(Boolean).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  // Older hand-built pages that still deserve a slot in the lists.
  const legacy = JSON.parse(fs.readFileSync(path.join(CONTENT, "legacy.json"), "utf8"));
  const listed = [...articles, ...legacy].sort((a, b) => (a.date < b.date ? 1 : -1));

  for (const a of articles) {
    fs.writeFileSync(path.join(IMG, `${a.slug}.svg`), heroSvg(a));
    fs.writeFileSync(path.join(OUT, `${a.slug}.html`), articlePage(a, articles));
  }

  // index for the dashboard (saved-article titles)
  fs.writeFileSync(path.join(OUT, "articles.json"), JSON.stringify(
    listed.map(({ title, href, category, date, dek, slug, kicker, image, hero_stat, hero_stat_label, legacy }) => ({ title, href: href.replace(/^\//, ""), category, date, dek, slug, kicker, image, hero_stat, hero_stat_label, legacy })), null, 2));

  // Market Intel: featured + grid + category filters
  const [feat, ...rest] = listed;
  const cats = [...new Set(listed.map((a) => (a.category || "").toLowerCase()))];
  replaceBetween("market-intel.html", "FEATURED", `
        <section class="relative bg-gray-900 text-white border-b border-color">
            <div class="container mx-auto grid grid-cols-1 lg:grid-cols-2 items-center">
                <div class="px-6 lg:px-12 py-16 flex flex-col justify-center">
                    <span class="text-xs font-bold uppercase tracking-widest" style="color:${catColor(feat.category)}">Latest · ${esc(feat.category)}</span>
                    <h1 class="font-display text-4xl md:text-5xl font-black mt-3 leading-tight">${esc(feat.title)}</h1>
                    <p class="mt-4 text-lg text-gray-300">${esc(feat.dek)}</p>
                    <p class="mt-3 text-sm text-gray-500">${fmtDate(feat.date)}</p>
                    <a href="${feat.href}" class="bg-emerald-500 hover:bg-emerald-600 text-black font-bold py-3 px-8 rounded-md transition-colors mt-8 self-start">Read the analysis</a>
                </div>
                <div class="px-6 lg:px-12 pb-12 lg:py-12"><a href="${feat.href}"><img src="${feat.image}" alt="" class="w-full rounded-xl border border-color shadow-2xl"></a></div>
            </div>
        </section>`);
  replaceBetween("market-intel.html", "FILTERS", `
                <div class="flex flex-wrap justify-center gap-2 md:gap-4 mb-12">
                    <button class="filter-btn bg-emerald-500 text-black font-semibold py-2 px-5 rounded-md text-sm" data-filter="all">All Intel</button>
${cats.map((c) => `                    <button class="filter-btn bg-gray-700 text-gray-200 font-semibold py-2 px-5 rounded-md text-sm" data-filter="${esc(c)}">${esc(c[0].toUpperCase() + c.slice(1))}</button>`).join("\n")}
                </div>`);
  replaceBetween("market-intel.html", "GRID", rest.map((a) => card(a)).join("\n") || '<p class="text-gray-400 col-span-full text-center">More analysis is on the way.</p>');

  // Homepage: latest three
  replaceBetween("index.html", "LATEST", listed.slice(0, 3).map((a) => card(a, { big: true })).join("\n"));

  // RSS
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Weed Equity</title><link>${SITE}</link><description>Cannabis equities, policy and capital markets.</description>
<atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
${articles.map((a) => `<item><title>${esc(a.title)}</title><link>${SITE}${a.href}</link><guid>${SITE}${a.href}</guid><pubDate>${new Date(a.date + "T12:00:00Z").toUTCString()}</pubDate><category>${esc(a.category)}</category><description>${esc(a.dek)}</description></item>`).join("\n")}
</channel></rss>
`;
  fs.writeFileSync(path.join(ROOT, "feed.xml"), rss);

  for (const p of PAGES) fs.writeFileSync(path.join(ROOT, `${p.slug}.html`), plainPage(p));

  // Sitemap
  const pages = ["", "market-intel.html", "weq.html", "join.html", "about.html", "privacy.html", "report-rescheduling.html", "report-ancillary.html", "article-florida.html"];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE}/${p}</loc></url>`).join("\n")}
${articles.map((a) => `<url><loc>${SITE}${a.href}</loc><lastmod>${a.updated || a.date}</lastmod></url>`).join("\n")}
</urlset>
`;
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap);

  console.log(`Built ${articles.length} article(s); ${listed.length} listed.`);
  for (const a of articles) console.log(`  /intel/${a.slug}.html  (${a.minutes} min, ${a.date})`);
}

build();
