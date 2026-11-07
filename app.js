/* Patrimonio v4 · app conectada a la planilla «Inversiones v4» en Google Sheets.
   Los datos viven en la planilla; este celular guarda una copia para funcionar sin señal. */
(function () {
"use strict";

var VERSION = "4.0.0";
var K = { datos: "patrimonio4.datos", con: "patrimonio4.conexion", cola: "patrimonio4.cola", base: "patrimonio4.base", pref: "patrimonio4.pref" };
var TABLAS = ["mov", "sal", "cta", "act", "pre", "cie", "par"];
var LLAVE = { mov: "id", sal: "id", cta: "cuenta", act: "id", pre: "ticker", cie: "fecha", par: "clave" };
var BLOQUES = [
  { k: "Liquidez", c: "liquidez", col: "var(--c-liquidez)" },
  { k: "Metas compartidas", c: "metas", col: "var(--c-metas)" },
  { k: "Vivienda", c: "vivienda", col: "var(--c-vivienda)" },
  { k: "Jubilación", c: "jubilacion", col: "var(--c-jubilacion)" },
  { k: "Núcleo Racional", c: "nucleo", col: "var(--c-nucleo)" },
  { k: "Carril renta", c: "renta", col: "var(--c-renta)" },
  { k: "Carril FIRE", c: "fire", col: "var(--c-fire)" }
];
var PLATAFORMAS = ["Fintual", "Fintual Acciones", "Zesty", "Racional", "SoyFocus"];
var TIPOS = ["Aporte", "Rescate", "Traspaso", "Depósito", "Retiro", "Compra USD", "Venta USD", "Compra", "Venta", "Apertura", "Dividendo", "Ajuste"];
var CAJA = { "Zesty": "Caja Zesty", "Racional": "Caja Racional", "Fintual Acciones": "Caja Fintual Acciones" };
var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
var MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

var S = null, conn = null, cola = [], base = null, ultimaSync = null, sincronizando = false, errSync = "";
var pref = { ocultar: false };
var ui = { vista: "inicio", seg: { cartera: "bloques", historia: "evolucion" }, filtro: { texto: "", plat: "", tipo: "" }, pila: [], aviso: null, limite: 60 };
var Mcache = null;

/* ================================================================ utilidades */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function n(v) { var x = typeof v === "number" ? v : Number(v); return isFinite(x) ? x : 0; }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
function uid(p) { return (p || "a") + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function pad(x) { return (x < 10 ? "0" : "") + x; }
function hoyISO() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function aFecha(s) { var p = String(s || "").split("-"); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
function isoDe(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function dias(a, b) { return Math.round((aFecha(b) - aFecha(a)) / 864e5); }
function sumarDias(s, k) { var d = aFecha(s); d.setDate(d.getDate() + k); return isoDe(d); }
function finMesAnterior(s) { var d = aFecha(s); return isoDe(new Date(d.getFullYear(), d.getMonth(), 0)); }
function fechaCorta(s) { if (!s) return "—"; var d = aFecha(s); return d.getDate() + " " + MESC[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""); }
function fechaLarga(s) { if (!s) return "—"; var d = aFecha(s); return d.getDate() + " de " + MESES[d.getMonth()] + " de " + d.getFullYear(); }
function mesAnio(s) { var d = aFecha(s); return MESES[d.getMonth()] + " " + d.getFullYear(); }
function mesCorto(s) { var d = aFecha(s); return MESC[d.getMonth()] + " " + String(d.getFullYear()).slice(2); }
function hm(t) { var d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }

var NF0 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
var NF2 = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
var NFX = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 6 });
function oc(txt) { return pref.ocultar ? '<span class="oculto">••••</span>' : txt; }
function pesos(v) { v = Math.round(n(v)); return oc((v < 0 ? "−$" : "$") + NF0.format(Math.abs(v))); }
function pesosSin(v) { v = Math.round(n(v)); return (v < 0 ? "−$" : "$") + NF0.format(Math.abs(v)); }
function usd(v) { v = n(v); return oc((v < 0 ? "−US$" : "US$") + NF2.format(Math.abs(v))); }
function monto(v, mon) { return mon === "USD" ? usd(v) : pesos(v); }
function millones(v) { v = n(v); if (Math.abs(v) >= 1e6) return "$" + new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 }).format(v / 1e6) + " M"; return "$" + NF0.format(Math.round(v)); }
function pct(v, dec) { v = n(v); return new Intl.NumberFormat("es-CL", { style: "percent", minimumFractionDigits: dec == null ? 1 : dec, maximumFractionDigits: dec == null ? 1 : dec }).format(v); }
function pctSigno(v) { return (n(v) > 0 ? "+" : "") + pct(v); }
function num(v, d) { return new Intl.NumberFormat("es-CL", { maximumFractionDigits: d == null ? 4 : d }).format(n(v)); }
function claseSigno(v) { return n(v) > 0.00001 ? "sube" : n(v) < -0.00001 ? "baja" : ""; }
function plural(k, a, b) { return k === 1 ? a : b; }

/* Lee números escritos a la chilena. modo "clp": 1.234 es mil doscientos treinta y cuatro. modo "dec": 1.234 es uno coma dos. */
function pn(s, modo) {
  if (typeof s === "number") return s;
  s = String(s == null ? "" : s).trim().replace(/US\$/i, "").replace(/[$\s]/g, "");
  if (!s) return NaN;
  var neg = /^[-−]/.test(s);
  s = s.replace(/^[-−]/, "");
  if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
  else {
    var p = s.split(".");
    if (p.length > 2) s = p.join("");
    else if (p.length === 2 && modo !== "dec" && p[1].length === 3) s = p.join("");
  }
  var v = Number(s);
  return isNaN(v) ? NaN : neg ? -v : v;
}
function inNum(v, dec) { if (v === "" || v == null || !isFinite(Number(v))) return ""; return new Intl.NumberFormat("es-CL", { maximumFractionDigits: dec == null ? 8 : dec, useGrouping: dec === 0 }).format(Number(v)); }

/* ================================================================ datos y sincronización (misma lógica que «Hogar») */
function vacio() { var s = {}; TABLAS.forEach(function (t) { s[t] = []; }); return s; }
function foto() {
  var b = {};
  TABLAS.forEach(function (t) { b[t] = {}; S[t].forEach(function (x) { b[t][x[LLAVE[t]]] = JSON.stringify(x); }); });
  return b;
}
function cargar() {
  try { S = JSON.parse(lsGet(K.datos) || "null"); } catch (e) { S = null; }
  if (!S || !S.mov) S = vacio();
  TABLAS.forEach(function (t) { if (!S[t]) S[t] = []; });
  try { conn = JSON.parse(lsGet(K.con) || "null"); } catch (e) { conn = null; }
  try { cola = JSON.parse(lsGet(K.cola) || "[]"); } catch (e) { cola = []; }
  try { base = JSON.parse(lsGet(K.base) || "null"); } catch (e) { base = null; }
  try { pref = Object.assign(pref, JSON.parse(lsGet(K.pref) || "{}")); } catch (e) {}
  if (!base) base = foto();
  ultimaSync = S.ultimaSync || null;
  var h = location.hash || "";
  if (h.indexOf("#c=") === 0) {
    try {
      var c = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(h.slice(3))))));
      if (c.u && c.k) { conn = { url: c.u, key: c.k }; lsSet(K.con, JSON.stringify(conn)); ui.aviso = "Conectado a tu planilla. Trayendo los datos…"; }
    } catch (e) { ui.aviso = "El enlace de conexión no es válido. Genera uno nuevo con «enviarEnlace»."; }
    try { history.replaceState(null, "", location.pathname + location.search + "#inicio"); } catch (e) { location.hash = "inicio"; }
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
    Object.keys(ahora[t]).forEach(function (id) { if (ahora[t][id] !== base[t][id]) ops.push({ t: t, op: "put", id: id, d: JSON.parse(ahora[t][id]) }); });
    Object.keys(base[t] || {}).forEach(function (id) { if (!(id in ahora[t])) ops.push({ t: t, op: "del", id: id }); });
  });
  base = ahora;
  return ops;
}
function guardar(msg) {
  Mcache = null;
  var ops = diferencias();
  if (conn && ops.length) cola = cola.concat(ops);
  guardarLocal();
  render();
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
  if (/Failed to fetch|NetworkError|Load failed|JSON/i.test(m)) return "Sin conexión con la planilla. Los cambios quedan en este celular y se envían solos al volver la señal.";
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
  Mcache = null;
  guardarLocal();
  var activo = document.activeElement;
  if (!ui.pila.length && !(activo && /INPUT|SELECT|TEXTAREA/.test(activo.tagName))) render(); else pintarSync();
}
function enviar() {
  if (!conn || sincronizando || !cola.length) return;
  sincronizando = true; pintarSync();
  var lote = cola.slice();
  api({ a: "ops", ops: lote }).then(function (j) {
    cola = cola.slice(lote.length); errSync = ""; desdeServidor(j.data);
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
  api({ a: "all" }).then(function (j) { errSync = ""; desdeServidor(j.data); })
    .catch(function (e) { errSync = textoError(e); })
    .then(function () { sincronizando = false; pintarSync(); });
}
function actualizarPreciosRemoto() {
  if (!conn) return mostrarAviso("Conecta la app a la planilla para actualizar precios.");
  if (sincronizando) return;
  if (cola.length) { enviar(); return mostrarAviso("Primero se envían tus cambios pendientes; vuelve a intentarlo en unos segundos."); }
  sincronizando = true; pintarSync(); mostrarAviso("Actualizando precios… puede tardar unos 20 segundos.");
  api({ a: "precios" }).then(function (j) { errSync = ""; desdeServidor(j.data); mostrarAviso(j.mensaje || "Precios actualizados."); })
    .catch(function (e) { errSync = textoError(e); mostrarAviso(errSync); })
    .then(function () { sincronizando = false; pintarSync(); });
}
function conectar(url, clave) {
  url = String(url || "").trim(); clave = String(clave || "").trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return mostrarAviso("La URL debe empezar con https://script.google.com/ y terminar en /exec.");
  conn = { url: url, key: clave };
  sincronizando = true; pintarSync();
  api({ a: "all" }).then(function (j) {
    lsSet(K.con, JSON.stringify(conn)); cola = []; errSync = "";
    desdeServidor(j.data); cerrarHoja(true); ui.vista = "inicio"; render();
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
  return ultimaSync ? "al día · " + hm(ultimaSync) : "conectado";
}
function pintarSync() {
  var el = $("sync");
  if (el) { el.textContent = textoSync(); el.className = "sync " + (!conn ? "off" : errSync ? "err" : cola.length || sincronizando ? "busy" : "ok"); }
}

/* ================================================================ modelo */
function par(k, def) {
  for (var i = 0; i < S.par.length; i++) if (S.par[i].clave === k) {
    var v = S.par[i].valor;
    if (v === "" || v == null) return def;
    if (typeof def === "number") { var x = typeof v === "number" ? v : pn(v, "dec"); return isNaN(x) ? def : x; }
    return v;
  }
  return def;
}
function precioDe(tk) { for (var i = 0; i < S.pre.length; i++) if (S.pre[i].ticker === tk) return S.pre[i]; return null; }
function tcVigente() { var p = precioDe("USDCLP"); return p && n(p.precio) > 0 ? n(p.precio) : 950; }
function ufVigente() { var p = precioDe("UF"); return p && n(p.precio) > 0 ? n(p.precio) : 40000; }
function clpDe(m, tc) { if (m.moneda !== "USD") return n(m.monto); return n(m.monto_clp) || n(m.monto) * tc; }
var EF_CAJA = { "Depósito": 1, "Retiro": -1, "Compra USD": 1, "Venta USD": -1, "Compra": -1, "Venta": 1, "Dividendo": 1, "Ajuste": 1, "Traspaso": 1 };
var EF_OBJ = { "Aporte": 1, "Rescate": -1, "Traspaso": 1, "Ajuste": 1 };
function bloqueDeCuenta(nombre) { for (var i = 0; i < S.cta.length; i++) if (S.cta[i].cuenta === nombre) return S.cta[i].bloque; return ""; }
function activoDe(plat, tk) { for (var i = 0; i < S.act.length; i++) if (S.act[i].plataforma === plat && S.act[i].ticker === tk) return S.act[i]; return null; }

function modelo() {
  if (Mcache) return Mcache;
  var tc = tcVigente(), uf = ufVigente(), hoy = hoyISO();
  var porAct = {}, porCta = {};
  S.mov.forEach(function (m) {
    if (m.tipo === "Compra" || m.tipo === "Venta" || m.tipo === "Apertura") (porAct[m.plataforma + ":" + m.activo] = porAct[m.plataforma + ":" + m.activo] || []).push(m);
    if (m.cuenta) (porCta[m.cuenta] = porCta[m.cuenta] || []).push(m);
  });
  var diasP = par("dias_precio_viejo", 5), diasS = par("dias_saldo_viejo", 40), ret = par("retencion_eeuu", 0.15);
  var pos = S.act.map(function (a) {
    var ms = porAct[a.plataforma + ":" + a.ticker] || [], qc = 0, mc = 0, qv = 0;
    ms.forEach(function (m) { if (m.tipo === "Venta") qv += n(m.cantidad); else { qc += n(m.cantidad); mc += n(m.monto); } });
    var q = qc - qv; if (Math.abs(q) < 1e-9) q = 0;
    var cp = qc ? mc / qc : 0, pr = precioDe(a.ticker), p = pr ? n(pr.precio) : 0;
    var usdf = a.moneda === "USD" ? tc : 1, valor = q * p, costo = q * cp, div = pr ? n(pr.div_anual) : 0;
    return { a: a, id: a.id, ticker: a.ticker, nombre: a.nombre || a.ticker, plataforma: a.plataforma, bloque: a.bloque, rol: a.rol || "", moneda: a.moneda,
      cantidad: q, costoProm: cp, costo: costo, precio: p, fechaPrecio: pr ? pr.fecha : "", fuente: pr ? pr.fuente : "", valor: valor, clp: valor * usdf,
      gan: valor - costo, ganPct: costo ? (valor - costo) / costo : 0, divAnual: div, divNetoClp: q * div * (a.moneda === "USD" ? (1 - ret) * tc : 1),
      rend: p ? div / p : 0, techo: a.techo === "" || a.techo == null ? null : n(a.techo), objetivo: a.objetivo === "" || a.objetivo == null ? null : n(a.objetivo),
      vigente: a.estado !== "Cerrada", precioViejo: q > 0 && (!pr || !pr.fecha || dias(pr.fecha, hoy) > diasP), movs: ms };
  });
  var porPlat = {};
  pos.forEach(function (p) { porPlat[p.plataforma] = (porPlat[p.plataforma] || 0) + p.clp; });
  pos.forEach(function (p) { p.pesoPlat = porPlat[p.plataforma] ? p.clp / porPlat[p.plataforma] : 0; });
  var ctas = S.cta.map(function (c) {
    var sal = S.sal.filter(function (s) { return s.cuenta === c.cuenta; }), ult = null;
    sal.forEach(function (s) { if (!ult || s.fecha >= ult.fecha) ult = s; });
    var f0 = ult ? ult.fecha : "", ms = porCta[c.cuenta] || [], post = 0, ap = 0, hayAp = false, ef = c.tipo === "caja" ? EF_CAJA : EF_OBJ;
    ms.forEach(function (m) {
      var e = ef[m.tipo];
      if (e && m.fecha > f0) post += e * n(m.monto);
      if (c.tipo !== "caja" && EF_OBJ[m.tipo] && m.tipo !== "Ajuste") { ap += EF_OBJ[m.tipo] * n(m.monto); if (m.tipo === "Aporte") hayAp = true; }
    });
    var v = (ult ? n(ult.valor) : 0) + post;
    return { c: c, cuenta: c.cuenta, plataforma: c.plataforma, tipo: c.tipo, bloque: c.bloque, moneda: c.moneda, vigente: c.estado !== "Cerrada",
      saldo: ult, post: post, valor: v, clp: c.moneda === "USD" ? v * tc : v, aportes: hayAp ? ap : null, plusvalia: hayAp ? v - ap : null,
      viejo: c.estado !== "Cerrada" && (!ult || dias(ult.fecha, hoy) > diasS), saldos: sal.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), movs: ms };
  });
  var bl = {};
  BLOQUES.forEach(function (b) { bl[b.k] = 0; });
  pos.forEach(function (p) { bl[p.bloque] = (bl[p.bloque] || 0) + p.clp; });
  ctas.forEach(function (c) { bl[c.bloque] = (bl[c.bloque] || 0) + c.clp; });
  var total = 0; BLOQUES.forEach(function (b) { total += bl[b.k] || 0; });
  var deptoUF = par("depto_valor_uf", 0) - par("depto_deuda_uf", 0), depto = deptoUF * uf;
  /* libertad financiera */
  var incluyeJub = String(par("incluir_jubilacion", "No")).toLowerCase().indexOf("s") === 0;
  var perim = bl["Núcleo Racional"] + bl["Carril renta"] + bl["Carril FIRE"] + (incluyeJub ? bl["Jubilación"] : 0);
  var gasto = par("gasto_mensual", 0), rentaDepto = par("depto_renta_neta_uf", 0) * uf, tasa = par("tasa_retiro", 0.03) || 0.03;
  var objetivo = Math.max(0, (gasto - rentaDepto) * 12) / tasa;
  var nac = par("fecha_nacimiento", "1986-08-31"), edad = (aFecha(hoy) - aFecha(String(nac).slice(0, 10))) / (365.2425 * 864e5);
  var r = par("retorno_real", 0.05), pmt = par("aporte_mensual_lf", 0) * 12, anios = null;
  if (perim >= objetivo) anios = 0;
  else if (r > 0 && (perim + pmt / r) > 0) anios = Math.log((objetivo + pmt / r) / (perim + pmt / r)) / Math.log(1 + r);
  var edadObj = par("edad_objetivo", 50), N = Math.max(0.5, edadObj - edad), g = Math.pow(1 + r, N);
  var aporteReq = Math.max(0, (objetivo - perim * g) * r / (g - 1)) / 12;
  /* dividendos */
  var desde = sumarDias(hoy, -365), cobrados = 0, divMes = {};
  S.mov.forEach(function (m) {
    if (m.tipo !== "Dividendo") return;
    var v = clpDe(m, tc);
    if (m.fecha >= desde) cobrados += v;
    var k = String(m.fecha).slice(0, 7); divMes[k] = (divMes[k] || 0) + v;
  });
  var estimado = 0; pos.forEach(function (p) { estimado += p.divNetoClp; });
  /* especulativo y carril renta */
  var espec = 0; pos.forEach(function (p) { if (/especulativ/i.test(p.rol)) espec += p.clp; });
  var carril = 0; pos.forEach(function (p) { if (p.bloque === "Carril renta" && !/especulativ/i.test(p.rol) && p.cantidad > 0) carril += p.clp; });
  pos.forEach(function (p) { p.pesoCarril = p.bloque === "Carril renta" && carril ? p.clp / carril : null; });
  var M = { tc: tc, uf: uf, hoy: hoy, pos: pos, ctas: ctas, bloques: bl, total: total, depto: depto, deptoUF: deptoUF, patrimonio: total + depto,
    lf: { perim: perim, objetivo: objetivo, avance: objetivo ? perim / objetivo : 0, gasto: gasto, rentaDepto: rentaDepto, tasa: tasa, r: r, pmt: pmt / 12,
      anios: anios, edad: edad, edadLlega: anios == null ? null : edad + anios, edadObj: edadObj, aporteReq: aporteReq, incluyeJub: incluyeJub },
    div: { cobrados: cobrados, estimado: estimado, porMes: divMes }, espec: espec, carril: carril };
  M.alertas = alertas(M);
  M.cierres = S.cie.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  Mcache = M;
  return M;
}

/* Flujos externos por bloque entre dos fechas (desde exclusivo, hasta inclusivo). */
function flujos(desde, hasta, M) {
  var f = {}, divs = 0;
  BLOQUES.forEach(function (b) { f[b.k] = 0; });
  S.mov.forEach(function (m) {
    if (!(m.fecha > desde && m.fecha <= hasta)) return;
    var v = clpDe(m, M.tc), bc = bloqueDeCuenta(m.cuenta), a = activoDe(m.plataforma, m.activo), ba = a ? a.bloque : bc;
    switch (m.tipo) {
      case "Aporte": case "Depósito": case "Compra USD": f[bc] += v; break;
      case "Rescate": case "Retiro": case "Venta USD": f[bc] -= v; break;
      case "Traspaso": f[bc] += n(m.monto); break;
      case "Compra": if (ba !== bc) { f[ba] += v; f[bc] -= v; } break;
      case "Venta": if (ba !== bc) { f[ba] -= v; f[bc] += v; } break;
      case "Dividendo": divs += v; if (ba !== bc) { f[ba] -= v; f[bc] += v; } break;
    }
  });
  delete f[""]; delete f["undefined"];
  var tot = 0; BLOQUES.forEach(function (b) { tot += f[b.k] || 0; });
  return { porBloque: f, total: tot, dividendos: divs };
}

function totalCierre(c) { var t = 0; BLOQUES.forEach(function (b) { t += n(c[b.c]); }); return t; }
function flujoCierre(c) { var t = 0; BLOQUES.forEach(function (b) { t += n(c["f_" + b.c]); }); return t; }

function serie(M) {
  var cs = M.cierres, out = [];
  cs.forEach(function (c, i) {
    var v = totalCierre(c), f = flujoCierre(c), prev = i ? out[i - 1] : null, rr = null;
    if (prev && prev.valor + 0.5 * f) rr = (v - prev.valor - f) / (prev.valor + 0.5 * f);
    out.push({ fecha: c.fecha, valor: v, flujo: f, div: n(c.dividendos), r: rr, pat: v + n(c.depto_uf) * n(c.uf), perim: n(c.nucleo) + n(c.renta) + n(c.fire), real: true });
  });
  var ult = cs[cs.length - 1];
  if (!ult || ult.fecha < M.hoy) {
    var fl = flujos(ult ? ult.fecha : "0000", M.hoy, M), prev2 = out[out.length - 1], rr2 = null;
    if (prev2 && prev2.valor + 0.5 * fl.total) rr2 = (M.total - prev2.valor - fl.total) / (prev2.valor + 0.5 * fl.total);
    out.push({ fecha: M.hoy, valor: M.total, flujo: fl.total, div: fl.dividendos, r: rr2, pat: M.patrimonio, perim: M.lf.perim, real: false });
  }
  var idx = 100, max = 100;
  out.forEach(function (x) { if (x.r != null) idx *= 1 + x.r; x.indice = idx; max = Math.max(max, idx); x.caida = idx / max - 1; });
  return out;
}

function alertas(M) {
  var A = [], viejos = [], tE = par("techo_especulativo", 0.05);
  M.pos.forEach(function (p) {
    if (p.cantidad <= 0) return;
    if (p.techo != null && p.pesoPlat > p.techo) A.push({ g: 2, t: p.ticker + " pesa " + pct(p.pesoPlat) + " de " + p.plataforma, d: "Techo " + pct(p.techo, 0) + ". Corrígelo con aportes nuevos a otras posiciones antes que vendiendo.", ir: "pos:" + p.id });
    if (p.objetivo && p.pesoCarril != null && p.pesoCarril > p.objetivo + 0.05) A.push({ g: 1, t: p.ticker + " es " + pct(p.pesoCarril, 0) + " del carril renta", d: "Objetivo " + pct(p.objetivo, 0) + ". Las compras nuevas deberían ir a otras posiciones del carril.", ir: "pos:" + p.id });
    if (/vender/i.test(p.rol)) A.push({ g: 1, t: p.ticker + " está marcado para vender", d: "Sigue en cartera con " + millones(p.clp) + ". Decide y registra la venta, o cambia su rol.", ir: "pos:" + p.id });
    if (p.precioViejo && viejos.indexOf(p.ticker) < 0) viejos.push(p.ticker);
  });
  if (viejos.length === 1) { var pv = M.pos.filter(function (p) { return p.ticker === viejos[0] && p.cantidad > 0; })[0]; A.push({ g: 0, t: "Precio de " + viejos[0] + " desactualizado", d: pv && pv.fechaPrecio ? "Último precio del " + fechaCorta(pv.fechaPrecio) + ". Corrígelo a mano o actualiza precios en Ajustes." : "Sin precio.", ir: pv ? "pos:" + pv.id : "" }); }
  else if (viejos.length > 1) A.push({ g: 0, t: viejos.length + " precios desactualizados", d: viejos.join(", ") + ". Actualiza precios en Ajustes; si siguen así, revisa la hoja Registro.", ir: "vista:ajustes" });
  if (M.lf.perim && M.espec / M.lf.perim > tE) A.push({ g: 2, t: "Bolsillo especulativo en " + pct(M.espec / M.lf.perim), d: "Techo " + pct(tE, 0) + " del perímetro de libertad financiera.", ir: "" });
  M.ctas.forEach(function (c) {
    if (c.viejo) A.push({ g: 0, t: "Saldo de " + c.cuenta + " desactualizado", d: c.saldo ? "Último saldo del " + fechaCorta(c.saldo.fecha) + "." : "Sin saldo informado.", ir: "cta:" + c.cuenta });
    if (c.vigente && c.valor < -0.5) A.push({ g: 2, t: c.cuenta + " queda negativa", d: "Revisa los movimientos posteriores al último saldo o actualiza el saldo.", ir: "cta:" + c.cuenta });
  });
  A.sort(function (a, b) { return b.g - a.g; });
  return A;
}

/* ================================================================ gráficos (SVG) */
function ticks(min, max, k) {
  if (max === min) { max = min + 1; }
  var paso = (max - min) / (k || 4), mag = Math.pow(10, Math.floor(Math.log10(paso))), r = paso / mag;
  paso = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  var a = Math.floor(min / paso) * paso, out = [];
  for (var v = a; v <= max + paso * 0.5; v += paso) out.push(v);
  return out;
}
function graficoLinea(series, etiquetas, opt) {
  opt = opt || {};
  var W = 340, H = opt.alto || 170, L = 46, R = 8, T = 10, B = 22;
  var todos = []; series.forEach(function (s) { s.v.forEach(function (x) { if (x != null) todos.push(x); }); });
  if (!todos.length) return "";
  var mn = Math.min.apply(null, todos), mx = Math.max.apply(null, todos);
  if (opt.desdeCero) mn = Math.min(0, mn);
  var tk = ticks(mn, mx, 4); mn = tk[0]; mx = tk[tk.length - 1];
  var nx = etiquetas.length, X = function (i) { return L + (nx < 2 ? (W - L - R) / 2 : i * (W - L - R) / (nx - 1)); };
  var Y = function (v) { return T + (H - T - B) * (1 - (v - mn) / (mx - mn || 1)); };
  var h = '<svg class="graf" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opt.titulo || "Gráfico") + '">';
  tk.forEach(function (v) { h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="eje"/><text x="' + (L - 6) + '" y="' + (Y(v) + 3.5) + '" text-anchor="end" class="et">' + esc(opt.fmt ? opt.fmt(v) : v) + "</text>"; });
  var cada = Math.max(1, Math.ceil(nx / 6));
  etiquetas.forEach(function (e, i) { if (i % cada === 0 || i === nx - 1) { if (i !== nx - 1 && nx - 1 - i < cada * 0.6) return; h += '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="' + (i === nx - 1 && nx > 1 ? "end" : i === 0 && nx > 1 ? "start" : "middle") + '" class="et">' + esc(e) + "</text>"; } });
  series.forEach(function (s) {
    var d = "", ult = null;
    s.v.forEach(function (v, i) { if (v == null) return; d += (d ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); ult = i; });
    if (s.area && ult != null) h += '<path d="' + d + "L" + X(ult) + " " + Y(mn) + "L" + X(0) + " " + Y(mn) + 'Z" fill="' + s.color + '" opacity=".12"/>';
    h += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.grosor || 2.2) + '" stroke-linejoin="round" stroke-linecap="round"' + (s.punteada ? ' stroke-dasharray="4 4"' : "") + "/>";
    if (ult != null) h += '<circle cx="' + X(ult) + '" cy="' + Y(s.v[ult]) + '" r="3.5" fill="' + s.color + '"/>';
  });
  return h + "</svg>";
}
function graficoBarras(vals, etiquetas, opt) {
  opt = opt || {};
  var W = 340, H = opt.alto || 140, L = 40, R = 6, T = 8, B = 22;
  var mx = Math.max.apply(null, vals.concat([1])), tk = ticks(0, mx, 3); mx = tk[tk.length - 1];
  var nx = vals.length, bw = (W - L - R) / nx;
  var Y = function (v) { return T + (H - T - B) * (1 - v / mx); };
  var h = '<svg class="graf" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opt.titulo || "Gráfico") + '">';
  tk.forEach(function (v) { h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="eje"/><text x="' + (L - 5) + '" y="' + (Y(v) + 3.5) + '" text-anchor="end" class="et">' + esc(opt.fmt ? opt.fmt(v) : v) + "</text>"; });
  vals.forEach(function (v, i) {
    var x = L + i * bw + bw * 0.18, w = bw * 0.64;
    if (v > 0) h += '<rect x="' + x.toFixed(1) + '" y="' + Y(v).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (Y(0) - Y(v)).toFixed(1) + '" rx="2.5" fill="' + (opt.color || "var(--pirita)") + '"/>';
    if (i % Math.max(1, Math.ceil(nx / 6)) === 0 || i === nx - 1) h += '<text x="' + (x + w / 2) + '" y="' + (H - 6) + '" text-anchor="middle" class="et">' + esc(etiquetas[i]) + "</text>";
  });
  return h + "</svg>";
}
function barraBloques(M) {
  var h = '<div class="barra-bloques" aria-hidden="true">';
  BLOQUES.forEach(function (b) { var v = M.bloques[b.k] || 0; if (v > 0) h += '<span style="flex:' + v + ";background:" + b.col + '"></span>'; });
  return h + "</div>";
}

/* ================================================================ piezas de interfaz */
var ICON = {
  ojo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  ojoNo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 21v-5h-5"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>',
  flecha: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  cerrar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
};
function kv(a, b, cls) { return '<div class="kv' + (cls ? " " + cls : "") + '"><span>' + a + '</span><b class="num">' + b + "</b></div>"; }
function tarjeta(titulo, cuerpo, info, extra) { return '<section class="hoja">' + (titulo ? '<div class="hoja-cab"><h2>' + titulo + "</h2>" + (info ? '<button class="mini-icono" data-act="info" data-v="' + info + '" aria-label="Qué muestra y cómo se calcula">' + ICON.info + "</button>" : "") + "</div>" : "") + cuerpo + (extra || "") + "</section>"; }
function vacioTxt(t) { return '<p class="vacio">' + t + "</p>"; }
function cabecera(titulo, sub) {
  return '<header class="cab"><div><h1>' + titulo + "</h1>" + (sub ? '<p class="cab-sub">' + sub + "</p>" : "") + '</div><div class="cab-acc">' +
    '<span id="sync" class="sync"></span><button class="boton-icono claro" data-act="ojo" aria-label="' + (pref.ocultar ? "Mostrar montos" : "Ocultar montos") + '">' + (pref.ocultar ? ICON.ojoNo : ICON.ojo) + "</button></div></header>";
}
function filaItem(titulo, sub, valor, extra, act, v, color) {
  return '<button class="item" data-act="' + act + '" data-v="' + esc(v) + '">' + (color ? '<i class="punto" style="background:' + color + '"></i>' : "") +
    '<span class="item-txt"><b>' + titulo + "</b><small>" + sub + '</small></span><span class="item-val"><b class="num">' + valor + "</b>" + (extra ? "<small>" + extra + "</small>" : "") + "</span></button>";
}
function colorBloque(k) { for (var i = 0; i < BLOQUES.length; i++) if (BLOQUES[i].k === k) return BLOQUES[i].col; return "var(--tinta-3)"; }

/* ================================================================ vistas */
function render() {
  var app = $("app");
  if (!app) return;
  var hayDatos = S.mov.length || S.cta.length;
  if (!conn && !hayDatos) { app.innerHTML = vistaBienvenida(); marcarNav(); pintarSync(); return; }
  var v = ui.vista, h = "";
  if (v === "inicio") h = vistaInicio();
  else if (v === "cartera") h = vistaCartera();
  else if (v === "historia") h = vistaHistoria();
  else if (v === "ajustes") h = vistaAjustes();
  app.innerHTML = h + '<p class="pie">Patrimonio ' + VERSION + " · " + (conn ? "conectada a tu planilla" : "sin conectar: datos solo en este celular") + "</p>";
  marcarNav(); pintarSync();
}
function marcarNav() {
  var bs = document.querySelectorAll("#nav [data-vista]");
  for (var i = 0; i < bs.length; i++) { var on = bs[i].getAttribute("data-vista") === ui.vista; bs[i].classList.toggle("activo", on); if (on) bs[i].setAttribute("aria-current", "page"); else bs[i].removeAttribute("aria-current"); }
}

function vistaBienvenida() {
  return '<header class="portada"><div class="portada-barra"><span class="marca">Patrimonio</span><span id="sync" class="sync"></span></div>' +
    '<p class="rotulo">Tu planilla de inversiones, en el bolsillo</p><p class="cifra-hero" style="font-size:30px">Conecta tu planilla</p></header>' +
    tarjeta("Cómo conectarla", '<p class="txt">La forma más simple: en Apps Script ejecuta la función <b>enviarEnlace</b> y abre en este celular el enlace que te llega por correo.</p>' +
      '<p class="txt">O pega aquí la URL de la aplicación web (termina en <code>/exec</code>) y la clave que muestra <b>verClave</b>.</p>' + formConexion()) +
    tarjeta("", '<p class="txt q">Los datos se guardan en tu planilla de Google. Este celular guarda una copia para que la app funcione sin señal; lo que anotes sin conexión se envía solo cuando vuelva.</p>');
}
function formConexion() {
  return '<div class="form"><label>URL de la aplicación web<input id="c-url" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
    '<label>Clave<input id="c-clave" autocomplete="off" placeholder="patrimonio-…"></label><button class="btn" data-act="conectar">Conectar</button></div>';
}

function vistaInicio() {
  var M = modelo(), lf = M.lf, sr = serie(M), ultReal = null;
  sr.forEach(function (x) { if (x.real) ultReal = x; });
  var anio = String(M.hoy).slice(0, 4), base0 = null;
  sr.forEach(function (x) { if (x.fecha < anio + "-01-01") base0 = x; });
  var ytd = base0 ? sr[sr.length - 1].indice / base0.indice - 1 : null;
  var h = '<header class="portada"><div class="portada-barra"><div class="corte"><span>' + fechaCorta(M.hoy) + "</span><span>US$1 = " + NF2.format(M.tc) + "</span><span>UF " + NF2.format(M.uf) + "</span></div>" +
    '<div class="cab-acc"><span id="sync" class="sync"></span><button class="boton-icono" data-act="ojo" aria-label="' + (pref.ocultar ? "Mostrar montos" : "Ocultar montos") + '">' + (pref.ocultar ? ICON.ojoNo : ICON.ojo) + "</button></div></div>" +
    '<p class="rotulo">Patrimonio neto</p><p class="cifra-hero num">' + pesos(M.patrimonio) + "</p>" +
    (ytd != null ? '<p class="variacion ' + claseSigno(ytd) + '">' + pctSigno(ytd) + "<small>rentabilidad " + anio + " (sin aportes)</small></p>" : "") +
    '<div class="desc"><div><small>Inversiones</small><b class="num">' + pesos(M.total) + '</b></div><div><small>Departamento neto</small><b class="num">' + pesos(M.depto) + "</b></div></div>" +
    '<div class="atajos"><button data-act="form" data-v="aporte">Aporte a Fintual</button><button data-act="form" data-v="operacion">Compra o venta</button><button data-act="form" data-v="saldos">Actualizar saldos</button></div></header>';
  /* libertad financiera */
  var llega = lf.anios == null ? "—" : lf.anios === 0 ? "ya" : "a los " + Math.round(lf.edadLlega) + " años";
  h += tarjeta("Libertad financiera",
    '<div class="lf"><div class="lf-num"><b class="num">' + pct(lf.avance) + '</b><small>del capital objetivo</small></div><div class="prog"><span style="width:' + Math.min(100, lf.avance * 100).toFixed(2) + '%"></span></div></div>' +
    kv("Perímetro invertido" + (lf.incluyeJub ? " (con APV)" : ""), pesos(lf.perim)) + kv("Capital objetivo", pesos(lf.objetivo)) +
    kv("Con " + pesosSin(lf.pmt) + " al mes y " + pct(lf.r, 0) + " real", "llegas " + llega) +
    kv("Para llegar a los " + lf.edadObj + " años", pesos(lf.aporteReq) + " al mes", "fuerte") +
    kv("Dividendos netos esperados", pesos(M.div.estimado / 12) + " al mes") +
    '<p class="nota">La renta pasiva de hoy cubre ' + pct(lf.gasto ? (M.div.estimado / 12 + lf.rentaDepto) / lf.gasto : 0) + " del gasto objetivo, contando el arriendo neto del departamento.</p>", "lf");
  /* asignación */
  var lista = "";
  BLOQUES.forEach(function (b) { var v = M.bloques[b.k] || 0; lista += filaItem(b.k, pct(M.total ? v / M.total : 0) + " de las inversiones", pesos(v), "", "bloque", b.k, b.col); });
  h += tarjeta("Dónde está tu plata", barraBloques(M) + '<div class="lista">' + lista + "</div>", "bloques");
  /* alertas */
  if (M.alertas.length) {
    var al = "";
    M.alertas.slice(0, ui.verAlertas ? 99 : 4).forEach(function (a) {
      al += '<button class="alerta g' + a.g + '" data-act="ir" data-v="' + esc(a.ir) + '">' + ICON.alerta + '<span><b>' + esc(a.t) + "</b><small>" + esc(a.d) + "</small></span></button>";
    });
    if (M.alertas.length > 4 && !ui.verAlertas) al += '<button class="btn quieto bloque" data-act="ver-alertas">Ver las ' + M.alertas.length + " alertas</button>";
    h += tarjeta("Para revisar", '<div class="alertas">' + al + "</div>", "alertas");
  }
  /* evolución corta */
  var ult = sr.slice(-13);
  h += tarjeta("Evolución", graficoLinea([{ v: ult.map(function (x) { return x.valor; }), color: "var(--lapis)", area: true }], ult.map(function (x) { return x.real ? mesCorto(x.fecha) : "hoy"; }), { fmt: function (v) { return pref.ocultar ? "" : millones(v); }, titulo: "Inversiones por mes" }) +
    kv("Último cierre", ultReal ? fechaLarga(ultReal.fecha) : "—") + kv("Desde el último cierre", (sr[sr.length - 1].r != null ? pctSigno(sr[sr.length - 1].r) : "—") + " · aportes " + pesosSin(sr[sr.length - 1].flujo)),
    "evolucion", '<button class="btn quieto bloque" data-act="vista" data-v="historia">Ver historia</button>');
  /* dividendos */
  var meses = [], vals = [], d0 = aFecha(M.hoy);
  for (var i = 11; i >= 0; i--) { var dd = new Date(d0.getFullYear(), d0.getMonth() - i, 1), k = dd.getFullYear() + "-" + pad(dd.getMonth() + 1); meses.push(MESC[dd.getMonth()]); vals.push(M.div.porMes[k] || 0); }
  h += tarjeta("Dividendos", graficoBarras(vals, meses, { fmt: function (v) { return pref.ocultar ? "" : millones(v); }, titulo: "Dividendos netos por mes" }) +
    kv("Cobrados en 12 meses", pesos(M.div.cobrados)) + kv("Esperados con la cartera actual", pesos(M.div.estimado) + " al año"), "dividendos");
  /* últimos movimientos */
  var ms = S.mov.slice().sort(ordenMov).slice(0, 5);
  h += tarjeta("Últimos movimientos", '<div class="lista">' + ms.map(itemMov).join("") + "</div>", "", '<button class="btn quieto bloque" data-act="vista-mov">Ver todos</button>');
  return h;
}
function ordenMov(a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.actualizado || "") < (b.actualizado || "") ? 1 : -1; }
function itemMov(m) {
  var sign = { "Rescate": -1, "Retiro": -1, "Compra": -1, "Venta USD": -1 }[m.tipo] || 1;
  var tit = m.tipo + " · " + (m.activo && m.activo !== "CLP" && m.activo !== "USD" && ["Compra", "Venta", "Apertura", "Dividendo"].indexOf(m.tipo) >= 0 ? m.activo : m.cuenta || m.plataforma);
  var sub = fechaCorta(m.fecha) + " · " + m.plataforma + (m.cantidad && ["Compra", "Venta", "Apertura"].indexOf(m.tipo) >= 0 ? " · " + num(m.cantidad) + " a " + (m.moneda === "USD" ? "US$" + NF2.format(n(m.precio)) : "$" + num(m.precio, 2)) : "");
  var val = m.tipo === "Traspaso" || m.tipo === "Ajuste" ? monto(m.monto, m.moneda) : (sign < 0 ? "−" : "+") + monto(Math.abs(n(m.monto)), m.moneda).replace(/^−/, "");
  return filaItem(esc(tit), esc(sub), val, "", "mov", m.id);
}

function vistaCartera() {
  var M = modelo(), seg = ui.seg.cartera, h = cabecera("Cartera", "Inversiones " + pesos(M.total));
  h += '<div class="seg" role="tablist">' + [["bloques", "Por bloque"], ["plataformas", "Por plataforma"], ["rentas", "Rentas"]].map(function (s) {
    return '<button role="tab" aria-selected="' + (seg === s[0]) + '" data-act="seg" data-v="cartera:' + s[0] + '">' + s[1] + "</button>"; }).join("") + "</div>";
  var items = [];
  M.ctas.forEach(function (c) { if (c.vigente || Math.abs(c.valor) > 0.5) items.push({ k: "cta", id: c.cuenta, t: c.cuenta, sub: c.plataforma + " · " + (c.c.instrumento || ""), clp: c.clp, valor: c.valor, mon: c.moneda, bloque: c.bloque, plat: c.plataforma, ex: c.plusvalia != null && c.aportes > 0 ? pctSigno(c.plusvalia / c.aportes) : c.viejo ? "saldo antiguo" : "", exc: c.plusvalia != null ? claseSigno(c.plusvalia) : "", viejo: c.viejo }); });
  M.pos.forEach(function (p) { if (p.cantidad > 0) items.push({ k: "pos", id: p.id, t: p.ticker, sub: p.plataforma + " · " + p.rol, clp: p.clp, valor: p.valor, mon: p.moneda, bloque: p.bloque, plat: p.plataforma, ex: pctSigno(p.ganPct), exc: claseSigno(p.gan) }); });
  if (seg === "rentas") return h + vistaRentas(M);
  var grupos = seg === "bloques" ? BLOQUES.map(function (b) { return b.k; }) : PLATAFORMAS;
  grupos.forEach(function (g) {
    var its = items.filter(function (x) { return (seg === "bloques" ? x.bloque : x.plat) === g; }).sort(function (a, b) { return b.clp - a.clp; });
    if (!its.length) return;
    var tot = 0; its.forEach(function (x) { tot += x.clp; });
    var cuerpo = its.map(function (x) {
      var val = x.mon === "USD" ? usd(x.valor) : pesos(x.clp);
      return filaItem(esc(x.t), esc(x.sub), val, '<span class="' + x.exc + '">' + esc(x.ex) + "</span>" + (x.mon === "USD" ? " · " + pesos(x.clp) : ""), x.k, x.id);
    }).join("");
    h += '<section class="hoja"><div class="hoja-cab"><h2><i class="punto" style="background:' + (seg === "bloques" ? colorBloque(g) : "var(--lapis)") + '"></i>' + esc(g) + '</h2><span class="num fuerte">' + pesos(tot) + '</span></div><p class="sub">' + pct(M.total ? tot / M.total : 0) + " de las inversiones</p>" + '<div class="lista">' + cuerpo + "</div></section>";
  });
  return h;
}
function vistaRentas(M) {
  var ps = M.pos.filter(function (p) { return p.cantidad > 0; }).sort(function (a, b) { return b.divNetoClp - a.divNetoClp; });
  var tot = 0; ps.forEach(function (p) { tot += p.divNetoClp; });
  var h = tarjeta("Dividendos esperados", kv("Al año, netos", pesos(tot)) + kv("Al mes", pesos(tot / 12)) + kv("Rendimiento sobre el valor bursátil", pct(tot / (ps.reduce(function (s, p) { return s + p.clp; }, 0) || 1), 2)), "rentas");
  var cuerpo = ps.map(function (p) {
    return filaItem(esc(p.ticker), esc(p.plataforma + " · rendimiento " + pct(p.rend, 2)), pesos(p.divNetoClp), p.divAnual ? (p.moneda === "USD" ? "US$" : "$") + num(p.divAnual, 2) + " por acción" : "sin dividendo", "pos", p.id);
  }).join("");
  h += tarjeta("Por posición", '<div class="lista">' + cuerpo + "</div>");
  var porT = {}; S.mov.forEach(function (m) { if (m.tipo === "Dividendo" && m.fecha >= sumarDias(M.hoy, -365)) porT[m.activo] = (porT[m.activo] || 0) + clpDe(m, M.tc); });
  var ks = Object.keys(porT).sort(function (a, b) { return porT[b] - porT[a]; });
  h += tarjeta("Cobrados en los últimos 12 meses", ks.length ? ks.map(function (k) { return kv(esc(k), pesos(porT[k])); }).join("") + kv("Total", pesos(M.div.cobrados), "fuerte") : vacioTxt("Sin dividendos en el período."));
  return h;
}

function vistaHistoria() {
  var M = modelo(), seg = ui.seg.historia, h = cabecera("Historia");
  h += '<div class="seg" role="tablist">' + [["evolucion", "Evolución"], ["movimientos", "Movimientos"], ["cierres", "Cierres"]].map(function (s) {
    return '<button role="tab" aria-selected="' + (seg === s[0]) + '" data-act="seg" data-v="historia:' + s[0] + '">' + s[1] + "</button>"; }).join("") + "</div>";
  if (seg === "movimientos") return h + vistaMovimientos();
  var sr = serie(M), et = sr.map(function (x) { return x.real ? mesCorto(x.fecha) : "hoy"; });
  if (seg === "cierres") {
    var filas = sr.slice().reverse().map(function (x) {
      return '<button class="item" data-act="cierre" data-v="' + esc(x.real ? x.fecha : "") + '"><span class="item-txt"><b>' + (x.real ? mesAnio(x.fecha) : "Hoy (sin cerrar)") + "</b><small>aportes " + millones(x.flujo) + " · div. " + millones(x.div) + '</small></span><span class="item-val"><b class="num">' + pesos(x.valor) + '</b><small class="' + claseSigno(x.r) + '">' + (x.r == null ? "—" : pctSigno(x.r)) + "</small></span></button>";
    }).join("");
    return h + tarjeta("Cierres mensuales", '<div class="lista">' + filas + "</div>", "cierres", '<button class="btn bloque" data-act="form" data-v="cierre">Cerrar mes</button>');
  }
  h += tarjeta("Inversiones y aportes", graficoLinea([
    { v: sr.map(function (x) { return x.valor; }), color: "var(--lapis)", area: true },
    { v: (function () { var acc = sr.length ? sr[0].valor : 0; return sr.map(function (x, i) { if (i) acc += x.flujo; return acc; }); })(), color: "var(--aportes)", punteada: true, grosor: 1.8 }
  ], et, { fmt: function (v) { return pref.ocultar ? "" : millones(v); }, titulo: "Inversiones y aportes acumulados", alto: 190 }) +
    '<p class="leyenda"><span><i style="background:var(--lapis)"></i>Valor de las inversiones</span><span><i style="background:var(--aportes)"></i>Valor inicial más aportes</span></p>', "evolucion");
  h += tarjeta("Rentabilidad (base 100)", graficoLinea([{ v: sr.map(function (x) { return x.indice; }), color: "var(--sube)" }], et, { fmt: function (v) { return num(v, 0); }, titulo: "Índice de rentabilidad" }) +
    kv("Acumulada desde " + (sr.length ? mesAnio(sr[0].fecha) : "—"), sr.length ? pctSigno(sr[sr.length - 1].indice / 100 - 1) : "—") +
    kv("Caída desde el máximo", sr.length ? pct(sr[sr.length - 1].caida) : "—"), "rentabilidad");
  h += tarjeta("Patrimonio neto", graficoLinea([{ v: sr.map(function (x) { return x.pat; }), color: "var(--pirita)" }], et, { fmt: function (v) { return pref.ocultar ? "" : millones(v); }, titulo: "Patrimonio neto" }));
  return h;
}
function vistaMovimientos() {
  var f = ui.filtro, t = f.texto.toLowerCase();
  var ms = S.mov.filter(function (m) {
    if (f.plat && m.plataforma !== f.plat) return false;
    if (f.tipo && m.tipo !== f.tipo) return false;
    if (t && (m.activo + " " + m.cuenta + " " + m.nota + " " + m.tipo).toLowerCase().indexOf(t) < 0) return false;
    return true;
  }).sort(ordenMov);
  var h = '<div class="filtros"><input id="f-texto" type="search" placeholder="Buscar (ticker, objetivo, nota)" value="' + esc(f.texto) + '">' +
    '<select id="f-plat"><option value="">Todas las plataformas</option>' + PLATAFORMAS.map(function (p) { return "<option" + (p === f.plat ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select>" +
    '<select id="f-tipo"><option value="">Todos los tipos</option>' + TIPOS.map(function (p) { return "<option" + (p === f.tipo ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></div>";
  var lim = ui.limite;
  h += '<section class="hoja"><p class="sub">' + ms.length + plural(ms.length, " movimiento", " movimientos") + '</p><div class="lista">' + (ms.length ? ms.slice(0, lim).map(itemMov).join("") : vacioTxt("Nada que mostrar con estos filtros.")) + "</div>" +
    (ms.length > lim ? '<button class="btn quieto bloque" data-act="mas">Mostrar más</button>' : "") + "</section>";
  return h;
}

function vistaAjustes() {
  var M = modelo(), h = cabecera("Ajustes");
  var est = conn ? kv("Estado", textoSync()) + kv("Última sincronización", ultimaSync ? fechaCorta(isoDe(new Date(ultimaSync))) + " · " + hm(ultimaSync) : "—") + (errSync ? '<p class="nota error">' + esc(errSync) + "</p>" : "") +
    '<div class="botones"><button class="btn" data-act="sync">Sincronizar ahora</button><button class="btn quieto" data-act="precios">Actualizar precios</button></div><button class="btn quieto bloque peligro" data-act="desconectar">Desconectar este celular</button>'
    : '<p class="txt">Este celular no está conectado a la planilla.</p>' + formConexion();
  h += tarjeta("Planilla de Google", est, "conexion");
  var precios = S.pre.slice().sort(function (a, b) { return a.ticker < b.ticker ? -1 : 1; }).map(function (p) {
    var viejo = !p.fecha || dias(p.fecha, M.hoy) > par("dias_precio_viejo", 5);
    return filaItem(esc(p.ticker), esc((p.fuente || "sin fuente") + " · " + fechaCorta(p.fecha)), (p.moneda === "USD" ? "US$" + NF2.format(n(p.precio)) : "$" + num(p.precio, 2)), viejo ? '<span class="baja">desactualizado</span>' : "", "precio", p.ticker);
  }).join("");
  h += tarjeta("Precios", '<p class="sub">Se actualizan solos cada día a las 9:00 y a las 19:00. Toca uno para corregirlo a mano.</p><div class="lista">' + precios + "</div>", "precios");
  var ps = S.par.map(function (p) { return filaItem(esc(etiquetaPar(p.clave)), esc(p.nota || ""), esc(valorPar(p)), "", "par", p.clave); }).join("");
  h += tarjeta("Supuestos", '<div class="lista">' + ps + "</div>");
  var cs = S.cta.slice().sort(function (a, b) { return n(a.orden) - n(b.orden); }).map(function (c) { return filaItem(esc(c.cuenta), esc(c.plataforma + " · " + c.bloque + " · " + c.estado), esc(c.regimen || ""), "", "editar-cta", c.cuenta); }).join("");
  h += tarjeta("Cuentas", '<div class="lista">' + cs + '</div><button class="btn quieto bloque" data-act="nueva-cta">Agregar cuenta</button>');
  var as = S.act.filter(function (a) { return a.estado !== "Cerrada"; }).map(function (a) { return filaItem(esc(a.ticker), esc(a.plataforma + " · " + a.rol + " · " + a.bloque), a.techo !== "" ? "techo " + pct(a.techo, 0) : "", "", "editar-act", a.id); }).join("");
  h += tarjeta("Activos vigentes", '<div class="lista">' + as + "</div>");
  h += tarjeta("Este celular", '<label class="interruptor"><input type="checkbox" id="p-ocultar"' + (pref.ocultarInicio ? " checked" : "") + '><span>Abrir con los montos ocultos</span></label>' +
    '<div class="botones"><button class="btn quieto" data-act="exportar">Descargar respaldo</button></div><p class="nota">El respaldo es un archivo con todas las tablas. La planilla de Google también guarda una copia automática el día 1 de cada mes.</p>');
  return h;
}
var ETQ = { fecha_nacimiento: "Fecha de nacimiento", edad_objetivo: "Edad objetivo", gasto_mensual: "Gasto mensual objetivo", tasa_retiro: "Tasa de retiro", retorno_real: "Retorno real esperado",
  aporte_mensual_lf: "Aporte mensual a libertad financiera", aporte_apv: "Aporte mensual APV-A", incluir_jubilacion: "Incluir APV en libertad financiera", techo_accion: "Techo por acción",
  techo_especulativo: "Techo del bolsillo especulativo", depto_valor_uf: "Departamento: valor", depto_deuda_uf: "Departamento: deuda", depto_renta_neta_uf: "Departamento: arriendo neto",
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

/* ================================================================ hojas (paneles inferiores) */
function abrirHoja(html, opt) {
  ui.pila.push({ html: html, opt: opt || {} });
  pintarHoja();
}
function pintarHoja() {
  var capa = $("capa"), top = ui.pila[ui.pila.length - 1];
  if (!top) { capa.innerHTML = ""; capa.classList.remove("visible"); document.body.classList.remove("con-hoja"); return; }
  capa.innerHTML = '<div class="fondo-hoja" data-act="cerrar-hoja"></div><div class="panel" role="dialog" aria-modal="true"><div class="asa"></div><button class="cerrar" data-act="cerrar-hoja" aria-label="Cerrar">' + ICON.cerrar + "</button>" + top.html + "</div>";
  capa.classList.add("visible"); document.body.classList.add("con-hoja");
  var p = capa.querySelector(".panel"); if (p) p.scrollTop = 0;
  if (top.opt.alAbrir) top.opt.alAbrir();
}
function cerrarHoja(todo) { if (todo) ui.pila = []; else ui.pila.pop(); pintarHoja(); if (!ui.pila.length) render(); }
function mostrarAviso(t) {
  var el = $("aviso"); if (!el) return;
  el.textContent = t; el.classList.add("visible");
  clearTimeout(mostrarAviso.t); mostrarAviso.t = setTimeout(function () { el.classList.remove("visible"); }, 4200);
}

/* ---------- detalle de posición */
function detallePos(id) {
  var M = modelo(), p = null; M.pos.forEach(function (x) { if (x.id === id) p = x; });
  if (!p) return;
  var m = p.moneda === "USD" ? usd : pesos, h = '<h2 class="h-titulo">' + esc(p.ticker) + '</h2><p class="sub">' + esc(p.nombre + " · " + p.plataforma) + "</p>";
  h += '<div class="grande num">' + (p.moneda === "USD" ? usd(p.valor) + ' <small>' + pesos(p.clp) + "</small>" : pesos(p.clp)) + '</div><p class="' + claseSigno(p.gan) + ' fuerte">' + (p.gan >= 0 ? "+" : "−") + m(Math.abs(p.gan)).replace(/^−/, "") + " (" + pctSigno(p.ganPct) + ")</p>";
  h += '<div class="bloque-kv">' + kv("Cantidad", num(p.cantidad, 6)) + kv("Costo promedio (con comisiones)", p.moneda === "USD" ? "US$" + NF2.format(p.costoProm) : "$" + num(p.costoProm, 2)) + kv("Costo total", m(p.costo)) +
    kv("Precio", (p.moneda === "USD" ? "US$" + NF2.format(p.precio) : "$" + num(p.precio, 2)) + " · " + fechaCorta(p.fechaPrecio)) + kv("Bloque", esc(p.bloque)) + kv("Rol", esc(p.rol)) +
    kv("Peso en " + esc(p.plataforma), pct(p.pesoPlat) + (p.techo != null ? " · techo " + pct(p.techo, 0) : "")) + (p.pesoCarril != null && p.objetivo != null ? kv("Peso en el carril renta", pct(p.pesoCarril) + " · objetivo " + pct(p.objetivo, 0)) : "") +
    kv("Dividendo anual por acción", p.divAnual ? (p.moneda === "USD" ? "US$" : "$") + num(p.divAnual, 4) + " · " + pct(p.rend, 2) : "sin dato") + kv("Dividendo neto esperado", pesos(p.divNetoClp) + " al año") + "</div>";
  h += '<div class="botones"><button class="btn" data-act="form" data-v="operacion" data-x="' + esc(p.plataforma + "|" + p.ticker) + '">Compra o venta</button><button class="btn quieto" data-act="form" data-v="dividendo" data-x="' + esc(p.plataforma + "|" + p.ticker) + '">Dividendo</button></div>';
  h += '<div class="botones"><button class="btn quieto" data-act="precio" data-v="' + esc(p.ticker) + '">Corregir precio</button><button class="btn quieto" data-act="editar-act" data-v="' + esc(p.id) + '">Editar activo</button></div>';
  var divs = S.mov.filter(function (x) { return x.tipo === "Dividendo" && x.plataforma === p.plataforma && x.activo === p.ticker; });
  var todos = p.movs.concat(divs).sort(ordenMov);
  h += '<h3 class="h-sec">Movimientos</h3><div class="lista">' + (todos.length ? todos.slice(0, 40).map(itemMov).join("") : vacioTxt("Sin movimientos.")) + "</div>";
  abrirHoja(h);
}

/* ---------- detalle de cuenta */
function detalleCta(nombre) {
  var M = modelo(), c = null; M.ctas.forEach(function (x) { if (x.cuenta === nombre) c = x; });
  if (!c) return;
  var m = c.moneda === "USD" ? usd : pesos;
  var h = '<h2 class="h-titulo">' + esc(c.cuenta) + '</h2><p class="sub">' + esc(c.plataforma + " · " + (c.c.instrumento || "") + " · " + (c.c.regimen || "")) + "</p>";
  h += '<div class="grande num">' + m(c.valor) + (c.moneda === "USD" ? " <small>" + pesos(c.clp) + "</small>" : "") + "</div>";
  h += '<div class="bloque-kv">' + kv("Último saldo informado", c.saldo ? m(c.saldo.valor) + " · " + fechaCorta(c.saldo.fecha) : "—") + kv("Movimientos posteriores", m(c.post)) +
    (c.aportes != null ? kv("Aportes netos (histórico)", pesos(c.aportes)) + kv("Plusvalía estimada", '<span class="' + claseSigno(c.plusvalia) + '">' + pesos(c.plusvalia) + "</span>") : "") +
    kv("Bloque", esc(c.bloque)) + (c.c.meta_uf ? kv("Meta", num(c.c.meta_uf, 0) + " UF · " + pct(c.clp / (n(c.c.meta_uf) * M.uf))) : "") + "</div>";
  if (c.viejo) h += '<p class="nota error">El saldo tiene más de ' + par("dias_saldo_viejo", 40) + " días. Actualízalo para que el valor sea confiable.</p>";
  h += '<div class="botones"><button class="btn" data-act="form" data-v="saldos" data-x="' + esc(c.cuenta) + '">Actualizar saldo</button>' + (c.tipo === "caja" ? '<button class="btn quieto" data-act="form" data-v="flujo" data-x="' + esc(c.plataforma) + '">Depósito o retiro</button>' : '<button class="btn quieto" data-act="form" data-v="aporte">Aporte</button>') + "</div>";
  if (c.saldos.length > 2) {
    var ss = c.saldos.slice(-24);
    h += '<h3 class="h-sec">Saldos informados</h3>' + graficoLinea([{ v: ss.map(function (s) { return n(s.valor); }), color: colorBloque(c.bloque), area: true }], ss.map(function (s) { return mesCorto(s.fecha); }), { fmt: function (v) { return pref.ocultar ? "" : c.moneda === "USD" ? num(v, 0) : millones(v); } });
  }
  h += '<h3 class="h-sec">Movimientos</h3><div class="lista">' + (c.movs.length ? c.movs.slice().sort(ordenMov).slice(0, 40).map(itemMov).join("") : vacioTxt("Sin movimientos.")) + "</div>";
  h += '<button class="btn quieto bloque" data-act="editar-cta" data-v="' + esc(c.cuenta) + '">Editar cuenta</button>';
  abrirHoja(h);
}

/* ---------- formularios */
function campo(id, et, val, opt) {
  opt = opt || {};
  var tipo = opt.tipo || "text", im = opt.im ? ' inputmode="' + opt.im + '"' : "";
  return '<label' + (opt.cls ? ' class="' + opt.cls + '"' : "") + ">" + et + '<input id="' + id + '" type="' + tipo + '"' + im + ' value="' + esc(val == null ? "" : val) + '"' + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : "") + (opt.lista ? ' list="' + opt.lista + '"' : "") + ' autocomplete="off"></label>';
}
function selector(id, et, opciones, val) {
  return "<label>" + et + '<select id="' + id + '">' + opciones.map(function (o) { var v = typeof o === "string" ? o : o[0], t = typeof o === "string" ? o : o[1]; return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select></label>";
}
function val(id) { var e = $(id); return e ? e.value : ""; }
function menuRegistrar() {
  var op = [["aporte", "Aporte a Fintual", "Reparte el depósito del mes entre objetivos y dólares."], ["operacion", "Compra o venta", "Acciones y ETF en Zesty, Racional o Fintual Acciones."],
    ["dividendo", "Dividendo", "Pago recibido, con la retención de EE. UU."], ["flujo", "Depósito, retiro o compra de dólares", "Plata que entra o sale de una corredora."],
    ["saldos", "Actualizar saldos", "Valor de cada objetivo de Fintual, APV-B y cajas."], ["precio", "Precio manual", "Si un precio no se actualizó solo."],
    ["cierre", "Cerrar mes", "Guarda la foto del mes para medir la rentabilidad."], ["libre", "Otro movimiento", "Rescate, traspaso, ajuste o apertura."]];
  abrirHoja('<h2 class="h-titulo">Registrar</h2><div class="lista">' + op.map(function (o) { return '<button class="item" data-act="form" data-v="' + o[0] + '"><span class="item-txt"><b>' + o[1] + "</b><small>" + o[2] + '</small></span><span class="flecha">' + ICON.flecha + "</span></button>"; }).join("") + "</div>");
}

function objetivosFintual() { return S.cta.filter(function (c) { return c.plataforma === "Fintual" && c.estado !== "Cerrada"; }).sort(function (a, b) { return n(a.orden) - n(b.orden); }); }
function fondoDe(cuenta) {
  var f = ""; S.mov.forEach(function (m) { if (m.cuenta === cuenta && m.tipo === "Aporte" && m.activo) f = m.activo; });
  if (!f) { var c = S.cta.filter(function (x) { return x.cuenta === cuenta; })[0]; f = c ? String(c.instrumento || "").replace(/\s*\(.*$/, "") : ""; }
  return f;
}
function formAporte() {
  var objs = objetivosFintual(), M = modelo();
  var h = '<h2 class="h-titulo">Aporte a Fintual</h2><p class="sub">Anota cuánto fue a cada objetivo. Los vacíos no se guardan.</p><div class="form">' + campo("a-fecha", "Fecha del depósito", hoyISO(), { tipo: "date" });
  h += '<button class="btn quieto bloque" data-act="copiar-aporte">Copiar el reparto del último depósito</button>';
  objs.forEach(function (c, i) { h += campo("a-" + i, esc(c.cuenta), "", { im: "numeric", ph: "$0", cls: "suma" }); });
  h += '<div class="fila2">' + campo("a-usd-clp", "Dólares: pesos pagados", "", { im: "numeric", ph: "$0", cls: "suma" }) + campo("a-usd-tc", "Tipo de cambio", inNum(M.tc, 2), { im: "decimal" }) + "</div>";
  h += campo("a-usd", "Dólares recibidos (Fintual Acciones)", "", { im: "decimal", ph: "US$0,00" });
  h += '<p class="total" id="a-total">Total: $0</p><button class="btn bloque" data-act="guardar-aporte">Guardar aporte</button></div>';
  abrirHoja(h, { alAbrir: function () { recalcAporte(); } });
}
function recalcAporte() {
  var objs = objetivosFintual(), t = 0;
  objs.forEach(function (c, i) { var v = pn(val("a-" + i), "clp"); if (v > 0) t += v; });
  var uc = pn(val("a-usd-clp"), "clp"), tc = pn(val("a-usd-tc"), "dec");
  if (uc > 0) { t += uc; var u = $("a-usd"); if (u && !u.dataset.tocado && tc > 0) u.value = inNum(Math.round(uc / tc * 100) / 100, 2); }
  var el = $("a-total"); if (el) el.textContent = "Total: " + pesosSin(t);
}
function copiarAporte() {
  var ap = S.mov.filter(function (m) { return m.plataforma === "Fintual" && m.tipo === "Aporte"; }).sort(ordenMov);
  if (!ap.length) return mostrarAviso("No hay aportes anteriores para copiar.");
  var f = ap[0].fecha, objs = objetivosFintual();
  objs.forEach(function (c, i) { var s = 0; ap.forEach(function (m) { if (m.fecha === f && m.cuenta === c.cuenta) s += n(m.monto); }); var e = $("a-" + i); if (e) e.value = s ? inNum(s, 0) : ""; });
  var usdMov = S.mov.filter(function (m) { return m.tipo === "Compra USD" && m.plataforma === "Fintual Acciones" && dias(f, m.fecha) >= 0 && dias(f, m.fecha) <= 7; })[0];
  if (usdMov) { $("a-usd-clp").value = inNum(usdMov.monto_clp, 0); $("a-usd").dataset.tocado = ""; }
  recalcAporte();
  mostrarAviso("Copiado el reparto del " + fechaCorta(f) + ". Ajusta lo que cambie.");
}
function guardarAporte() {
  var f = val("a-fecha"), objs = objetivosFintual(), k = 0, M = modelo();
  if (!f) return mostrarAviso("Falta la fecha.");
  objs.forEach(function (c, i) {
    var v = pn(val("a-" + i), "clp"); if (!(v > 0)) return;
    S.mov.push(nuevoMov({ fecha: f, plataforma: "Fintual", cuenta: c.cuenta, activo: fondoDe(c.cuenta), tipo: "Aporte", moneda: "CLP", monto: v, monto_clp: v }));
    k++;
  });
  var uc = pn(val("a-usd-clp"), "clp"), u = pn(val("a-usd"), "dec"), tc = pn(val("a-usd-tc"), "dec");
  if (uc > 0) {
    if (!(u > 0)) u = tc > 0 ? Math.round(uc / tc * 100) / 100 : 0;
    if (!(u > 0)) return mostrarAviso("Indica los dólares recibidos o el tipo de cambio.");
    S.mov.push(nuevoMov({ fecha: f, plataforma: "Fintual Acciones", cuenta: "Caja Fintual Acciones", activo: "USD", tipo: "Compra USD", moneda: "USD", monto: u, tc: Math.round(uc / u * 100) / 100, monto_clp: uc }));
    k++;
  }
  if (!k) return mostrarAviso("Anota al menos un monto.");
  cerrarHoja(true); guardar("Aporte guardado: " + k + plural(k, " movimiento.", " movimientos."));
}
function nuevoMov(o) {
  var b = { id: uid("a"), fecha: "", plataforma: "", cuenta: "", activo: "", tipo: "", cantidad: "", precio: "", comision: "", iva: "", retencion: "", moneda: "CLP", monto: "", tc: "", monto_clp: "", nota: "", actualizado: "" };
  return Object.assign(b, o);
}

function formOperacion(pre) {
  var p = (pre || "").split("|"), plat = p[0] || "Zesty", tk = p[1] || "";
  var h = '<h2 class="h-titulo">Compra o venta</h2><div class="form">' +
    '<div class="seg chico" role="tablist"><button role="tab" aria-selected="true" data-act="op-tipo" data-v="Compra" id="op-compra">Compra</button><button role="tab" aria-selected="false" data-act="op-tipo" data-v="Venta" id="op-venta">Venta</button></div>' +
    selector("o-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) + campo("o-tk", "Ticker", tk, { ph: "CMPC", lista: "o-lista" }) + '<datalist id="o-lista"></datalist>' +
    '<div class="fila2">' + campo("o-cant", "Cantidad", "", { im: "decimal" }) + campo("o-precio", "Precio unitario", "", { im: "decimal" }) + "</div>" +
    '<div class="fila2">' + campo("o-com", "Comisión", "", { im: "decimal", ph: "0" }) + campo("o-iva", "IVA", "", { im: "decimal", ph: "0" }) + "</div>" +
    campo("o-fecha", "Fecha", hoyISO(), { tipo: "date" }) + '<div id="o-nuevo"></div>' + campo("o-nota", "Nota (opcional)", "") +
    '<p class="total" id="o-total">Total: —</p><button class="btn bloque" data-act="guardar-op">Guardar</button></div>';
  abrirHoja(h, { alAbrir: function () { $("o-plat").dataset.tipo = "Compra"; listaTickers(); recalcOp(); } });
}
function listaTickers() {
  var plat = val("o-plat"), dl = $("o-lista"); if (!dl) return;
  dl.innerHTML = S.act.filter(function (a) { return a.plataforma === plat; }).map(function (a) { return '<option value="' + esc(a.ticker) + '">' + esc(a.nombre || "") + "</option>"; }).join("");
}
function recalcOp() {
  var plat = val("o-plat"), tk = val("o-tk").trim().toUpperCase(), a = activoDe(plat, tk), usdP = plat !== "Zesty";
  var nuevo = $("o-nuevo");
  if (nuevo) {
    if (tk && !a && !nuevo.dataset.tk) {
      nuevo.dataset.tk = tk;
      nuevo.innerHTML = '<div class="aviso-suave"><b>' + esc(tk) + " es nuevo en " + esc(plat) + '.</b> Completa sus datos:</div>' + campo("o-nombre", "Nombre", "") +
        selector("o-bloque", "Bloque", BLOQUES.map(function (b) { return b.k; }), plat === "Zesty" ? "Carril renta" : "Núcleo Racional") +
        selector("o-rol", "Rol", ["Carril renta", "Núcleo", "Núcleo dividendos", "Carril FIRE", "Bolsillo especulativo"], plat === "Zesty" ? "Carril renta" : "Núcleo") +
        campo("o-sim", "Símbolo en Yahoo Finance", plat === "Zesty" ? tk + ".SN" : tk);
    } else if ((a || !tk) && nuevo.dataset.tk) { nuevo.innerHTML = ""; nuevo.dataset.tk = ""; }
  }
  var q = pn(val("o-cant"), "dec"), pr = pn(val("o-precio"), usdP ? "dec" : "clp"), c = pn(val("o-com"), "dec") || 0, i = pn(val("o-iva"), "dec") || 0, venta = $("o-plat").dataset.tipo === "Venta";
  var t = q > 0 && pr > 0 ? q * pr + (venta ? -1 : 1) * (c + i) : NaN;
  var el = $("o-total"); if (el) el.textContent = isNaN(t) ? "Total: —" : (venta ? "Recibes: " : "Total a pagar: ") + (usdP ? "US$" + NF2.format(t) : pesosSin(t));
}
function guardarOp() {
  var plat = val("o-plat"), tk = val("o-tk").trim().toUpperCase(), usdP = plat !== "Zesty", venta = $("o-plat").dataset.tipo === "Venta";
  var q = pn(val("o-cant"), "dec"), pr = pn(val("o-precio"), usdP ? "dec" : "clp"), c = pn(val("o-com"), "dec") || 0, i = pn(val("o-iva"), "dec") || 0, f = val("o-fecha");
  if (!tk || !(q > 0) || !(pr > 0) || !f) return mostrarAviso("Completa ticker, cantidad, precio y fecha.");
  var a = activoDe(plat, tk);
  if (!a) {
    S.act.push({ id: plat + ":" + tk, ticker: tk, nombre: val("o-nombre") || tk, plataforma: plat, clase: usdP ? "Renta variable EE. UU." : "Renta variable Chile", moneda: usdP ? "USD" : "CLP",
      regimen: usdP ? "Extranjero (Global Complementario)" : "Art. 107 (presencia bursátil)", rol: val("o-rol") || "", bloque: val("o-bloque") || (usdP ? "Núcleo Racional" : "Carril renta"), estado: "Vigente", techo: "", objetivo: "", nota: "", actualizado: "" });
    if (!precioDe(tk)) S.pre.push({ ticker: tk, simbolo: val("o-sim") || (usdP ? tk : tk + ".SN"), nombre: val("o-nombre") || tk, moneda: usdP ? "USD" : "CLP", precio: pr, fecha: f, fuente: "Precio de compra", div_anual: "", base_div: "", actualizado: "" });
  }
  var t = q * pr + (venta ? -1 : 1) * (c + i), tc = tcVigente();
  S.mov.push(nuevoMov({ fecha: f, plataforma: plat, cuenta: CAJA[plat], activo: tk, tipo: venta ? "Venta" : "Compra", cantidad: q, precio: pr, comision: c, iva: i, moneda: usdP ? "USD" : "CLP", monto: Math.round(t * 100) / 100, monto_clp: usdP ? Math.round(t * tc) : Math.round(t), nota: val("o-nota") }));
  cerrarHoja(true); guardar((venta ? "Venta" : "Compra") + " de " + tk + " guardada.");
}

function formDividendo(pre) {
  var p = (pre || "").split("|"), plat = p[0] || "Zesty", tk = p[1] || "";
  var h = '<h2 class="h-titulo">Dividendo</h2><div class="form">' + selector("d-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) +
    campo("d-tk", "Ticker", tk, { lista: "d-lista" }) + '<datalist id="d-lista">' + S.act.filter(function (a) { return a.estado !== "Cerrada"; }).map(function (a) { return '<option value="' + esc(a.ticker) + '">'; }).join("") + "</datalist>" +
    campo("d-fecha", "Fecha de pago", hoyISO(), { tipo: "date" }) + campo("d-neto", "Monto neto recibido", "", { im: "decimal" }) + campo("d-ret", "Retención de EE. UU.", "", { im: "decimal", ph: "Se calcula sola en dólares" }) +
    '<p class="nota">En dólares, la retención se estima en 15% del bruto si la dejas vacía.</p><button class="btn bloque" data-act="guardar-div">Guardar dividendo</button></div>';
  abrirHoja(h);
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
  var plat = pre || "Zesty", M = modelo();
  var h = '<h2 class="h-titulo">Depósito, retiro o dólares</h2><div class="form">' + selector("fl-tipo", "Tipo", ["Depósito", "Retiro", "Compra USD", "Venta USD"], "Depósito") +
    selector("fl-plat", "Plataforma", ["Zesty", "Racional", "Fintual Acciones"], plat) + campo("fl-fecha", "Fecha", hoyISO(), { tipo: "date" }) +
    campo("fl-monto", "Monto en pesos", "", { im: "numeric" }) + '<div class="fila2">' + campo("fl-usd", "Dólares (si aplica)", "", { im: "decimal" }) + campo("fl-tc", "Tipo de cambio", inNum(M.tc, 2), { im: "decimal" }) + "</div>" +
    '<p class="nota">Depósito y retiro en Zesty: en pesos. En Racional y Fintual Acciones la caja es en dólares: anota los dólares y los pesos.</p><button class="btn bloque" data-act="guardar-flujo">Guardar</button></div>';
  abrirHoja(h);
}
function guardarFlujo() {
  var t = val("fl-tipo"), plat = val("fl-plat"), f = val("fl-fecha"), clp = pn(val("fl-monto"), "clp"), u = pn(val("fl-usd"), "dec"), tc = pn(val("fl-tc"), "dec");
  var usdCaja = plat !== "Zesty";
  if (!f || !(clp > 0 || u > 0)) return mostrarAviso("Completa la fecha y el monto.");
  if (usdCaja) {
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

function formSaldos(solo) {
  var M = modelo(), cs = M.ctas.filter(function (c) { return c.vigente && (!solo || c.cuenta === solo); }).sort(function (a, b) { return n(a.c.orden) - n(b.c.orden); });
  var h = '<h2 class="h-titulo">' + (solo ? "Actualizar saldo" : "Actualizar saldos") + '</h2><p class="sub">Copia el valor que muestra cada plataforma hoy. Lo que dejes vacío no cambia.</p><div class="form">' + campo("s-fecha", "Fecha del saldo", hoyISO(), { tipo: "date" });
  cs.forEach(function (c, i) {
    h += campo("s-" + i, esc(c.cuenta) + ' <small class="q">ahora ' + (c.moneda === "USD" ? "US$" + NF2.format(c.valor) : pesosSin(c.valor)) + (c.saldo ? " · saldo del " + fechaCorta(c.saldo.fecha) : "") + "</small>", "", { im: c.moneda === "USD" ? "decimal" : "numeric", ph: c.moneda === "USD" ? "US$" : "$" });
  });
  h += '<p class="nota">El saldo vale al cierre del día: los movimientos de esa misma fecha se consideran incluidos.</p><button class="btn bloque" data-act="guardar-saldos" data-x="' + esc(solo || "") + '">Guardar saldos</button></div>';
  abrirHoja(h);
}
function guardarSaldos(solo) {
  var M = modelo(), f = val("s-fecha"), k = 0, cs = M.ctas.filter(function (c) { return c.vigente && (!solo || c.cuenta === solo); }).sort(function (a, b) { return n(a.c.orden) - n(b.c.orden); });
  if (!f) return mostrarAviso("Falta la fecha.");
  cs.forEach(function (c, i) {
    var raw = val("s-" + i); if (!String(raw).trim()) return;
    var v = pn(raw, c.moneda === "USD" ? "dec" : "clp"); if (isNaN(v)) return;
    var id = c.cuenta + "|" + f, x = { id: id, fecha: f, cuenta: c.cuenta, valor: v, moneda: c.moneda, nota: "Desde la app", actualizado: "" }, j = -1;
    S.sal.forEach(function (s, q) { if (s.id === id) j = q; });
    if (j >= 0) S.sal[j] = x; else S.sal.push(x);
    k++;
  });
  if (!k) return mostrarAviso("No anotaste ningún saldo.");
  cerrarHoja(true); guardar(k + plural(k, " saldo actualizado.", " saldos actualizados."));
}

function formPrecio(tk) {
  var p = precioDe(tk) || { ticker: "", precio: "", moneda: "CLP", div_anual: "", simbolo: "" };
  var h = '<h2 class="h-titulo">Precio' + (tk ? " de " + esc(tk) : "") + '</h2><div class="form">' + (tk ? "" : campo("pr-tk", "Ticker", "", { lista: "pr-lista" }) + '<datalist id="pr-lista">' + S.pre.map(function (x) { return '<option value="' + esc(x.ticker) + '">'; }).join("") + "</datalist>") +
    campo("pr-precio", "Precio (" + (p.moneda === "USD" ? "US$" : "$") + ")", inNum(p.precio, 4), { im: "decimal" }) + campo("pr-fecha", "Fecha", hoyISO(), { tipo: "date" }) +
    campo("pr-div", "Dividendo anual por acción", inNum(p.div_anual, 4), { im: "decimal" }) + campo("pr-sim", "Símbolo en Yahoo Finance", p.simbolo || "") +
    '<label class="interruptor"><input type="checkbox" id="pr-fijo"' + (String(p.fuente).toLowerCase() === "fijo" ? " checked" : "") + '><span>Mantener fijo (no actualizar solo)</span></label>' +
    '<button class="btn bloque" data-act="guardar-precio" data-x="' + esc(tk || "") + '">Guardar precio</button></div>';
  abrirHoja(h);
}
function guardarPrecio(tk) {
  tk = tk || val("pr-tk").trim().toUpperCase();
  var p = precioDe(tk), usdP = p ? p.moneda === "USD" : false, v = pn(val("pr-precio"), usdP || tk === "USDCLP" || tk === "UF" ? "dec" : "clp");
  if (!tk || !(v > 0)) return mostrarAviso("Completa el ticker y el precio.");
  var d = pn(val("pr-div"), "dec");
  var x = Object.assign({}, p || { ticker: tk, simbolo: "", nombre: tk, moneda: "CLP", base_div: "" }, { precio: v, fecha: val("pr-fecha") || hoyISO(), fuente: $("pr-fijo").checked ? "fijo" : "Manual", div_anual: isNaN(d) ? "" : d, simbolo: val("pr-sim").trim(), actualizado: "" });
  if (p) S.pre[S.pre.indexOf(p)] = x; else S.pre.push(x);
  cerrarHoja(true); guardar("Precio de " + tk + " guardado.");
}

function formCierre() {
  var M = modelo(), hoy = M.hoy, d = aFecha(hoy), sug = d.getDate() <= 7 ? finMesAnterior(hoy) : hoy, ult = M.cierres[M.cierres.length - 1];
  var h = '<h2 class="h-titulo">Cerrar mes</h2><p class="sub">Guarda la foto de hoy en la hoja Cierres. Hazlo el primer día hábil del mes, después de actualizar saldos y antes de los aportes nuevos.</p><div class="form">' +
    campo("ci-fecha", "Fecha del cierre", sug, { tipo: "date" }) + "</div>";
  var fl = flujos(ult ? ult.fecha : "0000", hoy, M);
  h += '<div class="bloque-kv">' + BLOQUES.map(function (b) { return kv(b.k, pesos(M.bloques[b.k]) + ' <small class="q">flujo ' + pesosSin(fl.porBloque[b.k]) + "</small>"); }).join("") + kv("Total", pesos(M.total), "fuerte") + kv("Flujo externo desde " + (ult ? fechaCorta(ult.fecha) : "el inicio"), pesos(fl.total)) + kv("Dividendos del período", pesos(fl.dividendos)) + "</div>";
  if (M.alertas.some(function (a) { return /^Saldo/.test(a.t); })) h += '<p class="nota error">Hay saldos desactualizados: el cierre quedará con esos valores.</p>';
  h += '<button class="btn bloque" data-act="guardar-cierre">Guardar cierre</button>';
  abrirHoja(h);
}
function guardarCierre() {
  var M = modelo(), f = val("ci-fecha");
  if (!f) return mostrarAviso("Falta la fecha.");
  var prev = M.cierres.filter(function (c) { return c.fecha < f; }).pop();
  var fl = flujos(prev ? prev.fecha : "0000", M.hoy, M);
  var x = { fecha: f, tipo: "Mensual", tc: M.tc, uf: M.uf, depto_uf: M.deptoUF, dividendos: Math.round(fl.dividendos), nota: "Desde la app, con valores del " + fechaCorta(M.hoy), actualizado: "" };
  BLOQUES.forEach(function (b) { x[b.c] = Math.round(M.bloques[b.k] || 0); x["f_" + b.c] = Math.round(fl.porBloque[b.k] || 0); });
  var j = -1; S.cie.forEach(function (c, q) { if (c.fecha === f) j = q; });
  if (j >= 0) S.cie[j] = x; else S.cie.push(x);
  cerrarHoja(true); guardar("Cierre del " + fechaLarga(f) + " guardado.");
}
function detalleCierre(f) {
  var c = S.cie.filter(function (x) { return x.fecha === f; })[0];
  if (!c) return;
  var h = '<h2 class="h-titulo">Cierre de ' + mesAnio(f) + '</h2><p class="sub">' + esc(c.nota || "") + '</p><div class="bloque-kv">' +
    BLOQUES.map(function (b) { return kv(b.k, pesos(c[b.c]) + ' <small class="q">flujo ' + pesosSin(c["f_" + b.c]) + "</small>"); }).join("") +
    kv("Total", pesos(totalCierre(c)), "fuerte") + kv("Flujo externo", pesos(flujoCierre(c))) + kv("Dividendos", pesos(c.dividendos)) + kv("Dólar · UF", NF2.format(n(c.tc)) + " · " + NF2.format(n(c.uf))) + "</div>" +
    '<button class="btn quieto bloque peligro" data-act="borrar-cierre" data-v="' + esc(f) + '">Borrar este cierre</button>';
  abrirHoja(h);
}

/* ---------- editor genérico de movimientos */
function formMov(id) {
  var m = id ? S.mov.filter(function (x) { return x.id === id; })[0] : nuevoMov({ fecha: hoyISO(), tipo: "Rescate", plataforma: "Fintual" });
  if (!m) return;
  var ctas = S.cta.map(function (c) { return c.cuenta; });
  var h = '<h2 class="h-titulo">' + (id ? "Movimiento" : "Otro movimiento") + '</h2><div class="form">' + campo("m-fecha", "Fecha", m.fecha, { tipo: "date" }) +
    '<div class="fila2">' + selector("m-tipo", "Tipo", TIPOS, m.tipo) + selector("m-plat", "Plataforma", PLATAFORMAS, m.plataforma) + "</div>" +
    selector("m-cta", "Cuenta (objetivo o caja)", [["", "—"]].concat(ctas), m.cuenta) + campo("m-act", "Activo (ticker o fondo)", m.activo) +
    '<div class="fila2">' + campo("m-cant", "Cantidad", inNum(m.cantidad), { im: "decimal" }) + campo("m-precio", "Precio", inNum(m.precio), { im: "decimal" }) + "</div>" +
    '<div class="fila2">' + campo("m-com", "Comisión", inNum(m.comision), { im: "decimal" }) + campo("m-iva", "IVA", inNum(m.iva), { im: "decimal" }) + "</div>" +
    '<div class="fila2">' + selector("m-mon", "Moneda", ["CLP", "USD"], m.moneda) + campo("m-monto", "Monto", inNum(m.monto), { im: "decimal" }) + "</div>" +
    '<div class="fila2">' + campo("m-ret", "Retención", inNum(m.retencion), { im: "decimal" }) + campo("m-tc", "Tipo de cambio", inNum(m.tc), { im: "decimal" }) + "</div>" +
    campo("m-clp", "Monto en pesos", inNum(m.monto_clp, 0), { im: "numeric" }) + campo("m-nota", "Nota", m.nota) +
    '<p class="nota">Montos siempre positivos; el tipo define si suma o resta. «Traspaso» y «Ajuste» llevan signo. En Zesty los montos con punto de miles (1.234) se leen como mil doscientos treinta y cuatro.</p>' +
    '<button class="btn bloque" data-act="guardar-mov" data-x="' + esc(id || "") + '">Guardar</button>' + (id ? '<button class="btn quieto bloque peligro" data-act="borrar-mov" data-v="' + esc(id) + '">Borrar movimiento</button>' : "") + "</div>";
  abrirHoja(h);
}
function guardarMov(id) {
  var f = val("m-fecha"), mon = val("m-mon"), modo = mon === "USD" ? "dec" : "clp";
  var g = function (k, md) { var v = pn(val(k), md || "dec"); return isNaN(v) ? "" : v; };
  var o = { fecha: f, tipo: val("m-tipo"), plataforma: val("m-plat"), cuenta: val("m-cta"), activo: val("m-act").trim(), cantidad: g("m-cant"), precio: g("m-precio", modo), comision: g("m-com"), iva: g("m-iva"),
    moneda: mon, monto: g("m-monto", modo), retencion: g("m-ret"), tc: g("m-tc"), monto_clp: g("m-clp", "clp"), nota: val("m-nota") };
  if (!f || o.monto === "") return mostrarAviso("Completa al menos la fecha y el monto.");
  if (o.monto_clp === "") o.monto_clp = mon === "USD" ? Math.round(n(o.monto) * (n(o.tc) || tcVigente())) : o.monto;
  if (id) { var i = -1; S.mov.forEach(function (x, j) { if (x.id === id) i = j; }); if (i >= 0) S.mov[i] = Object.assign({}, S.mov[i], o); }
  else S.mov.push(nuevoMov(o));
  cerrarHoja(true); guardar("Movimiento guardado.");
}
function detalleMov(id) {
  var m = S.mov.filter(function (x) { return x.id === id; })[0]; if (!m) return;
  var h = '<h2 class="h-titulo">' + esc(m.tipo) + '</h2><p class="sub">' + esc(fechaLarga(m.fecha) + " · " + m.plataforma) + '</p><div class="bloque-kv">' +
    kv("Cuenta", esc(m.cuenta || "—")) + kv("Activo", esc(m.activo || "—")) + (m.cantidad !== "" ? kv("Cantidad", num(m.cantidad, 8)) : "") + (m.precio !== "" ? kv("Precio", num(m.precio, 4)) : "") +
    (n(m.comision) || n(m.iva) ? kv("Comisión + IVA", num(n(m.comision) + n(m.iva), 2)) : "") + (n(m.retencion) ? kv("Retención", num(m.retencion, 2)) : "") +
    kv("Monto", monto(m.monto, m.moneda)) + (m.moneda === "USD" && m.monto_clp !== "" ? kv("En pesos", pesos(m.monto_clp)) : "") + (m.nota ? kv("Nota", esc(m.nota)) : "") + "</div>" +
    '<button class="btn bloque" data-act="editar-mov" data-v="' + esc(id) + '">Editar</button>';
  abrirHoja(h);
}

/* ---------- edición de cuentas, activos y parámetros */
function formCta(nombre) {
  var c = nombre ? S.cta.filter(function (x) { return x.cuenta === nombre; })[0] : { cuenta: "", plataforma: "Fintual", tipo: "objetivo", instrumento: "", bloque: "Metas compartidas", clase: "", regimen: "Fondo mutuo", moneda: "CLP", estado: "Vigente", meta_uf: "", orden: S.cta.length + 1, nota: "" };
  if (!c) return;
  var h = '<h2 class="h-titulo">' + (nombre ? esc(nombre) : "Cuenta nueva") + '</h2><div class="form">' + (nombre ? "" : campo("e-cuenta", "Nombre (igual que en la plataforma)", "")) +
    '<div class="fila2">' + selector("e-plat", "Plataforma", PLATAFORMAS, c.plataforma) + selector("e-tipo", "Tipo", [["objetivo", "Objetivo o fondo"], ["caja", "Caja de corredora"]], c.tipo) + "</div>" +
    selector("e-bloque", "Bloque", BLOQUES.map(function (b) { return b.k; }), c.bloque) + campo("e-inst", "Fondo o instrumento", c.instrumento) + campo("e-reg", "Régimen tributario", c.regimen) +
    '<div class="fila2">' + selector("e-mon", "Moneda", ["CLP", "USD"], c.moneda) + selector("e-estado", "Estado", ["Vigente", "Cerrada"], c.estado) + "</div>" +
    '<div class="fila2">' + campo("e-meta", "Meta (UF)", inNum(c.meta_uf), { im: "decimal" }) + campo("e-orden", "Orden", c.orden, { im: "numeric" }) + "</div>" + campo("e-nota", "Nota", c.nota) +
    '<button class="btn bloque" data-act="guardar-cta" data-x="' + esc(nombre || "") + '">Guardar</button></div>';
  abrirHoja(h);
}
function guardarCta(nombre) {
  var nom = nombre || val("e-cuenta").trim();
  if (!nom) return mostrarAviso("Falta el nombre.");
  if (!nombre && S.cta.some(function (x) { return x.cuenta === nom; })) return mostrarAviso("Ya existe una cuenta con ese nombre.");
  var meta = pn(val("e-meta"), "dec");
  var o = { cuenta: nom, plataforma: val("e-plat"), tipo: val("e-tipo"), instrumento: val("e-inst"), bloque: val("e-bloque"), clase: "", regimen: val("e-reg"), moneda: val("e-mon"), estado: val("e-estado"), meta_uf: isNaN(meta) ? "" : meta, orden: n(val("e-orden")), nota: val("e-nota"), actualizado: "" };
  var i = -1; S.cta.forEach(function (x, j) { if (x.cuenta === nom) i = j; });
  if (i >= 0) { o.clase = S.cta[i].clase; S.cta[i] = o; } else S.cta.push(o);
  cerrarHoja(true); guardar("Cuenta guardada.");
}
function formAct(id) {
  var a = S.act.filter(function (x) { return x.id === id; })[0]; if (!a) return;
  var h = '<h2 class="h-titulo">' + esc(a.ticker) + '</h2><p class="sub">' + esc(a.plataforma) + '</p><div class="form">' + campo("ea-nombre", "Nombre", a.nombre) +
    selector("ea-bloque", "Bloque", BLOQUES.map(function (b) { return b.k; }), a.bloque) + campo("ea-rol", "Rol", a.rol, { lista: "ea-roles" }) +
    '<datalist id="ea-roles"><option value="Núcleo"><option value="Núcleo dividendos"><option value="Núcleo (a reducir)"><option value="Carril renta"><option value="Carril renta (vender)"><option value="Carril FIRE"><option value="Bolsillo especulativo"><option value="Duplicado (congelado)"></datalist>' +
    '<div class="fila2">' + campo("ea-techo", "Techo (% de la plataforma)", a.techo === "" ? "" : inNum(n(a.techo) * 100, 1), { im: "decimal", ph: "sin techo" }) + campo("ea-obj", "Objetivo en el carril (%)", a.objetivo === "" ? "" : inNum(n(a.objetivo) * 100, 1), { im: "decimal", ph: "—" }) + "</div>" +
    selector("ea-estado", "Estado", ["Vigente", "Cerrada"], a.estado) + campo("ea-nota", "Nota", a.nota) + '<button class="btn bloque" data-act="guardar-act" data-x="' + esc(id) + '">Guardar</button></div>';
  abrirHoja(h);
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
  abrirHoja('<h2 class="h-titulo">' + esc(etiquetaPar(k)) + '</h2><p class="sub">' + esc(p.nota || "") + '</p><div class="form">' + ed + '<button class="btn bloque" data-act="guardar-par" data-x="' + esc(k) + '">Guardar</button></div>');
}
function guardarPar(k) {
  var i = -1; S.par.forEach(function (x, j) { if (x.clave === k) i = j; }); if (i < 0) return;
  var raw = val("pa-v"), v;
  if (k === "fecha_nacimiento" || k === "incluir_jubilacion") v = raw;
  else { v = pn(raw, "dec"); if (isNaN(v)) return mostrarAviso("Escribe un número."); if (esPct(k)) v = v / 100; }
  S.par[i] = Object.assign({}, S.par[i], { valor: v, actualizado: "" });
  cerrarHoja(true); guardar("Supuesto guardado.");
}

/* ---------- explicaciones */
var INFO = {
  lf: ["Libertad financiera", "El perímetro suma Núcleo Racional, Carril renta y Carril FIRE (y el APV si lo activas en Supuestos). El capital objetivo es (gasto mensual − arriendo neto del departamento) × 12 ÷ tasa de retiro. «Llegas a los…» proyecta el perímetro con tu aporte mensual y el retorno real del escenario, en pesos de hoy. «Para llegar a los 50» es el aporte mensual constante que cierra la brecha en ese plazo con el mismo retorno."],
  bloques: ["Dónde está tu plata", "Cada objetivo de Fintual, cuenta y acción pertenece a un bloque (se cambia en Ajustes). Los objetivos valen su último saldo informado más los aportes y rescates posteriores. Las acciones valen cantidad × último precio. Los dólares se convierten al dólar vigente."],
  alertas: ["Para revisar", "Techos por acción medidos como peso dentro de su plataforma; objetivo del carril renta; posiciones marcadas para vender; bolsillo especulativo sobre el perímetro; saldos y precios antiguos. Las reglas se escriben con anticipación en el documento maestro: la app solo te las recuerda."],
  evolucion: ["Evolución", "Valor de las inversiones (sin el departamento) en cada cierre mensual y hoy. La línea punteada parte del primer cierre y suma los aportes externos: la distancia entre ambas es lo que ganó (o perdió) el mercado."],
  rentabilidad: ["Rentabilidad", "Dietz modificado por mes: (valor final − valor inicial − flujos) ÷ (valor inicial + 50% de los flujos). Encadenada en un índice base 100, no la distorsionan los aportes. «Hoy» es el período abierto desde el último cierre."],
  dividendos: ["Dividendos", "Cobrados: suma de los dividendos netos registrados en los últimos 365 días, en pesos. Esperados: cantidad × dividendo anual por acción (hoja Precios), menos 15% de retención en EE. UU., al dólar vigente."],
  rentas: ["Rentas", "Dividendo anual por acción de la hoja Precios: estimado 2027 en EE. UU.; cobrado en los últimos 12 meses en Chile. Actualízalo una vez al año o cuando cambie la política de la empresa."],
  cierres: ["Cierres", "Cada cierre guarda el valor de cada bloque, los flujos externos del período y los dividendos. Hazlo el primer día hábil de cada mes, después de actualizar saldos y antes de aportar."],
  conexion: ["Planilla de Google", "La planilla es la única fuente de datos. Lo que registras aquí se envía al puente de Apps Script, que exige tu clave y escribe en la hoja que corresponde. Lo que cambies en la planilla aparece aquí al sincronizar. Sin señal, los cambios esperan en este celular."],
  precios: ["Precios", "El puente consulta cada día a las 9:00 y 19:00: Yahoo Finance para acciones y ETF (símbolos .SN en Chile) y mindicador.cl para el dólar observado y la UF. Si un precio no llega, se mantiene el anterior y aparece como desactualizado. Un precio marcado como fijo no se toca."]
};
function info(k) { var i = INFO[k]; if (i) abrirHoja('<h2 class="h-titulo">' + i[0] + '</h2><p class="txt">' + i[1] + "</p>"); }

function exportar() {
  var blob = new Blob([JSON.stringify({ app: "Patrimonio", version: VERSION, fecha: new Date().toISOString(), datos: S }, null, 1)], { type: "application/json" });
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "patrimonio-respaldo-" + hoyISO() + ".json";
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ================================================================ eventos */
function irA(dest) {
  if (!dest) return;
  var p = dest.indexOf(":"), t = dest.slice(0, p), v = dest.slice(p + 1);
  if (t === "pos") detallePos(v); else if (t === "cta") detalleCta(v); else if (t === "vista") { ui.vista = v; render(); window.scrollTo(0, 0); }
}
var FORMS = { aporte: formAporte, operacion: formOperacion, dividendo: formDividendo, flujo: formFlujo, saldos: formSaldos, precio: function () { formPrecio(""); }, cierre: formCierre, libre: function () { formMov(""); } };
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return;
  var a = b.getAttribute("data-act"), v = b.getAttribute("data-v"), x = b.getAttribute("data-x");
  switch (a) {
    case "ir-vista": case "vista": ui.vista = v; ui.pila = []; pintarHoja(); render(); window.scrollTo(0, 0); break;
    case "vista-mov": ui.vista = "historia"; ui.seg.historia = "movimientos"; render(); window.scrollTo(0, 0); break;
    case "registrar": menuRegistrar(); break;
    case "seg": var q = v.split(":"); ui.seg[q[0]] = q[1]; render(); break;
    case "ojo": pref.ocultar = !pref.ocultar; guardarLocal(); Mcache = null; render(); break;
    case "info": info(v); break;
    case "bloque": ui.vista = "cartera"; ui.seg.cartera = "bloques"; render(); window.scrollTo(0, 0); break;
    case "pos": detallePos(v); break;
    case "cta": detalleCta(v); break;
    case "mov": detalleMov(v); break;
    case "ir": irA(v); break;
    case "ver-alertas": ui.verAlertas = true; render(); break;
    case "mas": ui.limite += 100; render(); break;
    case "cerrar-hoja": cerrarHoja(false); break;
    case "form": if (ui.pila.length) ui.pila = []; (FORMS[v] || function () {})(x); break;
    case "copiar-aporte": copiarAporte(); break;
    case "guardar-aporte": guardarAporte(); break;
    case "op-tipo": $("o-plat").dataset.tipo = v; $("op-compra").setAttribute("aria-selected", v === "Compra"); $("op-venta").setAttribute("aria-selected", v === "Venta"); recalcOp(); break;
    case "guardar-op": guardarOp(); break;
    case "guardar-div": guardarDiv(); break;
    case "guardar-flujo": guardarFlujo(); break;
    case "guardar-saldos": guardarSaldos(x); break;
    case "precio": formPrecio(v); break;
    case "guardar-precio": guardarPrecio(x); break;
    case "guardar-cierre": guardarCierre(); break;
    case "cierre": if (v) detalleCierre(v); else formCierre(); break;
    case "borrar-cierre": if (confirm("¿Borrar el cierre de " + mesAnio(v) + "?")) { S.cie = S.cie.filter(function (c) { return c.fecha !== v; }); cerrarHoja(true); guardar("Cierre borrado."); } break;
    case "editar-mov": formMov(v); break;
    case "guardar-mov": guardarMov(x); break;
    case "borrar-mov": if (confirm("¿Borrar este movimiento? También se borra de la planilla.")) { S.mov = S.mov.filter(function (m) { return m.id !== v; }); cerrarHoja(true); guardar("Movimiento borrado."); } break;
    case "editar-cta": formCta(v); break;
    case "nueva-cta": formCta(""); break;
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
document.addEventListener("input", function (e) {
  var id = e.target.id || "";
  if (/^a-/.test(id)) { if (id === "a-usd") e.target.dataset.tocado = "1"; recalcAporte(); }
  if (/^o-/.test(id)) recalcOp();
  if (id === "f-texto") { ui.filtro.texto = e.target.value; clearTimeout(ui.tBus); ui.tBus = setTimeout(function () { var pos = e.target.selectionStart; render(); var el = $("f-texto"); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (er) {} } }, 250); }
});
document.addEventListener("change", function (e) {
  var id = e.target.id || "";
  if (id === "o-plat") { listaTickers(); recalcOp(); }
  if (id === "f-plat") { ui.filtro.plat = e.target.value; render(); }
  if (id === "f-tipo") { ui.filtro.tipo = e.target.value; render(); }
  if (id === "p-ocultar") { pref.ocultarInicio = e.target.checked; guardarLocal(); }
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.pila.length) cerrarHoja(false); });
window.addEventListener("popstate", function () { if (ui.pila.length) cerrarHoja(true); });
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") traer(false); });
window.addEventListener("online", function () { if (cola.length) enviar(); else traer(true); });

/* ================================================================ arranque */
cargar();
if (pref.ocultarInicio) pref.ocultar = true;
render();
if (ui.aviso) { mostrarAviso(ui.aviso); ui.aviso = null; }
if (conn) { if (cola.length) enviar(); else traer(true); }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
window.__patrimonio = { modelo: function () { Mcache = null; return modelo(); }, serie: function () { return serie(modelo()); }, flujos: flujos, S: function () { return S; } };
})();
