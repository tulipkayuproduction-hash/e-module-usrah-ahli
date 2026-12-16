/* =========================================================
   E-MODUL USRAH AHLI - Aplikasi utama (vanilla JS, tanpa build)
   ========================================================= */
(function () {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const MODULES = (window.MODULES || []).sort((a, b) => a.no - b.no);
  const $app = document.getElementById("app");
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("emu_" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { localStorage.setItem("emu_" + k, JSON.stringify(v)); }
  };

  /* ---------------- State ---------------- */
  let user = null;        // { uid, id, email, nama, universiti, kos, tahun }
  let session = null;     // { uid, email, verified } daripada AUTH
  let progress = {};      // { m1: { pages:[...], best:0, attempts:0, passed:false, lastScore } }
  let reflections = {};
  function loadUserState(uid) {
    progress = LS.get("progress_" + uid, {});
    reflections = LS.get("reflections_" + uid, {});
    user = LS.get("profile_" + uid, null);
  }
  const profilePayload = () => ({ id: user.uid, email: user.email, nama: user.nama, universiti: user.universiti, kos: user.kos, tahun: user.tahun });
  let sheetQuestions = LS.get("sheetQuestions", null);

  const saveProgress = () => user && LS.set("progress_" + user.uid, progress);
  const P = (id) => (progress[id] = progress[id] || { pages: [], best: 0, attempts: 0, passed: false });

  /* ---------------- Utilities ---------------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const getModule = (id) => MODULES.find((m) => m.id === id);
  function toast(msg, ms = 2600) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), ms);
  }
  function confetti() {
    const colors = ["#0f766e", "#f59e0b", "#7c3aed", "#ef4444", "#22c55e", "#3b82f6"];
    for (let i = 0; i < 80; i++) {
      const c = document.createElement("i");
      c.className = "confetti";
      c.style.left = Math.random() * 100 + "vw";
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = 1.8 + Math.random() * 1.8 + "s";
      c.style.animationDelay = Math.random() * 0.4 + "s";
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 4200);
    }
  }
  function pagesOf(m) {
    const pages = [{ key: "obj", label: "Objektif" }];
    m.sections.forEach((s, i) => pages.push({ key: "s" + i, label: s.h }));
    pages.push({ key: "health", label: "🩺 Kesihatan" });
    pages.push({ key: "act", label: "🧩 Aktiviti" });
    pages.push({ key: "ref", label: "✍️ Refleksi" });
    return pages;
  }
  function moduleReadPct(m) {
    const total = pagesOf(m).length;
    return Math.round((P(m.id).pages.length / total) * 100);
  }
  function overall() {
    const passed = MODULES.filter((m) => P(m.id).passed).length;
    const read = MODULES.reduce((s, m) => s + moduleReadPct(m), 0) / (MODULES.length || 1);
    const totalBest = MODULES.reduce((s, m) => s + (P(m.id).best || 0), 0);
    return { passed, read: Math.round(read), totalBest };
  }

  /* ---------------- Backend (Google Apps Script) ---------------- */
  const API = {
    enabled() { return !!(CFG.APPS_SCRIPT_URL && /^https:\/\//.test(CFG.APPS_SCRIPT_URL)); },
    async get(action, params = {}) {
      if (!this.enabled()) throw new Error("API tidak dikonfigurasi");
      const q = new URLSearchParams({ action, ...params }).toString();
      const r = await fetch(CFG.APPS_SCRIPT_URL + "?" + q, { method: "GET" });
      return r.json();
    },
    async post(payload) {
      if (!this.enabled()) throw new Error("API tidak dikonfigurasi");
      // text/plain mengelakkan 'CORS preflight' pada Apps Script
      const r = await fetch(CFG.APPS_SCRIPT_URL, { method: "POST", body: JSON.stringify(payload) });
      return r.json();
    }
  };
  // Baris gilir luar talian
  function queue(payload) {
    const q = LS.get("queue", []);
    q.push({ ...payload, _t: Date.now() });
    LS.set("queue", q);
    flushQueue();
  }
  let flushing = false;
  async function flushQueue() {
    if (flushing || !API.enabled() || !navigator.onLine) return;
    flushing = true;
    let q = LS.get("queue", []);
    while (q.length) {
      try {
        const res = await API.post({ ...q[0], idToken: await AUTH.token() });
        if (!res || res.ok === false) throw new Error((res && res.error) || "Ralat");
        q.shift(); LS.set("queue", q);
      } catch (e) { break; }
    }
    flushing = false;
  }
  async function loadSheetQuestions() {
    if (!API.enabled() || !CFG.USE_SHEET_QUESTIONS || !navigator.onLine) return;
    try {
      const res = await API.get("questions");
      if (res && res.ok && res.data) { sheetQuestions = res.data; LS.set("sheetQuestions", sheetQuestions); }
    } catch (e) { /* guna soalan terbina */ }
  }
  function quizFor(m) {
    const sq = sheetQuestions && sheetQuestions[m.id];
    if (CFG.USE_SHEET_QUESTIONS && Array.isArray(sq) && sq.length >= 5) return sq;
    return m.quiz;
  }

  /* ---------------- Router ---------------- */
  const routes = [
    [/^#?\/?$/, renderHome],
    [/^#\/modul$/, renderModuleList],
    [/^#\/m\/(\w+)(?:\/(\d+))?$/, renderModule],
    [/^#\/kuiz\/(\w+)$/, renderQuiz],
    [/^#\/papan$/, renderLeaderboard],
    [/^#\/profil$/, renderProfile],
    [/^#\/sijil$/, renderCert]
  ];
  function router() {
    if (!user) return session ? null : renderAuth();
    const h = location.hash || "#/";
    document.querySelectorAll(".confetti").forEach((c) => c.remove());
    document.documentElement.style.setProperty("--mc", "#0f766e");
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) { fn(...m.slice(1)); setNav(h); window.scrollTo(0, 0); $app.focus({ preventScroll: true }); return; }
    }
    renderHome();
  }
  function setNav(h) {
    const key = h.startsWith("#/papan") ? "papan" : h.startsWith("#/profil") || h.startsWith("#/sijil") ? "profil" : h.startsWith("#/m") || h.startsWith("#/kuiz") ? "modul" : "home";
    document.querySelectorAll(".bottomnav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === key));
  }

  /* ---------------- Views ---------------- */
  function moduleCard(m) {
    const p = P(m.id); const pct = moduleReadPct(m);
    const badge = p.passed ? `<span class="badge ok">✔ Lulus ${p.best}/10</span>` : pct > 0 ? `<span class="badge go">Sedang dibaca ${pct}%</span>` : `<span class="badge">Belum mula</span>`;
    return `<a class="mcard" style="--c:${m.color}" href="#/m/${m.id}">
      <div class="top"><div class="ico">${m.icon}</div><div><div class="no">MODUL ${m.no} · ${esc(m.duration)}</div><h3>${esc(m.title)}</h3></div></div>
      <div class="bottom"><div class="row" style="margin-bottom:8px">${badge}</div><div class="progress" style="--mc:${m.color}"><i style="width:${pct}%"></i></div></div>
    </a>`;
  }

  function renderHome() {
    const o = overall();
    const next = MODULES.find((m) => !P(m.id).passed) || MODULES[0];
    $app.innerHTML = `
      <section class="hero">
        <h1>Assalamualaikum${user ? ", " + esc(user.nama.split(" ")[0]) : ""}! 👋</h1>
        <p>E-Modul Usrah Ahli: 6 tajuk teras tarbiyah dengan penerangan interaktif, kaitan bidang kesihatan dan kuiz 10 soalan bagi setiap modul.</p>
        <div class="stats">
          <div class="stat"><b>${o.passed}/${MODULES.length}</b><small>Modul lulus</small></div>
          <div class="stat"><b>${o.read}%</b><small>Bacaan</small></div>
          <div class="stat"><b>${o.totalBest}</b><small>Jumlah markah</small></div>
        </div>
      </section>
      <div class="card row">
        <div><div class="muted" style="font-size:.85rem">Sambung pembelajaran</div><b>${next.icon} Modul ${next.no}: ${esc(next.title)}</b></div>
        <span class="spacer"></span>
        <a class="btn" style="--mc:${next.color}" href="#/m/${next.id}">Teruskan ▶</a>
      </div>
      ${o.passed === MODULES.length ? `<div class="card row" style="background:#fffbeb"><b>🎉 Tahniah! Anda telah lulus semua modul.</b><span class="spacer"></span><a class="btn" href="#/sijil">Lihat Sijil</a></div>` : ""}
      <h2>Senarai Modul</h2>
      <div class="grid">${MODULES.map(moduleCard).join("")}</div>
      <div class="card" style="margin-top:16px">
        <h3>📌 Cara menggunakan</h3>
        <ol class="muted" style="margin:0;padding-left:20px">
          <li>Baca setiap halaman modul (objektif, isi, kaitan kesihatan, aktiviti dan refleksi).</li>
          <li>Jawab kuiz 10 soalan di hujung modul. Markah lulus: ${CFG.PASS_PERCENT || 70}%.</li>
          <li>Markah dihantar ke Google Sheet penganjur dan dipaparkan di papan kedudukan.</li>
          <li>Lulus semua modul untuk mendapatkan sijil penyertaan.</li>
        </ol>
      </div>`;
  }

  function renderModuleList() {
    $app.innerHTML = `<h1>📚 Modul</h1><p class="muted">Pilih modul untuk mula belajar. Modul boleh diikuti mengikut sebarang turutan.</p><div class="grid">${MODULES.map(moduleCard).join("")}</div>`;
  }

  /* ---- block renderers ---- */
  const TABS = [];
  function renderBlock(b) {
    switch (b.type) {
      case "text": return `<p>${b.html}</p>`;
      case "quote": return `<blockquote class="quote">“${esc(b.text)}”<cite>(${esc(b.src)})</cite></blockquote>`;
      case "callout": return `<div class="callout ${b.tone || "info"}">${b.html}</div>`;
      case "list": return `<ul class="list">${b.items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
      case "cards": return `<div class="flips">${b.items.map((c) => `<button class="flip" type="button" aria-label="Kad: ${esc(c.front)}"><div class="in"><div class="f">${c.front}</div><div class="b">${c.back}</div></div></button>`).join("")}</div>`;
      case "accordion": return b.items.map((a) => `<details class="acc"><summary>${a.t}</summary><div class="body">${a.d}</div></details>`).join("");
      case "steps": return `<div class="steps">${b.items.map((s) => `<div class="step"><b>${s.t}</b><small>${s.d}</small></div>`).join("")}</div>`;
      case "tabs": return `<div class="tabs"><div class="tabbar">${b.items.map((t, i) => `<button type="button" class="${i === 0 ? "on" : ""}" data-i="${i}">${t.t}</button>`).join("")}</div><div class="tabpanel">${b.items[0].d}</div></div>`.replace('<div class="tabs">', `<div class="tabs" data-k="${TABS.push(b.items.map((t) => t.d)) - 1}">`);
      default: return "";
    }
  }
  function wireBlocks(root) {
    root.querySelectorAll(".flip").forEach((f) => f.addEventListener("click", () => f.classList.toggle("on")));
    root.querySelectorAll(".tabs").forEach((tb) => {
      const data = TABS[+tb.dataset.k];
      tb.querySelectorAll(".tabbar button").forEach((btn) => btn.addEventListener("click", () => {
        tb.querySelectorAll(".tabbar button").forEach((x) => x.classList.remove("on"));
        btn.classList.add("on");
        tb.querySelector(".tabpanel").innerHTML = data[+btn.dataset.i];
      }));
    });
  }

  function renderModule(id, pageStr) {
    const m = getModule(id);
    if (!m) return renderHome();
    document.documentElement.style.setProperty("--mc", m.color);
    const pages = pagesOf(m);
    let idx = Math.min(Math.max(parseInt(pageStr || "0", 10) || 0, 0), pages.length - 1);
    const p = P(m.id);
    if (!p.pages.includes(pages[idx].key)) { p.pages.push(pages[idx].key); saveProgress(); }
    const pg = pages[idx];
    let body = "";
    if (pg.key === "obj") {
      body = `<h2>🎯 Objektif Pembelajaran</h2>
        <p>Selepas mengikuti modul ini, ahli dapat:</p>
        <ul class="list">${m.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
        ${m.author ? `<p class="muted" style="font-size:.85rem">Rujukan asal: ${esc(m.author)}</p>` : ""}
        <div class="callout tip">Modul ini mengandungi <b>${m.sections.length} bahagian isi</b>, satu bahagian <b>kaitan kesihatan</b>, aktiviti interaktif, refleksi dan <b>kuiz 10 soalan</b>.</div>`;
    } else if (pg.key.startsWith("s")) {
      const s = m.sections[+pg.key.slice(1)];
      body = `<h2>${esc(s.h)}</h2>${s.blocks.map(renderBlock).join("")}`;
    } else if (pg.key === "health") {
      const h = m.health;
      body = `<div class="health-hero"><div style="font-size:.8rem;opacity:.9">🩺 KAITAN BIDANG KESIHATAN</div><h2>${esc(h.title)}</h2><p style="margin:0">${esc(h.intro)}</p></div>
        <div class="hgrid">${h.points.map((x) => `<div class="hpoint"><div class="i">${x.icon}</div><b>${x.t}</b><p>${x.d}</p></div>`).join("")}</div>
        <div class="case"><h3>📝 ${esc(h.caseStudy.t)}</h3><p>${esc(h.caseStudy.d)}</p>
          <details class="acc"><summary>Lihat cadangan jawapan</summary><div class="body">${esc(h.caseStudy.a)}</div></details></div>
        <p class="muted" style="font-size:.78rem;margin-top:10px">Nota: Maklumat kesihatan ini bersifat pendidikan umum dan bukan pengganti nasihat doktor.</p>`;
    } else if (pg.key === "act") {
      body = `<h2>🧩 ${esc(m.activity.title)}</h2><p class="muted">Tekan satu item di kiri, kemudian padanannya di kanan.</p><div id="match"></div><p id="matchMsg" class="center" style="font-weight:700"></p>`;
    } else if (pg.key === "ref") {
      body = `<h2>✍️ Refleksi Diri</h2><div class="callout info">${esc(m.reflection)}</div>
        <textarea id="refText" rows="6" placeholder="Tulis refleksi anda di sini...">${esc(reflections[m.id] || "")}</textarea>
        <div class="row" style="margin-top:10px"><button class="btn btn-ghost" id="saveRef">💾 Simpan refleksi</button></div>
        <div class="card center" style="margin-top:18px;background:color-mix(in srgb,var(--mc) 8%,#fff)">
          <h3>Sedia untuk kuiz?</h3><p class="muted">10 soalan · Markah lulus ${CFG.PASS_PERCENT || 70}% · Markah terbaik: ${p.best}/10</p>
          <a class="btn" href="#/kuiz/${m.id}">📝 Mula Kuiz Modul ${m.no}</a>
        </div>`;
    }
    $app.innerHTML = `
      <div class="mhead"><div class="ico">${m.icon}</div><div><small>MODUL ${m.no} · ${esc(m.duration)}</small><h1 style="margin:0">${esc(m.title)}</h1></div></div>
      <div class="progress" style="margin:6px 0 10px"><i style="width:${moduleReadPct(m)}%"></i></div>
      <div class="stepper">${pages.map((x, i) => `<button type="button" data-i="${i}" class="${i === idx ? "cur" : p.pages.includes(x.key) ? "done" : ""}">${i + 1}. ${esc(x.label.length > 26 ? x.label.slice(0, 24) + "…" : x.label)}</button>`).join("")}</div>
      <article class="card page">${body}</article>
      <div class="pager noprint">
        ${idx > 0 ? `<a class="btn btn-ghost" href="#/m/${m.id}/${idx - 1}">◀ Sebelum</a>` : `<a class="btn btn-ghost" href="#/modul">◀ Modul</a>`}
        ${idx < pages.length - 1 ? `<a class="btn" href="#/m/${m.id}/${idx + 1}">Seterusnya ▶</a>` : `<a class="btn" href="#/kuiz/${m.id}">📝 Kuiz</a>`}
      </div>`;
    $app.querySelectorAll(".stepper button").forEach((b) => b.addEventListener("click", () => (location.hash = `#/m/${m.id}/${b.dataset.i}`)));
    const cur = $app.querySelector(".stepper .cur"); if (cur) cur.scrollIntoView({ inline: "center", block: "nearest" });
    wireBlocks($app);
    if (pg.key === "act") buildMatch(m);
    if (pg.key === "ref") {
      document.getElementById("saveRef").addEventListener("click", () => {
        const t = document.getElementById("refText").value.trim();
        reflections[m.id] = t; LS.set("reflections_" + user.uid, reflections);
        if (t && user) queue({ action: "reflection", ...profilePayload(), modulId: m.id, modul: m.title, refleksi: t });
        toast("Refleksi disimpan ✔");
      });
    }
  }

  function buildMatch(m) {
    const pairs = m.activity.pairs.map((p, i) => ({ i, l: p[0], r: p[1] }));
    const left = shuffle(pairs), right = shuffle(pairs);
    const el = document.getElementById("match");
    el.innerHTML = `<div class="match"><div class="col">${left.map((p) => `<button type="button" class="mt" data-side="l" data-i="${p.i}">${esc(p.l)}</button>`).join("")}</div>
      <div class="col">${right.map((p) => `<button type="button" class="mt" data-side="r" data-i="${p.i}">${esc(p.r)}</button>`).join("")}</div></div>`;
    let sel = null, done = 0, tries = 0;
    el.querySelectorAll(".mt").forEach((b) => b.addEventListener("click", () => {
      if (b.classList.contains("ok")) return;
      if (!sel || sel.dataset.side === b.dataset.side) {
        el.querySelectorAll(`.mt[data-side="${b.dataset.side}"]`).forEach((x) => x.classList.remove("sel"));
        sel = b; b.classList.add("sel"); return;
      }
      tries++;
      if (sel.dataset.i === b.dataset.i) {
        sel.classList.remove("sel"); sel.classList.add("ok"); b.classList.add("ok"); done++;
        if (done === pairs.length) {
          document.getElementById("matchMsg").textContent = `🎉 Hebat! Semua dipadankan dalam ${tries} cubaan.`;
          confetti();
        }
      } else {
        const a = sel; [a, b].forEach((x) => { x.classList.add("no"); setTimeout(() => x.classList.remove("no", "sel"), 400); });
      }
      sel = null;
    }));
  }

  /* ---------------- Quiz ---------------- */
  function renderQuiz(id) {
    const m = getModule(id);
    if (!m) return renderHome();
    if (!user) return askUser(() => renderQuiz(id));
    document.documentElement.style.setProperty("--mc", m.color);
    const bank = quizFor(m).slice(0, 10).map((q) => {
      const opts = shuffle(q.o.map((t, i) => ({ t, right: i === q.a })));
      return { q: q.q, opts, e: q.e };
    });
    const qs = shuffle(bank);
    const state = { i: 0, score: 0, answers: [], start: Date.now() };

    function show() {
      const q = qs[state.i];
      $app.innerHTML = `<div class="qwrap">
        <div class="mhead"><div class="ico">${m.icon}</div><div><small>KUIZ MODUL ${m.no}</small><h2 style="margin:0">${esc(m.short)}</h2></div></div>
        <div class="qmeta"><span>Soalan ${state.i + 1} / ${qs.length}</span><span>Markah: ${state.score}</span></div>
        <div class="progress"><i style="width:${(state.i / qs.length) * 100}%"></i></div>
        <div class="card" style="margin-top:12px">
          <div class="qtext">${esc(q.q)}</div>
          ${q.opts.map((o, i) => `<button class="opt" data-i="${i}"><span class="k">${"ABCD"[i]}</span><span>${esc(o.t)}</span></button>`).join("")}
          <div id="exp"></div>
        </div>
        <div class="row"><a class="btn btn-ghost btn-sm" href="#/m/${m.id}">✕ Keluar</a><span class="spacer"></span><button class="btn" id="nextQ" hidden>${state.i === qs.length - 1 ? "Lihat Keputusan" : "Seterusnya ▶"}</button></div>
      </div>`;
      $app.querySelectorAll(".opt").forEach((b) => b.addEventListener("click", () => {
        const pick = q.opts[+b.dataset.i];
        $app.querySelectorAll(".opt").forEach((x, i) => { x.disabled = true; if (q.opts[i].right) x.classList.add("right"); });
        if (!pick.right) b.classList.add("wrong"); else state.score++;
        state.answers.push({ q: q.q, pick: pick.t, right: pick.right, correct: q.opts.find((o) => o.right).t });
        document.getElementById("exp").innerHTML = `<div class="explain ${pick.right ? "ok" : "bad"}">${pick.right ? "✅ Betul!" : "❌ Kurang tepat."} ${esc(q.e || "")}</div>`;
        const n = document.getElementById("nextQ"); n.hidden = false; n.focus();
      }));
      document.getElementById("nextQ").addEventListener("click", () => {
        state.i++;
        if (state.i < qs.length) show(); else finish();
      });
    }

    function finish() {
      const total = qs.length;
      const pct = Math.round((state.score / total) * 100);
      const pass = pct >= (CFG.PASS_PERCENT || 70);
      const secs = Math.round((Date.now() - state.start) / 1000);
      const p = P(m.id);
      p.attempts++; p.lastScore = state.score;
      const newBest = state.score > p.best;
      if (newBest) p.best = state.score;
      if (pass) p.passed = true;
      if (pass && !p.passedAt) p.passedAt = new Date().toISOString();
      saveProgress();
      queue({ action: "score", ...profilePayload(), modulId: m.id, modul: m.title, markah: state.score, jumlah: total, peratus: pct, lulus: pass, masaSaat: secs, cubaan: p.attempts,
        jawapan: state.answers.map((a, i) => `${i + 1}:${a.right ? "B" : "S"}`).join(" ") });
      if (pass) confetti();
      $app.innerHTML = `<div class="qwrap">
        <div class="card result">
          <h2>${pass ? "🎉 Tahniah, anda lulus!" : "💪 Cuba lagi!"}</h2>
          <div class="ring" style="--p:${pct}"><div>${state.score}/${total}</div></div>
          <p><b>${pct}%</b> · Masa ${Math.floor(secs / 60)}m ${secs % 60}s · Cubaan ke-${p.attempts}${newBest ? " · <b>Rekod baharu!</b>" : ""}</p>
          <p class="muted">${API.enabled() ? (navigator.onLine ? "Markah dihantar ke Google Sheet." : "Luar talian: markah akan dihantar apabila ada internet.") : "Markah disimpan dalam peranti ini."}</p>
          <div class="row" style="justify-content:center">
            <a class="btn btn-ghost" href="#/kuiz/${m.id}" id="retry">↻ Ulang kuiz</a>
            ${(() => { const nx = MODULES.find((x) => x.no === m.no + 1); return nx ? `<a class="btn" href="#/m/${nx.id}">Modul ${nx.no} ▶</a>` : `<a class="btn" href="#/papan">🏆 Kedudukan</a>`; })()}
          </div>
        </div>
        <div class="card"><h3>Semakan Jawapan</h3><ol class="review">${state.answers.map((a) => `<li>${a.right ? "✅" : "❌"} ${esc(a.q)}<br><small class="muted">Jawapan anda: ${esc(a.pick)}${a.right ? "" : ` · Betul: <b>${esc(a.correct)}</b>`}</small></li>`).join("")}</ol></div>
      </div>`;
      document.getElementById("retry").addEventListener("click", (e) => { e.preventDefault(); renderQuiz(m.id); });
    }
    show();
  }

  /* ---------------- Leaderboard ---------------- */
  async function renderLeaderboard() {
    const cached = LS.get("leaderboard", null);
    const draw = (rows, note) => {
      $app.innerHTML = `<h1>🏆 Papan Kedudukan</h1><p class="muted">${note}</p>
        <div class="card" style="padding:6px 10px;overflow-x:auto">${rows && rows.length ? `<table class="lb"><thead><tr><th>#</th><th>Nama</th><th>Universiti</th><th>Lulus</th><th>Markah</th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr class="${user && r.id === user.id ? "me" : ""}"><td>${i < 3 ? `<span class="medal">${["🥇", "🥈", "🥉"][i]}</span>` : i + 1}</td><td>${esc(r.nama)}</td><td>${esc(r.universiti)}</td><td>${r.lulus}/${MODULES.length}</td><td><b>${r.jumlah}</b></td></tr>`).join("")}
        </tbody></table>` : `<p class="center muted" style="padding:20px">Belum ada data.</p>`}</div>`;
    };
    if (!API.enabled()) {
      const o = overall();
      return draw(user ? [{ id: user.id, nama: user.nama, universiti: user.universiti, lulus: o.passed, jumlah: o.totalBest }] : [], "Papan kedudukan bersama akan aktif selepas URL Apps Script ditetapkan dalam js/config.js. Buat masa ini hanya markah anda dipaparkan.");
    }
    draw(cached, cached ? "Memuatkan data terkini..." : "Memuatkan...");
    try {
      await flushQueue();
      const res = await API.get("leaderboard");
      if (res && res.ok) { LS.set("leaderboard", res.data); draw(res.data, `Dikemas kini: ${new Date().toLocaleString("ms-MY")}. Markah = jumlah markah terbaik setiap modul.`); }
    } catch (e) { draw(cached, "Luar talian: memaparkan data simpanan terakhir."); }
  }

  /* ---------------- Profile ---------------- */
  function renderProfile() {
    const o = overall();
    $app.innerHTML = `<h1>👤 Profil</h1>
      <div class="card">${user ? `<p><b>${esc(user.nama)}</b><br><span class="muted">${esc(user.email)}</span></p>
        <table class="lb"><tr><td>Universiti</td><td>${esc(user.universiti)}</td></tr><tr><td>Kos pengajian</td><td>${esc(user.kos)}</td></tr><tr><td>Tahun pengajian</td><td>${esc(user.tahun)}</td></tr></table>
        ${session && session.verified === false ? `<div class="callout warn">Emel anda belum disahkan. Semak peti masuk (atau folder spam). <button class="btn btn-sm btn-ghost" id="reverify">Hantar semula</button></div>` : ""}
        <div class="row" style="margin-top:12px"><button class="btn btn-ghost btn-sm" id="editUser">✏️ Kemas kini profil</button><button class="btn btn-ghost btn-sm" id="logout" style="--mc:#dc2626">⎋ Log keluar</button></div>` : ""}</div>
      <div class="card"><h3>Kemajuan</h3>
        <table class="lb"><thead><tr><th>Modul</th><th>Bacaan</th><th>Terbaik</th><th>Status</th></tr></thead><tbody>
        ${MODULES.map((m) => { const p = P(m.id); return `<tr><td>${m.icon} ${esc(m.short)}</td><td>${moduleReadPct(m)}%</td><td>${p.best}/10</td><td>${p.passed ? "✔ Lulus" : p.attempts ? "Belum lulus" : "-"}</td></tr>`; }).join("")}
        </tbody></table>
        <div class="row" style="margin-top:12px">${o.passed === MODULES.length ? `<a class="btn" href="#/sijil">🎓 Sijil</a>` : `<span class="muted">Lulus semua ${MODULES.length} modul untuk membuka sijil.</span>`}</div>
      </div>
      <div class="card"><h3>Tetapan</h3>
        <p class="muted" style="font-size:.85rem">Sambungan Google Sheet: ${API.enabled() ? "✅ Aktif" : "⚠️ Belum ditetapkan (mod luar talian)"} · Data dalam baris gilir: ${LS.get("queue", []).length}</p>
        <div class="row"><button class="btn btn-ghost btn-sm" id="sync">🔄 Segerak sekarang</button><button class="btn btn-ghost btn-sm" id="reset" style="--mc:#dc2626">🗑 Set semula kemajuan</button></div>
      </div>`;
    document.getElementById("editUser").addEventListener("click", () => askUser(renderProfile, true));
    document.getElementById("logout").addEventListener("click", async () => { await AUTH.signOut(); location.hash = "#/"; });
    const rv = document.getElementById("reverify"); if (rv) rv.addEventListener("click", async () => { try { await AUTH.resendVerify(); toast("Emel pengesahan dihantar"); } catch (e) { toast(AUTH.friendly(e)); } });
    if (AUTH.mode === "demo") document.querySelector(".card").insertAdjacentHTML("beforeend", `<p class="muted" style="font-size:.8rem">Mod demo: akaun disimpan dalam peranti ini sahaja.</p>`);
    document.getElementById("sync").addEventListener("click", async () => { await flushQueue(); await loadSheetQuestions(); toast("Segerak selesai"); renderProfile(); });
    document.getElementById("reset").addEventListener("click", () => {
      if (confirm("Padam semua kemajuan dan markah dalam peranti ini?")) { progress = {}; saveProgress(); reflections = {}; LS.set("reflections_" + user.uid, {}); toast("Kemajuan diset semula"); renderProfile(); }
    });
  }

  function renderCert() {
    const o = overall();
    if (!user || o.passed < MODULES.length) {
      $app.innerHTML = `<div class="card center"><h2>🎓 Sijil belum dibuka</h2><p class="muted">Lulus semua ${MODULES.length} modul (${o.passed} setakat ini) untuk mendapatkan sijil.</p><a class="btn" href="#/modul">Ke Modul</a></div>`;
      return;
    }
    const date = new Date().toLocaleDateString("ms-MY", { day: "numeric", month: "long", year: "numeric" });
    $app.innerHTML = `<div class="cert">
        <div style="font-size:2.4rem">🕌</div>
        <h1>SIJIL PENYERTAAN</h1>
        <p>Dengan ini disahkan bahawa</p>
        <div class="nm">${esc(user.nama)}</div>
        <p>${esc(user.kos)}, ${esc(user.universiti)}</p>
        <p>telah berjaya menamatkan <b>E-Modul ${esc(CFG.ORG_NAME || "Usrah Ahli")}</b></p>
        <table>${MODULES.map((m) => `<tr><td>Modul ${m.no}</td><td>${esc(m.title)}</td><td><b>${P(m.id).best}/10</b></td></tr>`).join("")}</table>
        <p style="margin-top:18px">${date}</p>
      </div>
      <div class="row noprint" style="justify-content:center;margin-top:14px"><button class="btn" onclick="window.print()">🖨 Cetak / Simpan PDF</button></div>`;
  }

  /* ---------------- Log masuk & pendaftaran ---------------- */
  const UNIVERSITI = ["Universiti Malaya (UM)", "Universiti Kebangsaan Malaysia (UKM)", "Universiti Putra Malaysia (UPM)", "Universiti Sains Malaysia (USM)", "Universiti Teknologi Malaysia (UTM)",
    "Universiti Islam Antarabangsa Malaysia (UIAM)", "Universiti Teknologi MARA (UiTM)", "Universiti Utara Malaysia (UUM)", "Universiti Sains Islam Malaysia (USIM)", "Universiti Malaysia Sabah (UMS)",
    "Universiti Malaysia Sarawak (UNIMAS)", "Universiti Pendidikan Sultan Idris (UPSI)", "Universiti Sultan Zainal Abidin (UniSZA)", "Universiti Malaysia Terengganu (UMT)", "Universiti Tun Hussein Onn Malaysia (UTHM)",
    "Universiti Teknikal Malaysia Melaka (UTeM)", "Universiti Malaysia Pahang Al-Sultan Abdullah (UMPSA)", "Universiti Malaysia Perlis (UniMAP)", "Universiti Malaysia Kelantan (UMK)", "Universiti Pertahanan Nasional Malaysia (UPNM)"];
  const TAHUN = ["Asasi / Matrikulasi", "Tahun 1", "Tahun 2", "Tahun 3", "Tahun 4", "Tahun 5", "Tahun 6", "Pascasiswazah", "Telah tamat pengajian"];

  function saveProfile(p, send) {
    user = { uid: session.uid, id: session.uid, email: session.email, nama: p.nama, universiti: p.universiti, kos: p.kos, tahun: p.tahun, daftar: p.daftar || new Date().toISOString() };
    LS.set("profile_" + session.uid, user);
    if (send) queue({ action: "register", ...profilePayload() });
  }

  function profileFields(p) {
    p = p || {};
    return `<label for="fNama">Nama penuh *</label><input id="fNama" required maxlength="80" autocomplete="name" value="${esc(p.nama || "")}" />
      <label for="fUni">Universiti *</label><input id="fUni" required maxlength="100" list="uniList" value="${esc(p.universiti || "")}" placeholder="Pilih atau taip nama universiti" />
      <datalist id="uniList">${UNIVERSITI.map((u) => `<option value="${esc(u)}">`).join("")}</datalist>
      <label for="fKos">Kos pengajian *</label><input id="fKos" required maxlength="100" value="${esc(p.kos || "")}" placeholder="cth: Ijazah Sarjana Muda Kejururawatan" />
      <label for="fTahun">Tahun pengajian *</label><select id="fTahun" required><option value="">Pilih tahun</option>${TAHUN.map((t) => `<option ${p.tahun === t ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  }
  const readProfile = (root) => ({
    nama: root.querySelector("#fNama").value.trim(), universiti: root.querySelector("#fUni").value.trim(),
    kos: root.querySelector("#fKos").value.trim(), tahun: root.querySelector("#fTahun").value
  });

  function renderAuth(tab) {
    tab = tab || "masuk";
    document.documentElement.style.setProperty("--mc", "#0f766e");
    $app.innerHTML = `<div class="auth">
      <section class="hero" style="text-align:center">
        <img src="icons/icon-192.png" alt="" width="64" height="64" style="border-radius:16px;background:#fff" />
        <h1 style="margin-top:10px">E-Modul Usrah Ahli</h1>
        <p>6 modul tarbiyah interaktif dengan kuiz dan kaitan bidang kesihatan.</p>
      </section>
      <div class="card">
        <div class="tabbar authtabs"><button type="button" data-t="masuk" class="${tab === "masuk" ? "on" : ""}">Log Masuk</button><button type="button" data-t="daftar" class="${tab === "daftar" ? "on" : ""}">Daftar Akaun</button></div>
        ${tab === "masuk" ? `<form id="fAuth" autocomplete="on">
            <label for="fEmail">Emel</label><input id="fEmail" type="email" required autocomplete="email" inputmode="email" />
            <label for="fPw">Kata laluan</label><input id="fPw" type="password" required autocomplete="current-password" />
            <p id="authErr" class="autherr" role="alert"></p>
            <button class="btn btn-block" type="submit">Log Masuk</button>
            <p class="center"><a href="#" id="forgot">Lupa kata laluan?</a></p>
          </form>` : `<form id="fAuth" autocomplete="on">
            ${profileFields()}
            <label for="fEmail">Emel *</label><input id="fEmail" type="email" required autocomplete="email" inputmode="email" />
            <label for="fPw">Kata laluan * (min. 6 aksara)</label><input id="fPw" type="password" required minlength="6" autocomplete="new-password" />
            <label for="fPw2">Sahkan kata laluan *</label><input id="fPw2" type="password" required minlength="6" autocomplete="new-password" />
            <p id="authErr" class="autherr" role="alert"></p>
            <button class="btn btn-block" type="submit">Daftar & Mula Belajar</button>
          </form>`}
        ${AUTH.mode === "demo" ? `<p class="muted center" style="font-size:.8rem">Mod demo: Firebase belum disambungkan, akaun disimpan dalam peranti ini sahaja.</p>` : ""}
      </div></div>`;
    $app.querySelectorAll(".authtabs button").forEach((b) => b.addEventListener("click", () => renderAuth(b.dataset.t)));
    const form = document.getElementById("fAuth"), err = document.getElementById("authErr");
    const btn = form.querySelector('button[type="submit"]');
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = "";
      const email = form.querySelector("#fEmail").value.trim(), pw = form.querySelector("#fPw").value;
      btn.disabled = true;
      try {
        if (tab === "masuk") {
          await AUTH.signIn(email, pw);
        } else {
          const p = readProfile(form);
          if (!p.nama || !p.universiti || !p.kos || !p.tahun) throw new Error("Sila lengkapkan semua maklumat.");
          if (pw !== form.querySelector("#fPw2").value) throw new Error("Kata laluan tidak sepadan.");
          LS.set("pendingProfile", { ...p, email: email.toLowerCase() });
          await AUTH.signUp(email, pw, p);
          if (AUTH.mode === "firebase") toast("Akaun dicipta. Emel pengesahan telah dihantar.", 4000);
        }
      } catch (ex) {
        err.textContent = AUTH.friendly(ex); btn.disabled = false;
      }
    });
    const fg = document.getElementById("forgot");
    if (fg) fg.addEventListener("click", async (e) => {
      e.preventDefault();
      const email = form.querySelector("#fEmail").value.trim();
      if (!email) { err.textContent = "Masukkan emel anda dahulu, kemudian tekan 'Lupa kata laluan'."; return; }
      try { await AUTH.reset(email); err.textContent = ""; toast("Pautan set semula kata laluan dihantar ke " + email, 4500); }
      catch (ex) { err.textContent = AUTH.friendly(ex); }
    });
  }

  /* Borang profil (lengkapkan / kemas kini) */
  function askUser(after, editing) {
    const o = document.createElement("div");
    o.className = "overlay";
    o.innerHTML = `<form class="modal" autocomplete="on">
      <h2 class="center">${editing ? "Kemas kini profil" : "Lengkapkan profil anda"}</h2>
      <p class="muted center" style="margin-top:0">${esc(session ? session.email : "")}</p>
      ${profileFields(user)}
      <div class="row" style="margin-top:16px">${editing ? `<button type="button" class="btn btn-ghost" id="fCancel">Batal</button>` : ""}<span class="spacer"></span><button class="btn" type="submit">Simpan</button></div>
    </form>`;
    document.body.appendChild(o);
    o.querySelector("#fNama").focus();
    const c = o.querySelector("#fCancel"); if (c) c.addEventListener("click", () => o.remove());
    o.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const p = readProfile(o);
      if (!p.nama || !p.universiti || !p.kos || !p.tahun) return;
      saveProfile({ ...p, daftar: user && user.daftar }, true);
      o.remove(); toast("Profil disimpan ✔");
      if (after) after();
    });
  }

  /* ---------------- PWA ---------------- */
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); deferredPrompt = e;
    const b = document.getElementById("installBtn"); b.hidden = false;
    b.onclick = async () => { b.hidden = true; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; };
  });
  function netUI() {
    document.getElementById("netStatus").hidden = navigator.onLine;
    if (navigator.onLine) flushQueue();
  }
  window.addEventListener("online", netUI);
  window.addEventListener("offline", netUI);
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  /* ---------------- Boot ---------------- */
  window.addEventListener("hashchange", router);
  netUI();
  AUTH.onChange(async (u) => {
    session = u;
    document.body.classList.toggle("noauth", !u);
    document.querySelectorAll(".overlay").forEach((o) => o.remove());
    if (!u) { user = null; progress = {}; reflections = {}; return renderAuth(); }
    loadUserState(u.uid);
    if (!user) {
      const pending = LS.get("pendingProfile", null);
      if (pending && pending.email === (u.email || "").toLowerCase()) { saveProfile(pending, true); LS.set("pendingProfile", null); }
      else {
        try {
          if (API.enabled()) {
            const res = await API.post({ action: "getProfile", id: u.uid, email: u.email, idToken: await AUTH.token() });
            if (res && res.ok && res.data) saveProfile(res.data, false);
          }
        } catch (e) { /* abaikan */ }
      }
    }
    if (!user) { $app.innerHTML = ""; return askUser(() => router(), false); }
    router();
    loadSheetQuestions();
    flushQueue();
  });
})();
