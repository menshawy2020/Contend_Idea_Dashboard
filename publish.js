/* Publish queue: finished videos from the "Ready to Publish" folder, reviewed on the Daily report page and scheduled
   through Buffer by the laptop helper. This file only edits captions/time and moves a platform between
   review <-> approved and failed -> review, always through the database functions (compare-and-set). */
(function () {
  "use strict";
  var PL = [["instagram", "Instagram"], ["tiktok", "TikTok"]];
  var ST = {
    review: ["جاهز للمراجعة", "#e0b25a"], approved: ["جاري الجدولة…", "#7aa7d6"], scheduling: ["جاري الجدولة…", "#7aa7d6"],
    scheduled: ["مجدول", "#9d7bff"], awaiting_mobile: ["مستني تكمّل النشر من الموبايل", "#ff9f43"], published: ["منشور", "#2f9e68"], failed: ["فشل", "#e5484d"]
  };
  var sb = null, rows = [], busy = {}, msgs = {}, drafts = {}, box = null, btn = null, started = false;
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var st = function (r, p) { return ((r.data.platforms || {})[p] || {}).state || "review"; };
  var open = function (r) { return PL.some(function (x) { var s = st(r, x[0]); return s !== "published" || Date.now() - Date.parse(((r.data.platforms || {})[x[0]] || {}).publishedAt || 0) < 2 * 864e5; }); };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  function localInput(iso) { if (!iso) return ""; var d = new Date(iso); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function cairo(iso) { try { return new Date(iso).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" }); } catch (e) { return iso; } }

  function load() {
    return sb.from("publish_items").select("id,data").then(function (r) {
      if (r.error) { rows = []; msgs._ = "قائمة النشر مش متاحة لسه (" + r.error.message + ")"; }
      else { rows = (r.data || []).filter(function (x) { return x && x.data && x.data.platforms; }).sort(function (a, b) { return String(b.data.addedAt).localeCompare(String(a.data.addedAt)); }); msgs._ = ""; }
      render();
    });
  }
  function rpc(fn, args) { return sb.rpc(fn, args).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; }); }

  function draftOf(r) {
    var cap = function (p) { return (r.data.captions || {})[p] || ((r.data.platforms || {})[p] || {}).caption || ""; };
    if (!drafts[r.id]) drafts[r.id] = { instagram: cap("instagram"), tiktok: cap("tiktok"), dueAt: localInput(r.data.dueAt), pick: { instagram: true, tiktok: true } };
    return drafts[r.id];
  }
  function card(r) {
    var d = draftOf(r), D = r.data, editable = PL.some(function (x) { return st(r, x[0]) === "review"; });
    var plats = PL.map(function (x) {
      var p = x[0], s = st(r, p), info = (D.platforms || {})[p] || {}, lab = ST[s] || [s, "#888"], canEdit = s === "review";
      return '<div class="pb-plat" data-p="' + p + '"><div class="pb-row"><b>' + x[1] + '</b><span class="pb-badge" style="--c:' + lab[1] + '" data-state="' + s + '">' + lab[0] + "</span>" +
        (canEdit ? '<label class="pb-ck"><input type="checkbox" data-pick="' + p + '"' + (d.pick[p] ? " checked" : "") + "> انشر هنا</label>" : "") + "</div>" +
        '<textarea dir="auto" rows="4" data-cap="' + p + '"' + (canEdit ? "" : " readonly") + ' aria-label="كابشن ' + x[1] + '">' + esc(canEdit ? d[p] : info.caption || d[p]) + "</textarea>" +
        '<div class="pb-meta">' +
        (info.dueAt && s !== "review" ? "<span>🗓 " + esc(cairo(info.dueAt)) + "</span>" : "") +
        (info.bufferPostId ? "<span>Buffer: <code>" + esc(info.bufferPostId) + "</code></span>" : "") +
        (info.url ? '<a href="' + esc(info.url) + '" target="_blank" rel="noopener">افتح المنشور ↗</a>' : s === "published" ? "<span>اللينك لسه ما وصلش من Buffer</span>" : "") +
        (info.error ? '<span class="pb-err">' + esc(info.error) + "</span>" : "") +
        (info.unclear ? '<span class="pb-err">نتيجة المحاولة مش واضحة — هيتراجع Buffer قبل أي إعادة</span>' : "") + "</div>" +
        (s === "failed" ? '<button class="pb-retry" data-retry="' + p + '">إعادة المحاولة لـ ' + x[1] + " بس</button>" : "") +
        (s === "approved" ? '<button data-cancel="' + p + '">إلغاء قبل الجدولة</button>' : "") + "</div>";
    }).join("");
    var note = D.scheduleNote === "missing-key" ? '<p class="pb-warn">الموافقة اتسجلت، بس البرنامج اللي على اللابتوب محتاج مفتاح Buffer (BUFFER_API_KEY) عشان يجدول.</p>'
      : /^no-channel-/.test(D.scheduleNote || "") ? '<p class="pb-warn">مفيش حساب ' + esc(D.scheduleNote.slice(11)) + " متوصل في Buffer.</p>" : "";
    return '<article class="pb-card" data-id="' + esc(r.id) + '">' +
      '<video src="' + esc(D.videoUrl) + '" controls muted playsinline preload="metadata"></video>' +
      '<div class="pb-body"><h3 dir="auto">' + esc(D.title || D.fileName) + "</h3><small>" + esc(D.fileName) + (D.durationS ? " · " + Math.round(D.durationS) + "s" : "") + (D.ideaId ? " · " + esc(D.ideaId) : "") + (D.files && D.files.length > 1 ? " · نفس الفيديو بـ " + D.files.length + " أسماء" : "") + "</small>" +
      note + plats +
      (editable ? '<label class="pb-time">ميعاد النشر (بتوقيت جهازك)<input type="datetime-local" data-due value="' + esc(d.dueAt) + '"></label>' +
        '<div class="pb-row"><button class="pb-main" data-approve>وافق وجدول</button><button data-save>حفظ من غير جدولة</button></div>' : "") +
      '<p class="pb-msg" role="status">' + esc(msgs[r.id] || "") + "</p></div></article>";
  }
  function render() {
    var list = rows.filter(open);
    if (btn) { var n = rows.filter(function (r) { return PL.some(function (x) { return st(r, x[0]) === "review" || st(r, x[0]) === "failed"; }); }).length; btn.textContent = "📤 النشر" + (n ? " (" + n + ")" : ""); }
    if (!box) return;
    var active = document.activeElement && box.contains(document.activeElement) ? document.activeElement : null;
    if (active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT")) return; // don't wipe what you're typing
    box.innerHTML = '<div class="pb-head"><h2>جاهز للنشر</h2><span>' + list.length + " فيديو</span></div>" + (msgs._ ? '<p class="pb-warn">' + esc(msgs._) + "</p>" : "") +
      (list.length ? list.map(card).join("") : '<p class="pb-empty">مفيش فيديوهات مستنية. حط الفيديو النهائي في فولدر Ready to Publish على اللابتوب.</p>');
  }

  function missing(r, d) {
    var need = [], picked = PL.filter(function (x) { return d.pick[x[0]] && st(r, x[0]) === "review"; });
    if (!picked.length) need.push("اختار منصة واحدة على الأقل");
    picked.forEach(function (x) { if (!d[x[0]].trim()) need.push("كابشن " + x[1]); });
    if (!d.dueAt) need.push("ميعاد النشر");
    else if (new Date(d.dueAt).getTime() < Date.now() + 5 * 60000) need.push("ميعاد بعد 5 دقايق على الأقل من دلوقتي");
    return { need: need, picked: picked };
  }
  function act(e) {
    var t = e.target.closest("button"); if (!t || !box.contains(t)) return;
    var c = t.closest(".pb-card"); if (!c) return;
    var id = c.dataset.id, r = rows.find(function (x) { return x.id === id; }); if (!r || busy[id]) return;
    var d = draftOf(r), job;
    var setMsg = function (m) { msgs[id] = m; render(); };
    if (t.dataset.save !== undefined) job = rpc("ccs_publish_merge", { p_id: id, p_patch: { captions: { instagram: d.instagram, tiktok: d.tiktok }, dueAt: d.dueAt ? new Date(d.dueAt).toISOString() : null } }).then(function () { setMsg("اتحفظ."); });
    else if (t.dataset.approve !== undefined) {
      var m = missing(r, d);
      if (m.need.length) { setMsg("ناقص: " + m.need.join("، ")); return; }
      var due = new Date(d.dueAt).toISOString();
      job = rpc("ccs_publish_merge", { p_id: id, p_patch: { captions: { instagram: d.instagram, tiktok: d.tiktok }, dueAt: due } }).then(function () {
        return Promise.all(m.picked.map(function (x) { return rpc("ccs_publish_platform", { p_id: id, p_platform: x[0], p_from: ["review"], p_patch: { state: "approved", caption: d[x[0]].trim(), dueAt: due, approvedAt: new Date().toISOString(), error: null } }); }));
      }).then(function (res) {
        var skipped = res.filter(function (x) { return !x; }).length;
        delete drafts[id];
        setMsg(skipped ? "منصة اتغيّرت حالتها من جهاز تاني، ما اتعملهاش حاجة." : "اتوافق عليه — البرنامج اللي على اللابتوب هيجدوله في Buffer خلال دقيقة.");
      });
    } else if (t.dataset.retry) job = rpc("ccs_publish_platform", { p_id: id, p_platform: t.dataset.retry, p_from: ["failed"], p_patch: { state: "review" } }).then(function (x) { delete drafts[id]; setMsg(x ? "رجعت للمراجعة — راجع الكابشن والميعاد ووافق تاني." : "الحالة اتغيّرت من جهاز تاني."); });
    else if (t.dataset.cancel) job = rpc("ccs_publish_platform", { p_id: id, p_platform: t.dataset.cancel, p_from: ["approved"], p_patch: { state: "review" } }).then(function (x) { setMsg(x ? "اتلغت قبل الجدولة." : "البرنامج بدأ يجدولها بالفعل — مش هتتلغي من هنا."); });
    if (!job) return;
    busy[id] = true;
    job.catch(function (err) { msgs[id] = "حصلت مشكلة: " + err.message; }).then(function () { busy[id] = false; return load(); });
  }
  function input(e) {
    var c = e.target.closest(".pb-card"); if (!c) return;
    var r = rows.find(function (x) { return x.id === c.dataset.id; }); if (!r) return;
    var d = draftOf(r), t = e.target;
    if (t.dataset.cap && !t.readOnly) d[t.dataset.cap] = t.value;
    if (t.dataset.due !== undefined) d.dueAt = t.value;
    if (t.dataset.pick) d.pick[t.dataset.pick] = t.checked;
  }

  // mount the section on the Daily report page (#today), right under its header; React re-renders, so keep re-checking
  function mount() {
    var onToday = (location.hash || "").slice(1) === "today";
    var head = Array.prototype.find.call(document.querySelectorAll(".main .view-head, .main .empty"), function (h) { return /Daily report|No daily report/.test(h.textContent); });
    if (!onToday || !head) { if (box && box.parentNode) box.parentNode.removeChild(box); return; }
    if (!box) { box = document.createElement("section"); box.id = "publish-box"; box.dir = "rtl"; box.addEventListener("click", act); box.addEventListener("input", input); box.addEventListener("change", input); render(); }
    if (head.nextSibling !== box) head.parentNode.insertBefore(box, head.nextSibling);
  }
  function startPublish() {
    if (started) return; started = true;
    sb = window.__ccsSupabase;
    btn = document.createElement("button"); btn.id = "publish-open"; btn.textContent = "📤 النشر";
    btn.onclick = function () { location.hash = "today"; setTimeout(function () { mount(); if (box) box.scrollIntoView({ behavior: "smooth" }); }, 50); };
    document.body.appendChild(btn);
    var queued = false;
    new MutationObserver(function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; mount(); }); }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", mount);
    sb.channel("ccs-publish").on("postgres_changes", { event: "*", schema: "public", table: "publish_items" }, function () { load(); }).subscribe();
    document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
    load().then(mount);
  }
  var prev = window.__ccsPlanner;
  window.__ccsPlanner = function (s) { if (prev) prev(s); try { startPublish(); } catch (e) { console.error("publish panel", e); } };
  window.__ccsPublishDebug = { rows: function () { return rows; }, load: function () { return load(); } };
})();
