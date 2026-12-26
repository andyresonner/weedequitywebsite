// Vercel Web Analytics (cookieless) + where each visitor first came from, saved with newsletter signups.
(function () {
  if (!/(^|\.)weedequity\.com$/.test(location.hostname)) return;
  const q = new URLSearchParams(location.search);

  // First source of this visit: a ?utm_source= / ?ref= tag wins, then the referring site.
  try {
    if (!sessionStorage.getItem("weq_via")) {
      let via = q.get("utm_source") || q.get("ref") || "";
      if (!via && document.referrer) {
        const h = new URL(document.referrer).hostname.replace(/^www\./, "");
        if (!/(^|\.)weedequity\.com$/.test(h)) via = h;
      }
      sessionStorage.setItem("weq_via", via.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60) || "direct");
    }
  } catch (_) {}

  // Send only the path and campaign tags, never login tokens or anything else in the address.
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va("beforeSend", (e) => {
    const u = new URL(e.url), keep = new URLSearchParams();
    u.searchParams.forEach((v, k) => { if (/^utm_|^ref$/.test(k)) keep.set(k, v); });
    u.search = keep; u.hash = "";
    return { ...e, url: u.href };
  });
  const s = document.createElement("script");
  s.defer = true; s.src = "/_vercel/insights/script.js";
  document.head.appendChild(s);
})();
