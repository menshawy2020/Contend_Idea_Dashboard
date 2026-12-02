/* Planner: Creator Desk (Cravo) features on top of the shared ideas store. Writes go through store.patchIdea only. */
(function () {
  "use strict";
  var STATUS = ["Pending", "Planned", "Filmed", "Editing", "Ready to Publish", "Scheduled", "Published", "On Hold", "Skipped"];
  var AR = { "Pending": "فكرة", "Planned": "متخطط", "Filmed": "اتصوّر", "Editing": "مونتاج", "Ready to Publish": "جاهز للنشر", "Scheduled": "متجدول", "Published": "اتنشر", "On Hold": "متوقف", "Skipped": "متساب" };
  var COL = { "Pending": "#8f8d89", "Planned": "#7aa7d6", "Filmed": "#e0b25a", "Editing": "#b79cff", "Ready to Publish": "#4cc38a", "Scheduled": "#9d7bff", "Published": "#2f9e68", "On Hold": "#6f747c", "Skipped": "#4b4f55" };
  var HOOKS = ["محدش قالك إن ... ؟", "3 غلطات بتعملها في ... من غير ما تاخد بالك", "لو بتعمل ...، استنى قبل ما تكمل", "جربت ... لمدة 7 أيام، ودي النتيجة", "الفرق بين ... و ... في 30 ثانية", "أسهل طريقة عشان ...", "ده السبب الحقيقي إن ...", "متصرفش فلوس على ... قبل ما تشوف ده", "رأي غير شعبي: ...", "خطوة واحدة غيّرت ... عندي", "بسأل 100 واحد في الشارع: ...؟", "إزاي تعمل ... بأقل من ... جنيه"];
  var TABS = [["cal", "الكالندر"], ["next", "الجاي"], ["status", "الحالات"], ["scripts", "السكريبتات"], ["hooks", "الهوكات"]];
  var store = null, tab = "cal", month = new Date(), sel = null, form = null, draft = null, msg = "";
  month.setDate(1);
  var $ = function (q) { return root.querySelector(q); };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var p2 = function (n) { return String(n).padStart(2, "0"); };
  var ymd = function (d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); };
  var ideas = function () { return store.list().filter(function (i) { return !i.archived; }); };
  var byId = function (id) { return store.list().find(function (i) { return i.id === id; }); };
  var words = function (d) { return [d.hook, d.script, d.cta].join(" ").trim().split(/\s+/).filter(Boolean).length; };
  var stat = function (i) { return STATUS.indexOf(i.status) < 0 ? "Pending" : i.status; };

  var root = document.createElement("div"); root.id = "planner"; root.dir = "rtl"; root.hidden = true;
  var btn = document.createElement("button"); btn.id = "planner-open"; btn.textContent = "📅 Planner";
  btn.onclick = function () { root.hidden = false; render(); };

  function marks() {
    var m = {};
    ideas().forEach(function (i) {
      if (i.plannedDate) (m[i.plannedDate] = m[i.plannedDate] || []).push([i, "plannedDate"]);
      if (i.publishDate) (m[i.publishDate] = m[i.publishDate] || []).push([i, "publishDate"]);
    });
    return m;
  }
  function chip(i, kind) { return '<button class="pl-chip" style="--c:' + COL[stat(i)] + '" data-edit="' + esc(i.id) + '">' + (kind === "plannedDate" ? "🎬 " : kind ? "📤 " : "") + "<span dir=auto>" + esc(i.title) + "</span></button>"; }
  function vCal() {
    var m = marks(), first = new Date(month), off = (first.getDay() + 1) % 7, d0 = new Date(first); d0.setDate(1 - off);
    var n = Math.ceil((off + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7) * 7, out = "";
    ["س", "ح", "ن", "ت", "ر", "خ", "ج"].forEach(function (w) { out += '<div class="pl-wd">' + w + "</div>"; });
    for (var k = 0; k < n; k++) {
      var d = new Date(d0); d.setDate(d0.getDate() + k); var key = ymd(d);
      out += '<div class="pl-day' + (d.getMonth() !== first.getMonth() ? " out" : "") + (key === ymd(new Date()) ? " now" : "") + '" data-day="' + key + '"><button class="pl-n" data-add="' + key + '" aria-label="إضافة يوم ' + key + '">' + d.getDate() + "</button>" + (m[key] || []).map(function (x) { return chip(x[0], x[1]); }).join("") + "</div>";
    }
    return '<div class="pl-row"><button data-m="-1">→</button><b>' + first.toLocaleDateString("ar-EG-u-nu-latn", { month: "long", year: "numeric" }) + '</b><button data-m="1">←</button></div><div class="pl-cal">' + out + "</div>";
  }
  function vNext() {
    var t = ymd(new Date()), l = [];
    ideas().forEach(function (i) { ["plannedDate", "publishDate"].forEach(function (k) { if (i[k] >= t && !(k === "publishDate" && i.status === "Published") && !(k === "plannedDate" && i.filmed)) l.push([i[k], i, k]); }); });
    l.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    return l.length ? l.map(function (x) { return '<div class="pl-item"><time>' + x[0] + "</time>" + chip(x[1], x[2]) + "</div>"; }).join("") : "<p>مفيش مواعيد جاية.</p>";
  }
  function vStatus() {
    var all = ideas(), c = {}; all.forEach(function (i) { c[stat(i)] = (c[stat(i)] || 0) + 1; });
    return '<div class="pl-bar">' + STATUS.map(function (s) { return c[s] ? '<i style="background:' + COL[s] + ";width:" + c[s] / all.length * 100 + '%"></i>' : ""; }).join("") + "</div>" +
      STATUS.map(function (s) { return '<div class="pl-item" data-count="' + s + '"><span style="color:' + COL[s] + '">●</span> ' + AR[s] + " <small>" + s + "</small><b>" + (c[s] || 0) + "</b></div>"; }).join("") + (store.lastSnapshot() ? '<p><button id="pl-snap">نزّل نسخة ما قبل آخر Restore</button></p>' : "");
  }
  function vScripts() {
    var l = ideas(); if (!sel || !byId(sel)) { sel = l[0] && l[0].id; draft = null; }
    if (!sel) return "<p>مفيش أفكار.</p>";
    if (!draft || draft.id !== sel) draft = Object.assign({}, byId(sel));
    var ta = function (k, label, r) { return "<label>" + label + '<textarea dir=auto rows="' + r + '" data-f="' + k + '">' + esc(draft[k]) + "</textarea></label>"; };
    return '<label>الفكرة<select id="pl-sel">' + l.map(function (i) { return '<option value="' + esc(i.id) + '"' + (i.id === sel ? " selected" : "") + ">" + esc(i.title) + "</option>"; }).join("") + "</select></label>" +
      '<p id="pl-count"></p>' + ta("hook", "الهوك", 2) + ta("script", "السكريبت", 10) + ta("cta", "CTA", 2) + '<div class="pl-row"><button class="pl-main" id="pl-save">حفظ</button><button id="pl-copy">نسخ السكريبت</button></div>';
  }
  function vHooks() { return "<p>اضغط على هوك عشان يتحط في السكريبت المفتوح (ومش بيتحفظ غير لما تدوس حفظ).</p>" + HOOKS.map(function (h, n) { return '<button class="pl-hook" data-hook="' + n + '">' + h + "</button>"; }).join(""); }
  function vForm() {
    if (!form) return "";
    if (form.day) {
      var free = ideas().filter(function (i) { return i.status !== "Published"; });
      return '<form class="pl-dlg" id="pl-add"><h3>' + form.day + '</h3><label>الموعد<select name="kind"><option value="plannedDate">🎬 تصوير</option><option value="publishDate">📤 نشر</option></select></label><label>الفكرة<select name="id"><option value="">+ فكرة جديدة</option>' + free.map(function (i) { return '<option value="' + esc(i.id) + '">' + esc(i.title) + "</option>"; }).join("") + '</select></label><label>عنوان الفكرة الجديدة<input name="title" dir="auto"></label><p class="pl-err"></p><div class="pl-row"><button class="pl-main">حفظ</button><button type="button" data-close>إلغاء</button></div></form>';
    }
    var i = form.start;
    return '<form class="pl-dlg" id="pl-edit"><h3 dir=auto>' + esc(i.title) + "</h3><small>" + esc(i.id) + (i.phId ? " · " + esc(i.phId) : "") + '</small><label>🎬 تصوير<input type="date" name="plannedDate" value="' + esc(i.plannedDate) + '"></label><label>📤 نشر<input type="date" name="publishDate" value="' + esc(i.publishDate) + '"></label><label>الحالة<select name="status">' + STATUS.map(function (s) { return '<option value="' + s + '"' + (s === stat(i) ? " selected" : "") + ">" + AR[s] + "</option>"; }).join("") + '</select></label><label class="pl-ck"><input type="checkbox" name="sure"> أأكّد إن الفيديو اتنشر فعلًا</label><label>ملاحظات<textarea dir=auto name="notes" rows="3">' + esc(i.notes) + '</textarea></label><p class="pl-err"></p><div class="pl-row"><button class="pl-main">حفظ</button><button type="button" data-close>إلغاء</button></div></form>';
  }
  function count() { var e = $("#pl-count"); if (e) { var w = words(draft); e.textContent = w + " كلمة · حوالي " + Math.round(w / 2.3) + " ثانية"; } }
  function say(t) { msg = t; var e = $(".pl-msg"); if (e) e.textContent = t; }
  function dirty() { var cur = draft && byId(draft.id); return cur && ["hook", "script", "cta"].some(function (k) { return (draft[k] || "") !== (cur[k] || "") && draft._dirty; }); }
  function render() {
    root.innerHTML = '<div class="pl-top"><b>Planner</b><span class="pl-msg" role="status">' + esc(msg) + '</span><button id="pl-x" aria-label="إغلاق">✕</button></div><nav>' + TABS.map(function (t) { return '<button data-tab="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : "") + ">" + t[1] + "</button>"; }).join("") + '</nav><div class="pl-body">' + { cal: vCal, next: vNext, status: vStatus, scripts: vScripts, hooks: vHooks }[tab]() + "</div>" + vForm();
    count();
  }
  function saveScript() {
    var d = draft, start = d._start || {}, patch = {};
    ["hook", "script", "cta"].forEach(function (k) { if (k in start && start[k] !== d[k]) patch[k] = d[k]; });
    if (!Object.keys(patch).length) return say("مفيش تغيير");
    store.patchIdea(d.id, patch).then(function () { draft = null; say("اتحفظ ✓"); if (tab === "scripts") render(); }, function (e) { say("الحفظ فشل: " + e.message); });
  }
  function newIdea(day, kind, title, tries) {
    var t = ymd(new Date()), n = 1, pre = "CCS-" + t.replace(/-/g, "") + "-M", have = {};
    store.list().forEach(function (i) { have[i.id] = 1; });
    n += tries; while (have[pre + p2(n)]) n++;
    var i = { id: pre + p2(n), dateAdded: t, title: title, category: "Photography", priority: "Medium", viral: 0, client: 0, duration: "", platform: "Instagram", difficulty: "Medium", trendSource: "", trendLinks: [], hook: "", concept: "", script: "", status: "Pending", filmed: false, edited: false, ig: false, fb: false, yt: false, favorite: false, archived: false, plannedDate: "", publishDate: "", links: "", metrics: "", notes: "", createdAt: new Date().toISOString() };
    i[kind] = day;
    return store.createIdea(i).catch(function (e) { if (e.code === "23505" && tries < 20) return newIdea(day, kind, title, tries + 1); throw e; });
  }
  root.addEventListener("click", function (e) {
    var t = e.target.closest("button,[data-day]"); if (!t) return; var d = t.dataset;
    if (t.id === "pl-x") { root.hidden = true; return; }
    if (d.tab) { tab = d.tab; msg = ""; return render(); }
    if (d.m) { month.setMonth(month.getMonth() + Number(d.m)); return render(); }
    if (d.edit) { form = { start: Object.assign({}, byId(d.edit)) }; return render(); }
    if (d.add || d.day) { form = { day: d.add || d.day }; return render(); }
    if ("close" in d) { form = null; return render(); }
    if (d.hook) { if (!draft) { sel = sel || (ideas()[0] || {}).id; draft = Object.assign({}, byId(sel)); } mark("hook", HOOKS[d.hook]); tab = "scripts"; return render(); }
    if (t.id === "pl-snap") {
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([store.lastSnapshot()], { type: "application/json" }));
      a.download = "Creative_Content_Studio_Before_Restore.json"; a.click(); return;
    }
    if (t.id === "pl-save") return saveScript();
    if (t.id === "pl-copy") navigator.clipboard.writeText([draft.hook, draft.script, draft.cta].filter(Boolean).join("\n\n")).then(function () { say("اتنسخ ✓"); }, function () { say("النسخ مش متاح"); });
  });
  function mark(k, v) { if (!draft._start) draft._start = { hook: draft.hook, script: draft.script, cta: draft.cta }; draft[k] = v; draft._dirty = true; }
  root.addEventListener("input", function (e) { var k = e.target.dataset && e.target.dataset.f; if (k) { mark(k, e.target.value); count(); } });
  root.addEventListener("change", function (e) { if (e.target.id !== "pl-sel") return; if (dirty()) { e.target.value = sel; return say("احفظ السكريبت الحالي الأول"); } sel = e.target.value; draft = null; render(); });
  root.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, v = function (n) { return f.elements[n].value; }, err = function (t) { f.querySelector(".pl-err").textContent = t; }, p;
    if (f.getAttribute("id") === "pl-add") {
      if (v("id")) { var o = {}; o[v("kind")] = form.day; p = store.patchIdea(v("id"), o); }
      else { if (!v("title").trim()) return err("اكتب عنوان"); p = newIdea(form.day, v("kind"), v("title").trim(), 0); }
    } else {
      var st = form.start, patch = {};
      ["plannedDate", "publishDate", "notes"].forEach(function (k) { if (v(k) !== (st[k] || "")) patch[k] = v(k); });
      if (v("status") !== stat(st)) patch.status = v("status");
      if (patch.status === "Published" && !f.elements.sure.checked) return err("علّم على التأكيد الأول");
      if (!Object.keys(patch).length) { form = null; return render(); }
      p = store.patchIdea(st.id, patch);
    }
    p.then(function () { form = null; msg = "اتحفظ ✓"; render(); }, function (x) { err("الحفظ فشل: " + x.message); });
  });
  window.__ccsPlanner = function (s) {
    store = s; document.body.appendChild(root); document.body.appendChild(btn);
    s.onChange(function () { if (!root.hidden && !form && tab !== "scripts") render(); }); // never redraw under someone typing
  };
})();
