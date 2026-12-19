/* La testa a rete che ruota accanto al titolo della home: canvas 2D, senza dipendenze.
   Nodi e linee vengono da una scansione 3D reale (js/head-data.js, generato da tools/build_head_graph.py).
   Modello: Lee Perry-Smith, CC BY 3.0. Sugli schermi stretti non c'è e i suoi dati non si scaricano. */
(() => {
  const box = document.getElementById("testa");
  if (!box) return;
  const canvas = box.querySelector("canvas"), button = box.querySelector("button"), ctx = canvas.getContext("2d");
  const wide = matchMedia("(min-width: 961px)"); // la stessa soglia di css/style.css
  // WCAG 2.2.2: la rotazione si può fermare, e parte ferma per chi preferisce meno movimento
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let loading = false, visible = true, raf = 0, last = 0, t = 0;
  let N = 0, P, NR, E, X, Y, F, W = 0, H = 0, S = 1;

  const clamp = (v) => Math.max(0, Math.min(1, v));
  // quanto si vede a questa altezza: tutto sul viso, niente in fondo alle spalle
  const fade = (y) => clamp((S * 2.95 - y) / (S * 0.75));

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = H / 3.35;
  }

  function project(angle, tilt) {
    const ca = Math.cos(angle), sa = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i < N; i++) {
      const x0 = P[3 * i], y0 = P[3 * i + 1], z0 = P[3 * i + 2];
      const x = x0 * ca + z0 * sa, z = -x0 * sa + z0 * ca;
      const f = 1 / (1 - (y0 * st + z * ct) * 0.12);
      X[i] = W / 2 + x * f * S;
      Y[i] = S * 1.55 - (y0 * ct - z * st) * f * S;
      // quanto la superficie guarda chi legge: 1 di fronte, sotto 0 dietro
      F[i] = NR[3 * i + 1] * st + (-NR[3 * i] * sa + NR[3 * i + 2] * ca) * ct;
    }
  }

  function draw() {
    if (!N || !W) return;
    ctx.clearRect(0, 0, W, H);
    project(t * 0.35 + 0.55, 0.06);

    // linee, raggruppate per intensità: uno stroke per gruppo invece di uno per linea
    const groups = Array.from({ length: 6 }, () => []);
    for (let i = 0; i < E.length; i += 2) {
      const a = E[i], b = E[i + 1];
      const alpha = Math.pow(clamp(((F[a] + F[b]) / 2 + 0.05) / 1.05), 1.2) * fade(Math.max(Y[a], Y[b]));
      if (alpha > 0.04) groups[Math.min(5, Math.floor(alpha * 6))].push(a, b);
    }
    ctx.lineWidth = 1.1;
    groups.forEach((g, k) => {
      ctx.strokeStyle = `rgba(190,218,211,${0.22 + k * 0.15})`;
      ctx.beginPath();
      for (let i = 0; i < g.length; i += 2) { ctx.moveTo(X[g[i]], Y[g[i]]); ctx.lineTo(X[g[i + 1]], Y[g[i + 1]]); }
      ctx.stroke();
    });

    // nodi quadrati, come i blocchi della testata; a turno alcuni si accendono
    for (let i = 0; i < N; i++) {
      if (F[i] < 0) continue;
      const lit = Math.sin(t * 1.4 + i * 2.3) > 0.9, d = (2 + 2.6 * F[i]) * (lit ? 1.5 : 1);
      ctx.fillStyle = lit ? `rgba(255,255,255,${fade(Y[i])})` : `rgba(215,232,227,${(0.3 + 0.6 * F[i]) * fade(Y[i])})`;
      ctx.fillRect(X[i] - d / 2, Y[i] - d / 2, d, d);
    }
  }

  function frame(now) {
    t += Math.min(0.1, (now - last) / 1000); last = now;
    draw();
    raf = requestAnimationFrame(frame);
  }
  // si disegna solo quando serve: testa visibile, schermo largo, rotazione non fermata
  function update() {
    const run = N > 0 && wide.matches && visible && !paused;
    if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  const label = () => { button.firstChild.data = paused ? "Riprendi" : "Ferma"; };

  function start() {
    const D = window.HEAD_DATA;
    if (!D) return;
    N = D.n; P = D.p; NR = D.nr; E = D.e;
    X = new Float32Array(N); Y = new Float32Array(N); F = new Float32Array(N);
    label(); button.hidden = false;
    resize(); draw(); update();
  }
  function load() {
    if (loading || !wide.matches) return;
    loading = true;
    const s = document.createElement("script");
    s.src = "js/head-data.js"; s.onload = start;
    document.head.append(s);
  }

  button.addEventListener("click", () => { paused = !paused; label(); update(); });
  wide.addEventListener("change", () => { load(); resize(); draw(); update(); });
  addEventListener("resize", () => { if (wide.matches) { resize(); draw(); } });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(box);
  load();
})();
