/* Disegna le parti dinamiche del sito a partire da data/site-data.js. */
(() => {
  const data = window.SITE_DATA;
  if (!data) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // accetta solo http(s), mailto o percorsi relativi (niente javascript:)
  const safeUrl = (u) => (/^(?:https?:|mailto:)/i.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u || "") ? encodeURI(decodeURI(u || "#")) : "#");
  const fmt = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? String(d).slice(0, 10) : d); // date in formato AAAA-MM-GG
  const when = (d) => (d ? `<time datetime="${esc(d)}">${fmt(d)}</time>` : "");
  const langAttr = (l) => (l ? ` lang="${esc(l)}"` : "");
  const NEWTAB = '<span class="sr-only"> (si apre in una nuova scheda)</span>';
  const external = (u) => /^https?:/i.test(u);

  /* ---------- tappe e documenti (home) ---------- */
  const stages = $("stages");
  if (stages) {
    /* Lo stato di una tappa si ricava da quelle già attive: PoC e RTB appartengono alla stessa revisione.
       È «Conclusa» quando è attiva una tappa di una revisione successiva, altrimenti è «In corso». */
    const REVISION = { candidatura: 0, rtb: 1, poc: 1, pb: 2 };
    const rev = (b) => REVISION[b.id] ?? 0;
    const all = data.baselines, open = all.filter((b) => b.visible !== false);
    const last = Math.max(...open.map(rev));
    const stateOf = (b) => (b.visible === false ? "Da pubblicare" : rev(b) < last ? "Conclusa" : "In corso");
    const squares = (n) => `<svg aria-hidden="true" focusable="false" width="76" height="16" viewBox="0 0 76 16">${[0, 1, 2, 3].map((i) => `<rect x="${1 + 20 * i}" y="1" width="14" height="14" stroke-width="2" fill="${i < n ? "#41837b" : "none"}" stroke="${i < n ? "#41837b" : "#8fb0a9"}"/>`).join("")}</svg>`;
    const HEADING = { candidatura: "Documenti della candidatura", rtb: "Documenti della RTB", poc: "Documenti del PoC", pb: "Documenti della PB" };

    /* Tipi di documento per i filtri. Le altre categorie si chiamano già come il loro filtro. */
    const FILTERS = { "Generale": "Documenti", "Diario di bordo": "Diari di bordo" };
    const typeOf = (it) => (it.cat === "Diapositive" && /^Diario di bordo\b/.test(it.name) ? "Diario di bordo" : it.cat);
    const many = (t) => FILTERS[t] || t;
    /* Dai nomi creati dalla sincronizzazione si toglie la data, che ha già una colonna. Un nome scritto dal pannello resta com'è. */
    const shortName = (it) => {
      const n = it.name; let m;
      if (!it.sorgente || it.nomeManuale || !it.date) return { text: n };
      if ((m = /^(Verbale interno|Diario di bordo) \d{4}-\d{2}-\d{2}$/.exec(n))) return { text: m[1] };
      if ((m = /^Verbale esterno \d{4}-\d{2}-\d{2} (.+?)( firmato)?$/.exec(n))) return { text: `Verbale esterno, ${m[1]}`, signed: !!m[2] };
      return { text: n };
    };
    const version = (v) => (/^\d+\.\d+/.test(v || "") ? v : ""); // i diari hanno un codice interno, non una versione
    const count = (n) => (n ? `${n} ${n === 1 ? "documento" : "documenti"}` : "Nessun documento");
    const order = (x, y) => (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0) || (y.date || "").localeCompare(x.date || "") || x.name.localeCompare(y.name, "it");
    const typeRank = (t) => { const i = (data.categories || []).indexOf(t === "Diario di bordo" ? "Diapositive" : t); return i < 0 ? 99 : i; };

    let stage = open.filter((b) => rev(b) === last)[0] || null, type = "";
    stages.innerHTML = all.map((b) => {
      const state = stateOf(b), items = b.items || [];
      const inner = `${squares({ "Conclusa": 4, "In corso": 2 }[state] || 0)}<b${langAttr(b.titleLang)}>${esc(b.title)}</b><small><span>${state}</span><span>${b.visible === false ? "Nessun documento" : count(items.length)}</span></small>`;
      return b.visible === false ? `<div class="stage" id="${esc(b.id)}">${inner}</div>`
        : `<button type="button" class="stage" id="${esc(b.id)}" data-stage="${esc(b.id)}" aria-pressed="false">${inner}</button>`;
    }).join("");

    const row = (it) => {
      const url = safeUrl(it.url), file = /\.pdf($|[?#])/i.test(it.url || "") ? "PDF" : "Link", n = shortName(it);
      return `<tr role="row"><td role="cell" class="mono">${when(it.date)}</td><th role="rowheader" scope="row"><span class="name"><span>${esc(n.text)}</span>${it.pinned ? '<span class="tag tag-pin">In evidenza</span>' : ""}${n.signed ? '<span class="tag">Firmato</span>' : ""}</span></th>` +
        `<td role="cell" class="mono">${esc(version(it.versione))}</td>` +
        `<td role="cell" class="file"><a href="${esc(url)}" target="_blank" rel="noopener">${file}<span class="sr-only">: ${esc(it.name)}</span>${NEWTAB}</a></td></tr>`;
    };
    const render = () => {
      $("docs").hidden = !stage;
      if (!stage) return;
      stages.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.stage === stage.id)));
      const items = [...(stage.items || [])].sort(order);
      const types = [...new Set(items.map(typeOf))].sort((x, y) => typeRank(x) - typeRank(y));
      const list = items.filter((it) => !type || typeOf(it) === type);
      $("h-doc").textContent = HEADING[stage.id] || `Documenti: ${stage.title}`;
      $("filters").hidden = types.length < 2;
      $("filters").innerHTML = ["", ...types].map((t) => `<button type="button" data-t="${esc(t)}" aria-pressed="${t === type}">${t ? esc(many(t)) : "Tutti"}</button>`).join("");
      $("docs-status").textContent = `${$("h-doc").textContent}${type ? `, ${many(type)}` : ""}: ${count(list.length).toLowerCase()}`;
      $("docs-list").innerHTML = list.length ? `<table class="table docs-table" role="table" aria-labelledby="h-doc">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" style="width:16%">Data</th><th role="columnheader" scope="col" style="width:58%">Documento</th><th role="columnheader" scope="col" style="width:16%">Versione</th><th role="columnheader" scope="col" style="width:10%">File</th></tr></thead>
        <tbody role="rowgroup">${list.map(row).join("")}</tbody></table>` : '<p class="empty">Nessun documento ancora pubblicato.</p>';
    };
    const pick = (id) => { const b = open.find((x) => x.id === id); if (!b) return false; stage = b; type = ""; render(); return true; };
    stages.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      pick(b.dataset.stage); history.replaceState(null, "", "#" + b.dataset.stage); // l'indirizzo si può copiare
    });
    $("filters").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      type = b.dataset.t; render();
      [...$("filters").children].find((x) => x.dataset.t === type).focus();
    });
    // link diretti alle tappe (/#rtb, /#candidatura): aprono la tappa e la portano in vista
    const fromHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!all.some((b) => b.id === id)) return;
      pick(id);
      const reveal = () => $("documenti").scrollIntoView();
      reveal(); if (document.readyState !== "complete") addEventListener("load", reveal, { once: true });
    };
    addEventListener("hashchange", fromHash);
    render(); fromHash();
  }

  /* ---------- glossario (pagina dedicata) ---------- */
  const gl = $("glossary");
  if (gl) {
    const q = $("glossary-search"), status = $("glossary-status"), bar = $("letter-filter");
    const letterOf = (t) => { const c = t.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : "#"; };
    const sorted = [...data.glossary].sort((a, b) => a.term.localeCompare(b.term, "it"));
    const ids = window.MLSlug.termIds(data.glossary);
    const present = new Set(sorted.map((g) => letterOf(g.term)));
    let letter = "";
    const letters = [...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)), ...(present.has("#") ? ["#"] : [])];
    $("glossary-count").textContent = sorted.length;
    const drawBar = () => {
      bar.innerHTML = `<button type="button" data-l="" aria-pressed="${letter === ""}">Tutte</button>` +
        letters.map((l) => `<button type="button" data-l="${l}" aria-pressed="${letter === l}" ${present.has(l) ? "" : "disabled"}>${l}</button>`).join("");
    };
    const render = () => {
      const f = q.value.trim().toLowerCase();
      const list = sorted.filter((g) => (!letter || letterOf(g.term) === letter) && (!f || (g.term + " " + g.def).toLowerCase().includes(f)));
      const groups = {};
      list.forEach((g) => (groups[letterOf(g.term)] ||= []).push(g));
      gl.innerHTML = Object.keys(groups).map((l) => `
        <section class="letter-group" aria-labelledby="L-${l === "#" ? "num" : l}">
          <h2 id="L-${l === "#" ? "num" : l}">${l}</h2>
          <dl>${groups[l].map((g) => `<div class="term" id="${esc(ids.get(g))}"><dt${langAttr(g.lang)}>${esc(g.term)}<a class="permalink" href="#${esc(ids.get(g))}" aria-label="Link diretto al termine ${esc(g.term)}" lang="it">#</a></dt><dd>${esc(g.def)}</dd></div>`).join("")}</dl>
        </section>`).join("");
      $("glossary-empty").hidden = list.length > 0;
      status.textContent = f || letter ? (list.length ? `${list.length} ${list.length === 1 ? "termine trovato" : "termini trovati"}` : "Nessun termine trovato") : "";
    };
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      letter = b.dataset.l; q.value = ""; drawBar(); render();
      bar.querySelector(`[data-l="${letter}"]`).focus();
    });
    // la ricerca guarda tutti i termini, non solo quelli della lettera scelta
    q.addEventListener("input", () => { if (letter) { letter = ""; drawBar(); } render(); });
    // link diretto (glossario#parola): azzera i filtri, mostra il termine e lo porta in vista
    const goToHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const g = id && sorted.find((x) => ids.get(x) === id);
      if (!g) return;
      letter = ""; q.value = ""; drawBar(); render();
      document.querySelectorAll(".term.hl").forEach((x) => x.classList.remove("hl"));
      const node = $(id); node.classList.add("hl"); node.tabIndex = -1; const reveal = () => node.scrollIntoView({ block: "center", behavior: "instant" });
      const ensure = () => { const r = node.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) reveal(); };
      reveal(); node.focus({ preventScroll: true });
      // font e immagini caricati dopo possono spostare il layout: se il termine non è più in vista, lo si ricentra
      if (document.fonts) document.fonts.ready.then(ensure);
      if (document.readyState !== "complete") addEventListener("load", ensure, { once: true });
    };
    addEventListener("hashchange", goToHash);
    drawBar(); render(); goToHash();
  }

  /* ---------- componenti e contatti (pagina Gruppo) ---------- */
  const mem = $("members");
  if (mem) {
    mem.innerHTML = (data.members || []).map((m) => `<li class="member"><b>${esc(m.name)}${m.role ? `<small>${esc(m.role)}</small>` : ""}</b>` +
      (m.email ? `<a class="mail" href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : "") +
      (m.github ? `<a class="git mono" href="https://github.com/${esc(m.github)}" target="_blank" rel="noopener"><span class="sr-only">GitHub: </span>${esc(m.github)}${NEWTAB}</a>` : "") + "</li>").join("");
  }
  const ct = $("contacts");
  if (ct && (data.contacts || []).length) {
    // il primo contatto è il pulsante, gli altri sono link con la loro etichetta
    ct.innerHTML = data.contacts.map((c, i) => {
      const ext = external(c.url);
      return `<li><a${i ? "" : ' class="btn"'} href="${esc(safeUrl(c.url))}"${ext ? ' target="_blank" rel="noopener"' : ""}>${i ? esc(c.label) : `<span class="sr-only">${esc(c.label)}: </span>${esc(c.value)}`}${ext ? NEWTAB : ""}</a></li>`;
    }).join("");
  }
})();
