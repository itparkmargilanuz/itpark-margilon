(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cfg = window.APP_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) { $("#setup").hidden = false; return; }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: false } });

  const TOKEN_KEY = "itp_teacher_token";
  const state = { token: "", me: null, tab: "att", attDays: {} };
  const busy = (on) => $("#loading").classList.toggle("is-on", on);

  let toastT;
  const toast = (msg, err = false) => {
    const t = $("#toast"); t.textContent = msg; t.classList.toggle("is-err", err); t.classList.add("is-show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-show"), err ? 4500 : 2600);
  };

  const UZ_M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
  const UZ_W = ["Yak", "Du", "Se", "Çor", "Pay", "Jum", "Şan"];
  const WD = { 1: "Du", 2: "Se", 3: "Ç", 4: "Pa", 5: "Ju", 6: "Ş", 7: "Ya" };
  const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const today = () => iso(new Date());
  const parseDay = (s) => new Date(String(s).slice(0, 10) + "T00:00:00");
  const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
  const dow = (s) => parseDay(s).getDay() || 7;
  const fmtDay = (d) => new Date(String(d).slice(0, 10) + "T00:00:00").toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
  const fmtDateDMY = (d) => {
    if (!d) return "—";
    const m = String(d).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d);
  };
  const attStartDate = (s, g) => {
    if (s && s.join_type === "new" && s.joined_at) {
      return s.joined_at > g.start_date ? s.joined_at : g.start_date;
    }
    return g.start_date;
  };
  const longDay = (d, opts = {}) => {
    const x = parseDay(d);
    const day = opts.day === "2-digit" ? String(x.getDate()).padStart(2, "0") : x.getDate();
    const mon = opts.month === "short" ? UZ_M[x.getMonth()].slice(0, 3) : UZ_M[x.getMonth()];
    return `${opts.weekday ? UZ_W[x.getDay()] + ", " : ""}${day}-${mon}${opts.year ? " " + x.getFullYear() : ""}`;
  };
  const daysText = (g) => (g.days || []).slice().sort().map((d) => WD[d]).join(", ");
  const lessonDays = (g, until = g.end_date) => {
    const out = [], last = until < g.end_date ? until : g.end_date, set = new Set((g.days || []).map(Number));
    for (let d = g.start_date; d <= last; d = addDays(d, 1)) if (set.has(dow(d))) out.push(d);
    return out;
  };
  const groupProgress = (g) => {
    const total = Math.max(1, daysBetween(g.start_date, g.end_date) + 1);
    const done = Math.min(total, Math.max(0, daysBetween(g.start_date, today()) + 1));
    return { pct: g.status === "finished" ? 100 : Math.round(done / total * 100), left: Math.max(0, daysBetween(today(), g.end_date)) };
  };

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return state.token || ""; }
  }
  function setToken(t) {
    state.token = t || "";
    try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (_) { /* ignore */ }
  }

  const showLogin = (msg = "") => {
    setToken("");
    state.me = null;
    $("#app").hidden = true;
    $("#auth").hidden = false;
    $("#loginErr").textContent = msg;
  };

  async function rpc(fn, params = {}) {
    busy(true);
    try {
      const { data, error } = await sb.rpc(fn, params);
      if (error) throw error;
      return data;
    } catch (e) {
      const m = (e && (e.message || e.error_description)) || String(e);
      if (/Sessiya bekor qilingan|hisob bloklangan|Tizimga kiring/i.test(m)) {
        showLogin(m);
      } else if (/teacher_login|teacher_me|teacher_groups/i.test(m) && /does not exist|schema cache|Could not find/i.test(m)) {
        toast("Bazada ustoz kabineti funksiyalari topilmadi — admin updates.sql ni işga tuşirişi kerak", true);
      } else {
        toast(m, true);
      }
      throw e;
    } finally {
      busy(false);
    }
  }

  async function boot() {
    const tok = getToken();
    if (!tok) return showLogin();
    state.token = tok;
    try {
      const me = await rpc("teacher_me", { p_token: tok });
      state.me = me;
      $("#auth").hidden = true;
      $("#app").hidden = false;
      $("#teacherName").textContent = me.name || me.login;
      route();
    } catch (_) {
      showLogin("Sessiya tugagan yoki hisob bloklangan. Qaytadan kiring.");
    }
  }

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button[type=submit]", f);
    btn.disabled = true; $("#loginErr").textContent = "";
    try {
      const res = await sb.rpc("teacher_login", { p_login: f.login.value.trim(), p_password: f.password.value });
      if (res.error) throw res.error;
      const d = res.data;
      setToken(d.token);
      state.me = d;
      f.password.value = "";
      $("#auth").hidden = true;
      $("#app").hidden = false;
      $("#teacherName").textContent = d.name || d.login;
      route();
    } catch (err) {
      const m = (err && (err.message || err.error_description)) || String(err);
      $("#loginErr").textContent = /Could not find|does not exist/i.test(m)
        ? "Bazada ustoz kabineti sozlanmagan — admin supabase/updates.sql faylini işga tuşirişi kerak."
        : m;
    } finally {
      btn.disabled = false;
    }
  });

  $("#logout").addEventListener("click", async () => {
    const tok = getToken();
    if (tok) { try { await sb.rpc("teacher_logout", { p_token: tok }); } catch (_) {} }
    location.hash = "";
    showLogin();
  });

  $("#burger").addEventListener("click", () => $("#app").classList.toggle("is-nav"));
  addEventListener("hashchange", route);

  function route() {
    if ($("#app").hidden) return;
    const [k, arg] = location.hash.slice(1).split("/");
    $("#app").classList.remove("is-nav");
    $("#viewActions").innerHTML = "";
    $("#view").onclick = null;
    $("#view").innerHTML = `<div class="empty">Yuklanmoqda...</div>`;
    if (k === "group" && arg) {
      viewGroup(decodeURIComponent(arg)).catch(() => {});
    } else {
      viewGroups().catch(() => {});
    }
  }

  async function viewGroups() {
    $("#viewTitle").textContent = "Mening guruhlarim";
    const rows = await rpc("teacher_groups", { p_token: getToken() });
    const list = Array.isArray(rows) ? rows : [];
    $("#view").innerHTML = list.length ? `<div class="groups">${list.map((g) => {
      const p = groupProgress(g);
      return `<a class="grp" href="#group/${g.id}" style="--c:${esc(g.course_color || "#22c58b")};--soft:${esc(g.course_soft || "#e3f7ee")}">
        <div class="grp__top"><span class="pill grp__course">${esc(g.course_title || "Kurs")}</span><span class="pill ${g.status === "active" ? "pill--done" : "pill--off"}">${g.status === "active" ? "Faol" : "Yakunlangan"}</span></div>
        <h4>${esc(g.name)}</h4>
        <div class="grp__meta"><span>📅 ${longDay(g.start_date, { day: "numeric", month: "short", year: "numeric" })} — ${longDay(g.end_date, { day: "numeric", month: "short", year: "numeric" })}</span><span>🕒 ${esc(daysText(g))}${g.time ? " · " + esc(g.time) : ""}</span><span>👥 ${g.student_count || 0} ta öquvçi${g.room ? " · " + esc(g.room) : ""}</span></div>
        <div class="prog"><i style="width:${p.pct}%"></i></div>
        <small>${g.status === "finished" ? "Yakunlangan" : g.start_date > today() ? `${daysBetween(today(), g.start_date)} kundan keyin boşlanadi` : `${p.pct}% ötdi · ${p.left} kun qoldi`}</small>
      </a>`;
    }).join("")}</div>` : `<div class="card empty"><b>Sizga biriktirilgan guruhlar yöq</b>Admin panel orqali sizga guruh biriktirilgaç şu yerda körinadi.</div>`;
  }

  async function viewGroup(id) {
    const data = await rpc("teacher_group_detail", { p_token: getToken(), p_group_id: id });
    const g = data.group;
    const studs = data.students || [];
    const marks = data.marks || [];
    const p = groupProgress(g);
    const mk = new Map(marks.map((m) => [m.student_id + "|" + m.day, m.status]));
    const pctFor = (sid) => { const l = marks.filter((m) => m.student_id === sid); return l.length ? Math.round(l.filter((m) => m.status !== 0).length / l.length * 100) : null; };
    const planned = lessonDays(g), passed = lessonDays(g, today());

    $("#viewTitle").textContent = g.name;
    $("#viewActions").innerHTML = `<a class="btn btn--ghost" href="#groups">← Mening guruhlarim</a>`;
    const tab = state.tab || "att";

    $("#view").innerHTML = `
      <div class="card ghead-card" style="--c:${esc(g.course_color || "#22c58b")}">
        <div class="ghead">
          <div><small>Kurs</small><b>${esc(g.course_title || "—")}</b></div>
          <div><small>Muddat</small><b>${longDay(g.start_date, { day: "numeric", month: "short", year: "numeric" })} — ${longDay(g.end_date, { day: "numeric", month: "short", year: "numeric" })}</b></div>
          <div><small>Jadval</small><b>${esc(daysText(g))}${g.time ? " · " + esc(g.time) : ""}</b></div>
          <div><small>Öquvçilar</small><b>${studs.length} ta</b></div>
          <div><small>Darslar</small><b>${passed.length} / ${planned.length} ötildi</b></div>
          <div><small>Holat</small><b><span class="pill ${g.status === "active" ? "pill--done" : "pill--off"}">${g.status === "active" ? "Faol" : "Yakunlangan"}</span></b></div>
        </div>
        <div class="prog" style="margin-top:16px"><i style="width:${p.pct}%"></i></div>
      </div>
      <div class="seg tabs" id="tTabs">${[["att", "✅ Davomat oliş"], ["students", `👥 Öquvçilar · ${studs.length}`], ["journal", "📒 Davomat jurnali"]].map(([k, t]) => `<button data-t="${k}" class="${k === tab ? "is-active" : ""}">${t}</button>`).join("")}</div>
      <div id="tBody"></div>`;

    $("#tTabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { state.tab = b.dataset.t; viewGroup(id); } };
    const body = $("#tBody");

    if (!studs.length) {
      body.innerHTML = `<div class="card empty"><b>Guruhda hali öquvçi yöq</b>Öquvçilar faqat admin tomonidan guruhga qöşiladi.</div>`;
      return;
    }

    if (tab === "students") {
      body.innerHTML = `<div class="card">
        <div class="card__head"><h3>Guruh öquvçilari röyxati</h3><span class="muted" style="font-size:13px;font-weight:700">${studs.length} ta öquvçi</span></div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Şaxsiy kod</th><th>F.I.Ş.</th><th>Telefon raqami</th><th>Qöşilgan</th><th class="num">Davomat</th></tr></thead><tbody>
        ${studs.map((s, i) => {
          const pc = pctFor(s.id);
          const startD = attStartDate(s, g);
          return `<tr>
            <td class="muted">${i + 1}</td>
            <td><b class="mono">${esc(s.code)}</b></td>
            <td><b>${esc(s.full_name)}</b></td>
            <td style="white-space:nowrap">${s.phone ? `<a class="link" href="tel:${esc(String(s.phone).replace(/\s/g, ""))}">${esc(s.phone)}</a>` : '<span class="muted">—</span>'}</td>
            <td style="white-space:nowrap">${longDay(startD, { day: "numeric", month: "short", year: "numeric" })}<span class="sub">${s.join_type === "new" ? "Yangi öquvçi" : "Avvalgi öquvçi"}</span></td>
            <td class="num">${pc == null ? '<span class="muted">—</span>' : `<span class="pct ${pc >= 85 ? "good" : "bad"}">${pc}%</span>`}</td>
          </tr>`;
        }).join("")}
        </tbody></table></div>
      </div>`;
      return;
    }

    if (tab === "att") {
      const lastDay = today() < g.end_date ? today() : g.end_date;
      const defDay = passed.includes(lastDay) ? lastDay : passed[passed.length - 1] || (g.start_date <= lastDay ? lastDay : g.start_date);
      let day = state.attDays[g.id] >= g.start_date && state.attDays[g.id] <= lastDay ? state.attDays[g.id] : defDay;
      const draft = {};

      const render = () => {
        const dayStuds = studs.filter((s) => attStartDate(s, g) <= day);
        dayStuds.forEach((s) => { if (!(s.id in draft)) { const v = mk.get(s.id + "|" + day); draft[s.id] = v == null ? null : v; } });
        const isLesson = (g.days || []).map(Number).includes(dow(day));
        const marked = dayStuds.filter((s) => mk.has(s.id + "|" + day)).length;
        body.innerHTML = `<div class="card">
          <div class="card__head">
            <div class="attday"><button class="icon-btn" id="dPrev" title="Oldingi dars">‹</button><input class="input" type="date" id="dDay" value="${day}" min="${g.start_date}" max="${lastDay}" /><button class="icon-btn" id="dNext" title="Keyingi dars">›</button>
              <span class="muted" style="font-size:13px;font-weight:700">${longDay(day, { weekday: true, day: "numeric", month: "long" })}</span></div>
            <div class="actions"><button class="btn btn--ghost btn--sm" id="allCame" ${dayStuds.length ? "" : "disabled"}>Hammasi keldi</button></div>
          </div>
          ${!isLesson ? `<div class="tplhint">Bu kun guruh jadvali böyiça dars kuni emas (${esc(daysText(g))}). Qöşimça dars bölsa, baribir belgilaşingiz mumkin.</div>` : ""}
          ${g.start_date > today() ? `<div class="tplhint">Guruh hali boşlanmagan — davomatni ${longDay(g.start_date, { day: "numeric", month: "long" })} dan oliş mumkin.</div>` : ""}
          ${dayStuds.length ? `<div class="attlist">${dayStuds.map((s, i) => `<div class="attrow"><span class="muted">${i + 1}</span><div><b>${esc(s.full_name)}</b><small class="mono">${esc(s.code)} · ${s.phone ? `<a class="link" href="tel:${esc(String(s.phone).replace(/\s/g, ""))}">${esc(s.phone)}</a>` : "—"}</small></div>
            <div class="marks3" data-sid="${s.id}">${[[1, "Keldi"], [0, "Kelmadi"], [2, "Sababli"]].map(([v, t]) => `<button type="button" data-v="${v}" class="${draft[s.id] === v ? "is-on s" + v : ""}">${t}</button>`).join("")}</div></div>`).join("")}</div>` : `<div class="empty"><b>Uşbu sanada davomat olinadigan öquvçilar yöq</b>Guruhdagi yangi öquvçilar keyingi sanalardan boşlab qöşilgan.</div>`}
          <div class="modal__foot"><span class="muted" style="margin-right:auto;align-self:center;font-size:13px">${dayStuds.length ? (marked ? `Bu kun ${marked} / ${dayStuds.length} öquvçi belgilangan` : "Bu kun hali belgilanmagan") : "0 ta öquvçi"}</span><button class="btn btn--primary" id="attSave" ${g.start_date > today() || !dayStuds.length ? "disabled" : ""}>Saqlaş</button></div>
        </div>`;

        const go = (d) => { state.attDays[g.id] = d; day = d; Object.keys(draft).forEach((k) => delete draft[k]); render(); };
        $("#dDay").onchange = (e) => { const v = e.target.value; if (v && v >= g.start_date && v <= lastDay) go(v); else e.target.value = day; };
        $("#dPrev").onclick = () => { const d = [...passed].reverse().find((x) => x < day); if (d) go(d); };
        $("#dNext").onclick = () => { const d = passed.find((x) => x > day); if (d) go(d); };
        $("#allCame").onclick = () => { dayStuds.forEach((s) => (draft[s.id] = 1)); render(); };
        if ($(".attlist", body)) $(".attlist", body).onclick = (e) => {
          const b = e.target.closest("[data-v]"); if (!b) return;
          const sid = b.parentElement.dataset.sid, v = +b.dataset.v;
          draft[sid] = draft[sid] === v ? null : v;
          $$("button", b.parentElement).forEach((x) => { const on = draft[sid] === +x.dataset.v; x.className = on ? "is-on s" + x.dataset.v : ""; });
        };
        $("#attSave").onclick = async () => {
          const up = dayStuds.filter((s) => draft[s.id] != null).map((s) => ({ student_id: s.id, status: draft[s.id] }));
          const del = dayStuds.filter((s) => draft[s.id] == null && mk.has(s.id + "|" + day)).map((s) => s.id);
          if (!up.length && !del.length) { toast("Heç kim belgilanmadi", true); return; }
          await rpc("teacher_save_marks", { p_token: getToken(), p_group_id: g.id, p_day: day, p_marks: up, p_delete_ids: del });
          up.forEach((r) => mk.set(r.student_id + "|" + day, r.status));
          del.forEach((sid) => mk.delete(sid + "|" + day));
          const missing = dayStuds.length - up.length;
          toast(`Davomat saqlandi${missing ? ` · ${missing} ta öquvçi belgilanmadi` : ""}`);
          render();
        };
      };
      render();
      return;
    }

    /* --- Jurnal --- */
    const days = [...new Set([...passed, ...marks.map((m) => m.day)])].sort();
    const L = { 1: "✓", 0: "✗", 2: "S" };
    body.innerHTML = `<div class="card">
      <div class="card__head"><h3>Davomat jurnali</h3><div class="actions"><span class="legend"><span><i class="s1"></i>Keldi</span><span><i class="s0"></i>Kelmadi</span><span><i class="s2"></i>Sababli</span></span></div></div>
      <p class="muted" style="font-size:13px;margin:-6px 0 12px">Katakni bosib holatni özgartiring: keldi → kelmadi → sababli → böş.</p>
      ${days.length ? `<div class="table-wrap"><table class="jgrid"><thead><tr><th class="sticky">Öquvçi</th>${days.map((d) => `<th class="c" title="${longDay(d, { weekday: true, day: "numeric", month: "long" })}">${fmtDay(d)}</th>`).join("")}<th class="num">%</th></tr></thead><tbody>
        ${studs.map((s) => { const pc = pctFor(s.id); const startD = attStartDate(s, g); return `<tr><td class="sticky"><b>${esc(s.full_name)}</b><span class="sub mono">${esc(s.code)} · ${s.phone ? esc(s.phone) : "—"}</span></td>${days.map((d) => { const v = mk.get(s.id + "|" + d); const locked = d < startD && v == null; return locked ? `<td class="c"><span class="jcell is-locked" title="Guruhga ${fmtDateDMY(startD)} dan qöşilgan">—</span></td>` : `<td class="c"><button class="jcell ${v == null ? "" : "s" + v}" data-sid="${s.id}" data-d="${d}">${v == null ? "" : L[v]}</button></td>`; }).join("")}<td class="num">${pc == null ? "—" : `<span class="pct ${pc >= 85 ? "good" : "bad"}">${pc}%</span>`}</td></tr>`; }).join("")}
      </tbody></table></div>` : `<div class="empty"><b>Hali darslar ötilmagan</b>Guruh boşlangandan keyin bu yerda jurnal çiqadi.</div>`}
    </div>`;
    body.onclick = async (e) => {
      const b = e.target.closest("button.jcell"); if (!b) return;
      const key = b.dataset.sid + "|" + b.dataset.d, cur = mk.get(key);
      const next = cur == null ? 1 : cur === 1 ? 0 : cur === 0 ? 2 : null;
      await rpc("teacher_toggle_mark", { p_token: getToken(), p_group_id: g.id, p_student_id: b.dataset.sid, p_day: b.dataset.d, p_status: next });
      if (next == null) mk.delete(key); else mk.set(key, next);
      b.className = "jcell " + (next == null ? "" : "s" + next); b.textContent = next == null ? "" : L[next];
    };
  }

  boot();
})();