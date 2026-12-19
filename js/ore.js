/* Ore produttive: calcolo dei riepiloghi da data/ore.json e pagina pubblica /ore. Usato anche dal pannello admin (window.MLOre). */
(() => {
  const ROLES = [["responsabile", "Responsabile"], ["amministratore", "Amministratore"], ["analista", "Analista"], ["progettista", "Progettista"], ["programmatore", "Programmatore"], ["verificatore", "Verificatore"]];
  const ISSUE_RE = /^([A-Za-z0-9_.-]+)#(\d+)$/;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => (Math.round(n * 100) / 100).toLocaleString("it-IT");
  const euro = (n) => n.toLocaleString("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
  const day = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? String(d).slice(0, 10) : d); // date in formato AAAA-MM-GG
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  const sprintOf = (ore, date) => (ore.sprint || []).find((s) => s.dal <= date && date <= s.al) || null;
  const issueUrl = (ref) => { const m = ISSUE_RE.exec(ref || ""); return m ? `https://github.com/MemoryLeakersTeam/${m[1]}/issues/${m[2]}` : ""; };
  // Nomi brevi dei repository nel modulo delle ore: un numero da solo è un'issue di Documenti
  const REPO = { documenti: "Documenti", sito: "MemoryLeakersTeam.github.io", "memoryleakersteam.github.io": "MemoryLeakersTeam.github.io", poc: "PoC" };
  // Divide un elenco di issue separate da virgole: "Documenti#139, PoC#5" → ["Documenti#139", "PoC#5"]
  const refs = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
  // Trasforma quello che si scrive nel modulo ("139, sito#13") nel formato salvato; null se un pezzo non è valido
  const parseIssues = (text) => {
    const out = [];
    for (const p of refs(text)) {
      const m = /^(?:([a-z.]+)#|#)?(\d+)$/i.exec(p);
      const repo = m && REPO[(m[1] || "documenti").toLowerCase()];
      if (!repo || !(Number(m[2]) > 0)) return null;
      const ref = `${repo}#${Number(m[2])}`;
      if (!out.includes(ref)) out.push(ref);
    }
    return out.join(", ");
  };

  /* Riepilogo: totali per persona, per ruolo, per sprint. Le voci sono solo in aggiunta, quindi tutto si calcola in lettura. */
  function summarize(ore) {
    const voci = ore.voci || [], prev = ore.preventivo || { ruoli: {}, persone: {} };
    const perRuolo = Object.fromEntries(ROLES.map(([id]) => [id, { prevista: (prev.ruoli[id] || {}).ore || 0, tariffa: (prev.ruoli[id] || {}).tariffa || 0, svolta: 0 }]));
    const perPersona = Object.fromEntries(Object.entries(prev.persone || {}).map(([p, r]) => [p, { prevista: sum(Object.values(r)), svolta: 0 }]));
    const perSprint = (ore.sprint || []).map((s) => ({ ...s, svolta: 0, voci: 0 }));
    // ore svolte e previste per persona e per ruolo (la previsione è quella della Dichiarazione degli impegni)
    const matrice = {};
    const cella = (p) => (matrice[p] ||= Object.fromEntries(ROLES.map(([id]) => [id, { prevista: ((prev.persone || {})[p] || {})[id] || 0, svolta: 0 }])));
    Object.keys(prev.persone || {}).forEach(cella);
    let fuoriSprint = 0;
    for (const v of voci) {
      if (perRuolo[v.ruolo]) { perRuolo[v.ruolo].svolta += v.ore; cella(v.persona)[v.ruolo].svolta += v.ore; }
      (perPersona[v.persona] ||= { prevista: 0, svolta: 0 }).svolta += v.ore;
      const s = perSprint.find((x) => x.dal <= v.data && v.data <= x.al);
      if (s) { s.svolta += v.ore; s.voci++; } else fuoriSprint++;
    }
    const prevista = sum(Object.values(perRuolo).map((r) => r.prevista));
    const svolta = sum(voci.map((v) => v.ore));
    const costoPrevisto = sum(Object.values(perRuolo).map((r) => r.prevista * r.tariffa));
    const costo = sum(Object.values(perRuolo).map((r) => r.svolta * r.tariffa));
    return { perRuolo, perPersona, matrice, perSprint, prevista, svolta, costoPrevisto, costo, fuoriSprint };
  }

  const csvCell = (v) => { const s = String(v ?? ""); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function toCsv(ore, voci, nameOf) {
    const head = ["sprint", "data", "persona", "nome", "ruolo", "ore", "issue", "nota"];
    const rows = [...voci].sort((a, b) => a.data.localeCompare(b.data) || a.persona.localeCompare(b.persona)).map((v) => {
      const s = sprintOf(ore, v.data);
      return [s ? s.id : "", v.data, v.persona, nameOf(v.persona), v.ruolo, v.ore, v.issue || "", v.nota || ""];
    });
    return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
  }

  window.MLOre = { ROLES, ISSUE_RE, summarize, sprintOf, issueUrl, refs, parseIssues, toCsv, today, num, esc };
  
  /* ---------- pagina pubblica ---------- */
  const root = document.getElementById("ore-root");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const members = (window.SITE_DATA && window.SITE_DATA.members) || [];
  const nameOf = (login) => (members.find((m) => (m.github || "").toLowerCase() === login.toLowerCase()) || {}).name || login;
  const roleName = (id) => (ROLES.find(([r]) => r === id) || [, id])[1];
  /* Avanzamento a 20 blocchi: l'ultimo blocco pieno può esserlo solo in parte. */
  const bar = (done, max, label) => {
    const full = 20 * Math.min(max ? done / max : 0, 1), cells = Array.from({ length: 20 }, (_, i) => i);
    const path = (list, w) => list.map((i) => `M${i * 10} 0h${w(i)}v12h-${w(i)}z`).join("");
    const part = (i) => Math.round(80 * Math.min(full - i, 1)) / 10;
    return `<svg role="img" aria-label="${esc(label)}" viewBox="0 0 198 12"><path class="b-empty" d="${path(cells, () => 8)}"/><path class="b-full" d="${path(cells.filter((i) => part(i) > 0), part)}"/></svg>`;
  };
  /* Un blocco per ogni ora prevista, pieno se l'ora è già stata svolta. Sul telefono le righe sono di più, così i blocchi restano leggibili. */
  const narrow = matchMedia("(max-width: 700px)");
  function drawBlocks(s) {
    const tot = Math.round(s.prevista); if (!tot) return;
    const rows = narrow.matches ? 21 : 7, cols = Math.ceil(tot / rows), done = Math.min(s.svolta, tot);
    const sq = (i, w = 9) => `M${12 * Math.floor(i / rows)} ${12 * (i % rows)}h${w}v9h-${w}z`;
    const idx = Array.from({ length: tot }, (_, i) => i), whole = Math.floor(done), rest = done - whole;
    $("ore-blocks").innerHTML = `<svg role="img" aria-label="${num(tot)} blocchi, uno per ogni ora prevista: ${num(done)} sono pieni" viewBox="0 0 ${12 * cols - 3} ${12 * rows - 3}">` +
      `<path class="h-todo" d="${idx.slice(whole).map((i) => sq(i)).join("")}"/><path class="h-done" d="${idx.slice(0, whole).map((i) => sq(i)).join("")}${rest ? sq(whole, 9 * rest) : ""}"/></svg>` +
      `<p>Ogni blocco è un'ora prevista. Quelli bianchi sono le ore già svolte: ne restano ${num(Math.max(s.prevista - s.svolta, 0))}.</p>`;
    $("ore-blocks").hidden = false;
  }

  /* Grafico: ore cumulate per sprint (si ferma allo sprint in corso) contro una retta dal via al totale previsto. SVG a mano, nessuna libreria. */
  function drawChart(s, cum, t) {
    const W = 1152, H = 360, L = 48, R = 24, T = 16, B = 40, n = s.perSprint.length, max = s.prevista || 1;
    const x = (i) => L + (W - L - R) * i / n, y = (v) => T + (H - T - B) * (1 - v / max);
    const last = s.perSprint.reduce((k, sp, i) => (sp.dal <= t ? i : k), -1);   // ultimo sprint iniziato
    const real = [[0, 0], ...cum.slice(0, last + 1).map((v, i) => [i + 1, v])];
    const grid = [0, .25, .5, .75, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="c-grid"/><text x="${L - 8}" y="${y(max * f) + 4}" text-anchor="end" class="c-txt">${num(Math.round(max * f))}</text>`).join("");
    const xl = s.perSprint.map((sp, i) => `<text x="${x(i + 1)}" y="${H - B + 20}" text-anchor="middle" class="c-txt">${esc(sp.id)}</text>`).join("");
    const pts = real.map(([i, v]) => `${x(i)},${y(v)}`).join(" ");
    const dots = real.slice(1).map(([i, v]) => `<rect x="${x(i) - 6}" y="${y(v) - 6}" width="12" height="12" class="c-dot"/>`).join("");
    $("ore-chart").innerHTML = `<title id="ore-chart-title">Ore cumulate per sprint: ${num(s.svolta)} su ${num(s.prevista)}</title>${grid}${xl}
      <line x1="${x(0)}" y1="${y(0)}" x2="${x(n)}" y2="${y(max)}" class="c-plan"/>
      <polyline points="${pts}" class="c-real"/>${dots}`;
  }

  /* Ore svolte su ore previste, per persona (righe) e per ruolo (colonne). */
  function drawMatrix(s) {
    // ore svolte / previste · residue; se le ore svolte superano le previste la cella è evidenziata e mostra l'eccedenza
    const cell = (c) => {
      const over = c.svolta > c.prevista;
      return `<td class="n${over ? " over" : ""}">${num(c.svolta)} <small>/ ${num(c.prevista)} · ${over ? `${num(c.svolta - c.prevista)} oltre` : `${num(c.prevista - c.svolta)} residue`}</small></td>`;
    };
    const tot = (list) => ({ svolta: sum(list.map((c) => c.svolta)), prevista: sum(list.map((c) => c.prevista)) });
    const people = Object.keys(s.matrice).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "it"));
    $("ore-matrice-head").innerHTML = `<tr><th scope="col">Componente</th>${ROLES.map(([, label]) => `<th scope="col" class="n">${label}</th>`).join("")}<th scope="col" class="n">Totale</th></tr>`;
    $("ore-matrice").innerHTML = people.map((p) => {
      const row = ROLES.map(([id]) => s.matrice[p][id]);
      return `<tr><th scope="row">${esc(nameOf(p))}</th>${row.map(cell).join("")}${cell(tot(row))}</tr>`;
    }).join("");
    const cols = ROLES.map(([id]) => tot(people.map((p) => s.matrice[p][id])));
    $("ore-matrice-tot").innerHTML = `<tr><th scope="row">Totale</th>${cols.map(cell).join("")}${cell(tot(cols))}</tr>`;
  }

  function draw(ore) {
    const s = summarize(ore), t = today();
    const current = (ore.sprint || []).find((x) => x.dal <= t && t <= x.al);
    $("ore-summary").innerHTML = [
      [num(s.svolta), `ore svolte su ${num(s.prevista)}`],
      [euro(s.costo), `spesi su ${euro(s.costoPrevisto)}`],
      ...(current ? [[esc(current.id), `sprint in corso, fino al ${day(current.al)}`]] : []),
    ].map(([v, k]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join("");
    drawBlocks(s); narrow.addEventListener("change", () => drawBlocks(s));

    $("ore-persone").innerHTML = Object.entries(s.perPersona).sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0]), "it")).map(([p, x]) =>
      `<tr><th scope="row">${esc(nameOf(p))}</th><td class="n">${num(x.svolta)}</td><td class="n">${num(x.prevista)}</td><td class="n">${num(Math.max(x.prevista - x.svolta, 0))}</td><td class="bar-cell">${bar(x.svolta, x.prevista, `${nameOf(p)}: ${num(x.svolta)} ore su ${num(x.prevista)}`)}</td></tr>`).join("");

    $("ore-ruoli").innerHTML = ROLES.map(([id, label]) => { const r = s.perRuolo[id];
      return `<tr><th scope="row">${label}</th><td class="n">${num(r.svolta)}</td><td class="n">${num(r.prevista)}</td><td class="n">${num(Math.max(r.prevista - r.svolta, 0))}</td><td class="n">${euro(r.svolta * r.tariffa)}</td><td class="bar-cell">${bar(r.svolta, r.prevista, `${label}: ${num(r.svolta)} ore su ${num(r.prevista)}`)}</td></tr>`; }).join("");

    drawMatrix(s);

    let run = 0;
    const cum = s.perSprint.map((x) => (run += x.svolta));
    $("ore-sprint").innerHTML = s.perSprint.map((x, i) =>
      `<tr${current && current.id === x.id ? ' aria-current="true"' : ""}><th scope="row" class="m">${esc(x.id)}</th><td class="m">${day(x.dal)} – ${day(x.al)}</td><td class="n">${num(x.svolta)}</td><td class="n">${x.dal <= t ? num(cum[i]) : "–"}</td><td class="n">${x.voci}</td></tr>`).join("");
    drawChart(s, cum, t);

    const voci = [...(ore.voci || [])].sort((a, b) => b.data.localeCompare(a.data) || a.persona.localeCompare(b.persona));
    $("ore-voci").innerHTML = voci.length ? voci.map((v) => { const links = refs(v.issue).map((r) => { const u = issueUrl(r); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(r)}<span class="sr-only"> (si apre in una nuova scheda)</span></a>` : esc(r); }).join(", ");
      return `<tr><td class="m">${day(v.data)}</td><td>${esc(nameOf(v.persona))}</td><td>${esc(roleName(v.ruolo))}</td><td class="n">${num(v.ore)}</td><td>${links}</td><td>${esc(v.nota)}</td></tr>`; }).join("")
      : '<tr><td colspan="6" class="empty">Nessuna ora registrata.</td></tr>';
    $("ore-voci-count").textContent = `(${voci.length})`;
    $("ore-warn").hidden = !s.fuoriSprint;
    if (s.fuoriSprint) $("ore-warn").textContent = `${s.fuoriSprint} ${s.fuoriSprint === 1 ? "registrazione ha" : "registrazioni hanno"} una data fuori dagli sprint definiti e ${s.fuoriSprint === 1 ? "non compare" : "non compaiono"} nella tabella per sprint.`;

    const sel = $("csv-sprint");
    sel.replaceChildren(new Option("Tutte le ore", ""), ...(ore.sprint || []).map((x) => new Option(`${x.id} · ${day(x.dal)} – ${day(x.al)}`, x.id)));
    if (current) sel.value = current.id;
    $("csv-btn").onclick = () => {
      const id = sel.value, list = id ? voci.filter((v) => (sprintOf(ore, v.data) || {}).id === id) : voci;
      const url = URL.createObjectURL(new Blob([toCsv(ore, list, nameOf)], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `ore-${id || "tutte"}.csv` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $("ore-status").hidden = true; root.hidden = false;
  }

  fetch("data/ore.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(draw)
    .catch(() => { $("ore-status").textContent = "Non è stato possibile caricare le ore. Riprova tra qualche minuto."; });
})();
