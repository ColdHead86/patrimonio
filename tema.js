/* Apariencia de Patrimonio: se aplica antes de pintar la página para que no parpadee. */
(function () {
  var K = "patrimonio.apariencia", Z = { s: 0.92, m: 1, l: 1.12, xl: 1.25 };
  function leer() { var a = {}; try { a = JSON.parse(localStorage.getItem(K) || "{}") || {}; } catch (e) {} return { tema: a.tema || "auto", letra: Z[a.letra] ? a.letra : "m", fuente: a.fuente || "atkinson" }; }
  function aplicar() {
    var a = leer(), r = document.documentElement;
    if (a.tema === "claro") r.setAttribute("data-theme", "light"); else if (a.tema === "oscuro") r.setAttribute("data-theme", "dark"); else r.removeAttribute("data-theme");
    r.setAttribute("data-font", a.fuente); r.style.zoom = a.letra === "m" ? "" : String(Z[a.letra]);
  }
  window.PatTema = { leer: leer, poner: function (k, v) { var a = leer(); a[k] = v; try { localStorage.setItem(K, JSON.stringify(a)); } catch (e) {} aplicar(); } };
  aplicar();
})();
