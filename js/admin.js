/* Pannello admin: modifica data/site-data.js e carica i PDF nel repository tramite le API di GitHub.
   Il token inserito resta solo in memoria (o in sessionStorage se l'utente lo chiede) e viene inviato soltanto a api.github.com. */
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => n.append(c));
    return n;
  };
  const STORE = "ml-admin";
  let cfg = null, data = null, original = "", sha = null;
  let me = "", ore = null; // login GitHub di chi è collegato, dati di data/ore.json
  let repoPdfs = []; // PDF presenti nella cartella pdf/ del repository
  let docEdit = null;

  /* ---------- utilità ---------- */
  const bytesToB64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const textToB64 = (t) => bytesToB64(new TextEncoder().encode(t));
  const b64ToText = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const serialize = (d) => "/* File gestito dal pannello admin (admin.html): puoi anche modificarlo a mano, ma rispetta il formato JSON. */\nwindow.SITE_DATA = " + JSON.stringify(d, null, 2) + ";\n";
  const parse = (t) => JSON.parse(t.match(/window\.SITE_DATA\s*=\s*(\{[\s\S]*\})\s*;?\s*$/)[1]);
  const setMsg = (node, text, kind = "") => {
    node.textContent = text; node.className = "msg" + (kind ? " " + kind : "");
    if (node.id === "save-msg") {   // gli errori di salvataggio vengono letti subito e la barra si evidenzia
      node.setAttribute("role", kind === "err" ? "alert" : "status");
      node.closest(".admin-bar").classList.toggle("has-err", kind === "err");
    }
  };
  const fmtDate = (d) => (d ? (/^\d{4}-\d{2}-\d{2}/.test(d) ? String(d).slice(0, 10) : d) : ""); // AAAA-MM-GG

  async function api(path, opts = {}) {
    let r;
    try {
      r = await fetch("https://api.github.com" + path, {
        ...opts,
        headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + cfg.token, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
      });
    } catch { const e = new Error("rete"); e.status = 0; throw e; }
    if (!r.ok) { const e = new Error("http"); e.status = r.status; e.body = await r.json().catch(() => ({})); throw e; }
    return r.status === 204 ? null : r.json();
  }
  const explain = (e) => {
    if (e.status === 0) return "Impossibile contattare GitHub: controlla la connessione.";
    if (e.status === 401) return "Token non valido o scaduto.";
    if (e.status === 403) return "Permessi insufficienti: il token deve avere «Contents: Read and write» su questo repository.";
    if (e.status === 404) return "Repository o ramo non trovato, oppure il token non ha accesso a questo repository.";
    if (e.status === 409 || e.status === 422) return "Il file sul repository è stato modificato da qualcun altro nel frattempo. Premi «Annulla modifiche» per ricaricare e poi rifai la modifica.";
    return e.message === "http" ? `Errore di GitHub (${e.status}).` : e.message;
  };

  const normalize = (d) => {
    d.categories ||= ["Generale", "Documenti esterni", "Documenti interni", "Verbali esterni", "Verbali interni", "Diapositive"];
    d.baselines ||= []; d.baselines.forEach((b) => { b.items ||= []; b.visible ??= true; });
    d.glossary ||= []; d.members ||= []; d.contacts ||= [];
    d.esclusi ||= []; // documenti di Documenti eliminati qui: tools/sync_documenti.py non li ripubblica
    return d;
  };
  const dirty = () => JSON.stringify(data) !== original;
  function updateDirty() {
    const d = dirty();
    $("btn-save").disabled = !d; $("btn-discard").disabled = !d;
    // il promemoria non deve cancellare un errore di salvataggio (resta finché non si riprova), ma sostituisce i messaggi vecchi
    const m = $("save-msg");
    if (d && !m.classList.contains("err") && !m.textContent.startsWith("Modifiche non")) setMsg(m, "Modifiche non ancora pubblicate. Premi «Salva e pubblica» quando hai finito.");
  }
  addEventListener("beforeunload", (e) => { if (cfg && dirty()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- accesso ---------- */
  async function loadData() {
    try {
      const f = await api(`/repos/${cfg.repo}/contents/data/site-data.js?ref=${encodeURIComponent(cfg.branch)}`);
      sha = f.sha; data = normalize(parse(b64ToText(f.content)));
    } catch (e) {
      if (e.status !== 404) throw e;
      sha = null; data = normalize(structuredClone(window.SITE_DATA)); // primo salvataggio: parte dai dati del sito
    }
    original = JSON.stringify(data);
  }
  async function loadPdfList() {
    try {
      const t = await api(`/repos/${cfg.repo}/git/trees/${encodeURIComponent(cfg.branch)}?recursive=1`);
      repoPdfs = t.tree.filter((x) => x.type === "blob" && /^pdf\/.+\.pdf$/i.test(x.path)).map((x) => x.path).sort((a, b) => a.localeCompare(b, "it"));
      return true;
    } catch { repoPdfs = []; return false; }
  }
  async function login(c, remember) {
    setMsg($("login-msg"), "Accesso in corso…");
    cfg = c;
    try {
      let who = c.repo;
      try { me = (await api("/user")).login; who = me + " · " + c.repo; } catch (e) { if (e.status === 401) throw e; }
      const repo = await api("/repos/" + c.repo);
      if (!repo.permissions || !repo.permissions.push) throw Object.assign(new Error("Questo token non ha permesso di scrittura sul repository."), { status: -1 });
      await loadData(); await loadPdfList(); await loadOre();
      remember ? sessionStorage.setItem(STORE, JSON.stringify(c)) : sessionStorage.removeItem(STORE);
      $("who").textContent = `Collegato come ${who} (ramo ${c.branch})`;
      $("login").hidden = true; $("panel").hidden = false; $("f-token").value = "";
      setMsg($("login-msg"), ""); setMsg($("save-msg"), "");
      renderAll(); $("tabs").querySelector("[aria-selected=true]").focus();
    } catch (e) { cfg = null; setMsg($("login-msg"), explain(e), "err"); }
  }
  $("login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    login({ repo: $("f-repo").value.trim(), branch: $("f-branch").value.trim(), token: $("f-token").value.trim() }, $("f-remember").checked);
  });
  $("btn-logout").addEventListener("click", () => {
    if (dirty() && !confirm("Ci sono modifiche non pubblicate: uscendo andranno perse. Uscire?")) return;
    cfg = null; data = null; sessionStorage.removeItem(STORE);
    $("panel").hidden = true; $("login").hidden = false; $("f-token").focus();
  });
  $("btn-discard").addEventListener("click", async () => {
    if (!confirm("Annullare tutte le modifiche non pubblicate?")) return;
    try { await loadData(); resetForms(); renderAll(); setMsg($("save-msg"), "Modifiche annullate: dati ricaricati dal repository.", "ok"); } catch (e) { setMsg($("save-msg"), explain(e), "err"); }
  });

  /* ---------- salvataggio ---------- */
  $("btn-save").addEventListener("click", async () => {
    const btn = $("btn-save"); btn.disabled = true; $("btn-discard").disabled = true;
    const r = encodeURIComponent(cfg.branch), base = `/repos/${cfg.repo}/contents/`;
    try {
      setMsg($("save-msg"), "Salvo i contenuti del sito…");
      const res = await api(base + "data/site-data.js", { method: "PUT", body: JSON.stringify({ message: "Admin: aggiorna i contenuti del sito", content: textToB64(serialize(data)), branch: cfg.branch, sha: sha || undefined }) });
      sha = res.content.sha; original = JSON.stringify(data);
      setMsg($("save-msg"), "Modifiche pubblicate. Il sito si aggiorna in uno o due minuti.", "ok");
    } catch (e) { setMsg($("save-msg"), explain(e), "err"); }
    updateDirty();
    if (!dirty()) setMsg($("save-msg"), "Modifiche pubblicate. Il sito si aggiorna in uno o due minuti.", "ok");
  });

  /* ---------- schede (tab) ---------- */
  const tabs = [...$("tabs").querySelectorAll("[role=tab]")];
  const selectTab = (t, focus) => tabs.forEach((x) => {
    const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1;
    $(x.getAttribute("aria-controls")).hidden = !on; if (on && focus) x.focus();
  });
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (k !== undefined) { e.preventDefault(); selectTab(tabs[(k + tabs.length) % tabs.length], true); }
    });
  });

  /* ---------- elementi comuni delle liste ---------- */
  const btn = (label, aria, fn, cls = "") => el("button", { type: "button", class: "btn ghost small " + cls, "aria-label": aria, onclick: fn }, label);
  const row = (main, meta, actions) => el("div", { class: "item" }, el("div", { class: "main" }, main, meta ? el("div", { class: "meta" }, meta) : ""), el("div", { class: "actions" }, actions));
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  const emptyNote = (t) => el("p", { class: "empty" }, t);

  /* ---------- documenti ---------- */
  const curBaseline = () => data.baselines.find((b) => b.id === $("d-baseline").value) || data.baselines[0];
  function fillSelects() {
    const keep = $("d-baseline").value, keepCat = $("d-cat").value;
    $("d-baseline").replaceChildren(...data.baselines.map((b) => el("option", { value: b.id }, b.title + (b.visible ? "" : " (nascosta)"))));
    $("d-cat").replaceChildren(...data.categories.map((c) => el("option", { value: c }, c)));
    if (keep && data.baselines.some((b) => b.id === keep)) $("d-baseline").value = keep;
    if (keepCat) $("d-cat").value = keepCat;
  }
  function fillRepoSelect(keep) {
    const used = new Map(data.baselines.flatMap((b) => b.items.map((i) => [i.url, i.name])));
    const paths = [...new Set([...(keep ? [keep] : []), ...repoPdfs])].sort((a, b) => a.localeCompare(b, "it"));
    $("d-repofile").replaceChildren(el("option", { value: "" }, paths.length ? "— scegli un file —" : "Nessun PDF trovato in pdf/"),
      ...paths.map((p) => el("option", { value: p }, p + (used.has(p) && p !== keep ? `  (già collegato a «${used.get(p)}»)` : ""))));
    $("d-repofile").value = keep || "";
  }
  function renderDocs() {
    fillSelects();
    const b = curBaseline(), box = $("doc-list"); box.replaceChildren();
    $("doc-list-title").textContent = `Documenti pubblicati · ${b.title}` + (b.visible ? "" : " (tappa nascosta: non visibile sul sito)");
    const cats = [...data.categories, ...new Set(b.items.map((i) => i.cat).filter((c) => !data.categories.includes(c)))];
    let any = false;
    // stesso ordine del sito: in evidenza per primo, poi dal più recente
    const byPriority = (a, z) => (z.it.pinned ? 1 : 0) - (a.it.pinned ? 1 : 0) || (z.it.date || "").localeCompare(a.it.date || "") || a.it.name.localeCompare(z.it.name, "it");
    const entry = ({ it, idx }) => row(
      el("b", {}, it.name),
      [fmtDate(it.date), fmtDate(it.date) ? " · " : "", it.url, it.pinned ? el("span", { class: "tag" }, "in evidenza") : "",
       it.sorgente ? el("span", { class: "tag", title: it.sorgente }, "da Documenti" + (/^\d+\.\d+/.test(it.versione || "") ? ` · v${it.versione}` : "")) : "",
       !/^https?:/i.test(it.url) && repoPdfs.length && !repoPdfs.includes(it.url) ? el("span", { class: "tag" }, "file non trovato nel repository") : ""],
      [btn(it.pinned ? "Togli evidenza" : "In evidenza", `${it.pinned ? "Togli dall'evidenza" : "Metti in evidenza"} ${it.name}`, () => { it.pinned = !it.pinned; if (!it.pinned) delete it.pinned; renderDocs(); updateDirty(); }),
       btn("Modifica", `Modifica ${it.name}`, () => editDoc(idx)),
       btn("Elimina", `Elimina ${it.name}`, () => {
         const auto = !!it.sorgente;
         const note = auto ? "Arriva dal repository Documenti: non verrà più pubblicato in automatico finché non lo ripristini dall'elenco «Esclusi dalla pubblicazione automatica»." : "(Il file PDF resta nel repository.)";
         if (!confirm(`Eliminare «${it.name}» dall'elenco?\n${note}`)) return;
         b.items.splice(idx, 1);
         if (auto && !data.esclusi.includes(it.url)) data.esclusi.push(it.url);
         renderDocs(); updateDirty();
       }, "danger")]);
    const all = b.items.map((it, idx) => ({ it, idx }));
    const hasPin = (c) => all.some((x) => x.it.cat === c && x.it.pinned);
    for (const c of [...cats].sort((c1, c2) => (hasPin(c2) ? 1 : 0) - (hasPin(c1) ? 1 : 0))) {
      const items = all.filter((x) => x.it.cat === c).sort(byPriority);
      if (!items.length) continue; any = true;
      box.append(el("div", { class: "list-group" }, c), el("div", { class: "list" }, items.map(entry)));
    }
    if (!any) box.append(emptyNote("Nessun documento in questa tappa."));
    $("excl-box").hidden = !data.esclusi.length;
    $("excl-list").replaceChildren(el("div", { class: "list" }, data.esclusi.map((u) => row(el("b", {}, u.split("/").pop()), u,
      [btn("Ripristina", `Ripristina la pubblicazione automatica di ${u}`, () => { data.esclusi = data.esclusi.filter((x) => x !== u); renderDocs(); })]))));
    updateDirty();
  }
  function moveStage(i, dir) {
    move(data.baselines, i, dir); renderVisibility(); renderDocs(); updateDirty();
    const row = $("vis-list").querySelectorAll(".vis-row")[i + dir];   // il focus segue la tappa spostata
    const target = row && [...row.querySelectorAll("button")].find((x) => x.textContent === (dir < 0 ? "↑" : "↓")) || (row && row.querySelector("button"));
    if (target) target.focus();
  }
  function renderVisibility() {
    $("vis-list").replaceChildren($("vis-list").firstElementChild, ...data.baselines.map((b, i) => {
      const cb = el("input", { type: "checkbox", id: "vis-" + b.id });
      cb.checked = b.visible;
      cb.addEventListener("change", () => { b.visible = cb.checked; renderDocs(); updateDirty(); });
      return el("div", { class: "vis-row" },
        el("label", { class: "check", for: "vis-" + b.id }, cb, `${b.title}`, el("span", { class: "opt" }, ` · ${b.items.length} ${b.items.length === 1 ? "documento" : "documenti"}`)),
        el("span", { class: "actions" },
          btn("↑", `Sposta ${b.title} più in alto sul sito`, () => moveStage(i, -1)),
          btn("↓", `Sposta ${b.title} più in basso sul sito`, () => moveStage(i, 1))));
    }));
  }
  $("d-baseline").addEventListener("change", renderDocs);
  const srcMode = () => document.querySelector("input[name=d-src]:checked").value;
  document.querySelectorAll("input[name=d-src]").forEach((r) => r.addEventListener("change", () => {
    $("src-repo").hidden = srcMode() !== "repo"; $("src-url").hidden = srcMode() !== "url";
  }));
  $("d-refresh").addEventListener("click", async () => {
    $("d-refresh").disabled = true; const ok = await loadPdfList(); fillRepoSelect($("d-repofile").value); $("d-refresh").disabled = false;
    setMsg($("doc-msg"), ok ? `Elenco aggiornato: ${repoPdfs.length} PDF nella cartella pdf/.` : "Non riesco a leggere l'elenco dei file dal repository.", ok ? "ok" : "err");
  });
  function resetDocForm() {
    docEdit = null; $("doc-form").reset(); $("src-repo").hidden = false; $("src-url").hidden = true; fillRepoSelect("");
    $("d-baseline").disabled = false; $("doc-submit").textContent = "Aggiungi documento"; $("doc-form-title").textContent = "Aggiungi un documento";
    $("doc-cancel").hidden = true;
  }
  function editDoc(idx) {
    const it = curBaseline().items[idx]; docEdit = idx;
    $("d-name").value = it.name; $("d-date").value = it.date || ""; $("d-cat").value = it.cat; $("d-pin").checked = !!it.pinned;
    const ext = /^https?:/i.test(it.url);
    document.querySelector(`input[name=d-src][value=${ext ? "url" : "repo"}]`).checked = true;
    $("src-repo").hidden = ext; $("src-url").hidden = !ext; $("d-url").value = ext ? it.url : ""; fillRepoSelect(ext ? "" : it.url);
    $("d-baseline").disabled = true; $("doc-submit").textContent = "Salva modifica"; $("doc-cancel").hidden = false;
    $("doc-form-title").textContent = "Modifica documento"; $("doc-form-title").scrollIntoView({ block: "center" }); $("d-name").focus();
  }
  $("doc-cancel").addEventListener("click", resetDocForm);
  $("doc-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const msg = $("doc-msg"), b = curBaseline(), cat = $("d-cat").value, name = $("d-name").value.trim();
    const old = docEdit !== null ? b.items[docEdit] : null; let url;
    try {
      if (srcMode() === "repo") {
        url = $("d-repofile").value;
        if (!url) throw new Error("Scegli un PDF dall'elenco. Se non lo vedi, caricalo prima nella cartella pdf/ del repository e premi «Aggiorna l'elenco dei PDF».");
        const dup = data.baselines.flatMap((x) => x.items).find((x) => x.url === url && x !== old);
        if (dup) throw new Error(`Questo file è già collegato al documento «${dup.name}».`);
      } else {
        url = $("d-url").value.trim();
        if (!/^https?:\/\/\S+$/i.test(url)) throw new Error("Inserisci un indirizzo che inizi con http:// o https://.");
      }
      // si parte dalla voce esistente per non perdere i campi scritti da tools/sync_documenti.py (sorgente, versione)
      const item = { ...(old || {}), cat, name, date: $("d-date").value || "", url };
      if ($("d-pin").checked) item.pinned = true; else delete item.pinned;
      if (old && old.sorgente) {
        // con un altro file la voce diventa manuale; un nome cambiato qui non viene più sovrascritto dalla sincronizzazione
        if (url !== old.url) { delete item.sorgente; delete item.versione; delete item.nomeManuale; }
        else if (name !== old.name) item.nomeManuale = true;
      }
      if (old) b.items[docEdit] = item; else b.items.push(item);
      setMsg(msg, old ? "Documento aggiornato." : "Documento aggiunto all'elenco.", "ok");
      resetDocForm(); renderDocs(); $("d-name").focus();
    } catch (err) { setMsg(msg, err.message, "err"); }
  });

  /* ---------- modulo generico (glossario, componenti, contatti) ---------- */
  function crud(o) {
    let editing = null;
    const form = $(o.form), submit = $(o.submit), cancel = $(o.cancel), title = $(o.title);
    const reset = () => { editing = null; form.reset(); submit.textContent = o.addLabel; title.textContent = o.titleAdd; cancel.hidden = true; };
    const edit = (idx) => {
      editing = idx; o.fill(o.arr()[idx]); submit.textContent = "Salva modifica"; title.textContent = o.titleEdit; cancel.hidden = false;
      title.scrollIntoView({ block: "center" }); form.querySelector("input,textarea").focus();
    };
    cancel.addEventListener("click", reset);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      let item; try { item = o.read(editing); } catch (err) { alert(err.message); return; }
      editing === null ? o.arr().push(item) : (o.arr()[editing] = item);
      reset(); render(); form.querySelector("input,textarea").focus();
    });
    function render() {
      const arr = o.arr(), list = $(o.list);
      const order = arr.map((x, i) => i); if (o.sort) order.sort((a, b) => o.sort(arr[a], arr[b]));
      list.replaceChildren(order.length ? el("div", { class: "list" }, order.map((i) => {
        const x = arr[i], { main, meta } = o.row(x), acts = [];
        if (o.extra) acts.push(...o.extra(x));
        if (o.reorder) acts.push(btn("↑", `Sposta su ${main}`, () => { move(arr, i, -1); render(); }), btn("↓", `Sposta giù ${main}`, () => { move(arr, i, 1); render(); }));
        acts.push(btn("Modifica", `Modifica ${main}`, () => edit(i)), btn("Elimina", `Elimina ${main}`, () => { if (confirm(`Eliminare «${main}»?`)) { arr.splice(i, 1); reset(); render(); } }, "danger"));
        return row(el("b", {}, main), meta, acts);
      })) : emptyNote("Nessun elemento."));
      updateDirty();
    }
    return { render, reset };
  }
  const glo = crud({
    form: "g-form", list: "g-list", submit: "g-submit", cancel: "g-cancel", title: "g-form-title",
    addLabel: "Aggiungi termine", titleAdd: "Aggiungi un termine", titleEdit: "Modifica termine",
    arr: () => data.glossary, sort: (a, b) => a.term.localeCompare(b.term, "it"),
    fill: (x) => { $("g-term").value = x.term; $("g-def").value = x.def; $("g-en").checked = x.lang === "en"; $("g-id").value = x.id || ""; },
    read: (idx) => {
      const term = $("g-term").value.trim(), def = $("g-def").value.trim();
      if (data.glossary.some((x, i) => i !== idx && x.term.toLowerCase() === term.toLowerCase())) throw new Error("Esiste già un termine con questo nome.");
      const id = $("g-id").value.trim();
      if (id) {
        if (window.MLSlug.reserved.has(id)) throw new Error("Questo identificativo è riservato dal sito: scegline un altro.");
        if (data.glossary.some((x, i) => i !== idx && x.id === id)) throw new Error("Un altro termine usa già questo identificativo.");
      }
      return { term, ...(id ? { id } : {}), ...($("g-en").checked ? { lang: "en" } : {}), def };
    },
    row: (x) => ({ main: x.term, meta: [x.def, el("br"), el("code", {}, "/glossario#" + window.MLSlug.termIds(data.glossary).get(x))] }),
    extra: (x) => [btn("Copia link", `Copia il link del termine ${x.term}`, async () => {
      const url = "https://memoryleakersteam.github.io/glossario#" + window.MLSlug.termIds(data.glossary).get(x);
      try { await navigator.clipboard.writeText(url); setMsg($("save-msg"), `Link copiato: ${url}`, "ok"); } catch { setMsg($("save-msg"), url, ""); }
    })],
  });
  const mem = crud({
    form: "m-form", list: "m-list", submit: "m-submit", cancel: "m-cancel", title: "m-form-title",
    addLabel: "Aggiungi componente", titleAdd: "Aggiungi un componente", titleEdit: "Modifica componente", reorder: true,
    arr: () => data.members,
    fill: (x) => { $("m-name").value = x.name; $("m-role").value = x.role || ""; $("m-email").value = x.email || ""; $("m-github").value = x.github || ""; },
    read: () => ({ name: $("m-name").value.trim(), ...($("m-role").value.trim() ? { role: $("m-role").value.trim() } : {}), github: $("m-github").value.trim(), email: $("m-email").value.trim() }),
    row: (x) => ({ main: x.name, meta: [x.role, x.email, x.github && "GitHub: " + x.github].filter(Boolean).join(" · ") || "nessun recapito pubblico" }),
  });
  const con = crud({
    form: "c-form", list: "c-list", submit: "c-submit", cancel: "c-cancel", title: "c-form-title",
    addLabel: "Aggiungi contatto", titleAdd: "Aggiungi un contatto del gruppo", titleEdit: "Modifica contatto", reorder: true,
    arr: () => data.contacts,
    fill: (x) => { $("c-label").value = x.label; $("c-value").value = x.value; $("c-url").value = x.url; },
    read: () => {
      const url = $("c-url").value.trim();
      if (!/^(https?:\/\/\S+|mailto:\S+@\S+)$/i.test(url)) throw new Error("Il link deve iniziare con https://, http:// oppure mailto:");
      return { label: $("c-label").value.trim(), value: $("c-value").value.trim(), url };
    },
    row: (x) => ({ main: x.label, meta: `${x.value} → ${x.url}` }),
  });

  /* ---------- ore produttive (si salvano subito, ognuna con un commit su data/ore.json) ---------- */
  const OREPATH = "data/ore.json", O = window.MLOre;
  const oreUrl = () => `/repos/${cfg.repo}/contents/${OREPATH}`;
  async function oreRead() { const f = await api(`${oreUrl()}?ref=${encodeURIComponent(cfg.branch)}`); return { sha: f.sha, doc: JSON.parse(b64ToText(f.content)) }; }
  async function loadOre() { try { ore = (await oreRead()).doc; } catch { ore = null; } }
  // rilegge il file a ogni salvataggio e riprova se nel frattempo qualcun altro ha registrato ore: le voci non si perdono
  async function oreMutate(fn, message) {
    for (let i = 0; i < 3; i++) {
      const { sha: s, doc } = await oreRead(); fn(doc);
      try {
        await api(oreUrl(), { method: "PUT", body: JSON.stringify({ message, content: textToB64(JSON.stringify(doc, null, 2) + "\n"), branch: cfg.branch, sha: s }) });
        ore = doc; return;
      } catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
    }
    throw Object.assign(new Error("Troppe registrazioni contemporanee: riprova tra qualche secondo."), { status: -1 });
  }
  const oreName = (login) => (data.members.find((m) => (m.github || "").toLowerCase() === login.toLowerCase()) || {}).name || login;
  function renderOre() {
    const sel = $("o-persona"), keep = sel.value, people = data.members.filter((m) => m.github);
    sel.replaceChildren(...people.map((m) => el("option", { value: m.github }, m.name)));
    sel.value = keep || (people.find((m) => m.github.toLowerCase() === me.toLowerCase()) || people[0] || {}).github || "";
    if (!$("o-ruolo").options.length) $("o-ruolo").replaceChildren(...O.ROLES.map(([id, l]) => el("option", { value: id }, l)));
    $("o-data").min = (ore && ore.inizio) || "2026-11-03"; $("o-data").max = O.today(); if (!$("o-data").value) $("o-data").value = O.today();
    const box = $("o-list"); box.replaceChildren();
    if (!ore) { box.append(emptyNote("Impossibile leggere data/ore.json dal repository: il file esiste sul ramo scelto?")); $("o-submit").disabled = true; return; }
    $("o-submit").disabled = false;
    const mine = (ore.voci || []).filter((v) => v.persona === sel.value).sort((a, b) => b.data.localeCompare(a.data));
    const tot = mine.reduce((s, v) => s + v.ore, 0);
    $("o-list-title").textContent = `Registrazioni di ${oreName(sel.value)} · ${O.num(tot)} h`;
    box.append(mine.length ? el("div", { class: "list" }, mine.map((v) => row(el("b", {}, `${O.num(v.ore)} h · ${(O.ROLES.find(([r]) => r === v.ruolo) || [, v.ruolo])[1]}`),
      [fmtDate(v.data), v.issue && " · " + v.issue, v.nota && " · " + v.nota].filter(Boolean).join(""),
      [btn("Elimina", `Elimina la registrazione del ${v.data}`, async () => {
        if (!confirm(`Eliminare la registrazione di ${O.num(v.ore)} h del ${fmtDate(v.data)}? L'eliminazione è un commit e resta nella cronologia.`)) return;
        try { await oreMutate((d) => { d.voci = d.voci.filter((x) => x.id !== v.id); }, `Admin: elimina ore ${v.persona} ${v.data}`); setMsg($("o-msg"), "Registrazione eliminata.", "ok"); } catch (e) { setMsg($("o-msg"), explain(e), "err"); }
        renderOre();
      }, "danger")]))) : emptyNote("Nessuna registrazione."));
  }
  $("o-persona").addEventListener("change", renderOre);
  $("o-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("o-msg"), persona = $("o-persona").value, data_ = $("o-data").value, h = Number($("o-ore").value);
    const repo = $("o-repo").value, n = $("o-issue").value.trim(), issue = repo && n ? `${repo}#${n}` : "";
    if ((repo && !n) || (!repo && n)) return setMsg(msg, "Per collegare un'issue scegli il repository e scrivi il numero.", "err");
    if (!issue && !$("o-nota").value.trim()) return setMsg(msg, "Indica l'issue su cui hai lavorato oppure, se l'attività non ne ha una, una nota che la descrive.", "err");
    if (!(h >= 0.5 && h <= 12 && Math.round(h * 2) === h * 2)) return setMsg(msg, "Le ore vanno da 0,5 a 12, a passi di 0,5.", "err");
    if (data_ < ((ore && ore.inizio) || "2026-11-03")) return setMsg(msg, "Le ore si contano dal 3 novembre 2026.", "err");
    if (data_ > O.today()) return setMsg(msg, "La data non può essere nel futuro.", "err");
    if (issue && !O.ISSUE_RE.test(issue)) return setMsg(msg, "Issue non valida.", "err");
    const v = { id: `${data_}-${persona}-${Date.now().toString(36)}`, persona, data: data_, ruolo: $("o-ruolo").value, ore: h, issue, nota: $("o-nota").value.trim() };
    $("o-submit").disabled = true; setMsg(msg, "Registro le ore…");
    try {
      await oreMutate((d) => { (d.voci ||= []).push(v); }, `Admin: registra ore ${persona} ${data_}`);
      $("o-ore").value = ""; $("o-issue").value = ""; $("o-repo").value = ""; $("o-nota").value = "";
      setMsg(msg, "Ore registrate. La pagina Ore si aggiorna in uno o due minuti.", "ok");
    } catch (err) { setMsg(msg, explain(err), "err"); }
    renderOre();
  });

  function resetForms() { resetDocForm(); glo.reset(); mem.reset(); con.reset(); }
  function renderAll() { renderVisibility(); fillRepoSelect($("d-repofile").value); renderDocs(); glo.render(); mem.render(); con.render(); renderOre(); }

  /* ---------- riaccesso nella stessa scheda ---------- */
  try { const s = JSON.parse(sessionStorage.getItem(STORE) || "null"); if (s) { $("f-repo").value = s.repo; $("f-branch").value = s.branch; login(s, true); } } catch { /* ignora */ }
})();
