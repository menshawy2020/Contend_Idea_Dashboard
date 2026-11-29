/* Creative Content Studio — sign-in gate + Supabase storage adapter.
   The dashboard (app.js) asks window.__ccsStore(callbacks) for its storage. */
(function () {
  "use strict";
  var cfg = window.CCS_CONFIG;
  var authEl = document.getElementById("auth");
  if (!window.supabase || !cfg) {
    authEl.innerHTML = '<div class="auth-wrap"><div class="auth-card"><h1>Can\'t load</h1><p>The sign-in library didn\'t load. Check your connection and refresh.</p></div></div>';
    return;
  }
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
  });
  window.__ccsSupabase = sb;
  var started = false;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function showLogin(msg) {
    authEl.innerHTML =
      '<div class="auth-wrap"><div class="auth-card">' +
      '<div class="kicker">Creative Content Studio</div><h1>Sign in</h1>' +
      '<p>Sign in with your email and password. You stay signed in on this device.</p>' +
      '<form id="f-pass"><input id="email" type="email" required autocomplete="email" placeholder="you@example.com" aria-label="Email">' +
      '<input id="pass" type="password" required autocomplete="current-password" placeholder="Password" aria-label="Password">' +
      '<button class="btn primary" type="submit">Sign in</button></form>' +
      '<div class="sep"></div>' +
      '<button class="btn ghost" type="button" id="b-link">No password yet / forgot it? Email me a sign-in link</button>' +
      '<p class="err" id="msg" role="status">' + (msg ? esc(msg) : "") + '</p></div></div>';
    var msgEl = document.getElementById("msg");
    var emailIn = document.getElementById("email");
    try { emailIn.value = localStorage.getItem("ccs-email") || ""; } catch (e) {}
    document.getElementById("f-pass").onsubmit = async function (ev) {
      ev.preventDefault();
      var email = emailIn.value.trim();
      try { localStorage.setItem("ccs-email", email); } catch (e) {}
      msgEl.className = "err"; msgEl.textContent = "Signing in…";
      var r = await sb.auth.signInWithPassword({ email: email, password: document.getElementById("pass").value });
      if (r.error) msgEl.textContent = r.error.message === "Invalid login credentials" ? "Wrong email or password. No password yet? Use the email link below once, then set one." : r.error.message;
    };
    document.getElementById("b-link").onclick = async function () {
      var email = emailIn.value.trim();
      if (!email) { msgEl.textContent = "Type your email first."; return; }
      msgEl.className = "err"; msgEl.textContent = "Sending…";
      var r = await sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false } });
      if (r.error) { msgEl.textContent = r.error.message; return; }
      msgEl.className = "err ok"; msgEl.textContent = "Check your inbox and click the link, then set a password (button at the bottom of the page).";
    };
  }

  function showBar(email) {
    var bar = document.createElement("div");
    bar.className = "auth-bar";
    bar.innerHTML = "<span>" + esc(email) + "</span>" +
      "<form class=\"pw\" hidden><input type=\"password\" autocomplete=\"new-password\" minlength=\"8\" placeholder=\"New password (8+)\" aria-label=\"New password\"><button type=\"submit\">Save</button></form>" +
      "<button type=\"button\" class=\"b-pw\">Set password</button><button type=\"button\" class=\"b-out\">Sign out</button>";
    var form = bar.querySelector(".pw"), input = form.querySelector("input"), bpw = bar.querySelector(".b-pw");
    bpw.onclick = function () { form.hidden = !form.hidden; if (!form.hidden) input.focus(); };
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      if (input.value.length < 8) { bpw.textContent = "8+ characters"; return; }
      var r = await sb.auth.updateUser({ password: input.value });
      input.value = ""; form.hidden = true;
      bpw.textContent = r.error ? "Failed: " + r.error.message : "Password saved ✓";
    };
    bar.querySelector(".b-out").onclick = async function () { await sb.auth.signOut(); location.reload(); };
    document.body.appendChild(bar);
  }

  // ---------- Supabase storage adapter (same interface as the artifact store) ----------
  function makeStore(cb) {
    var ideas = {}, reports = {}, pending = 0, notMember = false;
    var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
    function status(extra) {
      var s = { mode: "cloud", persistent: true, msg: pending ? "Saving…" : "Saved to cloud" };
      if (notMember) s = { mode: "cloud", persistent: false, error: true, msg: "This email isn't on the allowlist — nothing can be read or saved" };
      cb.onStatus(Object.assign(s, extra || {}));
    }
    function emitIdeas() { cb.onIdeas(Object.keys(ideas).map(function (k) { return ideas[k]; })); }
    function emitReports() { cb.onReports(Object.keys(reports).map(function (k) { return reports[k]; })); }

    async function loadAll() {
      var q = await Promise.all([
        sb.from("ideas").select("id,data"),
        sb.from("reports").select("date,data"),
        sb.from("app_settings").select("id,data").eq("id", cfg.settingsId).maybeSingle()
      ]);
      var err = q[0].error || q[1].error || q[2].error;
      if (err) { status({ msg: "Cloud error: " + err.message, error: true }); return; }
      ideas = {}; q[0].data.forEach(function (r) { ideas[r.id] = Object.assign({}, r.data, { id: r.id }); });
      reports = {}; q[1].data.forEach(function (r) { reports[r.date] = Object.assign({}, r.data, { date: r.date }); });
      notMember = !q[2].data && !q[0].data.length && !q[1].data.length;
      emitIdeas(); emitReports();
      cb.onSettings(Object.assign({ weeklyGoal: 4, monthlyGoal: 16, autoAdvance: true }, q[2].data ? q[2].data.data : {}));
      status();
    }

    function run(fn) {
      pending++; status();
      return fn().then(function (r) {
        pending--;
        if (r && r.error) { status({ msg: "Save failed: " + r.error.message, error: true }); throw r.error; }
        status(); return r;
      }, function (e) { pending--; status({ msg: "Save failed: " + (e && e.message || "network"), error: true }); throw e; });
    }

    var store = {
      mode: "cloud",
      saveIdea: function (i) { var d = clone(i); ideas[d.id] = d; return run(function () { return sb.from("ideas").upsert({ id: d.id, data: d }); }); },
      deleteIdea: function (id) { delete ideas[id]; return run(function () { return sb.from("ideas").delete().eq("id", id); }); },
      saveReport: function (r) { var d = clone(r); reports[d.date] = d; return run(function () { return sb.from("reports").upsert({ date: d.date, data: d }); }); },
      deleteReport: function (date) { delete reports[date]; return run(function () { return sb.from("reports").delete().eq("date", date); }); },
      saveSettings: function (s) { return run(function () { return sb.from("app_settings").upsert({ id: cfg.settingsId, data: clone(s) }); }); },
      bulk: async function (o) {
        o = o || {};
        if ((o.deleteIdeas || []).length) await run(function () { return sb.from("ideas").delete().in("id", o.deleteIdeas); });
        if ((o.deleteReports || []).length) await run(function () { return sb.from("reports").delete().in("date", o.deleteReports); });
        if ((o.ideas || []).length) await run(function () { return sb.from("ideas").upsert(o.ideas.map(function (i) { return { id: i.id, data: clone(i) }; })); });
        if ((o.reports || []).length) await run(function () { return sb.from("reports").upsert(o.reports.map(function (r) { return { date: r.date, data: clone(r) }; })); });
        await loadAll();
      }
    };

    // Live sync across devices + refresh when the tab comes back
    sb.channel("ccs-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "ideas" }, function (p) {
        if (p.eventType === "DELETE") delete ideas[p.old.id]; else ideas[p.new.id] = Object.assign({}, p.new.data, { id: p.new.id });
        emitIdeas();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "reports" }, function (p) {
        if (p.eventType === "DELETE") delete reports[p.old.date]; else reports[p.new.date] = Object.assign({}, p.new.data, { date: p.new.date });
        emitReports();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "app_settings" }, function (p) {
        if (p.new && p.new.id === cfg.settingsId) cb.onSettings(Object.assign({ weeklyGoal: 4, monthlyGoal: 16, autoAdvance: true }, p.new.data));
      })
      .subscribe();
    document.addEventListener("visibilitychange", function () { if (!document.hidden && !pending) loadAll(); });

    return loadAll().then(function () { return store; });
  }

  function startApp(session) {
    if (started) return;
    started = true;
    authEl.innerHTML = "";
    showBar(session.user.email || "");
    window.__ccsStore = makeStore;
    var s = document.createElement("script");
    s.src = "app.js?v=2";
    document.body.appendChild(s);
  }

  sb.auth.onAuthStateChange(function (_e, session) { if (session) startApp(session); });
  sb.auth.getSession().then(function (r) {
    if (r.data.session) startApp(r.data.session);
    else {
      var p = new URLSearchParams(location.search + "&" + location.hash.slice(1));
      showLogin(p.get("error_description") || "");
    }
  });
})();
