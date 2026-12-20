// Newsletter signup: any <form data-subscribe> saves the email to Supabase (newsletter_subscribers).
(function () {
  const sb = window.WE?.sb;
  const valid = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  document.querySelectorAll("form[data-subscribe]").forEach((form) => {
    const box = form.closest(".signup, section") || form.parentElement;
    let msg = box.querySelector(".signup-msg");
    if (!msg) { msg = document.createElement("p"); msg.className = "signup-msg"; msg.setAttribute("role", "status"); form.after(msg); }
    const say = (t, ok) => { msg.textContent = t; msg.className = "signup-msg " + (ok ? "ok" : "err"); };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type="email"]');
      const email = (input.value || "").trim().toLowerCase();
      if (!valid(email)) { say("That email doesn't look right. Check it and try again.", false); input.focus(); return; }
      const btn = form.querySelector("button");
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = "Subscribing…";
      try {
        if (!sb) throw new Error("offline");
        const { error } = await sb.from("newsletter_subscribers").insert({
          email, source: form.dataset.source || "site", page: location.pathname.slice(0, 200),
        });
        if (error && error.code !== "23505") throw error;
        box.classList.add("done");
        say(error ? "You're already on the list. See you Monday." : "You're in. The next WEQ Weekly lands Monday morning.", true);
        try { localStorage.setItem("weq_sub", "1"); } catch (_) {}
      } catch (err) {
        say("Something went wrong on our end. Try again in a minute.", false);
      } finally {
        btn.disabled = false; btn.textContent = label;
      }
    });
  });
})();
