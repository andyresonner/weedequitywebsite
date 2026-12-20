// Shared behaviour for generated article pages: save, copy link, reading progress, TOC highlight.
(function () {
  const sb = window.WE?.sb;
  const article = document.querySelector("article[data-article-slug]");
  const slug = article?.getAttribute("data-article-slug");
  const saveBtn = document.getElementById("saveBtn");
  const saveText = document.getElementById("saveBtnText");
  const toastEl = document.getElementById("toast");

  let toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  // ---- save / unsave
  function setSaved(saved) {
    if (!saveBtn) return;
    saveBtn.classList.toggle("saved", saved);
    saveText.textContent = saved ? "Saved" : "Save";
    saveBtn.querySelector("i").className = saved ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark";
  }

  async function isSaved(userId) {
    const { data } = await sb.from("saved_articles").select("id").eq("user_id", userId).eq("article_slug", slug).limit(1);
    return !!(data && data.length);
  }

  async function init() {
    if (!sb || !saveBtn) return;
    const { data } = await sb.auth.getUser();
    if (data?.user) setSaved(await isSaved(data.user.id));
  }

  saveBtn?.addEventListener("click", async () => {
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data?.user) {
      window.location.href = `/login.html?next=${encodeURIComponent(slug)}`;
      return;
    }
    saveBtn.disabled = true;
    try {
      if (await isSaved(data.user.id)) {
        const { error } = await sb.from("saved_articles").delete().eq("user_id", data.user.id).eq("article_slug", slug);
        if (error) throw error;
        setSaved(false); toast("Removed from your saved articles");
      } else {
        const { error } = await sb.from("saved_articles").insert({ user_id: data.user.id, article_slug: slug });
        if (error) throw error;
        setSaved(true); toast("Saved to your dashboard");
      }
    } catch (e) {
      toast("Couldn't update. Try again.");
    } finally {
      saveBtn.disabled = false;
    }
  });

  // ---- copy link
  document.querySelectorAll(".js-copy").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(window.location.href.split("#")[0]); toast("Link copied"); }
    catch { toast("Copy failed"); }
  }));

  // ---- reading progress + TOC highlight
  const bar = document.getElementById("progress");
  const body = document.querySelector(".article-content");
  const tocLinks = [...document.querySelectorAll(".toc a")];
  const heads = tocLinks.map((a) => document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)))).filter(Boolean);
  function onScroll() {
    if (bar && body) {
      const r = body.getBoundingClientRect();
      const pct = Math.min(1, Math.max(0, (window.innerHeight - r.top) / (r.height + window.innerHeight * 0.3)));
      bar.style.width = (pct * 100).toFixed(1) + "%";
    }
    let current = 0;
    heads.forEach((h, k) => { if (h.getBoundingClientRect().top < 140) current = k; });
    tocLinks.forEach((a, k) => a.classList.toggle("active", k === current));
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  init();
})();

// ---- full-bleed bands + parallax
(function () {
  const bleeds = [...document.querySelectorAll(".bleed")];
  function sizeBleeds() {
    const vw = document.documentElement.clientWidth;
    bleeds.forEach((el) => {
      el.style.marginLeft = "0"; el.style.width = "auto";
      const left = el.getBoundingClientRect().left;
      el.style.marginLeft = -left + "px"; el.style.width = vw + "px";
    });
  }
  sizeBleeds();
  window.addEventListener("resize", sizeBleeds);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const items = [...document.querySelectorAll("[data-parallax]")].map((el) => ({
    el, media: el.querySelector(".art-hero-media, .fig-full-media"), hero: el.classList.contains("art-hero"),
  })).filter((x) => x.media);
  if (reduce || !items.length) return;
  let ticking = false;
  function frame() {
    const vh = window.innerHeight;
    items.forEach(({ el, media, hero }) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      if (hero) { media.style.transform = `translate3d(0, ${(-r.top * 0.35).toFixed(1)}px, 0) scale(1.06)`; return; }
      const p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2); // -1..1
      media.style.transform = `translate3d(0, ${(p * r.height * 0.12).toFixed(1)}px, 0)`;
    });
    ticking = false;
  }
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
  frame();
})();
