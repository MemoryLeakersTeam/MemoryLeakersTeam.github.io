/* Indirizzi puliti: /index.html → /  e  /glossario.html → /glossario (sulla stessa pagina, senza ricaricarla). */
(() => {
  const clean = location.pathname.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "");
  if (clean !== location.pathname && !/^\/404/.test(clean)) history.replaceState(null, "", clean + location.search + location.hash);
})();
