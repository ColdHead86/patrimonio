/* Patrimonio v5 · misma lógica que «Hogar»: cuatro grupos abajo (Fintual, Racional, Zesty, Otros),
   Estadísticas y Ajustes arriba. Los datos viven en la planilla de Google; el celular guarda una copia. */
(function () {
"use strict";

var VERSION = "5.5.0";
/* Página de Claude (privada) que lee Zesty en modo consulta y arma el bloque para importar. */
var PUENTE_ZESTY = "https://claude.ai/artifact/XyEVjdLN8kDC5aguke2WSX";
var K = { datos: "patrimonio4.datos", con: "patrimonio4.conexion", cola: "patrimonio4.cola", base: "patrimonio4.base", pref: "patrimonio4.pref" };
var TABLAS = ["mov", "sal", "cta", "act", "pre", "cie", "par", "fot"];
var LLAVE = { mov: "id", sal: "id", cta: "cuenta", act: "id", pre: "ticker", cie: "fecha", par: "clave", fot: "fecha" };
var BLOQUES = [
  { k: "Liquidez", c: "liquidez", col: "var(--b1)" },
  { k: "Metas compartidas", c: "metas", col: "var(--b2)" },
  { k: "Vivienda", c: "vivienda", col: "var(--b3)" },
  { k: "Jubilación", c: "jubilacion", col: "var(--b4)" },
  { k: "Núcleo Racional", c: "nucleo", col: "var(--b5)" },
  { k: "Carril renta", c: "renta", col: "var(--b6)" },
  { k: "Carril FIRE", c: "fire", col: "var(--b7)" },
  { k: "Otros activos", c: "otros_act", col: "var(--b8)" },
  { k: "Inmobiliario", c: "inmob", col: "var(--b9)", fuera: true }
];
var FIN = BLOQUES.filter(function (b) { return !b.fuera; });
var GRUPOS = [
  { k: "fintual", n: "Fintual", ic: "fintual", sub: "Objetivos y Fintual Acciones", col: "var(--g-fintual)" },
  { k: "racional", n: "Racional", ic: "racional", sub: "Acciones de EE. UU.", col: "var(--g-racional)" },
  { k: "zesty", n: "Zesty", ic: "zesty", sub: "Acciones chilenas", col: "var(--g-zesty)" },
  { k: "otros", n: "Otros", ic: "otros", sub: "APV-B, Reity, cripto y departamento", col: "var(--g-otros)" }
];
var GN = {}; GRUPOS.forEach(function (g) { GN[g.k] = g; });
var PLATAFORMAS = ["Fintual", "Fintual Acciones", "Zesty", "Racional", "SoyFocus", "Reity", "Buda", "Inmobiliario", "Otros"];
var TIPOS = ["Aporte", "Rescate", "Traspaso", "Depósito", "Retiro", "Compra USD", "Venta USD", "Compra", "Venta", "Apertura", "Dividendo", "Ajuste"];
var CAJA = { "Zesty": "Caja Zesty", "Racional": "Caja Racional", "Fintual Acciones": "Caja Fintual Acciones" };
var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
var MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

var S = null, conn = null, cola = [], base = null, ultimaSync = null, sincronizando = false, errSync = "";
var pref = { ocultar: false, inicio: "fintual" };
var ui = { view: "fintual", estTab: "resumen", gran: "mes", rango: "anio", hg: "todo", sel: {}, mm: {}, mf: {}, pila: [], verAlertas: false, limite: {} };
var Mcache = null, Hcache = {}, soportaFot = false;
function esFijo(pr) { return pr && String(pr.fuente || "").toLowerCase() === "fijo"; }
function precioEsViejo(pr, hoy) { if (!pr || !pr.fecha) return true; if (esFijo(pr)) return false; return habiles(String(pr.fecha).slice(0, 10), hoy) > par("dias_precio_viejo", 3); }

/* ================================================================ utilidades */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function n(v) { var x = typeof v === "number" ? v : Number(v); return isFinite(x) ? x : 0; }
function vacio(v) { return v === "" || v == null; }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
var memFalla = false;
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
function uid(p) { return (p || "a") + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function pad(x) { return (x < 10 ? "0" : "") + x; }
function isoDe(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function hoyISO() { return isoDe(new Date()); }
function aFecha(s) { var p = String(s || "").split("-"); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
function dias(a, b) { return Math.round((aFecha(b) - aFecha(a)) / 864e5); }
function sumarDias(s, k) { var d = aFecha(s); d.setDate(d.getDate() + k); return isoDe(d); }
function finMes(m) { var p = m.split("-"); return isoDe(new Date(+p[0], +p[1], 0)); }
function mesDe(s) { return String(s).slice(0, 7); }
function sumarMeses(m, k) { var p = m.split("-"), d = new Date(+p[0], +p[1] - 1 + k, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); }
function lunes(s) { var d = aFecha(s), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return isoDe(d); }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function fechaCorta(s) { if (!s) return "—"; var d = aFecha(s); return d.getDate() + " " + MESC[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""); }
function fechaLarga(s) { if (!s) return "—"; var d = aFecha(s); return d.getDate() + " de " + MESES[d.getMonth()] + " de " + d.getFullYear(); }
function fechaDia(s) { var d = aFecha(s); return cap(DIAS[d.getDay()]) + " " + d.getDate() + " de " + MESES[d.getMonth()]; }
function mesLargo(m) { var p = m.split("-"); return cap(MESES[+p[1] - 1]) + " " + p[0]; }
function mesCorto(s) { var d = aFecha(s); return MESC[d.getMonth()] + " " + String(d.getFullYear()).slice(2); }
function hm(t) { var d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
function sum(a, f) { var t = 0; a.forEach(function (x) { t += f ? n(f(x)) : n(x); }); return t; }
function habiles(a, b) { if (!a) return 999; var d = aFecha(a), e = aFecha(b), k = 0, g = 0; while (d < e && g++ < 800) { d.setDate(d.getDate() + 1); var w = d.getDay(); if (w !== 0 && w !== 6) k++; } return k; }
function plural(k, a, b) { return k === 1 ? a : b; }

var NF0 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
var NF2 = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function oc(t) { return pref.ocultar ? '<span class="oculto">••••</span>' : t; }
function pesosSin(v) { v = Math.round(n(v)); return (v < 0 ? "−$" : "$") + NF0.format(Math.abs(v)); }
function pesos(v) { return oc(pesosSin(v)); }
function usdSin(v) { v = n(v); return (v < 0 ? "−US$" : "US$") + NF2.format(Math.abs(v)); }
function usd(v) { return oc(usdSin(v)); }
function monto(v, mon) { return mon === "USD" ? usd(v) : mon === "UF" ? oc(num(v, 2) + " UF") : pesos(v); }
function millones(v) { v = n(v); var a = Math.abs(v); if (a >= 1e6) return (v < 0 ? "−" : "") + "$" + new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 }).format(a / 1e6) + " M"; if (a >= 1e3) return (v < 0 ? "−" : "") + "$" + NF0.format(Math.round(a / 1e3)) + " mil"; return pesosSin(v); }
function pct(v, dec) { return new Intl.NumberFormat("es-CL", { style: "percent", minimumFractionDigits: dec == null ? 1 : dec, maximumFractionDigits: dec == null ? 1 : dec }).format(n(v)); }
function pctSigno(v) { return (n(v) > 0 ? "+" : "") + pct(v); }
function num(v, d) { return new Intl.NumberFormat("es-CL", { maximumFractionDigits: d == null ? 4 : d }).format(n(v)); }
function signo(v) { return n(v) > 0.00001 ? "up" : n(v) < -0.00001 ? "down" : ""; }
function conSigno(v, f) { f = f || pesosSin; return (n(v) > 0 ? "+" : "") + f(v); }

/* Números escritos a la chilena: en pesos 1.234 = mil doscientos treinta y cuatro; en decimales, la coma separa. */
function pn(s, modo) {
  if (typeof s === "number") return s;
  s = String(s == null ? "" : s).trim().replace(/US\$/i, "").replace(/UF/i, "").replace(/[$\s]/g, "");
  if (!s) return NaN;
  var neg = /^[-−]/.test(s);
  s = s.replace(/^[-−]/, "");
  if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
  else { var p = s.split("."); if (p.length > 2) s = p.join(""); else if (p.length === 2 && modo !== "dec" && p[1].length === 3) s = p.join(""); }
  var v = Number(s);
  return isNaN(v) ? NaN : neg ? -v : v;
}
function inNum(v, dec) { if (vacio(v) || !isFinite(Number(v))) return ""; return new Intl.NumberFormat("es-CL", { maximumFractionDigits: dec == null ? 8 : dec, useGrouping: dec === 0 }).format(Number(v)); }

/* ================================================================ íconos */
var IC = {
  fintual: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  racional: '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>',
  zesty: '<path d="M5 20V12M10 20V7M15 20V10M20 20V4"/>',
  otros: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5 12 22l9-4.5" opacity=".5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M5 20V11M11 20V5M17 20v-7M2 20h20"/>',
  cog: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  alerta: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
  in: '<path d="M12 4v13M6 11l6 6 6-6"/><path d="M5 20h14"/>',
  out: '<path d="M12 20V7M6 13l6-6 6 6"/><path d="M5 4h14"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.6 0-2.7.8-2.7 2s1.1 1.7 2.7 2 2.8.8 2.8 2-1.2 2-2.8 2c-1.2 0-2.2-.5-2.7-1.4M12 6.5v1.5M12 16v1.5"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2.5 3.5h3l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.4-1.1L21 7.5H6.4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.2"/>',
  usd: '<path d="M12 3v18M16.5 7.5c-.8-1.2-2.4-2-4.5-2-2.8 0-4.5 1.3-4.5 3.2 0 4.3 9 2.4 9 6.6 0 1.9-1.8 3.2-4.5 3.2-2.2 0-3.9-.9-4.7-2.3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  bank: '<path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
};
function icon(k, cls) { return '<svg class="' + (cls || "ic") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || "") + "</svg>"; }

/* ================================================================ datos y sincronización (misma mecánica que «Hogar») */
function vacioS() { var s = {}; TABLAS.forEach(function (t) { s[t] = []; }); return s; }
function foto() {
  var b = {};
  TABLAS.forEach(function (t) { b[t] = {}; S[t].forEach(function (x) { b[t][x[LLAVE[t]]] = JSON.stringify(x); }); });
  return b;
}
function cargar() {
  try { S = JSON.parse(lsGet(K.datos) || "null"); } catch (e) { S = null; }
  if (!S || !S.mov) S = vacioS();
  TABLAS.forEach(function (t) { if (!S[t]) S[t] = []; });
  try { conn = JSON.parse(lsGet(K.con) || "null"); } catch (e) { conn = null; }
  try { cola = JSON.parse(lsGet(K.cola) || "[]"); } catch (e) { cola = []; }
  try { base = JSON.parse(lsGet(K.base) || "null"); } catch (e) { base = null; }
  try { pref = Object.assign(pref, JSON.parse(lsGet(K.pref) || "{}")); } catch (e) {}
  if (!base || !base.fot) base = foto();
  ultimaSync = S.ultimaSync || null;
  var h = location.hash || "";
  if (h.indexOf("#c=") === 0) {
    try {
      var c = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(h.slice(3))))));
      if (c.u && c.k) { conn = { url: c.u, key: c.k }; lsSet(K.con, JSON.stringify(conn)); ui.aviso = "Conectado a tu planilla. Trayendo los datos…"; }
    } catch (e) { ui.aviso = "El enlace de conexión no es válido. Genera uno nuevo con «enviarEnlace»."; }
    try { history.replaceState(null, "", location.pathname + location.search + "#" + (pref.inicio || "fintual")); } catch (e) { location.hash = pref.inicio || "fintual"; }
  }
  guardarLocal();
}
function guardarLocal() {
  S.ultimaSync = ultimaSync;
  var ok = lsSet(K.datos, JSON.stringify(S));
  ok = lsSet(K.cola, JSON.stringify(cola)) && ok;
  ok = lsSet(K.base, JSON.stringify(base)) && ok;
  lsSet(K.pref, JSON.stringify(pref));
  memFalla = !ok;
  if (!ok) mostrarAviso("El celular no tiene espacio para guardar la copia local.");
}
function diferencias() {
  var ahora = foto(), ops = [];
  TABLAS.forEach(function (t) {
    var b = base[t] || {};
    Object.keys(ahora[t]).forEach(function (id) { if (ahora[t][id] !== b[id]) ops.push({ t: t, op: "put", id: id, d: JSON.parse(ahora[t][id]) }); });
    Object.keys(b).forEach(function (id) { if (!(id in ahora[t])) ops.push({ t: t, op: "del", id: id }); });
  });
  base = ahora;
  return ops;
}
function invalidar() { Mcache = null; Hcache = {}; IDX = null; }
function guardar(msg, silencioso) {
  invalidar();
  var ops = diferencias();
  if (conn && ops.length) cola = cola.concat(ops);
  guardarLocal();
  if (!silencioso) render();
  if (msg) mostrarAviso(msg);
  if (conn && ops.length) enviar();
}
function api(cuerpo) {
  return fetch(conn.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ k: conn.key }, cuerpo)), redirect: "follow" })
    .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
    .then(function (j) { if (!j.ok) throw new Error(j.error || "error"); return j; });
}
function textoError(e) {
  var m = String(e && e.message || e);
  if (m === "clave") return "La clave no coincide con la de la planilla.";
  if (m.indexOf("http") === 0) return "La planilla respondió con un error (" + m + "). Revisa la URL.";
  if (/Failed to fetch|NetworkError|Load failed|JSON/i.test(m)) return navigator.onLine === false ? "Sin señal. Los cambios quedan en este celular y se envían solos al volver." : "La URL no devolvió datos de la planilla. Revisa que termine en /exec y que la implementación tenga acceso para «Cualquier usuario».";
  return "La planilla respondió: " + m;
}
function aplicarLocal(o) {
  var arr = S[o.t], k = LLAVE[o.t], i = -1;
  if (!arr) return;
  arr.forEach(function (x, j) { if (String(x[k]) === String(o.id)) i = j; });
  if (o.op === "del") { if (i >= 0) arr.splice(i, 1); }
  else if (i >= 0) arr[i] = o.d; else arr.push(o.d);
}
function desdeServidor(d) {
  TABLAS.forEach(function (t) { S[t] = d[t] || []; });
  cola.forEach(aplicarLocal);
  base = foto();
  ultimaSync = Date.now();
  invalidar();
  guardarLocal();
  soportaFot = Array.isArray(d.fot);
  var cambio = migrar();
  if (cambio) invalidar();
  cambio = fotoDiaria() || cambio;
  var activo = document.activeElement;
  if (!ui.pila.length && !(activo && /INPUT|SELECT|TEXTAREA/.test(activo.tagName))) render(); else pintarSync();
  if (cambio) guardar("", true);
}
function enviar() {
  if (!conn || sincronizando || !cola.length) return;
  sincronizando = true; pintarSync();
  var lote = cola.slice();
  api({ a: "ops", ops: lote }).then(function (j) {
    cola = cola.slice(lote.length); errSync = ""; sincronizando = false; desdeServidor(j.data);
  }).catch(function (e) { errSync = textoError(e); guardarLocal(); }).then(function () {
    sincronizando = false; pintarSync();
    if (cola.length && !errSync) enviar();
  });
}
function traer(forzar) {
  if (!conn || sincronizando) return;
  if (cola.length) return enviar();
  if (!forzar && ultimaSync && Date.now() - ultimaSync < 45000) return;
  sincronizando = true; pintarSync();
  api({ a: "all" }).then(function (j) { errSync = ""; sincronizando = false; desdeServidor(j.data); })
    .catch(function (e) { errSync = textoError(e); })
    .then(function () { sincronizando = false; pintarSync(); });
}
function actualizarPreciosRemoto() {
  if (!conn) return mostrarAviso("Conecta la app a la planilla para actualizar precios.");
  if (sincronizando) return;
  if (cola.length) { enviar(); return mostrarAviso("Primero se envían tus cambios pendientes; vuelve a intentarlo en unos segundos."); }
  sincronizando = true; pintarSync(); mostrarAviso("Actualizando precios… puede tardar unos 20 segundos.");
  api({ a: "precios" }).then(function (j) { errSync = ""; sincronizando = false; desdeServidor(j.data); mostrarAviso(j.mensaje || "Precios actualizados."); })
    .catch(function (e) { errSync = textoError(e); mostrarAviso(errSync); })
    .then(function () { sincronizando = false; pintarSync(); });
}
function conectar(url, clave) {
  url = String(url || "").trim(); clave = String(clave || "").trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return mostrarAviso("La URL debe empezar con https://script.google.com/ y terminar en /exec.");
  conn = { url: url, key: clave };
  sincronizando = true; pintarSync();
  api({ a: "all" }).then(function (j) {
    lsSet(K.con, JSON.stringify(conn)); cola = []; errSync = ""; sincronizando = false;
    desdeServidor(j.data); cerrarHoja(true); location.hash = pref.inicio || "fintual"; render();
    mostrarAviso("Conectado. Se trajeron los datos de la planilla.");
  }).catch(function (e) {
    conn = null; lsDel(K.con); errSync = ""; mostrarAviso("No se pudo conectar. " + textoError(e));
  }).then(function () { sincronizando = false; pintarSync(); });
}
function desconectar() { conn = null; cola = []; errSync = ""; lsDel(K.con); guardarLocal(); cerrarHoja(true); render(); mostrarAviso("Este celular quedó desconectado. Los datos siguen guardados aquí."); }
function textoSync() {
  if (!conn) return "sin conectar";
  if (sincronizando) return "sincronizando…";
  if (errSync) return cola.length ? "sin conexión · " + cola.length + " por enviar" : "sin conexión";
  if (cola.length) return cola.length + " por enviar";
  return ultimaSync ? "al día " + hm(ultimaSync) : "conectado";
}
function pintarSync() {
  var el = $("sync-st");
  if (el) { el.textContent = textoSync(); el.className = "sync " + (!conn ? "" : errSync ? "err" : cola.length || sincronizando ? "busy" : "ok"); }
}

/* Plan de ahorro: vive en la hoja Parametros, se edita en Estadísticas › Plan. */
var PLAN_DEF = [
  ["plan_desde", "2027-01-01", "Mes desde el que rige el plan de ahorro."],
  ["plan_apv", 230000, "Plan mensual: APV-A en Fintual."],
  ["plan_renuncia", 250000, "Plan mensual: objetivo Renuncia Feliz."],
  ["plan_provisiones", 200000, "Plan mensual: objetivo Provisiones."],
  ["plan_metas", 20000, "Plan mensual: total para las metas compartidas (Vacaciones, Hogar y Danko)."],
  ["plan_fge", 300000, "Plan mensual: CFIETFGE en Zesty."],
  ["plan_chile", 200000, "Plan mensual, solo cuando alcance: acciones chilenas en Zesty."],
  ["plan_renuncia_meta", 8000000, "Meta del objetivo Renuncia Feliz."],
  ["plan_provisiones_meta", 1000000, "Mínimo que quieres tener en Provisiones a fin de año, con el impuesto de abril pagado."],
  ["plan_apv_tope", 2929560, "Aporte anual al APV-A que alcanza el bono máximo del Estado: 15% con tope de 6 UTM, es decir, 40 UTM. Con la UTM de enero de 2027 ($73.239)."],
  ["plan_ingreso", 3858000, "Ingreso líquido mensual esperado: honorarios con 16% de retención (unos $3.445.000) más el arriendo del departamento ($413.000)."],
  ["plan_casa", 790000, "Tu aporte mensual a la casa más tu mitad de Carmen. Si la app Gastos está en este celular, se usa el dato real."],
  ["plan_hipoteca_uf", 10.5, "Dividendo hipotecario mensual del departamento, en UF."],
  ["plan_personal", 1444000, "Presupuesto mensual de gasto personal, con viajes. Si la app Gastos está en este celular, se usa el suyo."]
];
/* Dividendo anual por acción de Zesty: lo cobrado en los últimos 12 meses, dividido por las acciones que tenías en cada pago. */
function actualizarDivs() {
  var hoy = hoyISO(), desde = sumarDias(hoy, -365), t = {}, cambio = false; IDX = null;
  S.mov.forEach(function (m) {
    if (m.plataforma !== "Zesty" || m.tipo !== "Dividendo" || m.fecha <= desde || m.fecha > hoy) return;
    var q = cantidadEn("Zesty", m.activo, sumarDias(m.fecha, -1)).q; if (q > 0) t[m.activo] = (t[m.activo] || 0) + n(m.monto) / q;
  });
  S.pre.forEach(function (p, i) {
    if (!(p.ticker in t)) return;
    var b = String(p.base_div || ""); if (b && !/^(Cobrado|Por completar)/i.test(b)) return;
    var v = Math.round(t[p.ticker] * 10000) / 10000; if (Math.abs(v - n(p.div_anual)) < 0.005 * Math.max(v, 0.01)) return;
    S.pre[i] = Object.assign({}, p, { div_anual: v, base_div: "Cobrado en los últimos 12 meses (lo calcula la app)" }); cambio = true;
  });
  return cambio;
}
/* Migración desde la v4: el departamento pasa de supuestos a cuentas, y se agregan Reity y Buda. */
function migrar() {
  if (!S.cta.length) return false;
  var hoy = hoyISO(), cambio = false;
  var existe = function (f) { return S.cta.some(f); };
  var nueva = function (o) { S.cta.push(Object.assign({ cuenta: "", plataforma: "Otros", tipo: "manual", instrumento: "", bloque: "Otros activos", clase: "", regimen: "", moneda: "CLP", estado: "Vigente", meta_uf: "", orden: S.cta.length + 1, nota: "", actualizado: "" }, o)); cambio = true; };
  if (!existe(function (c) { return c.tipo === "inmueble"; })) {
    var v = par("depto_valor_uf", 0), d = par("depto_deuda_uf", 0);
    nueva({ cuenta: "Departamento Santiago Centro", plataforma: "Inmobiliario", tipo: "inmueble", instrumento: "1D1B · 36 m² · DFL-2", bloque: "Inmobiliario", clase: "Inmobiliario", regimen: "DFL-2", moneda: "UF", nota: "Valor de mercado estimado. Actualízalo cuando tengas una tasación." });
    nueva({ cuenta: "Crédito hipotecario", plataforma: "Inmobiliario", tipo: "deuda", instrumento: "Termina en 2033", bloque: "Inmobiliario", clase: "Deuda", regimen: "", moneda: "UF", nota: "Saldo insoluto según el certificado del banco." });
    if (v) S.sal.push({ id: "Departamento Santiago Centro|" + hoy, fecha: hoy, cuenta: "Departamento Santiago Centro", valor: v, moneda: "UF", nota: "Desde los supuestos de la v4", actualizado: "" });
    if (d) S.sal.push({ id: "Crédito hipotecario|" + hoy, fecha: hoy, cuenta: "Crédito hipotecario", valor: d, moneda: "UF", nota: "Desde los supuestos de la v4", actualizado: "" });
  }
  if (!existe(function (c) { return c.plataforma === "Reity"; })) nueva({ cuenta: "Reity", plataforma: "Reity", tipo: "manual", instrumento: "Tokens inmobiliarios", bloque: "Vivienda", clase: "Inmobiliario tokenizado", regimen: "", nota: "Tokens a la venta en el mercado secundario; lo que se reciba va al carril Vivienda." });
  var parNuevo = function (k, v, nota) { if (!S.par.some(function (x) { return x.clave === k; })) { S.par.push({ clave: k, valor: v, nota: nota, actualizado: "" }); cambio = true; } };
  parNuevo("meta_parcial", 0.4, "Meta intermedia: parte del gasto objetivo que quieres cubrir primero con rentas y retiros (por ejemplo, 40%).");
  parNuevo("dias_caja_vieja", 60, "Días después de los cuales la caja de una corredora se marca para confirmar.");
  PLAN_DEF.forEach(function (p) { parNuevo(p[0], p[1], p[2]); });
  if (actualizarDivs()) cambio = true;
  if (!existe(function (c) { return c.plataforma === "Buda"; })) nueva({ cuenta: "Buda (cripto)", plataforma: "Buda", tipo: "manual", instrumento: "Criptomonedas", bloque: "Otros activos", clase: "Cripto", regimen: "", nota: "Valor en pesos que muestra Buda." });
  return cambio;
}
/* Una foto por día con el valor de cada plataforma y bloque: arma la historia semanal. */
function fotoDiaria() {
  if (!conn || !soportaFot || !S.cta.length || !S.pre.length) return false;
  var M = modelo(), hoy = M.hoy, x = { fecha: hoy, tc: M.tc, uf: M.uf, actualizado: "" };
  GRUPOS.forEach(function (g) { x["g_" + g.k] = Math.round(M.grupos[g.k].clp); });
  BLOQUES.forEach(function (b) { x[b.c] = Math.round(M.bloques[b.k] || 0); });
  var i = -1; S.fot.forEach(function (f, j) { if (f.fecha === hoy) i = j; });
  if (i >= 0) {
    var y = S.fot[i], igual = Object.keys(x).every(function (k) { return k === "actualizado" || k === "fecha" || Math.abs(n(x[k]) - n(y[k])) < 1; });
    if (igual) return false;
    S.fot[i] = x;
  } else S.fot.push(x);
  invalidar();
  return true;
}

/* ================================================================ modelo */
function par(k, def) {
  for (var i = 0; i < S.par.length; i++) if (S.par[i].clave === k) {
    var v = S.par[i].valor;
    if (vacio(v)) return def;
    if (typeof def === "number") { var x = typeof v === "number" ? v : pn(v, "dec"); return isNaN(x) ? def : x; }
    return v;
  }
  return def;
}
function precioDe(tk) { for (var i = 0; i < S.pre.length; i++) if (S.pre[i].ticker === tk) return S.pre[i]; return null; }
function tcVigente() { var p = precioDe("USDCLP"); return p && n(p.precio) > 0 ? n(p.precio) : 950; }
function ufVigente() { var p = precioDe("UF"); return p && n(p.precio) > 0 ? n(p.precio) : 40000; }
function fotosYCierres() { return S.fot.concat(S.cie); }
function tcEn(d) { var b = null; fotosYCierres().forEach(function (x) { if (x.fecha <= d && n(x.tc) > 0 && (!b || x.fecha > b.fecha)) b = x; }); return b ? n(b.tc) : tcVigente(); }
function ufEn(d) { var b = null; fotosYCierres().forEach(function (x) { if (x.fecha <= d && n(x.uf) > 0 && (!b || x.fecha > b.fecha)) b = x; }); return b ? n(b.uf) : ufVigente(); }
function clpMov(m) { if (m.moneda === "USD") return n(m.monto_clp) || n(m.monto) * tcEn(m.fecha); if (m.moneda === "UF") return n(m.monto_clp) || n(m.monto) * ufEn(m.fecha); return n(m.monto); }
function clpDe(m, tc) { if (m.moneda === "USD") return n(m.monto_clp) || n(m.monto) * tc; return n(m.monto); }
function grupoDe(plat) { plat = String(plat || ""); if (plat === "Fintual" || plat === "Fintual Acciones") return "fintual"; if (plat === "Racional") return "racional"; if (plat === "Zesty") return "zesty"; return "otros"; }
var EF_CAJA = { "Depósito": 1, "Retiro": -1, "Compra USD": 1, "Venta USD": -1, "Compra": -1, "Venta": 1, "Dividendo": 1, "Ajuste": 1, "Traspaso": 1 };
var EF_OBJ = { "Aporte": 1, "Rescate": -1, "Traspaso": 1, "Ajuste": 1 };
function cuentaDe(nombre) { for (var i = 0; i < S.cta.length; i++) if (S.cta[i].cuenta === nombre) return S.cta[i]; return null; }
function bloqueDeCuenta(nombre) { var c = cuentaDe(nombre); return c ? c.bloque : ""; }
function activoDe(plat, tk) { for (var i = 0; i < S.act.length; i++) if (S.act[i].plataforma === plat && S.act[i].ticker === tk) return S.act[i]; return null; }
function factor(mon, tc, uf) { return mon === "USD" ? tc : mon === "UF" ? uf : 1; }
function signoCta(c) { return c.tipo === "deuda" ? -1 : 1; }
var IDX = null;
function indices() {
  if (IDX) return IDX;
  var porCta = {}, salCta = {}, porAct = {};
  S.mov.forEach(function (m) {
    if (m.cuenta) (porCta[m.cuenta] = porCta[m.cuenta] || []).push(m);
    if (m.tipo === "Compra" || m.tipo === "Venta" || m.tipo === "Apertura") (porAct[m.plataforma + ":" + m.activo] = porAct[m.plataforma + ":" + m.activo] || []).push(m);
  });
  S.sal.forEach(function (s) { (salCta[s.cuenta] = salCta[s.cuenta] || []).push(s); });
  IDX = { s: S, porCta: porCta, salCta: salCta, porAct: porAct, n: S.mov.length + S.sal.length };
  return IDX;
}
/* Valor de una cuenta (en su moneda) al cierre del día d: último saldo informado ≤ d + movimientos posteriores. */
function valorCuentaEn(c, d) {
  var I = indices(), ult = null, ef = c.tipo === "caja" ? EF_CAJA : EF_OBJ, post = 0, hay = false;
  (I.salCta[c.cuenta] || []).forEach(function (s) { if (s.fecha <= d && (!ult || s.fecha > ult.fecha)) ult = s; });
  (I.porCta[c.cuenta] || []).forEach(function (m) { if (m.fecha <= d && (!ult || m.fecha > ult.fecha)) { var e = ef[m.tipo]; if (e) { post += e * n(m.monto); hay = true; } } });
  if (!ult && !hay) return null;
  var v = (ult ? n(ult.valor) : 0) + post;
  if (!ult && c.tipo === "caja") v = Math.max(0, v);
  return v;
}
function cantidadEn(plat, tk, d) {
  var ms = indices().porAct[plat + ":" + tk] || [], q = 0, qc = 0, mc = 0;
  ms.forEach(function (m) { if (m.fecha > d) return; if (m.tipo === "Venta") q -= n(m.cantidad); else { q += n(m.cantidad); qc += n(m.cantidad); mc += n(m.monto); } });
  return { q: q, cp: qc ? mc / qc : 0 };
}
/* Fintual (objetivos + Fintual Acciones a costo) en cualquier fecha: permite la historia completa desde 2021. */
function fintualEn(d) {
  var tc = tcEn(d), t = 0, hay = false, fa = 0;
  S.cta.forEach(function (c) {
    if (grupoDe(c.plataforma) !== "fintual") return;
    var v = valorCuentaEn(c, d); if (v == null) return;
    hay = true; t += v * factor(c.moneda, tc, 1);
    if (c.plataforma === "Fintual Acciones") fa += v * tc;
  });
  S.act.forEach(function (a) { if (a.plataforma !== "Fintual Acciones") return; var x = cantidadEn(a.plataforma, a.ticker, d); if (x.q > 0) { t += x.q * x.cp * tc; fa += x.q * x.cp * tc; hay = true; } });
  return hay ? { v: t, fa: fa } : null;
}

function modelo() {
  if (Mcache && Mcache.hoy === hoyISO()) return Mcache;
  var tc = tcVigente(), uf = ufVigente(), hoy = hoyISO(), I = indices();
  var diasP = par("dias_precio_viejo", 5), diasS = par("dias_saldo_viejo", 40), ret = par("retencion_eeuu", 0.15);
  var pos = S.act.map(function (a) {
    var ms = I.porAct[a.plataforma + ":" + a.ticker] || [], qc = 0, mc = 0, qv = 0;
    ms.forEach(function (m) { if (m.tipo === "Venta") qv += n(m.cantidad); else { qc += n(m.cantidad); mc += n(m.monto); } });
    var q = qc - qv; if (Math.abs(q) < 1e-6) q = 0;
    var cp = qc ? mc / qc : 0, pr = precioDe(a.ticker), p = pr ? n(pr.precio) : 0;
    var fx = a.moneda === "USD" ? tc : 1, valor = q * p, costo = q * cp, div = pr ? n(pr.div_anual) : 0;
    return { a: a, id: a.id, ticker: a.ticker, nombre: a.nombre || a.ticker, plataforma: a.plataforma, g: grupoDe(a.plataforma), bloque: a.bloque, rol: a.rol || "", moneda: a.moneda,
      cantidad: q, costoProm: cp, costo: costo, costoClp: costo * fx, precio: p, fechaPrecio: pr ? pr.fecha : "", fuente: pr ? pr.fuente : "", valor: valor, clp: valor * fx,
      gan: valor - costo, ganClp: (valor - costo) * fx, ganPct: costo ? (valor - costo) / costo : 0, divAnual: div, divNetoClp: q * div * (a.moneda === "USD" ? (1 - ret) * tc : 1),
      rend: p ? div / p : 0, techo: vacio(a.techo) ? null : n(a.techo), objetivo: vacio(a.objetivo) ? null : n(a.objetivo),
      vigente: a.estado !== "Cerrada", precioViejo: q > 0 && precioEsViejo(pr, hoy), movs: ms };
  });
  var porPlat = {};
  pos.forEach(function (p) { porPlat[p.plataforma] = (porPlat[p.plataforma] || 0) + p.clp; });
  pos.forEach(function (p) { p.pesoPlat = porPlat[p.plataforma] ? p.clp / porPlat[p.plataforma] : 0; });
  var ctas = S.cta.map(function (c) {
    var sal = I.salCta[c.cuenta] || [], ult = null;
    sal.forEach(function (s) { if (!ult || s.fecha >= ult.fecha) ult = s; });
    var f0 = ult ? ult.fecha : "", ms = I.porCta[c.cuenta] || [], post = 0, ap = 0, hayAp = false, ef = c.tipo === "caja" ? EF_CAJA : EF_OBJ;
    ms.forEach(function (m) {
      var e = ef[m.tipo];
      if (e && m.fecha > f0) post += e * n(m.monto);
      if (c.tipo !== "caja" && EF_OBJ[m.tipo] && m.tipo !== "Ajuste") { ap += EF_OBJ[m.tipo] * n(m.monto); if (m.tipo === "Aporte") hayAp = true; }
    });
    var v = (ult ? n(ult.valor) : 0) + post, s = signoCta(c);
    return { c: c, cuenta: c.cuenta, plataforma: c.plataforma, g: grupoDe(c.plataforma), tipo: c.tipo, bloque: c.bloque, moneda: c.moneda, vigente: c.estado !== "Cerrada",
      saldo: ult, post: post, valor: v, clp: v * factor(c.moneda, tc, uf) * s, aportes: hayAp ? ap : null, plusvalia: hayAp ? v - ap : null,
      sinSaldo: !ult && !ms.length, viejo: c.estado !== "Cerrada" && (!ult || dias(ult.fecha, hoy) > (c.tipo === "caja" ? par("dias_caja_vieja", 60) : diasS)), saldos: sal.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), movs: ms };
  });
  var bl = {}; BLOQUES.forEach(function (b) { bl[b.k] = 0; });
  pos.forEach(function (p) { bl[p.bloque] = (bl[p.bloque] || 0) + p.clp; });
  ctas.forEach(function (c) { bl[c.bloque] = (bl[c.bloque] || 0) + c.clp; });
  var total = 0; FIN.forEach(function (b) { total += bl[b.k] || 0; });
  var inmob = bl["Inmobiliario"] || 0;
  var grupos = {};
  GRUPOS.forEach(function (g) { grupos[g.k] = { clp: 0, fin: 0, pos: [], ctas: [] }; });
  pos.forEach(function (p) { var G = grupos[p.g]; G.pos.push(p); G.clp += p.clp; G.fin += p.clp; });
  ctas.forEach(function (c) { var G = grupos[c.g]; G.ctas.push(c); G.clp += c.clp; if (c.bloque !== "Inmobiliario") G.fin += c.clp; });
  /* libertad financiera */
  var incluyeJub = String(par("incluir_jubilacion", "No")).toLowerCase().indexOf("s") === 0;
  var perim = bl["Núcleo Racional"] + bl["Carril renta"] + bl["Carril FIRE"] + (incluyeJub ? bl["Jubilación"] : 0);
  var gasto = par("gasto_mensual", 0), rentaDepto = par("depto_renta_neta_uf", 0) * uf, tasa = par("tasa_retiro", 0.03) || 0.03;
  var objetivo = Math.max(0, (gasto - rentaDepto) * 12) / tasa;
  var nac = String(par("fecha_nacimiento", "1986-08-31")).slice(0, 10), edad = (aFecha(hoy) - aFecha(nac)) / (365.2425 * 864e5);
  var r = par("retorno_real", 0.05), pmt = par("aporte_mensual_lf", 0) * 12, anios = null;
  if (perim >= objetivo) anios = 0;
  else if (r > 0 && (perim + pmt / r) > 0) anios = Math.log((objetivo + pmt / r) / (perim + pmt / r)) / Math.log(1 + r);
  var mp = par("meta_parcial", 0.4), objP = Math.max(0, (gasto * mp - rentaDepto) * 12) / tasa, aniosP = null;
  if (objP > 0) { if (perim >= objP) aniosP = 0; else if (r > 0 && (perim + pmt / r) > 0) aniosP = Math.log((objP + pmt / r) / (perim + pmt / r)) / Math.log(1 + r); }
  var edadObj = par("edad_objetivo", 50), N = Math.max(0.5, edadObj - edad), gN = Math.pow(1 + r, N);
  var aporteReq = Math.max(0, (objetivo - perim * gN) * r / (gN - 1)) / 12;
  /* dividendos */
  var desde = sumarDias(hoy, -365), cobrados = 0, cobG = {};
  GRUPOS.forEach(function (g) { cobG[g.k] = 0; });
  S.mov.forEach(function (m) { if (m.tipo !== "Dividendo" || m.fecha < desde) return; var v = clpDe(m, tc); cobrados += v; cobG[grupoDe(m.plataforma)] += v; });
  var estimado = 0, estG = {}; GRUPOS.forEach(function (g) { estG[g.k] = 0; });
  pos.forEach(function (p) { estimado += p.divNetoClp; estG[p.g] += p.divNetoClp; });
  var espec = 0; pos.forEach(function (p) { if (/especulativ/i.test(p.rol)) espec += p.clp; });
  var carril = 0; pos.forEach(function (p) { if (p.bloque === "Carril renta" && !/especulativ/i.test(p.rol) && p.cantidad > 0) carril += p.clp; });
  pos.forEach(function (p) { p.pesoCarril = p.bloque === "Carril renta" && carril ? p.clp / carril : null; });
  var M = { tc: tc, uf: uf, hoy: hoy, pos: pos, ctas: ctas, bloques: bl, total: total, inmob: inmob, patrimonio: total + inmob, grupos: grupos,
    lf: { perim: perim, objetivo: objetivo, avance: objetivo ? perim / objetivo : 0, gasto: gasto, rentaDepto: rentaDepto, tasa: tasa, r: r, pmt: pmt / 12,
      anios: anios, edad: edad, edadLlega: anios == null ? null : edad + anios, edadObj: edadObj, aporteReq: aporteReq, incluyeJub: incluyeJub, mp: mp, objP: objP, avanceP: objP ? perim / objP : 0, aniosP: aniosP, edadLlegaP: aniosP == null ? null : edad + aniosP },
    div: { cobrados: cobrados, estimado: estimado, cobG: cobG, estG: estG }, espec: espec, carril: carril };
  M.alertas = alertas(M);
  M.pend = pendientes(M);
  Mcache = M;
  return M;
}

/* Flujos externos por bloque entre dos fechas (desde exclusivo, hasta inclusivo), para los cierres. */
function flujosBloque(desde, hasta, tc) {
  var f = {}, divs = 0;
  BLOQUES.forEach(function (b) { f[b.k] = 0; });
  S.mov.forEach(function (m) {
    if (!(m.fecha > desde && m.fecha <= hasta)) return;
    var v = clpDe(m, tc), bc = bloqueDeCuenta(m.cuenta), a = activoDe(m.plataforma, m.activo), ba = a ? a.bloque : bc;
    if (!(bc in f)) return;
    switch (m.tipo) {
      case "Aporte": case "Depósito": case "Compra USD": f[bc] += v; break;
      case "Rescate": case "Retiro": case "Venta USD": f[bc] -= v; break;
      case "Traspaso": f[bc] += n(m.monto); break;
      case "Compra": if (ba !== bc && ba in f) { f[ba] += v; f[bc] -= v; } break;
      case "Venta": if (ba !== bc && ba in f) { f[ba] -= v; f[bc] += v; } break;
      case "Dividendo": divs += v; if (ba !== bc && ba in f) { f[ba] -= v; f[bc] += v; } break;
    }
  });
  var tot = 0; FIN.forEach(function (b) { tot += f[b.k] || 0; });
  return { porBloque: f, total: tot, dividendos: divs };
}
/* Flujos externos y dividendos por plataforma entre dos fechas. */
function flujosGrupo(desde, hasta, tc) {
  var f = { fintual: 0, racional: 0, zesty: 0, otros: 0 }, dv = { fintual: 0, racional: 0, zesty: 0, otros: 0 };
  S.mov.forEach(function (m) {
    if (!(m.fecha > desde && m.fecha <= hasta)) return;
    var g = grupoDe(m.plataforma), s = 0;
    switch (m.tipo) {
      case "Aporte": case "Depósito": case "Compra USD": s = 1; break;
      case "Rescate": case "Retiro": case "Venta USD": s = -1; break;
      case "Dividendo": dv[g] += tc ? clpDe(m, tc) : clpMov(m); return;
      default: return;
    }
    if (bloqueDeCuenta(m.cuenta) === "Inmobiliario") return;
    f[g] += s * (tc ? clpDe(m, tc) : clpMov(m));
  });
  return { f: f, total: f.fintual + f.racional + f.zesty + f.otros, dv: dv, dvTotal: dv.fintual + dv.racional + dv.zesty + dv.otros };
}
/* Flujo externo total entre dos fechas: usa el flujo guardado en cada cierre (como la hoja Evolución) y calcula el resto con los movimientos. */
function flujoTodo(ini, fin) {
  var cs = S.cie.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), cur = ini, t = 0;
  cs.forEach(function (c, i) {
    if (!(c.fecha > ini && c.fecha <= fin)) return;
    var prev = i ? cs[i - 1] : null;
    if (prev && prev.fecha >= cur && prev.fecha === cur) t += flujoCierre(c);
    else if (prev && prev.fecha >= ini) { t += flujosGrupo(cur, prev.fecha).total + flujoCierre(c); }
    else t += flujosGrupo(cur, c.fecha).total;
    cur = c.fecha;
  });
  return t + flujosGrupo(cur, fin).total;
}
function totalCierre(c) { var t = 0; FIN.forEach(function (b) { t += n(c[b.c]); }); return t; }
function flujoCierre(c) { var t = 0; FIN.forEach(function (b) { t += n(c["f_" + b.c]); }); return t; }
function inmobCierre(c) { return !vacio(c.inmob) ? n(c.inmob) : n(c.depto_uf) * n(c.uf); }
/* Valor de cada plataforma en un cierre. Los cierres antiguos guardan bloques: se separan con los saldos de Fintual. */
function gruposDeCierre(c) {
  if (!vacio(c.g_fintual)) return { fintual: n(c.g_fintual), racional: n(c.g_racional), zesty: n(c.g_zesty), otros: n(c.g_otros), aprox: false };
  var d = c.fecha, fe = fintualEn(d) || { v: 0, fa: 0 };
  var lfC = cuentaDe("Libertad Financiera"), apC = cuentaDe("Jubilación APV-A");
  var lf = lfC ? n(valorCuentaEn(lfC, d)) : 0, ap = apC ? n(valorCuentaEn(apC, d)) : 0;
  var fire = n(c.fire), jub = n(c.jubilacion), nuc = n(c.nucleo);
  lf = Math.min(lf, fire); ap = Math.min(ap, jub); var fa = Math.min(fe.fa, nuc);
  var fin = n(c.liquidez) + n(c.metas) + n(c.vivienda) + ap + lf + fa;
  return { fintual: fin, racional: nuc - fa, zesty: n(c.renta) + fire - lf, otros: jub - ap + n(c.otros_act) + inmobCierre(c), aprox: true };
}

/* Puntos con valor conocido: cierres, fotos diarias y hoy. */
function puntos() {
  if (Hcache.puntos) return Hcache.puntos;
  var M = modelo(), map = {};
  S.cie.forEach(function (c) {
    var g = gruposDeCierre(c), im = inmobCierre(c);
    map[c.fecha] = { fecha: c.fecha, src: "cierre", c: c, g: g, fin: totalCierre(c), inmob: im, pat: totalCierre(c) + im, aprox: g.aprox };
  });
  S.fot.forEach(function (f) {
    if (map[f.fecha] && map[f.fecha].src === "cierre" && !vacio(map[f.fecha].c.g_fintual)) return;
    var t = 0; FIN.forEach(function (b) { t += n(f[b.c]); });
    map[f.fecha] = { fecha: f.fecha, src: "foto", g: { fintual: n(f.g_fintual), racional: n(f.g_racional), zesty: n(f.g_zesty), otros: n(f.g_otros) }, fin: t, inmob: n(f.inmob), pat: t + n(f.inmob), aprox: false, c: map[f.fecha] && map[f.fecha].c };
  });
  map[M.hoy] = { fecha: M.hoy, src: "hoy", g: { fintual: M.grupos.fintual.clp, racional: M.grupos.racional.clp, zesty: M.grupos.zesty.clp, otros: M.grupos.otros.clp }, fin: M.total, inmob: M.inmob, pat: M.patrimonio, aprox: false };
  var arr = Object.keys(map).sort().map(function (k) { return map[k]; });
  Hcache.puntos = arr;
  return arr;
}
/* Valor financiero (sin inmobiliario) de un grupo o del total en un punto. */
function valorPunto(p, g) { if (g === "todo") return p.fin; if (g === "otros") return p.g.otros - p.inmob; return p.g[g]; }

/* Períodos: semana (lunes a domingo), mes o año, desde el primero con datos hasta hoy. */
function periodos(gran, desde) {
  var hoy = hoyISO(), out = [];
  if (gran === "anio") {
    for (var y = +desde.slice(0, 4); y <= +hoy.slice(0, 4); y++) out.push({ k: String(y), ini: (y - 1) + "-12-31", fin: y + "-12-31" > hoy ? hoy : y + "-12-31", label: String(y), tick: String(y), abierto: y + "-12-31" > hoy });
  } else if (gran === "mes") {
    for (var m = mesDe(desde); m <= mesDe(hoy); m = sumarMeses(m, 1)) {
      var f = finMes(m);
      out.push({ k: m, ini: finMes(sumarMeses(m, -1)), fin: f > hoy ? hoy : f, label: mesLargo(m), tick: m.slice(5) === "01" ? "ene " + m.slice(2, 4) : MESC[+m.slice(5) - 1], abierto: f > hoy, mes: m });
    }
  } else {
    for (var w = lunes(desde); w <= hoy; w = sumarDias(w, 7)) {
      var e = sumarDias(w, 6), d0 = aFecha(w);
      out.push({ k: w, ini: sumarDias(w, -1), fin: e > hoy ? hoy : e, label: "Semana del " + fechaCorta(w), tick: d0.getDate() <= 7 ? (d0.getMonth() === 0 ? String(d0.getFullYear()) : MESC[d0.getMonth()]) : "", abierto: e > hoy });
    }
  }
  return out;
}
function primeraFecha() { var f = hoyISO(); S.mov.forEach(function (m) { if (m.fecha && m.fecha < f) f = m.fecha; }); S.sal.forEach(function (s) { if (s.fecha && s.fecha < f) f = s.fecha; }); return f; }

/* Serie histórica de un grupo ("todo" = inversiones sin inmobiliario). */
function historia(gran, g) {
  var key = gran + "|" + g;
  if (Hcache[key]) return Hcache[key];
  var pts = puntos(), ps = periodos(gran, primeraFecha()), primero = null;
  pts.forEach(function (x) { if (x.src !== "hoy" && (!primero || x.fecha < primero)) primero = x.fecha; });
  var valorEn = function (fin, ini) {
    var p = null; pts.forEach(function (x) { if (x.fecha <= fin && (ini == null || x.fecha > ini) && (!p || x.fecha > p.fecha)) p = x; });
    if (p) return { v: valorPunto(p, g), p: p, exacto: !p.aprox, fecha: p.fecha };
    if (g === "fintual" && gran !== "semana") { var fe = fintualEn(fin); if (fe) return { v: fe.v, exacto: true, calc: true, fecha: fin }; }
    return null;
  };
  var prev = null, rows = [];
  ps.forEach(function (p) {
    var fl = flujosGrupo(p.ini, p.fin);
    var vf = valorEn(p.fin, p.ini);
    var r = { p: p, label: p.label, tick: p.tick, abierto: p.abierto, flujo: g === "todo" ? flujoTodo(p.ini, p.fin) : fl.f[g], div: g === "todo" ? fl.dvTotal : fl.dv[g], fl: fl, val: vf ? vf.v : null, valInfo: vf, segs: null, ret: null, res: null };
    if (g === "todo") {
      var pt = vf && vf.p;
      r.segs = GRUPOS.map(function (G) { return { n: G.n, c: G.col, v: pt ? (G.k === "otros" ? pt.g.otros - pt.inmob : pt.g[G.k]) : 0 }; });
      if (!pt && gran !== "semana" && (!primero || p.fin < primero)) { var fe = fintualEn(p.fin); if (fe) { r.segs[0].v = fe.v; r.parcial = true; } }
    }
    var ini = prev && prev.val != null ? prev.val : null;
    if (ini == null && vf) { var vi = valorEn(p.ini, null); if (vi && vi.fecha >= sumarDias(p.ini, -3)) ini = vi.v; }
    if (ini != null && r.val != null) {
      var F = r.flujo;
      r.res = r.val - ini - F; r.flujoRet = F;
      var den = ini + 0.5 * F; r.ret = Math.abs(den) > 1 ? r.res / den : null; r.ini = ini;
    }
    rows.push(r); prev = r;
  });
  var idx = 100, mx = 100;
  rows.forEach(function (r) { if (r.ret != null) idx *= 1 + r.ret; r.indice = idx; mx = Math.max(mx, idx); r.caida = idx / mx - 1; });
  Hcache[key] = rows;
  return rows;
}

function alertas(M) {
  var A = [], tE = par("techo_especulativo", 0.05);
  M.pos.forEach(function (p) {
    if (p.cantidad <= 0) return;
    if (p.techo != null && p.pesoPlat > p.techo) A.push({ g: 2, grupo: p.g, t: p.ticker + " pesa " + pct(p.pesoPlat) + " de " + p.plataforma, d: "Techo " + pct(p.techo, 0) + ". Corrígelo con aportes nuevos a otras posiciones antes que vendiendo.", ir: "pos:" + p.id });
    if (p.objetivo && p.pesoCarril != null && p.pesoCarril > p.objetivo + 0.05) A.push({ g: 1, grupo: p.g, t: p.ticker + " es " + pct(p.pesoCarril, 0) + " del carril renta", d: "Objetivo " + pct(p.objetivo, 0) + ". Las compras nuevas deberían ir a otras posiciones del carril.", ir: "pos:" + p.id });
    if (/vender/i.test(p.rol)) A.push({ g: 1, grupo: p.g, t: p.ticker + " está marcado para vender", d: "Sigue en cartera con " + millones(p.clp) + ". Decide y registra la venta, o cambia su rol.", ir: "pos:" + p.id });
  });
  if (M.lf.perim && M.espec / M.lf.perim > tE) A.push({ g: 2, grupo: null, t: "Bolsillo especulativo en " + pct(M.espec / M.lf.perim), d: "Techo " + pct(tE, 0) + " del perímetro de libertad financiera.", ir: "" });
  M.ctas.forEach(function (c) {
    if (c.vigente && c.tipo !== "deuda" && c.valor < -0.5) A.push({ g: 2, grupo: c.g, t: c.cuenta + " queda negativa", d: "Revisa los movimientos posteriores al último saldo o actualiza el saldo.", ir: "cta:" + c.cuenta });
  });
  A.sort(function (a, b) { return b.g - a.g; });
  return A;
}

/* «Por actualizar»: lo único que cuenta el número rojo. Cada aviso dice qué falta y trae su botón. */
function pendientes(M) {
  var P = [], hoy = M.hoy, vie = {};
  M.pos.forEach(function (p) { if (p.precioViejo) (vie[p.g] = vie[p.g] || []).push(p); });
  Object.keys(vie).forEach(function (g) {
    var v = vie[g], f0 = ""; v.forEach(function (p) { if (!f0 || (p.fechaPrecio && p.fechaPrecio < f0)) f0 = p.fechaPrecio; });
    P.push({ grupo: g, k: "precio", t: v.length === 1 ? "Precio de " + v[0].ticker + " sin actualizar" : v.length + " precios sin actualizar",
      d: (v.length > 1 ? v.slice(0, 4).map(function (p) { return p.ticker; }).join(", ") + (v.length > 4 ? " y " + (v.length - 4) + " más" : "") + ". " : "") + (f0 ? "El más antiguo es del " + fechaCorta(f0) + ". " : "Sin precio. ") + "Llegan solos a las 9:00 y 19:00; si no, actualízalos.", b: ["precios", "", "", "Actualizar"] });
  });
  GRUPOS.forEach(function (G) {
    var cs = M.ctas.filter(function (c) { return c.g === G.k && c.viejo; });
    cs.filter(function (c) { return c.tipo === "caja"; }).forEach(function (c) {
      P.push({ grupo: G.k, k: "caja", t: "Confirma la caja de " + c.plataforma, d: "La app la calcula con tus movimientos, pero el último saldo que anotaste es " + (c.saldo ? "del " + fechaCorta(c.saldo.fecha) : "ninguno") + ". Copia el saldo que muestra " + c.plataforma + " hoy.", b: c.plataforma === "Zesty" ? ["form", "sinc", "", "Traer"] : ["form", "saldos", c.cuenta, "Anotar"] });
    });
    var ot = cs.filter(function (c) { return c.tipo !== "caja"; });
    if (ot.length === 1) { var c = ot[0]; P.push({ grupo: G.k, k: "saldo", t: (c.sinSaldo ? "Falta el saldo de " : "Saldo antiguo de ") + c.cuenta, d: c.saldo ? "Último saldo del " + fechaCorta(c.saldo.fecha) + "." : "Anota cuánto vale hoy.", b: ["form", "saldos", "g:" + G.k, "Anotar"] }); }
    else if (ot.length > 1) { var f1 = ""; ot.forEach(function (c) { if (c.saldo && (!f1 || c.saldo.fecha < f1)) f1 = c.saldo.fecha; });
      P.push({ grupo: G.k, k: "saldo", t: ot.length + " saldos por actualizar", d: ot.map(function (c) { return c.cuenta + (c.sinSaldo ? " (sin saldo)" : ""); }).join(", ") + "." + (f1 ? " El más antiguo es del " + fechaCorta(f1) + "." : ""), b: ["form", "saldos", "g:" + G.k, "Actualizar"] }); }
  });
  if (+hoy.slice(8) >= 6 && mesDe(hoy) >= planDesde()) { var PM = planMes(mesDe(hoy)); ["fintual", "zesty"].forEach(function (g) {
    var F = PM.faltan.filter(function (l) { return l.g === g; }); if (!F.length) return;
    P.push({ grupo: g, k: "aporte", t: F.length === 1 ? "Falta " + F[0].n + " en el plan de " + MESES[+PM.mes.slice(5) - 1] : "Faltan " + F.length + " aportes del plan de " + MESES[+PM.mes.slice(5) - 1], d: F.map(function (l) { return l.n + " " + (pref.ocultar ? "" : pesosSin(l.meta - l.hecho)); }).join(", ") + ".", b: ["form", g === "zesty" ? "sinc" : "aporte", "", g === "zesty" ? "Traer" : "Anotar"] });
  }); }
  else if (+hoy.slice(8) >= 6) ["fintual", "zesty"].forEach(function (g) {
    var A = aportesMes(g, hoy); if (A && !A.hechos) P.push({ grupo: g, k: "aporte", t: "¿Ya hiciste " + (g === "zesty" ? "el depósito" : "los aportes") + " de " + MESES[+A.mes.slice(5) - 1] + "?", d: "No hay ninguno anotado. Lo habitual son " + pesos(A.falta) + ".", b: ["form", g === "zesty" ? "flujo" : "aporte", g === "zesty" ? "Zesty" : "", "Anotar"] });
  });
  var mesAnt = sumarMeses(mesDe(hoy), -1);
  if (S.cie.length && !S.cie.some(function (c) { return mesDe(c.fecha) === mesAnt; }))
    P.push({ grupo: null, k: "cierre", t: "Falta cerrar " + MESES[+mesAnt.slice(5) - 1] + " " + mesAnt.slice(0, 4), d: "El cierre guarda la foto de fin de mes y permite medir la rentabilidad mensual. Actualiza los saldos antes.", b: ["form", "cierre", "", "Cerrar mes"] });
  return P;
}
function pendHtml(x) {
  return '<div class="pend"><span class="pend-i">' + icon("reloj") + '</span><div class="grow"><b>' + esc(x.t) + "</b><small>" + esc(x.d) + '</small></div><button type="button" class="btn small sec" data-act="' + x.b[0] + '"' + (x.b[1] ? ' data-v="' + esc(x.b[1]) + '"' : "") + (x.b[2] ? ' data-x="' + esc(x.b[2]) + '"' : "") + ">" + esc(x.b[3]) + "</button></div>";
}
function cardPend(lista, titulo) {
  if (!lista.length) return "";
  return '<section class="card pendc" data-info="actualizar"><div class="card-h"><h2>' + (titulo || "Por actualizar") + '</h2><span class="pill warn">' + lista.length + "</span></div>" + lista.map(pendHtml).join("") + "</section>";
}

/* ================================================================ gráficos (mismo estilo e interacción que «Hogar») */
function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), x = v / p, st = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10], s = 10; for (var i = 0; i < st.length; i++) if (x <= st[i]) { s = st[i]; break; } return s * p; }
function ejeK(v) { if (pref.ocultar) return ""; return v === 0 ? "0" : millones(v); }
/* Barras apiladas con valores positivos y negativos, línea punteada opcional y detalle al tocar. */
function ralear(ticks, max) {
  max = max || 8;
  var idx = []; ticks.forEach(function (t, i) { if (t) idx.push(i); });
  if (idx.length <= max) return ticks;
  var anio = idx.filter(function (i) { return /\d/.test(ticks[i]); });
  var base = anio.length >= 2 ? anio : idx, paso = Math.ceil(base.length / max), keep = {};
  for (var j = base.length - 1; j >= 0; j -= paso) keep[base[j]] = 1;
  return ticks.map(function (t, i) { return keep[i] ? (anio.length >= 2 && t.indexOf("ene ") === 0 ? "20" + t.slice(4) : t) : ""; });
}
function barras(o) {
  var W = 360, H = o.h || 200, L = 48, R = 8, T = 12, B = 24, rows = o.rows, nn = rows.length, pw = W - L - R, ph = H - T - B;
  if (!nn) return '<p class="note">Sin datos para este período.</p>';
  var mx = 0, mn = 0;
  rows.forEach(function (r) {
    var p = 0, q = 0; (r.segs || []).forEach(function (s) { if (s.v > 0) p += s.v; else q += s.v; });
    mx = Math.max(mx, p, r.line != null ? r.line : 0); mn = Math.min(mn, q, r.line != null ? r.line : 0);
  });
  var top = mx > 0 ? niceMax(mx * 1.04) : 0, bot = mn < 0 ? -niceMax(-mn * 1.04) : 0;
  if (top === 0 && bot === 0) top = 1;
  var y = function (v) { return T + ph * (top - v) / (top - bot); };
  var bw = pw / nn, gap = Math.max(nn > 120 ? 0 : 0.6, Math.min(4, bw * 0.22)), fe = o.fmt || ejeK;
  var sel = ui.sel[o.id]; if (sel == null || sel >= nn) sel = o.defSel != null ? o.defSel : nn - 1;
  var tks = ralear(rows.map(function (r) { return r.tick || ""; }));
  var g = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label) + '">';
  var marcas = bot < 0 && top > 0 ? [top, 0, bot] : bot < 0 ? [0, bot / 2, bot] : [top, top / 2, 0];
  marcas.forEach(function (tv) { var ty = y(tv); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + ty.toFixed(1) + '" y2="' + ty.toFixed(1) + '" stroke="var(--grid)"/><text x="' + (L - 6) + '" y="' + (ty + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--muted)">' + esc(fe(tv)) + "</text>"; });
  rows.forEach(function (r, i) {
    var x = L + i * bw + gap / 2, w = Math.max(0.6, bw - gap), accP = 0, accN = 0;
    if (i === sel) g += '<rect x="' + (L + i * bw).toFixed(2) + '" y="' + T + '" width="' + bw.toFixed(2) + '" height="' + ph + '" fill="var(--accent-soft)" opacity=".75"/>';
    (r.segs || []).forEach(function (s) {
      if (!s.v) return;
      var a, b;
      if (s.v > 0) { a = y(accP); b = y(accP + s.v); accP += s.v; } else { b = y(accN); a = y(accN + s.v); accN += s.v; }
      g += '<rect x="' + x.toFixed(2) + '" y="' + Math.min(a, b).toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + Math.max(0.5, Math.abs(a - b)).toFixed(2) + '" fill="' + s.c + '"' + (r.inc ? ' fill-opacity=".45"' : "") + "/>";
    });
    if (tks[i]) g += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="11" fill="var(--muted)">' + esc(tks[i]) + "</text>";
    g += '<rect x="' + (L + i * bw).toFixed(2) + '" y="' + T + '" width="' + bw.toFixed(2) + '" height="' + (ph + B) + '" fill="transparent" data-act="sel" data-chart="' + o.id + '" data-i="' + i + '" style="cursor:pointer"><title>' + esc(r.label) + "</title></rect>";
  });
  var d = ""; rows.forEach(function (r, i) { if (r.line == null) return; var yy = y(r.line).toFixed(2); d += (d ? "L" : "M") + (L + i * bw).toFixed(2) + " " + yy + "H" + (L + (i + 1) * bw).toFixed(2); });
  if (d) g += '<path d="' + d + '" fill="none" stroke="var(--ink)" stroke-width="1.75" stroke-dasharray="5 3" pointer-events="none"/>';
  if (o.avg != null) { var ay = y(o.avg); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + ay + '" y2="' + ay + '" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4" pointer-events="none"/>'; }
  g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="var(--muted)"/></svg>';
  var r0 = rows[sel];
  return '<div class="chart">' + g + '<div class="detail">' + (r0 ? o.detail(r0, sel) : "") + "</div></div>";
}
function lineas(o) {
  var W = 360, H = o.h || 190, L = 48, R = 12, T = 12, B = 24, pw = W - L - R, ph = H - T - B, nn = o.ticks.length;
  var mx = -Infinity, mn = Infinity;
  o.series.forEach(function (s) { s.v.forEach(function (v) { if (v != null) { mx = Math.max(mx, v); mn = Math.min(mn, v); } }); });
  if (!isFinite(mx)) return '<p class="note">Sin datos.</p>';
  var span = mx - mn || Math.abs(mx) || 1, top = mx + span * 0.08, bot = Math.max(o.cero ? 0 : -Infinity, mn - span * 0.08);
  var x = function (i) { return L + (nn === 1 ? pw / 2 : i * pw / (nn - 1)); }, y = function (v) { return T + ph * (top - v) / (top - bot || 1); };
  var sel = ui.sel[o.id]; if (sel == null || sel >= nn) sel = nn - 1;
  var g = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label) + '">';
  [top, (top + bot) / 2, bot].forEach(function (tv) { var ty = y(tv); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + ty.toFixed(1) + '" y2="' + ty.toFixed(1) + '" stroke="var(--grid)"/><text x="' + (L - 6) + '" y="' + (ty + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--muted)">' + esc((o.fmt || ejeK)(tv)) + "</text>"; });
  if (o.ref != null) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(o.ref) + '" y2="' + y(o.ref) + '" stroke="var(--muted)" stroke-dasharray="4 4"/>';
  g += '<line x1="' + x(sel) + '" x2="' + x(sel) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="var(--muted)" stroke-dasharray="3 3"/>';
  o.series.forEach(function (s) {
    var d = "", pen = false, last = null;
    s.v.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; last = i; });
    g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
    if (s.v[sel] != null) g += '<circle cx="' + x(sel) + '" cy="' + y(s.v[sel]) + '" r="4.5" fill="' + s.color + '" stroke="var(--surface)" stroke-width="2"/>';
  });
  var tks = ralear(o.ticks.map(function (t) { return t || ""; }));
  o.ticks.forEach(function (tk, i) {
    tk = tks[i];
    if (tk) g += '<text x="' + x(i) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="11" fill="var(--muted)">' + esc(tk) + "</text>";
    g += '<rect x="' + (x(i) - pw / (2 * Math.max(1, nn - 1))) + '" y="' + T + '" width="' + (pw / Math.max(1, nn - 1)) + '" height="' + (ph + B) + '" fill="transparent" data-act="sel" data-chart="' + o.id + '" data-i="' + i + '" style="cursor:pointer"/>';
  });
  g += "</svg>";
  return '<div class="chart">' + g + '<div class="detail">' + o.detail(sel) + "</div></div>";
}
function asignacion(M) {
  var h = '<div class="alloc" aria-hidden="true">';
  BLOQUES.forEach(function (b) { var v = M.bloques[b.k] || 0; if (v > 0 && !b.fuera) h += '<span style="flex:' + v + ";background:" + b.col + '"></span>'; });
  return h + "</div>";
}

/* ================================================================ piezas de interfaz */
function topBar(titulo, sub) {
  return '<header class="top"><div style="min-width:0"><p class="date">' + esc(sub) + ' · <span id="sync-st" class="sync">' + esc(textoSync()) + "</span></p><h1" + (titulo.length > 10 ? ' style="font-size:20px"' : "") + ">" + esc(titulo) + '</h1></div><div class="top-actions">' +
    '<button type="button" class="icon-btn" data-act="ojo" aria-label="' + (pref.ocultar ? "Mostrar montos" : "Ocultar montos") + '">' + icon(pref.ocultar ? "eyeOff" : "eye") + "</button>" +
    '<a class="icon-btn" href="#estadisticas" aria-label="Estadísticas' + (pendGeneral() ? ", falta el cierre del mes" : "") + '" title="Estadísticas"' + (ui.view === "estadisticas" ? ' aria-current="page"' : "") + ">" + icon("chart") + (pendGeneral() ? '<i class="pdot" aria-hidden="true"></i>' : "") + "</a>" +
    '<a class="chip-set" href="#ajustes"' + (ui.view === "ajustes" ? ' aria-current="page"' : "") + ">" + icon("cog") + "<span>Ajustes</span></a></div></header>";
}
function pendGeneral() { try { return S && S.cta.length && modelo().pend.some(function (x) { return !x.grupo; }); } catch (e) { return false; } }
function banners() {
  if (memFalla) return '<div class="banner warnb">' + icon("info") + "<div><b>Este celular no pudo guardar lo último.</b> Puede estar sin espacio: lo que no alcance a llegar a la planilla se perdería al cerrar. Libera espacio o descarga el respaldo desde Ajustes.</div></div>";
  if (!conn) return '<div class="banner">' + icon("info") + '<div><b>Este celular todavía no está conectado a la planilla.</b> Lo que anotes queda solo aquí. <button type="button" class="btn small quiet" style="margin-top:8px" data-act="ir-con">Conectar</button></div></div>';
  if (errSync) return '<div class="banner warnb">' + icon("info") + "<div>" + esc(errSync) + '</div><button type="button" class="btn small quiet" data-act="sync">Reintentar</button></div>';
  return "";
}
function kv(a, b, cls) { return '<div class="kv2' + (cls ? " " + cls : "") + '"><span>' + a + '</span><b class="num">' + b + "</b></div>"; }
function fila(titulo, sub, valor, extra, act, v, ico) {
  return '<button type="button" class="row" data-act="' + act + '" data-v="' + esc(v) + '">' + (ico || "") + '<div class="grow"><div class="t">' + titulo + '</div><div class="d">' + sub + '</div></div><div class="amt num">' + valor + (extra ? "<small>" + extra + "</small>" : "") + "</div></button>";
}
function gico(g) { return '<span class="gico ' + g + '">' + icon(GN[g].ic) + "</span>"; }
function bloqueCol(k) { for (var i = 0; i < BLOQUES.length; i++) if (BLOQUES[i].k === k) return BLOQUES[i].col; return "var(--muted)"; }
function alertaHtml(a) { return '<button type="button" class="alerta g' + a.g + '" data-act="ir" data-v="' + esc(a.ir) + '">' + icon("alerta") + "<span><b>" + esc(a.t) + "</b><small>" + esc(a.d) + "</small></span></button>"; }
function vacioCard(t) { return '<section class="card"><p class="sub">' + t + "</p></section>"; }

/* ================================================================ vistas */
var VIEWS = ["fintual", "racional", "zesty", "otros", "estadisticas", "ajustes"];
var ALIAS = { inicio: null, resumen: "estadisticas" };
function route() {
  var h = (location.hash || "").replace("#", "");
  if (h.indexOf("c=") === 0) return;
  if (h in ALIAS) h = ALIAS[h] || pref.inicio || "fintual";
  ui.view = VIEWS.indexOf(h) >= 0 ? h : (pref.inicio || "fintual");
  if (ui.pila.length) { ui.pila = []; pintarHoja(); }
  render(); window.scrollTo(0, 0);
}
function render() {
  var a = $("app"); if (!a) return;
  document.documentElement.setAttribute("data-g", GN[ui.view] ? ui.view : "base");
  var h;
  if (!conn && !S.cta.length) h = vistaBienvenida();
  else if (GN[ui.view]) h = vistaGrupo(ui.view);
  else if (ui.view === "estadisticas") h = vistaEstadisticas();
  else h = vistaAjustes();
  a.innerHTML = h + '<p class="pie">Patrimonio ' + VERSION + " · " + (conn ? "conectada a tu planilla" : "datos solo en este celular") + "</p>";
  renderNav(); pintarSync();
}
function renderNav() {
  var M = S.cta.length ? modelo() : null, pc = {};
  if (M) M.pend.forEach(function (x) { if (x.grupo) pc[x.grupo] = (pc[x.grupo] || 0) + 1; });
  var it = function (g) { var G = GN[g]; return '<a href="#' + g + '"' + (ui.view === g ? ' aria-current="page"' : "") + ">" + icon(G.ic) + "<span>" + G.n + "</span>" + (pc[g] ? '<span class="badge" aria-label="' + pc[g] + plural(pc[g], " cosa", " cosas") + ' por actualizar">' + pc[g] + "</span>" : "") + "</a>"; };
  var g = GN[ui.view] ? ui.view : null;
  $("nav").innerHTML = '<div class="nav-in">' + it("fintual") + it("racional") + '<button type="button" class="add" data-act="anotar" aria-label="Anotar' + (g ? " en " + GN[g].n : "") + '"><span class="plus">' + icon("plus") + "</span><span>Anotar</span></button>" + it("zesty") + it("otros") + "</div>";
}

function vistaBienvenida() {
  return topBar("Patrimonio", "Tu planilla de inversiones") + '<div class="stack">' +
    '<section class="card"><h2>Conecta tu planilla</h2><p class="sub">La forma más simple: en Apps Script ejecuta <b>enviarEnlace</b> y abre en este celular el enlace que te llega por correo. O pega aquí la URL de la aplicación web (termina en <code>/exec</code>) y la clave que muestra <b>verClave</b>.</p>' + formConexion() + "</section>" +
    '<section class="card"><p class="sub">Los datos se guardan en tu planilla de Google. Este celular guarda una copia para que la app funcione sin señal; lo que anotes sin conexión se envía solo cuando vuelva.</p></section></div>';
}
function formConexion() {
  return '<div class="stack" style="margin-top:12px"><div class="field"><label for="c-url">URL de la aplicación web</label><input class="input" id="c-url" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></div>' +
    '<div class="field"><label for="c-clave">Clave</label><input class="input" id="c-clave" autocomplete="off" placeholder="patrimonio-…"></div><button type="button" class="btn block" data-act="conectar">Conectar</button></div>';
}

/* ---------- aportes del mes: cuáles ya hiciste y cuáles faltan, según lo habitual de los tres meses anteriores */
function aportesMes(g, hoy) {
  var m = mesDe(hoy), prev = [1, 2, 3].map(function (k) { return sumarMeses(m, -k); }), c = {};
  if (g !== "fintual" && g !== "zesty") return null;
  S.mov.forEach(function (x) {
    if (grupoDe(x.plataforma) !== g || (g === "fintual" ? x.tipo !== "Aporte" : x.tipo !== "Depósito")) return;
    var mm = mesDe(x.fecha); if (mm !== m && prev.indexOf(mm) < 0) return;
    var o = c[x.cuenta] = c[x.cuenta] || { cuenta: x.cuenta, meses: {}, fecha: "" }; o.meses[mm] = (o.meses[mm] || 0) + n(x.monto); if (mm === m && x.fecha > o.fecha) o.fecha = x.fecha;
  });
  var L = Object.keys(c).map(function (k) { var o = c[k], con = prev.filter(function (p) { return o.meses[p] > 0; }); o.hecho = o.meses[m] || 0; o.n = con.length; o.usual = con.length ? o.meses[con[0]] : 0; return o; })
    .filter(function (o) { return o.hecho > 0 || o.n >= 2; }).sort(function (a, b) { return (a.hecho > 0) - (b.hecho > 0) || (b.hecho || b.usual) - (a.hecho || a.usual); });
  if (!L.length) return null;
  return { mes: m, lista: L, hechos: L.filter(function (o) { return o.hecho > 0; }).length, total: sum(L, function (o) { return o.hecho; }), falta: sum(L, function (o) { return o.hecho > 0 ? 0 : o.usual; }) };
}
function cardAportes(g, hoy) {
  if ((g === "fintual" || g === "zesty") && mesDe(hoy) >= planDesde()) return cardPlanGrupo(g, hoy);
  var A = aportesMes(g, hoy); if (!A) return ""; var todo = A.hechos === A.lista.length;
  var h = '<section class="card tight"><div class="card-h"><h2>' + (g === "zesty" ? "Depósitos" : "Aportes") + " de " + MESES[+A.mes.slice(5) - 1] + '</h2><span class="pill ' + (todo ? "ok" : "warn") + '">' + (todo ? "al día" : A.hechos + " de " + A.lista.length + " hechos") + "</span></div>";
  h += '<p class="sub" style="margin:0 0 4px">' + (A.total ? "Llevas " + pesos(A.total) + "." : "Todavía no registras ninguno.") + (A.falta ? " Lo habitual serían " + pesos(A.falta) + " más." : "") + "</p>";
  h += A.lista.map(function (o) { return '<div class="row"><span class="ap-i ' + (o.hecho ? "si" : "no") + '" aria-hidden="true">' + (o.hecho ? "✓" : "") + '</span><div class="grow"><div class="t">' + esc(o.cuenta) + '</div><div class="d">' + (o.hecho ? "Hecho el " + fechaCorta(o.fecha) : "Falta · lo habitual es " + pesos(o.usual)) + '</div></div><div class="amt num">' + (o.hecho ? pesos(o.hecho) : '<span class="pill warn">pendiente</span>') + "</div></div>"; }).join("");
  if (!todo) h += '<button type="button" class="btn sec block" style="margin:10px 0" data-act="form" data-v="' + (g === "zesty" ? "flujo" : "aporte") + '"' + (g === "zesty" ? ' data-x="Zesty"' : "") + ">" + (g === "zesty" ? "Anotar depósito" : "Anotar los que ya hiciste") + "</button>";
  return h + "</section>";
}
/* ---------- plan de ahorro */
function mesDeA(m) { return MESES[+m.slice(5) - 1] + " de " + m.slice(0, 4); }
function planDesde() { return mesDe(String(par("plan_desde", "2027-01-01"))); }
function esBono(m) { return /bonificaci/i.test(m.nota || ""); }
/* Plata nueva que entró en el mes por plataforma (sin el bono del Estado ni los dividendos). */
function ahorroMes(m) {
  var o = { fintual: 0, racional: 0, zesty: 0, otros: 0, retiros: 0, total: 0 };
  S.mov.forEach(function (x) {
    if (mesDe(x.fecha) !== m || esBono(x) || bloqueDeCuenta(x.cuenta) === "Inmobiliario") return;
    var v = clpMov(x);
    if (x.tipo === "Aporte" || x.tipo === "Depósito" || x.tipo === "Compra USD") { o[grupoDe(x.plataforma)] += v; o.total += v; }
    else if (x.tipo === "Rescate" || x.tipo === "Retiro" || x.tipo === "Venta USD") o.retiros += v;
  });
  return o;
}
function lineaDeCuenta(cta) {
  var c = cuentaDe(cta); if (!c) return "";
  if (c.regimen === "APV-A") return "apv"; if (c.cuenta === "Renuncia Feliz") return "renuncia"; if (c.cuenta === "Provisiones") return "provisiones";
  return c.plataforma === "Fintual" && c.bloque === "Metas compartidas" ? "metas" : "";
}
function planMes(m) {
  var L = [
    { k: "renuncia", n: "Renuncia Feliz", g: "fintual" }, { k: "apv", n: "APV-A", g: "fintual" }, { k: "provisiones", n: "Provisiones", g: "fintual" }, { k: "metas", n: "Metas compartidas", sub: "Vacaciones, Hogar y Danko", g: "fintual" },
    { k: "fge", n: "CFIETFGE", sub: "Compras en Zesty", g: "zesty" }, { k: "chile", n: "Acciones chilenas", sub: "Solo si alcanza y están en banda", g: "zesty", extra: true }], ix = {};
  L.forEach(function (l) { l.meta = par("plan_" + l.k, 0); l.hecho = 0; l.fecha = ""; ix[l.k] = l; });
  S.mov.forEach(function (x) {
    if (mesDe(x.fecha) !== m || esBono(x)) return; var l = null, v = 0;
    if (x.plataforma === "Fintual" && x.tipo === "Aporte") { l = ix[lineaDeCuenta(x.cuenta)]; v = n(x.monto); }
    else if (x.plataforma === "Zesty" && (x.tipo === "Compra" || x.tipo === "Venta")) { var a = activoDe("Zesty", x.activo); l = ix[a && a.bloque === "Carril FIRE" ? "fge" : "chile"]; v = n(x.monto) * (x.tipo === "Venta" ? -1 : 1); }
    if (!l) return; l.hecho += v; if (x.fecha > l.fecha) l.fecha = x.fecha;
  });
  L = L.filter(function (l) { l.hecho = Math.max(0, l.hecho); l.ok = l.meta > 0 && l.hecho >= l.meta * 0.9; return l.meta > 0 || l.hecho > 0; });
  var A = ahorroMes(m), base = L.filter(function (l) { return !l.extra && l.meta > 0; });
  var enPlan = sum(L.filter(function (l) { return l.g === "fintual"; }), function (l) { return l.hecho; });
  return { mes: m, rige: m >= planDesde(), L: L, base: base, A: A, meta: sum(base, function (l) { return l.meta; }), extra: ix.chile ? ix.chile.meta : 0, hechos: base.filter(function (l) { return l.ok; }).length,
    otros: Math.max(0, A.total - A.zesty - enPlan), faltan: base.filter(function (l) { return !l.ok; }), porInvertir: Math.max(0, A.zesty - sum(L.filter(function (l) { return l.g === "zesty"; }), function (l) { return l.hecho; })) };
}
function filaPlan(l) {
  var parcial = !l.ok && l.hecho > 0, sub = l.hecho > 0 ? (parcial ? "Van " + pesos(l.hecho) + " de " + pesos(l.meta) : "Hecho el " + fechaCorta(l.fecha)) : (l.sub ? l.sub + " · " : "") + (l.extra ? "hasta " : "") + pesos(l.meta);
  return '<div class="row"><span class="ap-i ' + (l.ok ? "si" : "no") + '" aria-hidden="true">' + (l.ok ? "✓" : "") + '</span><div class="grow"><div class="t">' + esc(l.n) + '</div><div class="d">' + sub + '</div></div><div class="amt num">' + (l.ok ? pesos(l.hecho) : l.extra && !l.hecho ? '<span class="pill ghost">cuando puedas</span>' : '<span class="pill warn">' + (parcial ? "falta " + pesos(l.meta - l.hecho) : "pendiente") + "</span>") + "</div></div>";
}
function cardPlanGrupo(g, hoy) {
  var P = planMes(mesDe(hoy)), L = P.L.filter(function (l) { return l.g === g; }), b = L.filter(function (l) { return !l.extra; }), ok = b.filter(function (l) { return l.ok; }).length, todo = ok === b.length;
  var h = '<section class="card tight" data-info="plan"><div class="card-h"><h2>Plan de ' + MESES[+P.mes.slice(5) - 1] + '</h2><span class="pill ' + (todo ? "ok" : "warn") + '">' + (todo ? "al día" : ok + " de " + b.length + " hechos") + "</span></div>" + L.map(filaPlan).join("");
  if (g === "zesty" && P.porInvertir > 5000) h += '<p class="note" style="margin:6px 0">Depositaste ' + pesos(P.A.zesty) + " este mes y quedan " + pesos(P.porInvertir) + " por invertir.</p>";
  if (g === "fintual" && P.otros > 0) h += '<p class="note" style="margin:6px 0">Además pusiste ' + pesos(P.otros) + " fuera del plan.</p>";
  if (!todo) h += '<button type="button" class="btn sec block" style="margin:10px 0" data-act="form" data-v="' + (g === "zesty" ? "sinc" : "aporte") + '">' + (g === "zesty" ? "Traer desde Zesty" : "Anotar los aportes") + "</button>";
  return h + "</section>";
}
/* Lo que dejan las apps Gastos y Hogar en este mismo celular: totales por mes y presupuesto. */
function resumenGastos() { try { var r = JSON.parse(lsGet("gastos.resumen") || "null"); return r && r.meses ? r : null; } catch (e) { return null; } }
var PG = null;
function presupuestoGastos() {
  if (PG && Date.now() - PG.t < 60000) return PG.v;
  var v = null; try {
    var d = JSON.parse(lsGet("gastos.datos") || "null");
    if (d && d.cat) { v = { tot: 0, via: 0 }; d.cat.forEach(function (c) { if (!/^(Fijo|Variable)$/.test(c.naturaleza) || c.estado === "Inactiva") return; v.tot += n(c.presupuesto); if (c.bolsillo === "Viajes") v.via += n(c.presupuesto); }); if (!v.tot) v = null; }
  } catch (e) {} PG = { t: Date.now(), v: v }; return v;
}
function cuentaDelMes(m, M) {
  var r = resumenGastos(), x = r ? r.meses[m] : null, abierto = m >= mesDe(M.hoy), G = presupuestoGastos(), ingEsp = par("plan_ingreso", 0), casaP = par("plan_casa", 0), pre = G ? G.tot : par("plan_personal", 0);
  var ingReal = !!(x && x.ing >= ingEsp * 0.8), real = x ? x.gasto - x.casa : 0;
  var o = { conGastos: !!r, abierto: abierto, ing: ingReal ? x.ing : ingEsp, ingReal: ingReal, casa: x && x.casa > 0 ? (abierto ? Math.max(x.casa, casaP) : x.casa) : casaP, hip: x && x.hip > 0 ? x.hip : Math.round(par("plan_hipoteca_uf", 0) * M.uf), pre: pre, via: G ? G.via : 0, real: real, pers: !x ? pre : abierto ? Math.max(real, pre) : real };
  o.disp = o.ing - o.casa - o.hip - o.pers; return o;
}
/* Cuánto quedó de verdad en los meses ya cerrados, con viajes y después del dividendo. */
function historiaReal(M) {
  var r = resumenGastos(); if (!r) return null; var hip = par("plan_hipoteca_uf", 0) * M.uf, v = [], m0 = mesDe(M.hoy), min = par("plan_ingreso", 0) * 0.8;
  for (var k = 1; k <= 6; k++) { var x = r.meses[sumarMeses(m0, -k)]; if (x && x.ing >= min) v.push(x.ing - x.gasto - (x.hip > 0 ? x.hip : hip)); }
  return v.length >= 2 ? { n: v.length, prom: sum(v) / v.length } : null;
}
function mesesQueQuedan(P0, M) { var m = mesDe(M.hoy), d = planDesde(), y = (m > d ? m : d).slice(0, 4), ini = m < d ? d : m, k = 0; for (var q = ini; q.slice(0, 4) === y; q = sumarMeses(q, 1)) k++; return { anio: y, ini: ini, n: k }; }
function barra(p) { return '<div class="tk" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, p * 100)).toFixed(1) + '%"></i></div>'; }
function estPlan() {
  var M = modelo(), m = ui.pm || mesDe(M.hoy), P = planMes(m), C = cuentaDelMes(m, M), nom = MESES[+m.slice(5) - 1], h = "";
  h += '<div class="monthnav"><button type="button" data-act="pm" data-v="-1" aria-label="Mes anterior">' + icon("left") + "</button><b>" + mesLargo(m) + '</b><button type="button" data-act="pm" data-v="1" aria-label="Mes siguiente">' + icon("right") + "</button></div>";
  h += '<section class="card tight" data-info="plan"><div class="card-h"><h2>Ahorro de ' + nom + '</h2><span class="pill ' + (P.hechos === P.base.length ? "ok" : P.rige && m <= mesDe(M.hoy) ? "warn" : "ghost") + '">' + P.hechos + " de " + P.base.length + '</span></div><div class="lf-n"><b class="num">' + pesos(P.A.total) + '</b><span class="sub" style="margin:0">de ' + pesos(P.meta) + "</span></div>" + barra(P.meta ? P.A.total / P.meta : 0);
  if (!P.rige) h += '<p class="note" style="margin:8px 0 4px">El plan parte en ' + mesDeA(planDesde()) + ". Este mes va solo como referencia.</p>";
  h += P.L.map(filaPlan).join("");
  if (P.otros > 0) h += kv("Otros aportes, fuera del plan", pesos(P.otros));
  if (P.porInvertir > 5000) h += kv("Depositado en Zesty, por invertir", pesos(P.porInvertir));
  if (P.A.retiros > 0) h += kv("Retiraste este mes", pesos(P.A.retiros));
  h += '<button type="button" class="btn quiet block" style="margin:12px 0" data-act="form" data-v="plan">Editar el plan</button></section>';
  /* ¿alcanza? */
  var mar = C.disp - P.meta, dia = +M.hoy.slice(8), msg;
  if (mar < 0) msg = '<b class="down">Te faltan ' + pesos(-mar) + "</b> para el plan completo. Baja el gasto o posterga parte del ahorro; las acciones chilenas quedan para otro mes.";
  else if (mar >= P.extra) msg = '<b class="up">Alcanza</b> para el plan y también para ' + pesos(P.extra) + " en acciones chilenas.";
  else msg = '<b class="up">Alcanza</b> para el plan. Para acciones chilenas quedan hasta ' + pesos(mar) + ", no los " + pesos(P.extra) + " completos.";
  if (C.abierto && mar >= 0 && (m > mesDe(M.hoy) || dia < 20)) msg += " Decide ese extra después del 20, cuando se vea cómo va tu gasto.";
  h += '<section class="card" data-info="alcanza"><div class="card-h"><h2>¿Alcanza en ' + nom + "?</h2></div>" +
    kv("Ingresos" + (C.ingReal ? "" : " esperados"), pesos(C.ing)) + kv("La casa", "−" + pesos(C.casa)) + kv("Dividendo hipotecario", "−" + pesos(C.hip)) +
    kv(!C.abierto ? "Tu gasto personal" : C.real > C.pre ? "Tu gasto personal, sobre el presupuesto" : "Presupuesto personal" + (C.via ? ", con viajes" : ""), "−" + pesos(C.pers)) +
    kv(C.abierto ? "Queda para ahorrar" : "Quedó para ahorrar", '<span class="' + signo(C.disp) + '">' + pesos(C.disp) + "</span>", "tot") + '<p class="rs-d" style="margin:10px 0 0">' + msg + "</p>";
  if (C.conGastos && C.abierto && C.real > 0) h += '<p class="sub" style="margin:12px 0 0">Llevas ' + pesos(C.real) + " de " + pesos(C.pre) + " de gasto personal.</p>" + '<div class="tk' + (C.real > C.pre ? " over" : "") + '" aria-hidden="true"><i style="width:' + Math.min(100, C.real / (C.pre || 1) * 100).toFixed(1) + '%"></i></div>';
  var HR = historiaReal(M);
  if (HR) h += '<p class="note" style="margin-top:10px">En los últimos ' + HR.n + " meses cerrados te quedaron " + pesos(HR.prom) + " al mes en promedio" + (HR.prom < P.meta ? ", menos que los " + pesos(P.meta) + " del plan: cumplirlo depende de respetar el presupuesto." : ", suficiente para el plan.") + "</p>";
  if (!C.conGastos) h += '<p class="note" style="margin-top:10px">Usa los montos de tu plan. Abre la app Gastos en este mismo celular para comparar con tu gasto real.</p>';
  h += "</section>" + cardMetasPlan(M);
  /* ahorro por mes */
  var y = m.slice(0, 4), rows = [], d0 = planDesde(); for (var i = 1; i <= 12; i++) { var q = y + "-" + pad(i), A = ahorroMes(q); rows.push({ k: q, label: mesLargo(q), tick: MESC[i - 1], segs: [{ v: A.fintual, c: "var(--g-fintual)" }, { v: A.zesty, c: "var(--g-zesty)" }, { v: A.racional + A.otros, c: "var(--muted)" }], line: q >= d0 ? P.meta : null, A: A }); }
  var tot = sum(rows, function (r) { return r.A.total; }), con = rows.filter(function (r) { return r.A.total > 0; }).length;
  h += '<section class="card" data-info="ahorro"><div class="card-h"><h2>Lo que ahorraste en ' + y + '</h2></div><p class="sub">' + (con ? pesos(tot) + " en total, " + pesos(tot / con) + " por mes con aportes." : "Todavía no hay aportes este año.") + "</p>" +
    barras({ id: "plan-" + y, rows: rows, label: "Ahorro por mes en " + y, defSel: +m.slice(5) - 1, detail: function (r) { return "<b>" + r.label + ": " + pesos(r.A.total) + "</b><br>Fintual " + pesos(r.A.fintual) + " · Zesty " + pesos(r.A.zesty) + (r.A.racional + r.A.otros ? " · otros " + pesos(r.A.racional + r.A.otros) : "") + (r.line ? "<br>Plan: " + pesos(r.line) : ""); } }) +
    '<div class="legend"><span><i style="background:var(--g-fintual)"></i>Fintual</span><span><i style="background:var(--g-zesty)"></i>Zesty</span>' + (y >= d0.slice(0, 4) ? '<span><i class="dash"></i>Plan</span>' : "") + "</div></section>";
  return h;
}
function cardMetasPlan(M) {
  var Q = mesesQueQuedan(null, M), P = planMes(Q.ini), hechoYa = function (k) { return P.L.some(function (l) { return l.k === k && l.ok; }) ? 1 : 0; }, cta = function (f) { return M.ctas.filter(function (c) { return c.vigente && f(c); })[0]; };
  var fila2 = function (t, a, b, p, d) { return '<div class="metap"><div class="kv2" style="border:0"><span><b>' + t + '</b></span><b class="num">' + a + " <small>de " + b + "</small></b></div>" + barra(p) + '<p class="note" style="margin:4px 0 12px">' + d + "</p></div>"; }, h = "";
  var rf = cta(function (c) { return c.cuenta === "Renuncia Feliz"; }), mt = par("plan_renuncia_meta", 0), ap = par("plan_renuncia", 0);
  if (rf && mt) { var falta = mt - rf.valor, k = ap > 0 ? Math.ceil(falta / ap) : 0, fin = sumarMeses(Q.ini, hechoYa("renuncia") + k - 1);
    h += fila2("Renuncia Feliz", pesos(rf.valor), pesos(mt), rf.valor / mt, falta <= 0 ? "Meta cumplida: desde ahora esos " + pesos(ap) + " pueden ir a CFIETFGE." : "Con " + pesos(ap) + " al mes la completas en " + mesDeA(fin) + ", sin contar rentabilidad."); }
  var tope = par("plan_apv_tope", 0), apv = par("plan_apv", 0), ya = 0; S.mov.forEach(function (x) { if (x.tipo === "Aporte" && x.fecha.slice(0, 4) === Q.anio && !esBono(x) && lineaDeCuenta(x.cuenta) === "apv") ya += n(x.monto); });
  if (tope && apv) { var rest = Q.n - hechoYa("apv"), proy = ya + rest * apv, sin = Math.max(0, tope - proy), nec = rest > 0 ? Math.ceil((tope - ya) / rest / 1000) * 1000 : 0;
    h += fila2("Bono del APV-A en " + Q.anio, pesos(ya), pesos(tope), ya / tope, sin > 1000 ? "Al ritmo del plan cierras en " + pesos(proy) + " y dejas " + pesos(sin * 0.15) + " de bono sin usar. Con " + pesos(nec) + " al mes lo completas." : "Al ritmo del plan completas el aporte que da el bono máximo."); }
  var pv = cta(function (c) { return c.cuenta === "Provisiones"; }), pm = par("plan_provisiones_meta", 0), pa = par("plan_provisiones", 0);
  if (pv && pm) { var pf = pv.valor + (Q.n - hechoYa("provisiones")) * pa; h += fila2("Provisiones", pesos(pv.valor), pesos(pm), pv.valor / pm, "Con el plan sumarías " + pesos(pf) + " a diciembre, antes de pagar el impuesto de abril y otros gastos anuales."); }
  return h ? '<section class="card" data-info="metasplan"><div class="card-h"><h2>Hacia dónde van tus metas</h2></div>' + h + "</section>" : "";
}
function formPlan() {
  var g = function (t, ks) { return '<p class="sec-l" style="margin:8px 0 0">' + t + "</p>" + ks.map(function (k) { return campo("pl-" + k[0], k[1], inNum(par("plan_" + k[0], 0), 2), { im: "decimal" }); }).join(""); };
  abrirHoja("Plan de ahorro", campo("pl-desde", "Rige desde", String(par("plan_desde", "2027-01-01")).slice(0, 10), { tipo: "date" }) + '<p id="pl-total" style="font-weight:700;font-size:17px;margin:0"></p>' + g("Cada mes, en Fintual", [["renuncia", "Renuncia Feliz"], ["apv", "APV-A"], ["provisiones", "Provisiones"], ["metas", "Metas compartidas, en total"]]) + g("Cada mes, en Zesty", [["fge", "CFIETFGE"], ["chile", "Acciones chilenas, si alcanza"]]) +
    g("Metas", [["renuncia_meta", "Meta de Renuncia Feliz"], ["apv_tope", "Aporte anual que da el bono máximo del APV-A"], ["provisiones_meta", "Mínimo en Provisiones a fin de año"]]) + g("Tu mes", [["ingreso", "Ingreso líquido esperado"], ["casa", "La casa, con Carmen"], ["hipoteca_uf", "Dividendo hipotecario (UF)"], ["personal", "Presupuesto personal, si no está Gastos"]]) +
    '<button type="button" class="btn block" data-act="guardar-plan">Guardar plan</button>', { alAbrir: recalcPlan });
}
function recalcPlan() { var v = function (k) { return pn(val("pl-" + k), "clp") || 0; }, f = v("renuncia") + v("apv") + v("provisiones") + v("metas"), e = $("pl-total"); if (e) e.textContent = "Plan: " + pesosSin(f + v("fge")) + " al mes (" + pesosSin(f) + " en Fintual), y hasta " + pesosSin(v("chile")) + " más si alcanza."; }
function guardarPlan() {
  var mal = null, nv = {};
  PLAN_DEF.forEach(function (p) { var k = p[0].slice(5), e = $("pl-" + k); if (!e) return; if (k === "desde") { nv[p[0]] = e.value || p[1]; return; } var x = String(e.value).trim() === "" ? 0 : pn(e.value, k === "hipoteca_uf" ? "dec" : "clp"); if (isNaN(x) || x < 0) mal = mal || p[0]; nv[p[0]] = x; });
  if (mal) return mostrarAviso("Revisa los montos: hay uno que no se entiende.");
  S.par = S.par.map(function (x) { return x.clave in nv && String(nv[x.clave]) !== String(x.valor) ? Object.assign({}, x, { valor: nv[x.clave], actualizado: "" }) : x; });
  cerrarHoja(true); guardar("Plan guardado.");
}
/* ---------- traer desde Zesty */
function ultimaSincZesty() { var f = ""; S.sal.forEach(function (s) { if (s.cuenta === "Caja Zesty" && /Importado \(Zesty\)/.test(s.nota || "") && s.fecha > f) f = s.fecha; }); return f; }
function formSinc() {
  ui.imp = null; var u = ultimaSincZesty();
  abrirHoja("Traer desde Zesty", '<p class="sub">' + (u ? "Última vez: " + fechaLarga(u) + ". " : "") + "Trae compras, ventas, dividendos, depósitos y la caja. Solo consulta tu cuenta: no puede comprar ni vender.</p>" +
    '<a class="btn block" style="text-decoration:none" href="' + PUENTE_ZESTY + '" target="_blank" rel="noopener">1. Leer Zesty y copiar</a><button type="button" class="btn sec block" data-act="importar-pegar">2. Pegar y revisar</button>' +
    '<p class="note" style="margin:0">El paso 1 abre una página tuya en Claude. Tócale «Leer Zesty», después «Copiar», y vuelve aquí.</p><details class="fmt"><summary>Pegar a mano</summary><textarea class="input" id="zi-txt" rows="5" placeholder="ZESTY|1" autocomplete="off" autocapitalize="off" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace;font-size:13px"></textarea><button type="button" class="btn quiet block" style="margin-top:8px" data-act="importar-ver">Revisar</button></details><div id="zi-res" class="stack" style="margin-top:4px"></div>');
}
/* ---------- vista de cada plataforma (como Hogar, Danko, Finde y Otros en «Hogar») */
function vistaGrupo(g) {
  var M = modelo(), G = M.grupos[g], hoy = M.hoy;
  var h = topBar(GN[g].n, cap(DIAS[aFecha(hoy).getDay()]) + " " + aFecha(hoy).getDate() + " de " + MESES[aFecha(hoy).getMonth()]) + '<div class="stack">' + banners();
  h += heroGrupo(g, M);
  h += cardPend(M.pend.filter(function (x) { return x.grupo === g; }));
  h += cardAportes(g, hoy);
  var al = M.alertas.filter(function (a) { return a.grupo === g; });
  if (g === "fintual") h += cuerpoFintual(M);
  else if (g === "otros") h += cuerpoOtros(M);
  else h += cuerpoCorredora(g, M);
  if (al.length) h += '<p class="sec-l">Para revisar</p><section class="card" data-info="alertas">' + al.map(alertaHtml).join("") + "</section>";
  h += seccionMovs(g);
  return h + "</div>";
}
function heroGrupo(g, M) {
  var G = M.grupos[g], mes = mesDe(M.hoy), fl = flujosGrupo(finMes(sumarMeses(mes, -1)), M.hoy, M.tc), h = '<section class="card" data-info="g-' + g + '"><div class="card-h"><h2>Valor hoy</h2>';
  if (g === "fintual") {
    var objs = G.ctas.filter(function (c) { return c.vigente && c.tipo !== "caja"; }), ap = sum(objs, function (c) { return c.aportes || 0; }), vObj = sum(objs, function (c) { return c.aportes != null ? c.clp : 0; });
    var gan = vObj - ap + sum(G.pos, function (p) { return p.ganClp; }), ult = "";
    objs.forEach(function (c) { if (c.saldo && c.saldo.fecha > ult) ult = c.saldo.fecha; });
    h += '<span class="pill ghost">saldos al ' + fechaCorta(ult) + "</span></div><div class=\"rs first\">" + '<b class="num big-v">' + pesos(G.clp) + "</b>";
    h += '<p class="rs-d">Ganaste <b class="' + signo(gan) + '">' + oc(conSigno(gan)) + "</b> (" + pctSigno(ap ? gan / ap : 0) + ") sobre " + pesos(ap) + " aportados.</p></div>";
    h += '<div class="mini3"><div><span>Aportado en ' + MESES[+mes.slice(5) - 1] + '</span><b class="num">' + pesos(fl.f.fintual) + '</b></div><div><span>Objetivos</span><b class="num">' + objs.length + '</b></div><div><span>Dividendos 12 meses</span><b class="num">' + pesos(M.div.cobG.fintual) + "</b></div></div>";
    h += '<div class="btns" style="margin-top:12px"><button type="button" class="btn sec small" data-act="form" data-v="aporte">Anotar aporte</button><button type="button" class="btn sec small" data-act="form" data-v="saldos" data-x="g:fintual">Actualizar saldos</button></div>';
  } else if (g === "otros") {
    var finO = G.fin, inm = M.inmob, pend = G.ctas.filter(function (c) { return c.viejo; }).length;
    h += (pend ? '<span class="pill warn">' + pend + " por actualizar</span>" : "") + "</div><div class=\"rs first\">" + '<b class="num big-v">' + pesos(G.clp) + "</b>";
    h += '<p class="rs-d">Inversiones ' + pesos(finO) + " · departamento neto " + pesos(inm) + "</p></div>";
    var apvb = sum(G.ctas.filter(function (c) { return c.c.regimen === "APV-B" || /APV-B/.test(c.cuenta); }), function (c) { return c.clp; });
    h += '<div class="mini3"><div><span>APV-B</span><b class="num">' + pesos(apvb) + '</b></div><div><span>Alternativas</span><b class="num">' + pesos(finO - apvb) + '</b></div><div><span>Departamento neto</span><b class="num">' + pesos(inm) + "</b></div></div>";
    h += '<div class="btns" style="margin-top:12px"><button type="button" class="btn sec small" data-act="form" data-v="saldos" data-x="g:otros">Actualizar saldos</button><button type="button" class="btn sec small" data-act="nueva-cta" data-v="otros">Agregar inversión</button></div>';
  } else {
    var gan2 = sum(G.pos, function (p) { return p.ganClp; }), cost = sum(G.pos, function (p) { return p.costoClp; }), caja = G.ctas.filter(function (c) { return c.tipo === "caja"; })[0];
    var fp = ""; G.pos.forEach(function (p) { if (p.cantidad > 0 && p.fechaPrecio > fp) fp = p.fechaPrecio; });
    h += '<span class="pill ghost">precios del ' + fechaCorta(fp) + "</span></div><div class=\"rs first\">" + '<b class="num big-v">' + pesos(G.clp) + "</b>";
    h += '<p class="rs-d">Ganancia no realizada <b class="' + signo(gan2) + '">' + oc(conSigno(gan2)) + "</b> (" + pctSigno(cost ? gan2 / cost : 0) + ") sobre el costo.</p></div>";
    h += '<div class="mini3"><div><span>Caja</span><b class="num">' + (caja ? monto(caja.valor, caja.moneda) : "—") + '</b></div><div><span>Dividendos 12 meses</span><b class="num">' + pesos(M.div.cobG[g]) + '</b></div><div><span>Dividendos esperados al año</span><b class="num">' + pesos(M.div.estG[g]) + "</b></div></div>";
    h += '<div class="btns" style="margin-top:12px"><button type="button" class="btn sec small" data-act="form" data-v="operacion" data-x="' + (g === "zesty" ? "Zesty" : "Racional") + '|">Compra o venta</button><button type="button" class="btn sec small" data-act="form" data-v="dividendo" data-x="' + (g === "zesty" ? "Zesty" : "Racional") + '|">Dividendo</button></div>';
    if (g === "zesty") { var us = ultimaSincZesty(); h += '<button type="button" class="btn block" style="margin-top:10px" data-act="form" data-v="sinc">Traer desde Zesty</button>' + (us ? '<p class="note" style="margin:8px 0 0">Caja confirmada con Zesty el ' + fechaCorta(us) + ".</p>" : ""); }
  }
  return h + "</section>";
}
function filaCta(c) {
  var ex = c.sinSaldo ? '<span class="q">sin saldo</span>' : c.plusvalia != null && c.aportes > 0 ? '<span class="' + signo(c.plusvalia) + '">' + pctSigno(c.plusvalia / c.aportes) + "</span>" : c.viejo ? '<span class="q">saldo del ' + fechaCorta(c.saldo && c.saldo.fecha) + "</span>" : "";
  var sub = (c.c.instrumento || c.plataforma) + (c.saldo ? " · " + fechaCorta(c.saldo.fecha) : "");
  var val = c.sinSaldo ? "—" : c.moneda === "CLP" ? pesos(c.clp) : monto(c.valor * signoCta(c.c), c.moneda);
  if (c.moneda !== "CLP" && !c.sinSaldo) ex = pesos(c.clp) + (ex ? " · " + ex : "");
  return fila(esc(c.cuenta), esc(sub), val, ex, "cta", c.cuenta);
}
function filaPos(p) {
  var val = p.moneda === "USD" ? usd(p.valor) : pesos(p.clp);
  return fila(esc(p.ticker), esc(num(p.cantidad, 4) + " · " + (p.rol || p.nombre) + " · " + pct(p.pesoPlat)), val, '<span class="' + signo(p.gan) + '">' + pctSigno(p.ganPct) + "</span>" + (p.moneda === "USD" ? " · " + pesos(p.clp) : ""), "pos", p.id);
}
function cuerpoFintual(M) {
  var G = M.grupos.fintual, objs = G.ctas.filter(function (c) { return c.plataforma === "Fintual" && (c.vigente || Math.abs(c.valor) > 0.5); }).sort(function (a, b) { return b.clp - a.clp; });
  var h = '<p class="sec-l">Objetivos</p><section class="card tight">' + objs.map(filaCta).join("") + "</section>";
  var caja = G.ctas.filter(function (c) { return c.plataforma === "Fintual Acciones"; }), pos = G.pos.filter(function (p) { return p.cantidad > 0; }).sort(function (a, b) { return b.clp - a.clp; });
  var t = sum(caja, function (c) { return c.clp; }) + sum(pos, function (p) { return p.clp; });
  h += '<p class="sec-l">Fintual Acciones · ' + pesos(t) + '</p><section class="card tight">' + pos.map(filaPos).join("") + caja.map(filaCta).join("") + "</section>";
  return h;
}
function cuerpoCorredora(g, M) {
  var G = M.grupos[g], pos = G.pos.filter(function (p) { return p.cantidad > 0; }).sort(function (a, b) { return b.clp - a.clp; });
  var h = '<p class="sec-l">Posiciones · ' + pos.length + "</p>";
  h += pos.length ? '<section class="card tight">' + pos.map(filaPos).join("") + G.ctas.filter(function (c) { return c.tipo === "caja"; }).map(filaCta).join("") + "</section>" : vacioCard("Sin posiciones abiertas.");
  return h;
}
function cuerpoOtros(M) {
  var G = M.grupos.otros, grupos = [["Previsión", function (c) { return c.c.regimen === "APV-B" || /APV/.test(c.cuenta); }], ["Inversiones alternativas", function (c) { return c.bloque !== "Inmobiliario" && !(c.c.regimen === "APV-B" || /APV/.test(c.cuenta)); }], ["Departamento", function (c) { return c.bloque === "Inmobiliario"; }]];
  var h = "", usadas = {};
  grupos.forEach(function (x) {
    var cs = G.ctas.filter(function (c) { return !usadas[c.cuenta] && x[1](c) && (c.vigente || Math.abs(c.valor) > 0.5); });
    cs.forEach(function (c) { usadas[c.cuenta] = 1; });
    if (!cs.length) return;
    var t = sum(cs, function (c) { return c.clp; });
    h += '<p class="sec-l">' + x[0] + " · " + pesos(t) + '</p><section class="card tight">' + cs.map(filaCta).join("");
    if (x[0] === "Departamento") h += '<div class="kv2 tot" style="margin:4px 0 10px"><span>Patrimonio neto en el departamento</span><b class="num">' + pesos(t) + " · " + oc(num(t / M.uf, 0) + " UF") + "</b></div>" + '<p class="note" style="margin:-4px 0 12px">Arriendo neto ' + oc(num(par("depto_renta_neta_uf", 0), 1) + " UF") + " al mes (" + pesos(M.lf.rentaDepto) + ").</p>";
    h += "</section>";
  });
  return h || vacioCard("Agrega aquí tus otras inversiones y el departamento.");
}

/* Movimientos del grupo, por mes (como «Movimientos» en «Hogar») */
var MF = {
  fintual: [["todo", "Todo"], ["Aporte", "Aportes"], ["Rescate", "Rescates"], ["Traspaso", "Traspasos"], ["Compra", "Compras"], ["Dividendo", "Dividendos"], ["Compra USD", "Dólares"]],
  racional: [["todo", "Todo"], ["Compra", "Compras"], ["Venta", "Ventas"], ["Dividendo", "Dividendos"], ["Compra USD", "Dólares"]],
  zesty: [["todo", "Todo"], ["Compra", "Compras"], ["Venta", "Ventas"], ["Dividendo", "Dividendos"], ["Depósito", "Depósitos"]],
  otros: [["todo", "Todo"], ["Aporte", "Aportes"], ["Rescate", "Rescates"], ["Ajuste", "Ajustes"]]
};
function seccionMovs(g) {
  if (!ui.mm[g]) ui.mm[g] = mesDe(hoyISO());
  var m = ui.mm[g], f = ui.mf[g] || "todo";
  var list = S.mov.filter(function (x) { return mesDe(x.fecha) === m && grupoDe(x.plataforma) === g; });
  if (f !== "todo") list = list.filter(function (x) { return x.tipo === f || (f === "Compra USD" && x.tipo === "Venta USD") || (f === "Depósito" && x.tipo === "Retiro"); });
  var h = '<p class="sec-l">Movimientos</p><div class="monthnav"><button type="button" data-act="mm" data-g="' + g + '" data-v="-1" aria-label="Mes anterior">' + icon("left") + "</button><b>" + mesLargo(m) + '</b><button type="button" data-act="mm" data-g="' + g + '" data-v="1" aria-label="Mes siguiente">' + icon("right") + "</button></div>";
  h += '<div class="filters" role="group" aria-label="Filtrar">' + MF[g].map(function (x) { return '<button type="button" class="chipb" aria-pressed="' + (f === x[0]) + '" data-act="mf" data-g="' + g + '" data-v="' + esc(x[0]) + '">' + x[1] + "</button>"; }).join("") + "</div>";
  var tc = tcVigente(), ent = sum(list, function (x) { return { "Aporte": 1, "Depósito": 1, "Compra USD": 1 }[x.tipo] ? clpDe(x, tc) : { "Rescate": 1, "Retiro": 1, "Venta USD": 1 }[x.tipo] ? -clpDe(x, tc) : 0; });
  h += '<div class="tot-line"><span>' + list.length + plural(list.length, " movimiento", " movimientos") + '</span><b class="num">' + (list.some(function (x) { return /Aporte|Depósito|Rescate|Retiro|USD/.test(x.tipo); }) ? "aportes netos " + pesos(ent) : "") + "</b></div>";
  if (!list.length) return h + '<section class="card"><p class="sub">Nada anotado en ' + mesLargo(m).toLowerCase() + '.</p><div style="margin-top:12px"><button type="button" class="btn sec" data-act="anotar">Anotar</button></div></section>';
  list.sort(ordenMov);
  var out = "", dia = "";
  list.forEach(function (x) { if (x.fecha !== dia) { dia = x.fecha; out += '<p class="day-h">' + fechaDia(dia) + "</p>"; } out += movHtml(x); });
  return h + out;
}
function ordenMov(a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.actualizado || "") < (b.actualizado || "") ? 1 : -1; }
var MOVIC = { "Aporte": ["in", "in"], "Depósito": ["in", "in"], "Compra USD": ["in", "usd"], "Rescate": ["out", "out"], "Retiro": ["out", "out"], "Venta USD": ["out", "usd"], "Compra": ["trade", "cart"], "Apertura": ["trade", "cart"], "Venta": ["trade", "tag"], "Dividendo": ["div", "coin"], "Traspaso": ["", "swap"], "Ajuste": ["", "edit"] };
function movHtml(m) {
  var ic = MOVIC[m.tipo] || ["", "edit"], esAct = ["Compra", "Venta", "Apertura", "Dividendo"].indexOf(m.tipo) >= 0;
  var t = m.tipo + " · " + (esAct ? m.activo : m.cuenta || m.plataforma);
  var d = esAct && m.cantidad !== "" && m.tipo !== "Dividendo" ? num(m.cantidad, 4) + " a " + (m.moneda === "USD" ? usdSin(m.precio) : "$" + num(m.precio, 2)) : (m.activo && !esAct && m.activo !== "CLP" && m.activo !== "USD" ? m.activo : m.plataforma);
  var neg = { "Rescate": 1, "Retiro": 1, "Compra": 1, "Venta USD": 1, "Apertura": 1 }[m.tipo];
  var val = m.tipo === "Traspaso" || m.tipo === "Ajuste" ? monto(m.monto, m.moneda) : (neg ? "−" : "+") + monto(Math.abs(n(m.monto)), m.moneda).replace(/^−/, "");
  return '<button type="button" class="mov" data-act="mov" data-v="' + esc(m.id) + '"><span class="ico ' + ic[0] + '">' + icon(ic[1]) + '</span><span class="grow"><span class="t">' + esc(t) + '</span><span class="d">' + esc(d) + (m.nota ? " · " + esc(m.nota) : "") + '</span></span><span class="amt num">' + val + (m.moneda === "USD" && !vacio(m.monto_clp) ? "<small>" + pesos(m.monto_clp) + "</small>" : "") + "</span></button>";
}

/* ---------- Estadísticas: resumen e historial */
function vistaEstadisticas() {
  var h = topBar("Estadísticas", "Total") + '<div class="stack">' + banners();
  h += '<div class="tabs2 t4" role="group" aria-label="Vista"><button type="button" aria-pressed="' + (ui.estTab === "resumen") + '" data-act="est-tab" data-v="resumen">Resumen</button><button type="button" aria-pressed="' + (ui.estTab === "plan") + '" data-act="est-tab" data-v="plan">Plan</button><button type="button" aria-pressed="' + (ui.estTab === "historial") + '" data-act="est-tab" data-v="historial">Historial</button><button type="button" aria-pressed="' + (ui.estTab === "anio") + '" data-act="est-tab" data-v="anio">Tu año</button></div>';
  h += ui.estTab === "plan" ? estPlan() : ui.estTab === "resumen" ? estResumen() : ui.estTab === "anio" ? estAnio() : estHistorial();
  return h + "</div>";
}
/* La app Gastos deja en este celular solo los totales por mes; aquí se comparan con el gasto objetivo */
function gastoReal(lf) {
  var r = null; try { r = JSON.parse(lsGet("gastos.resumen") || "null"); } catch (e) {} if (!r || !r.meses) return "";
  var m0 = mesDe(hoyISO()), v = [1, 2, 3].map(function (k) { return r.meses[sumarMeses(m0, -k)]; }).filter(function (x) { return x && x.gasto > 0; }); if (!v.length) return "";
  var g = sum(v, function (x) { return x.gasto; }) / v.length, vi = sum(v, function (x) { return x.viajes || 0; }) / v.length, d = lf.gasto ? g / lf.gasto - 1 : null;
  return '<h3 style="margin:14px 0 4px;font-size:14px">Tu gasto real, según Gastos y Hogar</h3>' + kv("Promedio de " + (v.length === 1 ? "el último mes" : "los últimos " + v.length + " meses"), pesos(g) + " al mes") + (vi > 0 ? kv("De eso, viajes y eventos", pesos(vi)) : "") + kv("Gasto objetivo del plan", pesos(lf.gasto)) + (d != null && Math.abs(d) > .05 ? '<p class="note" style="margin-top:6px">Hoy gastas ' + pct(Math.abs(d), 0) + (d > 0 ? " más" : " menos") + " que el gasto objetivo del plan.</p>" : "") + presuVsObjetivo(lf);
}
function presuVsObjetivo(lf) { var G = presupuestoGastos(); if (!G || !lf.gasto) return ""; var t = G.tot + par("plan_casa", 0); return Math.abs(t / lf.gasto - 1) < 0.02 ? "" : '<p class="note" style="margin-top:6px">Tu presupuesto actual, con la casa, suma ' + pesos(t) + ". Si ese es el nivel de vida que quieres financiar, cambia el gasto objetivo en Ajustes › Supuestos.</p>"; }
function estResumen() {
  var M = modelo(), anio = M.hoy.slice(0, 4), hy = historia("anio", "todo"), ry = hy.filter(function (r) { return r.p.k === anio; })[0];
  var hm2 = historia("mes", "todo"), ult = null; S.cie.forEach(function (c) { if (!ult || c.fecha > ult.fecha) ult = c; });
  var h = '<section class="hero" data-info="patrimonio"><h2>Patrimonio neto</h2><b class="big num">' + pesos(M.patrimonio) + "</b>";
  if (ry && ry.ret != null) h += '<span class="var ' + signo(ry.ret) + '">' + pctSigno(ry.ret) + ' <span class="muted" style="font-weight:400">rentabilidad ' + anio + ", sin contar aportes</span></span>";
  h += '<div class="split"><div><span>Inversiones</span><b class="num">' + pesos(M.total) + '</b></div><div><span>Departamento neto</span><b class="num">' + pesos(M.inmob) + "</b></div></div></section>";
  h += estadoDatos(M);
  /* por plataforma */
  var pu = ult ? puntos().filter(function (p) { return p.fecha === ult.fecha; })[0] : null;
  h += '<section class="card" data-info="plataformas"><div class="card-h"><h2>Por plataforma</h2></div><p class="sub">' + (pu ? "Cambio desde el cierre del " + fechaCorta(pu.fecha) + ", incluidos los aportes." : "") + "</p>";
  GRUPOS.forEach(function (G) {
    var v = M.grupos[G.k].clp, d = pu ? v - pu.g[G.k] : null;
    h += '<a class="row" href="#' + G.k + '" style="text-decoration:none;color:inherit">' + gico(G.k) + '<div class="grow"><div class="t">' + G.n + '</div><div class="d">' + pct(M.patrimonio ? v / M.patrimonio : 0) + " del patrimonio · " + esc(G.sub) + '</div></div><div class="amt num">' + pesos(v) + (d != null ? '<small class="' + signo(d) + '">' + oc(conSigno(d, millones)) + "</small>" : "") + "</div></a>";
  });
  h += "</section>";
  /* bloques */
  var lista = "";
  BLOQUES.forEach(function (b) { var v = M.bloques[b.k] || 0; if (!v) return; lista += '<div class="row"><span class="dot" style="background:' + b.col + '"></span><div class="grow"><div class="t">' + b.k + '</div><div class="d">' + (b.fuera ? "fuera de las inversiones" : pct(M.total ? v / M.total : 0) + " de las inversiones") + '</div></div><div class="amt num">' + pesos(v) + "</div></div>"; });
  h += '<section class="card tight" data-info="bloques"><div class="card-h"><h2>Dónde está tu plata</h2></div>' + asignacion(M) + lista + "</section>";
  /* libertad financiera */
  var lf = M.lf, llega = lf.anios == null ? "—" : lf.anios === 0 ? "ya" : "a los " + Math.round(lf.edadLlega) + " años";
  h += '<section class="card" data-info="lf"><div class="card-h"><h2>Libertad financiera</h2></div><div class="lf-n"><b class="num">' + pct(lf.avance) + '</b><span class="sub" style="margin:0">del capital objetivo</span></div><div class="tk" aria-hidden="true"><i style="width:' + Math.min(100, lf.avance * 100).toFixed(2) + '%"></i></div>' +
    kv("Perímetro invertido" + (lf.incluyeJub ? " (con APV)" : ""), pesos(lf.perim)) + kv("Capital objetivo", pesos(lf.objetivo)) + kv("Con " + pesosSin(lf.pmt) + " al mes y " + pct(lf.r, 0) + " real", "llegas " + llega) +
    kv("Para llegar a los " + lf.edadObj + " años", pesos(lf.aporteReq) + " al mes", "tot") +
    (lf.objP ? '<h3 style="margin:14px 0 4px;font-size:14px">Meta intermedia: cubrir ' + pct(lf.mp, 0) + " del gasto</h3>" + '<div class="tk" aria-hidden="true"><i style="width:' + Math.min(100, lf.avanceP * 100).toFixed(2) + '%"></i></div>' +
      kv("Capital de la meta intermedia", pesos(lf.objP)) + kv("Avance", pct(lf.avanceP)) + kv("Con tu aporte actual", lf.aniosP == null ? "—" : lf.aniosP === 0 ? "ya llegaste" : "llegas a los " + Math.round(lf.edadLlegaP) + " años") : "") + gastoReal(lf) + '<p class="note">La renta pasiva de hoy cubre ' + pct(lf.gasto ? (M.div.estimado / 12 + lf.rentaDepto) / lf.gasto : 0) + " del gasto objetivo, contando el arriendo neto del departamento.</p></section>";
  /* alertas */
  if (M.alertas.length) {
    var al = M.alertas.slice(0, ui.verAlertas ? 99 : 4).map(alertaHtml).join("");
    if (M.alertas.length > 4 && !ui.verAlertas) al += '<button type="button" class="btn quiet block" style="margin-top:10px" data-act="ver-alertas">Ver las ' + M.alertas.length + " alertas</button>";
    h += '<section class="card" data-info="alertas"><div class="card-h"><h2>Para revisar</h2></div>' + al + "</section>";
  }
  /* este año */
  var mes = hm2.filter(function (r) { return r.p.k.slice(0, 4) === anio; });
  h += '<section class="card" data-info="anio"><div class="card-h"><h2>' + anio + ' en números</h2></div>' + kv("Aportes netos", pesos(sum(mes, function (r) { return r.flujo; }))) + kv("Dividendos cobrados", pesos(sum(mes, function (r) { return r.div; }))) +
    kv("Resultado de mercado", ry && ry.res != null ? '<span class="' + signo(ry.res) + '">' + oc(conSigno(ry.res)) + "</span>" : "—") + kv("Dividendos esperados (12 meses)", pesos(M.div.estimado)) +
    '<button type="button" class="btn sec block" style="margin-top:12px" data-act="est-tab" data-v="historial">Ver el historial</button></section>';
  return h;
}

/* ---------- «Tu año»: el resumen del año al estilo de un wrapped, y la comparación con los anteriores */
function divPorTicker(y) {
  var t = {}, tot = 0, k = 0, meses = {};
  S.mov.forEach(function (m) { if (m.tipo !== "Dividendo" || String(m.fecha).slice(0, 4) !== y) return; var v = clpDe(m, tcEn(m.fecha)); t[m.activo] = (t[m.activo] || 0) + v; tot += v; k++; meses[mesDe(m.fecha)] = (meses[mesDe(m.fecha)] || 0) + v; });
  var top = Object.keys(t).map(function (x) { return [x, t[x]]; }).sort(function (a, b) { return b[1] - a[1]; });
  return { tot: tot, k: k, top: top, meses: meses };
}
function perimEnCierre(c, M) {
  if (!c) return null;
  var v = n(c.nucleo) + n(c.renta) + n(c.fire) + (M.lf.incluyeJub ? n(c.jubilacion) : 0);
  return v > 0 ? v : null;
}
function estAnio() {
  var M = modelo(), hoy = M.hoy, anioHoy = hoy.slice(0, 4), HT = historia("anio", "todo"), HF = historia("anio", "fintual");
  var anios = HT.map(function (r) { return r.p.k; }).filter(function (y) { return y >= "2021"; });
  if (!anios.length) return vacioCard("Todavía no hay historia suficiente.");
  var y = ui.wy && anios.indexOf(ui.wy) >= 0 ? ui.wy : (aFecha(hoy).getMonth() === 0 && aFecha(hoy).getDate() < 15 ? String(+anioHoy - 1) : anioHoy);
  if (anios.indexOf(y) < 0) y = anios[anios.length - 1];
  var r = HT.filter(function (x) { return x.p.k === y; })[0], soloF = !r || r.val == null, src = soloF ? "fintual" : "todo";
  if (soloF) r = HF.filter(function (x) { return x.p.k === y; })[0] || r;
  var prevY = String(+y - 1), rp = (soloF ? HF : HT).filter(function (x) { return x.p.k === prevY; })[0];
  if (!soloF && rp && rp.ret == null) { var rpf = HF.filter(function (x) { return x.p.k === prevY; })[0]; if (rpf) rp = rpf; }
  var abierto = r && r.abierto, quien = soloF ? "Fintual" : "tus inversiones";
  var h = '<div class="filters" role="group" aria-label="Año">' + anios.slice().reverse().map(function (a) { return '<button type="button" class="chipb" aria-pressed="' + (a === y) + '" data-act="wy" data-v="' + a + '">' + a + "</button>"; }).join("") + "</div>";
  /* 1. portada */
  var ini = r && r.ini != null ? r.ini : null, fin = r ? r.val : null;
  h += '<section class="wr wr1"><p class="wr-k">' + (abierto ? "Tu año hasta hoy" : "Tu año") + '</p><h2 class="wr-y">' + y + "</h2>";
  if (fin != null) h += '<p class="wr-l">' + (soloF ? (abierto ? "Fintual vale" : "Fintual cerró el año en") : (abierto ? "Tus inversiones valen" : "Tus inversiones cerraron el año en")) + '</p><b class="wr-big num">' + pesos(fin) + "</b>" + (ini != null ? '<p class="wr-l">Al empezar el año: ' + pesos(ini) + ". Diferencia: " + oc(conSigno(fin - ini, millones)) + ", con aportes incluidos.</p>" : "");
  if (soloF) h += '<p class="wr-n">Antes de diciembre de 2025 la planilla solo tiene el valor de Fintual; aportes y dividendos sí incluyen todo.</p>';
  h += "</section>";
  /* 2. aportes */
  var HM = historia("mes", "todo").filter(function (x) { return x.p.k.slice(0, 4) === y; }), mesesAp = HM.filter(function (x) { return x.flujo > 1; }), fl = sum(HT.filter(function (x) { return x.p.k === y; }), function (x) { return x.flujo; });
  var mejorAp = HM.slice().sort(function (a, b) { return b.flujo - a.flujo; })[0], flPrev = sum(HT.filter(function (x) { return x.p.k === prevY; }), function (x) { return x.flujo; });
  h += '<section class="wr wr2"><p class="wr-k">De tu bolsillo</p><b class="wr-big num">' + pesos(fl) + '</b><p class="wr-l">aportaste en ' + y + ", " + pesos(fl / Math.max(1, HM.length)) + " al mes en promedio.</p>" +
    '<div class="wr-g"><div><b class="num">' + mesesAp.length + " de " + HM.length + "</b><span>meses con aportes</span></div>" + (mejorAp && mejorAp.flujo > 0 ? "<div><b>" + cap(MESES[+mejorAp.p.k.slice(5) - 1]) + "</b><span>tu mes más fuerte (" + oc(millones(mejorAp.flujo)) + ")</span></div>" : "") + "</div>" +
    (flPrev ? '<p class="wr-n">' + (fl >= flPrev ? "Aportaste " + pct(fl / flPrev - 1, 0) + " más que en " + prevY + "." : "Aportaste " + pct(1 - fl / flPrev, 0) + " menos que en " + prevY + ".") + "</p>" : "") + "</section>";
  /* 2b. ingresos, vida y ahorro: une Gastos, Hogar y esta app */
  var GR = null; try { GR = JSON.parse(lsGet("gastos.resumen") || "null"); } catch (e) {}
  var mG = GR && GR.meses ? Object.keys(GR.meses).filter(function (m) { return m.slice(0, 4) === y && GR.meses[m].ing > 1000000; }) : [];
  if (mG.length >= 2) {
    var tG = function (k) { return sum(mG, function (m) { return n(GR.meses[m][k]); }); }, iG = tG("ing"), cG = tG("casa"), gG = tG("gasto") - cG, dG2 = tG("hip"), aG = sum(HM.filter(function (x) { return mG.indexOf(x.p.k) >= 0; }), function (x) { return x.flujo; });
    h += '<section class="wr wr6"><p class="wr-k">De lo que ganaste</p><b class="wr-big num">' + pct(aG / iG, 0) + '</b><p class="wr-l">terminó invertido: ' + pesos(aG) + " de " + pesos(iG) + '.</p><div class="wr-bars">' + [["Tu gasto", gG], ["La casa", cG], ["Dividendo", dG2], ["Invertiste", aG]].map(function (x) { return '<div class="wr-bar"><span>' + x[0] + '</span><i><em style="width:' + Math.min(100, Math.max(0, 100 * x[1] / Math.max(gG, cG, dG2, aG, 1))).toFixed(1) + '%;background:#fff"></em></i><b class="num">' + pct(x[1] / iG, 0) + "</b></div>"; }).join("") + '</div><p class="wr-n">Con los ' + mG.length + " meses de " + y + " que tienen el sueldo anotado en Gastos." + (gG + cG + dG2 + aG > iG * 1.02 ? " Suma más de 100%: la diferencia salió de saldos que ya tenías." : "") + "</p></section>";
  }
  /* 3. mercado */
  if (r && r.ret != null) {
    h += '<section class="wr wr3"><p class="wr-k">Lo que puso el mercado</p><b class="wr-big num ' + signo(r.res) + '">' + oc(conSigno(r.res)) + '</b><p class="wr-l">Rentabilidad de ' + quien + ": <b>" + pctSigno(r.ret) + "</b>, sin contar aportes.</p>" +
      '<p class="wr-l">Por cada $100 que tenías, el mercado ' + (r.ret >= 0 ? "te sumó $" + num(r.ret * 100, 1) : "te restó $" + num(-r.ret * 100, 1)) + ".</p>" +
      (rp && rp.ret != null ? '<p class="wr-n">En ' + prevY + " fue " + pctSigno(rp.ret) + "." + (r.ret > rp.ret ? " Mejor año que el anterior." : " Menos que el año anterior.") + "</p>" : "") + "</section>";
  }
  /* 4. mejor y peor mes */
  var HMr = (soloF ? historia("mes", "fintual") : historia("mes", "todo")).filter(function (x) { return x.p.k.slice(0, 4) === y && x.ret != null; });
  if (HMr.length >= 2) {
    var mx = HMr.slice().sort(function (a, b) { return b.ret - a.ret; }), best = mx[0], worst = mx[mx.length - 1], pos = HMr.filter(function (x) { return x.ret > 0; }).length;
    h += '<section class="wr wr4"><p class="wr-k">Tus meses</p><div class="wr-g"><div><b class="up">' + pctSigno(best.ret) + "</b><span>mejor mes: " + MESES[+best.p.k.slice(5) - 1] + "</span></div><div><b class=\"down\">" + pctSigno(worst.ret) + "</b><span>peor mes: " + MESES[+worst.p.k.slice(5) - 1] + "</span></div></div>" +
      '<p class="wr-l">' + pos + " de " + HMr.length + " meses terminaron en verde.</p>" + mesesMini(HMr) + "</section>";
  }
  /* 5. dividendos */
  var D = divPorTicker(y), Dp = divPorTicker(prevY);
  if (D.tot > 0) {
    h += '<section class="wr wr5"><p class="wr-k">Tus dividendos</p><b class="wr-big num">' + pesos(D.tot) + '</b><p class="wr-l">en ' + D.k + plural(D.k, " pago", " pagos") + ": " + pesos(D.tot / 12) + " al mes de renta pasiva.</p>" +
      (Dp.tot > 0 ? '<p class="wr-n">' + (D.tot > Dp.tot * 4 ? "En " + prevY + " habías cobrado " + pesos(Dp.tot) + ": este año tu renta pasiva despegó." : D.tot >= Dp.tot ? "Crecieron " + pct(D.tot / Dp.tot - 1, 0) + " frente a " + prevY + " (" + pesos(Dp.tot) + ")." : "Bajaron " + pct(1 - D.tot / Dp.tot, 0) + " frente a " + prevY + " (" + pesos(Dp.tot) + ").") + "</p>" : "") +
      '<ol class="wr-top">' + D.top.slice(0, 3).map(function (x) { return "<li><span>" + esc(x[0]) + '</span><b class="num">' + pesos(x[1]) + "</b></li>"; }).join("") + "</ol></section>";
  }
  /* 6. plataformas */
  if (!soloF) {
    var pl = GRUPOS.map(function (G) { var x = historia("anio", G.k).filter(function (z) { return z.p.k === y; })[0]; return { G: G, r: x }; }).filter(function (o) { return o.r && o.r.ret != null; }).sort(function (a, b) { return b.r.ret - a.r.ret; });
    if (pl.length) h += '<section class="wr wr6"><p class="wr-k">Tus plataformas</p><p class="wr-l"><b>' + pl[0].G.n + "</b> fue la que más rindió: " + pctSigno(pl[0].r.ret) + ".</p>" + '<div class="wr-bars">' + pl.map(function (o) {
      var w = Math.min(100, Math.abs(o.r.ret) / Math.max.apply(null, pl.map(function (z) { return Math.abs(z.r.ret) || 0.0001; })) * 100);
      return '<div class="wr-bar"><span>' + o.G.n + '</span><i><em style="width:' + w.toFixed(1) + "%;background:" + o.G.col + '"></em></i><b class="num ' + signo(o.r.ret) + '">' + pctSigno(o.r.ret) + "</b></div>"; }).join("") + "</div></section>";
  }
  /* 7. movimientos */
  var mv = S.mov.filter(function (m) { return String(m.fecha).slice(0, 4) === y && m.tipo !== "Apertura"; }), comp = mv.filter(function (m) { return m.tipo === "Compra"; });
  var porTk = {}; comp.forEach(function (m) { porTk[m.activo] = (porTk[m.activo] || 0) + clpDe(m, tcEn(m.fecha)); });
  var topC = Object.keys(porTk).sort(function (a, b) { return porTk[b] - porTk[a]; })[0];
  var nuevos = Object.keys(porTk).filter(function (tk) { return !S.mov.some(function (m) { return m.activo === tk && (m.tipo === "Compra" || m.tipo === "Apertura") && String(m.fecha).slice(0, 4) < y; }); });
  if (mv.length) h += '<section class="wr wr7"><p class="wr-k">Tus movimientos</p><div class="wr-g"><div><b class="num">' + mv.length + "</b><span>registros</span></div><div><b class=\"num\">" + comp.length + "</b><span>compras de acciones</span></div></div>" +
    (topC ? '<p class="wr-l">Donde más pusiste: <b>' + esc(topC) + "</b> (" + oc(millones(porTk[topC])) + ").</p>" : "") + (nuevos.length ? '<p class="wr-n">Nuevas en tu cartera: ' + nuevos.map(esc).join(", ") + ".</p>" : "") + "</section>";
  /* 8. libertad financiera (año en curso, con el cierre de diciembre anterior) */
  if (y === anioHoy) {
    var cPrev = S.cie.filter(function (c) { return c.fecha.slice(0, 4) === prevY && c.fecha.slice(5, 7) === "12"; })[0], p0 = perimEnCierre(cPrev, M);
    if (p0 && M.lf.objetivo) h += '<section class="wr wr8"><p class="wr-k">Libertad financiera</p><div class="wr-g"><div><b class="num">' + pct(p0 / M.lf.objetivo) + "</b><span>al empezar " + y + "</span></div><div><b class=\"num\">" + pct(M.lf.avance) + '</b><span>hoy</span></div></div><div class="tk wr-tk"><i style="width:' + Math.min(100, M.lf.avance * 100).toFixed(2) + '%"></i></div><p class="wr-l">El perímetro pasó de ' + pesos(p0) + " a " + pesos(M.lf.perim) + ".</p></section>";
  }
  /* 9. comparación entre años */
  var cmp = anios.map(function (a) { var t = HT.filter(function (x) { return x.p.k === a; })[0], f = HF.filter(function (x) { return x.p.k === a; })[0], u = t && t.ret != null ? t : f; return { a: a, t: t, u: u, f: t && t.ret != null ? false : true }; });
  var rows = cmp.map(function (o) { return { label: o.a, tick: o.a, r: o, inc: o.t && o.t.abierto, segs: o.u && o.u.ret != null ? [{ v: o.u.ret, c: o.u.ret >= 0 ? (o.f ? "var(--up-dim)" : "var(--up)") : (o.f ? "var(--down-dim)" : "var(--down)") }] : [] }; });
  h += '<section class="card" data-info="w-cmp"><h2>Año contra año</h2><p class="sub">Rentabilidad sin contar aportes. Los años con color suave son solo Fintual.</p>' +
    barras({ id: "w-ret", label: "Rentabilidad por año", rows: rows, h: 170, defSel: anios.indexOf(y), fmt: function (v) { return v === 0 ? "0" : pct(v, 0); }, detail: function (o) { var u = o.r.u; return "<b>" + o.r.a + "</b>" + (o.r.f ? " · solo Fintual" : "") + ": " + (u && u.ret != null ? '<b class="' + signo(u.ret) + '">' + pctSigno(u.ret) + "</b>" : "sin dato"); } });
  var rowsF = cmp.map(function (o) { var d = divPorTicker(o.a).tot; return { label: o.a, tick: o.a, r: o, inc: o.t && o.t.abierto, d: d, segs: [{ v: o.t ? o.t.flujo : 0, c: "var(--bar)" }, { v: d, c: "var(--hero-fill)" }] }; });
  h += '<h2 style="margin-top:14px">Aportes y dividendos por año</h2>' + barras({ id: "w-fl", label: "Aportes y dividendos por año", rows: rowsF, h: 170, defSel: anios.indexOf(y), detail: function (o) { return "<b>" + o.r.a + '</b><div class="dl"><span><span class="sw" style="background:var(--bar)"></span>Aportes netos</span><b>' + pesos(o.r.t ? o.r.t.flujo : 0) + '</b></div><div class="dl"><span><span class="sw" style="background:var(--hero-fill)"></span>Dividendos</span><b>' + pesos(o.d) + "</b></div>"; } }) +
    '<div class="legend"><span><i style="background:var(--bar)"></i>Aportes netos</span><span><i style="background:var(--hero-fill)"></i>Dividendos</span></div></section>';
  h += tablaAnual("todo");
  h += '<section class="card"><div class="card-h"><h2>Informe de cierre de año</h2></div><p class="sub">Descarga la planilla con todo lo de este año y súbela al proyecto «Inversiones»: con ella preparo el informe anual y el análisis detallado.</p><button type="button" class="btn block" data-act="exportar-xlsx">Descargar planilla para análisis</button></section>';
  return h;
}
function mesesMini(rows) {
  var mx = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.ret); })) || 1;
  return '<div class="wr-mm" aria-hidden="true">' + rows.map(function (r) { var h = Math.max(4, Math.abs(r.ret) / mx * 34); return '<span title="' + esc(r.label) + '"><i class="' + (r.ret >= 0 ? "up" : "down") + '" style="height:' + h.toFixed(0) + 'px"></i><small>' + MESC[+r.p.k.slice(5) - 1].charAt(0) + "</small></span>"; }).join("") + "</div>";
}

function estadoDatos(M) {
  var fp = "", f0 = ""; M.pos.forEach(function (p) { if (p.cantidad > 0 && p.fechaPrecio) { if (p.fechaPrecio > fp) fp = p.fechaPrecio; if (!f0 || p.fechaPrecio < f0) f0 = p.fechaPrecio; } });
  var salG = function (g) { var f = ""; M.ctas.forEach(function (c) { if (c.g === g && c.vigente && c.saldo && (!f || c.saldo.fecha < f)) f = c.saldo.fecha; }); return f; };
  var cajaF = function (pl) { var c = M.ctas.filter(function (x) { return x.cuenta === CAJA[pl]; })[0]; return c && c.saldo ? c.saldo.fecha : ""; };
  var ult = ""; S.cie.forEach(function (c) { if (c.fecha > ult) ult = c.fecha; });
  var pg = function (g) { return M.pend.filter(function (x) { return x.grupo === g; }).length; };
  var L = [
    ["Precios", fp ? "al " + fechaCorta(fp) + (f0 && f0 !== fp ? " (el más antiguo, " + fechaCorta(f0) + ")" : "") : "sin precios", !M.pend.some(function (x) { return x.k === "precio"; }), "#ajustes"],
    ["Fintual", "saldos desde el " + fechaCorta(salG("fintual")), !pg("fintual"), "#fintual"],
    ["Racional", "caja confirmada el " + fechaCorta(cajaF("Racional")), !pg("racional"), "#racional"],
    ["Zesty", "caja confirmada el " + fechaCorta(cajaF("Zesty")), !pg("zesty"), "#zesty"],
    ["Otros", "saldos desde el " + fechaCorta(salG("otros")), !pg("otros"), "#otros"],
    ["Cierre mensual", ult ? "último: " + fechaCorta(ult) : "sin cierres", !M.pend.some(function (x) { return x.k === "cierre"; }), ""]
  ];
  var malos = L.filter(function (x) { return !x[2]; }).length;
  var h = '<section class="card" data-info="datos"><div class="card-h"><h2>Estado de tus datos</h2>' + (malos ? '<span class="pill warn">' + malos + " por actualizar</span>" : '<span class="pill ok">Todo al día</span>') + "</div>";
  h += L.map(function (x) { var tag = x[3] ? 'a href="' + x[3] + '"' : 'button type="button" data-act="form" data-v="cierre"'; return "<" + tag + ' class="est-row"><span class="est-d ' + (x[2] ? "ok" : "warn") + '"></span><span class="grow"><b>' + x[0] + "</b><small>" + esc(x[1]) + '</small></span><span class="est-s">' + (x[2] ? "Al día" : "Revisar") + "</span>" + (x[3] ? "</a>" : "</button>"); }).join("");
  var gen = M.pend.filter(function (x) { return !x.grupo; });
  return h + (gen.length ? '<div style="margin-top:10px">' + gen.map(pendHtml).join("") + "</div>" : "") + "</section>";
}

var GRAN = [["semana", "Semana"], ["mes", "Mes"], ["anio", "Año"]];
function estHistorial() {
  var g = ui.hg, gran = ui.gran, todoR = ui.rango === "todo" || gran === "anio";
  var rows = historia(gran, g), M = modelo();
  if (!todoR) { var corte = gran === "mes" ? 13 : 26; rows = rows.slice(-corte); }
  var h = '<div class="ctrl"><div class="filters" role="group" aria-label="Plataforma"><button type="button" class="chipb" aria-pressed="' + (g === "todo") + '" data-act="hg" data-v="todo">Todo</button>' +
    GRUPOS.map(function (G) { return '<button type="button" class="chipb" aria-pressed="' + (g === G.k) + '" data-act="hg" data-v="' + G.k + '"><span class="sw" style="background:' + G.col + '"></span>' + G.n + "</button>"; }).join("") + "</div>";
  h += '<div class="seg sm">' + GRAN.map(function (x) { return '<button type="button" aria-pressed="' + (gran === x[0]) + '" data-act="gran" data-v="' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div>";
  if (gran !== "anio") h += '<div class="seg sm"><button type="button" aria-pressed="' + !todoR + '" data-act="rango" data-v="anio">' + (gran === "mes" ? "Últimos 12 meses" : "Últimas 26 semanas") + '</button><button type="button" aria-pressed="' + todoR + '" data-act="rango" data-v="todo">Desde el inicio</button></div>';
  h += "</div>";
  var gname = g === "todo" ? "las inversiones" : GN[g].n, col = g === "todo" ? "var(--bar)" : GN[g].col, idp = gran + g + (todoR ? "t" : "c");
  /* 1. Valor */
  var conV = rows.filter(function (r) { return r.val != null || r.parcial; }), last = conV[conV.length - 1];
  var acum = null, lineRows = rows.map(function (r) {
    var o = { label: r.label, tick: r.tick, r: r, inc: r.parcial || r.abierto || (r.valInfo && r.valInfo.p && r.valInfo.p.aprox), segs: g === "todo" ? r.segs : [{ v: r.val || 0, c: col, n: gname }] };
    if (g === "fintual" && r.val != null) { if (acum == null) acum = r.val - r.flujo; acum += r.flujo; o.line = acum; }
    return o;
  });
  var tit = last ? cap(gname) + " valen " + millones(last.val != null ? last.val : sum(last.segs, function (s) { return s.v; })) : "Valor de " + gname;
  if (g === "fintual" && last && last.val != null && lineRows[lineRows.length - 1].line != null) { var dif = last.val - lineRows[lineRows.length - 1].line; tit = "Fintual vale " + millones(last.val) + ": " + millones(Math.abs(dif)) + (dif >= 0 ? " más" : " menos") + " que lo aportado en este período"; }
  h += '<section class="card" data-info="h-valor"><h2>' + esc(tit) + "</h2>" + '<p class="sub">' + notaValor(g, gran) + "</p>";
  h += barras({ id: "v-" + idp, label: "Valor por período", rows: lineRows, h: 220, defSel: lineRows.length - 1, detail: function (o) { return detalleValor(o.r, g); } });
  h += '<div class="legend">' + (g === "todo" ? GRUPOS.map(function (G) { return '<span><i style="background:' + G.col + '"></i>' + G.n + "</span>"; }).join("") : '<span><i style="background:' + col + '"></i>' + GN[g].n + "</span>") + (g === "fintual" ? '<span><i class="dash" style="border-top-color:var(--ink)"></i>Aportado</span>' : "") + '<span><i style="background:var(--bar-dim)"></i>Más claro: incompleto o en curso</span></div></section>';
  /* 2. Rentabilidad */
  var rr = rows.filter(function (r) { return r.ret != null; });
  if (rr.length) {
    var acc = 1; rr.forEach(function (r) { acc *= 1 + r.ret; });
    var retRows = rows.map(function (r) { return { label: r.label, tick: r.tick, r: r, inc: r.abierto, segs: r.ret != null ? [{ v: r.ret, c: r.ret >= 0 ? "var(--up)" : "var(--down)" }] : [] }; });
    h += '<section class="card" data-info="h-rent"><h2>' + cap(gname) + " rinden " + pctSigno(acc - 1) + " en el período, sin contar aportes</h2>" + '<p class="sub">Rentabilidad de cada ' + { semana: "semana", mes: "mes", anio: "año" }[gran] + " (Dietz modificado). " + rr.length + " de " + rows.length + " períodos tienen valor al inicio y al final.</p>";
    h += barras({ id: "r-" + idp, label: "Rentabilidad por período", rows: retRows, h: 180, fmt: function (v) { return v === 0 ? "0" : pct(v, 0); }, detail: function (o) { return detalleRet(o.r); } });
    h += "</section>";
  }
  /* 3. Aportes */
  var fRows = rows.map(function (r) {
    var segs = g === "todo" ? GRUPOS.map(function (G) { return { v: r.fl.f[G.k], c: G.col, n: G.n }; }) : [{ v: r.flujo, c: col }];
    if (g === "todo") { var resto = r.flujo - r.fl.total; if (Math.abs(resto) > 1) segs.push({ v: resto, c: "var(--bar-dim)", n: "Sin detalle (cierres)" }); }
    return { label: r.label, tick: r.tick, r: r, inc: r.abierto, segs: segs };
  });
  var tf = sum(rows, function (r) { return r.flujo; }), conF = rows.filter(function (r) { return Math.abs(r.flujo) > 0; });
  h += '<section class="card" data-info="h-aportes"><h2>Aportaste ' + millones(tf) + " en el período" + (conF.length ? ", " + millones(tf / Math.max(1, rows.length - (rows[rows.length - 1].abierto ? 1 : 0))) + " por " + { semana: "semana", mes: "mes", anio: "año" }[gran] : "") + "</h2><p class=\"sub\">Aportes menos rescates, depósitos y compras de dólares. " + (g === "racional" ? "Racional es un carril cerrado y no registra depósitos; sus compras se pagan con la caja y los dividendos." : g === "zesty" ? "Zesty registra depósitos desde diciembre de 2025." : "") + "</p>";
  h += barras({ id: "f-" + idp, label: "Aportes netos por período", rows: fRows, h: 180, detail: function (o) { return detalleFlujo(o.r, g); } }) + "</section>";
  /* 4. Dividendos */
  var dRows = rows.map(function (r) { return { label: r.label, tick: r.tick, r: r, inc: r.abierto, segs: g === "todo" ? GRUPOS.map(function (G) { return { v: r.fl.dv[G.k], c: G.col, n: G.n }; }) : [{ v: r.div, c: col }] }; });
  var td = sum(rows, function (r) { return r.div; });
  if (td > 0 || g === "todo") {
    h += '<section class="card" data-info="h-div"><h2>Cobraste ' + millones(td) + " en dividendos en el período</h2><p class=\"sub\">Dividendos netos de retención, en pesos al tipo de cambio de cada pago.</p>";
    h += barras({ id: "d-" + idp, label: "Dividendos por período", rows: dRows, h: 170, detail: function (o) { var r = o.r, d = "<b>" + esc(r.label) + "</b>: " + pesos(r.div); if (g === "todo") GRUPOS.forEach(function (G) { if (r.fl.dv[G.k]) d += '<div class="dl"><span><span class="sw" style="background:' + G.col + '"></span>' + G.n + "</span><b>" + pesos(r.fl.dv[G.k]) + "</b></div>"; }); return d; } }) + "</section>";
  }
  /* 5. Tabla por año */
  h += tablaAnual(g);
  return h;
}
function notaValor(g, gran) {
  if (g === "fintual") return "Saldos de Fintual desde abril de 2021, más Fintual Acciones a costo. La línea punteada suma los aportes al valor inicial del período.";
  if (gran === "semana") return "La app guarda una foto diaria cada vez que la abres; el detalle semanal se completa desde noviembre de 2026. Antes, solo los cierres de mes.";
  if (g === "todo") return "Inversiones sin el departamento. Antes de diciembre de 2025 solo hay valores de Fintual (barras claras).";
  return "Valores desde el primer cierre (diciembre de 2025). Los cierres antiguos se separan por plataforma con los saldos de Fintual (aproximado).";
}
function detalleValor(r, g) {
  var d = "<b>" + esc(r.label) + "</b>" + (r.abierto ? " · en curso" : "");
  if (r.val == null && !r.parcial) return d + ": sin foto de este período.";
  if (g === "todo") {
    if (r.parcial) d += " · solo Fintual";
    r.segs.forEach(function (s) { if (s.v) d += '<div class="dl"><span><span class="sw" style="background:' + s.c + '"></span>' + s.n + "</span><b>" + pesos(s.v) + "</b></div>"; });
    if (!r.parcial) d += '<div class="dl" style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px"><span>Total</span><b>' + pesos(r.val) + "</b></div>";
  } else d += ": " + pesos(r.val);
  if (r.valInfo && r.valInfo.fecha) d += '<p style="margin:6px 0 0">Valor al ' + fechaCorta(r.valInfo.fecha) + (r.valInfo.p ? " (" + { cierre: "cierre mensual", foto: "foto diaria", hoy: "hoy" }[r.valInfo.p.src] + (r.valInfo.p.aprox && g !== "todo" ? ", separado aproximadamente" : "") + ")" : " (saldos)") + ". Aportes netos del período: " + pesos(r.flujo) + ".</p>";
  return d;
}
function detalleRet(r) {
  if (r.ret == null) return "<b>" + esc(r.label) + "</b>: falta el valor al inicio o al final.";
  return "<b>" + esc(r.label) + "</b>: " + '<b class="' + signo(r.ret) + '">' + pctSigno(r.ret) + "</b>" + '<div class="dl"><span>Valor inicial</span><b>' + pesos(r.ini) + '</b></div><div class="dl"><span>Aportes netos</span><b>' + pesos(r.flujoRet) + '</b></div><div class="dl"><span>Valor final</span><b>' + pesos(r.val) + '</b></div><div class="dl"><span>Resultado de mercado</span><b class="' + signo(r.res) + '">' + oc(conSigno(r.res)) + "</b></div>";
}
function detalleFlujo(r, g) {
  var d = "<b>" + esc(r.label) + "</b>: " + pesos(r.flujo);
  if (g === "todo") {
    GRUPOS.forEach(function (G) { if (r.fl.f[G.k]) d += '<div class="dl"><span><span class="sw" style="background:' + G.col + '"></span>' + G.n + "</span><b>" + pesos(r.fl.f[G.k]) + "</b></div>"; });
    var resto = r.flujo - r.fl.total;
    if (Math.abs(resto) > 1) d += '<div class="dl"><span><span class="sw" style="background:var(--bar-dim)"></span>Sin detalle por plataforma</span><b>' + pesos(resto) + '</b></div><p style="margin:6px 0 0">Los cierres de la planilla v2 guardan el flujo por bloque; la diferencia con los movimientos registrados queda sin plataforma.</p>';
  }
  return d;
}
function tablaAnual(g) {
  var rows = historia("anio", g), M = modelo();
  if (!rows.length) return "";
  var mm = function (v) { return v == null ? "—" : pref.ocultar ? "••" : new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v / 1e6); };
  var line = function (t, f) { return "<tr><th scope=\"row\">" + t + "</th>" + rows.map(function (r) { return "<td>" + f(r) + "</td>"; }).join("") + "</tr>"; };
  var h = '<section class="card" data-info="h-anual"><h2>Resumen por año</h2><p class="sub">En millones de pesos. ' + (g === "todo" ? "El valor total existe desde el cierre de 2025; aportes y dividendos, desde 2021." : "") + '</p><div class="table-wrap"><table><thead><tr><th scope="col"></th>' + rows.map(function (r) { return '<th scope="col">' + r.p.k + (r.abierto ? "*" : "") + "</th>"; }).join("") + "</tr></thead><tbody>";
  h += line("Valor al cierre", function (r) { return mm(r.val); });
  h += line("Aportes netos", function (r) { return mm(r.flujo); });
  h += line("Dividendos", function (r) { return mm(r.div); });
  h += line("Resultado de mercado", function (r) { return r.res == null ? "—" : '<span class="' + signo(r.res) + '">' + mm(r.res) + "</span>"; });
  h += line("Rentabilidad", function (r) { return r.ret == null ? "—" : '<span class="' + signo(r.ret) + '">' + pctSigno(r.ret) + "</span>"; });
  return h + '</tbody></table></div><p class="note">* Año en curso.</p></section>';
}

/* ---------- Apariencia (se guarda en este celular; la aplica tema.js antes de pintar) */
function cardApariencia() {
  var a = window.PatTema.leer(), seg = function (k, ops) { return '<div class="seg sm">' + ops.map(function (o) { return '<button type="button" data-act="ap" data-k="' + k + '" data-v="' + o[0] + '" aria-pressed="' + (a[k] === o[0]) + '">' + o[1] + "</button>"; }).join("") + "</div>"; };
  return '<section class="card"><div class="card-h"><h2>Apariencia</h2></div><div class="stack"><div class="field"><label>Tema</label>' + seg("tema", [["auto", "Automático"], ["claro", "Claro"], ["oscuro", "Oscuro"]]) + '</div><div class="field"><label>Tamaño de letra</label>' + seg("letra", [["s", "Chica"], ["m", "Normal"], ["l", "Grande"], ["xl", "Muy grande"]]) + '</div><div class="field"><label>Tipografía</label>' + seg("fuente", [["atkinson", "Legible"], ["onest", "Onest"], ["sistema", "Del celular"]]) + '</div></div><p class="note">Automático sigue el modo claro u oscuro del celular.</p></section>';
}
/* ---------- Ajustes */
function vistaAjustes() {
  var M = modelo(), h = topBar("Ajustes", "Planilla, precios y supuestos") + '<div class="stack">';
  var est = conn ? kv("Estado", esc(textoSync())) + kv("Última sincronización", ultimaSync ? fechaCorta(isoDe(new Date(ultimaSync))) + " · " + hm(ultimaSync) : "—") + (errSync ? '<p class="note" style="color:var(--crit)">' + esc(errSync) + "</p>" : "") +
    '<div class="btns" style="margin-top:12px"><button type="button" class="btn" data-act="sync">Sincronizar ahora</button><button type="button" class="btn sec" data-act="precios">Actualizar precios</button></div><button type="button" class="btn quiet block" style="margin-top:10px;color:var(--crit)" data-act="desconectar">Desconectar este celular</button>'
    : '<p class="sub">Este celular no está conectado a la planilla.</p>' + formConexion();
  h += cardApariencia() + '<section class="card" id="ajustes-con" data-info="conexion"><div class="card-h"><h2>Planilla de Google</h2></div>' + est + "</section>";
  var precios = S.pre.slice().sort(function (a, b) { return a.ticker < b.ticker ? -1 : 1; }).map(function (p) {
    var viejo = precioEsViejo(p, M.hoy);
    return '<button type="button" class="rec" data-act="precio" data-v="' + esc(p.ticker) + '"><span class="grow"><span class="t">' + esc(p.ticker) + '</span><span class="d">' + esc((p.fuente || "sin fuente") + " · " + fechaCorta(p.fecha)) + (viejo ? ' · <b style="color:var(--crit)">desactualizado</b>' : "") + '</span></span><b class="num">' + (p.moneda === "USD" ? usdSin(p.precio) : "$" + num(p.precio, 2)) + "</b></button>";
  }).join("");
  h += '<section class="card" data-info="precios"><div class="card-h"><h2>Precios</h2></div><p class="sub">Se actualizan solos cada día a las 9:00 y a las 19:00. Toca uno para corregirlo a mano.</p>' + precios + "</section>";
  h += '<section class="card"><div class="card-h"><h2>Supuestos</h2></div><button type="button" class="rec" data-act="form" data-v="plan"><span class="grow"><span class="t">Plan de ahorro</span><span class="d">Montos por mes, metas y tu presupuesto. El avance está en Estadísticas › Plan.</span></span>' + icon("right") + "</button>" + S.par.filter(function (p) { return !PAR_OCULTOS[p.clave]; }).map(function (p) { return '<button type="button" class="rec" data-act="par" data-v="' + esc(p.clave) + '"><span class="grow"><span class="t">' + esc(etiquetaPar(p.clave)) + '</span><span class="d">' + esc(p.nota || "") + '</span></span><b class="num">' + esc(valorPar(p)) + "</b></button>"; }).join("") + "</section>";
  GRUPOS.forEach(function (G) {
    var cs = S.cta.filter(function (c) { return grupoDe(c.plataforma) === G.k; }).sort(function (a, b) { return n(a.orden) - n(b.orden); });
    var as = S.act.filter(function (a) { return grupoDe(a.plataforma) === G.k && a.estado !== "Cerrada"; });
    h += '<section class="card"><div class="card-h"><h2>' + G.n + " · cuentas y activos</h2></div>" + cs.map(function (c) { return '<button type="button" class="rec" data-act="editar-cta" data-v="' + esc(c.cuenta) + '"><span class="grow"><span class="t">' + esc(c.cuenta) + '</span><span class="d">' + esc(c.plataforma + " · " + c.tipo + " · " + c.bloque + " · " + c.estado) + "</span></span></button>"; }).join("") +
      as.map(function (a) { return '<button type="button" class="rec" data-act="editar-act" data-v="' + esc(a.id) + '"><span class="grow"><span class="t">' + esc(a.ticker) + '</span><span class="d">' + esc(a.rol + " · " + a.bloque + (vacio(a.techo) ? "" : " · techo " + pct(a.techo, 0))) + "</span></span></button>"; }).join("") +
      '<button type="button" class="btn quiet block" style="margin-top:10px" data-act="nueva-cta" data-v="' + G.k + '">Agregar cuenta</button></section>';
  });
  h += '<section class="card"><div class="card-h"><h2>Este celular</h2></div><label class="chk"><input type="checkbox" id="p-ocultar"' + (pref.ocultarInicio ? " checked" : "") + '> Abrir con los montos ocultos</label>' +
    '<div class="field" style="margin-top:6px"><label for="p-inicio">Abrir en</label><select class="input" id="p-inicio">' + [["fintual", "Fintual"], ["racional", "Racional"], ["zesty", "Zesty"], ["otros", "Otros"], ["estadisticas", "Estadísticas"]].map(function (x) { return '<option value="' + x[0] + '"' + (pref.inicio === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select></div>" +
    "</section>";
  h += '<section class="card"><div class="card-h"><h2>Importar y exportar</h2></div><p class="sub">Para trabajar con Claude: él te prepara bloques de texto con tus movimientos y tú le entregas la planilla para análisis.</p>' +
    '<button type="button" class="rec" data-act="form" data-v="importar"><span class="grow"><span class="t">Importar desde Claude</span><span class="d">Pega el bloque de Zesty, Racional, Fintual u Otros. Revisa antes de guardar y no duplica.</span></span>' + icon("right") + "</button>" +
    '<button type="button" class="rec" data-act="exportar-xlsx"><span class="grow"><span class="t">Descargar planilla para análisis</span><span class="d">Excel con posiciones valorizadas, cuentas, historia mensual y anual, y todas las tablas.</span></span>' + icon("right") + "</button>" +
    '<button type="button" class="rec" data-act="exportar"><span class="grow"><span class="t">Descargar respaldo</span><span class="d">Archivo JSON con todas las tablas. La planilla además guarda una copia el día 1 de cada mes.</span></span>' + icon("right") + "</button></section>";
  return h + "</div>";
}
var ETQ = { fecha_nacimiento: "Fecha de nacimiento", edad_objetivo: "Edad objetivo", gasto_mensual: "Gasto mensual objetivo", tasa_retiro: "Tasa de retiro", retorno_real: "Retorno real esperado",
  aporte_mensual_lf: "Aporte mensual a libertad financiera", aporte_apv: "Aporte mensual APV-A", incluir_jubilacion: "Incluir APV en libertad financiera", techo_accion: "Techo por acción",
  techo_especulativo: "Techo del bolsillo especulativo", meta_parcial: "Meta intermedia de libertad financiera", depto_valor_uf: "Departamento: valor (v4)", depto_deuda_uf: "Departamento: deuda (v4)", depto_renta_neta_uf: "Departamento: arriendo neto",
  tasa_marginal: "Tasa marginal (Global Complementario)", retencion_eeuu: "Retención EE. UU.", dias_saldo_viejo: "Aviso de saldo antiguo", dias_precio_viejo: "Aviso de precio antiguo (días hábiles)", dias_caja_vieja: "Aviso de caja sin confirmar" };
function etiquetaPar(k) { return ETQ[k] || k; }
function esPct(k) { return /^(tasa_|retorno_|techo_|retencion_|meta_parcial)/.test(k); }
/* Supuestos de la v4 que ya no se usan: el departamento y su deuda se leen de sus saldos. */
var PAR_OCULTOS = { depto_valor_uf: 1, depto_deuda_uf: 1, aporte_apv: 1 };
PLAN_DEF.forEach(function (p) { PAR_OCULTOS[p[0]] = 1; });
function valorPar(p) {
  var v = p.valor, k = p.clave;
  if (esPct(k)) return pct(v);
  if (/_uf$/.test(k)) return num(v, 2) + " UF";
  if (/^dias_/.test(k)) return num(v, 0) + " días";
  if (k === "gasto_mensual" || /^aporte_/.test(k)) return pesosSin(v);
  if (k === "fecha_nacimiento") return fechaLarga(String(v).slice(0, 10));
  if (k === "edad_objetivo") return num(v, 0) + " años";
  return String(v);
}

/* ================================================================ hojas inferiores (como la hoja de anotar de «Hogar») */
function abrirHoja(titulo, html, opt) { ui.pila.push({ t: titulo, html: html, opt: opt || {} }); pintarHoja(); }
function pintarHoja() {
  var root = $("sheet-root"), top = ui.pila[ui.pila.length - 1];
  if (!top) { root.innerHTML = ""; document.body.style.overflow = ""; return; }
  root.innerHTML = '<div class="sheet" data-act="fondo"><div class="panel' + (top.opt.info ? " info" : "") + '" role="dialog" aria-modal="true" aria-label="' + esc(top.t) + '"><div class="panel-h"><h2 style="flex:1">' + esc(top.t) + '</h2><button type="button" class="icon-btn" data-act="cerrar-hoja" aria-label="Cerrar">' + icon("close") + "</button></div>" + top.html + "</div></div>";
  document.body.style.overflow = "hidden";
  if (top.opt.alAbrir) top.opt.alAbrir();
}
function cerrarHoja(todo) { if (todo) ui.pila = []; else ui.pila.pop(); pintarHoja(); if (!ui.pila.length) render(); }
function mostrarAviso(t) {
  if (!t) return;
  var el = $("toast-root"); if (!el) return;
  el.innerHTML = '<div class="toast"><p>' + esc(t) + "</p></div>";
  clearTimeout(mostrarAviso.t); mostrarAviso.t = setTimeout(function () { el.innerHTML = ""; }, 4200);
}

/* ---------- detalles */
function detallePos(id) {
  var M = modelo(), p = null; M.pos.forEach(function (x) { if (x.id === id) p = x; });
  if (!p) return;
  var m = p.moneda === "USD" ? usd : pesos, h = '<p class="sub">' + esc(p.nombre + " · " + p.plataforma) + "</p>";
  h += '<b class="big-v num">' + (p.moneda === "USD" ? usd(p.valor) + ' <small class="q" style="font-size:15px">' + pesos(p.clp) + "</small>" : pesos(p.clp)) + '</b><p class="' + signo(p.gan) + '" style="margin:0;font-weight:700">' + (p.gan >= 0 ? "+" : "−") + m(Math.abs(p.gan)).replace(/^−/, "") + " (" + pctSigno(p.ganPct) + ")</p>";
  h += '<div>' + kv("Cantidad", num(p.cantidad, 6)) + kv("Costo promedio (con comisiones)", p.moneda === "USD" ? usdSin(p.costoProm) : "$" + num(p.costoProm, 2)) + kv("Costo total", m(p.costo)) +
    kv("Precio", (p.moneda === "USD" ? usdSin(p.precio) : "$" + num(p.precio, 2)) + " · " + fechaCorta(p.fechaPrecio)) + kv("Bloque", esc(p.bloque)) + kv("Rol", esc(p.rol)) +
    kv("Peso en " + esc(p.plataforma), pct(p.pesoPlat) + (p.techo != null ? " · techo " + pct(p.techo, 0) : "")) + (p.pesoCarril != null && p.objetivo ? kv("Peso en el carril renta", pct(p.pesoCarril) + " · objetivo " + pct(p.objetivo, 0)) : "") +
    kv("Dividendo anual por acción", p.divAnual ? (p.moneda === "USD" ? "US$" : "$") + num(p.divAnual, 4) + " · " + pct(p.rend, 2) : "sin dato") + kv("Dividendo neto esperado", pesos(p.divNetoClp) + " al año") + "</div>";
  h += '<div class="btns"><button type="button" class="btn" data-act="form" data-v="operacion" data-x="' + esc(p.plataforma + "|" + p.ticker) + '">Compra o venta</button><button type="button" class="btn sec" data-act="form" data-v="dividendo" data-x="' + esc(p.plataforma + "|" + p.ticker) + '">Dividendo</button></div>';
  h += '<div class="btns"><button type="button" class="btn quiet" data-act="precio" data-v="' + esc(p.ticker) + '">Corregir precio</button><button type="button" class="btn quiet" data-act="editar-act" data-v="' + esc(p.id) + '">Editar activo</button></div>';
  var divs = S.mov.filter(function (x) { return x.tipo === "Dividendo" && x.plataforma === p.plataforma && x.activo === p.ticker; });
  var todos = p.movs.concat(divs).sort(ordenMov);
  h += '<div><p class="sec-l" style="margin:6px 0 8px">Movimientos</p>' + (todos.length ? todos.slice(0, 40).map(movHtml).join("") : '<p class="note">Sin movimientos.</p>') + "</div>";
  abrirHoja(p.ticker, h);
}
function detalleCta(nombre) {
  var M = modelo(), c = null; M.ctas.forEach(function (x) { if (x.cuenta === nombre) c = x; });
  if (!c) return;
  var h = '<p class="sub">' + esc(c.plataforma + " · " + (c.c.instrumento || "") + (c.c.regimen ? " · " + c.c.regimen : "")) + "</p>";
  h += '<b class="big-v num">' + (c.sinSaldo ? "Sin saldo" : monto(c.valor * signoCta(c.c), c.moneda) + (c.moneda !== "CLP" ? ' <small class="q" style="font-size:15px">' + pesos(c.clp) + "</small>" : "")) + "</b>";
  h += "<div>" + kv("Último saldo informado", c.saldo ? monto(c.saldo.valor, c.moneda) + " · " + fechaCorta(c.saldo.fecha) : "—") + (c.tipo === "inmueble" || c.tipo === "deuda" ? "" : kv("Movimientos posteriores", monto(c.post, c.moneda))) +
    (c.aportes != null ? kv("Aportes netos (histórico)", pesos(c.aportes)) + kv("Plusvalía estimada", '<span class="' + signo(c.plusvalia) + '">' + pesos(c.plusvalia) + "</span>") : "") +
    kv("Bloque", esc(c.bloque)) + (c.c.meta_uf ? kv("Meta", num(c.c.meta_uf, 0) + " UF · " + pct(c.clp / (n(c.c.meta_uf) * M.uf))) : "") + "</div>";
  if (c.c.nota) h += '<p class="note">' + esc(c.c.nota) + "</p>";
  if (c.viejo) h += '<p class="note" style="color:var(--crit)">' + (c.sinSaldo ? "Todavía no tiene saldo: anota su valor de hoy." : "El saldo tiene más de " + par("dias_saldo_viejo", 40) + " días. Actualízalo para que el valor sea confiable.") + "</p>";
  h += '<div class="btns"><button type="button" class="btn" data-act="form" data-v="saldos" data-x="' + esc(c.cuenta) + '">Actualizar saldo</button>' + (c.tipo === "caja" ? '<button type="button" class="btn sec" data-act="form" data-v="flujo" data-x="' + esc(c.plataforma) + '">Depósito o retiro</button>' : c.plataforma === "Fintual" ? '<button type="button" class="btn sec" data-act="form" data-v="aporte">Aporte</button>' : "") + "</div>";
  if (c.saldos.length > 2) {
    var ss = c.saldos.slice(-24);
    h += '<div><p class="sec-l" style="margin:6px 0 0">Saldos informados</p>' + lineas({ id: "cta-" + c.cuenta, label: "Saldos de " + c.cuenta, series: [{ v: ss.map(function (s) { return n(s.valor); }), color: "var(--accent)" }], ticks: ss.map(function (s, i) { return i % Math.ceil(ss.length / 5) === 0 ? mesCorto(s.fecha) : ""; }), fmt: function (v) { return pref.ocultar ? "" : c.moneda === "CLP" ? millones(v) : num(v, 0); }, detail: function (i) { return "<b>" + fechaLarga(ss[i].fecha) + "</b>: " + monto(ss[i].valor, c.moneda); } }) + "</div>";
  }
  h += '<div><p class="sec-l" style="margin:6px 0 8px">Movimientos</p>' + (c.movs.length ? c.movs.slice().sort(ordenMov).slice(0, 40).map(movHtml).join("") : '<p class="note">Sin movimientos.</p>') + "</div>";
  h += '<button type="button" class="btn quiet block" data-act="editar-cta" data-v="' + esc(c.cuenta) + '">Editar cuenta</button>';
  abrirHoja(c.cuenta, h);
}
function detalleMov(id) {
  var m = S.mov.filter(function (x) { return x.id === id; })[0]; if (!m) return;
  var h = '<p class="sub">' + esc(fechaLarga(m.fecha) + " · " + m.plataforma) + "</p><div>" +
    kv("Cuenta", esc(m.cuenta || "—")) + kv("Activo", esc(m.activo || "—")) + (m.cantidad !== "" ? kv("Cantidad", num(m.cantidad, 8)) : "") + (m.precio !== "" ? kv("Precio", num(m.precio, 4)) : "") +
    (n(m.comision) || n(m.iva) ? kv("Comisión + IVA", num(n(m.comision) + n(m.iva), 2)) : "") + (n(m.retencion) ? kv("Retención", num(m.retencion, 2)) : "") +
    kv("Monto", monto(m.monto, m.moneda)) + (m.moneda === "USD" && !vacio(m.monto_clp) ? kv("En pesos", pesos(m.monto_clp)) : "") + (m.nota ? kv("Nota", esc(m.nota)) : "") + "</div>" +
    '<button type="button" class="btn block" data-act="editar-mov" data-v="' + esc(id) + '">Editar</button>';
  abrirHoja(m.tipo, h);
}

/* ---------- formularios */
function campo(id, et, valor, opt) {
  opt = opt || {};
  return '<div class="field"><label for="' + id + '">' + et + '</label><input class="input" id="' + id + '" type="' + (opt.tipo || "text") + '"' + (opt.im ? ' inputmode="' + opt.im + '"' : "") + ' value="' + esc(valor == null ? "" : valor) + '"' + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : "") + (opt.lista ? ' list="' + opt.lista + '"' : "") + ' autocomplete="off"></div>';
}
function selector(id, et, opciones, valor) {
  return '<div class="field"><label for="' + id + '">' + et + '</label><select class="input" id="' + id + '">' + opciones.map(function (o) { var v = typeof o === "string" ? o : o[0], t = typeof o === "string" ? o : o[1]; return '<option value="' + esc(v) + '"' + (String(v) === String(valor) ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select></div>";
}
function val(id) { var e = $(id); return e ? e.value : ""; }
function nuevoMov(o) {
  var b = { id: uid("a"), fecha: "", plataforma: "", cuenta: "", activo: "", tipo: "", cantidad: "", precio: "", comision: "", iva: "", retencion: "", moneda: "CLP", monto: "", tc: "", monto_clp: "", nota: "", actualizado: "" };
  return Object.assign(b, o);
}
function opcion(v, t, d, x) { return '<button type="button" class="rec" data-act="form" data-v="' + v + '"' + (x ? ' data-x="' + esc(x) + '"' : "") + '><span class="grow"><span class="t">' + t + '</span><span class="d">' + d + "</span></span>" + icon("right") + "</button>"; }
function menuAnotar() {
  var g = GN[ui.view] ? ui.view : null, h = "";
  var P = {
    fintual: opcion("importar", "Importar desde Claude", "Pega el bloque de texto que te preparo con los datos de Fintual.") + opcion("aporte", "Aporte a Fintual", "Reparte el depósito del mes entre objetivos y dólares.") + opcion("saldos", "Actualizar saldos de Fintual", "Valor de cada objetivo y de la caja en dólares.", "g:fintual") + opcion("operacion", "Compra o venta en Fintual Acciones", "Acciones de EE. UU. dentro de Fintual.", "Fintual Acciones|") + opcion("dividendo", "Dividendo", "Pago recibido en Fintual Acciones.", "Fintual Acciones|") + opcion("libre", "Rescate o traspaso", "Retiro de un objetivo o cambio entre objetivos.", "Fintual|Rescate"),
    racional: opcion("importar", "Importar desde Claude", "Pega el bloque de texto que te preparo con los datos de Racional.") + opcion("operacion", "Compra o venta", "Acciones y ETF en Racional.", "Racional|") + opcion("dividendo", "Dividendo", "Con la retención de EE. UU.", "Racional|") + opcion("flujo", "Depósito o compra de dólares", "Plata que entra o sale de Racional.", "Racional") + opcion("saldos", "Actualizar caja", "Dólares disponibles en Racional.", "Caja Racional"),
    zesty: opcion("sinc", "Traer desde Zesty", "Lee tu cuenta y trae lo que falte anotar.") + opcion("operacion", "Compra o venta", "Acciones y ETF en Zesty.", "Zesty|") + opcion("dividendo", "Dividendo", "Pago recibido en Zesty.", "Zesty|") + opcion("flujo", "Depósito o retiro", "Pesos que entran o salen de Zesty.", "Zesty") + opcion("saldos", "Actualizar caja", "Pesos disponibles en Zesty.", "Caja Zesty"),
    otros: opcion("importar", "Importar desde Claude", "Pega el bloque de texto que te preparo con los datos de Otros.") + opcion("saldos", "Actualizar saldos", "APV-B, Reity, Buda y el departamento.", "g:otros") + opcion("libre", "Aporte o rescate", "Plata que entra o sale de una inversión de Otros.", "Otros|Aporte") + '<button type="button" class="rec" data-act="nueva-cta" data-v="otros"><span class="grow"><span class="t">Agregar inversión</span><span class="d">Una cuenta nueva en Otros (por ejemplo, otra cripto o un depósito a plazo).</span></span>' + icon("right") + "</button>"
  };
  if (g) h += '<div><p class="sec-l" style="margin:0 0 4px">' + GN[g].n + "</p>" + P[g] + "</div>";
  h += '<div><p class="sec-l" style="margin:0 0 4px">General</p>' + opcion("cierre", "Cerrar mes", "Guarda la foto del mes para medir la rentabilidad.") + opcion("precio", "Precio manual", "Si un precio no se actualizó solo.") + opcion("libre", "Otro movimiento", "Cualquier tipo, en cualquier plataforma.") + "</div>";
  if (!g) GRUPOS.forEach(function (G) { h += '<div><p class="sec-l" style="margin:0 0 4px">' + G.n + "</p>" + P[G.k] + "</div>"; });
  abrirHoja(g ? "Anotar en " + GN[g].n : "Anotar", h);
}
function objetivosFintual() { return S.cta.filter(function (c) { return c.plataforma === "Fintual" && c.estado !== "Cerrada"; }).sort(function (a, b) { return n(a.orden) - n(b.orden); }); }
function fondoDe(cuenta) {
  var f = ""; S.mov.forEach(function (m) { if (m.cuenta === cuenta && m.tipo === "Aporte" && m.activo) f = m.activo; });
  if (!f) { var c = cuentaDe(cuenta); f = c ? String(c.instrumento || "").replace(/\s*\(.*$/, "") : ""; }
  return f;
}
function formAporte() {
  var objs = objetivosFintual(), M = modelo();
  var h = '<p class="sub">Anota cuánto fue a cada objetivo. Los vacíos no se guardan.</p>' + campo("a-fecha", "Fecha del depósito", hoyISO(), { tipo: "date" }) + '<button type="button" class="btn quiet block" data-act="copiar-aporte">Copiar el reparto del último depósito</button><button type="button" class="btn sec block" data-act="usar-plan">Usar mi plan</button>';
  objs.forEach(function (c, i) { h += campo("a-" + i, esc(c.cuenta), "", { im: "numeric", ph: "$0" }); });
  h += '<div class="two">' + campo("a-usd-clp", "Dólares: pesos pagados", "", { im: "numeric", ph: "$0" }) + campo("a-usd-tc", "Tipo de cambio", inNum(M.tc, 2), { im: "decimal" }) + "</div>" + campo("a-usd", "Dólares recibidos (Fintual Acciones)", "", { im: "decimal", ph: "US$0,00" });
  h += '<p class="total" id="a-total" style="font-weight:700;font-size:17px;margin:0">Total: $0</p><button type="button" class="btn block" data-act="guardar-aporte">Guardar aporte</button>';
  abrirHoja("Aporte a Fintual", h, { alAbrir: recalcAporte });
}
function recalcAporte() {
  var t = 0; objetivosFintual().forEach(function (c, i) { var v = pn(val("a-" + i), "clp"); if (v > 0) t += v; });
  var uc = pn(val("a-usd-clp"), "clp"), tc = pn(val("a-usd-tc"), "dec");
  if (uc > 0) { t += uc; var u = $("a-usd"); if (u && !u.dataset.tocado && tc > 0) u.value = inNum(Math.round(uc / tc * 100) / 100, 2); }
  var el = $("a-total"); if (el) el.textContent = "Total: " + pesosSin(t);
}
function usarPlan() {
  var P = planMes(mesDe(val("a-fecha") || hoyISO())), F = {}; P.L.forEach(function (l) { F[l.k] = Math.max(0, l.meta - l.hecho); });
  objetivosFintual().forEach(function (c, i) { var e = $("a-" + i), k = lineaDeCuenta(c.cuenta); if (e) e.value = k && k !== "metas" && F[k] ? inNum(F[k], 0) : ""; });
  recalcAporte(); mostrarAviso(F.metas ? "Falta que repartas " + pesosSin(F.metas) + " entre Vacaciones, Hogar y Danko." : "Listo: quedó lo que falta del plan.");
}
function copiarAporte() {
  var ap = S.mov.filter(function (m) { return m.plataforma === "Fintual" && m.tipo === "Aporte"; }).sort(ordenMov);
  if (!ap.length) return mostrarAviso("No hay aportes anteriores para copiar.");
  var f = ap[0].fecha;
  objetivosFintual().forEach(function (c, i) { var s = 0; ap.forEach(function (m) { if (m.fecha === f && m.cuenta === c.cuenta) s += n(m.monto); }); var e = $("a-" + i); if (e) e.value = s ? inNum(s, 0) : ""; });
  var um = S.mov.filter(function (m) { return m.tipo === "Compra USD" && m.plataforma === "Fintual Acciones" && dias(f, m.fecha) >= 0 && dias(f, m.fecha) <= 7; })[0];
  if (um) { $("a-usd-clp").value = inNum(um.monto_clp, 0); $("a-usd").dataset.tocado = ""; }
  recalcAporte(); mostrarAviso("Copiado el reparto del " + fechaCorta(f) + ". Ajusta lo que cambie.");
}
function guardarAporte() {
  var f = val("a-fecha"), k = 0;
  if (!f) return mostrarAviso("Falta la fecha.");
  var dup = []; objetivosFintual().forEach(function (c, i) { var v = pn(val("a-" + i), "clp"); if (v > 0 && yaAnotado(nuevoMov({ fecha: f, plataforma: "Fintual", cuenta: c.cuenta, tipo: "Aporte", moneda: "CLP", monto: v }))) dup.push(c.cuenta); });
  if (dup.length && ui.dupAp !== f + dup.join()) { ui.dupAp = f + dup.join(); return mostrarAviso("Ojo: ya hay un aporte igual cerca del " + fechaCorta(f) + " en " + dup.join(", ") + ". Si es otro aporte, toca Guardar de nuevo."); }
  ui.dupAp = null;
  objetivosFintual().forEach(function (c, i) { var v = pn(val("a-" + i), "clp"); if (!(v > 0)) return; S.mov.push(nuevoMov({ fecha: f, plataforma: "Fintual", cuenta: c.cuenta, activo: fondoDe(c.cuenta), tipo: "Aporte", moneda: "CLP", monto: v, monto_clp: v })); k++; });
  var uc = pn(val("a-usd-clp"), "clp"), u = pn(val("a-usd"), "dec"), tc = pn(val("a-usd-tc"), "dec");
  if (uc > 0) {
    if (!(u > 0)) u = tc > 0 ? Math.round(uc / tc * 100) / 100 : 0;
    if (!(u > 0)) return mostrarAviso("Indica los dólares recibidos o el tipo de cambio.");
    S.mov.push(nuevoMov({ fecha: f, plataforma: "Fintual Acciones", cuenta: "Caja Fintual Acciones", activo: "USD", tipo: "Compra USD", moneda: "USD", monto: u, tc: Math.round(uc / u * 100) / 100, monto_clp: uc })); k++;
  }
  if (!k) return mostrarAviso("Anota al menos un monto.");
  cerrarHoja(true); guardar("Aporte guardado: " + k + plural(k, " movimiento.", " movimientos."));
}
function formOperacion(pre) {
  var p = (pre || "").split("|"), plat = p[0] || (ui.view === "racional" ? "Racional" : ui.view === "fintual" ? "Fintual Acciones" : "Zesty"), tk = p[1] || "";
  var h = '<div class="seg"><button type="button" aria-pressed="true" data-act="op-tipo" data-v="Compra" id="op-compra">Compra</button><button type="button" aria-pressed="false" data-act="op-tipo" data-v="Venta" id="op-venta">Venta</button></div>' +
    selector("o-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) + campo("o-tk", "Ticker", tk, { ph: "CMPC", lista: "o-lista" }) + '<datalist id="o-lista"></datalist>' +
    '<div class="two">' + campo("o-cant", "Cantidad", "", { im: "decimal" }) + campo("o-precio", "Precio unitario", "", { im: "decimal" }) + "</div>" +
    '<div class="two">' + campo("o-com", "Comisión", "", { im: "decimal", ph: "0" }) + campo("o-iva", "IVA", "", { im: "decimal", ph: "0" }) + "</div>" +
    campo("o-fecha", "Fecha", hoyISO(), { tipo: "date" }) + '<div id="o-nuevo" class="stack"></div>' + campo("o-nota", "Nota (opcional)", "") +
    '<p id="o-total" style="font-weight:700;font-size:17px;margin:0">Total: —</p><button type="button" class="btn block" data-act="guardar-op">Guardar</button>';
  abrirHoja("Compra o venta", h, { alAbrir: function () { $("o-plat").dataset.tipo = "Compra"; listaTickers(); recalcOp(); } });
}
function listaTickers() { var plat = val("o-plat"), dl = $("o-lista"); if (dl) dl.innerHTML = S.act.filter(function (a) { return a.plataforma === plat; }).map(function (a) { return '<option value="' + esc(a.ticker) + '">' + esc(a.nombre || "") + "</option>"; }).join(""); }
function recalcOp() {
  var plat = val("o-plat"), tk = val("o-tk").trim().toUpperCase(), a = activoDe(plat, tk), usdP = plat !== "Zesty", nuevo = $("o-nuevo");
  if (nuevo) {
    if (tk && !a && !nuevo.dataset.tk) {
      nuevo.dataset.tk = tk;
      nuevo.innerHTML = '<div class="banner">' + icon("info") + "<div><b>" + esc(tk) + " es nuevo en " + esc(plat) + ".</b> Completa sus datos.</div></div>" + campo("o-nombre", "Nombre", "") +
        selector("o-bloque", "Bloque", FIN.map(function (b) { return b.k; }), plat === "Zesty" ? "Carril renta" : "Núcleo Racional") +
        selector("o-rol", "Rol", ["Carril renta", "Núcleo", "Núcleo dividendos", "Carril FIRE", "Bolsillo especulativo"], plat === "Zesty" ? "Carril renta" : "Núcleo") + campo("o-sim", "Símbolo en Yahoo Finance", plat === "Zesty" ? tk + ".SN" : tk);
    } else if ((a || !tk) && nuevo.dataset.tk) { nuevo.innerHTML = ""; nuevo.dataset.tk = ""; }
  }
  var q = pn(val("o-cant"), "dec"), pr = pn(val("o-precio"), usdP ? "dec" : "clp"), c = pn(val("o-com"), "dec") || 0, i = pn(val("o-iva"), "dec") || 0, venta = $("o-plat").dataset.tipo === "Venta";
  var t = q > 0 && pr > 0 ? q * pr + (venta ? -1 : 1) * (c + i) : NaN, el = $("o-total");
  if (el) el.textContent = isNaN(t) ? "Total: —" : (venta ? "Recibes: " : "Total a pagar: ") + (usdP ? usdSin(t) : pesosSin(t));
}
function guardarOp() {
  var plat = val("o-plat"), tk = val("o-tk").trim().toUpperCase(), usdP = plat !== "Zesty", venta = $("o-plat").dataset.tipo === "Venta";
  var q = pn(val("o-cant"), "dec"), pr = pn(val("o-precio"), usdP ? "dec" : "clp"), c = pn(val("o-com"), "dec") || 0, i = pn(val("o-iva"), "dec") || 0, f = val("o-fecha");
  if (!tk || !(q > 0) || !(pr > 0) || !f) return mostrarAviso("Completa ticker, cantidad, precio y fecha.");
  if (!activoDe(plat, tk)) {
    S.act.push({ id: plat + ":" + tk, ticker: tk, nombre: val("o-nombre") || tk, plataforma: plat, clase: usdP ? "Renta variable EE. UU." : "Renta variable Chile", moneda: usdP ? "USD" : "CLP",
      regimen: usdP ? "Extranjero (Global Complementario)" : "Art. 107 (presencia bursátil)", rol: val("o-rol") || "", bloque: val("o-bloque") || (usdP ? "Núcleo Racional" : "Carril renta"), estado: "Vigente", techo: "", objetivo: "", nota: "", actualizado: "" });
    if (!precioDe(tk)) S.pre.push({ ticker: tk, simbolo: val("o-sim") || (usdP ? tk : tk + ".SN"), nombre: val("o-nombre") || tk, moneda: usdP ? "USD" : "CLP", precio: pr, fecha: f, fuente: "Precio de compra", div_anual: "", base_div: "", actualizado: "" });
  }
  var t = q * pr + (venta ? -1 : 1) * (c + i), tc = tcVigente();
  S.mov.push(nuevoMov({ fecha: f, plataforma: plat, cuenta: CAJA[plat], activo: tk, tipo: venta ? "Venta" : "Compra", cantidad: q, precio: pr, comision: c, iva: i, moneda: usdP ? "USD" : "CLP", monto: Math.round(t * 100) / 100, monto_clp: usdP ? Math.round(t * tc) : Math.round(t), nota: val("o-nota") }));
  cerrarHoja(true); guardar((venta ? "Venta" : "Compra") + " de " + tk + " guardada.");
}

/* ---------- importar texto (bloques que prepara Claude): solo agrega; nunca borra ni cambia lo ya anotado */
var IMP = {
  ZESTY: { n: "Zesty", plat: "Zesty", mon: "CLP" },
  RACIONAL: { n: "Racional", plat: "Racional", mon: "USD" },
  FINTUAL: { n: "Fintual", plat: "Fintual Acciones", mon: "USD", ctas: true },
  OTROS: { n: "Otros", ctas: true }
};
function formImportar() {
  ui.imp = null;
  var h = '<p class="sub">Pega el bloque que te prepara Claude (empieza con ZESTY|1, RACIONAL|1, FINTUAL|1 u OTROS|1). Primero ves qué hay de nuevo; nada se guarda hasta que confirmes y lo ya anotado no se toca.</p>' +
    '<div class="field"><label for="zi-txt">Texto</label><textarea class="input" id="zi-txt" rows="8" placeholder="ZESTY|1" autocomplete="off" autocapitalize="off" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace;font-size:13px"></textarea></div>' +
    '<div class="btns"><button type="button" class="btn" data-act="importar-ver">Revisar</button><button type="button" class="btn quiet" data-act="importar-pegar">Pegar</button></div><div id="zi-res" class="stack" style="margin-top:12px"></div>' +
    '<details class="fmt"><summary>Formato</summary><pre>ZESTY|1 (pesos)\nD|fecha|monto  depósito · R retiro\nV|fecha|ticker|monto  dividendo\nO|C|fecha|ticker|cantidad|precio|comisión|IVA\nS|fecha|caja\nQ|ticker|cantidad  comprobación\nAl final de cada línea puede ir |#identificador\n\nRACIONAL|1 (dólares)\nD|fecha|US$|pesos  compra de dólares · R venta\nV|fecha|ticker|neto US$|retención US$\nO|C|fecha|ticker|cantidad|precio US$|comisión\nS|fecha|caja US$\n\nFINTUAL|1\nA|fecha|objetivo|monto  aporte · R rescate\nS|fecha|objetivo|saldo\nU|fecha|US$|pesos  dólares a Fintual Acciones\nV y O como en Racional\n\nOTROS|1\nS|fecha|cuenta|saldo (en su moneda)\nA|fecha|cuenta|monto · R rescate</pre></details>';
  abrirHoja("Importar desde Claude", h);
}
function numZ(t) { var v = parseFloat(String(t == null ? "" : t).replace(/\s/g, "").replace(",", ".")); return isFinite(v) ? v : NaN; }
function ctaPorNombre(t) { t = String(t || "").trim().toLowerCase(); for (var i = 0; i < S.cta.length; i++) if (S.cta[i].cuenta.toLowerCase() === t) return S.cta[i]; return null; }
function leerImport(txt) {
  var L = String(txt || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean), r = { movs: [], saldos: [], errores: [], fuente: null };
  var hd = L.length ? /^([A-Z]+)\|1$/i.exec(L[0]) : null, C = hd ? IMP[hd[1].toUpperCase()] : null;
  if (!C) { r.errores.push("La primera línea debe ser ZESTY|1, RACIONAL|1, FINTUAL|1 u OTROS|1."); return r; }
  r.fuente = C;
  var F = /^\d{4}-\d{2}-\d{2}$/, nota = "Importado (" + C.n + ")";
  r.pos = {};
  L.slice(1).forEach(function (l, i) {
    var p = l.split("|").map(function (x) { return x.trim(); }), idx = null;
    if (/^#[\w.:-]{6,}$/.test(p[p.length - 1])) idx = "zs-" + p.pop().slice(1);
    var k = p[0].toUpperCase(), n0 = r.movs.length;
    if (k === "Q" && C.plat) { var qq = numZ(p[2]); if (!p[1] || !(qq >= 0)) return r.errores.push("Línea " + (i + 2) + " no se entiende: " + l); r.pos[p[1].toUpperCase()] = qq; return; }
    unaLinea(p, k, l, i);
    if (idx && r.movs.length > n0) r.movs[r.movs.length - 1].id = idx;
  });
  return r;
  function unaLinea(p, k, l, i) {
    var bad = "Línea " + (i + 2) + " no se entiende: " + l, f = p[1];
    var usd = C.mon === "USD";
    if (k === "O") {
      f = p[2]; var venta = (p[1] || "").toUpperCase() === "V", tk = (p[3] || "").toUpperCase(), q = numZ(p[4]), pr = numZ(p[5]), c = numZ(p[6] || "0"), iv = numZ(p[7] || "0");
      if (!C.plat || !/^[CV]$/i.test(p[1] || "") || !F.test(f || "") || !tk || !(q > 0) || !(pr > 0) || isNaN(c) || isNaN(iv)) return r.errores.push(bad);
      var t = q * pr + (venta ? -1 : 1) * (c + iv); t = usd ? Math.round(t * 100) / 100 : Math.round(t);
      return r.movs.push(nuevoMov({ fecha: f, plataforma: C.plat, cuenta: CAJA[C.plat], activo: tk, tipo: venta ? "Venta" : "Compra", cantidad: q, precio: pr, comision: c, iva: iv, moneda: usd ? "USD" : "CLP", monto: t, tc: usd ? tcEn(f) : "", monto_clp: usd ? Math.round(t * tcEn(f)) : t, nota: nota }));
    }
    if (!F.test(f || "")) return r.errores.push(bad);
    if (k === "V") {
      var tk2 = (p[2] || "").toUpperCase(), neto = numZ(p[3]), ret = numZ(p[4]);
      if (!C.plat || !tk2 || !(neto > 0)) return r.errores.push(bad);
      if (usd && isNaN(ret)) { var rr = par("retencion_eeuu", 0.15); ret = Math.round(neto / (1 - rr) * rr * 100) / 100; }
      return r.movs.push(nuevoMov({ fecha: f, plataforma: C.plat, cuenta: CAJA[C.plat], activo: tk2, tipo: "Dividendo", retencion: usd ? ret : 0, moneda: usd ? "USD" : "CLP", monto: neto, tc: usd ? tcEn(f) : "", monto_clp: usd ? Math.round(neto * tcEn(f)) : neto, nota: nota }));
    }
    if ((k === "D" || k === "R") && !C.ctas) {
      var m1 = numZ(p[2]), m2 = numZ(p[3]);
      if (!(m1 > 0)) return r.errores.push(bad);
      if (!usd) return r.movs.push(nuevoMov({ fecha: f, plataforma: C.plat, cuenta: CAJA[C.plat], activo: "CLP", tipo: k === "D" ? "Depósito" : "Retiro", moneda: "CLP", monto: m1, monto_clp: m1, nota: nota }));
      if (!(m2 > 0)) m2 = Math.round(m1 * tcEn(f));
      return r.movs.push(nuevoMov({ fecha: f, plataforma: C.plat, cuenta: CAJA[C.plat], activo: "USD", tipo: k === "D" ? "Compra USD" : "Venta USD", moneda: "USD", monto: m1, tc: Math.round(m2 / m1 * 100) / 100, monto_clp: m2, nota: nota }));
    }
    if (k === "U" && C.plat) {
      var u1 = numZ(p[2]), u2 = numZ(p[3]); if (!(u1 > 0)) return r.errores.push(bad);
      if (!(u2 > 0)) u2 = Math.round(u1 * tcEn(f));
      return r.movs.push(nuevoMov({ fecha: f, plataforma: C.plat, cuenta: CAJA[C.plat], activo: "USD", tipo: "Compra USD", moneda: "USD", monto: u1, tc: Math.round(u2 / u1 * 100) / 100, monto_clp: u2, nota: nota }));
    }
    if ((k === "A" || k === "R") && C.ctas) {
      var ca = ctaPorNombre(p[2]), am = numZ(p[3]);
      if (!ca) return r.errores.push("Línea " + (i + 2) + ": no encuentro la cuenta «" + (p[2] || "") + "».");
      if (!(am > 0)) return r.errores.push(bad);
      return r.movs.push(nuevoMov({ fecha: f, plataforma: ca.plataforma, cuenta: ca.cuenta, activo: ca.plataforma === "Fintual" ? fondoDe(ca.cuenta) : "", tipo: k === "A" ? "Aporte" : "Rescate", moneda: ca.moneda || "CLP", monto: am, monto_clp: (ca.moneda || "CLP") === "CLP" ? am : "", nota: nota }));
    }
    if (k === "S") {
      var cs = p.length >= 4 ? ctaPorNombre(p[2]) : (C.plat ? cuentaDe(CAJA[C.plat]) : null), sv = numZ(p.length >= 4 ? p[3] : p[2]);
      if (!cs) return r.errores.push(p.length >= 4 ? "Línea " + (i + 2) + ": no encuentro la cuenta «" + p[2] + "»." : bad);
      if (isNaN(sv)) return r.errores.push(bad);
      return r.saldos.push({ id: cs.cuenta + "|" + f, fecha: f, cuenta: cs.cuenta, valor: Math.abs(sv) * (cs.tipo === "deuda" || sv >= 0 ? 1 : -1), moneda: cs.moneda || "CLP", nota: nota, actualizado: "" });
    }
    r.errores.push(bad);
  }
}
function yaAnotado(m, usados) {
  var idZ = /^zs-/.test(m.id), orden = m.tipo === "Compra" || m.tipo === "Venta", porCta = !orden && m.tipo !== "Dividendo", tol = m.moneda === "USD" ? 0.02 : 1;
  if (idZ && S.mov.some(function (x) { return x.id === m.id; })) return true;
  return S.mov.some(function (x) {
    if (idZ && /^zs-/.test(x.id)) return false;
    if (usados && usados[x.id]) return false;
    var ok = igual(x); if (ok && usados) usados[x.id] = 1; return ok;
  });
  function igual(x) {
    if (x.plataforma !== m.plataforma || x.tipo !== m.tipo) return false;
    if (porCta ? x.cuenta !== m.cuenta : String(x.activo || "") !== String(m.activo || "")) return false;
    if (Math.abs(dias(x.fecha, m.fecha)) > (m.tipo === "Depósito" || m.tipo === "Retiro" ? 5 : 3)) return false;
    return orden ? Math.abs(n(x.cantidad) - n(m.cantidad)) < 1e-6 : Math.abs(n(x.monto) - n(m.monto)) <= tol;
  }
}
/* ¿Lo que muestra Zesty calza con la app después de importar? */
function verificarPos(r, nuevos) {
  var ks = Object.keys(r.pos || {}); if (!ks.length) return "";
  var q = {}, dif = []; S.act.forEach(function (a) { if (a.plataforma === r.fuente.plat) q[a.ticker] = cantidadEn(a.plataforma, a.ticker, "9999-12-31").q; });
  nuevos.forEach(function (m) { if (m.tipo === "Compra" || m.tipo === "Venta") q[m.activo] = (q[m.activo] || 0) + (m.tipo === "Venta" ? -1 : 1) * n(m.cantidad); });
  Object.keys(q).concat(ks).filter(function (k, i, a) { return a.indexOf(k) === i; }).forEach(function (k) { if (Math.abs((q[k] || 0) - (r.pos[k] || 0)) > 1e-6) dif.push(k + ": " + num(q[k] || 0, 4) + " aquí y " + num(r.pos[k] || 0, 4) + " en " + r.fuente.n); });
  var h = dif.length ? '<div class="banner warnb">' + icon("info") + "<div><b>Hay posiciones que no calzan.</b> " + esc(dif.join("; ")) + ". Lee Zesty de nuevo con una fecha más antigua o corrige el movimiento.</div></div>" : '<p class="note up" style="margin:0"><b>✓ Tus ' + ks.length + " posiciones calzan con " + esc(r.fuente.n) + ".</b></p>";
  var s = (r.saldos0 || r.saldos).filter(function (x) { return x.cuenta === CAJA[r.fuente.plat]; })[0], c = cuentaDe(CAJA[r.fuente.plat]);
  if (s && c) { var calc = (valorCuentaEn(c, "9999-12-31") || 0) + sum(nuevos, function (m) { return (EF_CAJA[m.tipo] || 0) * n(m.monto); }), d = s.valor - calc;
    h += '<p class="note' + (Math.abs(d) <= 2 ? " up" : "") + '" style="margin:0">' + (Math.abs(d) <= 2 ? "<b>✓ La caja también calza.</b>" : "La caja difiere en " + pesosSin(d) + ": se ajusta al saldo que muestra " + esc(r.fuente.n) + ".") + "</p>"; }
  return h;
}
function lineaImp(m) {
  var quien = ["Compra", "Venta", "Dividendo"].indexOf(m.tipo) >= 0 ? m.activo : m.cuenta;
  return '<div class="imp-l"><span class="grow"><b>' + esc(m.tipo) + " · " + esc(quien) + '</b><span class="q">' + esc(fechaCorta(m.fecha)) + (m.cantidad !== "" ? " · " + num(m.cantidad, 4) + " × " + (m.moneda === "USD" ? usdSin(m.precio) : pesosSin(m.precio)) : "") + '</span></span><b class="num">' + (m.moneda === "USD" ? usdSin(m.monto) : m.moneda === "UF" ? num(m.monto, 2) + " UF" : pesosSin(m.monto)) + "</b></div>";
}
function verImportacion() {
  var r = leerImport(val("zi-txt")), el = $("zi-res"); if (!el) return;
  var nuevos = [], ya = 0, usados = {};
  r.movs.forEach(function (m) { if (yaAnotado(m, usados)) ya++; else nuevos.push(m); });
  r.saldos0 = r.saldos; r.saldos = r.saldos.filter(function (x) { return !S.sal.some(function (s) { return s.id === x.id && Math.abs(n(s.valor) - n(x.valor)) < 0.005; }); });
  ui.imp = { movs: nuevos, saldos: r.saldos, fuente: r.fuente };
  var h = r.fuente ? verificarPos(r, nuevos) : "";
  if (r.errores.length) h += '<div class="banner">' + icon("info") + "<div>" + r.errores.map(esc).join("<br>") + (nuevos.length || r.saldos.length ? "<br>Las demás líneas sí se pueden importar." : "") + "</div></div>";
  if (!nuevos.length && !r.saldos.length && !r.errores.length) h += '<p class="note">No hay nada nuevo: ' + (ya === 1 ? "el movimiento ya estaba anotado." : "los " + ya + " movimientos ya estaban anotados.") + "</p>";
  if (nuevos.length) h += '<p class="sec-l" style="margin:0">Nuevos (' + nuevos.length + ")</p>" + nuevos.map(lineaImp).join("");
  if (ya && (nuevos.length || r.saldos.length)) h += '<p class="note" style="margin:0">' + ya + plural(ya, " movimiento ya estaba anotado y se omite.", " movimientos ya estaban anotados y se omiten.") + "</p>";
  if (r.saldos.length) h += '<p class="sec-l" style="margin:0">Saldos (' + r.saldos.length + ")</p>" + r.saldos.map(function (x) { var rem = S.sal.some(function (s) { return s.id === x.id; }); return '<div class="imp-l"><span class="grow"><b>' + esc(x.cuenta) + '</b><span class="q">' + esc(fechaCorta(x.fecha)) + (rem ? " · reemplaza el saldo de ese día" : "") + '</span></span><b class="num">' + (x.moneda === "USD" ? usdSin(x.valor) : x.moneda === "UF" ? num(x.valor, 2) + " UF" : pesosSin(x.valor)) + "</b></div>"; }).join("");
  if (nuevos.length || r.saldos.length) h += '<button type="button" class="btn block" data-act="importar-ok">Importar ' + (nuevos.length + r.saldos.length) + plural(nuevos.length + r.saldos.length, " registro", " registros") + "</button>";
  el.innerHTML = h;
}
function aplicarImportacion() {
  var I = ui.imp; if (!I || (!I.movs.length && !I.saldos.length)) return mostrarAviso("Primero toca Revisar.");
  I.movs.forEach(function (m) {
    if ((m.tipo === "Compra" || m.tipo === "Venta" || m.tipo === "Dividendo") && !activoDe(m.plataforma, m.activo)) {
      var usdA = m.moneda === "USD";
      S.act.push({ id: m.plataforma + ":" + m.activo, ticker: m.activo, nombre: m.activo, plataforma: m.plataforma, clase: usdA ? "Renta variable EE. UU." : "Renta variable Chile", moneda: usdA ? "USD" : "CLP", regimen: usdA ? "Extranjero (Global Complementario)" : "Art. 107 (presencia bursátil)", rol: "", bloque: usdA ? "Núcleo Racional" : "Carril renta", estado: "Vigente", techo: "", objetivo: "", nota: "Creado al importar; completa nombre y rol en Ajustes", actualizado: "" });
      if (!precioDe(m.activo) && m.precio !== "") S.pre.push({ ticker: m.activo, simbolo: usdA ? m.activo : m.activo + ".SN", nombre: m.activo, moneda: usdA ? "USD" : "CLP", precio: m.precio, fecha: m.fecha, fuente: "Precio de compra", div_anual: "", base_div: "", actualizado: "" });
    }
    S.mov.push(m);
  });
  actualizarDivs();
  I.saldos.forEach(function (x) { var j = -1; S.sal.forEach(function (s, q) { if (s.id === x.id) j = q; }); if (j >= 0) S.sal[j] = x; else S.sal.push(x); });
  var k = I.movs.length, ks = I.saldos.length; ui.imp = null;
  cerrarHoja(true); guardar("Importado de " + (I.fuente ? I.fuente.n : "texto") + ": " + [k ? k + plural(k, " movimiento", " movimientos") : "", ks ? ks + plural(ks, " saldo", " saldos") : ""].filter(Boolean).join(" y ") + ".");
}
function pegarImport() {
  if (!navigator.clipboard || !navigator.clipboard.readText) return mostrarAviso("Mantén presionado el cuadro y elige Pegar.");
  navigator.clipboard.readText().then(function (t) { var e = $("zi-txt"); if (e) { e.value = t; verImportacion(); } }, function () { mostrarAviso("Mantén presionado el cuadro y elige Pegar."); });
}
function formDividendo(pre) {
  var p = (pre || "").split("|"), plat = p[0] || (ui.view === "racional" ? "Racional" : ui.view === "fintual" ? "Fintual Acciones" : "Zesty"), tk = p[1] || "";
  var h = selector("d-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) + campo("d-tk", "Ticker", tk, { lista: "d-lista" }) + '<datalist id="d-lista">' + S.act.filter(function (a) { return a.estado !== "Cerrada"; }).map(function (a) { return '<option value="' + esc(a.ticker) + '">'; }).join("") + "</datalist>" +
    campo("d-fecha", "Fecha de pago", hoyISO(), { tipo: "date" }) + campo("d-neto", "Monto neto recibido", "", { im: "decimal" }) + campo("d-ret", "Retención de EE. UU.", "", { im: "decimal", ph: "Se calcula sola en dólares" }) +
    '<p class="note" style="margin:0">En dólares, la retención se estima en 15% del bruto si la dejas vacía.</p><button type="button" class="btn block" data-act="guardar-div">Guardar dividendo</button>';
  abrirHoja("Dividendo", h);
}
function guardarDiv() {
  var plat = val("d-plat"), tk = val("d-tk").trim().toUpperCase(), usdP = plat !== "Zesty", f = val("d-fecha"), neto = pn(val("d-neto"), usdP ? "dec" : "clp"), ret = pn(val("d-ret"), "dec");
  if (!tk || !(neto > 0) || !f) return mostrarAviso("Completa ticker, monto y fecha.");
  var r = par("retencion_eeuu", 0.15);
  if (usdP && isNaN(ret)) ret = Math.round(neto / (1 - r) * r * 100) / 100;
  if (!usdP) ret = 0;
  S.mov.push(nuevoMov({ fecha: f, plataforma: plat, cuenta: CAJA[plat], activo: tk, tipo: "Dividendo", retencion: ret, moneda: usdP ? "USD" : "CLP", monto: neto, monto_clp: usdP ? Math.round(neto * tcVigente()) : neto }));
  cerrarHoja(true); guardar("Dividendo de " + tk + " guardado.");
}
function formFlujo(pre) {
  var plat = pre || (ui.view === "racional" ? "Racional" : "Zesty"), M = modelo();
  var h = selector("fl-tipo", "Tipo", ["Depósito", "Retiro", "Compra USD", "Venta USD"], "Depósito") + selector("fl-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) + campo("fl-fecha", "Fecha", hoyISO(), { tipo: "date" }) +
    campo("fl-monto", "Monto en pesos", "", { im: "numeric" }) + '<div class="two">' + campo("fl-usd", "Dólares (si aplica)", "", { im: "decimal" }) + campo("fl-tc", "Tipo de cambio", inNum(M.tc, 2), { im: "decimal" }) + "</div>" +
    '<p class="note" style="margin:0">En Zesty, en pesos. En Racional y Fintual Acciones la caja es en dólares: anota los dólares y los pesos.</p><button type="button" class="btn block" data-act="guardar-flujo">Guardar</button>';
  abrirHoja("Depósito, retiro o dólares", h);
}
function guardarFlujo() {
  var t = val("fl-tipo"), plat = val("fl-plat"), f = val("fl-fecha"), clp = pn(val("fl-monto"), "clp"), u = pn(val("fl-usd"), "dec"), tc = pn(val("fl-tc"), "dec");
  if (!f || !(clp > 0 || u > 0)) return mostrarAviso("Completa la fecha y el monto.");
  if (plat !== "Zesty") {
    if (!(u > 0)) u = clp > 0 && tc > 0 ? Math.round(clp / tc * 100) / 100 : 0;
    if (!(clp > 0)) clp = Math.round(u * (tc || tcVigente()));
    if (t === "Depósito") t = "Compra USD"; if (t === "Retiro") t = "Venta USD";
    S.mov.push(nuevoMov({ fecha: f, plataforma: plat, cuenta: CAJA[plat], activo: "USD", tipo: t, moneda: "USD", monto: u, tc: u ? Math.round(clp / u * 100) / 100 : "", monto_clp: clp }));
  } else {
    if (t === "Compra USD" || t === "Venta USD") return mostrarAviso("En Zesty registra depósitos o retiros en pesos.");
    S.mov.push(nuevoMov({ fecha: f, plataforma: plat, cuenta: CAJA[plat], activo: "CLP", tipo: t, moneda: "CLP", monto: clp, monto_clp: clp }));
  }
  cerrarHoja(true); guardar(t + " guardado.");
}
function cuentasParaSaldo(filtro) {
  var M = modelo();
  return M.ctas.filter(function (c) { if (!c.vigente) return false; if (!filtro) return true; if (filtro.indexOf("g:") === 0) return c.g === filtro.slice(2); return c.cuenta === filtro; }).sort(function (a, b) { return n(a.c.orden) - n(b.c.orden); });
}
function formSaldos(filtro) {
  var cs = cuentasParaSaldo(filtro), sola = cs.length === 1;
  var h = '<p class="sub">Copia el valor que muestra cada plataforma hoy. Lo que dejes vacío no cambia.</p>' + campo("s-fecha", "Fecha del saldo", hoyISO(), { tipo: "date" });
  cs.forEach(function (c, i) {
    var ahora = c.sinSaldo ? "sin saldo" : "ahora " + (c.moneda === "USD" ? usdSin(c.valor) : c.moneda === "UF" ? num(c.valor, 2) + " UF" : pesosSin(c.valor)) + (c.saldo ? " · saldo del " + fechaCorta(c.saldo.fecha) : "");
    h += campo("s-" + i, esc(c.cuenta) + (c.moneda !== "CLP" ? " (" + c.moneda + ")" : "") + ' <span class="q" style="font-weight:400">' + esc(ahora) + "</span>", "", { im: c.moneda === "CLP" ? "numeric" : "decimal", ph: c.moneda === "USD" ? "US$" : c.moneda === "UF" ? "UF" : "$" });
  });
  h += '<p class="note" style="margin:0">El saldo vale al cierre del día: los movimientos de esa misma fecha se consideran incluidos.' + (cs.some(function (c) { return c.tipo === "deuda"; }) ? " La deuda se anota en positivo." : "") + '</p><button type="button" class="btn block" data-act="guardar-saldos" data-x="' + esc(filtro || "") + '">Guardar ' + (sola ? "saldo" : "saldos") + "</button>";
  abrirHoja(sola ? "Saldo de " + cs[0].cuenta : "Actualizar saldos", h);
}
function guardarSaldos(filtro) {
  var f = val("s-fecha"), k = 0, cs = cuentasParaSaldo(filtro);
  if (!f) return mostrarAviso("Falta la fecha.");
  cs.forEach(function (c, i) {
    var raw = val("s-" + i); if (!String(raw).trim()) return;
    var v = pn(raw, c.moneda === "CLP" ? "clp" : "dec"); if (isNaN(v)) return;
    var id = c.cuenta + "|" + f, x = { id: id, fecha: f, cuenta: c.cuenta, valor: Math.abs(v) * (c.tipo === "deuda" ? 1 : v < 0 ? -1 : 1), moneda: c.moneda, nota: "Desde la app", actualizado: "" }, j = -1;
    S.sal.forEach(function (s, q) { if (s.id === id) j = q; });
    if (j >= 0) S.sal[j] = x; else S.sal.push(x);
    k++;
  });
  if (!k) return mostrarAviso("No anotaste ningún saldo.");
  cerrarHoja(true); guardar(k + plural(k, " saldo actualizado.", " saldos actualizados."));
}
function formPrecio(tk) {
  var p = precioDe(tk) || { ticker: "", precio: "", moneda: "CLP", div_anual: "", simbolo: "" };
  var h = (tk ? "" : campo("pr-tk", "Ticker", "", { lista: "pr-lista" }) + '<datalist id="pr-lista">' + S.pre.map(function (x) { return '<option value="' + esc(x.ticker) + '">'; }).join("") + "</datalist>") +
    campo("pr-precio", "Precio (" + (p.moneda === "USD" ? "US$" : "$") + ")", inNum(p.precio, 4), { im: "decimal" }) + campo("pr-fecha", "Fecha", hoyISO(), { tipo: "date" }) +
    campo("pr-div", "Dividendo anual por acción", inNum(p.div_anual, 4), { im: "decimal" }) + campo("pr-sim", "Símbolo en Yahoo Finance", p.simbolo || "") +
    '<label class="chk"><input type="checkbox" id="pr-fijo"' + (String(p.fuente).toLowerCase() === "fijo" ? " checked" : "") + "> Mantener fijo (no actualizar solo)</label>" +
    '<button type="button" class="btn block" data-act="guardar-precio" data-x="' + esc(tk || "") + '">Guardar precio</button>';
  abrirHoja(tk ? "Precio de " + tk : "Precio manual", h);
}
function guardarPrecio(tk) {
  tk = tk || val("pr-tk").trim().toUpperCase();
  var p = precioDe(tk), dec = (p && p.moneda === "USD") || tk === "USDCLP" || tk === "UF", v = pn(val("pr-precio"), dec ? "dec" : "clp");
  if (!tk || !(v > 0)) return mostrarAviso("Completa el ticker y el precio.");
  var d = pn(val("pr-div"), "dec");
  var x = Object.assign({}, p || { ticker: tk, simbolo: "", nombre: tk, moneda: "CLP", base_div: "" }, { precio: v, fecha: val("pr-fecha") || hoyISO(), fuente: $("pr-fijo").checked ? "fijo" : "Manual", div_anual: isNaN(d) ? "" : d, simbolo: val("pr-sim").trim(), actualizado: "" });
  if (p) S.pre[S.pre.indexOf(p)] = x; else S.pre.push(x);
  cerrarHoja(true); guardar("Precio de " + tk + " guardado.");
}
function formCierre() {
  var M = modelo(), hoy = M.hoy, sug = aFecha(hoy).getDate() <= 7 ? finMes(sumarMeses(mesDe(hoy), -1)) : hoy, ult = null;
  S.cie.forEach(function (c) { if (!ult || c.fecha > ult.fecha) ult = c; });
  var fl = flujosBloque(ult ? ult.fecha : "0000", hoy, M.tc);
  var h = '<p class="sub">Guarda la foto de hoy en la hoja Cierres. Hazlo el primer día hábil del mes, después de actualizar saldos y antes de los aportes nuevos.</p>' + campo("ci-fecha", "Fecha del cierre", sug, { tipo: "date" });
  h += "<div>" + BLOQUES.map(function (b) { return kv(b.k, pesos(M.bloques[b.k]) + ' <small class="q">flujo ' + pesosSin(fl.porBloque[b.k]) + "</small>"); }).join("") + kv("Inversiones", pesos(M.total), "tot") + kv("Flujo externo desde " + (ult ? fechaCorta(ult.fecha) : "el inicio"), pesos(fl.total)) + kv("Dividendos del período", pesos(fl.dividendos)) + "</div>";
  if (M.pend.some(function (x) { return x.k === "saldo" || x.k === "caja"; })) h += '<p class="note" style="color:var(--warn)">Hay saldos desactualizados: el cierre quedará con esos valores.</p>';
  if (sug < hoy) h += '<p class="note" style="margin:0">Si cierras una fecha pasada, la app descuenta lo que anotaste después (por ejemplo, el aporte de diciembre) para que no cuente en el mes cerrado.</p>';
  h += '<button type="button" class="btn block" data-act="guardar-cierre">Guardar cierre</button>';
  abrirHoja("Cerrar mes", h);
}
function guardarCierre() {
  var M = modelo(), f = val("ci-fecha");
  if (!f) return mostrarAviso("Falta la fecha.");
  var prev = null; S.cie.forEach(function (c) { if (c.fecha < f && (!prev || c.fecha > prev.fecha)) prev = c; });
  /* Si el cierre es de una fecha pasada (ej. 30 nov cerrado el 3 dic), se descuentan los aportes, rescates y dividendos
     anotados después de esa fecha: así no se cuentan en el mes cerrado ni dos veces en el siguiente. */
  var hasta = f < M.hoy ? f : M.hoy, fl = flujosBloque(prev ? prev.fecha : "0000", hasta, M.tc);
  var dB = f < M.hoy ? flujosBloque(f, M.hoy, M.tc) : null, dG = f < M.hoy ? flujosGrupo(f, M.hoy, M.tc) : null;
  var x = { fecha: f, tipo: "Mensual", tc: M.tc, uf: M.uf, depto_uf: Math.round(M.inmob / M.uf), dividendos: Math.round(fl.dividendos), nota: "Desde la app, con valores del " + fechaCorta(M.hoy) + (dG && (dG.total || dG.dvTotal) ? ", sin los movimientos posteriores al " + fechaCorta(f) : ""), actualizado: "" };
  BLOQUES.forEach(function (b) { x[b.c] = Math.round((M.bloques[b.k] || 0) - (dB && !b.fuera ? dB.porBloque[b.k] || 0 : 0)); if (!b.fuera) x["f_" + b.c] = Math.round(fl.porBloque[b.k] || 0); });
  GRUPOS.forEach(function (G) { x["g_" + G.k] = Math.round(M.grupos[G.k].clp - (dG ? dG.f[G.k] + dG.dv[G.k] : 0)); });
  var j = -1; S.cie.forEach(function (c, q) { if (c.fecha === f) j = q; });
  if (j >= 0) S.cie[j] = x; else S.cie.push(x);
  cerrarHoja(true); guardar("Cierre del " + fechaLarga(f) + " guardado.");
}
function formMov(id, pre) {
  var p = (pre || "").split("|");
  var m = id ? S.mov.filter(function (x) { return x.id === id; })[0] : nuevoMov({ fecha: hoyISO(), tipo: p[1] || "Rescate", plataforma: p[0] || "Fintual" });
  if (!m) return;
  var ctas = S.cta.filter(function (c) { return !pre || grupoDe(c.plataforma) === grupoDe(m.plataforma); }).map(function (c) { return c.cuenta; });
  var h = campo("m-fecha", "Fecha", m.fecha, { tipo: "date" }) + '<div class="two">' + selector("m-tipo", "Tipo", TIPOS, m.tipo) + selector("m-plat", "Plataforma", PLATAFORMAS, m.plataforma) + "</div>" +
    selector("m-cta", "Cuenta (objetivo o caja)", [["", "—"]].concat(ctas), m.cuenta) + campo("m-act", "Activo (ticker o fondo)", m.activo) +
    '<div class="two">' + campo("m-cant", "Cantidad", inNum(m.cantidad), { im: "decimal" }) + campo("m-precio", "Precio", inNum(m.precio), { im: "decimal" }) + "</div>" +
    '<div class="two">' + campo("m-com", "Comisión", inNum(m.comision), { im: "decimal" }) + campo("m-iva", "IVA", inNum(m.iva), { im: "decimal" }) + "</div>" +
    '<div class="two">' + selector("m-mon", "Moneda", ["CLP", "USD", "UF"], m.moneda) + campo("m-monto", "Monto", inNum(m.monto), { im: "decimal" }) + "</div>" +
    '<div class="two">' + campo("m-ret", "Retención", inNum(m.retencion), { im: "decimal" }) + campo("m-tc", "Tipo de cambio", inNum(m.tc), { im: "decimal" }) + "</div>" +
    campo("m-clp", "Monto en pesos", inNum(m.monto_clp, 0), { im: "numeric" }) + campo("m-nota", "Nota", m.nota) +
    '<p class="note" style="margin:0">Montos siempre positivos; el tipo define si suma o resta. «Traspaso» y «Ajuste» llevan signo.</p>' +
    '<button type="button" class="btn block" data-act="guardar-mov" data-x="' + esc(id || "") + '">Guardar</button>' + (id ? '<button type="button" class="btn quiet block" style="color:var(--crit)" data-act="borrar-mov" data-v="' + esc(id) + '">Borrar movimiento</button>' : "");
  abrirHoja(id ? "Editar movimiento" : "Otro movimiento", h);
}
function guardarMov(id) {
  var f = val("m-fecha"), mon = val("m-mon"), modo = mon === "CLP" ? "clp" : "dec";
  var g = function (k, md) { var v = pn(val(k), md || "dec"); return isNaN(v) ? "" : v; };
  var o = { fecha: f, tipo: val("m-tipo"), plataforma: val("m-plat"), cuenta: val("m-cta"), activo: val("m-act").trim(), cantidad: g("m-cant"), precio: g("m-precio", modo), comision: g("m-com"), iva: g("m-iva"), moneda: mon, monto: g("m-monto", modo), retencion: g("m-ret"), tc: g("m-tc"), monto_clp: g("m-clp", "clp"), nota: val("m-nota") };
  if (!f || o.monto === "") return mostrarAviso("Completa al menos la fecha y el monto.");
  if (o.monto_clp === "") o.monto_clp = mon === "USD" ? Math.round(n(o.monto) * (n(o.tc) || tcVigente())) : mon === "UF" ? Math.round(n(o.monto) * ufVigente()) : o.monto;
  if (id) { var i = -1; S.mov.forEach(function (x, j) { if (x.id === id) i = j; }); if (i >= 0) S.mov[i] = Object.assign({}, S.mov[i], o); }
  else S.mov.push(nuevoMov(o));
  cerrarHoja(true); guardar("Movimiento guardado.");
}
function formCta(nombre, g) {
  var plat0 = g === "otros" ? "Otros" : g === "racional" ? "Racional" : g === "zesty" ? "Zesty" : "Fintual";
  var c = nombre ? cuentaDe(nombre) : { cuenta: "", plataforma: plat0, tipo: g === "otros" ? "manual" : "objetivo", instrumento: "", bloque: g === "otros" ? "Otros activos" : "Metas compartidas", clase: "", regimen: "", moneda: "CLP", estado: "Vigente", meta_uf: "", orden: S.cta.length + 1, nota: "" };
  if (!c) return;
  var h = (nombre ? "" : campo("e-cuenta", "Nombre (igual que en la plataforma)", "")) +
    '<div class="two">' + selector("e-plat", "Plataforma", PLATAFORMAS, c.plataforma) + selector("e-tipo", "Tipo", [["objetivo", "Objetivo o fondo"], ["caja", "Caja de corredora"], ["manual", "Saldo manual"], ["inmueble", "Propiedad"], ["deuda", "Deuda"]], c.tipo) + "</div>" +
    selector("e-bloque", "Bloque", BLOQUES.map(function (b) { return b.k; }), c.bloque) + campo("e-inst", "Fondo o instrumento", c.instrumento) + campo("e-reg", "Régimen tributario", c.regimen) +
    '<div class="two">' + selector("e-mon", "Moneda", ["CLP", "USD", "UF"], c.moneda) + selector("e-estado", "Estado", ["Vigente", "Cerrada"], c.estado) + "</div>" +
    '<div class="two">' + campo("e-meta", "Meta (UF)", inNum(c.meta_uf), { im: "decimal" }) + campo("e-orden", "Orden", c.orden, { im: "numeric" }) + "</div>" + campo("e-nota", "Nota", c.nota) +
    '<p class="note" style="margin:0">Fintual y Fintual Acciones aparecen en la pestaña Fintual; Racional y Zesty en las suyas; cualquier otra plataforma, en Otros.</p><button type="button" class="btn block" data-act="guardar-cta" data-x="' + esc(nombre || "") + '">Guardar</button>';
  abrirHoja(nombre || "Cuenta nueva", h);
}
function guardarCta(nombre) {
  var nom = nombre || val("e-cuenta").trim();
  if (!nom) return mostrarAviso("Falta el nombre.");
  if (!nombre && cuentaDe(nom)) return mostrarAviso("Ya existe una cuenta con ese nombre.");
  var meta = pn(val("e-meta"), "dec"), old = cuentaDe(nom);
  var o = { cuenta: nom, plataforma: val("e-plat"), tipo: val("e-tipo"), instrumento: val("e-inst"), bloque: val("e-bloque"), clase: old ? old.clase : "", regimen: val("e-reg"), moneda: val("e-mon"), estado: val("e-estado"), meta_uf: isNaN(meta) ? "" : meta, orden: n(val("e-orden")), nota: val("e-nota"), actualizado: "" };
  var i = S.cta.indexOf(old); if (i >= 0) S.cta[i] = o; else S.cta.push(o);
  cerrarHoja(true); guardar("Cuenta guardada.");
}
function formAct(id) {
  var a = S.act.filter(function (x) { return x.id === id; })[0]; if (!a) return;
  var h = campo("ea-nombre", "Nombre", a.nombre) + selector("ea-bloque", "Bloque", FIN.map(function (b) { return b.k; }), a.bloque) + campo("ea-rol", "Rol", a.rol, { lista: "ea-roles" }) +
    '<datalist id="ea-roles"><option value="Núcleo"><option value="Núcleo dividendos"><option value="Núcleo (a reducir)"><option value="Carril renta"><option value="Carril renta (vender)"><option value="Carril FIRE"><option value="Bolsillo especulativo"><option value="Duplicado (congelado)"></datalist>' +
    '<div class="two">' + campo("ea-techo", "Techo (% de la plataforma)", vacio(a.techo) ? "" : inNum(n(a.techo) * 100, 1), { im: "decimal", ph: "sin techo" }) + campo("ea-obj", "Objetivo en el carril (%)", vacio(a.objetivo) ? "" : inNum(n(a.objetivo) * 100, 1), { im: "decimal", ph: "—" }) + "</div>" +
    selector("ea-estado", "Estado", ["Vigente", "Cerrada"], a.estado) + campo("ea-nota", "Nota", a.nota) + '<button type="button" class="btn block" data-act="guardar-act" data-x="' + esc(id) + '">Guardar</button>';
  abrirHoja(a.ticker + " · " + a.plataforma, h);
}
function guardarAct(id) {
  var i = -1; S.act.forEach(function (x, j) { if (x.id === id) i = j; }); if (i < 0) return;
  var t = pn(val("ea-techo"), "dec"), o = pn(val("ea-obj"), "dec");
  S.act[i] = Object.assign({}, S.act[i], { nombre: val("ea-nombre"), bloque: val("ea-bloque"), rol: val("ea-rol"), techo: isNaN(t) ? "" : t / 100, objetivo: isNaN(o) ? "" : o / 100, estado: val("ea-estado"), nota: val("ea-nota"), actualizado: "" });
  cerrarHoja(true); guardar("Activo guardado.");
}
function formPar(k) {
  var p = S.par.filter(function (x) { return x.clave === k; })[0]; if (!p) return;
  var v = p.valor, ed;
  if (k === "fecha_nacimiento") ed = campo("pa-v", etiquetaPar(k), String(v).slice(0, 10), { tipo: "date" });
  else if (k === "incluir_jubilacion") ed = selector("pa-v", etiquetaPar(k), ["No", "Sí"], v);
  else ed = campo("pa-v", etiquetaPar(k) + (esPct(k) ? " (%)" : ""), esPct(k) ? inNum(n(v) * 100, 2) : inNum(v, 2), { im: "decimal" });
  abrirHoja(etiquetaPar(k), '<p class="sub">' + esc(p.nota || "") + "</p>" + ed + '<button type="button" class="btn block" data-act="guardar-par" data-x="' + esc(k) + '">Guardar</button>');
}
function guardarPar(k) {
  var i = -1; S.par.forEach(function (x, j) { if (x.clave === k) i = j; }); if (i < 0) return;
  var raw = val("pa-v"), v;
  if (k === "fecha_nacimiento" || k === "incluir_jubilacion") v = raw;
  else { v = pn(raw, "dec"); if (isNaN(v)) return mostrarAviso("Escribe un número."); if (esPct(k)) v = v / 100; }
  S.par[i] = Object.assign({}, S.par[i], { valor: v, actualizado: "" });
  cerrarHoja(true); guardar("Supuesto guardado.");
}

/* ---------- explicaciones (el ícono ⓘ de cada tarjeta, como en «Hogar») */
var INFO = {
  plan: ["Plan de ahorro", "Cuánto quieres poner cada mes y cuánto llevas. En Fintual cuentan los aportes a cada objetivo; en Zesty, las compras de CFIETFGE y de acciones chilenas, menos lo que vendas de ellas. Un aporte está hecho desde el 90% del monto, porque las cuotas se compran enteras. El bono del Estado y los dividendos no cuentan como ahorro tuyo. Los montos se cambian en Editar el plan."],
  alcanza: ["¿Alcanza?", "Ingresos menos la casa, el dividendo hipotecario y tu gasto personal. En el mes en curso usa el presupuesto, o tu gasto real si ya lo superaste; en los meses cerrados, el gasto real. El gasto, la casa y los ingresos vienen de las apps Gastos y Hogar cuando están en este mismo celular; si no, de tu plan."],
  metasplan: ["Hacia dónde van tus metas", "Proyección simple: tu saldo de hoy más los aportes que quedan del plan, sin rentabilidad. El aporte que da el bono máximo del APV-A es de 40 UTM al año (15% con tope de 6 UTM); actualiza el monto cuando cambie la UTM."],
  ahorro: ["Lo que ahorraste", "Aportes a Fintual, depósitos en Zesty y compras de dólares de cada mes, sin restar retiros. No incluye el bono del Estado, los dividendos ni los traspasos. La línea punteada es tu plan."],
  "g-fintual": ["Fintual", "Cada objetivo vale su último saldo informado más los aportes y rescates posteriores. La ganancia compara ese valor con lo aportado desde 2021 (certificado de Fintual). Fintual Acciones suma la caja en dólares y las acciones al último precio."],
  "g-racional": ["Racional", "Acciones de EE. UU. al último precio, convertidas al dólar vigente, más la caja en dólares. La ganancia no realizada es valor menos costo, con comisiones. Los dividendos esperados descuentan 15% de retención."],
  "g-zesty": ["Zesty", "Acciones y ETF chilenos al último precio de la Bolsa de Santiago, más la caja en pesos. La caja baja sola con cada compra y sube con cada dividendo o depósito."],
  "g-otros": ["Otros", "APV-B, Reity, Buda y el departamento. Su valor es el último saldo que anotes; el departamento y el crédito se anotan en UF y se convierten a la UF del día. El departamento no cuenta como inversión: suma al patrimonio, no a la rentabilidad."],
  alertas: ["Para revisar", "Avisos de estrategia, sin número rojo: techos por acción (peso dentro de su plataforma), objetivo del carril renta, posiciones marcadas para vender y bolsillo especulativo. Se resuelven con decisiones, no anotando datos."],
  "w-cmp": ["Año contra año", "Rentabilidad Dietz de cada año calendario, sin contar aportes. Hasta 2024 la planilla solo tiene el valor de Fintual, así que esos años muestran la rentabilidad de Fintual (color suave). Aportes netos y dividendos sí incluyen todas las plataformas desde 2021."],
  datos: ["Estado de tus datos", "Cuán al día está cada fuente. Verde: al día. Amarillo: hay algo por actualizar (el mismo aviso que muestra el número rojo de cada pestaña). Tócala para ir a esa pestaña."],
  actualizar: ["Por actualizar", function () { return "El número rojo de cada pestaña cuenta solo esto, y siempre aparece arriba de la pestaña con su botón. Hay cuatro casos: un precio que no se actualiza hace más de " + par("dias_precio_viejo", 3) + " días hábiles (los precios fijos no cuentan); un saldo de Fintual u Otros con más de " + par("dias_saldo_viejo", 40) + " días; la caja de una corredora sin confirmar hace más de " + par("dias_caja_vieja", 60) + " días (la app la calcula con tus movimientos, pero conviene compararla con la corredora), y el cierre del mes anterior, que se marca con un punto en el ícono de Estadísticas. Los plazos se cambian en Ajustes › Supuestos."; }],
  patrimonio: ["Patrimonio neto", "Inversiones de las cuatro plataformas más el departamento menos el crédito hipotecario. La rentabilidad del año usa Dietz modificado sobre las inversiones, sin contar aportes."],
  plataformas: ["Por plataforma", "Valor de hoy de cada pestaña. El cambio compara con el último cierre mensual e incluye aportes: no es rentabilidad. Los cierres antiguos se separaron por plataforma con los saldos de Fintual."],
  bloques: ["Dónde está tu plata", "Cada objetivo, cuenta y acción pertenece a un bloque de la estrategia (se cambia en Ajustes). Inmobiliario queda fuera de las inversiones."],
  lf: ["Libertad financiera", "El perímetro suma Núcleo Racional, Carril renta y Carril FIRE (y el APV si lo activas). El capital objetivo es (gasto mensual − arriendo neto del departamento) × 12 ÷ tasa de retiro. La proyección usa tu aporte mensual y el retorno real del escenario, en pesos de hoy. La meta intermedia es el capital para que, junto al arriendo neto, cubras una parte del gasto (por defecto 40%); cámbiala en Ajustes › Supuestos."],
  anio: ["El año en números", "Aportes netos y dividendos del año calendario. El resultado de mercado es el valor de hoy menos el del cierre de diciembre y menos los aportes."],
  "h-valor": ["Valor por período", "El valor al final de cada semana, mes o año sale de la foto más cercana: cierre mensual, foto diaria (la app guarda una al día) o los saldos de Fintual. Toca una barra para ver el detalle."],
  "h-rent": ["Rentabilidad", "Dietz modificado: (valor final − valor inicial − aportes) ÷ (valor inicial + 50% de los aportes). No la distorsionan los aportes. Solo hay rentabilidad donde hay valor al inicio y al final."],
  "h-aportes": ["Aportes netos", "Aportes menos rescates en Fintual y Otros; depósitos y compras de dólares en las corredoras. Los traspasos entre objetivos y los dividendos no son aportes."],
  "h-div": ["Dividendos", "Dividendos netos registrados, en pesos al tipo de cambio de cada pago."],
  "h-anual": ["Resumen por año", "Valor al 31 de diciembre (o hoy), aportes netos, dividendos, resultado de mercado y rentabilidad Dietz del año."],
  conexion: ["Planilla de Google", "La planilla es la única fuente de datos. Lo que registras aquí se envía al puente de Apps Script, que exige tu clave. Lo que cambies en la planilla aparece aquí al sincronizar. Sin señal, los cambios esperan en este celular."],
  precios: ["Precios", "El puente consulta cada día a las 9:00 y 19:00: Yahoo Finance para acciones y ETF y mindicador.cl para el dólar observado y la UF. Si un precio no llega, se mantiene el anterior y aparece como desactualizado."]
};
function info(k) { var i = INFO[k]; if (i) abrirHoja(i[0], '<p class="ip">' + (typeof i[1] === "function" ? i[1]() : i[1]) + "</p>", { info: true }); }


/* ---------- planilla para análisis (.xlsx hecho aquí mismo, sin librerías) */
var CRC = null;
function crc32(u) { if (!CRC) { CRC = []; for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[i] = c >>> 0; } } var x = 0xFFFFFFFF; for (var j = 0; j < u.length; j++) x = CRC[(x ^ u[j]) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; }
function zipear(files) {
  var enc = new TextEncoder(), partes = [], central = [], off = 0;
  var le = function (v, b) { var a = []; for (var i = 0; i < b; i++) a.push((v >>> (8 * i)) & 255); return a; };
  files.forEach(function (f) {
    var nm = enc.encode(f.n), dt = typeof f.d === "string" ? enc.encode(f.d) : f.d, crc = crc32(dt);
    var hdr = [].concat(le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(dt.length, 4), le(dt.length, 4), le(nm.length, 2), le(0, 2));
    partes.push(new Uint8Array(hdr), nm, dt);
    central.push(new Uint8Array([].concat(le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(dt.length, 4), le(dt.length, 4), le(nm.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4))), nm);
    off += hdr.length + nm.length + dt.length;
  });
  var tam = 0; central.forEach(function (c) { tam += c.length; });
  var fin = new Uint8Array([].concat(le(0x06054b50, 4), le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(tam, 4), le(off, 4), le(0, 2)));
  return new Blob(partes.concat(central, [fin]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
function xEsc(v) { return String(v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ""); }
function colL(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function hojaXml(filas, anchos) {
  var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
  if (anchos) x += "<cols>" + anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols>";
  x += "<sheetData>";
  filas.forEach(function (f, r) {
    x += '<row r="' + (r + 1) + '">';
    f.forEach(function (v, c) {
      if (v === "" || v == null) return;
      var ref = colL(c) + (r + 1), st = r === 0 ? ' s="1"' : "";
      if (typeof v === "number" && isFinite(v)) x += '<c r="' + ref + '"' + st + "><v>" + v + "</v></c>";
      else x += '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + xEsc(v) + "</t></is></c>";
    });
    x += "</row>";
  });
  return x + "</sheetData></worksheet>";
}
function libroXlsx(hojas) {
  var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    hojas.map(function (h, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>";
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + hojas.map(function (h, i) { return '<sheet name="' + xEsc(h.n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets></workbook>";
  var wbr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + hojas.map(function (h, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") + '<Relationship Id="rId' + (hojas.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  var st = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var files = [{ n: "[Content_Types].xml", d: ct }, { n: "_rels/.rels", d: rels }, { n: "xl/workbook.xml", d: wb }, { n: "xl/_rels/workbook.xml.rels", d: wbr }, { n: "xl/styles.xml", d: st }];
  hojas.forEach(function (h, i) { files.push({ n: "xl/worksheets/sheet" + (i + 1) + ".xml", d: hojaXml(h.f, h.w) }); });
  return zipear(files);
}
function tablaCruda(t) {
  var rows = S[t] || [], cols = [];
  rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); });
  return [cols].concat(rows.map(function (r) { return cols.map(function (k) { var v = r[k]; if (v === "" || v == null) return ""; var x = typeof v === "number" ? v : (/^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v) : String(v)); return x; }); }));
}
function r2(v) { return v == null || !isFinite(v) ? "" : Math.round(v * 100) / 100; }
function r4(v) { return v == null || !isFinite(v) ? "" : Math.round(v * 10000) / 10000; }
function exportarXlsx() {
  var M = modelo(), H = [];
  H.push({ n: "Léeme", w: [34, 60], f: [["Campo", "Valor"], ["Archivo", "Patrimonio · planilla para análisis"], ["Generado", M.hoy + " " + hm(Date.now())], ["Versión de la app", VERSION], ["Dólar usado", r2(M.tc)], ["UF usada", r2(M.uf)],
    ["Patrimonio neto (CLP)", Math.round(M.patrimonio)], ["Inversiones (CLP)", Math.round(M.total)], ["Departamento neto (CLP)", Math.round(M.inmob)],
    ["Hojas", "Resumen, Posiciones, Cuentas, Mensual, Anual y las tablas originales de la planilla (Movimientos, Saldos, Cierres, Fotos, Activos, Precios, Cuentas_def, Parametros)."],
    ["Notas", "Montos en pesos salvo que la columna diga otra moneda. Rentabilidad Dietz modificado. Fechas en formato AAAA-MM-DD."]] });
  var res = [["Concepto", "Monto CLP", "% inversiones"]];
  GRUPOS.forEach(function (G) { res.push(["Plataforma · " + G.n + (G.k === "otros" ? " (sin el departamento)" : ""), Math.round(M.grupos[G.k].fin), M.total ? r4(M.grupos[G.k].fin / M.total) : ""]); });
  res.push(["Inmobiliario · departamento neto de deuda", Math.round(M.inmob), ""], ["Patrimonio neto", Math.round(M.patrimonio), ""]);
  BLOQUES.forEach(function (b) { res.push(["Bloque · " + b.k, Math.round(M.bloques[b.k] || 0), b.fuera || !M.total ? "" : r4((M.bloques[b.k] || 0) / M.total)]); });
  res.push(["Libertad financiera · perímetro", Math.round(M.lf.perim), ""], ["Libertad financiera · capital objetivo", Math.round(M.lf.objetivo), ""], ["Libertad financiera · avance", r4(M.lf.avance), ""],
    ["Libertad financiera · meta intermedia (" + Math.round(M.lf.mp * 100) + "% del gasto)", Math.round(M.lf.objP), ""], ["Libertad financiera · avance meta intermedia", r4(M.lf.avanceP), ""],
    ["Dividendos cobrados 12 meses", Math.round(M.div.cobrados), ""], ["Dividendos esperados al año", Math.round(M.div.estimado), ""]);
  H.push({ n: "Resumen", w: [40, 18, 14], f: res });
  var pos = [["Plataforma", "Ticker", "Nombre", "Bloque", "Rol", "Moneda", "Cantidad", "Costo promedio", "Precio", "Fecha precio", "Valor (moneda)", "Valor CLP", "Costo CLP", "Ganancia CLP", "Ganancia %", "Peso en plataforma", "Dividendo anual neto CLP", "Rendimiento por dividendo"]];
  M.pos.filter(function (p) { return p.cantidad > 0; }).sort(function (a, b) { return b.clp - a.clp; }).forEach(function (p) { pos.push([p.plataforma, p.ticker, p.nombre, p.bloque, p.rol, p.moneda, r4(p.cantidad), r4(p.costoProm), r4(p.precio), p.fechaPrecio, r2(p.valor), Math.round(p.clp), Math.round(p.costoClp), Math.round(p.ganClp), r4(p.ganPct), r4(p.pesoPlat), Math.round(p.divNetoClp), r4(p.rend)]); });
  H.push({ n: "Posiciones", w: [16, 12, 30, 18, 18, 8, 12, 14, 12, 12, 14, 14, 14, 14, 11, 11, 14, 11], f: pos });
  var ct = [["Plataforma", "Cuenta", "Tipo", "Bloque", "Moneda", "Fecha último saldo", "Último saldo", "Valor hoy (moneda)", "Valor hoy CLP", "Aportes netos", "Plusvalía", "Estado"]];
  M.ctas.forEach(function (c) { ct.push([c.plataforma, c.cuenta, c.tipo, c.bloque, c.moneda, c.saldo ? c.saldo.fecha : "", c.saldo ? n(c.saldo.valor) : "", r2(c.valor), Math.round(c.clp), c.aportes == null ? "" : Math.round(c.aportes), c.plusvalia == null ? "" : Math.round(c.plusvalia), c.c.estado]); });
  H.push({ n: "Cuentas", w: [16, 28, 10, 18, 8, 12, 14, 14, 14, 14, 14, 10], f: ct });
  ["mes", "anio"].forEach(function (gr) {
    var hd = [gr === "mes" ? "Mes" : "Año", "Valor inversiones", "Aportes netos", "Dividendos", "Resultado de mercado", "Rentabilidad"].concat(GRUPOS.map(function (G) { return "Valor " + G.n; })).concat(GRUPOS.map(function (G) { return "Rentab. " + G.n; }));
    var base = historia(gr, "todo"), porG = {}; GRUPOS.forEach(function (G) { porG[G.k] = {}; historia(gr, G.k).forEach(function (r) { porG[G.k][r.p.k] = r; }); });
    var f = [hd]; base.forEach(function (r) { var fila = [r.p.k + (r.abierto ? " (en curso)" : ""), r.val == null ? "" : Math.round(r.val), Math.round(r.flujo || 0), Math.round(r.div || 0), r.res == null ? "" : Math.round(r.res), r.ret == null ? "" : r4(r.ret)];
      GRUPOS.forEach(function (G) { var x = porG[G.k][r.p.k]; fila.push(x && x.val != null ? Math.round(x.val) : ""); });
      GRUPOS.forEach(function (G) { var x = porG[G.k][r.p.k]; fila.push(x && x.ret != null ? r4(x.ret) : ""); });
      f.push(fila); });
    H.push({ n: gr === "mes" ? "Mensual" : "Anual", w: [16, 16, 14, 12, 16, 12, 14, 14, 14, 14, 11, 11, 11, 11], f: f });
  });
  [["mov", "Movimientos"], ["sal", "Saldos"], ["cie", "Cierres"], ["fot", "Fotos"], ["act", "Activos"], ["pre", "Precios"], ["cta", "Cuentas_def"], ["par", "Parametros"]].forEach(function (t) { H.push({ n: t[1], f: tablaCruda(t[0]) }); });
  var blob = libroXlsx(H), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "patrimonio-" + M.hoy + ".xlsx";
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  mostrarAviso("Planilla descargada. Súbela al proyecto «Inversiones» para que la analice.");
}
function exportar() {
  var blob = new Blob([JSON.stringify({ app: "Patrimonio", version: VERSION, fecha: new Date().toISOString(), datos: S }, null, 1)], { type: "application/json" });
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "patrimonio-respaldo-" + hoyISO() + ".json";
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ================================================================ eventos */
function irA(dest) {
  if (!dest) return;
  if (dest === "ajustes") { location.hash = "ajustes"; return; }
  var p = dest.indexOf(":"), t = dest.slice(0, p), v = dest.slice(p + 1);
  if (t === "pos") detallePos(v); else if (t === "cta") detalleCta(v);
}
var FORMS = { importar: formImportar, aporte: formAporte, operacion: formOperacion, dividendo: formDividendo, flujo: formFlujo, saldos: formSaldos, precio: function () { formPrecio(""); }, cierre: formCierre, sinc: formSinc, plan: formPlan, libre: function (x) { formMov("", x); } };
document.addEventListener("click", function (e) {
  var el = e.target.closest("[data-act]"); if (!el) return;
  var a = el.getAttribute("data-act"), v = el.getAttribute("data-v"), x = el.getAttribute("data-x");
  if (a === "fondo" && e.target !== el) return;
  switch (a) {
    case "fondo": case "cerrar-hoja": cerrarHoja(false); break;
    case "anotar": menuAnotar(); break;
    case "ojo": pref.ocultar = !pref.ocultar; guardarLocal(); invalidar(); render(); break;
    case "est-tab": ui.estTab = v; render(); window.scrollTo(0, 0); break;
    case "wy": ui.wy = v; render(); break;
    case "pm": ui.pm = sumarMeses(ui.pm || mesDe(hoyISO()), +v); render(); break;
    case "guardar-plan": guardarPlan(); break;
    case "usar-plan": usarPlan(); break;
    case "ap": window.PatTema.poner(el.getAttribute("data-k"), v); var sy = window.scrollY; render(); window.scrollTo(0, sy); break;
    case "hg": ui.hg = v; render(); break;
    case "gran": ui.gran = v; render(); break;
    case "rango": ui.rango = v; render(); break;
    case "sel": var ch = el.getAttribute("data-chart"); ui.sel[ch] = +el.getAttribute("data-i"); if (/^cta-/.test(ch) && ui.pila.length) { ui.pila.pop(); detalleCta(ch.slice(4)); } else render(); break;
    case "mm": var g = el.getAttribute("data-g"); ui.mm[g] = sumarMeses(ui.mm[g] || mesDe(hoyISO()), +v); render(); break;
    case "mf": ui.mf[el.getAttribute("data-g")] = v; render(); break;
    case "pos": detallePos(v); break;
    case "cta": detalleCta(v); break;
    case "mov": detalleMov(v); break;
    case "ir": irA(v); break;
    case "ir-con": location.hash = "ajustes"; break;
    case "info": info(v); break;
    case "ver-alertas": ui.verAlertas = true; render(); break;
    case "form": if (ui.pila.length) ui.pila = []; (FORMS[v] || function () {})(x); break;
    case "copiar-aporte": copiarAporte(); break;
    case "guardar-aporte": guardarAporte(); break;
    case "importar-ver": verImportacion(); break;
    case "importar-ok": aplicarImportacion(); break;
    case "importar-pegar": pegarImport(); break;
    case "op-tipo": $("o-plat").dataset.tipo = v; $("op-compra").setAttribute("aria-pressed", v === "Compra"); $("op-venta").setAttribute("aria-pressed", v === "Venta"); recalcOp(); break;
    case "guardar-op": guardarOp(); break;
    case "guardar-div": guardarDiv(); break;
    case "guardar-flujo": guardarFlujo(); break;
    case "guardar-saldos": guardarSaldos(x); break;
    case "precio": formPrecio(v); break;
    case "guardar-precio": guardarPrecio(x); break;
    case "guardar-cierre": guardarCierre(); break;
    case "editar-mov": formMov(v); break;
    case "guardar-mov": guardarMov(x); break;
    case "borrar-mov": if (confirm("¿Borrar este movimiento? También se borra de la planilla.")) { S.mov = S.mov.filter(function (m) { return m.id !== v; }); cerrarHoja(true); guardar("Movimiento borrado."); } break;
    case "editar-cta": formCta(v); break;
    case "nueva-cta": if (ui.pila.length) ui.pila = []; formCta("", v); break;
    case "guardar-cta": guardarCta(x); break;
    case "editar-act": formAct(v); break;
    case "guardar-act": guardarAct(x); break;
    case "par": formPar(v); break;
    case "guardar-par": guardarPar(x); break;
    case "conectar": conectar(val("c-url"), val("c-clave")); break;
    case "desconectar": if (confirm("¿Desconectar este celular de la planilla?")) desconectar(); break;
    case "sync": traer(true); break;
    case "precios": actualizarPreciosRemoto(); break;
    case "exportar": exportar(); break;
    case "exportar-xlsx": exportarXlsx(); break;
  }
});
document.addEventListener("click", function (e) {
  var t = e.target.closest("[data-info]");
  if (!t || e.target.closest("[data-act]") || e.target.closest("a")) return;
  var h = t.querySelector("h2"); if (!h) return;
  var r = h.getBoundingClientRect();
  if (e.clientY <= r.bottom + 4) info(t.getAttribute("data-info"));
});
document.addEventListener("input", function (e) {
  var id = e.target.id || "";
  if (/^a-/.test(id)) { if (id === "a-usd") e.target.dataset.tocado = "1"; recalcAporte(); }
  if (/^o-/.test(id)) recalcOp();
  if (/^pl-/.test(id)) recalcPlan();
});
document.addEventListener("change", function (e) {
  var id = e.target.id || "";
  if (id === "o-plat") { listaTickers(); recalcOp(); }
  if (id === "p-ocultar") { pref.ocultarInicio = e.target.checked; guardarLocal(); }
  if (id === "p-inicio") { pref.inicio = e.target.value; guardarLocal(); }
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.pila.length) cerrarHoja(false); });
window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") traer(false); else { guardarLocal(); if (cola.length) enviar(); } });
window.addEventListener("pagehide", function () { guardarLocal(); });
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}
window.addEventListener("online", function () { if (cola.length) enviar(); else traer(true); });

/* ================================================================ arranque */
cargar();
if (pref.ocultarInicio) pref.ocultar = true;
route();
if (ui.aviso) { mostrarAviso(ui.aviso); ui.aviso = null; }
if (conn) { if (cola.length) enviar(); else traer(true); }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
window.__patrimonio = { modelo: function () { invalidar(); return modelo(); }, historia: function (g, k) { invalidar(); return historia(g, k); }, puntos: function () { return puntos(); }, S: function () { return S; } };
})();
