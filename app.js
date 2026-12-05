(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { SITE, COURSES, TEACHERS, ATTENDANCE } = window;
  const NEWS = Array.isArray(window.NEWS) ? window.NEWS : [];
  const courseById = Object.fromEntries(COURSES.map((c) => [c.id, c]));

  /* ---------- matnlar (admin "Saytni tahrirlaş" orqali özgartiriladi) ---------- */
  const TX = window.TEXTS || {};
  const DEF = (window.TEXT_DEFAULTS = window.TEXT_DEFAULTS || {});
  const T = (k, d) => { if (!(k in DEF)) DEF[k] = d; return TX[k] != null && TX[k] !== "" ? TX[k] : d; };
  const tt = (k, d) => `<span data-t="${k}">${esc(T(k, d))}</span>`;
  $$("[data-t]").forEach((el) => { const k = el.dataset.t; if (!(k in DEF)) DEF[k] = el.textContent; if (TX[k] != null && TX[k] !== "") el.textContent = TX[k]; });

  const ICONS = {
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>',
    sigma: '<path d="M18 5H6l6 7-6 7h12"/>',
    hangul: '<path d="M4 6h7M7.5 6v3.5M4.5 13a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 4v16M15 11h4"/>',
    chat: '<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 10h8M8 13h5"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ""}</svg>`;
  const initials = (n) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  /* ---------- site info ---------- */
  $$("[data-site]").forEach((el) => {
    const val = (SITE[el.dataset.site] || "").trim();
    el.textContent = val;
    if (el.dataset.site === "phone2") el.hidden = !val;
  });
  $$("[data-tel]").forEach((el) => {
    const k = el.dataset.tel || "phone";
    const val = (SITE[k] || "").trim();
    el.href = val ? "tel:" + val.replace(/\s/g, "") : "#";
  });
  $$("[data-site-href]").forEach((el) => {
    const k = el.dataset.siteHref;
    const val = (SITE[k] || "").trim();
    el.href = val || "#";
    if (["telegram", "instagram", "youtube", "facebook"].includes(k)) el.hidden = !val;
  });
  const mapHref = () => {
    const u = (SITE.mapUrl || "").trim();
    if (u) return u;
    return "https://maps.google.com/?q=" + encodeURIComponent((SITE.address || "Marğilon").trim());
  };
  $$("[data-map-link]").forEach((el) => { el.href = mapHref(); });
  $("#year").textContent = new Date().getFullYear();
  if (Array.isArray(window.STATS)) {
    $$(".stat").forEach((el, i) => {
      const st = window.STATS[i]; if (!st) { el.remove(); return; }
      $("[data-count]", el).dataset.count = Number(st.value) || 0;
      $("span", el).textContent = st.suffix || "";
      $("p", el).textContent = st.label || "";
    });
  }

  /* ---------- nav ---------- */
  const nav = $("#nav");
  const onScroll = () => nav.classList.toggle("is-scrolled", scrollY > 30);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $("#burger").addEventListener("click", () => nav.classList.toggle("is-open"));
  $$("#navLinks a").forEach((a) => a.addEventListener("click", () => nav.classList.remove("is-open")));
  const sectionObs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      $$("#navLinks a").forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  ["kurslar", "davomat", "ustozlar", "yangiliklar", "faq", "boglanish"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) sectionObs.observe(el);
  });

  /* ---------- courses ---------- */
  // Rasm topilmasa — uni olib taşlaymiz, ostidagi pastel muqova körinadi
  document.addEventListener("error", (e) => {
    if (e.target.tagName === "IMG" && e.target.hasAttribute("data-fallback")) e.target.remove();
  }, true);
  const img = (src, alt) => src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" data-fallback style="position:relative;z-index:1" />` : "";
  const CAT = { it: "IT", lang: "Til kursi", exam: "Imtihonga tayyorlov" };

  const coursesEl = $("#courses");
  const renderCourses = (filter = "all") => {
    coursesEl.innerHTML = COURSES.filter((c) => filter === "all" || c.cat === filter).map((c, i) => `
      <button class="course" style="--c:${c.color}; --soft:${c.soft || "#eef6f1"}; animation-delay:${i * 60}ms" data-course="${c.id}">
        <div class="course__media">
          <div class="cover"><span class="cover__icon">${icon(c.icon)}</span></div>
          ${img(c.image, c.title)}
          <div class="course__badges"><span class="cat">${tt("cat." + c.cat, CAT[c.cat] || "")}</span><span>${esc(c.duration)}</span></div>
        </div>
        <div class="course__body">
          <h3>${esc(c.title)}</h3>
          <span class="course__level">${esc(c.level)}</span>
          <p class="course__desc">${esc(c.desc)}</p>
          <div class="course__tags">${c.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
          <div class="course__foot">
            <div class="course__price"><b>${esc(c.price)} ${tt("course.som", "söm")}</b><small>${tt("course.month", "oyiga")} · ${esc(c.lessons)}</small></div>
            <span class="course__go"><i class="i-arrow"></i></span>
          </div>
        </div>
      </button>`).join("");
  };
  renderCourses();
  $("#courseTabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab"); if (!b) return;
    $$(".tab").forEach((t) => t.classList.toggle("is-active", t === b));
    renderCourses(b.dataset.filter);
  });
  coursesEl.addEventListener("click", (e) => {
    const card = e.target.closest("[data-course]");
    if (card) openEnroll(card.dataset.course);
  });

  /* ---------- news & video ---------- */
  const UZ_M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
  const fmtNewsDate = (d) => {
    if (!d) return "";
    const dt = new Date(String(d).slice(0, 10) + "T00:00:00");
    return isNaN(dt) ? String(d) : `${dt.getDate()}-${UZ_M[dt.getMonth()]} ${dt.getFullYear()}`;
  };
  const embedUrl = (u) => {
    if (!u) return "";
    let m = u.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return `https://www.youtube.com/embed/${m[1]}?rel=0`;
    m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (m) return `https://player.vimeo.com/video/${m[1]}`;
    return "";
  };
  const newsShareUrl = (id) => {
    const u = new URL(location.href);
    u.searchParams.set("news", id);
    u.hash = "yangiliklar";
    return u.href;
  };
  const copyText = async (txt) => {
    try {
      await navigator.clipboard.writeText(txt);
      return true;
    } catch (_) {
      try {
        const ta = document.createElement("textarea");
        ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (__) { return false; }
    }
  };
  const openNewsItem = (n) => {
    if (!n) return;
    const emb = embedUrl(n.video_url);
    let mediaHtml = "";
    if (n.video_url) {
      mediaHtml = emb
        ? `<div class="news-modal__media"><div class="news-modal__embed"><iframe src="${esc(emb)}" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe></div></div>`
        : `<div class="news-modal__media"><video controls autoplay playsinline preload="metadata" ${n.image ? `poster="${esc(n.image)}"` : ""} src="${esc(n.video_url)}"></video></div>`;
    } else if (n.image) {
      mediaHtml = `<div class="news-modal__media"><img src="${esc(n.image)}" alt="${esc(n.title)}" /></div>`;
    }
    const shareUrl = newsShareUrl(n.id);
    const tgShare = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(n.title)}`;
    const fbShare = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
    openModal(`
      <span class="news-card__badge ${n.kind === "announcement" ? "is-ann" : ""}">${n.kind === "announcement" ? tt("news.ann", "E'lon") : tt("news.news", "Yangilik")}</span>
      <span class="muted" style="font-size:13px;margin-left:10px;font-weight:700">${esc(fmtNewsDate(n.published_at))}</span>
      <h3 style="margin-top:12px">${esc(n.title)}</h3>
      ${mediaHtml}
      <div class="news-modal__text">${esc(n.body)}</div>
      <div class="news-modal__share">
        <button type="button" class="btn btn--ghost btn--sm" data-copy-news="${esc(n.id)}">🔗 Havolani nusxalaş</button>
        <a class="btn btn--ghost btn--sm" href="${esc(tgShare)}" target="_blank" rel="noopener">Telegramda ulaşiş ↗</a>
        <a class="btn btn--ghost btn--sm" href="${esc(fbShare)}" target="_blank" rel="noopener">Facebook ↗</a>
        ${navigator.share ? `<button type="button" class="btn btn--primary btn--sm" data-share-news="${esc(n.id)}">↗ Ulaşiş</button>` : ""}
      </div>
    `, Boolean(n.video_url || n.image));
  };

  const newsEl = $("#newsList");
  if (newsEl) {
    const renderNews = (filter = "all") => {
      const list = NEWS.filter((n) => filter === "all" || n.kind === filter);
      if (!list.length) {
        newsEl.innerHTML = `<div class="news-empty">${tt("news.empty", "Hozirça yangilik va e'lonlar yöq.")}</div>`;
        return;
      }
      newsEl.innerHTML = list.map((n, i) => {
        const isAnn = n.kind === "announcement";
        const hasVid = Boolean(n.video_url);
        const emb = embedUrl(n.video_url);
        const media = n.image
          ? `<div class="cover"><span class="cover__icon">${icon("award")}</span></div>${img(n.image, n.title)}`
          : hasVid && !emb
            ? `<video muted preload="metadata" playsinline src="${esc(n.video_url)}"></video>`
            : `<div class="cover"><span class="cover__icon">${icon(isAnn ? "chat" : "globe")}</span></div>`;
        const shareUrl = newsShareUrl(n.id);
        const tgShare = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(n.title)}`;
        return `<article class="news-card" style="animation-delay:${i * 60}ms">
          <div class="news-card__media" style="--c:${isAnn ? "#f59e0b" : "#10b981"};--soft:${isAnn ? "#fff4d6" : "#e3f7ee"}">
            ${media}
            <div class="news-card__badges">
              <span class="news-card__badge ${isAnn ? "is-ann" : ""}">${isAnn ? tt("news.ann", "E'lon") : tt("news.news", "Yangilik")}</span>
              ${hasVid ? `<span class="news-card__badge is-vid">🎬 Video</span>` : ""}
            </div>
            ${hasVid ? `<button class="news-card__play" data-news="${esc(n.id)}" aria-label="Videoni köriş">▶</button>` : ""}
          </div>
          <div class="news-card__body">
            <div class="news-card__date">${esc(fmtNewsDate(n.published_at))}</div>
            <h3>${esc(n.title)}</h3>
            <p class="news-card__desc">${esc(n.body)}</p>
            <div class="news-card__foot">
              <button class="news-card__more" data-news="${esc(n.id)}">${hasVid ? tt("news.watch", "Köriş va öqiş") : tt("news.read", "Batafsil")} <i class="i-arrow"></i></button>
              <div class="news-card__actions">
                <button type="button" class="news-share-btn" data-copy-news="${esc(n.id)}" title="Havolani nusxalaş" aria-label="Havolani nusxalaş">🔗</button>
                <a class="news-share-btn" href="${esc(tgShare)}" target="_blank" rel="noopener" title="Telegram orqali ulaşiş" aria-label="Telegram orqali ulaşiş"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M21.5 4.5 2.8 11.7c-1 .4-1 1.6.1 1.9l4.7 1.5 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.4 4.9 3.6c.6.4 1.4.1 1.6-.6l3.3-15.6c.2-1-.8-1.9-1.9-1.6ZM9.6 14.6l-.4 4 .1-.1L18 7.6Z"/></svg></a>
                <button type="button" class="news-share-btn" data-share-news="${esc(n.id)}" title="Ulaşiş" aria-label="Ulaşiş">↗</button>
              </div>
            </div>
          </div>
        </article>`;
      }).join("");
    };
    renderNews();
    $("#newsTabs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-nfilter]"); if (!b) return;
      $$("#newsTabs .tab").forEach((t) => t.classList.toggle("is-active", t === b));
      renderNews(b.dataset.nfilter);
    });
    newsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-news]"); if (!btn) return;
      const n = NEWS.find((x) => String(x.id) === btn.dataset.news);
      openNewsItem(n);
    });
    document.addEventListener("click", async (e) => {
      const cp = e.target.closest("[data-copy-news]");
      if (cp) {
        const ok = await copyText(newsShareUrl(cp.dataset.copyNews));
        toast(ok ? "✓ Havola nusxalandi!" : "Havolani nusxalab bölmadi");
        return;
      }
      const sh = e.target.closest("[data-share-news]");
      if (sh) {
        const n = NEWS.find((x) => String(x.id) === sh.dataset.shareNews);
        if (!n) return;
        const url = newsShareUrl(n.id);
        if (navigator.share) {
          try { await navigator.share({ title: n.title, text: n.body.slice(0, 140), url }); return; } catch (_) { /* cancelled or unsupported */ }
        }
        const ok = await copyText(url);
        toast(ok ? "✓ Ulaşiş havolasi nusxalandi!" : url);
      }
    });
    const sharedId = new URLSearchParams(location.search).get("news");
    if (sharedId) {
      const target = NEWS.find((x) => String(x.id) === sharedId);
      if (target) setTimeout(() => { $("#yangiliklar")?.scrollIntoView({ behavior: "smooth" }); openNewsItem(target); }, 250);
    }
  }

  /* ---------- course select ---------- */
  const courseOptions = (sel) => `<option value="">${esc(T("form.pickCourse", "Kursni tanlang"))}</option>` + COURSES.map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.title)}</option>`).join("");
  $("#msgCourse").innerHTML = courseOptions();

  /* ---------- teachers ---------- */
  $("#teachers").innerHTML = TEACHERS.map((t) => {
    const c = courseById[t.course];
    return `<article class="teacher reveal" style="--c:${c ? c.color : "#10b981"}; --soft:${c && c.soft ? c.soft : "#eef6f1"}">
      <div class="teacher__photo">
        <div class="teacher__ph"><span>${esc(initials(t.name))}</span></div>
        ${img(t.photo, t.name)}
        <span class="teacher__exp">${esc(t.exp)} ${tt("teacher.exp", "tajriba")}</span>
        <a class="teacher__social" href="${esc(SITE.telegram)}" target="_blank" rel="noopener" aria-label="Telegram"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M21.5 4.5 2.8 11.7c-1 .4-1 1.6.1 1.9l4.7 1.5 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.4 4.9 3.6c.6.4 1.4.1 1.6-.6l3.3-15.6c.2-1-.8-1.9-1.9-1.6ZM9.6 14.6l-.4 4 .1-.1L18 7.6Z"/></svg></a>
      </div>
      <div class="teacher__info">
        <h4>${esc(t.name)}</h4>
        <div class="teacher__role">${esc(t.role)}</div>
        <div class="teacher__meta"><span>${esc(c ? c.title : "")}</span><span>${esc(t.note)}</span></div>
      </div>
    </article>`;
  }).join("");

  /* ---------- attendance & student payments ---------- */
  let attType = "student";
  let attMode = "attendance";
  let switchStudentResultTab = null;
  const seg = $("#attType"), attModeEl = $("#attMode"), attCode = $("#attCode"), attResult = $("#attResult"), attField = $(".att__field");
  const setMode = (mode) => {
    attMode = mode === "payments" ? "payments" : "attendance";
    if (attModeEl) {
      $$(".att__mode-btn", attModeEl).forEach((b) => b.classList.toggle("is-active", b.dataset.mode === attMode));
    }
    if (attType === "student" && typeof switchStudentResultTab === "function") {
      switchStudentResultTab(attMode);
    }
  };
  const setType = (type) => {
    attType = type;
    seg.classList.toggle("is-teacher", type === "teacher");
    $$(".seg__btn", seg).forEach((b) => b.classList.toggle("is-active", b.dataset.type === type));
    if (attModeEl) attModeEl.hidden = type === "teacher";
    attCode.placeholder = type === "teacher" ? "Masalan: UST-101" : "Masalan: MG-1001";
    switchStudentResultTab = null;
  };
  seg.addEventListener("click", (e) => { const b = e.target.closest(".seg__btn"); if (b) setType(b.dataset.type); });
  if (attModeEl) {
    attModeEl.addEventListener("click", (e) => {
      const b = e.target.closest(".att__mode-btn");
      if (b) setMode(b.dataset.mode);
    });
  }
  $$(".chip").forEach((c) => c.addEventListener("click", () => {
    const code = c.dataset.code;
    setType(code.startsWith("UST") ? "teacher" : "student");
    attCode.value = code; checkAttendance();
  }));
  $("#attForm").addEventListener("submit", (e) => { e.preventDefault(); checkAttendance(); });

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
  const fmtMoney = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " söm";
  const UZ_MONTHS_CAP = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
  const fmtMonthUz = (ym) => {
    const m = String(ym || "").match(/^(\d{4})-(\d{2})/);
    if (!m) return String(ym || "");
    const idx = parseInt(m[2], 10) - 1;
    return `${m[1]}-yil, ${UZ_MONTHS_CAP[idx] || m[2]}`;
  };
  const receiptNumber = (key, date) => {
    const year = String(date || "").slice(0, 4) || String(new Date().getFullYear());
    let h = 0;
    for (const ch of String(key || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `KV-${year}-${String(h % 1000000).padStart(6, "0")}`;
  };
  const SUBJ_STATUS = {
    paid: { label: "Tölangan", cls: "is-paid" },
    no_debt: { label: "Qarzi yöq", cls: "is-nodebt" },
    debtor: { label: "Qarzdor", cls: "is-debt" },
    unpaid: { label: "Tölanmagan", cls: "is-unpaid" },
  };

  async function checkAttendance() {
    const code = attCode.value.trim().toUpperCase().replace(/\s+/g, "");
    switchStudentResultTab = null;
    if (!code) {
      attField.classList.remove("is-error"); void attField.offsetWidth; attField.classList.add("is-error");
      attResult.innerHTML = `<div class="res res--error"><div class="att__empty-icon">✕</div><b>${tt("att.enterCode", "Kodni kiriting")}</b><p style="margin-top:8px;font-size:14px">${tt("att.notFoundHint", "Kodni tekşirib, qayta urinib köring yoki administratorga murojaat qiling.")}</p></div>`;
      return;
    }

    let records = [];
    let payData = null;
    let payErr = null;

    if (window.sb) {
      attResult.innerHTML = `<div class="att__empty"><div class="att__empty-icon"><i class="i-search"></i></div><p>${tt("att.loading", "Tekşirilmoqda...")}</p></div>`;
      const attPromise = (async () => {
        const types = [attType, attType === "student" ? "teacher" : "student"];
        for (const tp of types) {
          const { data, error } = await window.sb.rpc("check_attendance", { p_code: code, p_type: tp });
          if (error) return { error };
          if (data && data.length) {
            return {
              rows: data.map((d) => ({
                ...d,
                group: d.grp,
                course: d.course_id,
                log: d.log || [],
                log_dates: d.log_dates || [],
              })),
            };
          }
        }
        return { rows: [] };
      })();
      const payPromise = attType === "student"
        ? window.sb.rpc("check_student_payments", { p_code: code }).then((r) => r, (e) => ({ error: e }))
        : Promise.resolve(null);

      const [attRes, payRes] = await Promise.all([attPromise, payPromise]);
      if (attRes.error) {
        attResult.innerHTML = `<div class="res res--error"><div class="att__empty-icon">!</div><b>${tt("att.netErr", "Server bilan aloqa yöq")}</b><p style="margin-top:8px;font-size:14px">${tt("att.netErr2", "Birozdan söng qayta urinib köring.")}</p></div>`;
        return;
      }
      records = attRes.rows || [];
      if (payRes) {
        if (payRes.error) payErr = payRes.error;
        else if (payRes.data && payRes.data.found) payData = payRes.data;
      }
    }

    if (!records.length && ATTENDANCE[code]) {
      const demo = ATTENDANCE[code];
      if (demo.records && demo.records.length) {
        records = demo.records.map((r) => ({ ...demo, ...r, group: r.group || r.grp, log: r.log || [], log_dates: r.log_dates || [] }));
      } else {
        records = [{ ...demo, group: demo.group || demo.grp, log: demo.log || [], log_dates: demo.log_dates || [] }];
      }
    }
    if (attType === "student" && !payData && window.PAYMENTS && window.PAYMENTS[code]) {
      payData = window.PAYMENTS[code];
    }

    const matched = records.filter((r) => r.type === attType);
    const hasStudentPayments = attType === "student" && Boolean(payData && payData.found);
    if (!matched.length && !hasStudentPayments) {
      attField.classList.remove("is-error"); void attField.offsetWidth; attField.classList.add("is-error");
      const wrongType = records.some((r) => r.type !== attType);
      const hint = wrongType ? tt("att.wrongType", "Bu kod boşqa turga tegişli — yuqoridan töğri turni (Öquvçi / Ustoz) tanlang.") : tt("att.notFoundHint", "Kodni tekşirib, qayta urinib köring yoki administratorga murojaat qiling.");
      attResult.innerHTML = `<div class="res res--error"><div class="att__empty-icon">✕</div><b>${tt("att.notFound", "Kod topilmadi")}</b><p style="margin-top:8px;font-size:14px">${hint}</p></div>`;
      return;
    }

    let activeTab = attType === "student" ? attMode : "attendance";
    let activeCourseIdx = 0;
    const receipts = (payData && Array.isArray(payData.receipts)) ? payData.receipts : [];
    let activeReceiptMonth = receipts.length ? receipts[0].month : "";

    const renderResultTabs = () => {
      if (attType !== "student") return "";
      return `<div class="att__tabs" role="tablist">
        <button type="button" class="att__tab ${activeTab === "attendance" ? "is-active" : ""}" data-rtab="attendance">📊 ${tt("att.modeAttShort", "Davomat")}</button>
        <button type="button" class="att__tab ${activeTab === "payments" ? "is-active" : ""}" data-rtab="payments">🧾 ${tt("att.modePayList", "Tölovlar va çeklar")} <span class="att__tab-cnt">${receipts.length}</span></button>
      </div>`;
    };

    const bindResultTabs = () => {
      $$("[data-rtab]", attResult).forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.rtab;
          if (next === activeTab) return;
          activeTab = next;
          attMode = next;
          if (attModeEl) {
            $$(".att__mode-btn", attModeEl).forEach((b) => b.classList.toggle("is-active", b.dataset.mode === next));
          }
          renderCurrentView();
        });
      });
    };

    const renderAttendanceView = () => {
      if (!matched.length) {
        const stName = (payData && payData.student && payData.student.full_name) || code;
        attResult.innerHTML = `${renderResultTabs()}
          <div class="res">
            <div class="res__head">
              <span class="res__av">${esc(initials(stName))}</span>
              <div><b>${esc(stName)}</b><div class="res__course-tag"><span class="muted">Şaxsiy kod:</span> <b>${esc(code)}</b></div></div>
              <span class="res__tag">${tt("att.student", "Öquvçi")} · ${esc(code)}</span>
            </div>
            <div class="res__msg is-warn" style="margin-top:20px">Bu öquvçi uçun hali davomat jurnali yozuvlari kiritilmagan. Tölov çeklarini köriş uçun «Tölovlar va çeklar» bölimiga öting.</div>
          </div>`;
        bindResultTabs();
        return;
      }

      const rec = matched[activeCourseIdx] || matched[0];
      const total = rec.log.length || 0;
      const came = rec.log.filter((s) => s === 1).length;
      const missed = rec.log.filter((s) => s === 0).length;
      const excused = rec.log.filter((s) => s === 2).length;
      const pct = total ? Math.round(((came + excused) / total) * 100) : 0;
      const course = courseById[rec.course];
      const isT = rec.type === "teacher";
      const good = pct >= 85;

      const courseTabsHtml = matched.length > 1 ? `
        <div class="att__courses">
          <span class="att__courses-label">Öquvçi biriktirilgan fanlar (${matched.length} ta fan):</span>
          <div class="att__courses-list">
            ${matched.map((r, i) => {
              const c = courseById[r.course];
              const title = c ? c.title : (r.course || "Kurs " + (i + 1));
              return `<button type="button" class="att__cbtn ${i === activeCourseIdx ? "is-active" : ""}" data-cidx="${i}">
                <span class="att__cdot" style="background:${c ? c.color : "var(--em)"}"></span>
                <b>${esc(title)}</b>
                <small>${esc(r.group || "")}</small>
              </button>`;
            }).join("")}
          </div>
        </div>` : "";

      const gridHtml = total ? rec.log.map((s, i) => {
        const rawDate = rec.log_dates && rec.log_dates[i];
        const shortD = rawDate ? fmtAttShort(rawDate) : "";
        const fullD = rawDate ? fmtAttDate(rawDate) : `${i + 1}-dars`;
        const stName = s === 1 ? (isT ? "Ötkazdi" : "Keldi") : s === 0 ? "Kelmadi" : "Sababli";
        return `<span class="s${s}${shortD ? " has-d" : ""}" style="animation-delay:${i * 20}ms" title="${i + 1}-dars · ${fullD} (${stName})">
          <b>${i + 1}</b>
          ${shortD ? `<small>${shortD}</small>` : ""}
        </span>`;
      }).join("") : `<span class="muted" style="font-size:13px;grid-column:1/-1">Hali darslar belgilanmagan</span>`;

      const historyHtml = total ? `
        <details class="res__history" ${isT || matched.length === 1 ? "open" : ""}>
          <summary><span>📅 Darslar sanasi va vaqti röyxati (${total} ta dars)</span></summary>
          <div class="res__tlist">
            ${rec.log.map((s, i) => {
              const rawDate = rec.log_dates && rec.log_dates[i];
              const dateStr = rawDate ? fmtAttDate(rawDate) : `${i + 1}-dars sanasi belgilanmagan`;
              const stName = s === 1 ? (isT ? "Ötkazildi" : "Keldi") : s === 0 ? "Kelmadi" : "Sababli";
              return `<div class="res__trow s${s}">
                <span class="res__tnum">${i + 1}-dars</span>
                <span class="res__tdate">📅 ${esc(dateStr)}</span>
                <span class="res__tstat">${s === 1 ? "✓ " + stName : s === 0 ? "✗ " + stName : "• " + stName}</span>
              </div>`;
            }).reverse().join("")}
          </div>
        </details>` : "";

      attResult.innerHTML = `
        ${renderResultTabs()}
        ${courseTabsHtml}
        <div class="res">
          <div class="res__head">
            <span class="res__av">${esc(initials(rec.name))}</span>
            <div>
              <b>${esc(rec.name)}</b>
              <div class="res__course-tag">
                <span class="muted">${isT ? "Guruh / yönaliş:" : "Fan / kurs:"}</span>
                <b>${esc(course ? course.title : rec.course || "—")}</b>
                <small>(${esc(rec.group || "")})</small>
              </div>
            </div>
            <span class="res__tag">${isT ? tt("att.teacher", "Ustoz") : tt("att.student", "Öquvçi")} · ${esc(code)}</span>
          </div>
          <div class="res__main">
            <div class="ring" style="--p:0">
              <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" class="ring__val" style="stroke:${good ? "var(--em)" : "var(--amber)"}"/></svg>
              <div class="ring__label"><b data-pct>0%</b><small>${tt("dash.ring", "davomat")}</small></div>
            </div>
            <div class="res__nums">
              <div><small>${tt("res.total", "Jami darslar")}</small><b>${total}</b></div>
              <div><small>${isT ? tt("res.held", "Ötkazdi") : tt("dash.came", "Keldi")}</small><b class="ok">${came}</b></div>
              <div><small>${tt("dash.missed", "Kelmadi")}</small><b class="bad">${missed}</b></div>
              <div><small>${tt("res.excused", "Sababli")}</small><b class="warn">${excused}</b></div>
            </div>
          </div>
          <div class="res__label"><span>${tt("res.last", "Oxirgi darslar")}</span><span>${total} ${tt("res.pcs", "ta")}</span></div>
          <div class="res__grid">${gridHtml}</div>
          <div class="res__legend"><span><i style="background:#9fe6c6"></i>${tt("dash.came", "Keldi")}</span><span><i style="background:#f5b5b5"></i>${tt("dash.missed", "Kelmadi")}</span><span><i style="background:#f8dc8c"></i>${tt("res.excused", "Sababli")}</span></div>
          ${historyHtml}
          <div class="res__msg ${good ? "" : "is-warn"}">${good ? (isT ? tt("res.goodT", "Ajoyib! Barça darslar öz vaqtida ötkazilmoqda.") : tt("res.good", "Zör natija! Şu tarzda davom eting 💪")) : tt("res.warn", "Davomat 85% dan past. Qoldirilgan darslarni ustoz bilan töldirib oling.")}</div>
        </div>`;

      bindResultTabs();
      const ring = $(".res .ring", attResult), label = $("[data-pct]", attResult);
      requestAnimationFrame(() => requestAnimationFrame(() => ring.style.setProperty("--p", pct)));
      animateNum(label, pct, "%", 1200);

      $$("[data-cidx]", attResult).forEach((btn) => {
        btn.addEventListener("click", () => {
          activeCourseIdx = +btn.dataset.cidx;
          renderAttendanceView();
        });
      });
    };

    const renderCompactCheck = (r, student, tpl) => {
      const key = `${student.id || student.code || code}|${r.month}`;
      const num = receiptNumber(key, r.date);
      const subjs = Array.isArray(r.subjects) ? r.subjects : [];
      const totalPaid = Number(r.total_paid) || 0;
      const totalDebt = Number(r.total_debt) || 0;
      const allNoDebt = subjs.length > 0 && subjs.every((s) => s.status === "no_debt");
      const statusText = allNoDebt ? "QARZI YÖQ" : totalDebt > 0 ? "QISMAN TÖLANGAN" : "TÖLIQ TÖLANGAN";
      const statusCls = allNoDebt ? "is-nodebt" : totalDebt > 0 ? "is-debt" : "is-paid";
      const accent = (tpl && tpl.accent) || "#0f8a5f";
      const soft = (tpl && tpl.soft) || "#eaf7f0";
      const centerName = (tpl && tpl.centerName) || "IT Park Marğilon";
      const heading = (tpl && tpl.heading) || "TÖLOV KVITANSIYASI";
      const phone = (tpl && tpl.phone) || SITE.phone || "";
      const address = (tpl && tpl.address) || SITE.address || "";
      const footer = (tpl && tpl.footer) || "Uşbu elektron çek tölov faktini tasdiqlaydi.";

      return `<div class="crcpt" style="--rc-accent:${esc(accent)};--rc-soft:${esc(soft)}">
        <div class="crcpt__top">
          <div class="crcpt__brand">
            ${tpl && tpl.logo ? `<img class="crcpt__logo" src="${esc(tpl.logo)}" alt="Logo" />` : `<div class="crcpt__logo-ph">IT</div>`}
            <div>
              <b>${esc(centerName)}</b>
              ${tpl && tpl.tagline ? `<small>${esc(tpl.tagline)}</small>` : ""}
            </div>
          </div>
          <div class="crcpt__meta">
            <span class="crcpt__num">${esc(num)}</span>
            <span class="crcpt__badge ${statusCls}">${statusText}</span>
          </div>
        </div>

        <div class="crcpt__heading">${esc(heading)}</div>

        <div class="crcpt__grid">
          <div><small>Öquvçi</small><b>${esc(student.full_name || "")}</b></div>
          <div><small>Şaxsiy kod</small><b>${esc(student.code || code)}</b></div>
          <div><small>Qaysi oy uçun</small><b>${esc(fmtMonthUz(r.month))}</b></div>
          <div><small>Tölov sanasi va şakli</small><b>${esc(fmtAttDate(r.date) || "—")} · ${esc(r.method || "Naqd")}</b></div>
        </div>

        <div class="crcpt__subjs">
          <div class="crcpt__subjs-hd">Fanlar böyiça tafsilot (${subjs.length} ta)</div>
          ${subjs.map((s) => {
            const st = SUBJ_STATUS[s.status] || SUBJ_STATUS.unpaid;
            return `<div class="crcpt__subj">
              <div class="crcpt__subj-main">
                <b>${esc(s.course_title || s.group_name || "Kurs")}</b>
                <small>${esc(s.group_name || "")}${s.has_discount ? " · Çegirma" : ""}</small>
              </div>
              <div class="crcpt__subj-nums">
                <span class="crcpt__sbadge ${st.cls}">${st.label}</span>
                <b>${fmtMoney(s.paid)}</b>
                ${Number(s.debt) > 0 ? `<small class="crcpt__debt">Qarz: ${fmtMoney(s.debt)}${s.debt_months ? " (" + esc(s.debt_months) + ")" : ""}</small>` : ""}
              </div>
            </div>`;
          }).join("")}
        </div>

        <div class="crcpt__totals">
          <div class="crcpt__tot-box">
            <span>TÖLANGAN SUMMA</span>
            <b>${fmtMoney(totalPaid)}</b>
          </div>
          ${totalDebt > 0 ? `<div class="crcpt__tot-box is-warn"><span>QOLGAN QARZDORLIK</span><b>${fmtMoney(totalDebt)}</b></div>` : ""}
        </div>

        ${r.note ? `<div class="crcpt__note">📝 ${esc(r.note)}</div>` : ""}

        <div class="crcpt__foot">
          <div>${esc(footer)}</div>
          ${phone || address ? `<div class="crcpt__contacts">${phone ? `📞 ${esc(phone)}` : ""}${phone && address ? " · " : ""}${address ? `📍 ${esc(address)}` : ""}</div>` : ""}
        </div>
      </div>`;
    };

    const renderPaymentsView = () => {
      const student = (payData && payData.student) || {
        id: code,
        code,
        full_name: (matched[0] && matched[0].name) || code,
      };
      const tpl = (payData && payData.template) || {};
      const errNote = payErr ? `<div class="res__msg is-warn" style="margin-top:14px">Tölov ma'lumotlarini yuklab bölmadi. Keyinroq qayta urinib köring.</div>` : "";
      const listHtml = !receipts.length
        ? `<div class="rcpt-empty">
            <div class="rcpt-empty__icon">🧾</div>
            <b>Hozirça faol çeklar yöq</b>
            <p class="muted">Administrator tölov kvitansiyasini yaratgandan söng barça faol çeklaringiz şu yerda körinadi.</p>
          </div>`
        : `<div class="rcpt-list">
            ${receipts.map((r) => {
              const isAct = r.month === activeReceiptMonth;
              const num = receiptNumber(`${student.id || student.code || code}|${r.month}`, r.date);
              const subjs = Array.isArray(r.subjects) ? r.subjects : [];
              const allNoDebt = subjs.length > 0 && subjs.every((s) => s.status === "no_debt");
              const hasDebt = Number(r.total_debt) > 0;
              const badgeCls = allNoDebt ? "is-nodebt" : hasDebt ? "is-debt" : "is-paid";
              const badgeTxt = allNoDebt ? "Qarzi yöq" : hasDebt ? `Qarz: ${fmtMoney(r.total_debt)}` : "Töliq tölangan";
              const subjNames = subjs.map((s) => s.course_title || s.group_name).filter(Boolean).join(", ");
              return `<button type="button" class="rcpt-item ${isAct ? "is-active" : ""}" data-rmonth="${esc(r.month)}">
                <div class="rcpt-item__left">
                  <div class="rcpt-item__row">
                    <b>${esc(fmtMonthUz(r.month))}</b>
                    <span class="rcpt-item__num">${esc(num)}</span>
                  </div>
                  <div class="rcpt-item__sub">${esc(subjNames || "Kurs")}${r.date ? " · " + esc(fmtAttDate(r.date)) : ""}</div>
                </div>
                <div class="rcpt-item__right">
                  <b class="rcpt-item__sum">${fmtMoney(r.total_paid)}</b>
                  <span class="crcpt__sbadge ${badgeCls}">${esc(badgeTxt)}</span>
                </div>
              </button>`;
            }).join("")}
          </div>`;

      const selReceipt = receipts.find((r) => r.month === activeReceiptMonth) || receipts[0] || null;
      attResult.innerHTML = `
        ${renderResultTabs()}
        <div class="res res--pay">
          <div class="res__head">
            <span class="res__av">${esc(initials(student.full_name || code))}</span>
            <div>
              <b>${esc(student.full_name || code)}</b>
              <div class="res__course-tag">
                <span class="muted">Faol çeklar:</span>
                <b>${receipts.length} ta</b>
                <small>(tölov oylari böyiça)</small>
              </div>
            </div>
            <span class="res__tag">${tt("att.student", "Öquvçi")} · ${esc(student.code || code)}</span>
          </div>
          ${errNote}
          ${listHtml}
          ${selReceipt ? renderCompactCheck(selReceipt, student, tpl) : ""}
        </div>`;

      bindResultTabs();
      $$("[data-rmonth]", attResult).forEach((btn) => {
        btn.addEventListener("click", () => {
          activeReceiptMonth = btn.dataset.rmonth;
          renderPaymentsView();
        });
      });
    };

    const renderCurrentView = () => {
      if (attType === "student" && activeTab === "payments") renderPaymentsView();
      else renderAttendanceView();
    };

    switchStudentResultTab = (next) => {
      if (attType !== "student") return;
      activeTab = next;
      renderCurrentView();
    };

    renderCurrentView();
  }

  /* ---------- counters & reveal ---------- */
  function animateNum(el, to, suffix = "", dur = 1600) {
    const start = performance.now();
    const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 3)))) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  const revealObs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-in");
      const n = $("[data-count]", e.target);
      if (n) animateNum(n, +n.dataset.count);
      revealObs.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  $$(".reveal").forEach((el, i) => { el.style.transitionDelay = `${(i % 4) * 80}ms`; revealObs.observe(el); });

  /* ---------- leads storage ---------- */
  const saveLead = (lead) => {
    if (window.sb) {
      const row = { type: lead.type, name: lead.name, phone: lead.phone, course: lead.course || null, time: lead.time || null, message: lead.message || null };
      window.sb.from("leads").insert(row).then(({ error }) => { if (error) console.warn("Ariza yuborilmadi:", error.message); });
      return;
    }
    try {
      const all = JSON.parse(localStorage.getItem("itpark_leads") || "[]");
      all.push({ ...lead, at: new Date().toISOString() });
      localStorage.setItem("itpark_leads", JSON.stringify(all));
    } catch (_) { /* storage unavailable — ignore */ }
  };
  const phoneOk = (v) => v.replace(/\D/g, "").length >= 9;
  const validate = (form) => {
    let ok = true;
    $$("[required]", form).forEach((inp) => {
      const bad = !inp.value.trim() || (inp.name === "phone" && !phoneOk(inp.value));
      inp.closest(".field").classList.toggle("is-error", bad);
      if (bad) ok = false;
    });
    return ok;
  };
  const maskPhone = (inp) => inp.addEventListener("input", () => {
    let d = inp.value.replace(/\D/g, "");
    if (d.startsWith("998")) d = d.slice(3);
    d = d.slice(0, 9);
    const p = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
    inp.value = d ? "+998 " + p.join(" ") : "";
  });
  const clearErr = (root) => $$(".field input", root).forEach((i) => i.addEventListener("input", () => i.closest(".field").classList.remove("is-error")));

  /* ---------- toast ---------- */
  let toastT;
  const toast = (msg) => {
    const t = $("#toast"); t.textContent = msg; t.classList.add("is-show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-show"), 3200);
  };

  /* ---------- modal ---------- */
  const modal = $("#modal"), modalBody = $("#modalBody");
  let lastFocus;
  const openModal = (html, wide = false) => {
    lastFocus = document.activeElement;
    $(".modal__box", modal).classList.toggle("is-wide", wide);
    modalBody.innerHTML = html;
    modal.classList.add("is-open"); modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    clearErr(modalBody);
    setTimeout(() => { const f = $("input", modalBody); f && f.focus(); }, 80);
  };
  const closeModal = () => {
    modal.classList.remove("is-open"); modal.setAttribute("aria-hidden", "true");
    modalBody.innerHTML = "";
    document.body.style.overflow = "";
    lastFocus && lastFocus.focus();
  };
  modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeModal(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && modal.classList.contains("is-open")) closeModal(); });

  const successHtml = (title, text) => `<div class="success"><div class="success__icon">✓</div><h3>${title}</h3><p class="muted">${text}</p><button class="btn btn--dark" data-close>${tt("modal.close", "Yopiş")}</button></div>`;

  function openEnroll(courseId = "") {
    const c = courseById[courseId];
    openModal(`
      <h3>${c ? tt("enroll.titleCourse", "Kursga yoziliş") : tt("enroll.title", "Röyxatdan ötiş")}</h3>
      <p class="muted">${tt("enroll.lead", "Ma'lumotlaringizni qoldiring — bepul sinov darsiga taklif qilamiz.")}</p>
      ${c ? `<div class="modal__course" style="--c:${c.color}; --soft:${c.soft || "#eef6f1"}"><span class="modal__thumb"><span class="cover__icon" style="position:absolute;inset:0">${icon(c.icon)}</span>${img(c.image, c.title)}</span><div><b>${esc(c.title)}</b><small>${esc(c.duration)} · ${esc(c.price)} ${tt("course.som", "söm")} / ${tt("course.mo", "oy")}</small></div></div>` : ""}
      <form id="enrollForm" novalidate>
        <label class="field">${tt("form.name", "Ismingiz")}<input name="name" required placeholder="Ism Familiya" /></label>
        <label class="field">${tt("form.phone", "Telefon raqam")}<input name="phone" required placeholder="+998 __ ___ __ __" inputmode="tel" /></label>
        <label class="field">${tt("form.courseShort", "Kurs")}<select name="course">${courseOptions(courseId)}</select></label>
        <label class="field">${tt("form.time", "Qulay vaqt")}<select name="time"><option>${esc(T("form.time1", "Ertalab (09:00 – 12:00)"))}</option><option>${esc(T("form.time2", "Tuşlik (13:00 – 16:00)"))}</option><option>${esc(T("form.time3", "Keçki (16:00 – 19:00)"))}</option></select></label>
        <button class="btn btn--primary btn--block" type="submit">${tt("msg.btn", "Yuboriş")} <i class="i-arrow"></i></button>
      </form>`);
    const f = $("#enrollForm");
    maskPhone(f.elements.phone);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!validate(f)) return;
      const name = f.elements.name.value.trim();
      saveLead({ type: "enroll", name, phone: f.elements.phone.value, course: f.elements.course.value, time: f.elements.time.value });
      modalBody.innerHTML = successHtml(`${tt("enroll.thanks", "Rahmat,")} ${esc(name.split(" ")[0])}!`, tt("enroll.done", "Arizangiz qabul qilindi. Administrator 15 daqiqa içida siz bilan boğlanadi."));
    });
  }
  $$("[data-enroll]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); openEnroll(); }));

  $("#openJoin").addEventListener("click", () => {
    openModal(`
      <h3>${tt("join.mTitle", "Ustozlar jamoasiga ariza")}</h3>
      <p class="muted">${tt("join.mLead", "Qisqaça ma'lumot qoldiring — HR bölimi siz bilan boğlanadi.")}</p>
      <form id="joinForm" novalidate>
        <label class="field">${tt("form.fullName", "Ism Familiya")}<input name="name" required /></label>
        <label class="field">${tt("form.phone", "Telefon raqam")}<input name="phone" required placeholder="+998 __ ___ __ __" inputmode="tel" /></label>
        <label class="field">${tt("form.direction", "Yönaliş")}<select name="course">${courseOptions()}</select></label>
        <label class="field">${tt("form.exp", "Tajriba va sertifikatlar")}<textarea name="message" rows="3" placeholder="Masalan: 3 yil, IELTS 7.5"></textarea></label>
        <button class="btn btn--primary btn--block" type="submit">${tt("join.btn", "Ariza yuboriş")} <i class="i-arrow"></i></button>
      </form>`);
    const f = $("#joinForm");
    maskPhone(f.elements.phone);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!validate(f)) return;
      saveLead({ type: "teacher", name: f.elements.name.value.trim(), phone: f.elements.phone.value, course: f.elements.course.value, message: f.elements.message.value.trim() });
      modalBody.innerHTML = successHtml(tt("join.doneTitle", "Arizangiz yuborildi!"), tt("join.done", "Körib çiqib, 2–3 iş kuni içida siz bilan boğlanamiz."));
    });
  });

  const msgForm = $("#msgForm");
  maskPhone(msgForm.elements.phone);
  clearErr(msgForm);
  msgForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validate(msgForm)) { toast(T("toast.invalid", "Iltimos, ism va telefon raqamni töğri kiriting")); return; }
    const el = msgForm.elements;
    saveLead({ type: "message", name: el.name.value.trim(), phone: el.phone.value, course: el.course.value, message: el.message.value.trim() });
    msgForm.reset();
    toast(T("toast.sent", "✓ Xabaringiz yuborildi — tez orada boğlanamiz!"));
  });
})();
