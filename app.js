/* Patrimonio v5 · misma lógica que «Hogar»: cuatro grupos abajo (Fintual, Racional, Zesty, Otros),
   Estadísticas y Ajustes arriba. Los datos viven en la planilla de Google; el celular guarda una copia. */
(function () {
"use strict";

var VERSION = "5.0.0";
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

/* ================================================================ utilidades */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function n(v) { var x = typeof v === "number" ? v : Number(v); return isFinite(x) ? x : 0; }
function vacio(v) { return v === "" || v == null; }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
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
  lsSet(K.cola, JSON.stringify(cola));
  lsSet(K.base, JSON.stringify(base));
  lsSet(K.pref, JSON.stringify(pref));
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
  if (Mcache) return Mcache;
  var tc = tcVigente(), uf = ufVigente(), hoy = hoyISO(), I = indices();
  var diasP = par("dias_precio_viejo", 5), diasS = par("dias_saldo_viejo", 40), ret = par("retencion_eeuu", 0.15);
  var pos = S.act.map(function (a) {
    var ms = I.porAct[a.plataforma + ":" + a.ticker] || [], qc = 0, mc = 0, qv = 0;
    ms.forEach(function (m) { if (m.tipo === "Venta") qv += n(m.cantidad); else { qc += n(m.cantidad); mc += n(m.monto); } });
    var q = qc - qv; if (Math.abs(q) < 1e-9) q = 0;
    var cp = qc ? mc / qc : 0, pr = precioDe(a.ticker), p = pr ? n(pr.precio) : 0;
    var fx = a.moneda === "USD" ? tc : 1, valor = q * p, costo = q * cp, div = pr ? n(pr.div_anual) : 0;
    return { a: a, id: a.id, ticker: a.ticker, nombre: a.nombre || a.ticker, plataforma: a.plataforma, g: grupoDe(a.plataforma), bloque: a.bloque, rol: a.rol || "", moneda: a.moneda,
      cantidad: q, costoProm: cp, costo: costo, costoClp: costo * fx, precio: p, fechaPrecio: pr ? pr.fecha : "", fuente: pr ? pr.fuente : "", valor: valor, clp: valor * fx,
      gan: valor - costo, ganClp: (valor - costo) * fx, ganPct: costo ? (valor - costo) / costo : 0, divAnual: div, divNetoClp: q * div * (a.moneda === "USD" ? (1 - ret) * tc : 1),
      rend: p ? div / p : 0, techo: vacio(a.techo) ? null : n(a.techo), objetivo: vacio(a.objetivo) ? null : n(a.objetivo),
      vigente: a.estado !== "Cerrada", precioViejo: q > 0 && (!pr || !pr.fecha || dias(pr.fecha, hoy) > diasP), movs: ms };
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
      sinSaldo: !ult && !ms.length, viejo: c.estado !== "Cerrada" && (!ult || dias(ult.fecha, hoy) > diasS), saldos: sal.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), movs: ms };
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
      anios: anios, edad: edad, edadLlega: anios == null ? null : edad + anios, edadObj: edadObj, aporteReq: aporteReq, incluyeJub: incluyeJub },
    div: { cobrados: cobrados, estimado: estimado, cobG: cobG, estG: estG }, espec: espec, carril: carril };
  M.alertas = alertas(M);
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
  var A = [], viejos = {}, tE = par("techo_especulativo", 0.05);
  M.pos.forEach(function (p) {
    if (p.cantidad <= 0) return;
    if (p.techo != null && p.pesoPlat > p.techo) A.push({ g: 2, grupo: p.g, t: p.ticker + " pesa " + pct(p.pesoPlat) + " de " + p.plataforma, d: "Techo " + pct(p.techo, 0) + ". Corrígelo con aportes nuevos a otras posiciones antes que vendiendo.", ir: "pos:" + p.id });
    if (p.objetivo && p.pesoCarril != null && p.pesoCarril > p.objetivo + 0.05) A.push({ g: 1, grupo: p.g, t: p.ticker + " es " + pct(p.pesoCarril, 0) + " del carril renta", d: "Objetivo " + pct(p.objetivo, 0) + ". Las compras nuevas deberían ir a otras posiciones del carril.", ir: "pos:" + p.id });
    if (/vender/i.test(p.rol)) A.push({ g: 1, grupo: p.g, t: p.ticker + " está marcado para vender", d: "Sigue en cartera con " + millones(p.clp) + ". Decide y registra la venta, o cambia su rol.", ir: "pos:" + p.id });
    if (p.precioViejo) (viejos[p.g] = viejos[p.g] || []).push(p);
  });
  Object.keys(viejos).forEach(function (g) {
    var v = viejos[g];
    if (v.length === 1) A.push({ g: 0, grupo: g, mant: true, t: "Precio de " + v[0].ticker + " desactualizado", d: v[0].fechaPrecio ? "Último precio del " + fechaCorta(v[0].fechaPrecio) + ". Corrígelo a mano o actualiza precios en Ajustes." : "Sin precio.", ir: "pos:" + v[0].id });
    else A.push({ g: 0, grupo: g, mant: true, t: v.length + " precios desactualizados", d: v.map(function (p) { return p.ticker; }).join(", ") + ". Actualiza precios en Ajustes; si siguen así, revisa la hoja Registro.", ir: "ajustes" });
  });
  if (M.lf.perim && M.espec / M.lf.perim > tE) A.push({ g: 2, grupo: null, t: "Bolsillo especulativo en " + pct(M.espec / M.lf.perim), d: "Techo " + pct(tE, 0) + " del perímetro de libertad financiera.", ir: "" });
  M.ctas.forEach(function (c) {
    if (c.viejo) A.push({ g: 0, grupo: c.g, mant: true, t: (c.sinSaldo ? "Falta el saldo de " : "Saldo de ") + c.cuenta + (c.sinSaldo ? "" : " desactualizado"), d: c.saldo ? "Último saldo del " + fechaCorta(c.saldo.fecha) + "." : "Anota su valor de hoy en «Actualizar saldos».", ir: "cta:" + c.cuenta });
    if (c.vigente && c.tipo !== "deuda" && c.valor < -0.5) A.push({ g: 2, grupo: c.g, t: c.cuenta + " queda negativa", d: "Revisa los movimientos posteriores al último saldo o actualiza el saldo.", ir: "cta:" + c.cuenta });
  });
  A.sort(function (a, b) { return b.g - a.g; });
  return A;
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
  return '<header class="top"><div style="min-width:0"><p class="date">' + esc(sub) + ' · <span id="sync-st" class="sync">' + esc(textoSync()) + "</span></p><h1>" + esc(titulo) + '</h1></div><div class="top-actions">' +
    '<button type="button" class="icon-btn" data-act="ojo" aria-label="' + (pref.ocultar ? "Mostrar montos" : "Ocultar montos") + '">' + icon(pref.ocultar ? "eyeOff" : "eye") + "</button>" +
    '<a class="icon-btn" href="#estadisticas" aria-label="Estadísticas" title="Estadísticas"' + (ui.view === "estadisticas" ? ' aria-current="page"' : "") + ">" + icon("chart") + "</a>" +
    '<a class="chip-set" href="#ajustes"' + (ui.view === "ajustes" ? ' aria-current="page"' : "") + ">" + icon("cog") + "<span>Ajustes</span></a></div></header>";
}
function banners() {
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
  if (M) M.alertas.forEach(function (x) { if (x.mant && x.grupo) pc[x.grupo] = (pc[x.grupo] || 0) + 1; });
  var it = function (g) { var G = GN[g]; return '<a href="#' + g + '"' + (ui.view === g ? ' aria-current="page"' : "") + ">" + icon(G.ic) + "<span>" + G.n + "</span>" + (pc[g] ? '<span class="badge" aria-label="' + pc[g] + ' por actualizar">' + pc[g] + "</span>" : "") + "</a>"; };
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

/* ---------- vista de cada plataforma (como Hogar, Danko, Finde y Otros en «Hogar») */
function vistaGrupo(g) {
  var M = modelo(), G = M.grupos[g], hoy = M.hoy;
  var h = topBar(GN[g].n, cap(DIAS[aFecha(hoy).getDay()]) + " " + aFecha(hoy).getDate() + " de " + MESES[aFecha(hoy).getMonth()]) + '<div class="stack">' + banners();
  h += heroGrupo(g, M);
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
  var h = topBar("Estadísticas", "Resumen e historial") + '<div class="stack">' + banners();
  h += '<div class="tabs2" role="group" aria-label="Vista"><button type="button" aria-pressed="' + (ui.estTab === "resumen") + '" data-act="est-tab" data-v="resumen">Resumen</button><button type="button" aria-pressed="' + (ui.estTab === "historial") + '" data-act="est-tab" data-v="historial">Historial</button></div>';
  h += ui.estTab === "resumen" ? estResumen() : estHistorial();
  return h + "</div>";
}
function estResumen() {
  var M = modelo(), anio = M.hoy.slice(0, 4), hy = historia("anio", "todo"), ry = hy.filter(function (r) { return r.p.k === anio; })[0];
  var hm2 = historia("mes", "todo"), ult = null; S.cie.forEach(function (c) { if (!ult || c.fecha > ult.fecha) ult = c; });
  var h = '<section class="hero" data-info="patrimonio"><h2>Patrimonio neto</h2><b class="big num">' + pesos(M.patrimonio) + "</b>";
  if (ry && ry.ret != null) h += '<span class="var ' + signo(ry.ret) + '">' + pctSigno(ry.ret) + ' <span class="muted" style="font-weight:400">rentabilidad ' + anio + ", sin contar aportes</span></span>";
  h += '<div class="split"><div><span>Inversiones</span><b class="num">' + pesos(M.total) + '</b></div><div><span>Departamento neto</span><b class="num">' + pesos(M.inmob) + "</b></div></div></section>";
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
    kv("Para llegar a los " + lf.edadObj + " años", pesos(lf.aporteReq) + " al mes", "tot") + '<p class="note">La renta pasiva de hoy cubre ' + pct(lf.gasto ? (M.div.estimado / 12 + lf.rentaDepto) / lf.gasto : 0) + " del gasto objetivo, contando el arriendo neto del departamento.</p></section>";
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

/* ---------- Ajustes */
function vistaAjustes() {
  var M = modelo(), h = topBar("Ajustes", "Planilla, precios y supuestos") + '<div class="stack">';
  var est = conn ? kv("Estado", esc(textoSync())) + kv("Última sincronización", ultimaSync ? fechaCorta(isoDe(new Date(ultimaSync))) + " · " + hm(ultimaSync) : "—") + (errSync ? '<p class="note" style="color:var(--crit)">' + esc(errSync) + "</p>" : "") +
    '<div class="btns" style="margin-top:12px"><button type="button" class="btn" data-act="sync">Sincronizar ahora</button><button type="button" class="btn sec" data-act="precios">Actualizar precios</button></div><button type="button" class="btn quiet block" style="margin-top:10px;color:var(--crit)" data-act="desconectar">Desconectar este celular</button>'
    : '<p class="sub">Este celular no está conectado a la planilla.</p>' + formConexion();
  h += '<section class="card" id="ajustes-con" data-info="conexion"><div class="card-h"><h2>Planilla de Google</h2></div>' + est + "</section>";
  var precios = S.pre.slice().sort(function (a, b) { return a.ticker < b.ticker ? -1 : 1; }).map(function (p) {
    var viejo = !p.fecha || dias(p.fecha, M.hoy) > par("dias_precio_viejo", 5);
    return '<button type="button" class="rec" data-act="precio" data-v="' + esc(p.ticker) + '"><span class="grow"><span class="t">' + esc(p.ticker) + '</span><span class="d">' + esc((p.fuente || "sin fuente") + " · " + fechaCorta(p.fecha)) + (viejo ? ' · <b style="color:var(--crit)">desactualizado</b>' : "") + '</span></span><b class="num">' + (p.moneda === "USD" ? usdSin(p.precio) : "$" + num(p.precio, 2)) + "</b></button>";
  }).join("");
  h += '<section class="card" data-info="precios"><div class="card-h"><h2>Precios</h2></div><p class="sub">Se actualizan solos cada día a las 9:00 y a las 19:00. Toca uno para corregirlo a mano.</p>' + precios + "</section>";
  h += '<section class="card"><div class="card-h"><h2>Supuestos</h2></div>' + S.par.map(function (p) { return '<button type="button" class="rec" data-act="par" data-v="' + esc(p.clave) + '"><span class="grow"><span class="t">' + esc(etiquetaPar(p.clave)) + '</span><span class="d">' + esc(p.nota || "") + '</span></span><b class="num">' + esc(valorPar(p)) + "</b></button>"; }).join("") + "</section>";
  GRUPOS.forEach(function (G) {
    var cs = S.cta.filter(function (c) { return grupoDe(c.plataforma) === G.k; }).sort(function (a, b) { return n(a.orden) - n(b.orden); });
    var as = S.act.filter(function (a) { return grupoDe(a.plataforma) === G.k && a.estado !== "Cerrada"; });
    h += '<section class="card"><div class="card-h"><h2>' + G.n + " · cuentas y activos</h2></div>" + cs.map(function (c) { return '<button type="button" class="rec" data-act="editar-cta" data-v="' + esc(c.cuenta) + '"><span class="grow"><span class="t">' + esc(c.cuenta) + '</span><span class="d">' + esc(c.plataforma + " · " + c.tipo + " · " + c.bloque + " · " + c.estado) + "</span></span></button>"; }).join("") +
      as.map(function (a) { return '<button type="button" class="rec" data-act="editar-act" data-v="' + esc(a.id) + '"><span class="grow"><span class="t">' + esc(a.ticker) + '</span><span class="d">' + esc(a.rol + " · " + a.bloque + (vacio(a.techo) ? "" : " · techo " + pct(a.techo, 0))) + "</span></span></button>"; }).join("") +
      '<button type="button" class="btn quiet block" style="margin-top:10px" data-act="nueva-cta" data-v="' + G.k + '">Agregar cuenta</button></section>';
  });
  h += '<section class="card"><div class="card-h"><h2>Este celular</h2></div><label class="chk"><input type="checkbox" id="p-ocultar"' + (pref.ocultarInicio ? " checked" : "") + '> Abrir con los montos ocultos</label>' +
    '<div class="field" style="margin-top:6px"><label for="p-inicio">Abrir en</label><select class="input" id="p-inicio">' + [["fintual", "Fintual"], ["estadisticas", "Estadísticas"]].map(function (x) { return '<option value="' + x[0] + '"' + (pref.inicio === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select></div>" +
    '<div class="btns" style="margin-top:12px"><button type="button" class="btn quiet" data-act="exportar">Descargar respaldo</button></div><p class="note">El respaldo es un archivo con todas las tablas. La planilla también guarda una copia automática el día 1 de cada mes.</p></section>';
  return h + "</div>";
}
var ETQ = { fecha_nacimiento: "Fecha de nacimiento", edad_objetivo: "Edad objetivo", gasto_mensual: "Gasto mensual objetivo", tasa_retiro: "Tasa de retiro", retorno_real: "Retorno real esperado",
  aporte_mensual_lf: "Aporte mensual a libertad financiera", aporte_apv: "Aporte mensual APV-A", incluir_jubilacion: "Incluir APV en libertad financiera", techo_accion: "Techo por acción",
  techo_especulativo: "Techo del bolsillo especulativo", depto_valor_uf: "Departamento: valor (v4)", depto_deuda_uf: "Departamento: deuda (v4)", depto_renta_neta_uf: "Departamento: arriendo neto",
  tasa_marginal: "Tasa marginal (Global Complementario)", retencion_eeuu: "Retención EE. UU.", dias_saldo_viejo: "Aviso de saldo antiguo", dias_precio_viejo: "Aviso de precio antiguo" };
function etiquetaPar(k) { return ETQ[k] || k; }
function esPct(k) { return /^(tasa_|retorno_|techo_|retencion_)/.test(k); }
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
    fintual: opcion("aporte", "Aporte a Fintual", "Reparte el depósito del mes entre objetivos y dólares.") + opcion("saldos", "Actualizar saldos de Fintual", "Valor de cada objetivo y de la caja en dólares.", "g:fintual") + opcion("operacion", "Compra o venta en Fintual Acciones", "Acciones de EE. UU. dentro de Fintual.", "Fintual Acciones|") + opcion("dividendo", "Dividendo", "Pago recibido en Fintual Acciones.", "Fintual Acciones|") + opcion("libre", "Rescate o traspaso", "Retiro de un objetivo o cambio entre objetivos.", "Fintual|Rescate"),
    racional: opcion("operacion", "Compra o venta", "Acciones y ETF en Racional.", "Racional|") + opcion("dividendo", "Dividendo", "Con la retención de EE. UU.", "Racional|") + opcion("flujo", "Depósito o compra de dólares", "Plata que entra o sale de Racional.", "Racional") + opcion("saldos", "Actualizar caja", "Dólares disponibles en Racional.", "Caja Racional"),
    zesty: opcion("operacion", "Compra o venta", "Acciones y ETF en Zesty.", "Zesty|") + opcion("dividendo", "Dividendo", "Pago recibido en Zesty.", "Zesty|") + opcion("flujo", "Depósito o retiro", "Pesos que entran o salen de Zesty.", "Zesty") + opcion("saldos", "Actualizar caja", "Pesos disponibles en Zesty.", "Caja Zesty"),
    otros: opcion("saldos", "Actualizar saldos", "APV-B, Reity, Buda y el departamento.", "g:otros") + opcion("libre", "Aporte o rescate", "Plata que entra o sale de una inversión de Otros.", "Otros|Aporte") + '<button type="button" class="rec" data-act="nueva-cta" data-v="otros"><span class="grow"><span class="t">Agregar inversión</span><span class="d">Una cuenta nueva en Otros (por ejemplo, otra cripto o un depósito a plazo).</span></span>' + icon("right") + "</button>"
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
  var h = '<p class="sub">Anota cuánto fue a cada objetivo. Los vacíos no se guardan.</p>' + campo("a-fecha", "Fecha del depósito", hoyISO(), { tipo: "date" }) + '<button type="button" class="btn quiet block" data-act="copiar-aporte">Copiar el reparto del último depósito</button>';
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
  if (M.alertas.some(function (a) { return a.mant && /Saldo|saldo/.test(a.t); })) h += '<p class="note" style="color:var(--warn)">Hay saldos desactualizados: el cierre quedará con esos valores.</p>';
  h += '<button type="button" class="btn block" data-act="guardar-cierre">Guardar cierre</button>';
  abrirHoja("Cerrar mes", h);
}
function guardarCierre() {
  var M = modelo(), f = val("ci-fecha");
  if (!f) return mostrarAviso("Falta la fecha.");
  var prev = null; S.cie.forEach(function (c) { if (c.fecha < f && (!prev || c.fecha > prev.fecha)) prev = c; });
  var fl = flujosBloque(prev ? prev.fecha : "0000", M.hoy, M.tc);
  var x = { fecha: f, tipo: "Mensual", tc: M.tc, uf: M.uf, depto_uf: Math.round(M.inmob / M.uf), dividendos: Math.round(fl.dividendos), nota: "Desde la app, con valores del " + fechaCorta(M.hoy), actualizado: "" };
  BLOQUES.forEach(function (b) { x[b.c] = Math.round(M.bloques[b.k] || 0); if (!b.fuera) x["f_" + b.c] = Math.round(fl.porBloque[b.k] || 0); });
  GRUPOS.forEach(function (G) { x["g_" + G.k] = Math.round(M.grupos[G.k].clp); });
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
  "g-fintual": ["Fintual", "Cada objetivo vale su último saldo informado más los aportes y rescates posteriores. La ganancia compara ese valor con lo aportado desde 2021 (certificado de Fintual). Fintual Acciones suma la caja en dólares y las acciones al último precio."],
  "g-racional": ["Racional", "Acciones de EE. UU. al último precio, convertidas al dólar vigente, más la caja en dólares. La ganancia no realizada es valor menos costo, con comisiones. Los dividendos esperados descuentan 15% de retención."],
  "g-zesty": ["Zesty", "Acciones y ETF chilenos al último precio de la Bolsa de Santiago, más la caja en pesos. La caja baja sola con cada compra y sube con cada dividendo o depósito."],
  "g-otros": ["Otros", "APV-B, Reity, Buda y el departamento. Su valor es el último saldo que anotes; el departamento y el crédito se anotan en UF y se convierten a la UF del día. El departamento no cuenta como inversión: suma al patrimonio, no a la rentabilidad."],
  alertas: ["Para revisar", "Techos por acción medidos como peso dentro de su plataforma; objetivo del carril renta; posiciones marcadas para vender; bolsillo especulativo; saldos y precios antiguos. El número rojo de cada pestaña cuenta lo que está por actualizar."],
  patrimonio: ["Patrimonio neto", "Inversiones de las cuatro plataformas más el departamento menos el crédito hipotecario. La rentabilidad del año usa Dietz modificado sobre las inversiones, sin contar aportes."],
  plataformas: ["Por plataforma", "Valor de hoy de cada pestaña. El cambio compara con el último cierre mensual e incluye aportes: no es rentabilidad. Los cierres antiguos se separaron por plataforma con los saldos de Fintual."],
  bloques: ["Dónde está tu plata", "Cada objetivo, cuenta y acción pertenece a un bloque de la estrategia (se cambia en Ajustes). Inmobiliario queda fuera de las inversiones."],
  lf: ["Libertad financiera", "El perímetro suma Núcleo Racional, Carril renta y Carril FIRE (y el APV si lo activas). El capital objetivo es (gasto mensual − arriendo neto del departamento) × 12 ÷ tasa de retiro. La proyección usa tu aporte mensual y el retorno real del escenario, en pesos de hoy."],
  anio: ["El año en números", "Aportes netos y dividendos del año calendario. El resultado de mercado es el valor de hoy menos el del cierre de diciembre y menos los aportes."],
  "h-valor": ["Valor por período", "El valor al final de cada semana, mes o año sale de la foto más cercana: cierre mensual, foto diaria (la app guarda una al día) o los saldos de Fintual. Toca una barra para ver el detalle."],
  "h-rent": ["Rentabilidad", "Dietz modificado: (valor final − valor inicial − aportes) ÷ (valor inicial + 50% de los aportes). No la distorsionan los aportes. Solo hay rentabilidad donde hay valor al inicio y al final."],
  "h-aportes": ["Aportes netos", "Aportes menos rescates en Fintual y Otros; depósitos y compras de dólares en las corredoras. Los traspasos entre objetivos y los dividendos no son aportes."],
  "h-div": ["Dividendos", "Dividendos netos registrados, en pesos al tipo de cambio de cada pago."],
  "h-anual": ["Resumen por año", "Valor al 31 de diciembre (o hoy), aportes netos, dividendos, resultado de mercado y rentabilidad Dietz del año."],
  conexion: ["Planilla de Google", "La planilla es la única fuente de datos. Lo que registras aquí se envía al puente de Apps Script, que exige tu clave. Lo que cambies en la planilla aparece aquí al sincronizar. Sin señal, los cambios esperan en este celular."],
  precios: ["Precios", "El puente consulta cada día a las 9:00 y 19:00: Yahoo Finance para acciones y ETF y mindicador.cl para el dólar observado y la UF. Si un precio no llega, se mantiene el anterior y aparece como desactualizado."]
};
function info(k) { var i = INFO[k]; if (i) abrirHoja(i[0], '<p class="ip">' + i[1] + "</p>", { info: true }); }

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
var FORMS = { aporte: formAporte, operacion: formOperacion, dividendo: formDividendo, flujo: formFlujo, saldos: formSaldos, precio: function () { formPrecio(""); }, cierre: formCierre, libre: function (x) { formMov("", x); } };
document.addEventListener("click", function (e) {
  var el = e.target.closest("[data-act]"); if (!el) return;
  var a = el.getAttribute("data-act"), v = el.getAttribute("data-v"), x = el.getAttribute("data-x");
  if (a === "fondo" && e.target !== el) return;
  switch (a) {
    case "fondo": case "cerrar-hoja": cerrarHoja(false); break;
    case "anotar": menuAnotar(); break;
    case "ojo": pref.ocultar = !pref.ocultar; guardarLocal(); invalidar(); render(); break;
    case "est-tab": ui.estTab = v; render(); window.scrollTo(0, 0); break;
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
});
document.addEventListener("change", function (e) {
  var id = e.target.id || "";
  if (id === "o-plat") { listaTickers(); recalcOp(); }
  if (id === "p-ocultar") { pref.ocultarInicio = e.target.checked; guardarLocal(); }
  if (id === "p-inicio") { pref.inicio = e.target.value; guardarLocal(); }
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.pila.length) cerrarHoja(false); });
window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") traer(false); });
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
