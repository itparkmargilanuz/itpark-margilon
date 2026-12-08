(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cfg = window.APP_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) { $("#setup").hidden = false; return; }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  const CATS = { it: "IT", lang: "Til kursi", exam: "Imtihonga tayyorlov" };
  const ICONS = { code: "💻 Kod", globe: "🌍 Globus", sigma: "∑ Matematika", hangul: "한 Hangul", chat: "💬 Suhbat", award: "🏅 Sertifikat" };
  const STATUS = { new: "Yangi", contacted: "Boğlanildi", done: "Yakunlandi", rejected: "Rad etildi" };
  const LTYPE = { enroll: "Kursga yoziliş", message: "Xabar", teacher: "Ustoz arizasi" };
  const state = { courses: [], statDays: 30 };

  /* ---------------- helpers ---------------- */
  const busy = (on) => $("#loading").classList.toggle("is-on", on);
  let toastT;
  const toast = (msg, err = false) => {
    const t = $("#toast"); t.textContent = msg; t.classList.toggle("is-err", err); t.classList.add("is-show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-show"), err ? 5000 : 2600);
  };
  const errText = (e) => {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/Invalid login/i.test(m)) return "Login yoki parol notöğri";
    if (/Email not confirmed/i.test(m)) return "Email tasdiqlanmagan (Supabase'da foydalanuvçini 'Auto Confirm User' bilan yarating)";
    if (/Password should be at least/i.test(m)) return "Yangi parol kamida 6 ta belgidan iborat bölişi kerak";
    if (/New password should be different/i.test(m)) return "Yangi parol joriy paroldan farq qilişi kerak";
    if (/certificates_group_student_uq/i.test(m)) return "Bu öquvçiga şu guruh böyiça sertifikat allaqaçon yaratilgan";
    if (/duplicate key/i.test(m)) return "Bunday ID/kod allaqaçon mavjud";
    if (/row-level security|not allowed|permission/i.test(m)) return "Ruxsat yöq — hisobingiz admins jadvalida borligini tekşiring";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Internet yoki server bilan aloqa yöq";
    if (/Could not find the table 'public\.(news)'|relation "public\.news" does not exist/i.test(m)) return "Bazada 'news' jadvali yöq — Supabase SQL Editor'da supabase/news.sql (yoki FULL_SETUP.sql) faylini Run qiling";
    if (/Could not find the table 'public\.(groups|students|group_students|marks)'|relation "public\.(groups|students|group_students|marks)" does not exist/i.test(m)) return "Bazada CRM jadvallari yöq — Supabase SQL Editor'da supabase/crm.sql (yoki FULL_SETUP.sql) faylini Run qiling";
    if (/Could not find the table 'public\.(certificates)'|relation "public\.certificates" does not exist/i.test(m)) return "Bazada sertifikatlar jadvali yöq — Supabase SQL Editor'da supabase/sertifikat.sql (yoki FULL_SETUP.sql) faylini Run qiling";
    if (/Could not find the table 'public\.(payments|teacher_accounts|teacher_sessions)'|relation "public\.(payments|teacher_accounts|teacher_sessions)" does not exist|admin_list_teacher_accounts/i.test(m)) return "Bazada yangi jadvallar (payments / teacher_accounts) yöq — Supabase SQL Editor'da supabase/updates.sql (yoki FULL_SETUP.sql) faylini Run qiling";
    if (/Could not find the (table|function)|does not exist|schema cache/i.test(m)) return "Bazada kerakli jadval yoki funksiya topilmadi — Supabase SQL Editor'da supabase/FULL_SETUP.sql (yoki updates.sql) faylini işga tuşiring";
    return m;
  };
  async function q(builder) {
    busy(true);
    try { const r = await builder; if (r.error) throw r.error; return r.data; }
    catch (e) { toast(errText(e), true); throw e; }
    finally { busy(false); }
  }
  const imgUrl = (p) => !p ? "" : /^(https?:|data:)/.test(p) ? p : "../" + p.replace(/^\.?\//, "");
  const initials = (n) => String(n || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const fmtDate = (d) => new Date(d).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const fmtDay = (d) => new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
  const UZ_M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
  const UZ_W = ["Yak", "Du", "Se", "Çor", "Pay", "Jum", "Şan"];
  const longDay = (d, opts = {}) => {
    const x = new Date(String(d).slice(0, 10) + "T00:00:00");
    const day = opts.day === "2-digit" ? String(x.getDate()).padStart(2, "0") : x.getDate();
    const mon = opts.month === "short" ? UZ_M[x.getMonth()].slice(0, 3) : UZ_M[x.getMonth()];
    return `${opts.weekday ? UZ_W[x.getDay()] + ", " : ""}${day}-${mon}${opts.year ? " " + x.getFullYear() : ""}`;
  };
  const num = (n) => String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const pctOf = (log) => (!log || !log.length) ? 0 : Math.round(log.filter((s) => s !== 0).length / log.length * 100);
  const downloadCSV = (name, rows) => {
    const csv = "﻿" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  let xlsxPromise = null;
  const loadXLSX = () => {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxPromise) return xlsxPromise;
    const loadSrc = (src) => new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => window.XLSX ? res(window.XLSX) : rej(new Error("XLSX load failed"));
      s.onerror = () => rej(new Error("XLSX script error"));
      document.head.appendChild(s);
    });
    xlsxPromise = loadSrc("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js")
      .catch(() => loadSrc("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"));
    return xlsxPromise;
  };
  async function downloadXLSX(filename, sheets) {
    busy(true);
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.utils.book_new();
      sheets.forEach(({ name, rows }) => {
        const ws = XLSX.utils.aoa_to_sheet(rows);
        const colWidths = [];
        rows.forEach((r) => r.forEach((v, i) => {
          const len = String(v ?? "").length;
          colWidths[i] = Math.min(48, Math.max(colWidths[i] || 10, len + 3));
        }));
        ws["!cols"] = colWidths.map((wch) => ({ wch }));
        XLSX.utils.book_append_sheet(wb, ws, String(name || "Hisobot").slice(0, 31));
      });
      XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : filename + ".xlsx");
      toast("Excel (.xlsx) fayl yuklab olindi");
    } catch (e) {
      toast("Excel (.xlsx) yuklab bölmadi: " + (e.message || e), true);
    } finally {
      busy(false);
    }
  }
  // sanalar (mahalliy vaqt bo'yicha YYYY-MM-DD)
  const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const today = () => iso(new Date());
  const currentMonth = () => today().slice(0, 7);
  const fmtMonth = (ym) => {
    if (!ym || !/^\d{4}-\d{2}$/.test(String(ym))) return String(ym || "—");
    const [y, m] = String(ym).split("-");
    const mn = UZ_M[+m - 1] || m;
    return `${mn[0].toUpperCase() + mn.slice(1)} ${y}`;
  };
  const fmtDateDMY = (d) => {
    if (!d) return "—";
    const m = String(d).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d);
  };
  const parseDigits = (s) => { const d = String(s || "").replace(/\D/g, ""); return d ? Number(d) : null; };
  const nowStamp = () => {
    const d = new Date();
    const hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return `${iso(d)} ${hm}`;
  };
  const fmtAttDate = (s) => {
    if (!s) return "";
    const str = String(s).trim();
    const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
    if (!m) return str;
    return `${m[3]}.${m[2]}.${m[1]}${m[4] ? " " + m[4] : ""}`;
  };
  const fmtAttShort = (s) => {
    if (!s) return "";
    const m = String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}` : "";
  };
  const parseDay = (s) => new Date(String(s).slice(0, 10) + "T00:00:00");
  const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (s, m) => { const d = parseDay(s), day = d.getDate(); d.setMonth(d.getMonth() + m); if (d.getDate() < day) d.setDate(0); return iso(d); };
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
  const WD = { 1: "Du", 2: "Se", 3: "Ç", 4: "Pa", 5: "Ju", 6: "Ş", 7: "Ya" };
  const dow = (s) => parseDay(s).getDay() || 7;
  // guruh jadvali bo'yicha dars kunlari
  const lessonDays = (g, until = g.end_date) => {
    const out = [], last = until < g.end_date ? until : g.end_date, set = new Set((g.days || []).map(Number));
    for (let d = g.start_date; d <= last; d = addDays(d, 1)) if (set.has(dow(d))) out.push(d);
    return out;
  };
  // Supabase bir so'rovda 1000 qatordan ko'p bermaydi — bo'lib olamiz
  async function fetchAll(make) {
    const out = [];
    for (let from = 0; ; from += 1000) { const d = await q(make().range(from, from + 999)); out.push(...d); if (d.length < 1000) break; }
    return out;
  }

  /* ---------------- modal ---------------- */
  const modal = $("#modal"), modalBody = $("#modalBody");
  let onModalClose = null;
  const openModal = (html, wide = false) => {
    $(".modal__box", modal).classList.toggle("is-wide", wide);
    modalBody.innerHTML = html; modal.classList.add("is-open"); modal.setAttribute("aria-hidden", "false");
    setTimeout(() => { const f = $("input:not([type=hidden]):not([type=file]):not([disabled]), select, textarea", modalBody); f && f.focus(); }, 60);
  };
  const closeModal = () => {
    modal.classList.remove("is-open"); modal.setAttribute("aria-hidden", "true");
    const cb = onModalClose; onModalClose = null; cb && cb();
  };
  modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeModal(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && modal.classList.contains("is-open")) closeModal(); });
  const confirmDlg = (text, yes) => new Promise((res) => {
    openModal(`<h3>Tasdiqlang</h3><p>${esc(text)}</p><div class="modal__foot"><button class="btn btn--ghost" data-close>Bekor qiliş</button><button class="btn ${yes ? "btn--primary" : "btn--danger"}" id="cfYes">${esc(yes || "Ha, öçiriş")}</button></div>`);
    let result = false;
    onModalClose = () => res(result);
    $("#cfYes").onclick = () => { result = true; closeModal(); };
  });

  /* ---------------- form builder ---------------- */
  function fieldHtml(f, v) {
    const val = v ?? f.default ?? "";
    const req = f.required ? "required" : "";
    const dis = f.disabled ? "disabled" : "";
    const help = f.help ? `<small>${esc(f.help)}</small>` : "";
    switch (f.type) {
      case "textarea": return `<label class="field"><span>${esc(f.label)}</span><textarea name="${f.name}" rows="${f.rows || 3}" ${req}>${esc(val)}</textarea>${help}</label>`;
      case "select": return `<label class="field"><span>${esc(f.label)}</span><select name="${f.name}" ${req} ${dis}>${Object.entries(f.options).map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(val) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>${help}</label>`;
      case "sub": return `<div class="subhead">${esc(f.label)}</div>`;
      case "hint": return `<div class="tplhint">${esc(f.label)}</div>`;
      case "datalist": return `<label class="field"><span>${esc(f.label)}</span><input name="${f.name}" list="dl-${f.name}" value="${esc(val)}" placeholder="${esc(f.placeholder || "")}" autocomplete="off" ${req} /><datalist id="dl-${f.name}">${(f.options || []).map((o) => `<option value="${esc(o)}"></option>`).join("")}</datalist>${help}</label>`;
      case "color": return `<label class="field"><span>${esc(f.label)}</span><input type="color" name="${f.name}" value="${esc(val || "#22c58b")}" />${help}</label>`;
      case "days": { const set = new Set((val || []).map(Number)); return `<div class="field"><span>${esc(f.label)}</span><div class="days">${Object.entries(WD).map(([k, t]) => `<label><input type="checkbox" name="${f.name}" value="${k}" ${set.has(+k) ? "checked" : ""} /><span>${t}</span></label>`).join("")}</div>${help}</div>`; }
      case "check": return `<label class="field field--check"><input type="checkbox" name="${f.name}" ${val !== false ? "checked" : ""} /> ${esc(f.label)}</label>`;
      case "image": return `<div class="field"><span>${esc(f.label)}</span><div class="imgpick" data-folder="${f.folder}">
          <div class="imgpick__prev">${val ? `<img src="${esc(imgUrl(val))}" alt="" />` : "Rasm yöq"}</div>
          <div class="imgpick__ctl"><input class="input" name="${f.name}" value="${esc(val)}" placeholder="Rasm manzili yoki pastdan yuklang" />
          <label class="btn btn--ghost btn--sm">⬆ Rasm yuklaş<input type="file" accept="image/*" /></label></div></div>${help}</div>`;
      case "video": return `<div class="field"><span>${esc(f.label)}</span><div class="vidpick" data-folder="${f.folder}">
          <div class="vidpick__prev">${val ? "Video biriktirilgan" : "Video yöq"}</div>
          <div class="vidpick__ctl"><input class="input" name="${f.name}" value="${esc(val)}" placeholder="Video URL (MP4/YouTube/Vimeo) yoki fayl yuklang" />
          <label class="btn btn--ghost btn--sm">🎬 Video yuklaş<input type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.ogg" /></label></div></div>${help}</div>`;
      case "log": return `<div class="field"><span>${esc(f.label)}</span><div class="logbox" data-log='${JSON.stringify(val || [])}' data-dates='${JSON.stringify(f.dates || [])}'></div>
          <div class="logbtns"><input type="date" class="input" data-logdate value="${today()}" title="Dars sanasi" /><button type="button" class="btn btn--sm s1" data-add="1">+ Keldi</button><button type="button" class="btn btn--sm s0" data-add="0">+ Kelmadi</button><button type="button" class="btn btn--sm s2" data-add="2">+ Sababli</button><button type="button" class="btn btn--sm btn--ghost" data-pop>↶ Oxirgisini öçiriş</button></div>
          <small>Katakçani bosib holatini almaştiring: keldi → kelmadi → sababli. Sana maydoni orqali yangi dars sanasini tanlang.</small></div>`;
      default: return `<label class="field"><span>${esc(f.label)}</span><input type="${f.type === "tags" ? "text" : (f.type || "text")}" name="${f.name}" value="${esc(Array.isArray(val) ? val.join(", ") : val)}" placeholder="${esc(f.placeholder || "")}" ${req} ${dis} />${help}</label>`;
    }
  }
  function formModal({ title, fields, values = {}, onSave, onOpen }) {
    const body = fields.map((f) => f.group ? `<div class="grid${f.group.length}">${f.group.map((g) => fieldHtml(g, values[g.name])).join("")}</div>` : fieldHtml(f.type === "log" ? { ...f, dates: values.log_dates || [] } : f, values[f.name])).join("");
    openModal(`<h3>${esc(title)}</h3><form id="mForm" novalidate>${body}<div class="modal__foot"><button type="button" class="btn btn--ghost" data-close>Bekor qiliş</button><button class="btn btn--primary" type="submit">Saqlaş</button></div></form>`);
    const form = $("#mForm");
    const flat = fields.flatMap((f) => f.group || [f]);
    // davomat muharriri
    $$(".logbox", form).forEach((box) => {
      const log = JSON.parse(box.dataset.log || "[]");
      const dates = JSON.parse(box.dataset.dates || "[]");
      while (dates.length < log.length) dates.push("");
      const draw = () => {
        box.innerHTML = log.length ? log.map((s, i) => {
          const dt = dates[i] ? fmtAttDate(dates[i]) : "";
          const sd = dates[i] ? fmtAttShort(dates[i]) : "";
          return `<button type="button" class="s${s}${sd ? " has-date" : ""}" data-i="${i}" title="${i + 1}-dars${dt ? " · " + esc(dt) : ""}">${i + 1}${sd ? `<small>${esc(sd)}</small>` : ""}</button>`;
        }).join("") : `<span class="muted" style="font-size:13px;align-self:center">Hali darslar yöq</span>`;
        box.dataset.log = JSON.stringify(log);
        box.dataset.dates = JSON.stringify(dates);
      };
      draw();
      box.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; const i = +b.dataset.i; log[i] = log[i] === 1 ? 0 : log[i] === 0 ? 2 : 1; draw(); });
      const wrap = box.parentElement;
      const dateInp = $("[data-logdate]", wrap);
      $$("[data-add]", wrap).forEach((b) => (b.onclick = () => {
        log.push(+b.dataset.add);
        const picked = dateInp && dateInp.value ? dateInp.value : today();
        dates.push(picked === today() ? nowStamp() : picked);
        draw();
      }));
      $("[data-pop]", wrap).onclick = () => { log.pop(); dates.pop(); draw(); };
    });
    // rasm yuklaş
    $$(".imgpick", form).forEach((pick) => {
      const input = $("input.input", pick), prev = $(".imgpick__prev", pick);
      const setPrev = (u) => { prev.innerHTML = u ? `<img src="${esc(imgUrl(u))}" alt="" />` : "Rasm yöq"; };
      input.addEventListener("change", () => setPrev(input.value.trim()));
      $("input[type=file]", pick).addEventListener("change", async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (!file.type.startsWith("image/")) { toast("Faqat rasm fayllari", true); return; }
        if (file.size > 5 * 1024 * 1024) { toast("Rasm 5 MB dan kiçik bölişi kerak", true); return; }
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${pick.dataset.folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        busy(true); prev.innerHTML = "Yuklanmoqda...";
        const { error } = await sb.storage.from("images").upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type });
        busy(false);
        if (error) { toast(errText(error), true); setPrev(input.value); return; }
        const url = sb.storage.from("images").getPublicUrl(path).data.publicUrl;
        input.value = url; setPrev(url); toast("Rasm yuklandi");
      });
    });
    // video yuklaş
    $$(".vidpick", form).forEach((pick) => {
      const input = $("input.input", pick), prev = $(".vidpick__prev", pick);
      const isEmbed = (u) => /(youtube\.com|youtu\.be|vimeo\.com)/i.test(u);
      const setPrev = (u) => {
        const v = String(u || "").trim();
        if (!v) { prev.innerHTML = "Video yöq"; return; }
        if (isEmbed(v)) { prev.innerHTML = `🔗 Taşqi video havola: <span class="mono">${esc(v)}</span>`; return; }
        prev.innerHTML = `<video controls preload="metadata" src="${esc(imgUrl(v))}"></video>`;
      };
      setPrev(input.value);
      input.addEventListener("change", () => setPrev(input.value));
      $("input[type=file]", pick).addEventListener("change", async (e) => {
        const file = e.target.files[0]; if (!file) return;
        const okTypes = ["video/mp4", "video/webm", "video/quicktime", "video/ogg"];
        const ext = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!okTypes.includes(file.type) && !["mp4", "webm", "mov", "ogg"].includes(ext)) {
          toast("Faqat MP4, WebM, MOV yoki OGG video formatlari qöllab-quvvatlanadi", true);
          return;
        }
        if (file.size > 50 * 1024 * 1024) {
          toast("Video hajmi 50 MB dan kiçik bölişi kerak", true);
          return;
        }
        const safeExt = ext || "mp4";
        const path = `${pick.dataset.folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${safeExt}`;
        busy(true); prev.innerHTML = "Video yuklanmoqda...";
        const { error } = await sb.storage.from("images").upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type || "video/mp4" });
        busy(false);
        if (error) { toast(errText(error), true); setPrev(input.value); return; }
        const url = sb.storage.from("images").getPublicUrl(path).data.publicUrl;
        input.value = url; setPrev(url); toast("Video yuklandi");
      });
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const out = {}; let bad = null;
      for (const f of flat) {
        if (f.type === "log") {
          const lb = $(".logbox", form);
          out[f.name] = JSON.parse(lb.dataset.log || "[]");
          out.log_dates = JSON.parse(lb.dataset.dates || "[]");
          continue;
        }
        if (f.type === "days") { out[f.name] = $$(`input[name="${f.name}"]:checked`, form).map((i) => +i.value); if (f.required && !out[f.name].length) bad = bad || f.label; continue; }
        const el = form.elements[f.name]; if (!el || f.disabled) continue;
        let v = f.type === "check" ? el.checked : el.value.trim();
        if (f.type === "number") v = v === "" ? null : Number(v);
        if (f.type === "tags") v = v.split(",").map((s) => s.trim()).filter(Boolean);
        if (f.upper && typeof v === "string") v = v.toUpperCase();
        if (f.required && (v === "" || v == null)) bad = bad || f.label;
        if (f.pattern && v && !new RegExp("^(?:" + f.pattern + ")$").test(v)) bad = bad || f.label + " (format)";
        out[f.name] = v === "" ? null : v;
      }
      if (bad) { toast(`"${bad}" maydonini töğri töldiring`, true); return; }
      const btn = $("button[type=submit]", form); btn.disabled = true;
      try { await onSave(out); closeModal(); } catch (_) { /* xato toast orqali ko'rsatildi */ } finally { btn.disabled = false; }
    });
    onOpen && onOpen(form);
  }

  /* ---------------- auth ---------------- */
  const showLogin = (msg = "") => { $("#app").hidden = true; $("#auth").hidden = false; $("#loginErr").textContent = msg; };
  async function boot() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return showLogin();
    const { data: ok, error } = await sb.rpc("is_admin");
    if (error || !ok) {
      await sb.auth.signOut();
      return showLogin(error ? errText(error) : "Bu hisob admin emas. Supabase'da admins jadvaliga email qöşilganini tekşiring.");
    }
    $("#auth").hidden = true; $("#app").hidden = false;
    $("#userEmail").textContent = session.user.email;
    loadCourses().then(() => Promise.all([updateLeadsCount(), updateDebtorsCount()])).catch(() => {});
    await runAutoFinish();
    route();
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button[type=submit]", f);
    btn.disabled = true; $("#loginErr").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    btn.disabled = false;
    if (error) { $("#loginErr").textContent = errText(error); return; }
    f.password.value = "";
    boot();
  });
  $("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.hash = ""; showLogin(); });

  /* ---------------- router ---------------- */
  const VIEWS = {
    stat: ["Statistika", viewStat], leads: ["Arizalar", viewLeads], courses: ["Kurslar", viewCourses],
    teachers: ["Ustozlar", viewTeachers], "teacher-accounts": ["Ustozlar kabineti", viewTeacherAccounts],
    groups: ["Guruhlar", viewGroups], group: ["Guruh", viewGroup], students: ["Öquvçilar", viewStudents],
    payments: ["Öquvçilar tölovlari", viewPayments], receipts: ["Tölov kvitansiyalari", viewReceipts], debtors: ["Qarzdorlar", viewDebtors], finance: ["Moliyaviy hisobot", viewFinance],
    news: ["Yangiliklar va e'lonlar", viewNews], attendance: ["Ustozlar davomati", viewAttendance], certs: ["Sertifikatlar", viewCerts], settings: ["Sozlamalar", viewSettings],
  };
  function route() {
    if ($("#app").hidden) return;
    if (modal.classList.contains("is-open")) closeModal();
    const [k, arg] = location.hash.slice(1).split("/");
    const key = VIEWS[k] ? k : "stat";
    const navKey = key === "group" ? "groups" : key;
    $$("#sideNav a").forEach((a) => a.classList.toggle("is-active", a.dataset.view === navKey));
    $("#viewTitle").textContent = VIEWS[key][0];
    $("#viewActions").innerHTML = "";
    $("#view").onclick = null;
    $("#view").innerHTML = `<div class="empty">Yuklanmoqda...</div>`;
    $("#app").classList.remove("is-nav");
    VIEWS[key][1](arg && decodeURIComponent(arg)).catch((err) => {
      const msg = errText(err);
      $("#view").innerHTML = `<div class="card empty"><b>Ma'lumot yuklanmadi</b><p style="margin-top:6px">${esc(msg)}</p><p class="muted" style="margin-top:10px;font-size:13px">Supabase SQL Editor'da <code>supabase/FULL_SETUP.sql</code> (yoki <code>updates.sql</code>) faylini Run qiling.</p></div>`;
    });
  }
  addEventListener("hashchange", route);
  $("#burger").addEventListener("click", () => $("#app").classList.toggle("is-nav"));
  const actions = (html) => { $("#viewActions").innerHTML = html; };

  async function loadCourses() { state.courses = await q(sb.from("courses").select("*").order("sort")); return state.courses; }
  const courseOpts = (empty = "— tanlanmagan —") => ({ "": empty, ...Object.fromEntries(state.courses.map((c) => [c.id, c.title])) });
  const courseName = (id) => (state.courses.find((c) => c.id === id) || {}).title || "—";
  async function updateLeadsCount() {
    const { count } = await sb.from("leads").select("id", { count: "exact", head: true }).eq("status", "new");
    $("#leadsCount").textContent = count ? count : "";
  }
  async function updateCertCount() {
    const { count, error } = await sb.from("certificates").select("id", { count: "exact", head: true }).eq("status", "pending");
    $("#certsCount").textContent = !error && count ? count : "";
  }
  async function updateDebtorsCount() {
    try {
      let res = await sb.from("payments").select("id", { count: "exact", head: true }).eq("cancelled", false).or("status.eq.debtor,debt_amount.gt.0");
      if (res.error && /cancelled/i.test(res.error.message || "")) {
        res = await sb.from("payments").select("id", { count: "exact", head: true }).or("status.eq.debtor,debt_amount.gt.0");
      }
      const el = $("#debtorsCount");
      if (el) el.textContent = !res.error && res.count ? res.count : "";
    } catch (_) { /* payments jadvali hali yaratilmagan bölishi mumkin */ }
  }
  const attStartDate = (s, g) => {
    if (s && s.join_type === "new" && s.joined_at) {
      return s.joined_at > g.start_date ? s.joined_at : g.start_date;
    }
    return g.start_date;
  };
  async function insertGroupStudents(rows) {
    let res = await sb.from("group_students").insert(rows);
    if (res.error && /join_type/i.test(res.error.message || "")) {
      const stripped = rows.map(({ join_type, ...rest }) => rest);
      res = await sb.from("group_students").insert(stripped);
    }
    if (res.error) throw res.error;
    return res.data;
  }
  async function nextStudentCode() {
    let codes = [];
    try {
      const rows = await fetchAll(() => sb.from("students").select("code"));
      codes = (rows || []).map((r) => r.code).filter(Boolean);
    } catch (_) {}
    if (!codes.length) {
      try {
        const a = await sb.from("attendance").select("code").eq("type", "student");
        if (!a.error && a.data) codes = a.data.map((r) => r.code).filter(Boolean);
      } catch (_) {}
    }
    let bestNum = -1, bestPrefix = "MG-", bestWidth = 0;
    for (const raw of codes) {
      const s = String(raw || "").trim().toUpperCase();
      const m = s.match(/^(.*?)(\d+)$/);
      if (!m) continue;
      const n = Number(m[2]);
      if (n > bestNum) {
        bestNum = n;
        bestPrefix = m[1];
        bestWidth = m[2].startsWith("0") ? m[2].length : 0;
      }
    }
    if (bestNum < 0) return "MG-2001";
    const nextStr = String(bestNum + 1);
    const padded = bestWidth > nextStr.length ? nextStr.padStart(bestWidth, "0") : nextStr;
    return bestPrefix + padded;
  }
  // muddati tugagan guruhlarni yakunlab, sertifikatlarni avtomatik yaratish
  async function runAutoFinish() {
    try {
      const { data, error } = await sb.rpc("finish_due_groups");
      if (!error && data > 0) toast(`Muddati tugagan guruhlar yakunlandi — ${data} ta sertifikat tasdiqlaşni kutmoqda`);
    } catch (_) { /* crm.sql hali işga tuşirilmagan bölishi mumkin */ }
    updateCertCount().catch(() => {});
  }
  async function loadTeachers() {
    let tRes = [], aRes = [];
    try {
      tRes = await q(sb.from("teachers").select("*").order("sort"));
    } catch (_) { tRes = []; }
    try {
      const a = await sb.from("attendance").select("code,name,course_id,grp").eq("type", "teacher").order("name");
      if (!a.error && a.data) aRes = a.data;
    } catch (_) { aRes = []; }

    // Bitta ustoz bir nechta fanda o'qitishi mumkin. Ro'yxatda u faqat bir marta
    // ko'rinadi, fanlari esa _rows ichida saqlanadi (har biri o'z ID siga ega).
    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const list = [];
    const byName = new Map();
    for (const t of (tRes || [])) {
      const k = norm(t.name);
      if (!k) { list.push({ ...t, _ids: [t.id], _rows: [t] }); continue; }
      const ex = byName.get(k);
      if (ex) {
        ex._rows.push(t);
        if (!ex._ids.includes(t.id)) ex._ids.push(t.id);
        if (!ex.course_id) ex.course_id = t.course_id;
        if (!ex.role && t.role) ex.role = t.role;
        if (t.active) ex.active = true;
      } else {
        const item = { ...t, _ids: [t.id], _rows: [t] };
        byName.set(k, item);
        list.push(item);
      }
    }

    for (const a of aRes) {
      const k = norm(a.name);
      if (!k) continue;
      const t = byName.get(k);
      if (t) {
        t.attendance_code = t.attendance_code || a.code;
        if (!t.role && a.grp) t.role = a.grp;
        t._attendance = a;
      } else {
        const item = {
          id: "att:" + a.code,
          name: a.name,
          role: a.grp ? `${a.code} · ${a.grp}` : a.code,
          course_id: a.course_id,
          attendance_code: a.code,
          active: true,
          _fromAtt: true,
          _ids: ["att:" + a.code],
          _rows: [],
          _attendance: a,
        };
        byName.set(k, item);
        list.push(item);
      }
    }
    state.teachers = list;
    return state.teachers;
  }
  const teacherIds = (t) => new Set([t.id, ...(t._ids || []), t.attendance_code, t.attendance_code ? "att:" + t.attendance_code : null].filter(Boolean));
  const teacherSubjects = (t) => {
    const ids = new Set([t.course_id, ...(t._rows || []).map((r) => r.course_id)].filter(Boolean));
    return [...ids].map(courseName).filter((x) => x && x !== "—");
  };
  const findTeacher = (id) => (state.teachers || []).find((x) => teacherIds(x).has(id));
  const teacherIdForCourse = (id, courseId) => {
    const t = findTeacher(id);
    if (!t) return id;
    const row = (t._rows || []).find((r) => r.course_id === courseId);
    return row ? row.id : t.id;
  };
  const teacherForCourse = (courseId) => (state.teachers || []).find((t) => t.course_id === courseId || (t._rows || []).some((r) => r.course_id === courseId));
  const teacherOpts = () => {
    const opts = { "": "— tanlanmagan —" };
    for (const t of state.teachers || []) {
      const subs = teacherSubjects(t).join(", ");
      const tag = t._fromAtt ? ` [Davomat: ${t.attendance_code}]` : t.attendance_code ? ` [${t.attendance_code}]` : "";
      const role = t.role ? ` · ${t.role}` : "";
      opts[t.id] = `${t.name}${role}${subs ? ` · ${subs}` : ""}${tag}`;
    }
    return opts;
  };
  const teacherName = (id) => {
    if (!id) return "—";
    const t = findTeacher(id);
    return t ? t.name : "—";
  };
  const courseOf = (id) => state.courses.find((c) => c.id === id) || {};

  /* ================= STATISTIKA ================= */
  async function viewStat() {
    const days = state.statDays;
    actions(`<div class="seg" id="rangeSeg">${[7, 30, 90].map((d) => `<button data-d="${d}" class="${d === days ? "is-active" : ""}">${d} kun</button>`).join("")}</div>`);
    $("#rangeSeg").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) { state.statDays = +b.dataset.d; viewStat(); } };
    const [daily, br] = await Promise.all([q(sb.rpc("stats_daily", { p_days: days })), q(sb.rpc("stats_breakdown", { p_days: days }))]);
    const today = daily[daily.length - 1] || { views: 0, visitors: 0, leads: 0 };
    const yest = daily[daily.length - 2] || { views: 0, visitors: 0 };
    const sum = (k) => daily.reduce((a, d) => a + Number(d[k] || 0), 0);
    const delta = (a, b) => {
      a = +a; b = +b;
      if (!b) return a ? `<em class="up">▲ keça 0 edi</em>` : `<em class="flat">keça ham 0</em>`;
      const p = Math.round((a - b) / b * 100);
      return `<em class="${p > 0 ? "up" : p < 0 ? "down" : "flat"}">${p > 0 ? "▲" : p < 0 ? "▼" : "•"} ${Math.abs(p)}% keçaga nisbatan</em>`;
    };
    const devs = br.devices || {}, devTotal = Object.values(devs).reduce((a, b) => a + b, 0) || 1;
    const DEV = { mobile: "📱 Telefon", tablet: "📟 Planşet", desktop: "🖥 Kompyuter" };
    const refs = br.referrers || [], refMax = Math.max(1, ...refs.map((r) => r.count));
    // CRM ko'rsatkichlari (crm.sql ishga tushirilmagan bo'lsa — ko'rsatilmaydi)
    let crmHtml = "";
    try {
      const [ga, st, cp, mt] = await Promise.all([
        sb.from("groups").select("id", { count: "exact", head: true }).eq("status", "active"),
        sb.from("students").select("id", { count: "exact", head: true }),
        sb.from("certificates").select("id", { count: "exact", head: true }).eq("status", "pending"),
        sb.from("marks").select("status").eq("day", today()),
      ]);
      if (!ga.error && !st.error && !cp.error && !mt.error) {
        const came = mt.data.filter((m) => m.status !== 0).length;
        crmHtml = `<div class="kpis">
          <a class="kpi" href="#groups" style="--k:#dcf6ea"><small>Faol guruhlar</small><b>${num(ga.count)}</b><em class="flat">Guruhlarni oçiş →</em></a>
          <a class="kpi" href="#students" style="--k:#e3f2fd"><small>Öquvçilar</small><b>${num(st.count)}</b><em class="flat">Jami röyxatda</em></a>
          <div class="kpi" style="--k:#efe9fd"><small>Bugungi davomat</small><b>${mt.data.length ? Math.round(came / mt.data.length * 100) + "%" : "—"}</b><em class="flat">${mt.data.length ? `${came} / ${mt.data.length} öquvçi keldi` : "Bugun hali belgilanmagan"}</em></div>
          <a class="kpi" href="#certs" style="--k:#fff4d6"><small>Tasdiqlaş kutayotgan sertifikatlar</small><b>${num(cp.count)}</b><em class="${cp.count ? "up" : "flat"}">${cp.count ? "Tasdiqlaş →" : "Hammasi tasdiqlangan"}</em></a>
        </div>`;
      }
    } catch (_) { /* ixtiyoriy */ }
    $("#view").innerHTML = `${crmHtml}
      <div class="kpis">
        <div class="kpi" style="--k:#dcf6ea"><small>Bugungi taşrifçilar</small><b>${num(today.visitors)}</b>${delta(today.visitors, yest.visitors)}</div>
        <div class="kpi" style="--k:#e3f2fd"><small>Bugungi sahifa körişlar</small><b>${num(today.views)}</b>${delta(today.views, yest.views)}</div>
        <div class="kpi" style="--k:#efe9fd"><small>${days} kunda körişlar</small><b>${num(sum("views"))}</b><em class="flat">Jami: ${num(br.total_visitors)} noyob taşrifçi</em></div>
        <div class="kpi" style="--k:#fff4d6"><small>Yangi arizalar</small><b>${num(br.leads_new)}</b><em class="flat">${days} kunda: ${num(sum("leads"))} ta ariza</em></div>
      </div>
      <div class="card">
        <div class="card__head"><h3>Kunlik taşriflar</h3><div class="legend"><span><i style="background:#bfeedb"></i>Taşrifçilar</span><span><i style="background:var(--sky)"></i>Körişlar</span></div></div>
        <div class="chart" id="chart"><div class="chart__tip" id="tip"></div></div>
      </div>
      <div class="split">
        <div class="card"><div class="card__head"><h3>Qurilmalar</h3></div><div class="hbars">${Object.keys(DEV).map((k) => { const c = devs[k] || 0; return `<div><div class="hbar__row"><span>${DEV[k]}</span><span>${num(c)} · ${Math.round(c / devTotal * 100)}%</span></div><div class="hbar__track"><div class="hbar__fill" style="width:${c / devTotal * 100}%"></div></div></div>`; }).join("")}</div></div>
        <div class="card"><div class="card__head"><h3>Qayerdan kelişdi</h3></div><div class="hbars">${refs.length ? refs.map((r) => `<div><div class="hbar__row"><span>${esc(r.source)}</span><span>${num(r.count)}</span></div><div class="hbar__track"><div class="hbar__fill" style="width:${r.count / refMax * 100}%;background:var(--sky)"></div></div></div>`).join("") : `<div class="empty">Hali ma'lumot yöq</div>`}</div></div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card__head"><h3>Kunlik hisobot</h3><button class="btn btn--ghost btn--sm" id="csvDaily">⬇ Excel (CSV)</button></div>
        <div class="table-wrap"><table><thead><tr><th>Sana</th><th class="num">Taşrifçilar</th><th class="num">Körişlar</th><th class="num">Arizalar</th></tr></thead>
        <tbody>${[...daily].reverse().map((d) => `<tr><td>${longDay(d.day, { weekday: "short", day: "2-digit", month: "long" })}</td><td class="num">${num(d.visitors)}</td><td class="num">${num(d.views)}</td><td class="num">${num(d.leads)}</td></tr>`).join("")}</tbody></table></div>
      </div>`;
    $("#csvDaily").onclick = () => downloadCSV(`hisobot-${days}-kun.csv`, [["Sana", "Taşrifçilar", "Körişlar", "Arizalar"], ...daily.map((d) => [d.day, d.visitors, d.views, d.leads])]);
    drawChart($("#chart"), daily);
  }
  let chartResize;
  function drawChart(el, data) {
    const render = () => {
      const W = el.clientWidth, H = el.clientHeight, pl = 34, pr = 8, pt = 10, pb = 26;
      if (W < 80 || H < 60) return; // konteyner hali chizilmagan
      const iw = W - pl - pr, ih = H - pt - pb, n = data.length;
      const max = Math.max(4, ...data.map((d) => Math.max(+d.views, +d.visitors)));
      const mag = Math.pow(10, Math.floor(Math.log10(max)));
      const step = max / mag > 5 ? mag : max / mag > 2 ? mag / 2 : mag / 5;
      const top = Math.ceil(max / step) * step;
      const y = (v) => pt + ih - (v / top) * ih;
      const bw = iw / n, x = (i) => pl + i * bw + bw / 2;
      const ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v));
      const every = Math.ceil(n / Math.max(4, Math.floor(iw / 56)));
      const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(+d.views).toFixed(1)}`).join("");
      el.querySelector("svg")?.remove();
      el.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kunlik taşriflar grafigi">
        <g class="grid">${ticks.map((t) => `<line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/>`).join("")}</g>
        <g class="axis">${ticks.map((t) => `<text x="${pl - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("")}
        ${data.map((d, i) => (i % every === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtDay(d.day)}</text>` : "").join("")}</g>
        ${data.map((d, i) => { const h = pt + ih - y(+d.visitors); const w = Math.max(3, bw * .62); return `<rect class="bar" data-i="${i}" x="${x(i) - w / 2}" y="${y(+d.visitors)}" width="${w}" height="${Math.max(0, h)}" rx="${Math.min(5, w / 3)}"/>`; }).join("")}
        <path class="line" d="${line}"/>
        ${n <= 31 ? data.map((d, i) => `<circle class="dot" cx="${x(i)}" cy="${y(+d.views)}" r="3"/>`).join("") : ""}
        ${data.map((d, i) => `<rect data-hit="${i}" x="${pl + i * bw}" y="${pt}" width="${bw}" height="${ih}" fill="transparent"/>`).join("")}
      </svg>`);
      const tip = $("#tip", el), svg = el.querySelector("svg");
      const clear = () => { tip.style.opacity = 0; $$(".bar", svg).forEach((b) => b.classList.remove("is-hover")); };
      svg.onmousemove = (e) => {
        const r = e.target.closest("[data-hit]"); clear();
        if (!r) return;
        const i = +r.dataset.hit, d = data[i];
        $(`.bar[data-i="${i}"]`, svg).classList.add("is-hover");
        tip.innerHTML = `<b>${longDay(d.day, { day: "2-digit", month: "long" })}</b>${num(d.visitors)} taşrifçi · ${num(d.views)} köriş · ${num(d.leads)} ariza`;
        tip.style.left = Math.min(Math.max(x(i), 120), W - 120) + "px";
        tip.style.top = Math.min(y(+d.views), y(+d.visitors)) + "px";
        tip.style.opacity = 1;
      };
      svg.onmouseleave = clear;
    };
    render();
    removeEventListener("resize", chartResize);
    chartResize = () => { if (document.body.contains(el)) render(); };
    addEventListener("resize", chartResize);
  }

  /* ================= ARIZALAR ================= */
  async function viewLeads() {
    if (!state.courses.length) await loadCourses();
    const rows = await q(sb.from("leads").select("*").order("created_at", { ascending: false }).limit(1000));
    actions(`<button class="btn btn--ghost" id="csvLeads">⬇ Excel (CSV)</button>`);
    $("#view").innerHTML = `<div class="card">
      <div class="toolbar">
        <input class="input" id="lq" placeholder="🔍 Ism yoki telefon böyiça qidiriş" />
        <select class="input" id="ls"><option value="">Barça holatlar</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
        <select class="input" id="lt"><option value="">Barça turlar</option>${Object.entries(LTYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
        <span class="muted" id="lcount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Sana</th><th>Ism / telefon</th><th>Turi</th><th>Kurs</th><th>Xabar</th><th>Holat</th><th></th></tr></thead><tbody id="ltb"></tbody></table></div></div>`;
    const draw = () => {
      const qv = $("#lq").value.trim().toLowerCase(), sv = $("#ls").value, tv = $("#lt").value;
      const list = rows.filter((r) => (!sv || r.status === sv) && (!tv || r.type === tv) && (!qv || (r.name + " " + r.phone).toLowerCase().includes(qv)));
      $("#lcount").textContent = `${list.length} ta`;
      $("#ltb").innerHTML = list.length ? list.map((r) => `<tr>
        <td style="white-space:nowrap">${fmtDate(r.created_at)}</td>
        <td><b>${esc(r.name)}</b><a class="sub" href="tel:${esc(String(r.phone).replace(/\s/g, ""))}">${esc(r.phone)}</a></td>
        <td><span class="pill">${esc(LTYPE[r.type] || r.type)}</span></td>
        <td>${esc(courseName(r.course))}${r.time ? `<span class="sub">${esc(r.time)}</span>` : ""}</td>
        <td style="max-width:260px">${esc(r.message || "—")}</td>
        <td><select class="status pill--${r.status}" data-id="${r.id}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === r.status ? "selected" : ""}>${v}</option>`).join("")}</select></td>
        <td><div class="actions">${r.type !== "teacher" ? `<button class="icon-btn" data-stu="${r.id}" title="Öquvçiga aylantiriş">👤</button>` : ""}<button class="icon-btn del" data-del="${r.id}" title="Öçiriş">🗑</button></div></td></tr>`).join("")
        : `<tr><td colspan="7"><div class="empty"><b>Arizalar yöq</b>Saytdagi formalar orqali kelgan arizalar şu yerda çiqadi.</div></td></tr>`;
    };
    draw();
    ["#lq", "#ls", "#lt"].forEach((s) => $(s).addEventListener("input", draw));
    $("#ltb").addEventListener("change", async (e) => {
      const s = e.target.closest("select.status"); if (!s) return;
      await q(sb.from("leads").update({ status: s.value }).eq("id", s.dataset.id));
      rows.find((r) => String(r.id) === s.dataset.id).status = s.value; s.className = `status pill--${s.value}`;
      toast("Holat yangilandi"); updateLeadsCount();
    });
    $("#ltb").addEventListener("click", async (e) => {
      const st = e.target.closest("[data-stu]");
      if (st) {
        const r = rows.find((x) => String(x.id) === st.dataset.stu);
        return studentModal({
          title: "Arizadan öquvçi yaratiş", values: { full_name: r.name, phone: r.phone, note: r.message || "" }, leadId: r.id, courseHint: r.course,
          onSaved: async () => {
            await q(sb.from("leads").update({ status: "done" }).eq("id", r.id));
            r.status = "done"; draw(); updateLeadsCount();
          },
        });
      }
      const b = e.target.closest("[data-del]"); if (!b) return;
      if (!(await confirmDlg("Bu ariza butunlay öçiriladi. Davom etasizmi?"))) return;
      await q(sb.from("leads").delete().eq("id", b.dataset.del));
      rows.splice(rows.findIndex((r) => String(r.id) === b.dataset.del), 1); draw(); toast("Öçirildi"); updateLeadsCount();
    });
    $("#csvLeads").onclick = () => downloadCSV("arizalar.csv", [["Sana", "Ism", "Telefon", "Turi", "Kurs", "Vaqt", "Xabar", "Holat"], ...rows.map((r) => [fmtDate(r.created_at), r.name, r.phone, LTYPE[r.type], courseName(r.course), r.time, r.message, STATUS[r.status]])]);
  }

  /* ================= KURSLAR ================= */
  const courseFields = (isNew) => [
    { group: [{ name: "title", label: "Kurs nomi", required: true }, { name: "id", label: "ID (lotin, kiçik harf)", required: true, disabled: !isNew, pattern: "[a-z0-9-]+", placeholder: "masalan: python", help: isNew ? "Keyin özgartirib bölmaydi" : "" }] },
    { group: [{ name: "cat", label: "Bölim", type: "select", options: CATS }, { name: "icon", label: "Belgi (rasm bölmasa)", type: "select", options: ICONS }] },
    { name: "image", label: "Kurs rasmi", type: "image", folder: "courses", help: "Tavsiya: gorizontal, 1200×900 px, 5 MB gaça" },
    { group: [{ name: "level", label: "Daraja" }, { name: "duration", label: "Davomiyligi", placeholder: "8 oy" }] },
    { group: [{ name: "price", label: "Narxi (söm / oy)", placeholder: "450 000" }, { name: "lessons", label: "Dars jadvali", placeholder: "Haftada 3 marta · 2 soat" }] },
    { name: "description", label: "Tavsif", type: "textarea" },
    { name: "tags", label: "Teglar (vergul bilan)", type: "tags", placeholder: "Python, Frontend, Git" },
    { group: [{ name: "color", label: "Asosiy rang", type: "color" }, { name: "soft", label: "Oç fon rangi", type: "color" }, { name: "sort", label: "Tartib raqami", type: "number" }] },
    { name: "active", label: "Saytda körsatilsin", type: "check" },
  ];
  async function viewCourses() {
    await loadCourses();
    actions(`<button class="btn btn--primary" id="addCourse">+ Yangi kurs</button>`);
    $("#view").innerHTML = state.courses.length ? `<div class="ents">${state.courses.map((c) => `
      <div class="ent" style="--soft:${esc(c.soft)};--c:${esc(c.color)}">
        <div class="ent__img">📘${c.image ? `<img src="${esc(imgUrl(c.image))}" alt="" />` : ""}<span class="pill ${c.active ? "pill--done" : "pill--off"}">${c.active ? "Saytda" : "Yaşirin"}</span></div>
        <div class="ent__body"><h4>${esc(c.title)}</h4><p>${esc(CATS[c.cat])} · ${esc(c.duration || "")} · ${esc(c.price || "")} söm</p></div>
        <div class="ent__foot"><span class="muted" style="font-size:12px">#${c.sort ?? ""} · ${esc(c.id)}</span><div class="actions"><button class="icon-btn" data-newgroup="${esc(c.id)}" title="Şu kursga yangi guruh oçiş">👥</button><button class="icon-btn" data-edit="${esc(c.id)}" title="Tahrirlaş">✏️</button><button class="icon-btn del" data-del="${esc(c.id)}" title="Öçiriş">🗑</button></div></div>
      </div>`).join("")}</div>` : `<div class="card empty"><b>Kurslar yöq</b>"+ Yangi kurs" tugmasi orqali qöşing.</div>`;
    $("#addCourse").onclick = () => formModal({
      title: "Yangi kurs", fields: courseFields(true), values: { color: "#22c58b", soft: "#e3f7ee", sort: state.courses.length + 1, active: true },
      onSave: async (v) => { await q(sb.from("courses").insert(v)); toast("Kurs qöşildi"); viewCourses(); },
    });
    $("#view").onclick = async (e) => {
      const ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]"), ng = e.target.closest("[data-newgroup]");
      if (ng) return groupModal({ values: { course_id: ng.dataset.newgroup } });
      if (ed) {
        const c = state.courses.find((x) => x.id === ed.dataset.edit);
        formModal({ title: "Kursni tahrirlaş", fields: courseFields(false), values: c, onSave: async (v) => { await q(sb.from("courses").update(v).eq("id", c.id)); toast("Saqlandi"); viewCourses(); } });
      }
      if (dl) {
        if (!(await confirmDlg("Kurs öçiriladi. Unga boğlangan ustoz va davomat yozuvlarida kurs böş qoladi."))) return;
        await q(sb.from("courses").delete().eq("id", dl.dataset.del)); toast("Öçirildi"); viewCourses();
      }
    };
  }

  /* ================= USTOZLAR ================= */
  const teacherFields = () => [
    { group: [{ name: "name", label: "Ism familiya", required: true }, { name: "role", label: "Mutaxassislik", placeholder: "Python & Backend" }] },
    { name: "photo", label: "Rasm", type: "image", folder: "teachers", help: "Tavsiya: vertikal portret, 800×920 px, 5 MB gaça" },
    { group: [{ name: "course_id", label: "Kurs", type: "select", options: courseOpts() }, { name: "exp", label: "Tajriba", placeholder: "5 yil" }] },
    { name: "note", label: "Yutuq / qisqa ma'lumot", placeholder: "IELTS 8.0" },
    { group: [{ name: "sort", label: "Tartib raqami", type: "number" }] },
    { name: "active", label: "Saytda körsatilsin", type: "check" },
  ];
  async function viewTeachers() {
    if (!state.courses.length) await loadCourses();
    await loadTeachers();
    const cards = (state.teachers || []).filter((t) => (t._rows || []).length);
    actions(`<button class="btn btn--primary" id="addT">+ Yangi ustoz</button>`);
    $("#view").innerHTML = cards.length ? `<div class="ents">${cards.map((t) => {
      const subjectRows = t._rows || [];
      const first = subjectRows[0] || t;
      const c = state.courses.find((x) => x.id === first.course_id) || {};
      const subs = subjectRows.map((r) => {
        const rc = state.courses.find((x) => x.id === r.course_id) || {};
        return `<div class="tsub">
          <span class="pill" style="background:${esc(rc.soft || "#eef6f1")};color:var(--text)">${esc(rc.title || "Fan tanlanmagan")}</span>
          <div class="actions">
            <button class="icon-btn" data-edit="${esc(r.id)}" title="Şu fanni tahrirlaş">✏️</button>
            <button class="icon-btn del" data-del="${esc(r.id)}" title="Şu fanni öçiriş">🗑</button>
          </div>
        </div>`;
      }).join("");
      return `<div class="ent ent--tall" style="--soft:${esc(c.soft || "#eef6f1")};--c:${esc(c.color || "#0f8a5f")}">
        <div class="ent__img"><span class="initials">${esc(initials(t.name))}</span>${first.photo ? `<img src="${esc(imgUrl(first.photo))}" alt="" />` : ""}<span class="pill ${t.active ? "pill--done" : "pill--off"}">${t.active ? "Saytda" : "Yaşirin"}</span></div>
        <div class="ent__body"><h4>${esc(t.name)}</h4><p>${esc(t.role || "")}${subjectRows.length > 1 ? ` · ${subjectRows.length} ta fan` : ""}</p><div class="tsubs">${subs}</div></div>
        <div class="ent__foot"><span class="muted" style="font-size:12px">${esc(first.exp || "")}</span><div class="actions"><button class="icon-btn" data-addsub="${esc(t.id)}" title="Şu ustozga yana fan qöşiş">➕</button></div></div>
      </div>`;
    }).join("")}</div>` : `<div class="card empty"><b>Ustozlar yöq</b>"+ Yangi ustoz" tugmasi orqali qöşing.</div>`;
    $("#addT").onclick = () => formModal({
      title: "Yangi ustoz", fields: teacherFields(), values: { sort: cards.length + 1, active: true },
      onSave: async (v) => { await q(sb.from("teachers").insert(v)); toast("Ustoz qöşildi"); viewTeachers(); },
    });
    $("#view").onclick = async (e) => {
      const ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]"), add = e.target.closest("[data-addsub]");
      const allRows = cards.flatMap((t) => (t._rows || []).map((r) => ({ ...r, _teacher: t })));
      if (add) {
        const t = cards.find((x) => x.id === add.dataset.addsub);
        if (!t) return;
        const first = (t._rows || [])[0] || {};
        formModal({
          title: `${t.name} — yangi fan qöşiş`,
          fields: teacherFields(),
          values: { name: t.name, role: t.role || "", photo: first.photo || "", course_id: "", exp: first.exp || "", note: first.note || "", sort: allRows.length + 1, active: t.active !== false },
          onSave: async (v) => { await q(sb.from("teachers").insert(v)); toast("Yangi fan biriktirildi"); viewTeachers(); },
        });
        return;
      }
      if (ed) {
        const r = allRows.find((x) => x.id === ed.dataset.edit);
        if (!r) return;
        formModal({
          title: "Ustoz fanini tahrirlaş", fields: teacherFields(), values: r,
          onSave: async (v) => {
            const t = r._teacher;
            const rowsOf = (t && t._rows) || [r];
            if (rowsOf.length > 1) {
              const { course_id, sort, ...common } = v;
              await q(sb.from("teachers").update(common).in("id", rowsOf.map((x) => x.id)));
              await q(sb.from("teachers").update({ course_id, sort }).eq("id", r.id));
            } else {
              await q(sb.from("teachers").update(v).eq("id", r.id));
            }
            toast("Saqlandi"); viewTeachers();
          },
        });
      }
      if (dl) {
        const r = allRows.find((x) => x.id === dl.dataset.del);
        if (!r) return;
        const t = r._teacher;
        const same = (t && t._rows) || [r];
        const isLast = same.length <= 1;
        const course = state.courses.find((x) => x.id === r.course_id) || {};
        const ok = await confirmDlg(isLast
          ? `${esc(t ? t.name : r.name)} ning barça ma'lumotlari va kabinet kirişi öçiriladi.`
          : `${esc(t ? t.name : r.name)} ning "${course.title || "fan"}" fan-boğlanişi öçiriladi. Ustozning boşqa fanlari va ma'lumotlari saqlanib qoladi.`, isLast ? "Ha, öçiriş" : "Ha, şu fanni öçiriş");
        if (!ok) return;
        if (isLast) {
          try {
            const refs = t ? [...new Set([r.id, ...(t._ids || [])])] : [r.id];
            const { data: accs } = await sb.from("teacher_accounts").select("id").in("teacher_ref", refs);
            for (const a of (accs || [])) await sb.rpc("admin_delete_teacher_account", { p_id: a.id });
          } catch (_) { /* ixtiyoriy */ }
          try { await sb.from("groups").update({ teacher_id: null }).eq("teacher_id", r.id); } catch (_) { /* ixtiyoriy */ }
        } else {
          const keep = same.find((x) => x.id !== r.id);
          if (keep) {
            try {
              await sb.from("groups").update({ teacher_id: keep.id }).eq("teacher_id", r.id);
            } catch (_) { /* ixtiyoriy */ }
            try {
              await sb.rpc("admin_move_teacher_account", { p_from: r.id, p_to: keep.id });
            } catch (_) { /* RPC hali qöşilmagan bölsa — login öçmaydi */ }
          }
        }
        await q(sb.from("teachers").delete().eq("id", r.id));
        toast(isLast ? "Ustoz öçirildi" : "Fan-boğlaniş öçirildi");
        viewTeachers();
      }
    };
  }

  /* ================= DAVOMAT ================= */
  const attFields = (isNew) => [
    { group: [{ name: "code", label: "Şaxsiy kod", required: true, disabled: !isNew, upper: true, pattern: "[A-Z0-9-]+", placeholder: "MG-1005", help: "Lotin harf, raqam va '-'" }, { name: "type", label: "Turi", type: "select", options: { student: "Öquvçi", teacher: "Ustoz" } }] },
    { name: "name", label: "Ism familiya", required: true },
    { group: [{ name: "course_id", label: "Kurs", type: "select", options: courseOpts() }, { name: "grp", label: "Guruh", placeholder: "IT-24 (ertalab)" }] },
    { name: "log", label: "Darslar", type: "log" },
  ];
  async function viewAttendance() {
    if (!state.courses.length) await loadCourses();
    const rows = await q(sb.from("attendance").select("*").order("code"));
    actions(`<button class="btn btn--primary" id="addA">+ Yangi öquvçi / ustoz</button>`);
    $("#view").innerHTML = `<div class="tplhint">ℹ️ Öquvçilar davomati endi <a class="link" href="#groups">Guruhlar</a> bölimida olinadi. Bu sahifa ustozlar va eski kodlar (MG-1001 kabi) davomati uçun qoldirildi.</div><div class="card">
      <div class="toolbar"><input class="input" id="aq" placeholder="🔍 Kod yoki ism" />
        <select class="input" id="at"><option value="">Hammasi</option><option value="student">Öquvçilar</option><option value="teacher">Ustozlar</option></select>
        <select class="input" id="ac"><option value="">Barça kurslar</option>${state.courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</select>
        <span class="muted" style="margin-left:auto;font-size:13px">Tez belgilaş: ✓ keldi · ✗ kelmadi — yangi dars qöşadi</span></div>
      <div class="table-wrap"><table><thead><tr><th>Kod</th><th>Ism</th><th>Kurs / guruh</th><th>Darslar</th><th class="num">Davomat</th><th></th></tr></thead><tbody id="atb"></tbody></table></div></div>`;
    const draw = () => {
      const qv = $("#aq").value.trim().toLowerCase(), tv = $("#at").value, cv = $("#ac").value;
      const list = rows.filter((r) => (!tv || r.type === tv) && (!cv || r.course_id === cv) && (!qv || (r.code + " " + r.name).toLowerCase().includes(qv)));
      $("#atb").innerHTML = list.length ? list.map((r) => {
        const p = pctOf(r.log);
        const dts = r.log_dates || [];
        const items = (r.log || []).map((s, idx) => {
          const d = dts[idx] ? fmtAttDate(dts[idx]) : `${idx + 1}-dars`;
          const stName = s === 1 ? "Keldi" : s === 0 ? "Kelmadi" : "Sababli";
          return `<i class="s${s}" title="${idx + 1}-dars · ${d} · ${stName}"></i>`;
        });
        const lastDate = dts.filter(Boolean).pop();
        return `<tr>
        <td><b style="font-family:ui-monospace,monospace">${esc(r.code)}</b><span class="sub">${r.type === "teacher" ? "Ustoz" : "Öquvçi"}</span></td>
        <td>${esc(r.name)}</td>
        <td>${esc(courseName(r.course_id))}<span class="sub">${esc(r.grp || "")}</span></td>
        <td>
          <div class="minilog">${items.slice(-30).join("") || '<span class="muted">—</span>'}</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:3px;flex-wrap:wrap">
            <span class="sub">${(r.log || []).length} ta dars${lastDate ? ` · Oxirgi sana: <b>${fmtAttDate(lastDate)}</b>` : ""}</span>
            ${(r.log || []).length ? `<button class="btn btn--ghost btn--sm" data-history="${esc(r.code)}" style="padding:2px 7px;font-size:11px" title="Barça darslar sanasini köriş">📅 Sanalar tarixi</button>` : ""}
          </div>
        </td>
        <td class="num"><span class="pct ${p >= 85 ? "good" : "bad"}">${p}%</span></td>
        <td><div class="actions"><button class="icon-btn" data-mark="1" data-code="${esc(r.code)}" title="Keldi">✓</button><button class="icon-btn" data-mark="0" data-code="${esc(r.code)}" title="Kelmadi">✗</button><button class="icon-btn" data-edit="${esc(r.code)}" title="Tahrirlaş">✏️</button><button class="icon-btn del" data-del="${esc(r.code)}" title="Öçiriş">🗑</button></div></td></tr>`;
      }).join("") : `<tr><td colspan="6"><div class="empty"><b>Yozuvlar yöq</b>"+ Yangi" tugmasi orqali öquvçi yoki ustoz qöşing.</div></td></tr>`;
    };
    draw();
    ["#aq", "#at", "#ac"].forEach((s) => $(s).addEventListener("input", draw));
    $("#addA").onclick = () => formModal({
      title: "Yangi yozuv", fields: attFields(true), values: { type: "student", log: [] },
      onSave: async (v) => { await q(sb.from("attendance").insert(v)); toast("Qöşildi"); viewAttendance(); },
    });
    $("#atb").onclick = async (e) => {
      const hist = e.target.closest("[data-history]");
      if (hist) {
        const r = rows.find((x) => x.code === hist.dataset.history);
        if (!r) return;
        const dts = r.log_dates || [];
        const ST_LABEL = { 1: ["Keldi", "s1"], 0: ["Kelmadi", "s0"], 2: ["Sababli", "s2"] };
        openModal(`<h3>Davomat sanalari tarixi — ${esc(r.name)} (${esc(r.code)})</h3>
          <p class="muted" style="margin-bottom:14px">${esc(courseName(r.course_id))}${r.grp ? " · " + esc(r.grp) : ""}</p>
          <div class="table-wrap" style="max-height:60vh;overflow-y:auto">
            <table><thead><tr><th>#</th><th>Dars sanasi va vaqti</th><th>Holat</th></tr></thead>
            <tbody>
              ${(r.log || []).length ? (r.log || []).map((s, i) => `<tr>
                <td class="muted">${i + 1}</td>
                <td><b>${dts[i] ? fmtAttDate(dts[i]) : `<span class="muted">Sana belgilanmagan (${i + 1}-dars)</span>`}</b></td>
                <td><span class="pill ${ST_LABEL[s] ? ST_LABEL[s][1] : ""}">${ST_LABEL[s] ? ST_LABEL[s][0] : s}</span></td>
              </tr>`).reverse().join("") : `<tr><td colspan="3"><div class="empty">Hali darslar belgilanmagan</div></td></tr>`}
            </tbody></table>
          </div>
          <div class="modal__foot"><button class="btn btn--primary" data-close>Yopiş</button></div>`);
        return;
      }
      const mk = e.target.closest("[data-mark]"), ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]");
      if (mk) {
        const r = rows.find((x) => x.code === mk.dataset.code);
        const log = [...(r.log || []), +mk.dataset.mark];
        const log_dates = [...(r.log_dates || [])];
        while (log_dates.length < (r.log || []).length) log_dates.push("");
        const stamp = nowStamp();
        log_dates.push(stamp);
        await q(sb.from("attendance").update({ log, log_dates, updated_at: new Date().toISOString() }).eq("code", r.code));
        r.log = log;
        r.log_dates = log_dates;
        draw();
        toast(`${r.name}: ${mk.dataset.mark === "1" ? "keldi" : "kelmadi"} deb belgilandi (${fmtAttDate(stamp)})`);
      }
      if (ed) {
        const r = rows.find((x) => x.code === ed.dataset.edit);
        formModal({ title: "Davomatni tahrirlaş", fields: attFields(false), values: r, onSave: async (v) => { await q(sb.from("attendance").update({ ...v, updated_at: new Date().toISOString() }).eq("code", r.code)); toast("Saqlandi"); viewAttendance(); } });
      }
      if (dl) {
        if (!(await confirmDlg(`${dl.dataset.del} kodi va uning barça davomati öçiriladi.`))) return;
        await q(sb.from("attendance").delete().eq("code", dl.dataset.del)); toast("Öçirildi"); viewAttendance();
      }
    };
  }

  /* ================= GURUHLAR ================= */
  const GSTATUS = { active: "Faol", finished: "Yakunlangan" };
  const firstNum = (s) => { const m = String(s || "").match(/\d+/); return m ? +m[0] : ""; };
  const daysText = (g) => (g.days || []).slice().sort().map((d) => WD[d]).join(", ");
  const groupProgress = (g) => {
    const total = Math.max(1, daysBetween(g.start_date, g.end_date) + 1);
    const done = Math.min(total, Math.max(0, daysBetween(g.start_date, today()) + 1));
    return { pct: g.status === "finished" ? 100 : Math.round(done / total * 100), left: Math.max(0, daysBetween(today(), g.end_date)) };
  };

  async function groupModal({ values = {}, group = null } = {}) {
    await Promise.all([state.courses.length ? null : loadCourses(), state.teachers ? null : loadTeachers()]);
    const isNew = !group;
    const v0 = isNew ? { start_date: today(), days: [1, 3, 5], ...values } : { ...group };
    if (!isNew && v0.teacher_id) {
      const t = findTeacher(v0.teacher_id);
      if (t) v0.teacher_id = t.id;
    }
    if (isNew && v0.course_id && !v0.months) v0.months = firstNum(courseOf(v0.course_id).duration);
    if (isNew && v0.months && !v0.end_date) v0.end_date = addDays(addMonths(v0.start_date, +v0.months), -1);
    if (isNew && v0.course_id && !v0.teacher_id) v0.teacher_id = (teacherForCourse(v0.course_id) || {}).id || "";
    if (isNew && v0.course_id && v0.fee == null) v0.fee = parseDigits(courseOf(v0.course_id).price);
    formModal({
      title: isNew ? "Yangi guruh" : "Guruhni tahrirlaş",
      values: v0,
      fields: [
        { group: [{ name: "course_id", label: "Kurs", type: "select", required: true, options: courseOpts("— kursni tanlang —") }, { name: "name", label: "Guruh nomi", required: true, placeholder: "IT-25 (ertalab)" }] },
        { group: [{ name: "teacher_id", label: "Ustoz", type: "select", options: teacherOpts() }, { name: "room", label: "Xona", placeholder: "2-xona" }] },
        { name: "fee", label: "Standart oylik tölov summasi (söm)", type: "number", placeholder: "Masalan: 450000", help: "Oddiy (çegirmasiz) öquvçilar uçun avtomatik belgilanadi" },
        { type: "sub", label: "Davomiyligi" },
        { group: [{ name: "start_date", label: "Boşlaniş sanasi", type: "date", required: true }, { name: "months", label: "Davomiyligi (oy)", type: "number", placeholder: "8" }, { name: "end_date", label: "Tugaş sanasi", type: "date", required: true }] },
        { type: "hint", label: "Oy sonini kiritsangiz, tugaş sanasi avtomatik hisoblanadi. Tugaş sanasidan keyingi kuni guruh avtomatik yakunlanadi va öquvçilarga sertifikat yaratiladi (tasdiqlaganingizdan keyin faollaşadi)." },
        { group: [{ name: "days", label: "Dars kunlari", type: "days", required: true }, { name: "time", label: "Dars vaqti", placeholder: "14:00 — 16:00" }] },
      ],
      onOpen: (form) => {
        const E = form.elements;
        const calc = () => { const m = +E.months.value; if (E.start_date.value && m > 0) E.end_date.value = addDays(addMonths(E.start_date.value, m), -1); };
        E.months.addEventListener("input", calc);
        E.start_date.addEventListener("change", calc);
        E.end_date.addEventListener("input", () => { E.months.value = ""; });
        E.course_id.addEventListener("change", () => {
          const c = courseOf(E.course_id.value);
          if (!E.months.value && firstNum(c.duration)) { E.months.value = firstNum(c.duration); calc(); }
          if (!E.teacher_id.value) { const t = teacherForCourse(c.id); if (t) E.teacher_id.value = t.id; }
          if (!E.fee.value && parseDigits(c.price)) E.fee.value = parseDigits(c.price);
        });
      },
      onSave: async (v) => {
        delete v.months;
        if (v.end_date < v.start_date) { toast("Tugaş sanasi boşlaniş sanasidan oldin bölişi mumkin emas", true); throw new Error("dates"); }
        if (v.teacher_id && String(v.teacher_id).startsWith("att:")) {
          const code = v.teacher_id.slice(4);
          const attT = (state.teachers || []).find((t) => t.id === v.teacher_id);
          try {
            const { data: exRows } = await sb.from("teachers").select("id").ilike("name", (attT ? attT.name : code).trim()).limit(1);
            const ex = exRows && exRows[0];
            if (ex && ex.id) {
              v.teacher_id = ex.id;
            } else if (attT) {
              const { data: ins } = await sb.from("teachers").insert({
                name: attT.name,
                role: attT.role || "Ustoz",
                course_id: attT.course_id || v.course_id || null,
                active: false
              }).select("id").maybeSingle();
              if (ins && ins.id) v.teacher_id = ins.id;
            }
          } catch (_) {}
        }
        if (v.teacher_id && !String(v.teacher_id).startsWith("att:")) {
          const t = findTeacher(v.teacher_id);
          const row = t && (t._rows || []).find((r) => r.course_id === v.course_id);
          if (row) v.teacher_id = row.id;
        }
        if (isNew) {
          const row = await q(sb.from("groups").insert(v).select().single());
          toast("Guruh yaratildi — endi öquvçilarni qöşing");
          state.gTab = "students"; location.hash = "group/" + row.id;
        } else {
          if (group.status === "finished" && v.end_date >= today()) { v.status = "active"; v.finished_at = null; }
          await q(sb.from("groups").update(v).eq("id", group.id));
          toast("Saqlandi"); route();
        }
      },
    });
  }

  async function viewGroups() {
    await Promise.all([loadCourses(), loadTeachers()]);
    const rows = await q(sb.from("groups").select("*, group_students(count)").order("start_date", { ascending: false }));
    const f = state.gFilter || "active";
    const cnt = (s) => rows.filter((r) => !s || r.status === s).length;
    actions(`<div class="seg" id="gSeg">${[["active", "Faol"], ["finished", "Yakunlangan"], ["", "Hammasi"]].map(([k, t]) => `<button data-f="${k}" class="${k === f ? "is-active" : ""}">${t} · ${cnt(k)}</button>`).join("")}</div><button class="btn btn--primary" id="addG">+ Yangi guruh</button>`);
    $("#view").innerHTML = `<div class="toolbar"><input class="input" id="gq" placeholder="🔍 Guruh yoki ustoz" /><select class="input" id="gc"><option value="">Barça kurslar</option>${state.courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</select></div><div id="glist"></div>`;
    const draw = () => {
      const qv = $("#gq").value.trim().toLowerCase(), cv = $("#gc").value;
      const list = rows.filter((r) => (!f || r.status === f) && (!cv || r.course_id === cv) && (!qv || `${r.name} ${teacherName(r.teacher_id)}`.toLowerCase().includes(qv)));
      $("#glist").innerHTML = list.length ? `<div class="groups">${list.map((g) => {
        const c = courseOf(g.course_id), p = groupProgress(g), n = (g.group_students && g.group_students[0] && g.group_students[0].count) || 0;
        return `<a class="grp" href="#group/${g.id}" style="--c:${esc(c.color || "#22c58b")};--soft:${esc(c.soft || "#e3f7ee")}">
          <div class="grp__top"><span class="pill grp__course">${esc(c.title || "Kurs tanlanmagan")}</span><span class="pill ${g.status === "active" ? "pill--done" : "pill--off"}">${GSTATUS[g.status]}</span></div>
          <h4>${esc(g.name)}</h4>
          <div class="grp__meta"><span>👩‍🏫 ${esc(teacherName(g.teacher_id))}</span><span>📅 ${longDay(g.start_date, { day: "numeric", month: "short", year: "numeric" })} — ${longDay(g.end_date, { day: "numeric", month: "short", year: "numeric" })}</span><span>🕒 ${esc(daysText(g))}${g.time ? " · " + esc(g.time) : ""}</span><span>👥 ${n} ta öquvçi${g.room ? " · " + esc(g.room) : ""}</span></div>
          <div class="prog"><i style="width:${p.pct}%"></i></div>
          <small>${g.status === "finished" ? "Yakunlangan" : g.start_date > today() ? `${daysBetween(today(), g.start_date)} kundan keyin boşlanadi` : `${p.pct}% ötdi · ${p.left} kun qoldi`}</small>
        </a>`;
      }).join("")}</div>` : `<div class="card empty"><b>Guruhlar yöq</b>${rows.length ? "Filtrni özgartirib köring." : `"+ Yangi guruh" tugmasi orqali birinçi guruhni oçing.`}</div>`;
    };
    draw();
    ["#gq", "#gc"].forEach((s) => $(s).addEventListener("input", draw));
    $("#gSeg").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { state.gFilter = b.dataset.f; viewGroups(); } };
    $("#addG").onclick = () => groupModal();
  }

  const CSTATUS = { pending: ["Tasdiqlaş kutilmoqda", "pill--contacted"], active: ["Amalda", "pill--done"], revoked: ["Bekor qilingan", "pill--rejected"] };
  const certState = (c) => c.revoked ? "revoked" : c.status === "pending" ? "pending" : "active";

  async function viewGroup(id) {
    await Promise.all([state.courses.length ? null : loadCourses(), loadTeachers()]);
    const [g, members, marks, certs] = await Promise.all([
      q(sb.from("groups").select("*").eq("id", id).maybeSingle()),
      fetchAll(() => sb.from("group_students").select("*, students(*)").eq("group_id", id)),
      fetchAll(() => sb.from("marks").select("student_id,day,status").eq("group_id", id).order("day")),
      q(sb.from("certificates").select("id,number,status,revoked,student_id").eq("group_id", id)),
    ]);
    if (!g) { $("#view").innerHTML = `<div class="card empty"><b>Guruh topilmadi</b><a class="link" href="#groups">← Guruhlar röyxatiga qaytiş</a></div>`; return; }
    const c = courseOf(g.course_id), p = groupProgress(g);
    $("#viewTitle").textContent = g.name;
    const studs = members.filter((m) => m.students).map((m) => ({
      ...m.students,
      joined_at: m.joined_at,
      join_type: m.join_type || null,
      has_discount: Boolean(m.has_discount),
      custom_fee: m.custom_fee,
    })).sort((a, b) => a.full_name.localeCompare(b.full_name));
    const mk = new Map(marks.map((m) => [m.student_id + "|" + m.day, m.status]));
    const certBy = Object.fromEntries(certs.map((x) => [x.student_id, x]));
    const pctFor = (sid) => { const l = marks.filter((m) => m.student_id === sid); return l.length ? Math.round(l.filter((m) => m.status !== 0).length / l.length * 100) : null; };
    const planned = lessonDays(g), passed = lessonDays(g, today());

    actions(`<a class="btn btn--ghost" href="#groups">← Guruhlar</a><button class="btn btn--ghost" id="gEdit">✏️ Tahrirlaş</button>${g.status === "active"
      ? `<button class="btn btn--primary" id="gFinish">🏁 Yakunlaş va sertifikat yaratiş</button>`
      : `<button class="btn btn--primary" id="gIssue">🎓 Yetişmayotgan sertifikatlarni yaratiş</button>`}<button class="icon-btn del" id="gDel" title="Guruhni öçiriş">🗑</button>`);

    const tab = state.gTab || "att";
    $("#view").innerHTML = `
      <div class="card ghead-card" style="--c:${esc(c.color || "#22c58b")}">
        <div class="ghead">
          <div><small>Kurs</small><b>${esc(c.title || "—")}</b></div>
          <div><small>Ustoz</small><b>${esc(teacherName(g.teacher_id))}</b></div>
          <div><small>Muddat</small><b>${longDay(g.start_date, { day: "numeric", month: "short", year: "numeric" })} — ${longDay(g.end_date, { day: "numeric", month: "short", year: "numeric" })}</b></div>
          <div><small>Jadval</small><b>${esc(daysText(g))}${g.time ? " · " + esc(g.time) : ""}</b></div>
          <div><small>Standart tölov</small><b>${g.fee != null ? num(g.fee) + " söm" : "Kiritilmagan"}</b></div>
          <div><small>Darslar</small><b>${passed.length} / ${planned.length} ötildi</b></div>
          <div><small>Holat</small><b><span class="pill ${g.status === "active" ? "pill--done" : "pill--off"}">${GSTATUS[g.status]}</span></b></div>
        </div>
        <div class="prog" style="margin-top:16px"><i style="width:${p.pct}%"></i></div>
      </div>
      <div class="seg tabs" id="gTabs">${[["att", "✅ Davomat oliş"], ["students", `👥 Öquvçilar · ${studs.length}`], ["journal", "📒 Jurnal"], ["payments", "💳 Tölovlar"]].map(([k, t]) => `<button data-t="${k}" class="${k === tab ? "is-active" : ""}">${t}</button>`).join("")}</div>
      <div id="gBody"></div>`;
    $("#gTabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { state.gTab = b.dataset.t; viewGroup(id); } };
    $("#gEdit").onclick = () => groupModal({ group: g });
    $("#gDel").onclick = async () => {
      if (!(await confirmDlg(`"${g.name}" guruhi, uning a'zoligi va davomat belgilari öçiriladi. Yaratilgan sertifikatlar saqlanib qoladi.`))) return;
      await q(sb.from("groups").delete().eq("id", g.id)); toast("Guruh öçirildi"); location.hash = "groups";
    };
    const afterIssue = (n) => { toast(n ? `${n} ta sertifikat yaratildi — "Sertifikatlar" bölimida tasdiqlang` : "Yangi sertifikat yaratilmadi (hammasida bor)"); updateCertCount(); viewGroup(id); };
    if ($("#gFinish")) $("#gFinish").onclick = async () => {
      if (!studs.length) { toast("Guruhda öquvçi yöq", true); return; }
      if (!(await confirmDlg(`Guruh hozir yakunlanadi va ${studs.length} ta öquvçiga sertifikat yaratiladi (tasdiqlaşingiz kerak böladi). Odatda bu tugaş sanasidan keyin avtomatik bajariladi.`, "Ha, yakunlaş"))) return;
      afterIssue(await q(sb.rpc("finish_group", { p_group: g.id })));
    };
    if ($("#gIssue")) $("#gIssue").onclick = async () => afterIssue(await q(sb.rpc("issue_group_certificates", { p_group: g.id })));

    const body = $("#gBody");
    const noStuds = `<div class="card empty"><b>Guruhda hali öquvçi yöq</b><button class="btn btn--primary" id="gAdd0" style="margin-top:12px">+ Öquvçi qöşiş</button></div>`;
    const openAdd = () => addStudentsModal(g, new Set(studs.map((s) => s.id)), () => { state.gTab = "students"; viewGroup(id); });

    /* --- Öquvçilar --- */
    if (tab === "students") {
      body.innerHTML = studs.length ? `<div class="card">
        <div class="card__head"><h3>Öquvçilar röyxati</h3><button class="btn btn--primary btn--sm" id="gAdd">+ Öquvçi qöşiş</button></div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Kod</th><th>Ism / telefon</th><th>Ota-ona</th><th>Tölov tarifi</th><th>Qöşilgan</th><th class="num">Davomat</th><th>Sertifikat</th><th></th></tr></thead><tbody>
        ${studs.map((s, i) => {
          const pc = pctFor(s.id), ct = certBy[s.id];
          const feeVal = s.has_discount ? (s.custom_fee ?? 0) : (g.fee ?? 0);
          const startD = attStartDate(s, g);
          return `<tr>
          <td class="muted">${i + 1}</td>
          <td><b class="mono">${esc(s.code)}</b></td>
          <td><b>${esc(s.full_name)}</b>${s.phone ? `<a class="sub" href="tel:${esc(s.phone.replace(/\s/g, ""))}">${esc(s.phone)}</a>` : ""}</td>
          <td>${s.parent_phone ? `<a href="tel:${esc(s.parent_phone.replace(/\s/g, ""))}">${esc(s.parent_phone)}</a>` : '<span class="muted">—</span>'}</td>
          <td>${s.has_discount ? `<span class="pill pill--discount">Çegirmali</span><span class="sub">${num(feeVal)} söm</span>` : `<span class="muted">Standart · ${num(feeVal)} söm</span>`}</td>
          <td style="white-space:nowrap">${longDay(startD, { day: "numeric", month: "short", year: "numeric" })}<span class="sub">${s.join_type === "new" ? "Yangi öquvçi" : "Avvalgi öquvçi"}</span></td>
          <td class="num">${pc == null ? '<span class="muted">—</span>' : `<span class="pct ${pc >= 85 ? "good" : "bad"}">${pc}%</span>`}</td>
          <td>${ct ? `<a href="#certs" class="pill ${CSTATUS[certState(ct)][1]}">${CSTATUS[certState(ct)][0]}</a>` : '<span class="muted">—</span>'}</td>
          <td><div class="actions"><button class="icon-btn" data-disc="${s.id}" title="Çegirma / tölov summasi">🏷</button><button class="icon-btn" data-sedit="${s.id}" title="Tahrirlaş">✏️</button><button class="icon-btn del" data-rm="${s.id}" title="Guruhdan çiqariş">✕</button></div></td></tr>`;
        }).join("")}
        </tbody></table></div></div>` : noStuds;
      if ($("#gAdd")) $("#gAdd").onclick = openAdd;
      body.onclick = async (e) => {
        if (e.target.closest("#gAdd0")) return openAdd();
        const dc = e.target.closest("[data-disc]"), ed = e.target.closest("[data-sedit]"), rm = e.target.closest("[data-rm]");
        if (dc) {
          const s = studs.find((x) => x.id === dc.dataset.disc);
          return discountModal(s, g, () => viewGroup(id));
        }
        if (ed) studentModal({ student: studs.find((s) => s.id === ed.dataset.sedit), onSaved: () => viewGroup(id) });
        if (rm) {
          const s = studs.find((x) => x.id === rm.dataset.rm);
          if (!(await confirmDlg(`${s.full_name} guruhdan çiqariladi va şu guruhdagi davomat belgilari öçadi. Öquvçining özi röyxatda qoladi.`, "Ha, çiqariş"))) return;
          await q(sb.from("group_students").delete().eq("group_id", g.id).eq("student_id", s.id)); toast("Guruhdan çiqarildi"); viewGroup(id);
        }
      };
      return;
    }

    /* --- Guruh tölovlari --- */
    if (tab === "payments") {
      if (!studs.length) { body.innerHTML = noStuds; body.onclick = (e) => { if (e.target.closest("#gAdd0")) openAdd(); }; return; }
      const month = state.payMonth || currentMonth();
      let payRows = [];
      try {
        payRows = await q(sb.from("payments").select("*").eq("group_id", g.id).eq("month", month));
      } catch (err) {
        body.innerHTML = `<div class="card empty"><b>Tölovlar jadvali topilmadi</b><p style="margin-top:6px">${esc(errText(err))}</p></div>`;
        return;
      }
      const payByStu = Object.fromEntries((payRows || []).map((x) => [x.student_id, x]));
      const items = studs.map((s) => buildPaymentItem({ group: g, student: s, membership: s, payment: payByStu[s.id], month }));
      body.innerHTML = `<div class="card">
        <div class="card__head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h3>Guruh tölovlari — ${esc(fmtMonth(month))}</h3>
            <input type="month" class="input" id="gpMonth" value="${esc(month)}" style="width:auto" />
          </div>
          <button class="btn btn--ghost btn--sm" id="gpXlsx">⬇ Excel (.xlsx)</button>
        </div>
        <div class="table-wrap"><table><thead><tr><th>Öquvçi</th><th>Tarif / Summa</th><th>Tölangan</th><th>Holat</th><th>Qarz</th><th>Tölov berilgan sana</th><th>Bazaga kiritilgan sana</th><th></th></tr></thead><tbody>
        ${items.map((it) => `<tr class="${it.hasDebt ? "debt-row" : ""}" style="${it.cancelled ? "opacity:.65" : ""}">
          <td><b>${esc(it.student.full_name)}</b><span class="sub mono">${esc(it.student.code)}</span></td>
          <td><b>${num(it.expected)} söm</b><span class="sub">${it.hasDiscount ? '<span class="pill pill--discount" style="padding:2px 7px;font-size:11px">Çegirmali</span>' : "Standart"}</span></td>
          <td><b>${it.payment ? (it.cancelled ? `<span class="muted" style="text-decoration:line-through">${num(it.rawPaid)} söm</span>` : num(it.paid) + " söm") : "—"}</b></td>
          <td><span class="pill ${PSTATUS[it.status][1]}">${PSTATUS[it.status][0]}</span></td>
          <td>${it.hasDebt ? `<b style="color:#b84343">${num(it.debt)} söm</b>${it.debtMonths ? `<span class="sub">${esc(it.debtMonths)}</span>` : ""}` : '<span class="muted">—</span>'}</td>
          <td style="white-space:nowrap">${it.paidAt ? fmtDateDMY(it.paidAt) : '<span class="muted">—</span>'}</td>
          <td style="white-space:nowrap">${it.enteredAt ? fmtDateDMY(it.enteredAt) : '<span class="muted">—</span>'}</td>
          <td><div class="actions"><button class="btn btn--primary btn--sm" data-gpay="${it.student.id}">${it.payment ? "✏️ Tahrirlaş" : "+ Kiritiş"}</button></div></td>
        </tr>`).join("")}
        </tbody></table></div>
      </div>`;
      $("#gpMonth").onchange = (e) => { if (e.target.value) { state.payMonth = e.target.value; viewGroup(id); } };
      $("#gpXlsx").onclick = () => exportPaymentsXLSX(`tolovlar-${g.name}-${month}.xlsx`, items);
      body.onclick = (e) => {
        const pb = e.target.closest("[data-gpay]");
        if (!pb) return;
        const s = studs.find((x) => x.id === pb.dataset.gpay);
        if (!s) return;
        paymentModal({ group: g, student: s, membership: s, month, existingPayment: payByStu[s.id], onSaved: () => viewGroup(id) });
      };
      return;
    }

    /* --- Davomat oliş --- */
    if (tab === "att") {
      if (!studs.length) { body.innerHTML = noStuds; body.onclick = (e) => { if (e.target.closest("#gAdd0")) openAdd(); }; return; }
      const lastDay = today() < g.end_date ? today() : g.end_date;
      const defDay = passed.includes(lastDay) ? lastDay : passed[passed.length - 1] || (g.start_date <= lastDay ? lastDay : g.start_date);
      let day = (state.attDays || {})[g.id] >= g.start_date && (state.attDays || {})[g.id] <= lastDay ? state.attDays[g.id] : defDay;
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
          ${dayStuds.length ? `<div class="attlist">${dayStuds.map((s, i) => `<div class="attrow"><span class="muted">${i + 1}</span><div><b>${esc(s.full_name)}</b><small class="mono">${esc(s.code)}</small></div>
            <div class="marks3" data-sid="${s.id}">${[[1, "Keldi"], [0, "Kelmadi"], [2, "Sababli"]].map(([v, t]) => `<button type="button" data-v="${v}" class="${draft[s.id] === v ? "is-on s" + v : ""}">${t}</button>`).join("")}</div></div>`).join("")}</div>` : `<div class="empty"><b>Uşbu sanada davomat olinadigan öquvçilar yöq</b>Guruhdagi yangi öquvçilar keyingi sanalardan boşlab qöşilgan.</div>`}
          <div class="modal__foot"><span class="muted" style="margin-right:auto;align-self:center;font-size:13px">${dayStuds.length ? (marked ? `Bu kun ${marked} / ${dayStuds.length} öquvçi belgilangan` : "Bu kun hali belgilanmagan") : "0 ta öquvçi"}</span><button class="btn btn--primary" id="attSave" ${g.start_date > today() || !dayStuds.length ? "disabled" : ""}>Saqlaş</button></div>
        </div>`;
        const go = (d) => { (state.attDays = state.attDays || {})[g.id] = d; day = d; Object.keys(draft).forEach((k) => delete draft[k]); render(); };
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
          const up = dayStuds.filter((s) => draft[s.id] != null).map((s) => ({ group_id: g.id, student_id: s.id, day, status: draft[s.id], updated_at: new Date().toISOString() }));
          const del = dayStuds.filter((s) => draft[s.id] == null && mk.has(s.id + "|" + day)).map((s) => s.id);
          if (!up.length && !del.length) { toast("Heç kim belgilanmadi", true); return; }
          if (up.length) await q(sb.from("marks").upsert(up));
          if (del.length) await q(sb.from("marks").delete().eq("group_id", g.id).eq("day", day).in("student_id", del));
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
    if (!studs.length) { body.innerHTML = noStuds; body.onclick = (e) => { if (e.target.closest("#gAdd0")) openAdd(); }; return; }
    const days = [...new Set([...passed, ...marks.map((m) => m.day)])].sort();
    const L = { 1: "✓", 0: "✗", 2: "S" };
    body.innerHTML = `<div class="card">
      <div class="card__head"><h3>Davomat jurnali</h3><div class="actions"><span class="legend"><span><i class="s1"></i>Keldi</span><span><i class="s0"></i>Kelmadi</span><span><i class="s2"></i>Sababli</span></span><button class="btn btn--ghost btn--sm" id="jCsv">⬇ Excel (CSV)</button></div></div>
      <p class="muted" style="font-size:13px;margin:-6px 0 12px">Katakni bosib holatni özgartiring: keldi → kelmadi → sababli → böş.</p>
      ${days.length ? `<div class="table-wrap"><table class="jgrid"><thead><tr><th class="sticky">Öquvçi</th>${days.map((d) => `<th class="c" title="${longDay(d, { weekday: true, day: "numeric", month: "long" })}">${fmtDay(d)}</th>`).join("")}<th class="num">%</th></tr></thead><tbody>
        ${studs.map((s) => { const pc = pctFor(s.id); const startD = attStartDate(s, g); return `<tr><td class="sticky"><b>${esc(s.full_name)}</b></td>${days.map((d) => { const v = mk.get(s.id + "|" + d); const locked = d < startD && v == null; return locked ? `<td class="c"><span class="jcell is-locked" title="Guruhga ${fmtDateDMY(startD)} dan qöşilgan">—</span></td>` : `<td class="c"><button class="jcell ${v == null ? "" : "s" + v}" data-sid="${s.id}" data-d="${d}">${v == null ? "" : L[v]}</button></td>`; }).join("")}<td class="num">${pc == null ? "—" : `<span class="pct ${pc >= 85 ? "good" : "bad"}">${pc}%</span>`}</td></tr>`; }).join("")}
      </tbody></table></div>` : `<div class="empty"><b>Hali darslar ötilmagan</b>Guruh boşlangandan keyin bu yerda jurnal çiqadi.</div>`}
    </div>`;
    body.onclick = async (e) => {
      const b = e.target.closest("button.jcell"); if (!b) return;
      const key = b.dataset.sid + "|" + b.dataset.d, cur = mk.get(key);
      const next = cur == null ? 1 : cur === 1 ? 0 : cur === 0 ? 2 : null;
      if (next == null) await q(sb.from("marks").delete().eq("group_id", g.id).eq("student_id", b.dataset.sid).eq("day", b.dataset.d));
      else await q(sb.from("marks").upsert({ group_id: g.id, student_id: b.dataset.sid, day: b.dataset.d, status: next, updated_at: new Date().toISOString() }));
      if (next == null) mk.delete(key); else mk.set(key, next);
      b.className = "jcell " + (next == null ? "" : "s" + next); b.textContent = next == null ? "" : L[next];
    };
    if ($("#jCsv")) $("#jCsv").onclick = () => downloadCSV(`jurnal-${g.name}.csv`, [["Kod", "Öquvçi", ...days, "Davomat %"], ...studs.map((s) => { const startD = attStartDate(s, g); return [s.code, s.full_name, ...days.map((d) => { const v = mk.get(s.id + "|" + d); if (d < startD && v == null) return "—"; return v == null ? "" : v === 1 ? "+" : v === 0 ? "-" : "S"; }), pctFor(s.id) ?? ""]; })]);
  }

  async function addStudentsModal(g, existing, onDone) {
    const all = await fetchAll(() => sb.from("students").select("id,code,full_name,phone").order("full_name"));
    const avail = all.filter((s) => !existing.has(s.id));
    const sel = new Set();
    const defJoin = today() >= g.start_date ? today() : g.start_date;
    openModal(`<h3>«${esc(g.name)}» guruhiga öquvçi qöşiş</h3>
      <div class="join-box" id="psJoinBox">
        <div style="font-size:13px;font-weight:800;color:var(--text)">Öquvçining holati <span style="color:#b84343">*</span> <small style="font-weight:600;color:var(--muted)">(majburiy)</small></div>
        <div class="join-opts">
          <label class="join-opt"><input type="radio" name="psJoinType" value="new" /><div><b>Yangi öquvçi</b><small>Davomati kelgan sanasidan boşlab oçiladi</small></div></label>
          <label class="join-opt"><input type="radio" name="psJoinType" value="existing" /><div><b>Avvalgi öquvçi</b><small>Bazaga kirmay qolgan eski öquvçi (${fmtDateDMY(g.start_date)} dan)</small></div></label>
        </div>
        <div id="psDateWrap" style="margin-top:10px" hidden>
          <label class="field" style="margin:0"><span>Guruhga kelgan (qöşilgan) sana <b style="color:#b84343">*</b></span><input type="date" id="psJoinDate" value="${esc(defJoin)}" min="${esc(g.start_date)}" /><small>Oldingi sanalar uçun davomat talab qilinmaydi va körinmaydi</small></label>
        </div>
        <div id="psOldHint" style="margin-top:8px;font-size:12px;color:var(--em-dark);font-weight:700" hidden>Davomati guruh oçilgan sanadan (${fmtDateDMY(g.start_date)}) boşlab belgilanadi.</div>
      </div>
      <div class="toolbar"><input class="input" id="psq" placeholder="🔍 Ism, kod yoki telefon" style="max-width:none;flex:1" /><button class="btn btn--ghost" id="psNew">+ Yangi öquvçi</button></div>
      <div class="picklist" id="psl"></div>
      <div class="modal__foot"><span class="muted" id="psc" style="margin-right:auto;align-self:center;font-size:13px;font-weight:700"></span><button class="btn btn--ghost" data-close>Bekor qiliş</button><button class="btn btn--primary" id="psOk">Qöşiş</button></div>`);
    let joinType = "";
    $$("input[name=psJoinType]").forEach((r) => r.addEventListener("change", () => {
      joinType = r.value;
      $("#psJoinBox").classList.remove("is-err");
      $("#psDateWrap").hidden = joinType !== "new";
      $("#psOldHint").hidden = joinType !== "existing";
    }));
    const draw = () => {
      const qv = $("#psq").value.trim().toLowerCase();
      const list = avail.filter((s) => !qv || `${s.full_name} ${s.code} ${s.phone || ""}`.toLowerCase().includes(qv));
      $("#psl").innerHTML = list.length ? list.slice(0, 300).map((s) => `<label class="pick"><input type="checkbox" value="${s.id}" ${sel.has(s.id) ? "checked" : ""} /><b>${esc(s.full_name)}</b><span>${esc(s.code)}${s.phone ? " · " + esc(s.phone) : ""}</span></label>`).join("")
        : `<div class="empty"><b>${avail.length ? "Topilmadi" : "Qöşiladigan öquvçi yöq"}</b>"+ Yangi öquvçi" tugmasi orqali röyxatga kiriting.</div>`;
      $("#psc").textContent = sel.size ? `${sel.size} ta tanlandi` : "";
    };
    draw();
    $("#psq").addEventListener("input", draw);
    $("#psl").addEventListener("change", (e) => { const i = e.target; if (i.checked) sel.add(i.value); else sel.delete(i.value); $("#psc").textContent = sel.size ? `${sel.size} ta tanlandi` : ""; });
    $("#psNew").onclick = () => studentModal({ groupId: g.id, groupObj: g, onSaved: onDone });
    $("#psOk").onclick = async () => {
      if (!joinType) {
        $("#psJoinBox").classList.add("is-err");
        toast("Öquvçining holatini tanlang: Yangi öquvçi yoki Avvalgi öquvçi", true);
        return;
      }
      let joinedAt = g.start_date;
      if (joinType === "new") {
        joinedAt = $("#psJoinDate").value;
        if (!joinedAt) { toast("Guruhga kelgan sanani kiriting", true); $("#psJoinDate").focus(); return; }
        if (joinedAt < g.start_date) { toast(`Kelgan sana guruh boşlaniş sanasidan (${fmtDateDMY(g.start_date)}) oldin bölishi mumkin emas`, true); $("#psJoinDate").focus(); return; }
      }
      if (!sel.size) { toast("Kamida bitta öquvçini tanlang", true); return; }
      busy(true);
      try {
        await insertGroupStudents([...sel].map((sid) => ({ group_id: g.id, student_id: sid, joined_at: joinedAt, join_type: joinType })));
        toast(`${sel.size} ta öquvçi guruhga qöşildi`);
        closeModal(); onDone();
      } catch (err) {
        toast(errText(err), true);
      } finally { busy(false); }
    };
  }

  /* ================= ÖQUVÇILAR ================= */
  // student — tahrirlaş uçun; groupId — yaratilgach şu guruhga qöşiladi; leadId/courseHint — arizadan
  async function studentModal({ student = null, values = {}, groupId = "", groupObj = null, leadId = null, courseHint = "", title, onSaved } = {}) {
    const isNew = !student;
    let groupOpts = null, gsList = [];
    if (isNew) {
      if (!groupObj) {
        gsList = await q(sb.from("groups").select("id,name,course_id,start_date").eq("status", "active").order("name"));
        if (groupId) groupObj = gsList.find((x) => x.id === groupId) || null;
      }
      if (!groupId) {
        groupOpts = { "": "— hozirça guruhsiz —", ...Object.fromEntries(gsList.map((x) => [x.id, x.name + (courseOf(x.course_id).title ? " · " + courseOf(x.course_id).title : "")])) };
        if (courseHint && !values.group_id) values.group_id = (gsList.find((x) => x.course_id === courseHint) || {}).id || "";
      }
    }
    const initVals = isNew ? { ...values } : { ...student };
    if (isNew && !initVals.code) {
      initVals.code = await nextStudentCode();
    }
    formModal({
      title: title || (isNew ? "Yangi öquvçi" : "Öquvçini tahrirlaş"),
      values: initVals,
      fields: [
        { group: [{ name: "full_name", label: "Ism familiya", required: true, placeholder: "Masalan: Xasanova Diyora" }, { name: "code", label: "Şaxsiy kod", required: !isNew, upper: true, pattern: "[A-Z0-9-]+", placeholder: "Masalan: MG-2001", help: isNew ? "Keyingi tartib raqami avtomatik tanlandi — istasangiz qölda özgartiring." : "Şaxsiy kodni istalgan qiymatga tahrirlaşingiz mumkin (takrorlanmasligi kerak)." }] },
        { group: [{ name: "phone", label: "Telefon", type: "tel", placeholder: "+998 90 123 45 67" }, { name: "parent_phone", label: "Ota-ona telefoni", type: "tel", placeholder: "+998 90 123 45 67" }] },
        { group: [{ name: "birth_date", label: "Tuğilgan sana", type: "date" }, ...(groupOpts ? [{ name: "group_id", label: "Guruhga qöşiş", type: "select", options: groupOpts }] : [])] },
        { name: "note", label: "Izoh", type: "textarea", rows: 2 },
      ],
      onOpen: (form) => {
        if (!isNew) return;
        const noteField = form.elements.note && form.elements.note.closest(".field");
        const box = document.createElement("div");
        box.className = "join-box";
        box.id = "smJoinBox";
        box.innerHTML = `
          <div style="font-size:13px;font-weight:800;color:var(--text)">Guruhdagi öquvçi holati <span style="color:#b84343">*</span> <small style="font-weight:600;color:var(--muted)">(majburiy)</small></div>
          <div class="join-opts">
            <label class="join-opt"><input type="radio" name="_join_type" value="new" /><div><b>Yangi öquvçi</b><small>Davomati kelgan sanasidan boşlab oçiladi</small></div></label>
            <label class="join-opt"><input type="radio" name="_join_type" value="existing" /><div><b>Avvalgi öquvçi</b><small>Bazaga kirmay qolgan eski öquvçi</small></div></label>
          </div>
          <div id="smDateWrap" style="margin-top:10px" hidden>
            <label class="field" style="margin:0"><span>Guruhga kelgan (qöşilgan) sana <b style="color:#b84343">*</b></span><input type="date" name="_joined_at" value="${esc(today())}" /></label>
          </div>
          <div id="smOldHint" style="margin-top:8px;font-size:12px;color:var(--em-dark);font-weight:700" hidden></div>`;
        if (noteField) noteField.before(box);
        const curG = () => {
          const gid = groupId || (form.elements.group_id && form.elements.group_id.value) || "";
          if (!gid) return null;
          return groupObj && groupObj.id === gid ? groupObj : gsList.find((x) => x.id === gid) || { id: gid, start_date: today() };
        };
        const syncBox = () => {
          const g = curG();
          box.hidden = !g;
          if (!g) return;
          const jt = ($$("input[name=_join_type]:checked", box)[0] || {}).value || "";
          $("#smDateWrap", box).hidden = jt !== "new";
          const dInp = form.elements._joined_at;
          if (dInp && g.start_date) {
            dInp.min = g.start_date;
            if (!dInp.value || dInp.value < g.start_date) dInp.value = today() >= g.start_date ? today() : g.start_date;
          }
          const oh = $("#smOldHint", box);
          oh.hidden = jt !== "existing";
          if (jt === "existing" && g.start_date) oh.textContent = `Davomati guruh oçilgan sanadan (${fmtDateDMY(g.start_date)}) boşlab belgilanadi.`;
        };
        if (form.elements.group_id) form.elements.group_id.addEventListener("change", syncBox);
        $$("input[name=_join_type]", box).forEach((r) => r.addEventListener("change", () => { box.classList.remove("is-err"); syncBox(); }));
        syncBox();
      },
      onSave: async (v) => {
        const form = $("#mForm");
        const gid = groupId || v.group_id; delete v.group_id;
        if (v.code) {
          const { data: dup } = await sb.from("students").select("id,full_name").eq("code", v.code).maybeSingle();
          if (dup && (isNew || dup.id !== student.id)) {
            toast(`"${v.code}" şaxsiy kodi allaqaçon "${dup.full_name}" öquvçisiga biriktirilgan`, true);
            throw new Error("duplicate-code");
          }
        }
        let joinType = "", joinedAt = null;
        if (isNew && gid) {
          const g = groupObj && groupObj.id === gid ? groupObj : gsList.find((x) => x.id === gid);
          const gStart = (g && g.start_date) || today();
          joinType = ($$("input[name=_join_type]:checked", form)[0] || {}).value || "";
          if (!joinType) {
            const jb = $("#smJoinBox", form);
            if (jb) jb.classList.add("is-err");
            toast("Öquvçining guruhdagi holatini tanlang: Yangi öquvçi yoki Avvalgi öquvçi", true);
            throw new Error("join-type-required");
          }
          if (joinType === "new") {
            joinedAt = form.elements._joined_at && form.elements._joined_at.value;
            if (!joinedAt) { toast("Guruhga kelgan sanani kiriting", true); throw new Error("join-date-required"); }
            if (joinedAt < gStart) { toast(`Kelgan sana guruh boşlaniş sanasidan (${fmtDateDMY(gStart)}) oldin bölishi mumkin emas`, true); throw new Error("join-date-min"); }
          } else {
            joinedAt = gStart;
          }
        }
        if (isNew) {
          if (!v.code) delete v.code;
          if (leadId) v.lead_id = leadId;
          const row = await q(sb.from("students").insert(v).select().single());
          if (gid) await insertGroupStudents([{ group_id: gid, student_id: row.id, joined_at: joinedAt, join_type: joinType }]);
          toast(`Öquvçi qöşildi · kodi: ${row.code}${gid ? " · guruhga biriktirildi" : ""}`);
        } else {
          await q(sb.from("students").update(v).eq("id", student.id));
          toast("Saqlandi");
        }
        onSaved && setTimeout(onSaved, 0);
      },
    });
  }

  async function viewStudents() {
    if (!state.courses.length) await loadCourses();
    const [rows, groups] = await Promise.all([
      fetchAll(() => sb.from("students").select("*, group_students(group_id)").order("created_at", { ascending: false })),
      q(sb.from("groups").select("id,name,status,course_id").order("start_date", { ascending: false })),
    ]);
    const gmap = Object.fromEntries(groups.map((x) => [x.id, x]));
    const gids = (s) => (s.group_students || []).map((x) => x.group_id);
    const studState = (s) => {
      const gs = gids(s).map((id) => gmap[id]).filter(Boolean);
      if (!gs.length) return "none";
      return gs.some((g) => g.status === "active") ? "studying" : "completed";
    };
    const stateCount = { studying: rows.filter((s) => studState(s) === "studying").length, completed: rows.filter((s) => studState(s) === "completed").length, none: rows.filter((s) => studState(s) === "none").length };
    actions(`<button class="btn btn--ghost" id="csvS">⬇ Excel (CSV)</button><button class="btn btn--primary" id="addS">+ Yangi öquvçi</button>`);
    $("#view").innerHTML = `<div class="card">
      <div class="toolbar"><input class="input" id="sq" placeholder="🔍 Ism, kod yoki telefon" />
        <select class="input" id="sg"><option value="">Barça guruhlar</option><option value="-">Guruhsizlar</option>${groups.map((x) => `<option value="${x.id}">${esc(x.name)}${x.status === "finished" ? " (yakunlangan)" : ""}</option>`).join("")}</select>
        <select class="input" id="st"><option value="">Barça holatlar (${rows.length})</option><option value="studying">Hozir öqiyotgan (${stateCount.studying})</option><option value="completed">Kursni yakunlagan (${stateCount.completed})</option><option value="none">Guruhsiz (${stateCount.none})</option></select>
        <span class="count-badge" id="scount"></span></div>
      <div class="table-wrap"><table><thead><tr><th>№</th><th>Kod</th><th>Ism / telefon</th><th>Ota-ona</th><th>Guruhlar</th><th>Qöşilgan</th><th></th></tr></thead><tbody id="stb"></tbody></table></div></div>`;
    const draw = () => {
      const qv = $("#sq").value.trim().toLowerCase(), gv = $("#sg").value, sv = $("#st").value;
      const list = rows.filter((s) => (!gv || (gv === "-" ? !gids(s).length : gids(s).includes(gv))) && (!sv || studState(s) === sv) && (!qv || `${s.full_name} ${s.code} ${s.phone || ""} ${s.parent_phone || ""}`.toLowerCase().includes(qv)));
      $("#scount").textContent = `${list.length} / ${rows.length} ta öquvçi`;
      $("#stb").innerHTML = list.length ? list.map((s, i) => `<tr>
        <td class="muted">${i + 1}</td>
        <td><b class="mono">${esc(s.code)}</b></td>
        <td><b>${esc(s.full_name)}</b>${s.phone ? `<a class="sub" href="tel:${esc(s.phone.replace(/\s/g, ""))}">${esc(s.phone)}</a>` : ""}</td>
        <td>${s.parent_phone ? esc(s.parent_phone) : '<span class="muted">—</span>'}</td>
        <td>${gids(s).length ? gids(s).map((id) => gmap[id] ? `<a class="pill ${gmap[id].status === "active" ? "pill--done" : "pill--off"}" href="#group/${id}">${esc(gmap[id].name)}</a>` : "").join(" ") : '<span class="pill pill--contacted">Guruhsiz</span>'}</td>
        <td style="white-space:nowrap">${longDay(s.created_at, { day: "numeric", month: "short", year: "numeric" })}</td>
        <td><div class="actions"><button class="icon-btn" data-edit="${s.id}" title="Tahrirlaş">✏️</button><button class="icon-btn del" data-del="${s.id}" title="Öçiriş">🗑</button></div></td></tr>`).join("")
        : `<tr><td colspan="7"><div class="empty"><b>Öquvçilar yöq</b>"+ Yangi öquvçi" tugmasi yoki guruh sahifasi orqali qöşing.</div></td></tr>`;
    };
    draw();
    ["#sq", "#sg", "#st"].forEach((s) => $(s).addEventListener("input", draw));
    $("#addS").onclick = () => studentModal({ onSaved: viewStudents });
    $("#csvS").onclick = () => downloadCSV("oquvchilar.csv", [["Kod", "Ism familiya", "Telefon", "Ota-ona telefoni", "Tuğilgan sana", "Guruhlar", "Izoh"], ...rows.map((s) => [s.code, s.full_name, s.phone, s.parent_phone, s.birth_date, gids(s).map((id) => (gmap[id] || {}).name).filter(Boolean).join(", "), s.note])]);
    $("#stb").onclick = async (e) => {
      const ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]");
      if (ed) studentModal({ student: rows.find((s) => s.id === ed.dataset.edit), onSaved: viewStudents });
      if (dl) {
        const s = rows.find((x) => x.id === dl.dataset.del);
        if (!(await confirmDlg(`${s.full_name} (${s.code}) butunlay öçiriladi: guruhlardagi a'zoligi va davomati ham öçadi. Sertifikatlari saqlanib qoladi.`))) return;
        await q(sb.from("students").delete().eq("id", s.id)); toast("Öçirildi"); viewStudents();
      }
    };
  }

  /* ================= SERTIFIKATLAR ================= */
  const TPL_DEFAULT = { heading: "CERTIFICATE", done: "kursini muvaffaqiyatli yakunladi", logos: ["", "", ""], signer: { name: "", title: "", image: "" } };
  async function loadTpl() {
    const row = await q(sb.from("settings").select("value").eq("key", "certificate").maybeSingle());
    const v = (row && row.value) || {};
    const t = {
      ...TPL_DEFAULT, ...v,
      logos: [0, 1, 2].map((i) => (v.logos || [])[i] || ""),
      // bitta imzo; eski shablonda (2 ta imzo) — 2-imzo olinadi
      signer: { ...TPL_DEFAULT.signer, ...(window.Cert.signerOf(v) || {}) },
    };
    delete t.signers;
    return t;
  }

  async function previewCert(c, tpl, onApprove) {
    const url = window.Cert.verifyUrl(c.number);
    const pending = certState(c) === "pending";
    openModal(`<h3>Sertifikat №${esc(c.number)}</h3>
      <div class="certmeta"><b>${esc(c.full_name)}</b><span>${esc(c.course)}</span><span>${longDay(c.issued_at, { day: "numeric", month: "long", year: "numeric" })}</span><span class="pill ${CSTATUS[certState(c)][1]}">${CSTATUS[certState(c)][0]}</span>${c.attendance_pct != null ? `<span>Davomat: ${c.attendance_pct}%</span>` : ""}</div>
      ${pending ? `<div class="tplhint">Bu sertifikat hali tasdiqlanmagan: QR havola işlamaydi va yuklab olib bölmaydi. Tasdiqlangan kun sertifikatdagi sana böladi.</div>` : ""}
      <div id="certPrev"></div>
      ${pending ? "" : `<div class="certlink"><input class="input" readonly value="${esc(url)}" /><button class="btn btn--ghost btn--sm" id="cpy">Nusxalaş</button><a class="btn btn--ghost btn--sm" href="${esc(url)}" target="_blank" rel="noopener">Oçiş ↗</a></div>`}
      <div class="modal__foot">${pending
        ? `<button class="btn btn--ghost" data-close>Yopiş</button><button class="btn btn--primary" id="cApprove">✅ Tasdiqlaş va faollaştiriş</button>`
        : `<button class="btn btn--ghost" id="dlPng">🖼 PNG</button><button class="btn btn--primary" id="dlPdf">⬇ PDF yuklab oliş</button>`}</div>`, true);
    await window.Cert.mount($("#certPrev"), c, tpl);
    if (pending) { $("#cApprove").onclick = () => { closeModal(); onApprove && onApprove(); }; return; }
    $("#cpy").onclick = () => navigator.clipboard.writeText(url).then(() => toast("Havola nusxalandi"), () => toast("Nusxalab bölmadi", true));
    const dl = async (btn, type) => {
      const label = btn.textContent; btn.disabled = true; btn.textContent = "Tayyorlanmoqda..."; busy(true);
      try { await window.Cert.download(c, tpl, type); } catch (e) { toast("Yuklab bölmadi: " + e.message, true); }
      busy(false); btn.disabled = false; btn.textContent = label;
    };
    $("#dlPdf").onclick = () => dl($("#dlPdf"), "pdf");
    $("#dlPng").onclick = () => dl($("#dlPng"), "png");
  }

  function tplModal(tpl) {
    const values = { heading: tpl.heading, done: tpl.done };
    tpl.logos.forEach((u, i) => (values["logo" + i] = u));
    Object.assign(values, { sname: tpl.signer.name, stitle: tpl.signer.title, simage: tpl.signer.image });
    formModal({
      title: "Sertifikat şabloni",
      values,
      fields: [
        { type: "hint", label: "Logotiplar, imzo va muhr rasmlarini markazning asl fayllaridan yuklang. Imzo bilan muhrni bitta şaffof fonli PNG rasm qilib yuklaş eng yaxşi natija beradi." },
        { group: [{ name: "heading", label: "Sarlavha", required: true }, { name: "done", label: "Kurs nomidan keyingi matn", required: true }] },
        { type: "sub", label: "Logotiplar (çapdan öngga)" },
        { name: "logo0", label: "1-logotip", type: "image", folder: "cert" },
        { name: "logo1", label: "2-logotip", type: "image", folder: "cert" },
        { name: "logo2", label: "3-logotip", type: "image", folder: "cert" },
        { type: "sub", label: "Imzo va muhr" },
        { group: [{ name: "sname", label: "Ism-familiya", placeholder: "Abduganiev Şerdil" }, { name: "stitle", label: "Lavozimi", placeholder: "Director of \"IT Park Farğona\" LLC" }] },
        { name: "simage", label: "Imzo va muhr rasmi", type: "image", folder: "cert" },
      ],
      onSave: async (v) => {
        const value = {
          heading: v.heading, done: v.done,
          logos: [v.logo0, v.logo1, v.logo2].map((x) => x || ""),
          signer: { name: v.sname || "", title: v.stitle || "", image: v.simage || "" },
        };
        await q(sb.from("settings").upsert({ key: "certificate", value, updated_at: new Date().toISOString() }));
        toast("Şablon saqlandi"); viewCerts();
      },
    });
  }

  async function newCertModal(tpl) {
    const [studs, links] = await Promise.all([
      fetchAll(() => sb.from("students").select("id,code,full_name").order("full_name")),
      fetchAll(() => sb.from("group_students").select("group_id,student_id,groups(id,name,course_id)")),
    ]);
    if (!studs.length) { toast("Avval Öquvçilar bölimida öquvçi qöşing", true); return; }
    const groupsOf = (sid) => links.filter((l) => l.student_id === sid && l.groups).map((l) => l.groups);
    formModal({
      title: "Yangi sertifikat",
      values: { issued_at: today() },
      fields: [
        { type: "hint", label: "Ism-familiya va kurs nomi tizimdagi ma'lumotdan olinadi. Ism xato bölsa, avval Öquvçilar bölimida tuzating." },
        { name: "student_id", label: "Öquvçi", type: "select", required: true, options: { "": "— öquvçini tanlang —", ...Object.fromEntries(studs.map((x) => [x.id, `${x.full_name} · ${x.code}`])) } },
        { group: [{ name: "group_id", label: "Guruh", type: "select", options: { "": "— guruhsiz —" } }, { name: "course_id", label: "Kurs", type: "select", options: courseOpts("— kursni tanlang —") }] },
        { name: "issued_at", label: "Berilgan sana", type: "date", required: true },
      ],
      onOpen: (form) => {
        const E = form.elements;
        const prev = document.createElement("div"); prev.className = "certpick"; E.issued_at.closest(".field").before(prev);
        const show = () => {
          const st = studs.find((x) => x.id === E.student_id.value);
          prev.innerHTML = st ? `Sertifikatda: <b>${esc(st.full_name)}</b> — <b>${esc(courseOf(E.course_id.value).title || "kurs tanlanmagan")}</b>` : "";
        };
        const syncGroup = () => {
          const g = groupsOf(E.student_id.value).find((x) => x.id === E.group_id.value);
          if (g) E.course_id.value = g.course_id || "";
          E.course_id.disabled = !!g;
          show();
        };
        E.student_id.addEventListener("change", () => {
          const gs = groupsOf(E.student_id.value);
          E.group_id.innerHTML = `<option value="">— guruhsiz —</option>` + gs.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}${courseOf(g.course_id).title ? " · " + esc(courseOf(g.course_id).title) : ""}</option>`).join("");
          if (gs.length) E.group_id.value = gs[0].id;
          syncGroup();
        });
        E.group_id.addEventListener("change", syncGroup);
        E.course_id.addEventListener("change", show);
      },
      onSave: async (v) => {
        const st = studs.find((x) => x.id === v.student_id);
        const course = courseOf(v.course_id).title;
        if (!course) { toast("Kursni tanlang", true); throw new Error("course"); }
        const row = { full_name: st.full_name, course, issued_at: v.issued_at, student_id: st.id, group_id: v.group_id || null };
        if (row.group_id) {
          const m = await fetchAll(() => sb.from("marks").select("status").eq("group_id", row.group_id).eq("student_id", st.id));
          if (m.length) row.attendance_pct = Math.round(m.filter((x) => x.status !== 0).length / m.length * 100);
        }
        const saved = await q(sb.from("certificates").insert(row).select().single());
        toast("Sertifikat yaratildi");
        state.cFilter = "";
        viewCerts();
        setTimeout(() => previewCert(saved, tpl), 350);
      },
    });
  }

  async function viewCerts() {
    if (!state.courses.length) await loadCourses();
    const [rows, tpl] = await Promise.all([fetchAll(() => sb.from("certificates").select("*").order("created_at", { ascending: false })), loadTpl()]);
    const gr = await sb.from("groups").select("id,name");
    const gname = Object.fromEntries(((!gr.error && gr.data) || []).map((x) => [x.id, x.name]));
    const counts = { pending: 0, active: 0, revoked: 0 };
    rows.forEach((r) => counts[certState(r)]++);
    if (state.cFilter == null) state.cFilter = counts.pending ? "pending" : "";
    const f = state.cFilter;
    actions(`<button class="btn btn--ghost" id="tplBtn">🎨 Şablon</button><button class="btn btn--primary" id="addCert">+ Yangi sertifikat</button>`);
    const missing = !tpl.logos.some(Boolean) || !tpl.signer.image;
    $("#view").innerHTML = `${missing ? `<div class="tplhint">⚠️ Şablonga logotiplar va imzo/muhr rasmlari hali töliq yuklanmagan — sertifikatlarda ular böş çiqadi. "🎨 Şablon" tugmasi orqali markazning asl fayllarini yuklang.</div>` : ""}
      ${counts.pending ? `<div class="tplhint">🎓 ${counts.pending} ta sertifikat tasdiqlaşni kutmoqda. Ular guruh muddati tugaganda avtomatik yaratildi — tasdiqlanmagunça QR orqali tekşirib bölmaydi va yuklab olinmaydi.</div>` : ""}
      <div class="card">
        <div class="toolbar">
          <div class="seg" id="cSeg">${[["pending", "Kutilmoqda"], ["active", "Amalda"], ["revoked", "Bekor qilingan"], ["", "Hammasi"]].map(([k, t]) => `<button data-f="${k}" class="${k === f ? "is-active" : ""}">${t} · ${k ? counts[k] : rows.length}</button>`).join("")}</div>
          <input class="input" id="cq" placeholder="🔍 Ism, kurs, guruh yoki raqam" />
          <button class="btn btn--primary btn--sm" id="approveAll" hidden></button>
          <span class="muted" id="ccount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
        </div>
        <div class="table-wrap"><table><thead><tr><th>Raqam</th><th>F.I.Ş.</th><th>Kurs / guruh</th><th class="num">Davomat</th><th>Sana</th><th>Holat</th><th></th></tr></thead><tbody id="ctb"></tbody></table></div>
      </div>`;
    let list = [];
    const draw = () => {
      const qv = $("#cq").value.trim().toLowerCase();
      list = rows.filter((r) => (!f || certState(r) === f) && (!qv || `${r.number} ${r.full_name} ${r.course} ${gname[r.group_id] || ""}`.toLowerCase().includes(qv)));
      $("#ccount").textContent = `${list.length} ta`;
      const pend = list.filter((r) => certState(r) === "pending");
      $("#approveAll").hidden = !pend.length;
      $("#approveAll").textContent = `✅ Körsatilganlarni tasdiqlaş (${pend.length})`;
      $("#ctb").innerHTML = list.length ? list.map((r) => { const st = certState(r); return `<tr>
        <td><b class="mono">${esc(r.number)}</b></td>
        <td><b>${esc(r.full_name)}</b></td>
        <td>${esc(r.course)}${r.group_id && gname[r.group_id] ? `<a class="sub" href="#group/${r.group_id}">${esc(gname[r.group_id])}</a>` : ""}</td>
        <td class="num">${r.attendance_pct == null ? '<span class="muted">—</span>' : `<span class="pct ${r.attendance_pct >= 85 ? "good" : "bad"}">${r.attendance_pct}%</span>`}</td>
        <td style="white-space:nowrap">${longDay(r.issued_at, { day: "2-digit", month: "short", year: "numeric" })}</td>
        <td><span class="pill ${CSTATUS[st][1]}">${CSTATUS[st][0]}</span></td>
        <td><div class="actions">
          ${st === "pending" ? `<button class="btn btn--primary btn--sm" data-approve="${r.id}">✅ Tasdiqlaş</button>` : ""}
          <button class="icon-btn" data-show="${r.id}" title="Köriş${st === "pending" ? "" : " va yuklab oliş"}">👁</button>
          ${st !== "pending" ? `<a class="icon-btn" href="${esc(window.Cert.verifyUrl(r.number))}" target="_blank" rel="noopener" title="Tekşiriş sahifasini oçiş">🔗</a>
          <button class="icon-btn" data-revoke="${r.id}" title="${r.revoked ? "Qayta tiklaş" : "Bekor qiliş"}">${r.revoked ? "↩" : "⛔"}</button>` : ""}
          <button class="icon-btn del" data-del="${r.id}" title="Öçiriş">🗑</button>
        </div></td></tr>`; }).join("")
        : `<tr><td colspan="7"><div class="empty"><b>${f === "pending" ? "Tasdiqlaş kutayotgan sertifikat yöq" : "Sertifikatlar yöq"}</b>${f === "pending" ? "Guruh muddati tugaganda sertifikatlar şu yerda paydo böladi." : `"+ Yangi sertifikat" tugmasi orqali yarating.`}</div></td></tr>`;
    };
    draw();
    $("#cq").addEventListener("input", draw);
    $("#cSeg").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { state.cFilter = b.dataset.f; viewCerts(); } };
    const approve = async (items) => {
      const ids = items.map((r) => r.id);
      await q(sb.rpc("approve_certificates", { p_ids: ids }));
      toast(ids.length > 1 ? `${ids.length} ta sertifikat tasdiqlandi va faollaşdi` : "Sertifikat tasdiqlandi va faollaşdi");
      updateCertCount(); viewCerts();
    };
    $("#approveAll").onclick = async () => {
      const pend = list.filter((r) => certState(r) === "pending");
      if (!(await confirmDlg(`${pend.length} ta sertifikat tasdiqlanadi va QR orqali tekşiriş mumkin böladi. Davom etasizmi?`, "Ha, tasdiqlaş"))) return;
      approve(pend);
    };
    $("#tplBtn").onclick = () => tplModal(tpl);
    $("#addCert").onclick = () => newCertModal(tpl);
    $("#ctb").onclick = async (e) => {
      const sh = e.target.closest("[data-show]"), rv = e.target.closest("[data-revoke]"), dl = e.target.closest("[data-del]"), ap = e.target.closest("[data-approve]");
      if (ap) approve([rows.find((r) => r.id === ap.dataset.approve)]);
      if (sh) { const r = rows.find((x) => x.id === sh.dataset.show); previewCert(r, tpl, () => approve([r])); }
      if (rv) {
        const r = rows.find((x) => x.id === rv.dataset.revoke);
        await q(sb.from("certificates").update({ revoked: !r.revoked }).eq("id", r.id));
        r.revoked = !r.revoked; viewCerts(); toast(r.revoked ? "Sertifikat bekor qilindi — tekşiriş sahifasida şunday körinadi" : "Sertifikat qayta tiklandi");
      }
      if (dl) {
        const r = rows.find((x) => x.id === dl.dataset.del);
        if (!(await confirmDlg(`№${r.number} (${r.full_name}) sertifikati butunlay öçiriladi va QR havolasi işlamay qoladi. Faqat xato yaratilgan bölsa öçiring, aks holda "Bekor qiliş"dan foydalaning.`))) return;
        await q(sb.from("certificates").delete().eq("id", r.id));
        updateCertCount(); viewCerts(); toast("Öçirildi");
      }
    };
  }

  /* ================= YANGILIKLAR VA E'LONLAR ================= */
  const NKIND = { news: "Yangilik", announcement: "E'lon" };
  const newsFields = () => [
    { group: [{ name: "kind", label: "Turi", type: "select", options: NKIND, required: true }, { name: "published_at", label: "Sana", type: "date", required: true }] },
    { name: "title", label: "Sarlavha", required: true, placeholder: "Masalan: Yangi guruhlarga qabul boşlandi" },
    { name: "body", label: "Matn / tavsif", type: "textarea", rows: 5, required: true, placeholder: "Yangilik yoki e'lonning töliq matni..." },
    { name: "image", label: "Rasm (ixtiyoriy)", type: "image", folder: "news", help: "Tavsiya: 1200×800 px, 5 MB gaça" },
    { name: "video_url", label: "Video (ixtiyoriy)", type: "video", folder: "news-videos", help: "MP4, WebM, MOV, OGG (50 MB gaça) yoki YouTube / Vimeo havolasi" },
    { name: "active", label: "Saytda körsatilsin", type: "check" },
  ];
  async function viewNews() {
    let rows = [];
    try {
      rows = await q(sb.from("news").select("*").order("published_at", { ascending: false }).order("created_at", { ascending: false }));
    } catch (_) {
      $("#view").innerHTML = `<div class="card empty"><b>Yangiliklar jadvali topilmadi</b>Supabase SQL Editor'da <code>supabase/news.sql</code> faylini işga tuşiring.</div>`;
      return;
    }
    actions(`<button class="btn btn--primary" id="addNews">+ Yangi e'lon / yangilik</button>`);
    $("#view").innerHTML = `<div class="card">
      <div class="toolbar">
        <input class="input" id="nq" placeholder="🔍 Sarlavha yoki matn böyiça qidiriş" />
        <select class="input" id="nk"><option value="">Barçasi</option><option value="news">Yangiliklar</option><option value="announcement">E'lonlar</option></select>
        <span class="muted" id="ncount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
      </div>
      <div id="nlist"></div>
    </div>`;
    const draw = () => {
      const qv = $("#nq").value.trim().toLowerCase(), kv = $("#nk").value;
      const list = rows.filter((r) => (!kv || r.kind === kv) && (!qv || `${r.title} ${r.body}`.toLowerCase().includes(qv)));
      $("#ncount").textContent = `${list.length} ta`;
      $("#nlist").innerHTML = list.length ? `<div class="ents">${list.map((r) => `
        <div class="ent">
          <div class="ent__img">${r.video_url ? "🎬" : "📰"}${r.image ? `<img src="${esc(imgUrl(r.image))}" alt="" />` : ""}<span class="pill ${r.active ? "pill--done" : "pill--off"}">${r.active ? "Saytda" : "Yaşirin"}</span>${r.video_url ? `<span class="ent__vbadge">🎬 Video</span>` : ""}</div>
          <div class="ent__body">
            <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:12px"><span class="pill ${r.kind === "announcement" ? "pill--contacted" : "pill--new"}">${esc(NKIND[r.kind] || r.kind)}</span><span class="muted">${longDay(r.published_at, { day: "numeric", month: "short", year: "numeric" })}</span></div>
            <h4>${esc(r.title)}</h4>
            <p style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(r.body || "")}</p>
          </div>
          <div class="ent__foot"><span class="muted" style="font-size:12px">${r.video_url ? "Video bor" : r.image ? "Rasmli" : "Matnli"}</span><div class="actions"><button class="icon-btn" data-copynews="${r.id}" title="Havolani nusxalaş">🔗</button><button class="icon-btn" data-edit="${r.id}" title="Tahrirlaş">✏️</button><button class="icon-btn del" data-del="${r.id}" title="Öçiriş">🗑</button></div></div>
        </div>`).join("")}</div>` : `<div class="empty"><b>Yangiliklar va e'lonlar yöq</b>"+ Yangi e'lon / yangilik" tugmasi orqali qöşing.</div>`;
    };
    draw();
    ["#nq", "#nk"].forEach((s) => $(s).addEventListener("input", draw));
    $("#addNews").onclick = () => formModal({
      title: "Yangi e'lon / yangilik",
      fields: newsFields(),
      values: { kind: "news", published_at: today(), active: true },
      onSave: async (v) => {
        await q(sb.from("news").insert({ ...v, body: v.body || "" }));
        toast("Qöşildi");
        viewNews();
      },
    });
    $("#nlist").onclick = async (e) => {
      const cp = e.target.closest("[data-copynews]");
      if (cp) {
        const u = new URL("../?news=" + encodeURIComponent(cp.dataset.copynews) + "#yangiliklar", location.href).href;
        try { await navigator.clipboard.writeText(u); toast("Yangilik havolasi nusxalandi"); }
        catch (_) { toast(u); }
        return;
      }
      const ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]");
      if (ed) {
        const r = rows.find((x) => x.id === ed.dataset.edit);
        formModal({
          title: "Tahrirlaş",
          fields: newsFields(),
          values: r,
          onSave: async (v) => {
            await q(sb.from("news").update({ ...v, body: v.body || "", updated_at: new Date().toISOString() }).eq("id", r.id));
            toast("Saqlandi");
            viewNews();
          },
        });
      }
      if (dl) {
        if (!(await confirmDlg("Bu yangilik/e'lon butunlay öçiriladi. Davom etasizmi?"))) return;
        await q(sb.from("news").delete().eq("id", dl.dataset.del));
        toast("Öçirildi");
        viewNews();
      }
    };
  }

  /* ================= SOZLAMALAR ================= */
  async function viewSettings() {
    const rows = await q(sb.from("settings").select("*"));
    const st = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const site = st.site || {}, stats = Array.isArray(st.stats) ? [...st.stats] : [];
    while (stats.length < 4) stats.push({ value: 0, suffix: "", label: "" });
    $("#view").innerHTML = `<form id="setForm" novalidate>
      <div class="card"><div class="card__head"><h3>Aloqa ma'lumotlari</h3></div>
        <div class="grid3">${fieldHtml({ name: "phone", label: "Telefon 1" }, site.phone)}${fieldHtml({ name: "phone2", label: "Telefon 2 (pastki qism va aloqada)" }, site.phone2 || "")}${fieldHtml({ name: "hours", label: "İş vaqti" }, site.hours)}</div>
        <div class="grid2">${fieldHtml({ name: "address", label: "Manzil" }, site.address)}${fieldHtml({ name: "mapUrl", label: "Joylaşuv (Google / Yandex Maps havolasi)", placeholder: "https://maps.google.com/..." }, site.mapUrl || "")}</div>
        <div class="grid3">${fieldHtml({ name: "googleForm", label: "Google Form havolasi" }, site.googleForm)}${fieldHtml({ name: "telegram", label: "Telegram havolasi" }, site.telegram)}${fieldHtml({ name: "instagram", label: "Instagram havolasi" }, site.instagram)}</div>
        <div class="grid2">${fieldHtml({ name: "youtube", label: "YouTube havolasi" }, site.youtube || "")}${fieldHtml({ name: "facebook", label: "Facebook havolasi" }, site.facebook || "")}</div>
      </div>
      <div class="card"><div class="card__head"><h3>Boş sahifadagi raqamlar</h3><span class="muted" style="font-size:13px">Saytdagi 4 ta statistika kartasi</span></div>
        ${stats.slice(0, 4).map((s, i) => `<div class="grid3">${fieldHtml({ name: `sv${i}`, label: `${i + 1}. Raqam`, type: "number" }, s.value)}${fieldHtml({ name: `ss${i}`, label: "Belgi (+, %)" }, s.suffix)}${fieldHtml({ name: `sl${i}`, label: "Izoh" }, s.label)}</div>`).join("")}
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:18px"><button class="btn btn--primary" type="submit">Saqlaş</button></div>
    </form>
    <form id="passForm" class="card" style="margin-top:24px" novalidate autocomplete="off">
      <div class="card__head"><h3>Xavfsizlik — Parolni özgartiriş</h3><span class="muted" style="font-size:13px">Parol Supabase Auth orqali şifrlangan (bcrypt) holda saqlanadi</span></div>
      <div class="grid3">
        <label class="field"><span>Joriy parol</span><input type="password" name="current_password" required autocomplete="current-password" placeholder="••••••••" /></label>
        <label class="field"><span>Yangi parol</span><input type="password" name="new_password" required minlength="6" autocomplete="new-password" placeholder="Kamida 6 ta belgi" /></label>
        <label class="field"><span>Yangi parolni tasdiqlaş</span><input type="password" name="confirm_password" required minlength="6" autocomplete="new-password" placeholder="Yangi parolni qayta kiriting" /></label>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn btn--primary" type="submit">Parolni yangilaş</button></div>
    </form>`;
    $("#setForm").addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target.elements;
      const siteV = { ...site }; ["phone", "phone2", "hours", "address", "mapUrl", "googleForm", "telegram", "instagram", "youtube", "facebook"].forEach((k) => (siteV[k] = f[k].value.trim()));
      const statsV = [0, 1, 2, 3].map((i) => ({ value: Number(f[`sv${i}`].value) || 0, suffix: f[`ss${i}`].value.trim(), label: f[`sl${i}`].value.trim() })).filter((s) => s.label);
      const now = new Date().toISOString();
      await q(sb.from("settings").upsert([{ key: "site", value: siteV, updated_at: now }, { key: "stats", value: statsV, updated_at: now }]));
      toast("Sozlamalar saqlandi");
    });
    $("#passForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, el = f.elements;
      const cur = el.current_password.value;
      const nw = el.new_password.value;
      const cf = el.confirm_password.value;
      if (!cur) { toast("Joriy parolni kiriting", true); return; }
      if (nw.length < 6) { toast("Yangi parol kamida 6 ta belgidan iborat bölişi kerak", true); return; }
      if (nw !== cf) { toast("Yangi parol va tasdiqlaş mos kelmadi", true); return; }
      if (nw === cur) { toast("Yangi parol joriy paroldan farq qilişi kerak", true); return; }
      const btn = $("button[type=submit]", f);
      btn.disabled = true; busy(true);
      try {
        const { data: { user }, error: uErr } = await sb.auth.getUser();
        if (uErr || !user || !user.email) throw uErr || new Error("Foydalanuvçi aniqlanmadi");
        const { error: vErr } = await sb.auth.signInWithPassword({ email: user.email, password: cur });
        if (vErr) { toast("Joriy parol notöğri", true); return; }
        const { error: upErr } = await sb.auth.updateUser({ password: nw });
        if (upErr) throw upErr;
        f.reset();
        toast("Parol muvaffaqiyatli özgartirildi");
      } catch (err) {
        toast(errText(err), true);
      } finally {
        busy(false); btn.disabled = false;
      }
    });
  }

  /* ================= TÖLOVLAR, QARZDORLAR VA MOLIYAVIY HISOBOT ================= */
  const PSTATUS = {
    paid: ["Töliq töladi (berdi)", "pill--paid"],
    unpaid: ["Tölamadi (bermadi)", "pill--unpaid"],
    debtor: ["Qarzdor", "pill--debtor"],
    no_debt: ["Qarzi yöq", "pill--nodebt"],
    cancelled: ["Bekor qilingan", "pill--rejected"],
    unmarked: ["Belgilanmagan", "pill--unmarked"],
  };

  function buildPaymentItem({ group, student, membership, payment, month }) {
    const c = courseOf(group.course_id);
    const hasDiscount = payment ? Boolean(payment.has_discount) : Boolean(membership && membership.has_discount);
    const stdFee = Number(group.fee || 0);
    const customFee = membership && membership.custom_fee != null ? Number(membership.custom_fee) : null;
    const expected = payment ? Number(payment.expected_amount || 0) : (hasDiscount ? (customFee ?? 0) : stdFee);
    const isCancelled = Boolean(payment && payment.cancelled);
    const rawPaid = payment ? Number(payment.paid_amount || 0) : 0;
    const paid = isCancelled ? 0 : rawPaid;
    const status = isCancelled ? "cancelled" : (payment ? payment.status : "unmarked");
    const isSettled = status === "paid" || status === "no_debt" || isCancelled;
    const debt = isSettled ? 0 : Number((payment && payment.debt_amount) || 0);
    const debtMonths = isSettled ? "" : String((payment && payment.debt_months) || "").trim();
    const hasDebt = !isSettled && (status === "debtor" || debt > 0 || Boolean(debtMonths));
    return {
      group,
      course: c,
      student,
      membership,
      payment,
      month: (payment && payment.month) || month,
      hasDiscount,
      expected,
      paid,
      rawPaid,
      cancelled: isCancelled,
      status,
      debt,
      debtMonths,
      hasDebt,
      paidAt: payment ? payment.paid_at : null,
      enteredAt: payment ? payment.entered_at : null,
      note: payment ? payment.note : "",
    };
  }

  function exportPaymentsXLSX(filename, items) {
    const headers = [
      "Öquvçi", "Guruh", "Fan", "Belgilangan summa (söm)", "Çegirma holati",
      "Tölangan summa (söm)", "Tölov holati", "Qarz summasi (söm)",
      "Qarzdor oylar", "Tölov berilgan sana", "Bazaga kiritilgan sana",
    ];
    const rows = items.map((it) => [
      `${it.student.full_name} (${it.student.code || ""})`,
      it.group ? it.group.name : "—",
      it.course && it.course.title ? it.course.title : "—",
      it.expected,
      it.hasDiscount ? "Çegirmali" : "Oddiy (standart)",
      it.payment ? it.paid : 0,
      (PSTATUS[it.status] && PSTATUS[it.status][0]) || it.status,
      it.debt,
      it.debtMonths || "—",
      it.paidAt ? fmtDateDMY(it.paidAt) : "—",
      it.enteredAt ? fmtDateDMY(it.enteredAt) : "—",
    ]);
    return downloadXLSX(filename, [{ name: "Tölovlar", rows: [headers, ...rows] }]);
  }

  async function discountModal(student, group, onSaved) {
    const stdFee = Number(group.fee || 0);
    formModal({
      title: `Tölov tarifi — ${student.full_name}`,
      values: {
        has_discount: Boolean(student.has_discount),
        custom_fee: student.custom_fee != null ? student.custom_fee : stdFee,
      },
      fields: [
        { type: "hint", label: `Guruh: ${group.name}. Standart guruh summasi: ${num(stdFee)} söm. Çegirmali öquvçi belgilansa, tölov summasi admin tomonidan qölda kiritiladi.` },
        { name: "has_discount", label: "Çegirmali öquvçi", type: "check" },
        { name: "custom_fee", label: "Çegirmali oylik summa (söm)", type: "number", placeholder: "Masalan: 250000" },
      ],
      onOpen: (form) => {
        const E = form.elements;
        const sync = () => {
          const on = E.has_discount.checked;
          E.custom_fee.disabled = !on;
          if (!on) E.custom_fee.value = stdFee;
        };
        E.has_discount.addEventListener("change", sync);
        sync();
      },
      onSave: async (v) => {
        const payload = {
          has_discount: Boolean(v.has_discount),
          custom_fee: v.has_discount ? Number(v.custom_fee || 0) : null,
        };
        await q(sb.from("group_students").update(payload).eq("group_id", group.id).eq("student_id", student.id));
        toast("Tölov tarifi saqlandi");
        onSaved && onSaved();
      },
    });
  }

  function recentMonthLabels(refMonth, count = 6) {
    const [y0, m0] = String(refMonth || currentMonth()).split("-").map(Number);
    const out = [];
    for (let i = 0; i < count; i++) {
      const d = new Date(y0, m0 - 1 - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      out.push(fmtMonth(ym));
    }
    return out;
  }

  // Eski bitta fan böyiça tölov oynasi (zaxira sifatida saqlanadi)
  async function paymentModalSingleLegacy({ group, student, membership, month, existingPayment = null, onSaved } = {}) {
    const c = courseOf(group.course_id);
    const stdFee = Number(group.fee || 0);
    const initDisc = existingPayment ? Boolean(existingPayment.has_discount) : Boolean(membership && membership.has_discount);
    const initExpected = existingPayment
      ? Number(existingPayment.expected_amount || 0)
      : (initDisc ? Number((membership && membership.custom_fee) ?? 0) : stdFee);
    const initStatus = existingPayment ? existingPayment.status : "paid";
    const initPaid = existingPayment ? Number(existingPayment.paid_amount || 0) : "";
    const initDebt = existingPayment ? Number(existingPayment.debt_amount || 0) : "";
    const initDebtMonths = existingPayment ? (existingPayment.debt_months || "") : "";
    const initPaidAt = existingPayment ? (existingPayment.paid_at || "") : "";
    const enteredAtText = existingPayment ? fmtDateDMY(existingPayment.entered_at) : `${fmtDateDMY(today())} (avtomatik yoziladi)`;
    const monthChips = recentMonthLabels(month, 6);

    openModal(`<h3>Tölovni kiritiş — ${esc(student.full_name)}</h3>
      <div class="pay-box">
        <div><b>Guruh:</b> ${esc(group.name)} · <b>Fan:</b> ${esc(c.title || "—")} · <b>Oy:</b> ${esc(fmtMonth(month))}</div>
        <div style="margin-top:4px;color:var(--muted);font-size:12.5px">Guruh standart summasi: <b>${num(stdFee)} söm</b> · Bazaga kiritilgan sana: <b>${esc(enteredAtText)}</b></div>
      </div>
      <form id="payForm" novalidate>
        <label class="field field--check"><input type="checkbox" name="has_discount" ${initDisc ? "checked" : ""} /> Çegirmali öquvçi (tölov summasini qölda kiritiş)</label>
        <div class="grid2">
          <label class="field"><span>Belgilangan aniq summa (söm)</span><input type="number" name="expected_amount" min="0" value="${esc(initExpected)}" required /><small id="expHint"></small></label>
          <label class="field"><span>Tölov holati</span><select name="status">
            <option value="paid" ${initStatus === "paid" ? "selected" : ""}>Töliq töladi (berdi)</option>
            <option value="unpaid" ${initStatus === "unpaid" ? "selected" : ""}>Tölamadi (bermadi)</option>
            <option value="debtor" ${initStatus === "debtor" ? "selected" : ""}>Qarzdor</option>
            <option value="no_debt" ${initStatus === "no_debt" ? "selected" : ""}>Qarzi yöq</option>
          </select></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Qança tölagani (söm)</span><input type="number" name="paid_amount" min="0" value="${esc(initPaid)}" placeholder="0" /></label>
          <label class="field"><span>Öquvçi tölov bergan sana (kun, oy, yil)</span><input type="date" name="paid_at" value="${esc(initPaidAt)}" /><small>Admin tomonidan qölda belgilanadi (avtomatik qöyilmaydi)</small></label>
        </div>
        <div id="debtBox" class="pay-box" style="background:#fff9f9;border-color:#f5dada">
          <div class="grid2">
            <label class="field" style="margin-bottom:6px"><span>Qarzdorlik summasi (söm)</span><input type="number" name="debt_amount" min="0" value="${esc(initDebt)}" placeholder="Masalan: 150000" /></label>
            <label class="field" style="margin-bottom:6px"><span>Qaysi oy(lar) uçun qarzdorlik</span><input type="text" name="debt_months" value="${esc(initDebtMonths)}" placeholder="Masalan: Dekabr 2026" /></label>
          </div>
          <div class="month-chips" id="mChips">${monthChips.map((m) => `<button type="button" class="month-chip" data-mchip="${esc(m)}">${esc(m)}</button>`).join("")}</div>
          <small style="display:block;color:var(--muted);font-size:12px;margin-top:8px">Eslatma: Sababli dars qoldirilganda tölangan summa belgilangan summadan kam bölishi mumkin — «Töliq töladi» yoki «Qarzi yöq» belgilansa, qolgan farq avtomatik qarz bölib qolmaydi.</small>
        </div>
        <label class="field"><span>Izoh (ixtiyoriy)</span><textarea name="note" rows="2" placeholder="Masalan: 2 ta sababli dars ayirildi">${esc(existingPayment ? (existingPayment.note || "") : "")}</textarea></label>
        <div class="modal__foot"><button type="button" class="btn btn--ghost" data-close>Bekor qiliş</button><button class="btn btn--primary" type="submit">Saqlaş</button></div>
      </form>`);

    const form = $("#payForm"), E = form.elements;
    const syncDisc = () => {
      const disc = E.has_discount.checked;
      E.expected_amount.readOnly = !disc;
      if (!disc) {
        E.expected_amount.value = stdFee;
        $("#expHint").textContent = "Oddiy öquvçi — guruh standart summasi avtomatik qöyildi";
      } else {
        $("#expHint").textContent = "Çegirmali öquvçi — summani qölda kiriting";
      }
    };
    const syncStatus = () => {
      const st = E.status.value;
      const settled = st === "paid" || st === "no_debt";
      $("#debtBox").style.opacity = settled ? "0.45" : "1";
      E.debt_amount.disabled = settled;
      E.debt_months.disabled = settled;
      $$("[data-mchip]", form).forEach((b) => (b.disabled = settled));
      if (settled) {
        E.debt_amount.value = "";
        E.debt_months.value = "";
      }
    };
    const syncChips = () => {
      const cur = E.debt_months.value.split(",").map((s) => s.trim()).filter(Boolean);
      $$("[data-mchip]", form).forEach((b) => b.classList.toggle("is-on", cur.includes(b.dataset.mchip)));
    };
    E.has_discount.addEventListener("change", syncDisc);
    E.status.addEventListener("change", syncStatus);
    E.debt_months.addEventListener("input", syncChips);
    $("#mChips").addEventListener("click", (e) => {
      const b = e.target.closest("[data-mchip]");
      if (!b || b.disabled) return;
      const lbl = b.dataset.mchip;
      const cur = E.debt_months.value.split(",").map((s) => s.trim()).filter(Boolean);
      const idx = cur.indexOf(lbl);
      if (idx >= 0) cur.splice(idx, 1); else cur.push(lbl);
      E.debt_months.value = cur.join(", ");
      syncChips();
    });
    syncDisc();
    syncStatus();
    syncChips();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hasDiscount = E.has_discount.checked;
      const expected = Math.max(0, Number(E.expected_amount.value || 0));
      let status = E.status.value;
      const paid = Math.max(0, Number(E.paid_amount.value || 0));
      const paidAt = E.paid_at.value ? E.paid_at.value : null;
      const settled = status === "paid" || status === "no_debt";
      const debtAmount = settled ? 0 : Math.max(0, Number(E.debt_amount.value || 0));
      const debtMonths = settled ? null : (E.debt_months.value.trim() || null);

      if ((status === "paid" || paid > 0) && !paidAt) {
        toast("Öquvçi tölov bergan sanani (kun, oy, yil) qölda belgilang", true);
        E.paid_at.focus();
        return;
      }
      if (status === "debtor" && debtAmount <= 0 && !debtMonths) {
        toast("Qarzdorlik summasi yoki qarzdor oylarni kiriting", true);
        E.debt_amount.focus();
        return;
      }

      const btn = $("button[type=submit]", form);
      btn.disabled = true;
      try {
        await q(sb.from("group_students").update({
          has_discount: hasDiscount,
          custom_fee: hasDiscount ? expected : null,
        }).eq("group_id", group.id).eq("student_id", student.id));

        const payload = {
          group_id: group.id,
          student_id: student.id,
          month,
          expected_amount: expected,
          has_discount: hasDiscount,
          paid_amount: paid,
          status,
          debt_amount: debtAmount,
          debt_months: debtMonths,
          paid_at: paidAt,
          entered_at: existingPayment && existingPayment.entered_at ? existingPayment.entered_at : today(),
          note: E.note.value.trim() || null,
          updated_at: new Date().toISOString(),
        };
        await q(sb.from("payments").upsert(payload, { onConflict: "group_id,student_id,month" }));
        toast("Tölov ma'lumotlari saqlandi");
        closeModal();
        updateDebtorsCount();
        onSaved && onSaved();
      } catch (_) {
        /* xato toastda körsatildi */
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ================= TÖLOV KVITANSIYASI (ÇEK) ================= */
  const RECEIPT_DEFAULTS = {
    centerName: "IT Park Marğilon",
    tagline: "Zamonaviy ta'lim markazi",
    heading: "TÖLOV KVITANSIYASI",
    logo: "",
    accent: "#0f8a5f",
    soft: "#eaf7f0",
    adminSignLabel: "Administrator imzosi",
    adminSignName: "",
    adminSignImage: "",
    studentSignLabel: "Öquvçi (Ota-ona) imzosi",
    studentSignName: "",
    studentSignImage: "",
    phone: "",
    telegram: "",
    instagram: "",
    address: "",
    footer: "Uşbu kvitansiya tölov faktini tasdiqlaydi. Ma'lumotlar tizimda saqlanadi.",
    note: "",
  };

  async function loadReceiptTpl() {
    let v = {}, site = {};
    try {
      const r = await sb.from("settings").select("value").eq("key", "receipt").maybeSingle();
      if (!r.error && r.data && r.data.value) v = r.data.value;
    } catch (_) { /* settings ixtiyoriy */ }
    try {
      const r = await sb.from("settings").select("value").eq("key", "site").maybeSingle();
      if (!r.error && r.data && r.data.value) site = r.data.value;
    } catch (_) { /* settings ixtiyoriy */ }
    return {
      ...RECEIPT_DEFAULTS,
      ...v,
      logo: v.logo || "",
      accent: v.accent || RECEIPT_DEFAULTS.accent,
      soft: v.soft || RECEIPT_DEFAULTS.soft,
      phone: v.phone || site.phone || "",
      telegram: v.telegram || site.telegram || "",
      instagram: v.instagram || site.instagram || "",
      address: v.address || site.address || "",
    };
  }

  function receiptNumber(key, date) {
    // Öquvçi + oy uçun barqaror çek raqami: fanlar qöşilsa ham özgarmaydi.
    const year = String(date || today()).slice(0, 4) || String(new Date().getFullYear());
    let h = 0;
    for (const ch of String(key || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `KV-${year}-${String(h % 1000000).padStart(6, "0")}`;
  }

  // Eski yozuvlarda "berdi" belgilangan, ammo summa 0 qolgan bölishi mumkin.
  // Bunday holatda çekda belgilangan summa tölangan deb körsatiladi.
  const receiptPaid = (p, expected) => {
    const paid = Number((p && p.paid_amount) || 0);
    if (!paid && p && p.status === "paid" && Number(expected) > 0) return Number(expected);
    return paid;
  };

  async function receiptDataFor(studentId, month) {
    if (!state.courses.length) await loadCourses();
    const [stud, mems, pays] = await Promise.all([
      q(sb.from("students").select("*").eq("id", studentId).maybeSingle()),
      fetchAll(() => sb.from("group_students").select("*, groups(*)").eq("student_id", studentId)),
      fetchAll(() => sb.from("payments").select("*").eq("student_id", studentId).eq("month", month)),
    ]);
    if (!stud) throw new Error("Öquvçi topilmadi");
    const activePays = (pays || []).filter((p) => !p.cancelled);
    const payBy = new Map(activePays.map((p) => [p.group_id, p]));
    const subjects = [];
    const seen = new Set();
    for (const m of (mems || [])) {
      const g = m.groups;
      if (!g || seen.has(g.id)) continue;
      const p = payBy.get(g.id) || null;
      const joinYM = attStartDate(m, g).slice(0, 7);
      if (!p && activePays.length > 0 && joinYM > month) continue;
      seen.add(g.id);
      const hasDisc = p ? Boolean(p.has_discount) : Boolean(m.has_discount);
      const customFee = m.custom_fee != null ? Number(m.custom_fee) : null;
      const expected = p ? Number(p.expected_amount || 0) : (hasDisc ? (customFee ?? 0) : Number(g.fee || 0));
      const paid = receiptPaid(p, expected);
      const status = p ? p.status : "unmarked";
      const settled = status === "paid" || status === "no_debt";
      const explicitDebt = p ? Number(p.debt_amount || 0) : 0;
      const debt = !p || settled ? 0 : (explicitDebt > 0 ? explicitDebt : Math.max(0, expected - paid));
      subjects.push({
        course: courseName(g.course_id),
        group: g.name,
        expected,
        paid,
        status,
        debt,
        payment: p,
      });
    }
    const missing = activePays.filter((p) => p.group_id && !seen.has(p.group_id));
    if (missing.length) {
      const gs = await q(sb.from("groups").select("id,name,course_id,fee").in("id", missing.map((p) => p.group_id)));
      const gMap = Object.fromEntries((gs || []).map((g) => [g.id, g]));
      for (const p of missing) {
        const g = gMap[p.group_id];
        if (!g) continue;
        seen.add(g.id);
        const status = p.status || "unmarked";
        const settled = status === "paid" || status === "no_debt";
        const expected = Number(p.expected_amount || 0);
        const paid = receiptPaid(p, expected);
        const explicitDebt = Number(p.debt_amount || 0);
        subjects.push({
          course: courseName(g.course_id),
          group: g.name,
          expected,
          paid,
          status,
          debt: settled ? 0 : (explicitDebt > 0 ? explicitDebt : Math.max(0, expected - paid)),
          payment: p,
        });
      }
    }
    subjects.sort((a, b) => String(a.course).localeCompare(String(b.course)) || String(a.group).localeCompare(String(b.group)));
    const paidPays = activePays.filter((p) => Number(p.paid_amount || 0) > 0 || p.status === "paid");
    const primary = paidPays.slice().sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")))[0] || activePays[0] || null;
    const date = (paidPays.map((p) => p.paid_at || p.entered_at).filter(Boolean).sort().pop())
      || (primary && (primary.paid_at || primary.entered_at)) || today();
    const method = (paidPays.find((p) => p.payment_method) || {}).payment_method || (primary && primary.payment_method) || "Naqd";
    const totalPaid = subjects.reduce((a, s) => a + s.paid, 0);
    const totalDebt = subjects.reduce((a, s) => a + s.debt, 0);
    const courseText = [...new Set(subjects.map((s) => s.course).filter((x) => x && x !== "—"))].join(", ");
    return {
      number: receiptNumber(`${studentId}|${month}`, date),
      date,
      month,
      monthLabel: fmtMonth(month),
      method,
      student: stud,
      subjects,
      courseText,
      totalPaid,
      totalDebt,
    };
  }

  async function openReceipt(studentId, month) {
    busy(true);
    try {
      const [tpl, data] = await Promise.all([loadReceiptTpl(), receiptDataFor(studentId, month)]);
      openModal(`<h3>Tölov kvitansiyasi — ${esc(data.student.full_name)}</h3>
        <div class="tplhint">Kvitansiya bazadagi tölov ma'lumotlari asosida avtomatik tayyorlandi. Ölçamni tanlang: töliq A4 yoki yarmiga kiçraytirilgan, sahifa markazida joylaşgan nusxa.</div>
        <div class="rcptsize" id="rcptSize">
          <button type="button" class="is-active" data-kind="full">📄 Töliq A4</button>
          <button type="button" data-kind="half">🔎 Yarim (markazda)</button>
          <button type="button" data-kind="duo">📑 2 nusxa (A4)</button>
        </div>
        <div id="rcptPrev"></div>
        <div class="modal__foot">
          <button class="btn btn--ghost" data-close>Yopiş</button>
          <button class="btn btn--ghost" id="rcptEditBtn">✏️ Tahrirlaş</button>
          <button class="btn btn--ghost" id="rcptTpl">🎨 Körinişni sozlaş</button>
          <button class="btn btn--ghost" id="rcptPrint">🖨 Çop etiş</button>
          <button class="btn btn--ghost" id="rcptPng">🖼 PNG</button>
          <button class="btn btn--primary" id="rcptPdf">⬇ PDF yuklab oliş</button>
        </div>`, true);
      let kind = "full";
      const mountPrev = () => window.Receipt.mount($("#rcptPrev"), data, tpl, kind);
      await mountPrev();
      $("#rcptSize").onclick = async (e) => {
        const b = e.target.closest("[data-kind]");
        if (!b || b.dataset.kind === kind) return;
        kind = b.dataset.kind;
        $$("#rcptSize [data-kind]").forEach((x) => x.classList.toggle("is-active", x === b));
        try { await mountPrev(); }
        catch (err) { toast("Körsatib bölmadi: " + (err.message || err), true); }
      };
      const dl = async (btn, type) => {
        const label = btn.textContent;
        btn.disabled = true; btn.textContent = "Tayyorlanmoqda..."; busy(true);
        try { await window.Receipt.download(data, tpl, type, kind); }
        catch (e) { toast("Yuklab bölmadi: " + (e.message || e), true); }
        busy(false); btn.disabled = false; btn.textContent = label;
      };
      $("#rcptPdf").onclick = () => dl($("#rcptPdf"), "pdf");
      $("#rcptPng").onclick = () => dl($("#rcptPng"), "png");
      $("#rcptPrint").onclick = async () => {
        try { await window.Receipt.print(data, tpl, kind); }
        catch (e) { toast("Çop etib bölmadi: " + (e.message || e), true); }
      };
      $("#rcptTpl").onclick = () => receiptSettingsModal(() => openReceipt(studentId, month));
      $("#rcptEditBtn").onclick = () => editReceiptModal(studentId, month, () => {
        if (location.hash.startsWith("#receipts")) viewReceipts();
        else if (location.hash.startsWith("#payments")) viewPayments();
      });
    } catch (err) {
      toast(errText(err), true);
    } finally { busy(false); }
  }

  function receiptSettingsModal(onSaved) {
    loadReceiptTpl().then((tpl) => {
      formModal({
        title: "Tölov kvitansiyasi körinişi",
        values: tpl,
        fields: [
          { type: "hint", label: "Bu sozlamalar barça kvitansiyalarga umumiy qöllanadi. Markaz nomi, logotip, matnlar, imzolar, ranglar va kontakt ma'lumotlarini özgartirişingiz mumkin." },
          { group: [{ name: "centerName", label: "Markaz / brend nomi", required: true }, { name: "tagline", label: "Qisqa şior / izoh" }] },
          { name: "heading", label: "Kvitansiya sarlavhasi", required: true, placeholder: "TÖLOV KVITANSIYASI" },
          { name: "logo", label: "Logotip (yuqori çap burçak)", type: "image", folder: "receipt", help: "Böş qoldirilsa saytning asosiy logotipi işlatiladi" },
          { group: [{ name: "accent", label: "Asosiy yaşil rang", type: "color" }, { name: "soft", label: "Yumşoq fon rangi", type: "color" }] },
          { type: "sub", label: "Imzolar" },
          { group: [{ name: "adminSignLabel", label: "Administrator imzosi yozuvi" }, { name: "adminSignName", label: "Administrator ismi (ixtiyoriy)" }] },
          { name: "adminSignImage", label: "Administrator imzo rasmi (ixtiyoriy)", type: "image", folder: "receipt" },
          { group: [{ name: "studentSignLabel", label: "Öquvçi (Ota-ona) imzosi yozuvi" }, { name: "studentSignName", label: "Qöşimça izoh (ixtiyoriy)" }] },
          { name: "studentSignImage", label: "Öquvçi imzo rasmi (ixtiyoriy)", type: "image", folder: "receipt" },
          { type: "sub", label: "Kontakt va ijtimoiy tarmoqlar" },
          { group: [{ name: "phone", label: "Telefon raqam" }, { name: "telegram", label: "Telegram" }] },
          { group: [{ name: "instagram", label: "Instagram" }, { name: "address", label: "Manzil" }] },
          { name: "footer", label: "Pastki qöşimça matn", type: "textarea", rows: 2 },
          { name: "note", label: "Kvitansiyadagi qöşimça izoh (ixtiyoriy)", type: "textarea", rows: 2 },
        ],
        onSave: async (v) => {
          const value = {
            centerName: v.centerName,
            tagline: v.tagline || "",
            heading: v.heading,
            logo: v.logo || "",
            accent: v.accent || RECEIPT_DEFAULTS.accent,
            soft: v.soft || RECEIPT_DEFAULTS.soft,
            adminSignLabel: v.adminSignLabel || "",
            adminSignName: v.adminSignName || "",
            adminSignImage: v.adminSignImage || "",
            studentSignLabel: v.studentSignLabel || "",
            studentSignName: v.studentSignName || "",
            studentSignImage: v.studentSignImage || "",
            phone: v.phone || "",
            telegram: v.telegram || "",
            instagram: v.instagram || "",
            address: v.address || "",
            footer: v.footer || "",
            note: v.note || "",
          };
          await q(sb.from("settings").upsert({ key: "receipt", value, updated_at: new Date().toISOString() }));
          toast("Kvitansiya körinişi saqlandi");
          onSaved && setTimeout(onSaved, 0);
        },
      });
    }).catch((err) => toast(errText(err), true));
  }

  async function toggleCancelReceipt(studentId, month, cancel, reason = null) {
    const payload = {
      cancelled: Boolean(cancel),
      cancelled_at: cancel ? new Date().toISOString() : null,
      cancel_reason: cancel ? (reason || null) : null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from("payments").update(payload).eq("student_id", studentId).eq("month", month);
    if (error) {
      if (/cancelled/i.test(error.message || "")) {
        toast("Bazada 'cancelled' ustuni yöq — Supabase SQL Editor'da supabase/updates.sql faylini Run qiling (yoki 'Öçiriş' tugmasidan foydalaning).", true);
      } else {
        toast(errText(error), true);
      }
      throw error;
    }
    updateDebtorsCount();
  }

  async function deleteReceipt(studentId, month) {
    await q(sb.from("payments").delete().eq("student_id", studentId).eq("month", month));
    updateDebtorsCount();
  }

  async function editReceiptModal(studentId, month, onSaved) {
    if (!state.courses.length) await loadCourses();
    const [stud, mems, allStudentPays, allGroups] = await Promise.all([
      q(sb.from("students").select("*").eq("id", studentId).maybeSingle()),
      fetchAll(() => sb.from("group_students").select("*, groups(*)").eq("student_id", studentId)),
      fetchAll(() => sb.from("payments").select("*").eq("student_id", studentId).order("month", { ascending: false })),
      q(sb.from("groups").select("id,name,course_id,fee,status").order("start_date", { ascending: false })),
    ]);
    if (!stud) { toast("Öquvçi topilmadi", true); return; }
    const gMap = Object.fromEntries((allGroups || []).map((g) => [g.id, g]));
    const pays = (allStudentPays || []).filter((p) => p.month === month);
    const otherMonths = [...new Set((allStudentPays || []).map((p) => p.month).filter((m) => m !== month))].sort().reverse();
    const payByGroup = new Map(pays.map((p) => [p.group_id, p]));

    const rows = [];
    const usedGroupIds = new Set();
    for (const p of pays) {
      usedGroupIds.add(p.group_id);
      const g = gMap[p.group_id] || { id: p.group_id, name: "Noma'lum guruh", course_id: null, fee: p.expected_amount };
      const m = (mems || []).find((x) => x.group_id === p.group_id) || null;
      const expected = Number(p.expected_amount || 0);
      const paid = Number(p.paid_amount || 0);
      const settled = p.status === "paid" || p.status === "no_debt";
      rows.push({
        paymentId: p.id,
        group: g,
        membership: m,
        hasDisc: Boolean(p.has_discount),
        expected,
        paid,
        status: p.status || "paid",
        debt: settled ? 0 : Number(p.debt_amount || 0),
        enteredAt: p.entered_at || today(),
        checked: true,
      });
    }
    for (const m of (mems || [])) {
      const g = m.groups;
      if (!g || usedGroupIds.has(g.id)) continue;
      usedGroupIds.add(g.id);
      const hasDisc = Boolean(m.has_discount);
      const expected = hasDisc ? Number(m.custom_fee ?? 0) : Number(g.fee || 0);
      rows.push({
        paymentId: null,
        group: g,
        membership: m,
        hasDisc,
        expected,
        paid: expected,
        status: "paid",
        debt: 0,
        enteredAt: today(),
        checked: false,
      });
    }

    const groupOptsList = [];
    const seenOpt = new Set();
    for (const m of (mems || [])) {
      if (m.groups && !seenOpt.has(m.groups.id)) { seenOpt.add(m.groups.id); groupOptsList.push(m.groups); }
    }
    for (const g of (allGroups || [])) {
      if (!seenOpt.has(g.id)) { seenOpt.add(g.id); groupOptsList.push(g); }
    }

    const primary = pays.find((p) => !p.cancelled) || pays[0] || {};
    const initPaidAt = pays.map((p) => p.paid_at).filter(Boolean).sort().pop() || "";
    const initMethod = primary.payment_method || "Naqd";
    const initDebtMonths = pays.map((p) => p.debt_months).filter(Boolean).join(", ");
    const initNote = [...new Set(pays.map((p) => p.note).filter(Boolean))].join("; ");
    const initCancelled = pays.length > 0 && pays.every((p) => Boolean(p.cancelled));
    const initCancelReason = primary.cancel_reason || "";
    const methodOpts = ["Naqd", "Plastik", "Pul ötkazmasi", "Boşqa"];
    const dateMismatch = initPaidAt && /^\d{4}-\d{2}/.test(initPaidAt) && initPaidAt.slice(0, 7) !== month;

    openModal(`<h3>Kvitansiyani tahrirlaş — ${esc(stud.full_name)}</h3>
      <div class="pay-box">
        <div><b>Öquvçi:</b> ${esc(stud.full_name)} <span class="mono muted">${esc(stud.code || "")}</span> · <b>Joriy oy:</b> ${esc(fmtMonth(month))}</div>
        ${otherMonths.length ? `<div style="margin-top:4px;font-size:12px;color:var(--muted)">Uşbu öquvçining boşqa oylardagi yozuvlari (mustaqil saqlanadi): <b>${otherMonths.map(fmtMonth).map(esc).join(", ")}</b></div>` : ""}
        ${dateMismatch ? `<div style="margin-top:6px;font-size:12.5px;color:#94690b;font-weight:700">⚠️ Diqqat: Tölov sanasi (${fmtDateDMY(initPaidAt)}) "${esc(fmtMonth(month))}" oyiga mos emas. Agar bu avvalgi oyning xato kiritilgan tölovi bölsa, pastdan oyni töğrilang!</div>` : ""}
      </div>
      <form id="rcEditForm" novalidate>
        <div class="grid3">
          <label class="field"><span>Qaysi oy uçun <b style="color:#b84343">*</b></span><input type="month" name="month" value="${esc(month)}" required /><small>Özgartirilsa, yozuv tanlangan oyga köçiriladi</small></label>
          <label class="field"><span>Tölov berilgan sana</span><input type="date" name="paid_at" value="${esc(initPaidAt)}" /></label>
          <label class="field"><span>Tölov şakli</span><select name="payment_method">${methodOpts.map((m) => `<option value="${esc(m)}" ${initMethod === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
        </div>
        <div class="table-wrap" style="max-height:38vh;overflow:auto;margin-bottom:12px">
          <table class="paymulti"><thead><tr><th style="width:34px"></th><th>Fan / Guruh</th><th class="num">Belgilangan</th><th class="num">Tölangan</th><th>Holat</th><th class="num">Qarz</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr data-rerow="${i}" class="${r.checked ? "" : "is-off"}">
            <td><input type="checkbox" data-resel ${r.checked ? "checked" : ""} title="Kvitansiyaga kiritiş" /></td>
            <td class="fan">
              <select class="input input--mini" data-regroup style="margin-bottom:4px">${groupOptsList.map((g) => `<option value="${esc(g.id)}" ${g.id === r.group.id ? "selected" : ""}>${esc(courseName(g.course_id))} · ${esc(g.name)}</option>`).join("")}</select>
              <label class="paymini"><input type="checkbox" data-redisc ${r.hasDisc ? "checked" : ""} /> Çegirmali</label>
            </td>
            <td><input type="number" class="input input--mini" data-reexp min="0" value="${esc(r.expected)}" /></td>
            <td><input type="number" class="input input--mini" data-repaid min="0" value="${esc(r.paid)}" placeholder="0" /></td>
            <td><select class="input input--mini" data-restatus>
              <option value="paid" ${r.status === "paid" ? "selected" : ""}>Töliq töladi</option>
              <option value="unpaid" ${r.status === "unpaid" ? "selected" : ""}>Tölamadi</option>
              <option value="debtor" ${r.status === "debtor" ? "selected" : ""}>Qarzdor</option>
              <option value="no_debt" ${r.status === "no_debt" ? "selected" : ""}>Qarzi yöq</option>
            </select></td>
            <td><input type="number" class="input input--mini" data-redebt min="0" value="${esc(r.debt)}" placeholder="0" /></td>
          </tr>`).join("")}</tbody></table>
        </div>
        <div class="grid2">
          <label class="field"><span>Qarzdor oylar (agar qarz bölsa)</span><input type="text" name="debt_months" value="${esc(initDebtMonths)}" placeholder="Masalan: Noyabr 2026" /></label>
          <label class="field"><span>Izoh</span><input type="text" name="note" value="${esc(initNote)}" placeholder="Izoh..." /></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Kvitansiya holati</span><select name="cancelled">
            <option value="0" ${!initCancelled ? "selected" : ""}>✅ Faol (amalda)</option>
            <option value="1" ${initCancelled ? "selected" : ""}>⛔ Bekor qilingan (faolsizlantirilgan)</option>
          </select></label>
          <label class="field" id="rcCancelReasonWrap" ${initCancelled ? "" : "hidden"}><span>Bekor qiliş sababi (ixtiyoriy)</span><input type="text" name="cancel_reason" value="${esc(initCancelReason)}" placeholder="Masalan: Notöğri oy kiritilgan" /></label>
        </div>
        <div class="modal__foot" style="flex-wrap:wrap">
          <button type="button" class="btn btn--danger-soft" id="rcEditDel" style="margin-right:auto">🗑 Kvitansiyani öçiriş</button>
          <button type="button" class="btn btn--ghost" data-close>Bekor qiliş</button>
          <button class="btn btn--primary" type="submit">Saqlaş</button>
        </div>
      </form>`, true);

    const form = $("#rcEditForm"), E = form.elements;
    const trs = $$("[data-rerow]", form);
    const syncDebt = (tr) => {
      const st = $("[data-restatus]", tr).value;
      const exp = Math.max(0, Number($("[data-reexp]", tr).value || 0));
      const paid = Math.max(0, Number($("[data-repaid]", tr).value || 0));
      const debtEl = $("[data-redebt]", tr);
      const settled = st === "paid" || st === "no_debt";
      if (settled) { debtEl.value = 0; debtEl.disabled = true; }
      else { debtEl.disabled = false; debtEl.value = Math.max(0, exp - paid); }
    };
    const syncRow = (tr) => {
      const on = $("[data-resel]", tr).checked;
      tr.classList.toggle("is-off", !on);
      $$("input, select", tr).forEach((el) => { if (!el.matches("[data-resel]")) el.disabled = !on; });
      if (on) syncDebt(tr);
    };
    trs.forEach((tr) => {
      $("[data-resel]", tr).addEventListener("change", () => syncRow(tr));
      $("[data-reexp]", tr).addEventListener("input", () => syncDebt(tr));
      $("[data-repaid]", tr).addEventListener("input", () => syncDebt(tr));
      $("[data-restatus]", tr).addEventListener("change", () => {
        const st = $("[data-restatus]", tr).value;
        const paidEl = $("[data-repaid]", tr);
        if ((st === "paid" || st === "no_debt") && Number(paidEl.value || 0) <= 0) paidEl.value = $("[data-reexp]", tr).value || "";
        syncDebt(tr);
      });
      syncRow(tr);
    });
    E.cancelled.addEventListener("change", () => { $("#rcCancelReasonWrap").hidden = E.cancelled.value !== "1"; });

    $("#rcEditDel").onclick = async () => {
      if (!(await confirmDlg(`${stud.full_name} ning ${fmtMonth(month)} oyidagi kvitansiyasi va tölov yozuvi butunlay öçiriladi. Boşqa oylar saqlanib qoladi.`))) return;
      await deleteReceipt(studentId, month);
      toast("Kvitansiya öçirildi");
      closeModal();
      onSaved && onSaved();
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const newMonth = E.month.value;
      if (!/^\d{4}-\d{2}$/.test(newMonth)) { toast("Töğri oyni tanlang", true); E.month.focus(); return; }
      const paidAt = E.paid_at.value || null;
      const method = E.payment_method.value || "Naqd";
      const debtMonths = E.debt_months.value.trim() || null;
      const noteVal = E.note.value.trim() || null;
      const isCanc = E.cancelled.value === "1";
      const cancelReason = isCanc ? (E.cancel_reason.value.trim() || null) : null;

      const selected = [];
      const unselectedExistingIds = [];
      const seenGroups = new Set();
      for (const tr of trs) {
        const row = rows[+tr.dataset.rerow];
        const checked = $("[data-resel]", tr).checked;
        if (!checked) {
          if (row.paymentId) unselectedExistingIds.push(row.paymentId);
          continue;
        }
        const gid = $("[data-regroup]", tr).value;
        if (seenGroups.has(gid)) { toast("Bir xil guruh ikki marta tanlandi — ortiqçasini olib taşlang", true); return; }
        seenGroups.add(gid);
        const status = $("[data-restatus]", tr).value;
        const expected = Math.max(0, Number($("[data-reexp]", tr).value || 0));
        const paid = Math.max(0, Number($("[data-repaid]", tr).value || 0));
        const settled = status === "paid" || status === "no_debt";
        const debt = settled ? 0 : Math.max(0, Number($("[data-redebt]", tr).value || 0));
        selected.push({ row, gid, status, expected, paid, debt, hasDisc: $("[data-redisc]", tr).checked });
      }
      if (!selected.length) { toast("Kamida bitta fan tanlanişi kerak (yoki 'Kvitansiyani öçiriş'dan foydalaning)", true); return; }
      const anyPaid = selected.some((x) => x.paid > 0 || x.status === "paid" || x.status === "no_debt");
      if (!isCanc && anyPaid && !paidAt) { toast("Tölov berilgan sanani kiriting", true); E.paid_at.focus(); return; }

      if (newMonth !== month) {
        const targetExisting = (allStudentPays || []).filter((p) => p.month === newMonth);
        const conflict = selected.find((x) => targetExisting.some((tp) => tp.group_id === x.gid && tp.id !== x.row.paymentId));
        if (conflict) {
          const cg = gMap[conflict.gid];
          toast(`${fmtMonth(newMonth)} oyida "${cg ? cg.name : "bu fan"}" uçun allaqaçon tölov yozuvi mavjud. Avval öşa oyni tahrirlang yoki öçiring.`, true);
          return;
        }
      }

      const btn = $("button[type=submit]", form);
      btn.disabled = true; busy(true);
      try {
        if (unselectedExistingIds.length) {
          await q(sb.from("payments").delete().in("id", unselectedExistingIds));
        }
        const nowIso = new Date().toISOString();
        for (const x of selected) {
          const payload = {
            group_id: x.gid,
            student_id: studentId,
            month: newMonth,
            expected_amount: x.expected,
            has_discount: x.hasDisc,
            paid_amount: x.paid,
            status: x.status,
            debt_amount: x.debt,
            debt_months: (x.status === "paid" || x.status === "no_debt") ? null : debtMonths,
            paid_at: paidAt,
            entered_at: x.row.enteredAt || today(),
            note: noteVal,
            payment_method: method,
            cancelled: isCanc,
            cancelled_at: isCanc ? nowIso : null,
            cancel_reason: cancelReason,
            updated_at: nowIso,
          };
          let res;
          if (x.row.paymentId) {
            res = await sb.from("payments").update(payload).eq("id", x.row.paymentId);
          } else {
            res = await sb.from("payments").upsert(payload, { onConflict: "group_id,student_id,month" });
          }
          if (res.error && /cancelled|cancel_reason|cancelled_at/i.test(res.error.message || "")) {
            if (isCanc) throw new Error("Bazada 'cancelled' ustuni yöq — avval supabase/updates.sql faylini Run qiling");
            const { cancelled, cancelled_at, cancel_reason, ...rest } = payload;
            res = x.row.paymentId
              ? await sb.from("payments").update(rest).eq("id", x.row.paymentId)
              : await sb.from("payments").upsert(rest, { onConflict: "group_id,student_id,month" });
          }
          if (res.error && /payment_method/i.test(res.error.message || "")) {
            const { payment_method, cancelled, cancelled_at, cancel_reason, ...rest } = payload;
            res = x.row.paymentId
              ? await sb.from("payments").update(rest).eq("id", x.row.paymentId)
              : await sb.from("payments").upsert(rest, { onConflict: "group_id,student_id,month" });
          }
          if (res.error) throw res.error;
        }
        toast(newMonth !== month ? `Kvitansiya ${fmtMonth(newMonth)} oyiga ötkazildi va saqlandi` : "Kvitansiya yangilandi");
        updateDebtorsCount();
        closeModal();
        onSaved && onSaved();
      } catch (err) {
        toast(errText(err), true);
      } finally {
        busy(false); btn.disabled = false;
      }
    });
  }

  async function newReceiptPickerModal(onSaved) {
    const [studs, mems] = await Promise.all([
      fetchAll(() => sb.from("students").select("id,full_name,code,phone").order("full_name")),
      fetchAll(() => sb.from("group_students").select("group_id,student_id,groups(*)")),
    ]);
    const gByStu = new Map();
    for (const m of (mems || [])) {
      if (!m.groups) continue;
      if (!gByStu.has(m.student_id)) gByStu.set(m.student_id, []);
      gByStu.get(m.student_id).push({ m, g: m.groups });
    }
    const elig = (studs || []).filter((s) => gByStu.has(s.id));
    if (!elig.length) { toast("Avval öquvçini guruhga biriktiring", true); return; }
    openModal(`<h3>Yangi kvitansiya / tölov yaratiş</h3>
      <div class="toolbar"><input class="input" id="nrcQ" placeholder="🔍 Öquvçi ismi yoki kodi" style="max-width:none;flex:1" /><input type="month" class="input" id="nrcM" value="${esc(state.payMonth || currentMonth())}" style="width:auto" /></div>
      <div class="picklist" id="nrcList"></div>
      <div class="modal__foot"><button class="btn btn--ghost" data-close>Yopiş</button></div>`);
    const draw = () => {
      const qv = $("#nrcQ").value.trim().toLowerCase();
      const list = elig.filter((s) => !qv || `${s.full_name} ${s.code} ${s.phone || ""}`.toLowerCase().includes(qv));
      $("#nrcList").innerHTML = list.length ? list.slice(0, 200).map((s) => {
        const gs = gByStu.get(s.id);
        return `<button type="button" class="pick" data-nrcsid="${s.id}" style="text-align:left;width:100%;background:#fff"><b>${esc(s.full_name)}</b><span>${esc(s.code)} · ${gs.map((x) => esc(x.g.name)).join(", ")}</span></button>`;
      }).join("") : `<div class="empty"><b>Topilmadi</b></div>`;
    };
    draw();
    $("#nrcQ").addEventListener("input", draw);
    $("#nrcList").onclick = (e) => {
      const b = e.target.closest("[data-nrcsid]"); if (!b) return;
      const stu = elig.find((s) => s.id === b.dataset.nrcsid);
      const first = (gByStu.get(stu.id) || [])[0];
      const mVal = $("#nrcM").value || currentMonth();
      closeModal();
      paymentModal({ group: first.g, student: stu, membership: first.m, month: mVal, onSaved });
    };
  }

  async function viewReceipts() {
    if (!state.courses.length) await loadCourses();
    const [payments, students, groups] = await Promise.all([
      fetchAll(() => sb.from("payments").select("*").order("month", { ascending: false })),
      fetchAll(() => sb.from("students").select("id,full_name,code,phone,parent_phone").order("full_name")),
      q(sb.from("groups").select("id,name,course_id")),
    ]);
    const sMap = Object.fromEntries((students || []).map((s) => [s.id, s]));
    const gMap = Object.fromEntries((groups || []).map((g) => [g.id, g]));
    const map = new Map();
    for (const p of (payments || [])) {
      const expected = Number(p.expected_amount || 0);
      const paid = receiptPaid(p, expected);
      if (!(paid > 0 || p.status === "paid" || p.status === "no_debt" || p.cancelled)) continue;
      const key = `${p.student_id}|${p.month}`;
      let r = map.get(key);
      if (!r) {
        r = { studentId: p.student_id, month: p.month, payments: [], totalPaid: 0, totalDebt: 0, courseIds: new Set(), hasActive: false };
        map.set(key, r);
      }
      r.payments.push(p);
      if (!p.cancelled) {
        r.hasActive = true;
        const settled = p.status === "paid" || p.status === "no_debt";
        r.totalPaid += paid;
        r.totalDebt += settled ? 0 : (Number(p.debt_amount || 0) > 0 ? Number(p.debt_amount || 0) : Math.max(0, expected - paid));
      }
      const g = gMap[p.group_id];
      if (g && g.course_id) r.courseIds.add(g.course_id);
    }
    const rows = [...map.values()].map((r) => {
      const relevant = r.hasActive ? r.payments.filter((p) => !p.cancelled) : r.payments;
      const sorted = relevant.slice().sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));
      const primary = sorted[0];
      const paidPays = relevant.filter((p) => Number(p.paid_amount || 0) > 0 || p.status === "paid");
      const date = (paidPays.map((p) => p.paid_at || p.entered_at).filter(Boolean).sort().pop()) || (primary && (primary.paid_at || primary.entered_at)) || today();
      const rawPaidAt = (paidPays.map((p) => p.paid_at).filter(Boolean).sort().pop()) || (primary && primary.paid_at) || "";
      const dateMismatch = Boolean(rawPaidAt && /^\d{4}-\d{2}/.test(rawPaidAt) && rawPaidAt.slice(0, 7) !== r.month);
      const method = (paidPays.find((p) => p.payment_method) || {}).payment_method || (primary && primary.payment_method) || "Naqd";
      return {
        ...r,
        isCancelled: !r.hasActive,
        student: sMap[r.studentId] || { full_name: "Öquvçi", code: "" },
        courses: [...r.courseIds].map(courseName).filter((x) => x && x !== "—").join(", "),
        number: receiptNumber(`${r.studentId}|${r.month}`, date),
        date,
        rawPaidAt,
        dateMismatch,
        method,
      };
    }).filter((r) => r.student).sort((a, b) => String(b.month).localeCompare(String(a.month)) || String(a.student.full_name).localeCompare(String(b.student.full_name)));

    const activeRows = rows.filter((r) => !r.isCancelled);
    const cancelledCount = rows.length - activeRows.length;
    const months = [...new Set(rows.map((r) => r.month))].sort().reverse();
    const totalPaidAll = activeRows.reduce((a, r) => a + r.totalPaid, 0);
    const totalDebtAll = activeRows.reduce((a, r) => a + r.totalDebt, 0);
    const rcStatusFilter = state.rcStatus || "active";
    actions(`<button class="btn btn--ghost" id="rcTpl">🎨 Kvitansiya körinişi</button><button class="btn btn--primary" id="rcNew">+ Yangi kvitansiya / tölov</button>`);

    $("#view").innerHTML = `
      <div class="fin-kpis" style="grid-template-columns:repeat(3,1fr)">
        <div class="kpi" style="--k:var(--em-soft)"><small>Faol kvitansiyalar</small><b>${activeRows.length} ta</b><em class="flat">${cancelledCount ? `${cancelledCount} ta bekor qilingan` : "Bitta öquvçi · bitta oy uçun bitta nusxa"}</em></div>
        <div class="kpi" style="--k:var(--em-soft)"><small>Kvitansiyalardagi tölangan summa</small><b style="color:var(--em-dark)">${num(totalPaidAll)} söm</b><em class="flat">Faol çeklar böyiça</em></div>
        <div class="kpi" style="--k:var(--red-soft)"><small>Qolgan qarz summasi</small><b style="color:#b84343">${num(totalDebtAll)} söm</b><em class="flat">Faol çeklarda körsatilgan qarz</em></div>
      </div>
      <div class="card">
        <div class="toolbar">
          <input class="input" id="rcq" placeholder="🔍 Öquvçi, kod, fan yoki çek raqami" />
          <select class="input" id="rcm"><option value="">Barça oylar</option>${months.map((m) => `<option value="${esc(m)}">${esc(fmtMonth(m))}</option>`).join("")}</select>
          <select class="input" id="rcst">
            <option value="active" ${rcStatusFilter === "active" ? "selected" : ""}>Faol (${activeRows.length})</option>
            <option value="cancelled" ${rcStatusFilter === "cancelled" ? "selected" : ""}>Bekor qilingan (${cancelledCount})</option>
            <option value="all" ${rcStatusFilter === "all" ? "selected" : ""}>Barçasi (${rows.length})</option>
          </select>
          <span class="muted" id="rcCount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
        </div>
        <p class="muted" style="font-size:12.5px;margin:-6px 0 12px">Har bir oy alohida mustaqil saqlanadi. Istalgan kvitansiyani ✏️ tahrirlaş, ⛔ bekor qiliş/faollaştiriş yoki 🗑 öçiriş mumkin.</p>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Kvitansiya №</th><th>Öquvçi</th><th>Oy</th><th>Fanlar</th><th class="num">Tölangan</th><th class="num">Qarz</th><th>Sana</th><th>Tölov şakli</th><th></th></tr></thead><tbody id="rctb"></tbody></table></div>
      </div>`;

    let shown = [];
    const draw = () => {
      const qv = $("#rcq").value.trim().toLowerCase(), mv = $("#rcm").value, sv = $("#rcst").value;
      state.rcStatus = sv;
      shown = rows.filter((r) => (sv === "all" || (sv === "cancelled" ? r.isCancelled : !r.isCancelled)) && (!mv || r.month === mv) && (!qv || `${r.number} ${r.student.full_name} ${r.student.code || ""} ${r.courses} ${fmtMonth(r.month)}`.toLowerCase().includes(qv)));
      $("#rcCount").textContent = `${shown.length} ta kvitansiya`;
      $("#rctb").innerHTML = shown.length ? shown.map((r, i) => `<tr style="${r.isCancelled ? "opacity:.65" : ""}">
        <td class="muted">${i + 1}</td>
        <td><b class="mono">${esc(r.number)}</b>${r.isCancelled ? `<span class="sub"><span class="pill pill--rejected" style="padding:2px 7px;font-size:11px">Bekor qilingan</span></span>` : ""}</td>
        <td><b>${esc(r.student.full_name)}</b><span class="sub mono">${esc(r.student.code || "")}</span></td>
        <td><b>${esc(fmtMonth(r.month))}</b>${r.dateMismatch ? `<span class="warn-tag" title="Tölov sanasi boşqa oyda — tekşiriş tavsiya etiladi">⚠ Sana ≠ Oy</span>` : ""}</td>
        <td>${esc(r.courses || "—")}</td>
        <td class="num"><b style="color:${r.isCancelled ? "var(--muted);text-decoration:line-through" : "var(--em-dark)"}">${num(r.totalPaid)} söm</b></td>
        <td class="num">${!r.isCancelled && r.totalDebt > 0 ? `<b style="color:#b84343">${num(r.totalDebt)} söm</b>` : '<span class="muted">—</span>'}</td>
        <td style="white-space:nowrap">${fmtDateDMY(r.date)}</td>
        <td>${esc(r.method)}</td>
        <td><div class="actions">
          ${r.isCancelled ? "" : `<button class="icon-btn" data-rcview="${i}" title="Köriş (A4)">👁</button>`}
          <button class="icon-btn" data-rcedit="${i}" title="Tahrirlaş">✏️</button>
          <button class="icon-btn" data-rctog="${i}" title="${r.isCancelled ? "Qayta faollaştiriş" : "Bekor qiliş / faolsizlantiriş"}">${r.isCancelled ? "↩" : "⛔"}</button>
          <button class="icon-btn del" data-rcdel="${i}" title="Öçiriş">🗑</button>
          ${r.isCancelled ? "" : `<button class="icon-btn" data-rcpdf="${i}" title="PDF yuklab oliş">📄</button><button class="icon-btn" data-rcprint="${i}" title="Çop etiş">🖨</button>`}
        </div></td>
      </tr>`).join("") : `<tr><td colspan="10"><div class="empty"><b>Kvitansiyalar topilmadi</b>Tanlangan filtr böyiça kvitansiya yöq.</div></td></tr>`;
    };
    draw();
    $("#rcTpl").onclick = () => receiptSettingsModal(() => viewReceipts());
    $("#rcNew").onclick = () => newReceiptPickerModal(() => viewReceipts());
    ["#rcq", "#rcm", "#rcst"].forEach((s) => $(s).addEventListener("input", draw));
    $("#rcm").addEventListener("change", draw);
    $("#rcst").addEventListener("change", draw);

    const runReceipt = async (idx, action) => {
      const r = shown[idx];
      if (!r) return;
      if (action === "view") return openReceipt(r.studentId, r.month);
      if (action === "edit") return editReceiptModal(r.studentId, r.month, () => viewReceipts());
      if (action === "toggle") {
        const nextCancel = !r.isCancelled;
        const ok = await confirmDlg(
          nextCancel
            ? `${r.student.full_name} ning ${fmtMonth(r.month)} oyidagi kvitansiyasi bekor qilinadi. Statistika, qarz hisobi va öquvçi şaxsiy kodida faol sifatida körinmaydi.`
            : `${r.student.full_name} ning ${fmtMonth(r.month)} oyidagi kvitansiyasi qayta faollaştırılsinmi?`,
          nextCancel ? "Ha, bekor qiliş" : "Ha, faollaştiriş"
        );
        if (!ok) return;
        busy(true);
        try {
          await toggleCancelReceipt(r.studentId, r.month, nextCancel);
          toast(nextCancel ? "Kvitansiya bekor qilindi" : "Kvitansiya qayta faollaştirildi");
          viewReceipts();
        } catch (_) {} finally { busy(false); }
        return;
      }
      if (action === "delete") {
        if (!(await confirmDlg(`${r.student.full_name} ning ${fmtMonth(r.month)} oyidagi kvitansiyasi va tölov yozuvi butunlay öçiriladi. Boşqa oylar saqlanib qoladi.`))) return;
        await deleteReceipt(r.studentId, r.month);
        toast("Kvitansiya öçirildi");
        viewReceipts();
        return;
      }
      busy(true);
      try {
        const [tpl, data] = await Promise.all([loadReceiptTpl(), receiptDataFor(r.studentId, r.month)]);
        if (action === "print") await window.Receipt.print(data, tpl);
        else await window.Receipt.download(data, tpl, action);
      } catch (err) {
        toast(errText(err), true);
      } finally { busy(false); }
    };
    $("#rctb").onclick = (e) => {
      const v = e.target.closest("[data-rcview]"), ed = e.target.closest("[data-rcedit]"),
            tg = e.target.closest("[data-rctog]"), dl = e.target.closest("[data-rcdel]"),
            p = e.target.closest("[data-rcpdf]"), pr = e.target.closest("[data-rcprint]");
      if (v) runReceipt(+v.dataset.rcview, "view");
      if (ed) runReceipt(+ed.dataset.rcedit, "edit");
      if (tg) runReceipt(+tg.dataset.rctog, "toggle");
      if (dl) runReceipt(+dl.dataset.rcdel, "delete");
      if (p) runReceipt(+p.dataset.rcpdf, "pdf");
      if (pr) runReceipt(+pr.dataset.rcprint, "print");
    };
  }

  /* ================= KÖP FANLI TÖLOV OYNASI ================= */
  // Bitta öquvçi bir neçta fanda öqisa — barça fanlari bitta oynada,
  // har bir fan böyiça summa va holat alohida belgilanadi.
  async function paymentModal({ group, student, membership, month, existingPayment = null, onSaved } = {}) {
    if (!state.courses.length) await loadCourses();
    let mems = [], pays = [], allStudentPays = [];
    try {
      [mems, allStudentPays] = await Promise.all([
        fetchAll(() => sb.from("group_students").select("*, groups(*)").eq("student_id", student.id)),
        fetchAll(() => sb.from("payments").select("month,cancelled").eq("student_id", student.id)),
      ]);
      pays = await fetchAll(() => sb.from("payments").select("*").eq("student_id", student.id).eq("month", month));
    } catch (err) {
      toast(errText(err), true);
      return;
    }
    const existingMonths = [...new Set((allStudentPays || []).filter((p) => !p.cancelled).map((p) => p.month))].sort().reverse();
    const payBy = new Map((pays || []).map((p) => [p.group_id, p]));
    const targetId = group && group.id;
    const rows = (mems || []).filter((m) => m.groups).map((m) => {
      const g = m.groups;
      const p = payBy.get(g.id) || null;
      const hasDisc = p ? Boolean(p.has_discount) : Boolean(m.has_discount);
      const customFee = m.custom_fee != null ? Number(m.custom_fee) : null;
      const expected = p ? Number(p.expected_amount || 0) : (hasDisc ? (customFee ?? 0) : Number(g.fee || 0));
      const status = p ? p.status : "paid";
      const paid = p ? Number(p.paid_amount || 0) : (status === "paid" ? expected : "");
      const settled = status === "paid" || status === "no_debt";
      const debt = settled ? 0 : (p ? Number(p.debt_amount || 0) : "");
      return { group: g, membership: m, payment: p, hasDisc, expected, paid, status, debt, checked: g.id === targetId || Boolean(p) };
    });
    if (targetId && !rows.some((r) => r.group.id === targetId)) {
      const p = payBy.get(targetId) || null;
      const exp2 = p ? Number(p.expected_amount || 0) : Number((membership && membership.custom_fee) ?? group.fee ?? 0);
      const st2 = p ? p.status : "paid";
      rows.push({
        group, membership: membership || {}, payment: p,
        hasDisc: Boolean(p ? p.has_discount : membership && membership.has_discount),
        expected: exp2,
        paid: p ? Number(p.paid_amount || 0) : (st2 === "paid" ? exp2 : ""),
        status: st2,
        debt: p ? Number(p.debt_amount || 0) : "",
        checked: true,
      });
    }
    if (!rows.length) { toast("Öquvçi heç qaysi guruhga biriktirilmagan", true); return; }
    rows.sort((a, b) => (a.group.id === targetId ? -1 : b.group.id === targetId ? 1 : 0) || String(courseName(a.group.course_id)).localeCompare(String(courseName(b.group.course_id))) || String(a.group.name).localeCompare(String(b.group.name)));

    const existing = (pays || []).find((p) => p.payment_method) || (pays || [])[0] || null;
    const isCancelledMonth = (pays || []).length > 0 && (pays || []).every((p) => Boolean(p.cancelled));
    const initPaidAt = (pays || []).map((p) => p.paid_at).filter(Boolean).sort().pop() || "";
    const initDebtMonths = (pays || []).map((p) => p.debt_months).filter(Boolean).join(", ");
    const initNote = [...new Set((pays || []).map((p) => p.note).filter(Boolean))].join("; ");
    const methodOpts = ["Naqd", "Plastik", "Pul ötkazmasi", "Boşqa"];

    openModal(`<h3>Tölov kiritiş — ${esc(student.full_name)}</h3>
      <div class="pay-box">
        <div><b>Öquvçi:</b> ${esc(student.full_name)} <span class="mono muted">${esc(student.code || "")}</span> · <b>Tölov oyi:</b> ${esc(fmtMonth(month))}${month < currentMonth() ? ` <span class="pill pill--rejected">Keçikkan oy</span>` : ""}${isCancelledMonth ? ` <span class="pill pill--rejected">Bekor qilingan</span>` : ""}</div>
        <div style="margin-top:4px;color:var(--muted);font-size:12.5px">Öquvçi ${rows.length} ta fanda öqiydi. Har bir oy alohida mustaqil saqlanadi.${existingMonths.length ? ` Mavjud faol oylar: <b>${existingMonths.map(fmtMonth).map(esc).join(", ")}</b>.` : ""}</div>
      </div>
      <form id="payForm" novalidate>
        <div class="paymonth">
          <label class="field"><span>Tölov qaysi oy uçun? <b style="color:#b84343">*</b></span><input type="month" name="pay_month" value="${esc(month)}" required /><small>Boşqa oyga tölov kiritiş uçun oyni tanlang — forma faqat öşa oy ma'lumotlari bilan yangilanadi (boşqa oylarga ta'sir qilmaydi).</small></label>
        </div>
        <div class="toolbar" style="margin-bottom:10px">
          <label class="field--check" style="font-size:13px"><input type="checkbox" id="payAll" /> Barça fanlarni tanlaş</label>
          <span class="muted" id="paySelCount" style="margin-left:auto;font-size:12.5px;font-weight:700"></span>
        </div>
        <div class="table-wrap" style="max-height:40vh;overflow:auto">
          <table class="paymulti"><thead><tr><th style="width:34px"><input type="checkbox" id="payAllHead" /></th><th>Fan / Guruh</th><th class="num">Belgilangan (söm)</th><th class="num">Tölangan (söm)</th><th>Holat</th><th class="num">Qarz (söm)</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr data-prow="${i}" class="${r.checked ? "" : "is-off"}">
            <td><input type="checkbox" data-psel ${r.checked ? "checked" : ""} /></td>
            <td class="fan"><b>${esc(courseName(r.group.course_id))}</b><span>${esc(r.group.name)}</span><label class="paymini"><input type="checkbox" data-pdisc ${r.hasDisc ? "checked" : ""} /> Çegirmali</label></td>
            <td><input type="number" class="input input--mini" data-pexp min="0" value="${esc(r.expected)}" /></td>
            <td><input type="number" class="input input--mini" data-ppaid min="0" value="${esc(r.paid)}" placeholder="0" /></td>
            <td><select class="input input--mini" data-pstatus>
              <option value="paid" ${r.status === "paid" ? "selected" : ""}>Töliq töladi (berdi)</option>
              <option value="unpaid" ${r.status === "unpaid" ? "selected" : ""}>Tölamadi (bermadi)</option>
              <option value="debtor" ${r.status === "debtor" ? "selected" : ""}>Qarzdor</option>
              <option value="no_debt" ${r.status === "no_debt" ? "selected" : ""}>Qarzi yöq</option>
            </select></td>
            <td><input type="number" class="input input--mini" data-pdebt min="0" value="${esc(r.debt)}" placeholder="0" /></td>
          </tr>`).join("")}</tbody></table>
        </div>
        <div class="grid2" style="margin-top:12px">
          <label class="field"><span>Öquvçi tölov bergan sana</span><input type="date" name="paid_at" value="${esc(initPaidAt)}" /><small>Tölov "berdi" bölsa, sana majburiy</small></label>
          <label class="field"><span>Tölov şakli</span><select name="payment_method">${methodOpts.map((m) => `<option value="${esc(m)}" ${((existing && existing.payment_method) || "Naqd") === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Qaysi oy(lar) uçun qarzdorlik</span><input type="text" name="debt_months" value="${esc(initDebtMonths)}" placeholder="Masalan: Dekabr 2026" /></label>
          <label class="field"><span>Izoh (ixtiyoriy)</span><input type="text" name="note" value="${esc(initNote)}" placeholder="Masalan: 2 ta sababli dars ayirildi" /></label>
        </div>
        <div class="modal__foot" style="flex-wrap:wrap">
          ${(pays || []).length ? `<button type="button" class="btn btn--danger-soft" id="payDelMonth">🗑 Öçiriş</button><button type="button" class="btn btn--ghost" id="payTogCancel" style="margin-right:auto">${isCancelledMonth ? "↩ Faollaştiriş" : "⛔ Bekor qiliş"}</button>` : ""}
          <button type="button" class="btn btn--ghost" data-close>Yopiş</button>
          <button class="btn btn--primary" type="submit">Saqlaş</button>
        </div>
      </form>`, true);

    const form = $("#payForm");
    const trs = $$("[data-prow]", form);
    form.elements.pay_month.addEventListener("change", () => {
      const nm = form.elements.pay_month.value;
      if (!nm || nm === month) return;
      closeModal();
      paymentModal({ group, student, membership, month: nm, onSaved });
    });

    if ($("#payDelMonth")) $("#payDelMonth").onclick = async () => {
      if (!(await confirmDlg(`${student.full_name} ning ${fmtMonth(month)} oyidagi tölov va kvitansiyasi öçiriladi. Boşqa oylar saqlanib qoladi.`))) return;
      await deleteReceipt(student.id, month);
      toast(`${fmtMonth(month)} tölovi öçirildi`);
      closeModal();
      onSaved && onSaved();
    };
    if ($("#payTogCancel")) $("#payTogCancel").onclick = async () => {
      const nextC = !isCancelledMonth;
      if (!(await confirmDlg(nextC ? `${fmtMonth(month)} tölovi/kvitansiyasi bekor qilinsinmi?` : `${fmtMonth(month)} tölovi qayta faollaştirilsinmi?`, nextC ? "Ha, bekor qiliş" : "Ha, faollaştiriş"))) return;
      busy(true);
      try {
        await toggleCancelReceipt(student.id, month, nextC);
        toast(nextC ? "Bekor qilindi" : "Qayta faollaştirildi");
        closeModal();
        onSaved && onSaved();
      } catch (_) {} finally { busy(false); }
    };

    const syncDebt = (tr) => {
      const status = $("[data-pstatus]", tr).value;
      const exp = Math.max(0, Number($("[data-pexp]", tr).value || 0));
      const paid = Math.max(0, Number($("[data-ppaid]", tr).value || 0));
      const debtInput = $("[data-pdebt]", tr);
      const settled = status === "paid" || status === "no_debt";
      if (settled) {
        debtInput.value = 0;
        debtInput.disabled = true;
      } else {
        debtInput.disabled = false;
        debtInput.value = Math.max(0, exp - paid);
      }
    };
    const syncRow = (tr) => {
      const on = $("[data-psel]", tr).checked;
      tr.classList.toggle("is-off", !on);
      $$("input, select", tr).forEach((el) => { if (!el.matches("[data-psel]")) el.disabled = !on; });
      if (on) syncDebt(tr);
      const all = trs.length && trs.every((x) => $("[data-psel]", x).checked);
      const head = $("#payAllHead"), allBox = $("#payAll");
      if (head) head.checked = all;
      if (allBox) allBox.checked = all;
      const n = trs.filter((x) => $("[data-psel]", x).checked).length;
      $("#paySelCount").textContent = `${n} / ${trs.length} fan tanlandi`;
    };

    trs.forEach((tr) => {
      const sel = $("[data-psel]", tr);
      sel.addEventListener("change", () => syncRow(tr));
      $("[data-pexp]", tr).addEventListener("input", () => syncDebt(tr));
      $("[data-ppaid]", tr).addEventListener("input", () => syncDebt(tr));
      $("[data-pstatus]", tr).addEventListener("change", () => {
        const st = $("[data-pstatus]", tr).value;
        const paidEl = $("[data-ppaid]", tr);
        if ((st === "paid" || st === "no_debt") && Number(paidEl.value || 0) <= 0) {
          paidEl.value = $("[data-pexp]", tr).value || "";
        }
        syncDebt(tr);
      });
      syncRow(tr);
    });
    const setAll = (on) => {
      trs.forEach((tr) => {
        $("[data-psel]", tr).checked = on;
        if (!on) {
          const debt = $("[data-pdebt]", tr);
          if (debt) debt.disabled = true;
        }
        syncRow(tr);
      });
    };
    $("#payAll").addEventListener("change", (e) => setAll(e.target.checked));
    $("#payAllHead").addEventListener("change", (e) => setAll(e.target.checked));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const E = form.elements;
      const selected = trs.filter((tr) => $("[data-psel]", tr).checked);
      if (!selected.length) { toast("Kamida bitta fanni tanlang", true); return; }
      const payMonth = E.pay_month.value || month;
      if (!/^\d{4}-\d{2}$/.test(payMonth)) { toast("Tölov qaysi oy uçun ekanini tanlang", true); E.pay_month.focus(); return; }
      const paidAt = E.paid_at.value || null;
      const method = E.payment_method.value || "Naqd";
      const debtMonths = E.debt_months.value.trim() || null;
      const noteVal = E.note.value.trim() || null;
      const plans = selected.map((tr) => {
        const p = rows[+tr.dataset.prow];
        const status = $("[data-pstatus]", tr).value;
        const expected = Math.max(0, Number($("[data-pexp]", tr).value || 0));
        const paid = Math.max(0, Number($("[data-ppaid]", tr).value || 0));
        const settled = status === "paid" || status === "no_debt";
        const debt = settled ? 0 : Math.max(0, Number($("[data-pdebt]", tr).value || 0));
        return { tr, p, status, expected, paid, debt, hasDisc: $("[data-pdisc]", tr).checked };
      });
      const anyPaid = plans.some((x) => x.paid > 0 || x.status === "paid" || x.status === "no_debt");
      if (anyPaid && !paidAt) { toast("Öquvçi tölov bergan sanani belgilang", true); E.paid_at.focus(); return; }
      const badDebt = plans.find((x) => x.status === "debtor" && x.debt <= 0 && !debtMonths);
      if (badDebt) { toast("Qarzdor fan uçun qarz summasi yoki qarzdor oyni kiriting", true); $("[data-pdebt]", badDebt.tr).focus(); return; }

      const btn = $("button[type=submit]", form);
      btn.disabled = true;
      try {
        for (const x of plans) {
          await q(sb.from("group_students").update({
            has_discount: x.hasDisc,
            custom_fee: x.hasDisc ? x.expected : null,
          }).eq("group_id", x.p.group.id).eq("student_id", student.id));

          const payload = {
            group_id: x.p.group.id,
            student_id: student.id,
            month: payMonth,
            expected_amount: x.expected,
            has_discount: x.hasDisc,
            paid_amount: x.paid,
            status: x.status,
            debt_amount: x.debt,
            debt_months: (x.status === "paid" || x.status === "no_debt") ? null : debtMonths,
            paid_at: paidAt,
            entered_at: (x.p.payment && x.p.payment.entered_at) || today(),
            note: noteVal,
            payment_method: method,
            cancelled: false,
            cancelled_at: null,
            cancel_reason: null,
            updated_at: new Date().toISOString(),
          };
          let res = await sb.from("payments").upsert(payload, { onConflict: "group_id,student_id,month" });
          if (res.error && /cancelled|cancel_reason|cancelled_at/i.test(res.error.message || "")) {
            const { cancelled, cancelled_at, cancel_reason, ...rest } = payload;
            res = await sb.from("payments").upsert(rest, { onConflict: "group_id,student_id,month" });
          }
          if (res.error && /payment_method/i.test(res.error.message || "")) {
            const { payment_method, cancelled, cancelled_at, cancel_reason, ...rest } = payload;
            res = await sb.from("payments").upsert(rest, { onConflict: "group_id,student_id,month" });
          }
          if (res.error) throw res.error;
        }
        toast(`${plans.length} ta fan böyiça ${fmtMonth(payMonth)} tölovi saqlandi`);
        state.payMonth = payMonth;
        closeModal();
        updateDebtorsCount();
        onSaved && onSaved();
        if (anyPaid) setTimeout(() => openReceipt(student.id, payMonth), 320);
      } catch (err) {
        toast(errText(err), true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function debtorDetailModal(item, allStudentPayments, onEdit) {
    const history = (allStudentPayments || []).filter((p) => p.student_id === item.student.id && (!item.group || p.group_id === item.group.id))
      .sort((a, b) => String(b.month).localeCompare(String(a.month)));
    openModal(`<h3>${esc(item.student.full_name)} — Tölov va qarzdorlik</h3>
      <div class="detail-grid">
        <div class="detail-box"><small>Öquvçi kodi</small><b class="mono">${esc(item.student.code || "—")}</b></div>
        <div class="detail-box"><small>Telefon</small><b>${item.student.phone ? esc(item.student.phone) : "—"}</b></div>
        <div class="detail-box"><small>Guruh / Fan</small><b>${esc(item.group ? item.group.name : "—")} · ${esc(item.course && item.course.title ? item.course.title : "—")}</b></div>
        <div class="detail-box"><small>Belgilangan summa</small><b>${num(item.expected)} söm ${item.hasDiscount ? "(Çegirmali)" : "(Standart)"}</b></div>
        <div class="detail-box ${item.hasDebt ? "is-danger" : "is-ok"}"><small>Qarzdorlik summasi</small><b>${item.hasDebt ? num(item.debt) + " söm" : "Qarzi yöq"}</b></div>
        <div class="detail-box ${item.hasDebt ? "is-danger" : ""}"><small>Qarzdor oylar</small><b>${esc(item.debtMonths || (item.status === "unmarked" ? fmtMonth(item.month) + " (belgilanmagan)" : "—"))}</b></div>
        <div class="detail-box"><small>Öquvçi tölov bergan sana</small><b>${item.paidAt ? fmtDateDMY(item.paidAt) : "—"}</b></div>
        <div class="detail-box"><small>Bazaga kiritilgan sana</small><b>${item.enteredAt ? fmtDateDMY(item.enteredAt) : "—"}</b></div>
      </div>
      ${item.note ? `<div class="pay-box"><b>Izoh:</b> ${esc(item.note)}</div>` : ""}
      <h4 style="margin:14px 0 10px;font-size:15px">Barça oylar böyiça tölovlar tarixi</h4>
      <div class="table-wrap" style="max-height:40vh;overflow-y:auto">
        <table><thead><tr><th>Oy</th><th>Belgilangan</th><th>Tölangan</th><th>Holat</th><th>Qarz</th><th>Tölov sanasi</th><th>Kiritilgan sana</th></tr></thead>
        <tbody>${history.length ? history.map((h) => {
          const stKey = h.cancelled ? "cancelled" : h.status;
          const settled = h.cancelled || h.status === "paid" || h.status === "no_debt";
          const dVal = settled ? 0 : Number(h.debt_amount || 0);
          return `<tr style="${h.cancelled ? "opacity:.65" : ""}">
            <td><b>${esc(fmtMonth(h.month))}</b></td>
            <td>${num(h.expected_amount)} söm</td>
            <td><b>${h.cancelled ? "0" : num(h.paid_amount)} söm</b></td>
            <td><span class="pill ${PSTATUS[stKey][1]}">${PSTATUS[stKey][0]}</span></td>
            <td>${dVal > 0 ? `<b style="color:#b84343">${num(dVal)} söm</b>${h.debt_months ? `<span class="sub">${esc(h.debt_months)}</span>` : ""}` : "—"}</td>
            <td>${h.paid_at ? fmtDateDMY(h.paid_at) : "—"}</td>
            <td>${h.entered_at ? fmtDateDMY(h.entered_at) : "—"}</td>
          </tr>`;
        }).join("") : `<tr><td colspan="7"><div class="empty" style="padding:20px">Hali tölov yozuvlari kiritilmagan</div></td></tr>`}</tbody></table>
      </div>
      <div class="modal__foot">
        <button class="btn btn--ghost" data-close>Yopiş</button>
        <button class="btn btn--primary" id="dmEdit">💳 Tölovni kiritiş / tahrirlaş</button>
      </div>`, true);
    $("#dmEdit").onclick = () => { closeModal(); onEdit && onEdit(); };
  }

  async function loadPaymentDataset() {
    if (!state.courses.length) await loadCourses();
    const [groups, memberships, payments] = await Promise.all([
      q(sb.from("groups").select("*").order("start_date", { ascending: false })),
      fetchAll(() => sb.from("group_students").select("*, students(*)")),
      fetchAll(() => sb.from("payments").select("*").order("month", { ascending: false })),
    ]);
    return { groups, memberships, payments };
  }

  /* ================= TÖLOVLAR MENYUSI ================= */
  async function viewPayments() {
    const { groups, memberships, payments } = await loadPaymentDataset();
    const month = state.payMonth || currentMonth();
    const gMap = Object.fromEntries(groups.map((g) => [g.id, g]));
    const payMap = new Map(payments.filter((p) => p.month === month).map((p) => [`${p.group_id}|${p.student_id}`, p]));
    const allItems = memberships.filter((m) => m.students && gMap[m.group_id]).map((m) => {
      const g = gMap[m.group_id];
      return buildPaymentItem({ group: g, student: m.students, membership: m, payment: payMap.get(`${g.id}|${m.student_id}`), month });
    }).sort((a, b) => a.student.full_name.localeCompare(b.student.full_name));

    actions(`<input type="month" class="input" id="pMonth" value="${esc(month)}" style="width:auto" /><button class="btn btn--ghost" id="pXlsx">⬇ Excel (.xlsx)</button>`);
    $("#view").innerHTML = `<div class="card">
      <div class="toolbar">
        <input class="input" id="pq" placeholder="🔍 Öquvçi, kod yoki guruh" />
        <select class="input" id="pg"><option value="">Barça guruhlar</option>${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select>
        <select class="input" id="pc"><option value="">Barça fanlar</option>${state.courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</select>
        <select class="input" id="ps">
          <option value="">Barça holatlar</option>
          <option value="unmarked">Belgilanmagan</option>
          <option value="paid">Töliq töladi (berdi)</option>
          <option value="unpaid">Tölamadi (bermadi)</option>
          <option value="debtor">Qarzdor</option>
          <option value="no_debt">Qarzi yöq</option>
          <option value="cancelled">Bekor qilingan</option>
        </select>
        <span class="muted" id="pCount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Öquvçi</th><th>Guruh / Fan</th><th>Belgilangan summa</th><th>Tölangan</th><th>Holat</th><th>Qarz</th><th>Tölov sanasi</th><th>Kiritilgan sana</th><th></th></tr></thead><tbody id="ptb"></tbody></table></div>
    </div>`;

    let shown = [];
    const draw = () => {
      const qv = $("#pq").value.trim().toLowerCase(), gv = $("#pg").value, cv = $("#pc").value, sv = $("#ps").value;
      shown = allItems.filter((it) => (!gv || it.group.id === gv) && (!cv || it.group.course_id === cv) && (!sv || it.status === sv) && (!qv || `${it.student.full_name} ${it.student.code} ${it.group.name}`.toLowerCase().includes(qv)));
      $("#pCount").textContent = `${shown.length} ta`;
      $("#ptb").innerHTML = shown.length ? shown.map((it, idx) => `<tr class="${it.hasDebt ? "debt-row" : ""}" style="${it.cancelled ? "opacity:.65" : ""}">
        <td><b>${esc(it.student.full_name)}</b><span class="sub mono">${esc(it.student.code || "")}</span></td>
        <td><a class="link" href="#group/${it.group.id}">${esc(it.group.name)}</a><span class="sub">${esc(it.course && it.course.title ? it.course.title : "—")}</span></td>
        <td><b>${num(it.expected)} söm</b><span class="sub">${it.hasDiscount ? '<span class="pill pill--discount" style="padding:2px 7px;font-size:11px">Çegirmali</span>' : "Oddiy (standart)"}</span></td>
        <td><b>${it.payment ? (it.cancelled ? `<span class="muted" style="text-decoration:line-through">${num(it.rawPaid)} söm</span>` : num(it.paid) + " söm") : "—"}</b></td>
        <td><span class="pill ${PSTATUS[it.status][1]}">${PSTATUS[it.status][0]}</span></td>
        <td>${it.hasDebt ? `<b style="color:#b84343">${num(it.debt)} söm</b>${it.debtMonths ? `<span class="sub">${esc(it.debtMonths)}</span>` : ""}` : '<span class="muted">—</span>'}</td>
        <td style="white-space:nowrap">${it.paidAt ? fmtDateDMY(it.paidAt) : '<span class="muted">—</span>'}</td>
        <td style="white-space:nowrap">${it.enteredAt ? fmtDateDMY(it.enteredAt) : '<span class="muted">—</span>'}</td>
        <td><div class="actions"><button class="icon-btn" data-pdet="${idx}" title="Batafsil">👁</button><button class="btn btn--primary btn--sm" data-pedit="${idx}">${it.payment ? "✏️" : "+ Tölov"}</button>${it.payment ? `<button class="icon-btn del" data-pdel="${idx}" title="Tölov yozuvini öçiriş">🗑</button>` : ""}</div></td>
      </tr>`).join("") : `<tr><td colspan="9"><div class="empty"><b>Yozuvlar topilmadi</b>Guruhlarga öquvçi biriktirilgaç tölovlar şu yerda körinadi.</div></td></tr>`;
    };
    draw();
    $("#pMonth").onchange = (e) => { if (e.target.value) { state.payMonth = e.target.value; viewPayments(); } };
    ["#pq", "#pg", "#pc", "#ps"].forEach((s) => $(s).addEventListener("input", draw));
    $("#pXlsx").onclick = () => exportPaymentsXLSX(`tolovlar-${month}.xlsx`, shown);
    $("#ptb").onclick = async (e) => {
      const ed = e.target.closest("[data-pedit]"), dt = e.target.closest("[data-pdet]"), dl = e.target.closest("[data-pdel]");
      if (ed) {
        const it = shown[+ed.dataset.pedit];
        if (it) paymentModal({ group: it.group, student: it.student, membership: it.membership, month, existingPayment: it.payment, onSaved: viewPayments });
      }
      if (dt) {
        const it = shown[+dt.dataset.pdet];
        if (it) debtorDetailModal(it, payments, () => paymentModal({ group: it.group, student: it.student, membership: it.membership, month, existingPayment: it.payment, onSaved: viewPayments }));
      }
      if (dl) {
        const it = shown[+dl.dataset.pdel];
        if (!it || !it.payment) return;
        if (!(await confirmDlg(`${it.student.full_name} ning "${it.group.name}" guruhi böyiça ${fmtMonth(month)} tölov yozuvi öçiriladi.`))) return;
        await q(sb.from("payments").delete().eq("id", it.payment.id));
        updateDebtorsCount();
        toast("Tölov yozuvi öçirildi");
        viewPayments();
      }
    };
  }

  /* ================= QARZDORLAR MENYUSI ================= */
  async function viewDebtors() {
    const { groups, memberships, payments } = await loadPaymentDataset();
    const month = state.debtMonth || currentMonth();
    const gMap = Object.fromEntries(groups.map((g) => [g.id, g]));
    const mMap = new Map(memberships.map((m) => [`${m.group_id}|${m.student_id}`, m]));
    const payByMonth = new Map(payments.filter((p) => p.month === month).map((p) => [`${p.group_id}|${p.student_id}`, p]));

    const activeDebtorItems = [];
    const debtorKeys = new Set();
    for (const p of payments) {
      if (p.cancelled) continue;
      const settled = p.status === "paid" || p.status === "no_debt";
      const isDebtor = !settled && (p.status === "debtor" || Number(p.debt_amount || 0) > 0 || Boolean(String(p.debt_months || "").trim()));
      if (!isDebtor) continue;
      const g = gMap[p.group_id], m = mMap.get(`${p.group_id}|${p.student_id}`);
      if (!g || !m || !m.students) continue;
      activeDebtorItems.push(buildPaymentItem({ group: g, student: m.students, membership: m, payment: p, month: p.month }));
      if (p.month === month) debtorKeys.add(`${p.group_id}|${p.student_id}`);
    }

    const currentMonthItems = [];
    for (const m of memberships) {
      const g = gMap[m.group_id];
      if (!g || !m.students) continue;
      const key = `${g.id}|${m.student_id}`;
      const p = payByMonth.get(key);
      const it = buildPaymentItem({ group: g, student: m.students, membership: m, payment: p, month });
      if (!debtorKeys.has(key)) currentMonthItems.push(it);
    }

    const totalDebtSum = activeDebtorItems.reduce((a, b) => a + b.debt, 0);
    const unmarkedCount = currentMonthItems.filter((x) => x.status === "unmarked").length;
    const unpaidCount = currentMonthItems.filter((x) => x.status === "unpaid").length;

    actions(`<input type="month" class="input" id="dMonth" value="${esc(month)}" style="width:auto" /><button class="btn btn--ghost" id="dXlsx">⬇ Excel (.xlsx)</button>`);
    $("#view").innerHTML = `
      <div class="fin-kpis" style="grid-template-columns:repeat(3,1fr)">
        <div class="kpi" style="--k:var(--red-soft)"><small>Jami qarzdorlar (barça oylar)</small><b style="color:#b84343">${activeDebtorItems.length} ta</b><em class="down">Jami qarz: ${num(totalDebtSum)} söm</em></div>
        <div class="kpi" style="--k:var(--amber-soft)"><small>${esc(fmtMonth(month))} — belgilanmaganlar</small><b>${unmarkedCount} ta</b><em class="flat">Tölov holati kutilmoqda</em></div>
        <div class="kpi" style="--k:var(--sky-soft)"><small>${esc(fmtMonth(month))} — tölamaganlar</small><b>${unpaidCount} ta</b><em class="flat">Tölamadi (bermadi)</em></div>
      </div>
      <div class="card">
        <div class="toolbar">
          <input class="input" id="dq" placeholder="🔍 Öquvçi, kod, guruh yoki oy" />
          <select class="input" id="dm">
            <option value="need_action">Qarzdor va belgilanmaganlar</option>
            <option value="debtors">Faqat aniq qarzdorlar</option>
            <option value="unmarked">Belgilanmaganlar (${esc(fmtMonth(month))})</option>
            <option value="unpaid">Tölamaganlar (${esc(fmtMonth(month))})</option>
            <option value="all">Barça guruh va öquvçilar</option>
          </select>
          <select class="input" id="dg"><option value="">Barça guruhlar</option>${groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select>
          <select class="input" id="dc"><option value="">Barça fanlar</option>${state.courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</select>
          <span class="muted" id="dCount" style="margin-left:auto;font-size:13px;font-weight:700"></span>
        </div>
        <p class="muted" style="font-size:12.5px;margin:-6px 0 12px">Batafsil ma'lumot (tölov sanasi, bazaga kiritilgan sana va tarix) uçun qator ustiga bosing.</p>
        <div class="table-wrap"><table><thead><tr><th>Öquvçi</th><th>Fan / Kurs · Guruh</th><th>Holat</th><th>Qarz summasi</th><th>Qarzdor oylar</th><th></th></tr></thead><tbody id="dtb"></tbody></table></div>
      </div>`;

    let shown = [];
    const draw = () => {
      const qv = $("#dq").value.trim().toLowerCase(), mode = $("#dm").value, gv = $("#dg").value, cv = $("#dc").value;
      let base = [];
      if (mode === "debtors") base = activeDebtorItems;
      else if (mode === "unmarked") base = currentMonthItems.filter((x) => x.status === "unmarked");
      else if (mode === "unpaid") base = currentMonthItems.filter((x) => x.status === "unpaid");
      else if (mode === "all") base = [...activeDebtorItems, ...currentMonthItems];
      else base = [...activeDebtorItems, ...currentMonthItems.filter((x) => x.status === "unmarked" || x.status === "unpaid")];

      shown = base.filter((it) => (!gv || it.group.id === gv) && (!cv || it.group.course_id === cv) && (!qv || `${it.student.full_name} ${it.student.code} ${it.group.name} ${it.course && it.course.title || ""} ${it.debtMonths} ${fmtMonth(it.month)}`.toLowerCase().includes(qv)));
      $("#dCount").textContent = `${shown.length} ta`;
      $("#dtb").innerHTML = shown.length ? shown.map((it, idx) => `<tr class="${it.hasDebt ? "debt-row" : ""}" data-drow="${idx}" style="cursor:pointer">
        <td><b>${esc(it.student.full_name)}</b><span class="sub mono">${esc(it.student.code || "")}</span></td>
        <td><b>${esc(it.course && it.course.title ? it.course.title : "—")}</b><span class="sub">${esc(it.group.name)}</span></td>
        <td><span class="pill ${PSTATUS[it.status][1]}">${PSTATUS[it.status][0]}</span></td>
        <td>${it.hasDebt ? `<b style="color:#b84343">${num(it.debt)} söm</b>` : '<span class="muted">—</span>'}</td>
        <td>${it.debtMonths ? `<b>${esc(it.debtMonths)}</b>` : `<span class="muted">${esc(fmtMonth(it.month))}</span>`}</td>
        <td><div class="actions"><button class="btn btn--primary btn--sm" data-dedit="${idx}">${it.payment ? "✏️ Tölov" : "+ Belgilaş"}</button></div></td>
      </tr>`).join("") : `<tr><td colspan="6"><div class="empty"><b>Röyxat böş</b>Tanlangan filtr böyiça qarzdor yoki belgilanmagan öquvçilar yöq.</div></td></tr>`;
    };
    draw();
    $("#dMonth").onchange = (e) => { if (e.target.value) { state.debtMonth = e.target.value; viewDebtors(); } };
    ["#dq", "#dm", "#dg", "#dc"].forEach((s) => $(s).addEventListener("input", draw));
    $("#dXlsx").onclick = () => exportPaymentsXLSX(`qarzdorlar-${month}.xlsx`, shown);
    $("#dtb").onclick = (e) => {
      const ed = e.target.closest("[data-dedit]");
      if (ed) {
        const it = shown[+ed.dataset.dedit];
        if (it) paymentModal({ group: it.group, student: it.student, membership: it.membership, month: it.month, existingPayment: it.payment, onSaved: viewDebtors });
        return;
      }
      const row = e.target.closest("[data-drow]");
      if (row) {
        const it = shown[+row.dataset.drow];
        if (it) debtorDetailModal(it, payments, () => paymentModal({ group: it.group, student: it.student, membership: it.membership, month: it.month, existingPayment: it.payment, onSaved: viewDebtors }));
      }
    };
  }

  /* ================= MOLIYAVIY HISOBOT ================= */
  async function viewFinance() {
    const { groups, memberships, payments } = await loadPaymentDataset();
    const activePayments = payments.filter((p) => !p.cancelled);
    const month = state.finMonth || currentMonth();
    const year = month.slice(0, 4);
    const janMonth = `${year}-01`;
    const gMap = Object.fromEntries(groups.map((g) => [g.id, g]));
    const sMap = Object.fromEntries(memberships.filter((m) => m.students).map((m) => [m.student_id, m.students]));

    const debtOf = (p) => (p.status === "paid" || p.status === "no_debt") ? 0 : Number(p.debt_amount || 0);
    const monthRows = activePayments.filter((p) => p.month === month);
    const cancelledMonthCount = payments.filter((p) => p.month === month && p.cancelled).length;
    const ytdRows = activePayments.filter((p) => p.month >= janMonth && p.month <= month);

    const mIncome = monthRows.reduce((a, p) => a + Number(p.paid_amount || 0), 0);
    const mDebt = monthRows.reduce((a, p) => a + debtOf(p), 0);
    const yIncome = ytdRows.reduce((a, p) => a + Number(p.paid_amount || 0), 0);
    const yDebt = ytdRows.reduce((a, p) => a + debtOf(p), 0);

    const endM = Number(month.slice(5, 7));
    const monthlySummary = [];
    for (let i = 1; i <= endM; i++) {
      const ym = `${year}-${String(i).padStart(2, "0")}`;
      const list = ytdRows.filter((p) => p.month === ym);
      monthlySummary.push({
        ym,
        label: fmtMonth(ym),
        income: list.reduce((a, p) => a + Number(p.paid_amount || 0), 0),
        debt: list.reduce((a, p) => a + debtOf(p), 0),
        count: list.length,
        debtors: list.filter((p) => debtOf(p) > 0 || p.status === "debtor").length,
      });
    }

    const byGroup = new Map();
    for (const p of monthRows) {
      const g = gMap[p.group_id];
      const key = p.group_id || "other";
      if (!byGroup.has(key)) byGroup.set(key, { name: g ? g.name : "Noma'lum guruh", course: g ? courseName(g.course_id) : "—", income: 0, debt: 0, count: 0 });
      const row = byGroup.get(key);
      row.income += Number(p.paid_amount || 0);
      row.debt += debtOf(p);
      row.count += 1;
    }

    actions(`<input type="month" class="input" id="fMonth" value="${esc(month)}" style="width:auto" /><button class="btn btn--primary" id="fXlsx">⬇ Excel (.xlsx)</button>`);
    $("#view").innerHTML = `
      <div class="fin-kpis">
        <div class="kpi" style="--k:var(--em-soft)"><small>${esc(fmtMonth(month))} — Jami tuşum</small><b style="color:var(--em-dark)">${num(mIncome)} söm</b><em class="flat">${monthRows.length} ta faol yozuv${cancelledMonthCount ? ` (${cancelledMonthCount} bekor qilingan)` : ""}</em></div>
        <div class="kpi" style="--k:var(--red-soft)"><small>${esc(fmtMonth(month))} — Jami qarz</small><b style="color:#b84343">${num(mDebt)} söm</b><em class="flat">Berilmagan (qarzdor) summa</em></div>
        <div class="kpi" style="--k:var(--sky-soft)"><small>${esc(year)}-yil boşidan (${esc(fmtMonth(janMonth))} — ${esc(fmtMonth(month))}) jami tuşum</small><b style="color:#1b6ca8">${num(yIncome)} söm</b><em class="up">${ytdRows.length} ta faol yozuv</em></div>
        <div class="kpi" style="--k:var(--amber-soft)"><small>${esc(year)}-yil boşidan şu oygaça jami qarz</small><b style="color:#9a5b0c">${num(yDebt)} söm</b><em class="flat">Davr böyiça jami qarz</em></div>
      </div>
      <div class="split">
        <div class="card">
          <div class="card__head"><h3>${esc(year)}-yil oylari kesimida (Yanvar — ${esc(fmtMonth(month))})</h3></div>
          <div class="table-wrap"><table><thead><tr><th>Oy</th><th class="num">Jami tuşum</th><th class="num">Jami qarz</th><th class="num">Yozuvlar</th></tr></thead>
          <tbody>${monthlySummary.map((m) => `<tr style="${m.ym === month ? "background:var(--em-soft)" : ""}">
            <td><b>${esc(m.label)}</b></td>
            <td class="num"><b style="color:var(--em-dark)">${num(m.income)} söm</b></td>
            <td class="num">${m.debt ? `<b style="color:#b84343">${num(m.debt)} söm</b>` : "0 söm"}</td>
            <td class="num">${m.count}</td>
          </tr>`).join("")}
          <tr style="border-top:2px solid var(--line);font-weight:800">
            <td>JAMI (Yil boşidan)</td>
            <td class="num" style="color:var(--em-dark)">${num(yIncome)} söm</td>
            <td class="num" style="color:#b84343">${num(yDebt)} söm</td>
            <td class="num">${ytdRows.length}</td>
          </tr></tbody></table></div>
        </div>
        <div class="card">
          <div class="card__head"><h3>${esc(fmtMonth(month))} — Guruhlar kesimida</h3></div>
          <div class="table-wrap"><table><thead><tr><th>Guruh / Fan</th><th class="num">Tuşum</th><th class="num">Qarz</th><th class="num">Yozuvlar</th></tr></thead>
          <tbody>${byGroup.size ? [...byGroup.values()].map((r) => `<tr>
            <td><b>${esc(r.name)}</b><span class="sub">${esc(r.course)}</span></td>
            <td class="num"><b style="color:var(--em-dark)">${num(r.income)} söm</b></td>
            <td class="num">${r.debt ? `<b style="color:#b84343">${num(r.debt)} söm</b>` : "0 söm"}</td>
            <td class="num">${r.count}</td>
          </tr>`).join("") : `<tr><td colspan="4"><div class="empty">Bu oy uçun tölovlar kiritilmagan</div></td></tr>`}</tbody></table></div>
        </div>
      </div>`;

    $("#fMonth").onchange = (e) => { if (e.target.value) { state.finMonth = e.target.value; viewFinance(); } };
    $("#fXlsx").onclick = () => {
      const summarySheet = {
        name: "Umumiy hisobot",
        rows: [
          ["Körsatkiç", "Summa (söm)", "Izoh"],
          [`${fmtMonth(month)} — Jami tuşum`, mIncome, `${monthRows.length} ta yozuv`],
          [`${fmtMonth(month)} — Jami qarz`, mDebt, "Tanlangan oy böyiça qarz"],
          [`Yil boşidan (${fmtMonth(janMonth)} — ${fmtMonth(month)}) jami tuşum`, yIncome, `${ytdRows.length} ta yozuv`],
          [`Yil boşidan (${fmtMonth(janMonth)} — ${fmtMonth(month)}) jami qarz`, yDebt, "Davr böyiça jami qarz"],
        ],
      };
      const monthsSheet = {
        name: "Oylar kesimida",
        rows: [
          ["Oy", "Jami tuşum (söm)", "Jami qarz (söm)", "Yozuvlar soni", "Qarzdorlar soni"],
          ...monthlySummary.map((m) => [m.label, m.income, m.debt, m.count, m.debtors]),
          ["JAMI (Yil boşidan)", yIncome, yDebt, ytdRows.length, ""],
        ],
      };
      const detailSheet = {
        name: "Tanlangan oy tölovlari",
        rows: [
          ["Öquvçi", "Guruh", "Fan", "Belgilangan summa", "Çegirma holati", "Tölangan summa", "Holat", "Qarz summasi", "Qarzdor oylar", "Tölov berilgan sana", "Bazaga kiritilgan sana"],
          ...monthRows.map((p) => {
            const g = gMap[p.group_id];
            const st = sMap[p.student_id];
            return [
              st ? `${st.full_name} (${st.code})` : p.student_id,
              g ? g.name : "—",
              g ? courseName(g.course_id) : "—",
              Number(p.expected_amount || 0),
              p.has_discount ? "Çegirmali" : "Oddiy",
              Number(p.paid_amount || 0),
              (PSTATUS[p.status] && PSTATUS[p.status][0]) || p.status,
              debtOf(p),
              p.debt_months || "—",
              p.paid_at ? fmtDateDMY(p.paid_at) : "—",
              p.entered_at ? fmtDateDMY(p.entered_at) : "—",
            ];
          }),
        ],
      };
      downloadXLSX(`moliyaviy-hisobot-${month}.xlsx`, [summarySheet, monthsSheet, detailSheet]);
    };
  }

  /* ================= USTOZLAR KABINETI (LOGIN VA PAROLLAR) ================= */
  async function viewTeacherAccounts() {
    await Promise.all([loadCourses(), loadTeachers()]);
    let accounts = [];
    try {
      accounts = await q(sb.rpc("admin_list_teacher_accounts"));
    } catch (err) {
      $("#view").innerHTML = `<div class="card empty"><b>Ustozlar kabineti jadvallari topilmadi</b><p style="margin-top:6px">${esc(errText(err))}</p></div>`;
      return;
    }
    const groups = await q(sb.from("groups").select("id,name,teacher_id,status"));
    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const accs = accounts || [];

    // Har bir ustoz — bitta qator. Ustoz bir nechta fanda o'qisa ham fanlari
    // shu qator ichida ko'rsatiladi; loginlar esa o'zining noyob ID si bilan boshqariladi.
    const rows = [];
    const used = new Set();
    const accsFor = (t) => {
      const ids = teacherIds(t);
      return accs.filter((a) => ids.has(a.teacher_ref) || norm(a.teacher_name) === norm(t.name));
    };
    for (const t of (state.teachers || [])) {
      const key = norm(t.name) || t.id;
      if (used.has(key)) continue;
      used.add(key);
      const ids = teacherIds(t);
      rows.push({
        key,
        teacher: t,
        subjects: teacherSubjects(t),
        accs: accsFor(t),
        gCount: groups.filter((g) => ids.has(g.teacher_id)).length,
        deleted: false,
      });
    }
    // Ustozlar jadvalida topilmagan (o'chirilgan) kabinet loginlari ham ko'rinadi.
    for (const a of accs) {
      if (rows.some((r) => r.accs.some((x) => x.id === a.id))) continue;
      const key = norm(a.teacher_name) || a.teacher_ref;
      let row = rows.find((r) => r.deleted && r.key === key);
      if (!row) {
        row = {
          key,
          teacher: { id: a.teacher_ref, name: a.teacher_name, course_id: a.course_id, attendance_code: a.att_code, _deleted: true },
          subjects: [courseName(a.course_id)].filter((x) => x && x !== "—"),
          accs: [],
          gCount: groups.filter((g) => g.teacher_id === a.teacher_ref).length,
          deleted: true,
        };
        rows.push(row);
      }
      row.accs.push(a);
      const sub = courseName(a.course_id);
      if (sub && sub !== "—" && !row.subjects.includes(sub)) row.subjects.push(sub);
    }

    const rowState = (r) => {
      if (r.deleted) return "deleted";
      if (!r.accs.length) return "none";
      return r.accs.some((a) => a.active) ? "active" : "blocked";
    };
    const statePill = (st) => st === "active"
      ? `<span class="pill pill--done">Faol</span>`
      : st === "blocked"
        ? `<span class="pill pill--rejected">Bloklangan</span>`
        : st === "deleted"
          ? `<span class="pill pill--rejected">Öçirilgan</span>`
          : `<span class="pill pill--unmarked">Login yaratilmagan</span>`;
    const countBy = (st) => rows.filter((r) => rowState(r) === st).length;
    const noAccCount = countBy("none");
    actions(`
      ${noAccCount ? `<button class="btn btn--ghost" id="seedAccs">🔄 Barçasiga login yaratiş (${noAccCount})</button>` : ""}
      <button class="btn btn--ghost" id="addSubjectBtn">+ Yangi fan</button>
      <button class="btn btn--primary" id="addTeacherAcc">+ Yangi ustoz va login</button>
    `);

    $("#view").innerHTML = `
      <div class="tplhint">👩‍🏫 Ustozlar uçun alohida kiriş oynasi: <a class="link" href="../teacher/" target="_blank" rel="noopener"><b>../teacher/</b> ↗</a> — Har bir ustoz öz login/paroli bilan kirib faqat öz guruhidagi öquvçilar davomatini belgilay oladi. Bitta ustoz bir neçta fanda öqitsa ham röyxatda bir marta körinadi.</div>
      <div class="card">
        <div class="toolbar">
          <input class="input" id="taq" placeholder="🔍 Ustoz ismi, login yoki fan" />
          <select class="input" id="tas">
            <option value="">Barça holatlar (${rows.length})</option>
            <option value="active">Faol (${countBy("active")})</option>
            <option value="blocked">Bloklangan (${countBy("blocked")})</option>
            <option value="none">Login yaratilmagan (${countBy("none")})</option>
            <option value="deleted">Öçirilgan (${countBy("deleted")})</option>
          </select>
          <span class="count-badge" id="taCount"></span>
        </div>
        <div class="table-wrap"><table><thead><tr><th>Ustoz</th><th>Fan / Kurs</th><th>Guruhlar</th><th>Login(lar)</th><th>Kabinet holati</th><th>Oxirgi kiriş</th><th></th></tr></thead><tbody id="tatb"></tbody></table></div>
      </div>`;

    let list = [];
    const draw = () => {
      const qv = $("#taq").value.trim().toLowerCase(), sv = $("#tas").value;
      list = rows.filter((r) => {
        if (sv && rowState(r) !== sv) return false;
        const hay = `${r.teacher.name} ${r.subjects.join(" ")} ${r.accs.map((a) => a.login).join(" ")}`.toLowerCase();
        return !qv || hay.includes(qv);
      });
      $("#taCount").textContent = `${list.length} / ${rows.length} ta ustoz`;
      $("#tatb").innerHTML = list.length ? list.map((r, idx) => {
        const st = rowState(r);
        const subjectPills = r.subjects.length
          ? r.subjects.map((s) => `<span class="pill" style="background:#eef6f1">${esc(s)}</span>`).join(" ")
          : '<span class="muted">—</span>';
        const loginCell = r.accs.length ? r.accs.map((a) => `<div class="acc-line">
            <b class="mono">${esc(a.login)}</b>
            <span class="pill ${a.active ? "pill--done" : "pill--rejected"}">${a.active ? "Faol" : "Bloklangan"}</span>
            <div class="actions">
              <button class="icon-btn" data-taedit="${esc(a.id)}" title="Login / parolni tahrirlaş">🔑</button>
              <button class="icon-btn" data-tatog="${esc(a.id)}" data-act="${a.active ? "0" : "1"}" title="${a.active ? "Bloklaş" : "Faollaştiriş"}">${a.active ? "⛔" : "✅"}</button>
              <button class="icon-btn del" data-tadel="${esc(a.id)}" title="Şu loginni öçiriş">🗑</button>
            </div>
          </div>`).join("") : '<span class="muted">—</span>';
        const last = r.accs.map((a) => a.last_login_at).filter(Boolean).sort().pop();
        return `<tr>
          <td><b>${esc(r.teacher.name)}</b>${r.teacher.role ? `<span class="sub">${esc(r.teacher.role)}</span>` : ""}${r.deleted ? `<span class="sub" style="color:#b84343">Ustoz yozuvi topilmadi</span>` : ""}</td>
          <td>${subjectPills}</td>
          <td><b>${r.gCount}</b> ta guruh</td>
          <td>${loginCell}</td>
          <td>${statePill(st)}</td>
          <td style="white-space:nowrap">${last ? fmtDate(last) : '<span class="muted">—</span>'}</td>
          <td><div class="actions">${r.deleted || r.accs.length ? "" : `<button class="btn btn--ghost btn--sm" data-tanew="${idx}">🔑 Login yaratiş</button>`}</div></td>
        </tr>`;
      }).join("") : `<tr><td colspan="7"><div class="empty"><b>Ustozlar topilmadi</b></div></td></tr>`;
    };
    draw();
    ["#taq", "#tas"].forEach((s) => $(s).addEventListener("input", draw));

    const openAccModal = (row, a = null) => {
      const t = row.teacher;
      const defLogin = a ? a.login : (String(t.name || "ustoz").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "") || "ustoz");
      formModal({
        title: `${t.name} — Kabinet login va paroli`,
        values: { login: defLogin, password: "", active: a ? a.active : true },
        fields: [
          { type: "hint", label: a ? "Parolni özgartiriş uçun yangi parol kiriting. Özgartirmaslik uçun böş qoldiring." : "Yangi ustoz kabineti uçun login va parol belgilang." },
          { group: [{ name: "login", label: "Login", required: true, placeholder: "masalan: azizbek" }, { name: "password", label: a ? "Yangi parol (ixtiyoriy)" : "Parol", required: !a, placeholder: "Kamida 4 ta belgi" }] },
          { name: "active", label: "Kabinet faol (bloklanmagan)", type: "check" },
        ],
        onSave: async (v) => {
          await q(sb.rpc("admin_save_teacher_account", {
            p_teacher_ref: a ? a.teacher_ref : t.id,
            p_teacher_name: t.name,
            p_att_code: (a ? a.att_code : t.attendance_code) || null,
            p_course_id: (a ? a.course_id : t.course_id) || null,
            p_login: v.login,
            p_password: v.password || "",
            p_active: Boolean(v.active),
          }));
          toast("Ustoz kabineti saqlandi");
          viewTeacherAccounts();
        },
      });
    };

    if ($("#seedAccs")) $("#seedAccs").onclick = async () => {
      const n = await q(sb.rpc("admin_seed_teacher_accounts"));
      toast(n ? `${n} ta ustozga login yaratildi (boşlanğiç parol: ustoz123)` : "Yangi login yaratilmadi");
      viewTeacherAccounts();
    };
    $("#addSubjectBtn").onclick = () => formModal({
      title: "Yangi fan (kurs) qöşiş",
      fields: courseFields(true),
      values: { color: "#22c58b", soft: "#e3f7ee", sort: state.courses.length + 1, active: true },
      onSave: async (v) => { await q(sb.from("courses").insert(v)); toast("Yangi fan qöşildi"); viewTeacherAccounts(); },
    });
    $("#addTeacherAcc").onclick = () => formModal({
      title: "Yangi fan / ustoz va kabinet loginini yaratiş",
      values: { active_site: true, active_acc: true, cat: "it" },
      fields: [
        { type: "hint", label: "Mavjud fanni tanlang yoki kelajakda yangi fan qöşiş uçun pastdagi yangi fan nomini kiriting." },
        { group: [{ name: "course_id", label: "Mavjud fan (kurs)", type: "select", options: courseOpts("— yoki yangi fan kiriting —") }, { name: "new_course_title", label: "Yangi fan nomi (ixtiyoriy)", placeholder: "Masalan: Grafik dizayn" }] },
        { group: [{ name: "name", label: "Ustoz ism familiyasi", required: true }, { name: "role", label: "Mutaxassisligi", placeholder: "Masalan: Grafik dizayner" }] },
        { group: [{ name: "login", label: "Kabinet logini", required: true, placeholder: "masalan: jasur.dizayn" }, { name: "password", label: "Parol", required: true, placeholder: "Kamida 4 ta belgi" }] },
        { group: [{ name: "active_site", label: "Saytda ustozlar röyxatida körinsin", type: "check" }, { name: "active_acc", label: "Kabinet darhol faol bölsin", type: "check" }] },
      ],
      onSave: async (v) => {
        let cid = v.course_id || null;
        if (!cid && v.new_course_title) {
          const slugBase = v.new_course_title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || ("fan-" + Date.now().toString(36));
          let slug = slugBase;
          if (state.courses.some((c) => c.id === slug)) slug = slugBase + "-" + Math.random().toString(36).slice(2, 5);
          await q(sb.from("courses").insert({ id: slug, title: v.new_course_title, cat: "it", sort: state.courses.length + 1, active: true }));
          cid = slug;
        }
        const tRow = await q(sb.from("teachers").insert({
          name: v.name,
          role: v.role || null,
          course_id: cid,
          sort: (state.teachers || []).length + 1,
          active: Boolean(v.active_site),
        }).select().single());
        await q(sb.rpc("admin_save_teacher_account", {
          p_teacher_ref: tRow.id,
          p_teacher_name: tRow.name,
          p_att_code: null,
          p_course_id: cid,
          p_login: v.login,
          p_password: v.password,
          p_active: Boolean(v.active_acc),
        }));
        toast("Yangi ustoz va kabinet yaratildi");
        viewTeacherAccounts();
      },
    });

    $("#tatb").onclick = async (e) => {
      const ed = e.target.closest("[data-taedit]");
      if (ed) {
        const a = accs.find((x) => x.id === ed.dataset.taedit);
        const row = a && rows.find((r) => r.accs.some((x) => x.id === a.id));
        if (row) openAccModal(row, a);
        return;
      }
      const nw = e.target.closest("[data-tanew]");
      if (nw) {
        const row = list[+nw.dataset.tanew];
        if (row) openAccModal(row, null);
        return;
      }
      const tg = e.target.closest("[data-tatog]");
      if (tg) {
        const nextActive = tg.dataset.act === "1";
        if (!nextActive && !(await confirmDlg("Ustozning kabinetga kiriş huquqi darhol bloklanadi va barça faol sessiyalari uziladi. Davom etasizmi?", "Ha, bloklaş"))) return;
        await q(sb.rpc("admin_set_teacher_active", { p_id: tg.dataset.tatog, p_active: nextActive }));
        toast(nextActive ? "Kabinet faollaştirildi" : "Ustoz kabineti bloklandi");
        viewTeacherAccounts();
        return;
      }
      const dl = e.target.closest("[data-tadel]");
      if (dl) {
        if (!(await confirmDlg("Faqat şu kabinet logini va paroli öçiriladi. Ustozning boşqa fanlari va loginlari saqlanib qoladi. Davom etasizmi?"))) return;
        await q(sb.rpc("admin_delete_teacher_account", { p_id: dl.dataset.tadel }));
        toast("Kabinet logini öçirildi");
        viewTeacherAccounts();
      }
    };
  }

  // rasm yuklanmasa — yashiramiz
  document.addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.closest(".ent__img, .imgpick__prev")) e.target.remove(); }, true);
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") showLogin(); });
  boot();
})();
