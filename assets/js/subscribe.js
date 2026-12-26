// Email signup: any <form data-subscribe> saves to Supabase (newsletter_subscribers), then breaks the seal.
(function () {
  const sb = window.WE?.sb;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // e.g. "join | tiktok": which form, then where the visit came from (set by analytics.js)
  const via = () => { try { const v = sessionStorage.getItem("weq_via"); return v ? " | " + v : ""; } catch (_) { return ""; } };
  const valid = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

  // Gold dust. A few motes at rest; a burst from the envelope when the seal breaks.
  function dust(scene, idle) {
    if (calm) return { burst() {} };
    const cv = document.createElement("canvas"), cx = cv.getContext("2d");
    cv.setAttribute("aria-hidden", "true"); scene.appendChild(cv);
    let W, H, seen = false, raf = 0; const P = [];
    const size = () => { const r = scene.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); };
    const mote = () => ({ x: W * (0.35 + Math.random() * 0.65), y: H * (0.2 + Math.random() * 0.8), vx: (Math.random() - 0.5) * 0.12, vy: -0.08 - Math.random() * 0.2, r: 0.5 + Math.random() * 1.2, life: 0, max: 300 + Math.random() * 400, g: 0 });
    const tick = () => {
      raf = 0; cx.clearRect(0, 0, W, H);
      while (P.length < idle) P.push(mote());
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i]; p.life++; p.vx += (Math.random() - 0.5) * 0.03; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.99;
        if (p.life > p.max) { P.splice(i, 1); continue; }
        cx.globalAlpha = Math.sin((p.life / p.max) * Math.PI) * 0.8;
        cx.fillStyle = p.c || "#E9C77B"; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 7); cx.fill();
      }
      if (seen && P.length) raf = requestAnimationFrame(tick);
    };
    size(); addEventListener("resize", size);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !raf) tick(); }).observe(scene);
    return { burst(fx, fy) {
      for (let i = 0; i < 170; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5, s = 1 + Math.random() * 4.2; P.push({ x: W * fx, y: H * fy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 0.6 + Math.random() * 1.9, life: 0, max: 110 + Math.random() * 190, g: 0.012, c: Math.random() < 0.35 ? "#7CE8B5" : "#F2CF82" }); }
      if (!raf) tick();
    } };
  }

  document.querySelectorAll("form[data-subscribe]").forEach((form) => {
    const invite = form.closest("[data-invite]");
    const box = invite || form.closest(".signup, section") || form.parentElement;
    let msg = box.querySelector(".signup-msg");
    if (!msg) { msg = document.createElement("p"); msg.className = "signup-msg"; msg.setAttribute("role", "status"); form.after(msg); }
    const say = (t, ok) => { msg.textContent = t; msg.className = "signup-msg " + (ok ? "ok" : "err"); };
    const gold = dust(invite || box.querySelector(".signup-pic") || box, invite ? 26 : 0);
    const small = matchMedia("(max-width: 767px)").matches;

    if (invite && !calm && matchMedia("(hover: hover)").matches) invite.addEventListener("mousemove", (e) => {
      const r = invite.getBoundingClientRect();
      invite.style.setProperty("--mx", ((0.5 - (e.clientX - r.left) / r.width) * 16).toFixed(1) + "px");
      invite.style.setProperty("--my", ((0.5 - (e.clientY - r.top) / r.height) * 10).toFixed(1) + "px");
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type="email"]');
      const email = (input.value || "").trim().toLowerCase();
      if (!valid(email)) { say("That address doesn't look right. Check it and try again.", false); input.focus(); return; }
      const btn = form.querySelector("button"), label = btn.textContent;
      btn.disabled = true; btn.textContent = "Opening…";
      try {
        if (!sb) throw new Error("offline");
        const { error } = await sb.from("newsletter_subscribers").insert({ email, source: (form.dataset.source || "site") + via(), page: location.pathname.slice(0, 200) });
        const again = error?.code === "23505";
        if (error && !again) throw error;
        if (invite) {
          const h = invite.querySelector("[data-in-title]"), p = invite.querySelector("[data-in-text]");
          if (again) { h.innerHTML = "We remember <em>you.</em>"; p.textContent = "You're already on the list. No need to knock twice."; }
          invite.classList.add("opened");
          h.focus({ preventScroll: true });
          setTimeout(() => gold.burst(small ? 0.5 : 0.67, small ? 0.45 : 0.62), 350);
        } else {
          box.classList.add("done");
          say(again ? "We remember you. You're already on the list." : "You're in. We'll write when it's worth opening.", true);
          setTimeout(() => gold.burst(0.5, 0.62), 300);
        }
        try { localStorage.setItem("weq_sub", "1"); } catch (_) {}
      } catch (err) {
        say("That didn't go through. Try again in a minute.", false);
      } finally { btn.disabled = false; btn.textContent = label; }
    });
  });
})();
