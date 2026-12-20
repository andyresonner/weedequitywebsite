// assets/js/authNav.js
// Logged out: "Login" link. Logged in: an account menu (avatar + dropdown) in place of the old Logout button.
(function () {
  if (!window.WE || !window.WE.sb) return;
  const sb = window.WE.sb;

  const els = {
    login: document.getElementById("navLogin"),
    logout: document.getElementById("navLogout"),
    loginMobile: document.getElementById("navLoginMobile"),
    logoutMobile: document.getElementById("navLogoutMobile"),
  };
  if (els.logout) els.logout.remove(); // the menu replaces it

  // one-time styles
  if (!document.getElementById("weq-acct-css")) {
    const css = document.createElement("style");
    css.id = "weq-acct-css";
    css.textContent = `
.weq-acct{position:relative}
.weq-acct-btn{display:flex;align-items:center;gap:.55rem;padding:.25rem .55rem .25rem .25rem;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:#e5e7eb;font:600 .82rem Inter,sans-serif;transition:border-color .15s,background .15s}
.weq-acct-btn:hover,.weq-acct.open .weq-acct-btn{border-color:rgba(52,211,153,.5);background:rgba(52,211,153,.06)}
.weq-av{width:28px;height:28px;border-radius:999px;display:grid;place-items:center;font:800 .72rem Inter,sans-serif;color:#062016;background:linear-gradient(135deg,#34D399,#A78BFA)}
.weq-acct-btn svg{width:12px;height:12px;opacity:.6;transition:transform .15s}
.weq-acct.open .weq-acct-btn svg{transform:rotate(180deg)}
.weq-menu{position:absolute;right:0;top:calc(100% + 10px);width:260px;background:#0E1626;border:1px solid rgba(255,255,255,.09);border-radius:14px;box-shadow:0 24px 60px -12px rgba(0,0,0,.7);padding:.4rem;opacity:0;transform:translateY(-6px) scale(.98);pointer-events:none;transition:opacity .14s,transform .14s;z-index:80}
.weq-acct.open .weq-menu{opacity:1;transform:none;pointer-events:auto}
.weq-menu-head{padding:.75rem .8rem .7rem;border-bottom:1px solid rgba(255,255,255,.07);margin-bottom:.3rem}
.weq-menu-head .e{font:600 .82rem Inter,sans-serif;color:#f9fafb;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.weq-menu-head .m{font:500 .7rem Inter,sans-serif;color:#6B7280;margin-top:.15rem}
.weq-menu a,.weq-menu button{display:flex;align-items:center;gap:.7rem;width:100%;text-align:left;padding:.55rem .8rem;border-radius:9px;color:#D1D5DB;font:500 .85rem Inter,sans-serif}
.weq-menu a:hover,.weq-menu button:hover{background:rgba(255,255,255,.05);color:#fff}
.weq-menu i{width:16px;text-align:center;color:#6B7280;font-size:.8rem}
.weq-menu hr{border:0;border-top:1px solid rgba(255,255,255,.07);margin:.3rem 0}
.weq-menu .out{color:#FCA5A5}.weq-menu .out i{color:#F87171}
.weq-menu kbd{margin-left:auto;font:600 .65rem Inter,sans-serif;color:#6B7280;border:1px solid rgba(255,255,255,.1);border-radius:5px;padding:.05rem .35rem}`;
    document.head.appendChild(css);
  }

  const initials = (email) => {
    const name = (email || "?").split("@")[0].replace(/[^a-zA-Z]/g, " ").trim().split(/\s+/);
    return ((name[0] || "?")[0] + (name[1] ? name[1][0] : "")).toUpperCase();
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  let menuEl = null;
  function buildMenu(user) {
    const since = user.created_at ? new Date(user.created_at).toLocaleDateString([], { month: "short", year: "numeric" }) : "";
    const wrap = document.createElement("div");
    wrap.className = "weq-acct";
    wrap.innerHTML = `
<button type="button" class="weq-acct-btn" aria-haspopup="menu" aria-expanded="false">
  <span class="weq-av">${esc(initials(user.email))}</span><span>Account</span>
  <svg viewBox="0 0 12 12" fill="none"><path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
</button>
<div class="weq-menu" role="menu">
  <div class="weq-menu-head"><div class="e">${esc(user.email)}</div><div class="m">Member${since ? " since " + since : ""}</div></div>
  <a href="/dashboard.html" role="menuitem"><i class="fas fa-gauge-high"></i>Terminal<kbd>G T</kbd></a>
  <a href="/dashboard.html#greenview" role="menuitem"><i class="fas fa-border-all"></i>GreenView heatmap</a>
  <a href="/dashboard.html#saved" role="menuitem"><i class="fas fa-bookmark"></i>Saved articles</a>
  <a href="/weq.html" role="menuitem"><i class="fas fa-chart-line"></i>WEQ20 Index</a>
  <hr>
  <a href="/dashboard.html#account" role="menuitem"><i class="fas fa-user-gear"></i>Account settings</a>
  <a href="mailto:intel@weedequity.com?subject=Help" role="menuitem"><i class="fas fa-life-ring"></i>Help &amp; support</a>
  <hr>
  <button type="button" class="out" role="menuitem" data-signout><i class="fas fa-arrow-right-from-bracket"></i>Log out</button>
</div>`;
    const btn = wrap.querySelector(".weq-acct-btn");
    const close = () => { wrap.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = !wrap.classList.contains("open");
      wrap.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    wrap.querySelector("[data-signout]").addEventListener("click", signOut);
    return wrap;
  }

  async function signOut() {
    await sb.auth.signOut();
    if (/dashboard|greenview/.test(location.pathname)) location.href = "/index.html";
    else refreshNav();
  }

  async function refreshNav() {
    const { data } = await sb.auth.getUser();
    const user = data?.user;
    if (user) {
      if (els.login) {
        els.login.style.display = "none";
        if (!menuEl) { menuEl = buildMenu(user); els.login.insertAdjacentElement("afterend", menuEl); }
      }
      if (els.loginMobile) { els.loginMobile.textContent = "Terminal"; els.loginMobile.href = "/dashboard.html"; }
      if (els.logoutMobile) { els.logoutMobile.textContent = "Log out"; els.logoutMobile.classList.remove("hidden"); }
    } else {
      if (menuEl) { menuEl.remove(); menuEl = null; }
      if (els.login) { els.login.style.display = ""; els.login.textContent = "Login"; els.login.href = "/login.html"; }
      if (els.loginMobile) { els.loginMobile.textContent = "Login"; els.loginMobile.href = "/login.html"; }
      if (els.logoutMobile) els.logoutMobile.classList.add("hidden");
    }
  }

  if (els.logoutMobile) els.logoutMobile.addEventListener("click", signOut);

  // "g t" shortcut jumps to the terminal when signed in
  let lastG = 0;
  document.addEventListener("keydown", (e) => {
    if (!menuEl || /input|textarea/i.test(document.activeElement?.tagName || "")) return;
    if (e.key === "g") lastG = Date.now();
    else if (e.key === "t" && Date.now() - lastG < 800) location.href = "/dashboard.html";
  });

  sb.auth.onAuthStateChange(() => refreshNav());
  refreshNav();
})();
