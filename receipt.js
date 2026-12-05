// To'lov kvitansiyasi (chek) chizish, chop etish va yuklab olish (PDF/PNG).
// Admin panel ishlatadi. Barcha ma'lumotlar bazadagi to'lov yozuvlaridan olinadi.
(() => {
  const ROOT = new URL(".", document.currentScript.src).href;
  const W = 794, H = 1123; // A4 portret, 96 dpi
  // Chek nusxalari. "half" — chek yarmiga kichraytirilib, A4 sahifaning
  // o'rtasiga joylashtiriladi (atrofida oq hoshiya qoladi). "duo" — bitta
  // A4 (yotiq) sahifada ikkita yarim nusxa.
  const KINDS = {
    full: { pageW: W, pageH: H, scale: 1, count: 1, orient: "portrait", mmW: 210, mmH: 297, pageCss: "A4 portrait", label: "Töliq A4" },
    half: { pageW: W, pageH: H, scale: 0.5, count: 1, orient: "portrait", mmW: 210, mmH: 297, pageCss: "A4 portrait", label: "Yarim (markazda)" },
    duo: { pageW: H, pageH: W, scale: 0.5, count: 2, orient: "landscape", mmW: 297, mmH: 210, pageCss: "A4 landscape", label: "2 nusxa (A4)" },
  };
  const kindOf = (k) => KINDS[k] || KINDS.full;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const abs = (u) => {
    if (!u) return "";
    if (/^(https?:|data:|blob:)/.test(u)) return u;
    return new URL(String(u).replace(/^(\.\.\/)+/, "").replace(/^\.?\//, ""), ROOT).href;
  };
  const num = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const fmtDate = (d) => {
    if (!d) return "—";
    const x = new Date(String(d).slice(0, 10) + "T00:00:00");
    return isNaN(x) ? String(d) : x.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
  };
  const sanitize = (s, fb) => String(s || "")
    .replace(/[ŞşÇçÖöĞğ]/g, (c) => ({ Ş: "Sh", ş: "sh", Ç: "Ch", ç: "ch", Ö: "O", ö: "o", Ğ: "G", ğ: "g" }[c] || c))
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || fb;

  const LIBS = {
    h2c: ["https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js", "html2canvas"],
    pdf: ["https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js", "jspdf"],
  };
  const loading = {};
  const lib = (k) => {
    const [src, g] = LIBS[k];
    if (window[g]) return Promise.resolve(window[g]);
    return loading[k] || (loading[k] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => res(window[g]);
      s.onerror = () => rej(new Error("Kutubxona yuklanmadi: " + src));
      document.head.appendChild(s);
    }));
  };

  if (!document.querySelector("link[data-receipt-fonts]")) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.dataset.receiptFonts = "1";
    l.href = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(l);
  }

  const css = document.createElement("style");
  css.textContent = `
    .rcptwrap { position: relative; width: 100%; overflow: hidden; border-radius: 10px; box-shadow: 0 22px 55px -28px rgba(0,0,0,.38); background: #fff; }
    .rcptsheet { position: absolute; left: 0; top: 0; background: #fff; overflow: hidden; transform-origin: 0 0; }
    .rcptsheet .rcpt { position: absolute; left: 50%; top: 50%; transform-origin: center center; }
    .rcpt { position: relative; width: ${W}px; height: ${H}px; background: #fff; overflow: hidden; display: flex; flex-direction: column; font-family: Manrope, Arial, sans-serif; color: #17251f; isolation: isolate; --tfs: 10.5px; --tpad: 7px; }
    .rcpt * { box-sizing: border-box; }
    .rcpt__band { height: 14px; flex: none; background: var(--accent, #0f8a5f); }
    .rcpt__inner { flex: 1; min-height: 0; padding: 28px 44px 26px; display: flex; flex-direction: column; }
    .rcpt__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
    .rcpt__brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .rcpt__logo { width: 64px; height: 64px; border-radius: 14px; object-fit: contain; display: block; flex: none; background: #fff; }
    .rcpt__brand b { display: block; font-size: 21px; line-height: 1.15; font-weight: 800; color: #17251f; letter-spacing: -.2px; }
    .rcpt__brand small { display: block; margin-top: 4px; font-size: 10.5px; line-height: 1.35; color: #64756d; font-weight: 600; max-width: 330px; }
    .rcpt__badge { flex: none; text-align: right; }
    .rcpt__badge-title { display: inline-block; background: var(--accent, #0f8a5f); color: #fff; font-size: 12px; font-weight: 800; letter-spacing: .7px; padding: 9px 15px; border-radius: 9px; }
    .rcpt__badge-meta { margin-top: 7px; font-size: 10px; color: #46584f; font-weight: 700; display: flex; gap: 10px; justify-content: flex-end; }
    .rcpt__badge-meta span { white-space: nowrap; }
    .rcpt__rule { height: 2px; margin: 16px 0 14px; background: linear-gradient(90deg, var(--accent, #0f8a5f), rgba(15,138,95,.08)); border-radius: 2px; flex: none; }
    .rcpt__info { background: var(--soft, #eaf7f0); border: 1px solid rgba(15,138,95,.10); border-radius: 12px; padding: 12px 15px; display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 10px 18px; }
    .rcpt__info > div { min-width: 0; }
    .rcpt__info small { display: block; font-size: 8px; letter-spacing: .7px; text-transform: uppercase; color: #6a7c73; font-weight: 800; margin-bottom: 2px; }
    .rcpt__info b { display: block; font-size: 11.5px; line-height: 1.3; font-weight: 800; color: #17251f; overflow-wrap: anywhere; }
    .rcpt__section { margin-top: 15px; }
    .rcpt__section h2 { font-size: 11px; letter-spacing: .8px; text-transform: uppercase; color: var(--accent, #0f8a5f); font-weight: 800; margin: 0 0 7px; }
    .rcpt__table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: var(--tfs); }
    .rcpt__table th { background: var(--soft, #eaf7f0); color: #3d5047; font-size: calc(var(--tfs) - .7px); font-weight: 800; text-align: left; padding: var(--tpad) 7px; border-bottom: 1.5px solid rgba(15,138,95,.18); }
    .rcpt__table td { padding: var(--tpad) 7px; border-bottom: 1px solid #edf2ef; vertical-align: middle; font-weight: 600; color: #2c4037; }
    .rcpt__table th.r, .rcpt__table td.r { text-align: right; }
    .rcpt__table td.fan b { display: block; font-weight: 800; color: #17251f; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rcpt__table td.fan span { display: block; font-size: calc(var(--tfs) - 1.1px); color: #72827a; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rcpt__table td.paid { color: #0f8a5f; font-weight: 800; }
    .rcpt__table td.debt { color: #b84343; font-weight: 800; }
    .rcpt__status { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: calc(var(--tfs) - 1px); font-weight: 800; white-space: nowrap; }
    .rcpt__status.ok { background: #d9f5e8; color: #0d7a54; }
    .rcpt__status.bad { background: #fde6e6; color: #a93f3f; }
    .rcpt__status.debt { background: #fff0dc; color: #99610d; }
    .rcpt__status.muted { background: #eef2f0; color: #73837b; }
    .rcpt__totals { display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px; margin-top: 13px; }
    .rcpt__total { border-radius: 11px; padding: 10px 15px; }
    .rcpt__total small { display: block; font-size: 8px; letter-spacing: .8px; text-transform: uppercase; font-weight: 800; margin-bottom: 3px; }
    .rcpt__total b { display: block; font-size: 17px; line-height: 1.12; font-weight: 800; letter-spacing: -.2px; }
    .rcpt__total.paid { background: var(--accent, #0f8a5f); color: #fff; }
    .rcpt__total.paid small { color: rgba(255,255,255,.8); }
    .rcpt__total.debt { background: #fdecec; color: #a93f3f; border: 1px solid #f6d6d6; }
    .rcpt__total.debt small { color: #b98686; }
    .rcpt__total.ok { background: #eaf8f1; color: #0d7a54; border: 1px solid #cdeedf; }
    .rcpt__total.ok small { color: #6aa78e; }
    .rcpt__note { margin-top: 10px; border-left: 3px solid var(--accent, #0f8a5f); background: #fbfdfc; padding: 6px 10px; font-size: 9.5px; line-height: 1.45; color: #53665c; }
    .rcpt__signs { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; margin-top: 20px; }
    .rcpt__sign { min-height: 58px; display: flex; flex-direction: column; justify-content: flex-end; }
    .rcpt__signimg { height: 42px; display: flex; align-items: flex-end; }
    .rcpt__signimg img { max-height: 40px; max-width: 170px; object-fit: contain; display: block; }
    .rcpt__signline { border-bottom: 1.3px solid #42544b; height: 20px; }
    .rcpt__sign small { display: block; margin-top: 5px; font-size: 8px; letter-spacing: .55px; text-transform: uppercase; color: #7b8a82; font-weight: 800; }
    .rcpt__sign b { display: block; margin-top: 1px; font-size: 10.5px; color: #33473d; font-weight: 700; }
    .rcpt__foot { margin-top: auto; padding-top: 14px; border-top: 1px solid #e7eeea; text-align: center; }
    .rcpt__social { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; font-size: 9px; font-weight: 700; color: #43564c; }
    .rcpt__social span { white-space: nowrap; }
    .rcpt__social i { font-style: normal; color: var(--accent, #0f8a5f); }
    .rcpt__foot p { margin: 6px 0 0; font-size: 8.5px; line-height: 1.4; color: #84938b; font-weight: 600; }
    @media print {
      .rcpt, .rcpt * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    }
    #receiptPrintHost { display: none; }
    @media print {
      @page { size: A4 portrait; margin: 0; }
      body.receipt-printing > *:not(#receiptPrintHost) { display: none !important; }
      body.receipt-printing #receiptPrintHost { display: block !important; position: static; overflow: hidden; background: #fff; }
      body.receipt-printing #receiptPrintHost img { display: block; width: 100%; height: auto; }
    }
  `;
  document.head.appendChild(css);

  const ST = {
    paid: ["Töliq tölangan", "ok"],
    no_debt: ["Qarzi yöq", "ok"],
    debtor: ["Qarzdor", "debt"],
    unpaid: ["Tölanmagan", "bad"],
    unmarked: ["Tölov kiritilmagan", "muted"],
  };

  function build(data, tpl) {
    tpl = tpl || {};
    data = data || {};
    const accent = tpl.accent || "#0f8a5f";
    const soft = tpl.soft || "#eaf7f0";
    const logo = tpl.logo ? abs(tpl.logo) : abs("images/logo.png");
    const subjects = data.subjects || [];
    const totalPaid = Number(data.totalPaid || 0);
    const totalDebt = Number(data.totalDebt || 0);
    const courseText = data.courseText || (subjects.map((s) => s.course).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", "));

    const rows = subjects.map((s, i) => {
      const st = ST[s.status] || ST.unmarked;
      return `<tr>
        <td style="width:26px;color:#8a9991">${i + 1}</td>
        <td class="fan" style="width:190px"><b>${esc(s.course || "—")}</b><span>${esc(s.group || "")}</span></td>
        <td class="r" style="width:78px">${num(s.expected)}</td>
        <td class="r paid" style="width:86px">${num(s.paid)}</td>
        <td style="width:120px"><span class="rcpt__status ${st[1]}">${esc(st[0])}</span></td>
        <td class="r ${s.debt > 0 ? "debt" : ""}" style="width:82px">${s.debt > 0 ? num(s.debt) : "—"}</td>
      </tr>`;
    }).join("");

    const socials = [];
    if (tpl.phone) socials.push(`<span><i>☎</i> ${esc(tpl.phone)}</span>`);
    if (tpl.telegram) socials.push(`<span><i>✈</i> ${esc(tpl.telegram)}</span>`);
    if (tpl.instagram) socials.push(`<span><i>◎</i> ${esc(tpl.instagram)}</span>`);
    if (tpl.address) socials.push(`<span><i>⌖</i> ${esc(tpl.address)}</span>`);

    const el = document.createElement("div");
    el.className = "rcpt";
    el.style.setProperty("--accent", accent);
    el.style.setProperty("--soft", soft);
    el.innerHTML = `
      <div class="rcpt__band"></div>
      <div class="rcpt__inner">
        <header class="rcpt__head">
          <div class="rcpt__brand">
            ${logo ? `<img class="rcpt__logo" src="${esc(logo)}" crossorigin="anonymous" alt="" />` : ""}
            <div><b>${esc(tpl.centerName || "IT Park Marğilon")}</b><small>${esc(tpl.tagline || "")}</small></div>
          </div>
          <div class="rcpt__badge">
            <div class="rcpt__badge-title">${esc(tpl.heading || "TÖLOV KVITANSIYASI")}</div>
            <div class="rcpt__badge-meta"><span>№ ${esc(data.number || "—")}</span><span>${esc(fmtDate(data.date))}</span></div>
          </div>
        </header>
        <div class="rcpt__rule"></div>
        <section class="rcpt__info">
          <div><small>Öquvçining F.I.Ş.</small><b>${esc(data.student && data.student.full_name || "—")}</b></div>
          <div><small>Telefon raqam</small><b>${esc((data.student && (data.student.phone || data.student.parent_phone)) || "—")}</b></div>
          <div><small>Qaysi oy uçun</small><b>${esc(data.monthLabel || data.month || "—")}</b></div>
          <div><small>Yönaliş / Kurs</small><b>${esc(courseText || "—")}</b></div>
          <div><small>Tölov şakli</small><b>${esc(data.method || "Naqd")}</b></div>
          <div><small>Sana</small><b>${esc(fmtDate(data.date))}</b></div>
        </section>
        <section class="rcpt__section">
          <h2>Fanlar böyiça tölov holati</h2>
          <table class="rcpt__table">
            <thead><tr><th>#</th><th>Fan / Yönaliş</th><th class="r">Belgilangan</th><th class="r">Tölangan</th><th>Holat</th><th class="r">Qarz</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="6" style="padding:18px;text-align:center;color:#84938b">Fanlar böyiça ma'lumot topilmadi</td></tr>`}</tbody>
          </table>
        </section>
        <section class="rcpt__totals">
          <div class="rcpt__total paid"><small>TÖLANGAN SUMMA</small><b>${num(totalPaid)} söm</b></div>
          <div class="rcpt__total ${totalDebt > 0 ? "debt" : "ok"}"><small>QOLGAN QARZ SUMMASI</small><b>${totalDebt > 0 ? num(totalDebt) + " söm" : "Qarzi yöq (0 söm)"}</b></div>
        </section>
        ${tpl.note ? `<div class="rcpt__note">${esc(tpl.note)}</div>` : ""}
        <section class="rcpt__signs">
          <div class="rcpt__sign">
            <div class="rcpt__signimg">${tpl.adminSignImage ? `<img src="${esc(abs(tpl.adminSignImage))}" crossorigin="anonymous" alt="" />` : ""}</div>
            <div class="rcpt__signline"></div>
            <small>${esc(tpl.adminSignLabel || "Administrator imzosi")}</small>
            <b>${esc(tpl.adminSignName || "")}</b>
          </div>
          <div class="rcpt__sign">
            <div class="rcpt__signimg">${tpl.studentSignImage ? `<img src="${esc(abs(tpl.studentSignImage))}" crossorigin="anonymous" alt="" />` : ""}</div>
            <div class="rcpt__signline"></div>
            <small>${esc(tpl.studentSignLabel || "Öquvçi (Ota-ona) imzosi")}</small>
            <b>${esc(tpl.studentSignName || "")}</b>
          </div>
        </section>
        <footer class="rcpt__foot">
          <div class="rcpt__social">${socials.join("")}</div>
          <p>${esc(tpl.footer || "Uşbu kvitansiya tölov faktini tasdiqlaydi. Ma'lumotlar tizimda saqlanadi.")}</p>
        </footer>
      </div>`;
    return el;
  }

  function fit(el) {
    if (!el) return;
    const inner = el.querySelector(".rcpt__inner");
    if (!inner) return;
    el.style.setProperty("--tfs", "10.5px");
    el.style.setProperty("--tpad", "7px");
    let fs = 10.5, pad = 7;
    while (inner.scrollHeight > el.clientHeight && fs > 7) {
      fs = Math.max(7, fs - 0.4);
      pad = Math.max(3, pad - 0.35);
      el.style.setProperty("--tfs", fs.toFixed(1) + "px");
      el.style.setProperty("--tpad", pad.toFixed(1) + "px");
    }
  }

  const ready = (el) => Promise.all([
    document.fonts ? document.fonts.ready : null,
    ...[...el.querySelectorAll("img")].map((im) => im.complete ? (im.decode ? im.decode().catch(() => {}) : null) : new Promise((r) => { im.onload = im.onerror = r; })),
  ]);

  // Chekni tanlangan sahifa turiga joylashtiradi. "half" da chek 50% ga
  // kichraytirilib, sahifa markazida turadi.
  function makeSheet(data, tpl, kindKey) {
    const kind = kindOf(kindKey);
    const sheet = document.createElement("div");
    sheet.className = "rcptsheet";
    sheet.style.width = kind.pageW + "px";
    sheet.style.height = kind.pageH + "px";
    const centers = kind.count === 2 ? [0.25, 0.75] : [0.5];
    const els = centers.map((fx) => {
      const el = build(data, tpl);
      el.style.left = fx * 100 + "%";
      el.style.top = "50%";
      el.style.transform = `translate(-50%, -50%) scale(${kind.scale})`;
      sheet.appendChild(el);
      return el;
    });
    return { sheet, els, kind };
  }

  async function mount(wrap, data, tpl, kindKey) {
    const { sheet, els, kind } = makeSheet(data, tpl, kindKey);
    wrap.innerHTML = "";
    wrap.classList.add("rcptwrap");
    wrap.appendChild(sheet);
    const scale = () => {
      const k = wrap.clientWidth / kind.pageW;
      sheet.style.transform = `scale(${k})`;
      wrap.style.height = kind.pageH * k + "px";
    };
    scale();
    new ResizeObserver(scale).observe(wrap);
    await Promise.all(els.map((el) => ready(el)));
    els.forEach((el) => fit(el));
    return { sheet, els, kind };
  }

  const filename = (data) => `kvitansiya-${sanitize(data.number, "chek")}-${sanitize(data.student && data.student.full_name, "oquvchi")}`;

  // Chekni yuqori aniqlikda chizib, tanlangan sahifa o'lchamiga (markazga
  // joylashtirib) bitta canvas qaytaradi.
  async function compose(data, tpl, kindKey, sx = 2.5) {
    const kind = kindOf(kindKey);
    const h2c = await lib("h2c");
    const host = document.createElement("div");
    host.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;overflow:hidden;background:#fff;`;
    document.body.appendChild(host);
    try {
      const el = build(data, tpl);
      host.appendChild(el);
      await ready(el);
      fit(el);
      await ready(el);
      const one = await h2c(el, { scale: sx, useCORS: true, allowTaint: false, backgroundColor: "#ffffff", logging: false, width: W, height: H, scrollX: 0, scrollY: 0 });
      const page = document.createElement("canvas");
      page.width = Math.round(kind.pageW * sx);
      page.height = Math.round(kind.pageH * sx);
      const ctx = page.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, page.width, page.height);
      const dw = one.width * kind.scale;
      const dh = one.height * kind.scale;
      const centers = kind.count === 2 ? [0.25, 0.75] : [0.5];
      for (const fx of centers) {
        ctx.drawImage(one, Math.round(page.width * fx - dw / 2), Math.round(page.height / 2 - dh / 2), Math.round(dw), Math.round(dh));
      }
      return { canvas: page, kind };
    } finally { host.remove(); }
  }

  async function download(data, tpl, type = "pdf", kindKey = "full") {
    if (type === "pdf") await lib("pdf");
    const { canvas, kind } = await compose(data, tpl, kindKey);
    const name = filename(data) + (kindKey && kindKey !== "full" ? "-" + kindKey : "");
    if (type === "png") {
      const a = document.createElement("a");
      a.download = name + ".png";
      a.href = canvas.toDataURL("image/png");
      a.click();
    } else {
      const pdf = new window.jspdf.jsPDF({ orientation: kind.orient, unit: "mm", format: "a4" });
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.96), "JPEG", 0, 0, kind.mmW, kind.mmH);
      pdf.save(name + ".pdf");
    }
  }

  async function print(data, tpl, kindKey = "full") {
    const { canvas, kind } = await compose(data, tpl, kindKey, 2.5);
    let host = document.getElementById("receiptPrintHost");
    if (!host) {
      host = document.createElement("div");
      host.id = "receiptPrintHost";
      document.body.appendChild(host);
    }
    host.style.width = kind.pageW + "px";
    host.style.height = kind.pageH + "px";
    host.innerHTML = "";
    const img = new Image();
    img.style.cssText = "display:block;width:100%;height:auto;";
    img.src = canvas.toDataURL("image/png");
    host.appendChild(img);
    let ps = document.getElementById("receiptPageStyle");
    if (!ps) {
      ps = document.createElement("style");
      ps.id = "receiptPageStyle";
      document.head.appendChild(ps);
    }
    ps.textContent = `@page { size: ${kind.pageCss}; margin: 0; }`;
    document.body.classList.add("receipt-printing");
    const done = () => {
      document.body.classList.remove("receipt-printing");
      host.remove();
      ps && ps.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    await new Promise((r) => { if (img.complete) r(); else { img.onload = img.onerror = r; } });
    setTimeout(() => window.print(), 80);
  }

  window.Receipt = { mount, download, print, build, abs, fmtDate, W, H, KINDS, kindOf };
})();
