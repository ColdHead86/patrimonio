/*
 * app.js — Interfaz de la app Patrimonio. Todo corre en el teléfono: los datos se
 * guardan en IndexedDB y nunca salen del dispositivo, salvo que tú exportes un respaldo.
 */
(function () {
  'use strict';

  const M = window.Modelo;
  const norm = M.normalizar;
  const VERSION_APP = '1.0.0';
  const BLOQUEO_SEGUNDOS = 60;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  const MENOS = '\u2212';

  const $ = function (sel, raiz) { return (raiz || document).querySelector(sel); };

  /* ---------- Estado de la interfaz ---------- */

  const app = {
    estado: null,
    ajustes: { ocultarMontos: false, ocultarAlAbrir: false, pinHash: null, pinSal: null, pinLargo: 0, ultimoRespaldo: null },
    deshacer: null,
    ocultar: false,
    vista: 'inicio',
    ui: {
      dist: 'bloque',
      agrupar: 'bloque',
      abiertos: {},
      busqueda: '',
      fotoCartera: null,
      evoSerie: 'total',
      mov: 'mes',
      divPlataforma: 'Todas',
      opTipo: 'Todas'
    },
    pendiente: null,
    swEspera: null,
    actualizandoApp: false,
    eligiendo: 0,
    puedeCompartir: false,
    errorBD: null
  };

  /* ---------- Utilidades de formato ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function esNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v) { return esNum(v) ? v : 0; }
  function suma(lista, fn) { return lista.reduce(function (s, x) { return s + num(fn(x)); }, 0); }
  function miles(entero) { return String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  function numero(n, dec) {
    if (!esNum(n)) return '—';
    const d = dec == null ? 0 : dec;
    const partes = Math.abs(n).toFixed(d).split('.');
    const cero = Number(Math.abs(n).toFixed(d)) === 0;
    return (n < 0 && !cero ? MENOS : '') + miles(partes[0]) + (partes[1] ? ',' + partes[1] : '');
  }

  function pesos(n, op) {
    if (!esNum(n)) return '—';
    if (app.ocultar) return '$••••••';
    const r = Math.round(n);
    const signo = r < 0 ? MENOS : (op && op.signo && r > 0 ? '+' : '');
    return signo + (signo ? '\u2060' : '') + '$' + miles(Math.abs(r));
  }

  function usd(n, op) {
    if (!esNum(n)) return '—';
    if (app.ocultar) return 'US$\u00a0••••';
    const signo = n < 0 && Math.abs(n) >= 0.005 ? MENOS : (op && op.signo && n >= 0.005 ? '+' : '');
    return signo + (signo ? '\u2060' : '') + 'US$\u00a0' + numero(Math.abs(n), 2);
  }

  function monto(n, moneda, op) { return moneda === 'USD' ? usd(n, op) : pesos(n, op); }

  /* Precios y tipos de cambio: son datos de mercado, no se ocultan. */
  function precioTxt(n, moneda) {
    if (!esNum(n)) return '—';
    if (moneda === 'USD') return 'US$\u00a0' + numero(n, 2);
    return '$' + numero(n, Number.isInteger(n) ? 0 : 2);
  }

  function cantidadTxt(n) {
    if (!esNum(n)) return '—';
    if (app.ocultar) return '•••';
    if (Number.isInteger(n)) return numero(n, 0);
    return numero(n, 4).replace(/0+$/, '').replace(/,$/, '');
  }

  function pesosEje(n) {
    if (!esNum(n) || app.ocultar) return '';
    const a = Math.abs(n), s = n < 0 ? MENOS : '';
    if (a >= 1e6) return s + '$' + numero(a / 1e6, a >= 1e8 || Number.isInteger(a / 1e6) ? 0 : 1) + ' M';
    if (a >= 1e3) return s + '$' + numero(a / 1e3, 0) + ' mil';
    return s + '$' + numero(a, 0);
  }

  function pct(x, dec, signo) {
    if (!esNum(x)) return '—';
    const d = dec == null ? 1 : dec;
    const v = x * 100;
    const cero = Number(Math.abs(v).toFixed(d)) === 0;
    return (v < 0 && !cero ? MENOS : (signo && !cero ? '+' : '')) + numero(Math.abs(v), d) + '%';
  }

  function pp(x) {
    if (!esNum(x)) return '—';
    const v = x * 100;
    const cero = Number(Math.abs(v).toFixed(1)) === 0;
    return (v < 0 && !cero ? MENOS : (!cero ? '+' : '')) + numero(Math.abs(v), 1) + ' pp';
  }

  function claseSigno(n, umbral) {
    const u = umbral == null ? 1e-9 : umbral;
    if (!esNum(n) || Math.abs(n) <= u) return 'neutro-t';
    return n > 0 ? 'sube-t' : 'baja-t';
  }

  function dos(n) { return (n < 10 ? '0' : '') + n; }

  function partesFecha(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(iso || '');
    return m ? { a: +m[1], m: +m[2], d: +m[3], h: m[4], min: m[5] } : null;
  }

  function fecha(iso) { const p = partesFecha(iso); return p ? dos(p.d) + '-' + dos(p.m) + '-' + p.a : '—'; }
  function fechaLarga(iso) { const p = partesFecha(iso); return p ? p.d + ' de ' + MESES[p.m - 1] + ' de ' + p.a : '—'; }
  function mesAnio(iso) { const p = partesFecha(iso); if (!p) return '—'; const m = MESES[p.m - 1]; return m[0].toUpperCase() + m.slice(1) + ' ' + p.a; }
  function mesCorto(iso) { const p = partesFecha(iso); return p ? MESES_CORTOS[p.m - 1] + ' ' + String(p.a).slice(2) : ''; }
  function fechaPrecioTxt(iso) {
    const p = partesFecha(iso);
    if (!p) return '—';
    return fecha(iso) + (p.h ? ', ' + p.h + ':' + p.min : '');
  }
  function isoLocal(d) { return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
  function hoyISO() { return isoLocal(new Date()); }
  function momento(ts) {
    const d = new Date(ts);
    if (isNaN(d)) return '—';
    return fecha(isoLocal(d)) + ', ' + dos(d.getHours()) + ':' + dos(d.getMinutes());
  }
  function restarMeses(iso, n) {
    const p = partesFecha(iso);
    const d = new Date(Date.UTC(p.a, p.m - 1 - n, 1));
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return d.getUTCFullYear() + '-' + dos(d.getUTCMonth() + 1) + '-' + dos(Math.min(p.d, ultimo));
  }
  function diasEntre(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }

  function plural(n, uno, varios) { return numero(n, 0) + ' ' + (n === 1 ? uno : varios); }

  function debounce(fn, ms) {
    let t = null;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }

  /* ---------- Almacenamiento local (IndexedDB) ---------- */

  const BD = (function () {
    let promesa = null;
    function abrir() {
      if (!promesa) {
        promesa = new Promise(function (res, rej) {
          if (!('indexedDB' in window)) { rej(new Error('Este navegador no permite guardar datos locales.')); return; }
          const req = indexedDB.open('patrimonio', 1);
          req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
          req.onsuccess = function () { res(req.result); };
          req.onerror = function () { rej(req.error); };
        });
      }
      return promesa;
    }
    async function transaccion(modo, fn) {
      const db = await abrir();
      return new Promise(function (res, rej) {
        const tx = db.transaction('kv', modo);
        const req = fn(tx.objectStore('kv'));
        tx.oncomplete = function () { res(req ? req.result : undefined); };
        tx.onerror = function () { rej(tx.error); };
        tx.onabort = function () { rej(tx.error || new Error('Se canceló la escritura.')); };
      });
    }
    return {
      leer: function (k) { return transaccion('readonly', function (st) { return st.get(k); }); },
      guardar: function (k, v) { return transaccion('readwrite', function (st) { st.put(v, k); return null; }); },
      guardarVarios: function (obj) {
        return transaccion('readwrite', function (st) {
          Object.keys(obj).forEach(function (k) {
            if (obj[k] === undefined) st.delete(k); else st.put(obj[k], k);
          });
          return null;
        });
      },
      borrar: function (k) { return transaccion('readwrite', function (st) { st.delete(k); return null; }); },
      borrarTodo: function () { return transaccion('readwrite', function (st) { st.clear(); return null; }); }
    };
  })();

  function guardarAjustes() {
    return BD.guardar('ajustes', app.ajustes).catch(function (e) { aviso('No se pudo guardar el ajuste: ' + e.message); });
  }

  function pedirPersistencia() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  /* ---------- Íconos ---------- */

  const SVG = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
  const ICONO = {
    ojo: '<svg ' + SVG + '><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    ojoTachado: '<svg ' + SVG + '><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    chevron: '<svg class="chevron" ' + SVG + '><path d="m6 9 6 6 6-6"/></svg>',
    lupa: '<svg ' + SVG + '><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    borrar: '<svg ' + SVG + ' style="width:26px;height:26px"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="m17 9-6 6M11 9l6 6"/></svg>'
  };

  /* ---------- Colores ---------- */

  const COLOR_BLOQUE = {
    'liquidez': 'var(--c-liquidez)',
    'metas compartidas': 'var(--c-metas)',
    'vivienda': 'var(--c-vivienda)',
    'jubilacion': 'var(--c-jubilacion)',
    'nucleo racional': 'var(--c-nucleo)',
    'carril renta': 'var(--c-renta)',
    'carril fire': 'var(--c-fire)'
  };
  const PALETA = ['var(--c-jubilacion)', 'var(--c-nucleo)', 'var(--c-renta)', 'var(--c-fire)', 'var(--c-metas)', 'var(--c-vivienda)',
    'var(--c-x2)', 'var(--c-x3)', 'var(--c-x4)', 'var(--c-liquidez)', 'var(--c-x1)'];

  function colorBloque(nombre, i) { return COLOR_BLOQUE[norm(nombre)] || PALETA[(i || 0) % PALETA.length]; }

  /* ---------- Gráficos SVG ---------- */

  let graficos = {};

  function grafico(id, tipo, cfg) {
    graficos[id] = { tipo: tipo, cfg: cfg };
    return '<div class="lectura" id="lec-' + id + '"></div>' +
      '<div class="grafico" id="graf-' + id + '" style="height:' + (cfg.alto || 190) + 'px"></div>' +
      (cfg.leyenda === false ? '' : leyendaGrafico(cfg));
  }

  function leyendaGrafico(cfg) {
    if (!cfg.series || cfg.series.length < 2) return '';
    return '<div class="leyenda">' + cfg.series.map(function (s) {
      return '<span style="color:' + s.color + '"><i class="' + (s.discontinua ? 'discontinua' : '') + '" style="background:' + s.color + '"></i><b style="color:var(--tinta-2);font-weight:500">' + esc(s.nombre) + '</b></span>';
    }).join('') + '</div>';
  }

  function dibujarGraficos() {
    Object.keys(graficos).forEach(function (id) {
      const el = document.getElementById('graf-' + id);
      if (!el || !el.clientWidth) return;
      const g = graficos[id];
      (g.tipo === 'barras' ? dibujarBarras : dibujarLinea)(el, g.cfg, document.getElementById('lec-' + id));
    });
  }

  function ticksBonitos(min, max, cantidad) {
    const rango = max - min || Math.abs(max) || 1;
    const bruto = rango / cantidad;
    const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
    const f = bruto / mag;
    const paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    const ini = Math.floor(min / paso) * paso;
    const fin = Math.ceil(max / paso) * paso;
    const out = [];
    for (let v = ini; v <= fin + paso * 1e-6; v += paso) out.push(Math.abs(v) < paso * 1e-9 ? 0 : v);
    if (out.length < 2) out.push(ini + paso);
    return out;
  }

  function ns(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  function textoLectura(lecturaEl, titulo, filas) {
    if (!lecturaEl) return;
    lecturaEl.innerHTML = '<div class="l-fecha">' + esc(titulo) + '</div><div class="l-valores">' + filas.map(function (f) {
      return '<span><i style="background:' + f.color + '"></i>' + (f.nombre ? '<small>' + esc(f.nombre) + '</small>' : '') + esc(f.valor) + '</span>';
    }).join('') + '</div>';
  }

  function dibujarLinea(el, cfg, lecturaEl) {
    const ancho = el.clientWidth, alto = cfg.alto || 190;
    const fmt = cfg.formato || pesos;
    const fmtEje = cfg.formatoEje || pesosEje;
    const tiempos = cfg.fechas.map(function (f) { return Date.parse(f); });
    const n = tiempos.length;
    const valores = [];
    cfg.series.forEach(function (s) { s.valores.forEach(function (v) { if (esNum(v)) valores.push(v); }); });
    if (!n || !valores.length) { el.innerHTML = ''; return; }
    let vmin = Math.min.apply(null, valores), vmax = Math.max.apply(null, valores);
    if (cfg.desdeCero) vmin = Math.min(0, vmin);
    if (vmin === vmax) { vmin -= Math.abs(vmin) * 0.05 || 1; vmax += Math.abs(vmax) * 0.05 || 1; }
    const ticks = ticksBonitos(vmin, vmax, 3);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const etiquetasEje = ticks.map(fmtEje);
    const anchoEje = etiquetasEje.some(Boolean) ? Math.max.apply(null, etiquetasEje.map(function (t) { return t.length; })) * 6.2 + 8 : 4;
    const m = { izq: anchoEje, der: 8, arr: 8, aba: 22 };
    const t0 = tiempos[0], t1 = tiempos[n - 1];
    const X = function (t) { return n === 1 || t1 === t0 ? m.izq + (ancho - m.izq - m.der) / 2 : m.izq + (t - t0) / (t1 - t0) * (ancho - m.izq - m.der); };
    const Y = function (v) { return m.arr + (1 - (v - y0) / (y1 - y0)) * (alto - m.arr - m.aba); };

    const svg = ns('svg', { width: ancho, height: alto, viewBox: '0 0 ' + ancho + ' ' + alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico' });
    ticks.forEach(function (v, i) {
      svg.appendChild(ns('line', { x1: m.izq, x2: ancho - m.der, y1: Y(v), y2: Y(v), style: 'stroke:var(--linea)', 'stroke-width': 1 }));
      if (etiquetasEje[i]) {
        const t = ns('text', { x: m.izq - 8, y: Y(v) + 4, 'text-anchor': 'end' });
        t.textContent = etiquetasEje[i];
        svg.appendChild(t);
      }
    });
    const idxEtiquetas = n <= 2 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];
    idxEtiquetas.filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (i, k, lista) {
      const t = ns('text', { x: X(tiempos[i]), y: alto - 5, 'text-anchor': lista.length === 1 ? 'middle' : (k === 0 ? 'start' : k === lista.length - 1 ? 'end' : 'middle') });
      t.textContent = (cfg.etiquetaX || mesCorto)(cfg.fechas[i]);
      svg.appendChild(t);
    });

    cfg.series.forEach(function (s, si) {
      let d = '', primero = null, ultimo = null;
      s.valores.forEach(function (v, i) {
        if (!esNum(v)) return;
        const x = X(tiempos[i]).toFixed(1), y = Y(v).toFixed(1);
        d += (d ? 'L' : 'M') + x + ' ' + y;
        if (primero == null) primero = x;
        ultimo = x;
      });
      if (!d) return;
      if (si === 0 && cfg.area !== false && n > 1) {
        svg.appendChild(ns('path', { d: d + 'L' + ultimo + ' ' + Y(y0).toFixed(1) + 'L' + primero + ' ' + Y(y0).toFixed(1) + 'Z', style: 'fill:' + s.color + ';opacity:.09' }));
      }
      const attrs = { d: d, fill: 'none', style: 'stroke:' + s.color, 'stroke-width': s.grosor || 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
      if (s.discontinua) attrs['stroke-dasharray'] = '5 4';
      svg.appendChild(ns('path', attrs));
    });

    const guia = ns('line', { y1: m.arr, y2: alto - m.aba, style: 'stroke:var(--tinta-3)', 'stroke-width': 1, 'stroke-dasharray': '2 3' });
    svg.appendChild(guia);
    const puntos = cfg.series.map(function (s) {
      const c = ns('circle', { r: 4.5, style: 'fill:' + s.color + ';stroke:var(--hoja)', 'stroke-width': 2 });
      svg.appendChild(c);
      return c;
    });

    function marcar(i) {
      const x = X(tiempos[i]);
      guia.setAttribute('x1', x); guia.setAttribute('x2', x);
      cfg.series.forEach(function (s, si) {
        const v = s.valores[i];
        if (esNum(v)) { puntos[si].setAttribute('cx', x); puntos[si].setAttribute('cy', Y(v)); puntos[si].style.display = ''; }
        else puntos[si].style.display = 'none';
      });
      textoLectura(lecturaEl, (cfg.tituloPunto || fechaLarga)(cfg.fechas[i]), cfg.series.map(function (s) {
        return { color: s.color, nombre: cfg.series.length > 1 ? s.nombre + ' ' : '', valor: esNum(s.valores[i]) ? (s.formato || fmt)(s.valores[i]) : '—' };
      }));
    }
    function indiceDesde(ev) {
      const r = svg.getBoundingClientRect();
      const x = ev.clientX - r.left;
      let mejor = 0, dist = Infinity;
      tiempos.forEach(function (t, i) { const dd = Math.abs(X(t) - x); if (dd < dist) { dist = dd; mejor = i; } });
      return mejor;
    }
    svg.addEventListener('pointerdown', function (ev) { marcar(indiceDesde(ev)); });
    svg.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse' || ev.buttons) marcar(indiceDesde(ev)); });
    el.innerHTML = '';
    el.appendChild(svg);
    marcar(n - 1);
  }

  function dibujarBarras(el, cfg, lecturaEl) {
    const ancho = el.clientWidth, alto = cfg.alto || 170;
    const vals = cfg.valores;
    const n = vals.length;
    if (!n) { el.innerHTML = ''; return; }
    const fmt = cfg.formato || pesos;
    const fmtEje = cfg.formatoEje || pesosEje;
    const validos = vals.filter(esNum);
    let vmin = Math.min(0, Math.min.apply(null, validos)), vmax = Math.max(0, Math.max.apply(null, validos));
    if (vmin === vmax) vmax = 1;
    const ticks = ticksBonitos(vmin, vmax, 3);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const etiquetasEje = ticks.map(fmtEje);
    const anchoEje = etiquetasEje.some(Boolean) ? Math.max.apply(null, etiquetasEje.map(function (t) { return t.length; })) * 6.2 + 8 : 4;
    const m = { izq: anchoEje, der: 4, arr: 8, aba: 22 };
    const banda = (ancho - m.izq - m.der) / n;
    const barra = Math.max(3, Math.min(26, banda * 0.64));
    const Y = function (v) { return m.arr + (1 - (v - y0) / (y1 - y0)) * (alto - m.arr - m.aba); };
    const svg = ns('svg', { width: ancho, height: alto, viewBox: '0 0 ' + ancho + ' ' + alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico de barras' });
    ticks.forEach(function (v, i) {
      svg.appendChild(ns('line', { x1: m.izq, x2: ancho - m.der, y1: Y(v), y2: Y(v), style: 'stroke:' + (v === 0 ? 'var(--tinta-3)' : 'var(--linea)'), 'stroke-width': 1 }));
      if (etiquetasEje[i]) {
        const t = ns('text', { x: m.izq - 8, y: Y(v) + 4, 'text-anchor': 'end' });
        t.textContent = etiquetasEje[i];
        svg.appendChild(t);
      }
    });
    const cada = Math.ceil(n / 6);
    const rects = vals.map(function (v, i) {
      const x = m.izq + banda * i + (banda - barra) / 2;
      const valor = num(v);
      const ya = Y(Math.max(valor, 0)), yb = Y(Math.min(valor, 0));
      const color = valor < 0 ? (cfg.colorNeg || 'var(--baja)') : (cfg.colorPos || 'var(--sube)');
      const r = ns('rect', { x: x.toFixed(1), y: ya.toFixed(1), width: barra.toFixed(1), height: Math.max(1, yb - ya).toFixed(1), rx: Math.min(3, barra / 3), style: 'fill:' + color });
      svg.appendChild(r);
      if (i === n - 1 || (i % cada === 0 && n - 1 - i >= cada * 0.6)) {
        const t = ns('text', { x: (m.izq + banda * i + banda / 2).toFixed(1), y: alto - 5, 'text-anchor': 'middle' });
        t.textContent = (cfg.etiquetaX || function (f) { return MESES_CORTOS[partesFecha(f).m - 1]; })(cfg.fechas[i]);
        svg.appendChild(t);
      }
      return r;
    });
    function marcar(i) {
      rects.forEach(function (r, k) { r.style.opacity = k === i ? '1' : '.45'; });
      textoLectura(lecturaEl, (cfg.tituloPunto || mesAnio)(cfg.fechas[i]), [{
        color: num(vals[i]) < 0 ? (cfg.colorNeg || 'var(--baja)') : (cfg.colorPos || 'var(--sube)'),
        nombre: '', valor: esNum(vals[i]) ? fmt(vals[i]) : '—'
      }].concat(cfg.extra ? cfg.extra(i) : []));
    }
    function indiceDesde(ev) {
      const r = svg.getBoundingClientRect();
      return Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - m.izq) / banda)));
    }
    svg.addEventListener('pointerdown', function (ev) { marcar(indiceDesde(ev)); });
    svg.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse' || ev.buttons) marcar(indiceDesde(ev)); });
    el.innerHTML = '';
    el.appendChild(svg);
    marcar(n - 1);
  }

  function sparkline(valores, color) {
    const v = valores.filter(esNum);
    if (v.length < 2) return '';
    const min = Math.min.apply(null, v), max = Math.max.apply(null, v), r = max - min || 1;
    const pts = v.map(function (x, i) { return (i / (v.length - 1) * 100).toFixed(2) + ',' + (25 - (x - min) / r * 22).toFixed(2); });
    return '<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true" focusable="false"><polyline points="' + pts.join(' ') +
      '" fill="none" style="stroke:' + color + '" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }

  /* ---------- Piezas comunes ---------- */

  const DIMENSIONES = [
    { id: 'bloque', corto: 'Bloque', valor: function (t) { return t.bloque; } },
    { id: 'institucion', corto: 'Institución', valor: function (t) { return t.institucion; } },
    { id: 'cuenta', corto: 'Cuenta', valor: function (t) { return t.cuenta; } },
    { id: 'tipo', corto: 'Tipo', valor: function (t) { return t.tipo; } },
    { id: 'clase', corto: 'Clase de activo', valor: function (t) { return t.clase; } },
    { id: 'moneda', corto: 'Moneda', valor: function (t) { return t.moneda; } },
    { id: 'regimen', corto: 'Régimen tributario', valor: function (t) { return t.regimen; } },
    { id: 'ninguno', corto: 'Sin agrupar', valor: function () { return ''; } }
  ];

  function dimension(id) { return DIMENSIONES.find(function (d) { return d.id === id; }) || DIMENSIONES[0]; }

  function agrupar(tenencias, dimId, foto) {
    const dim = dimension(dimId);
    const total = suma(tenencias, function (t) { return t.valorCLP; });
    const mapa = new Map();
    tenencias.forEach(function (t) {
      const k = String(dim.valor(t) || '').trim() || 'Sin dato';
      if (!mapa.has(k)) mapa.set(k, []);
      mapa.get(k).push(t);
    });
    const grupos = Array.from(mapa, function (par) {
      return {
        nombre: par[0],
        tenencias: par[1].slice().sort(function (a, b) { return b.valorCLP - a.valorCLP; }),
        valor: suma(par[1], function (t) { return t.valorCLP; }),
        valorUSD: suma(par[1], function (t) { return t.moneda === 'USD' ? t.valorMon : 0; })
      };
    });
    if (dim.id === 'bloque') {
      const orden = (foto && foto.ordenBloques) || [];
      const pos = function (g) { const i = orden.indexOf(g.nombre); return i < 0 ? 99 : i; };
      grupos.sort(function (a, b) { return pos(a) - pos(b) || b.valor - a.valor; });
    } else {
      grupos.sort(function (a, b) { return b.valor - a.valor; });
    }
    grupos.forEach(function (g, i) {
      g.peso = total ? g.valor / total : 0;
      g.color = dim.id === 'bloque' ? colorBloque(g.nombre, i) : PALETA[i % PALETA.length];
    });
    return grupos;
  }

  function hayDatos() { return !!(app.estado && app.estado.fotos && Object.keys(app.estado.fotos).length); }
  function ultimaFoto() { const f = M.fotosOrdenadas(app.estado); return f[f.length - 1]; }
  function resumenActual(fechaFoto) { return hayDatos() ? M.resumen(app.estado, fechaFoto) : null; }
  function tipoCierre(tipo) { return norm(tipo) === 'parcial' ? 'Cierre parcial' : norm(tipo) === 'mensual' ? 'Cierre mensual' : (tipo || 'Cierre'); }
  function ufEstimada(foto) { return /estimad/i.test(foto.ufNota || ''); }

  function botonOjo() {
    return '<button class="boton-icono" data-accion="ocultar" aria-pressed="' + app.ocultar + '" aria-label="' +
      (app.ocultar ? 'Mostrar montos' : 'Ocultar montos') + '">' + (app.ocultar ? ICONO.ojoTachado : ICONO.ojo) + '</button>';
  }

  function cabecera(titulo, sub, conOjo) {
    return '<header class="cabecera"><div><h1>' + esc(titulo) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' +
      (conOjo ? botonOjo() : '') + '</header>';
  }

  function bandaVersion() {
    return app.swEspera ? '<div class="banda-version" role="status"><span>Hay una versión nueva de la app.</span><button data-accion="actualizar-app">Actualizar</button></div>' : '';
  }

  function bandaErrorBD() {
    return app.errorBD ? '<section class="hoja"><p class="explica">Este navegador no permite guardar datos locales (' + esc(app.errorBD.message) +
      '). Abre la app desde Chrome, fuera del modo incógnito.</p></section>' : '';
  }

  function hoja(titulo, contenido, op) {
    const o = op || {};
    return '<section class="hoja' + (o.sinRelleno ? ' sin-relleno' : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '>' +
      (titulo ? '<div class="titulo-hoja"><h2>' + titulo + '</h2>' + (o.derecha || '') + '</div>' : '') + contenido + '</section>';
  }

  function dl(filas) {
    return '<dl class="datos-lista">' + filas.filter(Boolean).map(function (f) {
      return '<div><dt>' + esc(f[0]) + '</dt><dd>' + f[1] + (f[2] ? '<small>' + f[2] + '</small>' : '') + '</dd></div>';
    }).join('') + '</dl>';
  }

  function segmentos(accion, opciones, actual, etiqueta) {
    return '<div class="segmentos" role="group" aria-label="' + esc(etiqueta) + '">' + opciones.map(function (o) {
      return '<button data-accion="' + accion + '" data-valor="' + esc(o[0]) + '" aria-pressed="' + (o[0] === actual) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }

  function chips(accion, opciones, actual, etiqueta) {
    return '<div class="chips" role="group" aria-label="' + esc(etiqueta) + '">' + opciones.map(function (o) {
      return '<button class="chip" data-accion="' + accion + '" data-valor="' + esc(o[0]) + '" aria-pressed="' + (o[0] === actual) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }

  function filaTenencia(t, color, fechaFoto) {
    const titulo = t.ticker || t.nombre;
    const sub = t.ticker ? t.nombre + ', ' + t.institucion : t.institucion + (t.instrumento ? ', ' + t.instrumento : '');
    const det = esNum(t.gananciaPct)
      ? '<span class="detalle ' + claseSigno(t.gananciaPct, 0.0005) + '">' + pct(t.gananciaPct, 1, true) + '</span>'
      : '<span class="detalle">' + pct(t.peso, 1) + ' del total</span>';
    return '<li><button class="fila" data-accion="tenencia" data-id="' + esc(t.id) + '"' + (fechaFoto ? ' data-foto="' + esc(fechaFoto) + '"' : '') + '>' +
      '<span class="marca" style="background:' + (color || colorBloque(t.bloque)) + '"></span>' +
      '<span class="izq"><span class="principal">' + esc(titulo) + '</span><span class="secundario">' + esc(sub) + '</span></span>' +
      '<span class="der"><span class="monto">' + pesos(t.valorCLP) + '</span>' + det + '</span></button></li>';
  }

  function sinDatos(titulo) {
    return cabecera(titulo, 'Aún no hay datos en este teléfono.') + bandaVersion() + bandaErrorBD() +
      hoja('Empieza importando tu planilla', '<p class="explica">Importa tu archivo Inversiones.xlsx desde la pestaña Datos. Todo queda guardado solo en este teléfono.</p>' +
        '<div class="acciones"><button class="boton" data-accion="importar">Importar planilla</button></div>');
  }

  /* ---------- Inicio ---------- */

  function vistaBienvenida() {
    return '<section class="portada"><div class="portada-barra"><div class="corte"><span>Sin datos todavía</span></div></div>' +
      '<h1 class="cifra-hero bienvenida">Tu patrimonio, en tu bolsillo</h1>' +
      '<p class="nota-portada">Sin cuentas, sin servidores: la app lee tu planilla y guarda la historia solo en este teléfono.</p></section>' +
      bandaVersion() + bandaErrorBD() +
      hoja('Cómo empezar', '<ol class="pasos">' +
        '<li>En el computador, abre Inversiones.xlsx, deja que Excel recalcule y guárdala.</li>' +
        '<li>Lleva el archivo al teléfono (Google Drive, Quick Share o un cable).</li>' +
        '<li>Toca <b>Importar planilla</b>, elige el archivo y revisa los controles antes de guardar.</li></ol>' +
        '<div class="acciones"><button class="boton" data-accion="importar">Importar planilla</button>' +
        '<button class="boton secundario" data-accion="restaurar">Restaurar un respaldo</button></div>');
  }

  function vistaInicio() {
    const R = resumenActual();
    if (!R) return vistaBienvenida();
    const f = R.foto;
    const h = [];

    /* Portada */
    let variacion;
    if (esNum(R.variacion)) {
      variacion = '<p class="variacion ' + (R.variacion >= 0 ? 'sube' : 'baja') + '">' + pesos(R.variacion, { signo: true }) +
        ' (' + pct(R.variacionPct, 1, true) + ')<small>desde el ' + fecha(R.desde) + '</small></p>';
    } else {
      variacion = '<p class="nota-portada">Es tu primer cierre: la variación aparecerá con el siguiente.</p>';
    }
    let desc = '';
    if (esNum(R.aportes) && esNum(R.mercado)) {
      const a = Math.abs(R.aportes), mk = Math.abs(R.mercado), s = a + mk || 1;
      desc = '<div class="descomposicion"><div class="barra-desc" aria-hidden="true">' +
        (a ? '<span class="aportes' + (R.aportes < 0 ? ' negativo' : '') + '" style="flex:' + (a / s).toFixed(4) + '"></span>' : '') +
        (mk ? '<span class="mercado' + (R.mercado < 0 ? ' negativo' : '') + '" style="flex:' + (mk / s).toFixed(4) + '"></span>' : '') +
        '</div><div class="leyenda-desc">' +
        '<div><span class="punto aportes"></span>' + (R.aportes < 0 ? 'Tus retiros' : 'Tus aportes') + '<strong>' + pesos(R.aportes, { signo: true }) + '</strong></div>' +
        '<div><span class="punto mercado"></span>Mercado<strong>' + pesos(R.mercado, { signo: true }) + ' <em>' + pct(R.rentPeriodo, 2, true) + '</em></strong></div>' +
        '</div></div>';
    } else if (R.anterior) {
      desc = '<p class="nota-portada">La planilla no tiene fila de Historial para este corte, así que no se pueden separar tus aportes del efecto del mercado.</p>';
    }
    h.push('<section class="portada"><h1 class="oculto-visual">Inicio</h1>' +
      '<div class="portada-barra"><div class="corte"><span>Corte ' + fecha(f.fecha) + '</span><span>' + esc(tipoCierre(f.tipo)) + '</span></div>' + botonOjo() + '</div>' +
      '<p class="rotulo">Patrimonio financiero</p><p class="cifra-hero">' + pesos(R.total) + '</p>' + variacion + desc +
      '<p class="portada-pie"><span>Con departamento</span><strong>' + pesos(R.patrimonioNeto) + '</strong></p></section>');
    h.push(bandaVersion());

    /* Indicadores */
    const bloque = function (nombre) { return R.bloques.find(function (b) { return norm(b.etiqueta) === nombre; }); };
    const liq = bloque('liquidez'), metas = bloque('metas compartidas');
    const cajas = suma(f.tenencias.filter(function (t) { return norm(t.tipo) === 'caja'; }), function (t) { return t.valorCLP; });
    const indicador = function (titulo, valor, sub) {
      return '<div class="indicador"><span>' + esc(titulo) + '</span><strong>' + valor + '</strong><small>' + sub + '</small></div>';
    };
    h.push(hoja('', '<div class="indicadores">' +
      indicador('Invertido', pesos(R.invertido), pct(R.total ? R.invertido / R.total : null) + ' del financiero') +
      indicador('Liquidez', liq ? pesos(liq.valor) : '—', cajas > 0 ? 'Más ' + pesos(cajas) + ' en cajas' : (liq ? pct(liq.peso) + ' del financiero' : '')) +
      indicador('Metas compartidas', metas ? pesos(metas.valor) : '—', metas ? pct(metas.peso) + ' del financiero' : '') +
      indicador('Departamento neto', pesos(R.deptoCLP), numero(f.deptoUF, 0) + ' UF' + (ufEstimada(f) ? ', UF estimada' : '')) +
      '</div>'));

    /* Distribución */
    const grupos = agrupar(f.tenencias, app.ui.dist, f);
    const maximo = Math.max.apply(null, grupos.map(function (g) { return g.valor; }).concat([1]));
    h.push(hoja('Dónde está tu dinero',
      segmentos('dist', [['bloque', 'Bloque'], ['clase', 'Clase de activo'], ['institucion', 'Institución']], app.ui.dist, 'Ver distribución por') +
      '<ul class="barras">' + grupos.map(function (g) {
        return '<li><button class="fila-barra" data-accion="ir-grupo" data-dim="' + esc(app.ui.dist) + '" data-grupo="' + esc(g.nombre) + '">' +
          '<span class="arriba"><span class="nombre">' + esc(g.nombre) + '</span><span class="valor">' + pesos(g.valor) + '<small>' + pct(g.peso) + '</small></span></span>' +
          '<span class="pista"><span style="width:' + Math.max(1, g.valor / maximo * 100).toFixed(2) + '%;background:' + g.color + '"></span></span></button></li>';
      }).join('') + '</ul>'));

    /* Evolución breve */
    if (R.serie.length > 1) {
      h.push(hoja('Evolución', grafico('inicio-evo', 'linea', {
        alto: 150,
        titulo: 'Patrimonio financiero y capital aportado',
        fechas: R.serie.map(function (p) { return p.fecha; }),
        series: [
          { nombre: 'Patrimonio', color: 'var(--lapis)', valores: R.serie.map(function (p) { return p.total; }) },
          { nombre: 'Capital aportado', color: 'var(--tinta-3)', discontinua: true, grosor: 1.6, valores: R.serie.map(function (p) { return p.aportado; }) }
        ]
      }), { derecha: '<button class="enlace" data-accion="ir" data-vista="evolucion">Ver más</button>' }));
    }

    /* Principales inversiones */
    const top = f.tenencias.slice().sort(function (a, b) { return b.valorCLP - a.valorCLP; }).slice(0, 5);
    h.push(hoja('Principales inversiones', '<ul class="lista">' + top.map(function (t) { return filaTenencia(t); }).join('') + '</ul>',
      { sinRelleno: true, derecha: '<button class="enlace" data-accion="ir" data-vista="cartera">Ver cartera</button>' }));

    /* Cambios del período */
    if (R.anterior) {
      const filas = R.bloques.map(function (b) {
        let s = 'Sin detalle de flujos en Historial';
        if (esNum(b.flujo)) {
          s = (b.flujo < 0 ? 'Retiros ' + pesos(-b.flujo) : 'Aportes ' + pesos(b.flujo)) + ', mercado ' + pesos(b.mercado, { signo: true }) +
            (esNum(b.rent) ? ' (' + pct(b.rent, 1, true) + ')' : '');
        }
        return '<li><span class="n"><span class="marca" style="background:' + colorBloque(b.etiqueta) + '"></span>' + esc(b.etiqueta) + '</span>' +
          '<span class="v ' + claseSigno(b.variacion, 0.5) + '">' + pesos(b.variacion, { signo: true }) + '</span><span class="s">' + s + '</span></li>';
      }).join('');
      const pesosCambiados = R.bloques.filter(function (b) { return esNum(b.pesoAnt) && Math.abs(b.peso - b.pesoAnt) >= 0.005; });
      let extra = '';
      if (pesosCambiados.length) {
        extra += '<h3 class="subtitulo">Cambios de peso de 0,5 pp o más</h3><ul class="lista-simple">' + pesosCambiados.map(function (b) {
          return '<li>' + esc(b.etiqueta) + ': de ' + pct(b.pesoAnt) + ' a ' + pct(b.peso) + ' (' + pp(b.peso - b.pesoAnt) + ')</li>';
        }).join('') + '</ul>';
      }
      if (R.fotoAnterior) {
        const nuevos = R.instrumentosNuevos || [], salientes = R.instrumentosSalientes || [];
        extra += '<h3 class="subtitulo">Instrumentos respecto de la foto del ' + fecha(R.fotoAnterior.fecha) + '</h3><ul class="lista-simple">' +
          (nuevos.length ? '<li>Nuevos: ' + esc(nuevos.map(function (t) { return t.ticker || t.nombre; }).join(', ')) + '</li>' : '') +
          (salientes.length ? '<li>Salieron: ' + esc(salientes.map(function (t) { return t.ticker || t.nombre; }).join(', ')) + '</li>' : '') +
          (!nuevos.length && !salientes.length ? '<li>Sin instrumentos nuevos ni salientes.</li>' : '') + '</ul>';
      }
      const pie = (esNum(R.dividendosPeriodo) && R.dividendosPeriodo > 0 ? 'Dividendos cobrados en el período: ' + pesos(R.dividendosPeriodo) + ' (informativo, ya están dentro de los saldos). ' : '') +
        (R.fotoAnterior ? '' : 'La comparación de instrumentos empieza con tu segunda importación.');
      h.push(hoja('Cambios desde el ' + fecha(R.desde), '<ul class="tabla-bloques">' + filas + '</ul>' + extra + (pie ? '<p class="pie-hoja">' + pie + '</p>' : '')));
    }

    /* Alertas de reglas */
    if (R.alertas.length) {
      h.push(hoja('Alertas de tus reglas', '<p class="explica">Según los techos y objetivos que definiste en la planilla.</p>' + R.alertas.map(function (a) {
        const t = a.tenencia;
        if (a.tipo === 'techo') {
          return '<div class="alerta"><span class="tag">Sobre techo</span><span><b>' + esc(t.ticker) + '</b> pesa ' + pct(t.pesoPlataforma) + ' en ' +
            esc(t.institucion) + '; tu techo es ' + pct(t.techo, 0) + '.</span></div>';
        }
        return '<div class="alerta"><span class="tag">Sobre objetivo</span><span><b>' + esc(t.ticker) + '</b> pesa ' + pct(t.pesoRenta) +
          ' del carril renta; tu objetivo es ' + pct(t.objetivoRenta, 0) + ' (' + pp(t.brecha) + ').</span></div>';
      }).join('')));
    }

    /* Libertad financiera */
    if (R.lf) {
      const perimetro = ['Núcleo Racional', 'Carril renta', 'Carril FIRE'].concat(f.incluirAPV ? ['Jubilación'] : []);
      h.push(hoja('Libertad financiera',
        '<div class="progreso" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (R.lf.avance * 100).toFixed(1) + '" aria-label="Avance hacia la libertad financiera">' +
        '<span style="width:' + Math.min(100, Math.max(1, R.lf.avance * 100)).toFixed(2) + '%"></span></div>' +
        '<p class="explica">Llevas ' + pesos(R.lf.perimetro) + ' de ' + pesos(R.lf.numero) + '. Cuentan ' + esc(perimetro.join(', ').replace(/, ([^,]*)$/, ' y $1')) + '.</p>' +
        '<div class="pequenas"><div><span>Dividendos netos estimados al año</span><strong>' + pesos(R.divAnualCLP) + '</strong></div>' +
        '<div><span>Renta pasiva mensual equivalente</span><strong>' + pesos(R.divAnualCLP / 12) + '</strong></div></div>',
        { derecha: '<span class="dato">' + pct(R.lf.avance, 1) + '</span>' }));
    }

    const reg = app.estado.registro[app.estado.registro.length - 1];
    if (reg) h.push('<p class="pie-app">Última actualización: ' + momento(reg.fecha) + ', desde ' + esc(reg.archivo) + '.</p>');
    return h.join('');
  }

  /* ---------- Cartera ---------- */

  function fotoCartera() {
    const fotos = M.fotosOrdenadas(app.estado);
    if (app.ui.fotoCartera && app.estado.fotos[app.ui.fotoCartera]) return app.estado.fotos[app.ui.fotoCartera];
    return fotos[fotos.length - 1];
  }

  function vistaCartera() {
    if (!hayDatos()) return sinDatos('Cartera');
    const fotos = M.fotosOrdenadas(app.estado);
    const foto = fotoCartera();
    const esUltima = foto === fotos[fotos.length - 1];
    const selector = fotos.length > 1
      ? '<div class="fila-control"><label for="sel-foto">Foto</label><select id="sel-foto" class="selector-foto" data-cambio="foto-cartera">' +
        fotos.slice().reverse().map(function (x) {
          return '<option value="' + x.fecha + '"' + (x === foto ? ' selected' : '') + '>' + fecha(x.fecha) + ' (' + esc(norm(x.tipo) === 'parcial' ? 'parcial' : 'mensual') + ')</option>';
        }).join('') + '</select></div>'
      : '';
    const res = htmlResultadosCartera(foto);
    return cabecera('Cartera', 'Foto al ' + fecha(foto.fecha) + (esUltima ? '' : ' (anterior)') + ', dólar ' + precioTxt(foto.tc), true) +
      bandaVersion() +
      '<section class="hoja">' + selector +
      '<div class="buscador">' + ICONO.lupa + '<input id="buscar" type="search" placeholder="Buscar por nombre, ticker o fondo" autocomplete="off" enterkeyhint="search" aria-label="Buscar" value="' + esc(app.ui.busqueda) + '"></div>' +
      '<p class="rotulo-chips">Agrupar por</p>' +
      chips('agrupar', DIMENSIONES.map(function (d) { return [d.id, d.corto]; }), app.ui.agrupar, 'Agrupar por') +
      '<div id="cartera-resumen">' + res.resumen + '</div></section>' +
      '<section class="hoja sin-relleno" id="cartera-lista">' + res.lista + '</section>' +
      '<p class="pie-app">Toca una posición para ver su detalle, dividendos y operaciones.</p>';
  }

  function htmlResultadosCartera(foto) {
    const q = norm(app.ui.busqueda);
    const lista = foto.tenencias.filter(function (t) {
      return !q || [t.ticker, t.nombre, t.instrumento, t.institucion, t.cuenta, t.bloque, t.clase, t.tipo].some(function (x) { return norm(x).indexOf(q) >= 0; });
    });
    const totalFiltro = suma(lista, function (t) { return t.valorCLP; });
    const fechaFoto = foto.fecha;
    let resumen = '<div class="total-filtro"><strong>' + pesos(totalFiltro) + '</strong><span>' +
      (q ? plural(lista.length, 'resultado', 'resultados') + ', ' + pct(foto.total ? totalFiltro / foto.total : null) + ' del total' : plural(lista.length, 'posición', 'posiciones')) +
      '</span></div>';
    if (!lista.length) {
      return { resumen: resumen, lista: '<p class="vacio" style="padding:4px 16px">No hay posiciones que coincidan con «' + esc(app.ui.busqueda) + '».</p>' };
    }
    if (app.ui.agrupar === 'ninguno') {
      return {
        resumen: resumen,
        lista: '<ul class="lista">' + lista.slice().sort(function (a, b) { return b.valorCLP - a.valorCLP; }).map(function (t) { return filaTenencia(t, null, fechaFoto); }).join('') + '</ul>'
      };
    }
    const grupos = agrupar(lista, app.ui.agrupar, foto);
    grupos.forEach(function (g) { g.peso = foto.total ? g.valor / foto.total : 0; });
    if (grupos.length > 1) {
      resumen += '<div class="apilada" aria-hidden="true">' + grupos.map(function (g) {
        return '<span style="flex:' + Math.max(g.valor, 0).toFixed(0) + ';background:' + g.color + '"></span>';
      }).join('') + '</div>';
    }
    const html = grupos.map(function (g, i) {
      const clave = app.ui.agrupar + '|' + g.nombre;
      const abierto = !!q || !!app.ui.abiertos[clave];
      const sec = (app.ui.agrupar === 'moneda' && g.nombre === 'USD' ? usd(g.valorUSD) + ', ' : plural(g.tenencias.length, 'posición', 'posiciones') + ', ') + pct(g.peso) + ' del total';
      return '<div class="grupo"><button class="cabeza-grupo" data-accion="grupo" data-clave="' + esc(clave) + '" aria-expanded="' + abierto + '" aria-controls="lista-g' + i + '">' +
        '<span class="marca" style="background:' + g.color + '"></span><span class="izq"><span class="principal">' + esc(g.nombre) + '</span><span class="secundario">' + sec + '</span></span>' +
        '<span class="der"><span class="monto">' + pesos(g.valor) + '</span></span>' + ICONO.chevron + '</button>' +
        '<ul class="lista" id="lista-g' + i + '"' + (abierto ? '' : ' hidden') + '>' + g.tenencias.map(function (t) { return filaTenencia(t, g.color, fechaFoto); }).join('') + '</ul></div>';
    }).join('');
    return { resumen: resumen, lista: html };
  }

  function actualizarResultadosCartera() {
    const res = htmlResultadosCartera(fotoCartera());
    const a = $('#cartera-resumen'), b = $('#cartera-lista');
    if (a) a.innerHTML = res.resumen;
    if (b) b.innerHTML = res.lista;
  }

  /* ---------- Detalle de una posición ---------- */

  function mismaPosicion(t, registro) {
    return t.ticker && norm(registro.ticker) === norm(t.ticker) && norm(registro.plataforma) === norm(t.institucion);
  }

  function abrirTenencia(id, fechaFoto) {
    const foto = fechaFoto && app.estado.fotos[fechaFoto] ? app.estado.fotos[fechaFoto] : ultimaFoto();
    const t = foto.tenencias.find(function (x) { return x.id === id; });
    if (!t) return;
    const h = [];
    h.push('<h2>' + esc(t.ticker || t.nombre) + '</h2><p class="sub">' + esc(t.ticker ? t.nombre : (t.instrumento || t.institucion)) + '</p>');
    h.push('<p class="grande">' + pesos(t.valorCLP) + '</p>');
    if (t.moneda === 'USD' && esNum(t.valorMon)) h.push('<p class="sub">' + usd(t.valorMon) + ' al dólar ' + precioTxt(foto.tc) + '</p>');
    if (esNum(t.gananciaPct)) {
      const g = t.moneda === 'USD' && esNum(t.gananciaMon) ? usd(t.gananciaMon, { signo: true }) : pesos(t.gananciaCLP, { signo: true });
      h.push('<p class="sub ' + claseSigno(t.gananciaPct, 0.0005) + '">Ganancia no realizada ' + g + ' (' + pct(t.gananciaPct, 1, true) + ')</p>');
    }
    const esFondo = t.origen === 'Fintual';
    const filas = [
      ['Institución', esc(t.institucion)],
      t.cuenta && t.cuenta !== t.institucion ? ['Cuenta', esc(t.cuenta)] : null,
      ['Bloque', esc(t.bloque)],
      t.instrumento && t.instrumento !== t.ticker ? [esFondo ? 'Fondo' : 'Instrumento', esc(t.instrumento)] : null,
      ['Tipo', esc(t.tipo || '—')],
      ['Clase de activo', esc(t.clase || '—')],
      ['Régimen tributario', esc(t.regimen || '—')],
      ['Moneda', esc(t.moneda)],
      esNum(t.cantidad) ? ['Cantidad', cantidadTxt(t.cantidad)] : null,
      esNum(t.precio) ? ['Precio', precioTxt(t.precio, t.moneda), 'Actualizado el ' + esc(fechaPrecioTxt(t.fechaPrecio)) + (t.fuentePrecio ? ', ' + esc(t.fuentePrecio) : '')] : null,
      esNum(t.costoProm) ? ['Costo promedio', precioTxt(t.costoProm, t.moneda)] : null,
      esNum(t.costoTotal) ? [esFondo ? 'Aportes netos' : 'Costo total', esFondo ? pesos(t.costoTotal) : monto(t.costoTotal, t.moneda)] : null,
      esNum(t.gananciaCLP) ? ['Ganancia no realizada en pesos', pesos(t.gananciaCLP, { signo: true })] : null,
      ['Peso en tu patrimonio financiero', pct(t.peso, 1)],
      esNum(t.pesoPlataforma) ? ['Peso en ' + t.institucion, pct(t.pesoPlataforma, 1)] : null,
      esNum(t.techo) ? ['Techo', pct(t.techo, 0), esc(t.estadoTecho || '')] : null,
      esNum(t.divNetoCLP) && t.divNetoCLP > 0 ? ['Dividendo neto anual estimado', pesos(t.divNetoCLP), esNum(t.rendimiento) ? 'Rendimiento ' + pct(t.rendimiento, 2) : ''] : null,
      esNum(t.objetivoRenta) && t.objetivoRenta > 0 ? ['Objetivo en carril renta', pct(t.objetivoRenta, 0), esNum(t.pesoRenta) ? 'Hoy pesa ' + pct(t.pesoRenta, 1) + (esNum(t.brecha) ? ' (' + pp(t.brecha) + ')' : '') : ''] : null,
      !esNum(t.precio) ? ['Valor informado al', fecha(foto.fecha), esc(t.fuentePrecio || '')] : null
    ];
    h.push(dl(filas));

    /* Historia entre fotos */
    const historia = M.fotosOrdenadas(app.estado).map(function (fo) {
      const x = fo.tenencias.find(function (y) { return y.id === t.id; });
      return x ? { fecha: fo.fecha, valor: x.valorCLP } : null;
    }).filter(Boolean);
    h.push('<h3>Historia en tus fotos</h3>');
    if (historia.length > 1) {
      h.push('<div class="con-spark">' + sparkline(historia.map(function (x) { return x.valor; }), colorBloque(t.bloque)) + '</div>' +
        dl(historia.slice().reverse().map(function (x) { return [fecha(x.fecha), pesos(x.valor)]; })));
    } else {
      h.push('<p class="sub">Esta posición aparece en una sola foto. Su historia se irá armando con cada importación mensual.</p>');
    }

    /* Dividendos y operaciones */
    if (t.ticker) {
      const desde = restarMeses(foto.fecha, 12);
      const divs = app.estado.libros.dividendos.filter(function (d) { return mismaPosicion(t, d); })
        .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
      const ult12 = divs.filter(function (d) { return d.fecha > desde && d.fecha <= foto.fecha; });
      h.push('<h3>Dividendos de los últimos 12 meses</h3>');
      if (ult12.length) {
        h.push('<p class="sub">' + plural(ult12.length, 'pago', 'pagos') + ' por ' + pesos(suma(ult12, function (d) { return d.netoCLP; })) + ' netos (aprox.).</p>' +
          dl(ult12.slice(0, 12).map(function (d) {
            return [fecha(d.fecha), monto(d.neto, d.moneda), d.moneda === 'USD' ? 'Retención ' + usd(d.retencion) + ', ≈ ' + pesos(d.netoCLP) : ''];
          })));
      } else {
        h.push('<p class="sub">Sin dividendos registrados en este período.</p>');
      }
      const ops = app.estado.libros.transacciones.filter(function (o) { return mismaPosicion(t, o); })
        .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
      h.push('<h3>Operaciones</h3>');
      if (ops.length) {
        h.push(dl(ops.slice(0, 15).map(function (o) {
          return [fecha(o.fecha) + ', ' + o.tipo.toLowerCase(), monto(o.montoNeto, o.moneda),
            cantidadTxt(o.cantidad) + (esNum(o.precio) ? ' a ' + precioTxt(o.precio, o.moneda) : '') + (esNum(o.resultado) ? ', resultado ' + monto(o.resultado, o.moneda, { signo: true }) : '')];
        })));
        if (ops.length > 15) h.push('<p class="sub">Y ' + plural(ops.length - 15, 'operación anterior', 'operaciones anteriores') + ' en la pestaña Movimientos.</p>');
      } else {
        h.push('<p class="sub">Sin operaciones registradas en la hoja Transacciones.</p>');
      }
    }
    h.push('<div class="acciones"><button class="boton secundario" data-accion="cerrar-panel">Cerrar</button></div>');
    abrirPanel(h.join(''), 'Detalle de ' + (t.ticker || t.nombre));
  }

  /* ---------- Evolución ---------- */

  function rentBloque(serie, k, w) {
    let idx = 1, aportes = 0;
    for (let i = 1; i < serie.length; i++) {
      const v0 = num(serie[i - 1].bloques[k]), v1 = num(serie[i].bloques[k]), fl = num(serie[i].flujos[k]);
      const base = v0 + w * fl;
      if (base) idx *= 1 + (v1 - v0 - fl) / base;
      aportes += fl;
    }
    return { rent: idx - 1, aportes: aportes };
  }

  function pequenas(items) {
    return '<div class="pequenas">' + items.map(function (x) {
      return '<div><span>' + esc(x[0]) + '</span><strong class="' + (x[2] || '') + '">' + x[1] + '</strong></div>';
    }).join('') + '</div>';
  }

  function ejePct(v) {
    const d = Math.abs(Math.round(v * 1000) - v * 1000) > 1e-6 ? 2 : (Math.abs(Math.round(v * 100) - v * 100) > 1e-6 ? 1 : 0);
    return pct(v, d);
  }

  function vistaEvolucion() {
    const R = resumenActual();
    if (!R) return sinDatos('Evolución');
    const S = R.serie, f = R.foto;
    const ult = S[S.length - 1];
    const h = [cabecera('Evolución', fecha(S[0].fecha) + ' a ' + fecha(ult.fecha) + ', ' + plural(S.length, 'cierre', 'cierres'), true), bandaVersion()];
    const fechas = S.map(function (p) { return p.fecha; });
    const tipoDe = {};
    S.forEach(function (p) { tipoDe[p.fecha] = p.tipo; });
    const tituloCierre = function (x) { return fechaLarga(x) + (norm(tipoDe[x]) === 'parcial' ? ' (parcial)' : ''); };

    if (S.length < 2) {
      h.push(hoja('Aún no hay evolución', '<p class="explica">Con un solo cierre no hay evolución que mostrar. Aparecerá cuando la hoja Historial tenga al menos dos cierres.</p>'));
    } else {
      const op = {
        total: {
          series: [
            { nombre: 'Patrimonio financiero', color: 'var(--lapis)', valores: S.map(function (p) { return p.total; }) },
            { nombre: 'Capital aportado', color: 'var(--tinta-3)', discontinua: true, grosor: 1.6, valores: S.map(function (p) { return p.aportado; }) }
          ],
          pie: 'Capital aportado: saldo al ' + fecha(S[0].fecha) + ' más los aportes netos de cada mes.',
          datos: [['Ganancia acumulada', pesos(ult.ganancia, { signo: true }), claseSigno(ult.ganancia, 0.5)], ['Capital aportado', pesos(ult.aportado)]]
        },
        invertido: {
          series: [
            { nombre: 'Portafolio invertido', color: 'var(--c-nucleo)', valores: S.map(function (p) { return p.invertido; }) },
            { nombre: 'Capital aportado', color: 'var(--tinta-3)', discontinua: true, grosor: 1.6, valores: S.map(function (p) { return p.aportadoInv; }) }
          ],
          pie: 'Invertido: todo menos Liquidez y Metas compartidas.',
          datos: [['Ganancia acumulada', pesos(ult.invertido - ult.aportadoInv, { signo: true }), claseSigno(ult.invertido - ult.aportadoInv, 0.5)], ['Capital aportado', pesos(ult.aportadoInv)]]
        },
        neto: {
          series: [
            { nombre: 'Con departamento', color: 'var(--lapis)', valores: S.map(function (p) { return p.patrimonioNeto; }) },
            { nombre: 'Sin departamento', color: 'var(--pirita)', valores: S.map(function (p) { return p.total; }) }
          ],
          pie: 'El departamento se valora por su valor neto en UF (valor menos deuda) multiplicado por la UF de cada cierre.',
          datos: [['Departamento neto', pesos(ult.deptoCLP)], ['Patrimonio con departamento', pesos(ult.patrimonioNeto)]]
        }
      };
      const sel = op[app.ui.evoSerie] || op.total;
      h.push(hoja('', segmentos('evo-serie', [['total', 'Financiero'], ['invertido', 'Invertido'], ['neto', 'Con depto.']], app.ui.evoSerie, 'Serie') +
        grafico('evo-principal', 'linea', { alto: 210, titulo: 'Evolución del patrimonio', fechas: fechas, series: sel.series, tituloPunto: tituloCierre }) +
        pequenas(sel.datos) + '<p class="pie-hoja">' + esc(sel.pie) + '</p>'));

      const r = R.rentabilidad;
      h.push(hoja('Rentabilidad del portafolio invertido',
        '<p class="explica">Excluye Liquidez y Metas compartidas. Usa Dietz modificado encadenado, el mismo método de tu planilla, desde el ' + fecha(r.desde) + ' (' + plural(r.dias, 'día', 'días') + ').</p>' +
        pequenas([
          ['Acumulada', pct(r.twrr, 2, true), claseSigno(r.twrr)],
          ['Real, descontada la UF', pct(r.twrrUF, 2, true), claseSigno(r.twrrUF)],
          ['TIR anualizada', pct(r.tir, 1, true), claseSigno(r.tir)],
          ['Peor caída desde un máximo', pct(r.peorCaida, 2), r.peorCaida < 0 ? 'baja-t' : '']
        ]) +
        '<h3 class="subtitulo">Mes a mes</h3>' +
        grafico('evo-rent', 'barras', {
          alto: 160, titulo: 'Rentabilidad mensual del portafolio invertido',
          fechas: S.slice(1).map(function (p) { return p.fecha; }),
          valores: S.slice(1).map(function (p) { return p.rentInv; }),
          formato: function (v) { return pct(v, 2, true); }, formatoEje: ejePct,
          tituloPunto: function (x) { return mesAnio(x) + (norm(tipoDe[x]) === 'parcial' ? ' (parcial, al ' + fecha(x) + ')' : ''); }
        }) +
        (r.dias < 365 ? '<p class="pie-hoja">La TIR anualiza un período de menos de un año, así que puede exagerar en ambos sentidos. La cifra acumulada es la más confiable por ahora.</p>' : '')));

      const w = esNum(f.wFlujo) ? f.wFlujo : 0.5;
      h.push(hoja('Por bloque', '<p class="explica">Rentabilidad encadenada de cada bloque desde el ' + fecha(S[0].fecha) + ' y sus aportes netos del período.</p><ul class="tabla-bloques">' +
        (f.ordenBloques || []).map(function (k) {
          const c = colorBloque(k);
          const rb = rentBloque(S, k, w);
          const actual = R.bloques.find(function (b) { return b.etiqueta === k; });
          return '<li><span class="n"><span class="marca" style="background:' + c + '"></span>' + esc(k) + '</span><span class="v">' + pesos(actual ? actual.valor : null) + '</span>' +
            '<span class="s con-spark"><span>Rentabilidad <b class="' + claseSigno(rb.rent, 0.0005) + '">' + pct(rb.rent, 1, true) + '</b>, aportes ' + pesos(rb.aportes, { signo: true }) + '</span>' +
            sparkline(S.map(function (p) { return p.bloques[k]; }), c) + '</span></li>';
        }).join('') + '</ul>'));
    }

    /* Por institución e instrumento (se arma con las fotos importadas) */
    const fotos = M.fotosOrdenadas(app.estado);
    if (fotos.length < 2) {
      h.push(hoja('Por institución e instrumento', '<p class="explica">Esta vista se construye con tus importaciones. Hoy hay una sola foto de posiciones (' + fecha(fotos[0].fecha) +
        '); desde la próxima importación podrás ver cómo cambia cada institución e instrumento.</p>'));
    } else {
      const ultF = fotos[fotos.length - 1], antF = fotos[fotos.length - 2];
      const nombres = [];
      fotos.forEach(function (fo) { fo.tenencias.forEach(function (t) { if (nombres.indexOf(t.institucion) < 0) nombres.push(t.institucion); }); });
      const valorInst = function (fo, n) { return suma(fo.tenencias.filter(function (t) { return t.institucion === n; }), function (t) { return t.valorCLP; }); };
      const filasInst = nombres.map(function (n) { return { n: n, v: valorInst(ultF, n), a: valorInst(antF, n), serie: fotos.map(function (fo) { return valorInst(fo, n); }) }; })
        .sort(function (a, b) { return b.v - a.v; });
      const cambios = [];
      const ids = {};
      ultF.tenencias.concat(antF.tenencias).forEach(function (t) { ids[t.id] = t; });
      Object.keys(ids).forEach(function (id) {
        const a = antF.tenencias.find(function (t) { return t.id === id; });
        const b = ultF.tenencias.find(function (t) { return t.id === id; });
        cambios.push({ t: ids[id], d: (b ? b.valorCLP : 0) - (a ? a.valorCLP : 0) });
      });
      cambios.sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); });
      h.push(hoja('Por institución e instrumento', '<p class="explica">Comparación entre tus ' + plural(fotos.length, 'foto', 'fotos') + ' importadas. Las variaciones incluyen tus aportes.</p><ul class="tabla-bloques">' +
        filasInst.map(function (x, i) {
          return '<li><span class="n"><span class="marca" style="background:' + PALETA[i % PALETA.length] + '"></span>' + esc(x.n) + '</span><span class="v">' + pesos(x.v) + '</span>' +
            '<span class="s con-spark"><span>Desde el ' + fecha(antF.fecha) + ': <b class="' + claseSigno(x.v - x.a, 0.5) + '">' + pesos(x.v - x.a, { signo: true }) + '</b></span>' +
            sparkline(x.serie, PALETA[i % PALETA.length]) + '</span></li>';
        }).join('') + '</ul><h3 class="subtitulo">Mayores cambios desde el ' + fecha(antF.fecha) + '</h3><ul class="lista-simple">' +
        cambios.slice(0, 6).map(function (c) {
          return '<li>' + esc((c.t.ticker || c.t.nombre) + ' (' + c.t.institucion + ')') + ': <b class="' + claseSigno(c.d, 0.5) + '">' + pesos(c.d, { signo: true }) + '</b></li>';
        }).join('') + '</ul>'));
    }

    /* Fintual desde 2021 */
    const FM = app.estado.fintualMensual || [];
    if (FM.length > 1) {
      const u = FM[FM.length - 1];
      const anios = diasEntre(FM[0].fecha, u.fecha) / 365.25;
      const acum = esNum(u.indice) ? u.indice / 100 - 1 : null;
      const anual = esNum(acum) && anios > 1 ? Math.pow(1 + acum, 1 / anios) - 1 : null;
      h.push(hoja('Fintual desde ' + partesFecha(FM[0].fecha).a,
        '<p class="explica">Todos tus objetivos de Fintual juntos, mes a mes (hoja Fintual_Mensual).</p>' +
        grafico('evo-fintual', 'linea', {
          alto: 180, titulo: 'Fintual: saldo y aportes', fechas: FM.map(function (x) { return x.fecha; }),
          tituloPunto: mesAnio, etiquetaX: function (x) { return String(partesFecha(x).a); },
          series: [
            { nombre: 'Saldo', color: 'var(--c-vivienda)', valores: FM.map(function (x) { return x.saldo; }) },
            { nombre: 'Aportado', color: 'var(--tinta-3)', discontinua: true, grosor: 1.6, valores: FM.map(function (x) { return x.aportado; }) }
          ]
        }) +
        pequenas([
          ['Saldo', pesos(u.saldo)],
          ['Aportes netos', pesos(u.aportado)],
          ['Ganancia', pesos(u.saldo - num(u.aportado), { signo: true }), claseSigno(u.saldo - num(u.aportado), 0.5)],
          ['Rentabilidad acumulada', pct(acum, 1, true), claseSigno(acum)]
        ]) +
        (esNum(anual) ? '<p class="pie-hoja">Equivale a ' + pct(anual, 1) + ' anual compuesto, sin el efecto de tus aportes. Incluye el APV-A de Fintual.</p>' : '')));
    }
    return h.join('');
  }

  /* ---------- Movimientos ---------- */

  function vistaMovimientos() {
    const R = resumenActual();
    if (!R) return sinDatos('Movimientos');
    const h = [cabecera('Movimientos', 'Aportes, mercado, dividendos y operaciones', true), bandaVersion()];
    const seg = segmentos('mov', [['mes', 'Por mes'], ['dividendos', 'Dividendos'], ['operaciones', 'Operaciones']], app.ui.mov, 'Tipo de movimiento');
    if (app.ui.mov === 'dividendos') h.push(movDividendos(R, seg));
    else if (app.ui.mov === 'operaciones') h.push(movOperaciones(R, seg));
    else h.push(movPorMes(R, seg));
    return h.join('');
  }

  function movPorMes(R, seg) {
    const S = R.serie;
    const ult = S[S.length - 1];
    const anio = partesFecha(ult.fecha).a;
    const delAnio = S.filter(function (p) { return p.desde && partesFecha(p.fecha).a === anio; });
    let idx = 1;
    delAnio.forEach(function (p) { idx *= 1 + num(p.rentTotal); });
    const aportes = suma(delAnio, function (p) { return p.flujo; });
    const mercado = suma(delAnio, function (p) { return p.mercado; });
    const primero = hoja('', seg + '<h2 class="titulo-suelto">' + anio + ', hasta el ' + fecha(ult.fecha) + '</h2>' +
      pequenas([
        [aportes < 0 ? 'Retiros netos' : 'Aportes netos', pesos(aportes)],
        ['Resultado de mercado', pesos(mercado, { signo: true }), claseSigno(mercado, 0.5)],
        ['Dividendos cobrados', pesos(suma(delAnio, function (p) { return p.dividendos; }))],
        ['Rentabilidad del año', delAnio.length ? pct(idx - 1, 2, true) : '—', claseSigno(idx - 1)]
      ]) +
      '<p class="pie-hoja">Aportes y retiros son los flujos que registras en Historial; el resto de la variación es mercado. Los dividendos ya están dentro de los saldos.</p>');
    const filas = S.slice().reverse().map(function (p) {
      const guardado = app.estado.periodos[p.fecha] || {};
      const parcial = norm(p.tipo) === 'parcial';
      const titulo = mesAnio(p.fecha) + (parcial ? ' (al ' + fecha(p.fecha).slice(0, 5) + ')' : '');
      if (!p.desde) {
        return '<li><button class="fila" data-accion="periodo" data-fecha="' + p.fecha + '"><span class="izq"><span class="principal">' + esc(titulo) +
          '</span><span class="secundario">Punto de partida de la historia</span></span><span class="der"><span class="monto">' + pesos(p.total) + '</span></span></button></li>';
      }
      const sec = (p.flujo < 0 ? 'Retiros ' + pesos(-p.flujo) : 'Aportes ' + pesos(p.flujo)) + ', mercado ' + pesos(p.mercado, { signo: true }) +
        (guardado.estado === 'conservado' ? ', conservado' : '');
      return '<li><button class="fila" data-accion="periodo" data-fecha="' + p.fecha + '"><span class="izq"><span class="principal">' + esc(titulo) + '</span><span class="secundario">' + sec + '</span></span>' +
        '<span class="der"><span class="monto ' + claseSigno(p.variacion, 0.5) + '">' + pesos(p.variacion, { signo: true }) + '</span><span class="detalle ' + claseSigno(p.rentTotal, 0.00005) + '">' + pct(p.rentTotal, 2, true) + '</span></span></button></li>';
    }).join('');
    const reemplazados = Object.keys(app.estado.periodos).filter(function (k) { return app.estado.periodos[k].estado === 'reemplazado'; });
    return primero + hoja('Cierres', '<ul class="lista">' + filas + '</ul>' +
      (reemplazados.length ? '<p class="pie-hoja">Cierres parciales reemplazados por uno posterior (se guardan, pero no cuentan): ' + reemplazados.map(fecha).join(', ') + '.</p>' : ''),
      { sinRelleno: true });
  }

  function abrirPeriodo(fechaP) {
    const R = resumenActual();
    const S = R.serie;
    const i = S.findIndex(function (x) { return x.fecha === fechaP; });
    if (i < 0) return;
    const p = S[i], prev = i > 0 ? S[i - 1] : null;
    const guardado = app.estado.periodos[fechaP] || {};
    const h = ['<h2>' + esc(mesAnio(p.fecha)) + '</h2><p class="sub">' + esc(tipoCierre(p.tipo)) + ' al ' + fecha(p.fecha) +
      (prev ? ', ' + plural(p.dias, 'día', 'días') + ' desde el ' + fecha(prev.fecha) : '') + '</p>',
      '<p class="grande">' + pesos(p.total) + '</p><p class="sub">Con departamento ' + pesos(p.patrimonioNeto) + '</p>'];
    h.push(dl([
      prev ? ['Variación', '<span class="' + claseSigno(p.variacion, 0.5) + '">' + pesos(p.variacion, { signo: true }) + '</span>'] : null,
      prev ? [p.flujo < 0 ? 'Retiros netos' : 'Aportes netos', pesos(Math.abs(p.flujo))] : null,
      prev ? ['Resultado de mercado', '<span class="' + claseSigno(p.mercado, 0.5) + '">' + pesos(p.mercado, { signo: true }) + '</span>'] : null,
      prev ? ['Rentabilidad del período', pct(p.rentTotal, 2, true), 'Invertido: ' + pct(p.rentInv, 2, true)] : null,
      ['Dividendos cobrados', pesos(p.dividendos), 'Informativo'],
      ['Dólar', precioTxt(p.tc)],
      ['UF', precioTxt(p.uf)],
      ['Departamento neto', numero(num(guardado.deptoUF), 0) + ' UF', pesos(p.deptoCLP)]
    ]));
    h.push('<h3>Por bloque</h3><ul class="tabla-bloques">' + Object.keys(p.bloques).map(function (k) {
      const v = p.bloques[k];
      let s = '';
      if (prev) {
        const fl = num(p.flujos[k]);
        const mk = v - num(prev.bloques[k]) - fl;
        s = '<span class="s">' + (fl < 0 ? 'Retiros ' + pesos(-fl) : 'Aportes ' + pesos(fl)) + ', mercado ' + pesos(mk, { signo: true }) + '</span>';
      }
      return '<li><span class="n"><span class="marca" style="background:' + colorBloque(k) + '"></span>' + esc(k) + '</span><span class="v">' + pesos(v) + '</span>' + s + '</li>';
    }).join('') + '</ul>');
    const reg = (app.estado.registro || []).find(function (r) { return r.id === guardado.importado; });
    const traza = [];
    if (reg) traza.push('Tomado de ' + esc(reg.archivo) + ' el ' + momento(reg.fecha) + '.');
    if (guardado.revisiones && guardado.revisiones.length) traza.push('Se corrigió en ' + plural(guardado.revisiones.length, 'importación', 'importaciones') + '; las versiones anteriores quedan guardadas.');
    if (guardado.estado === 'conservado') traza.push('Ya no está en la planilla, pero se conserva y sigue contando.');
    if (traza.length) h.push('<h3>Trazabilidad</h3><p class="sub">' + traza.join(' ') + '</p>');
    h.push('<div class="acciones"><button class="boton secundario" data-accion="cerrar-panel">Cerrar</button></div>');
    abrirPanel(h.join(''), 'Detalle de ' + mesAnio(p.fecha));
  }

  function porMes(lista, valor) {
    const grupos = [];
    lista.forEach(function (x) {
      const k = x.fecha.slice(0, 7);
      let g = grupos[grupos.length - 1];
      if (!g || g.k !== k) { g = { k: k, fecha: x.fecha, items: [], total: 0 }; grupos.push(g); }
      g.items.push(x);
      g.total += num(valor(x));
    });
    return grupos;
  }

  function movDividendos(R, seg) {
    const todos = app.estado.libros.dividendos.slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    const plataformas = ['Todas'];
    todos.forEach(function (d) { if (plataformas.indexOf(d.plataforma) < 0) plataformas.push(d.plataforma); });
    if (plataformas.indexOf(app.ui.divPlataforma) < 0) app.ui.divPlataforma = 'Todas';
    const lista = todos.filter(function (d) { return app.ui.divPlataforma === 'Todas' || d.plataforma === app.ui.divPlataforma; });
    const hasta = R.foto.fecha, desde = restarMeses(hasta, 12);
    const ult12 = lista.filter(function (d) { return d.fecha > desde && d.fecha <= hasta; });
    const meses = [];
    for (let k = 11; k >= 0; k--) {
      const f = restarMeses(hasta, k);
      const clave = f.slice(0, 7);
      meses.push({ fecha: f, valor: suma(lista.filter(function (d) { return d.fecha.slice(0, 7) === clave; }), function (d) { return d.netoCLP; }) });
    }
    const primero = hoja('', seg + chips('div-plat', plataformas.map(function (p) { return [p, p]; }), app.ui.divPlataforma, 'Plataforma') +
      pequenas([
        ['Últimos 12 meses', pesos(suma(ult12, function (d) { return d.netoCLP; }))],
        app.ui.divPlataforma === 'Todas' ? ['Estimado para los próximos 12', pesos(R.divAnualCLP)] : ['Pagos en 12 meses', numero(ult12.length)]
      ]) +
      '<h3 class="subtitulo">Por mes, netos en pesos</h3>' +
      grafico('mov-div', 'barras', {
        alto: 150, titulo: 'Dividendos por mes', fechas: meses.map(function (m) { return m.fecha; }), valores: meses.map(function (m) { return m.valor; }),
        colorPos: 'var(--pirita)', formato: function (v) { return pesos(v); }
      }) +
      '<p class="pie-hoja">Montos netos de retención. Los pagos en dólares se convierten a pesos según la columna «Neto en pesos (aprox.)» de la planilla.</p>');
    if (!lista.length) return primero + hoja('', '<p class="vacio">No hay dividendos registrados.</p>');
    const grupos = porMes(lista, function (d) { return d.netoCLP; });
    return primero + '<section class="hoja sin-relleno">' + grupos.map(function (g) {
      return '<h3 class="mes-lista"><span>' + esc(mesAnio(g.fecha)) + '</span><span>' + pesos(g.total) + '</span></h3><ul class="lista">' + g.items.map(function (d) {
        return '<li><div class="fila"><span class="izq"><span class="principal">' + esc(d.ticker) + '</span><span class="secundario">' + esc(d.plataforma) + ', ' + fecha(d.fecha) +
          (d.retencion > 0 ? ', retención ' + monto(d.retencion, d.moneda) : '') + '</span></span><span class="der"><span class="monto">' + monto(d.neto, d.moneda) + '</span>' +
          (d.moneda !== 'CLP' ? '<span class="detalle">≈ ' + pesos(d.netoCLP) + '</span>' : '') + '</span></div></li>';
      }).join('') + '</ul>';
    }).join('') + '</section>';
  }

  function movOperaciones(R, seg) {
    const todas = app.estado.libros.transacciones.slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    const tipos = ['Todas'];
    todas.forEach(function (o) { if (tipos.indexOf(o.tipo) < 0) tipos.push(o.tipo); });
    if (tipos.indexOf(app.ui.opTipo) < 0) app.ui.opTipo = 'Todas';
    const lista = todas.filter(function (o) { return app.ui.opTipo === 'Todas' || o.tipo === app.ui.opTipo; });
    const aperturas = todas.filter(function (o) { return norm(o.tipo) === 'apertura'; });
    const primero = hoja('', seg + chips('op-tipo', tipos.map(function (t) { return [t, t]; }), app.ui.opTipo, 'Tipo de operación') +
      '<p class="explica">' + plural(todas.length, 'operación registrada', 'operaciones registradas') + ' en la hoja Transacciones.' +
      (aperturas.length ? ' «Apertura» son los saldos iniciales al ' + fecha(aperturas[aperturas.length - 1].fecha) + ', no compras nuevas.' : '') + '</p>');
    if (!lista.length) return primero;
    const grupos = porMes(lista, function () { return 0; });
    return primero + '<section class="hoja sin-relleno">' + grupos.map(function (g) {
      return '<h3 class="mes-lista"><span>' + esc(mesAnio(g.fecha)) + '</span><span>' + plural(g.items.length, 'operación', 'operaciones') + '</span></h3><ul class="lista">' + g.items.map(function (o) {
        const det = esNum(o.resultado)
          ? '<span class="detalle ' + claseSigno(o.resultado, 0.005) + '">Resultado ' + monto(o.resultado, o.moneda, { signo: true }) + '</span>'
          : (o.comision > 0 ? '<span class="detalle">Comisión ' + monto(o.comision, o.moneda) + '</span>' : '');
        return '<li><div class="fila"><span class="izq"><span class="principal">' + esc(o.tipo + ' ' + o.ticker) + '</span><span class="secundario">' + esc(o.plataforma) + ', ' + fecha(o.fecha) +
          ', ' + cantidadTxt(o.cantidad) + (esNum(o.precio) ? ' a ' + precioTxt(o.precio, o.moneda) : '') + '</span></span><span class="der"><span class="monto">' + monto(o.montoNeto, o.moneda) + '</span>' + det + '</span></div></li>';
      }).join('') + '</ul>';
    }).join('') + '</section>';
  }

  /* ---------- Datos ---------- */

  function ajusteInterruptor(clave, titulo, sub, marcado) {
    return '<div class="ajuste"><div class="izq"><span id="aj-' + clave + '">' + esc(titulo) + '</span><small>' + esc(sub) + '</small></div>' +
      '<label class="interruptor"><input type="checkbox" role="switch" data-cambio="ajuste" data-ajuste="' + clave + '" aria-labelledby="aj-' + clave + '"' +
      (marcado ? ' checked' : '') + '><span></span></label></div>';
  }

  function tamanoTxt(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return numero(bytes / 1024, 0) + ' KB';
    return numero(bytes / 1024 / 1024, 1) + ' MB';
  }

  function resumenRegistro(s) {
    if (!s) return '';
    const partes = [];
    if (s.nuevos) partes.push(plural(s.nuevos, 'cierre nuevo', 'cierres nuevos'));
    if (s.actualizados) partes.push(plural(s.actualizados, 'cierre corregido', 'cierres corregidos'));
    if (s.reemplazados) partes.push(plural(s.reemplazados, 'parcial reemplazado', 'parciales reemplazados'));
    if (s.conservados) partes.push(plural(s.conservados, 'cierre conservado', 'cierres conservados'));
    if (s.instrumentosNuevos && s.instrumentosNuevos.length) partes.push('instrumentos nuevos: ' + s.instrumentosNuevos.join(', '));
    if (s.instrumentosSalientes && s.instrumentosSalientes.length) partes.push('salieron: ' + s.instrumentosSalientes.join(', '));
    if (s.txAgregadas) partes.push(plural(s.txAgregadas, 'operación nueva', 'operaciones nuevas'));
    if (s.dvAgregados) partes.push(plural(s.dvAgregados, 'dividendo nuevo', 'dividendos nuevos'));
    if (!partes.length) return 'Sin cambios.';
    const t = partes.join(', ');
    return t[0].toUpperCase() + t.slice(1) + '.';
  }

  function listaFechas(fechas) {
    if (fechas.length <= 4) return fechas.map(fecha).join(', ');
    return fecha(fechas[0]) + ' a ' + fecha(fechas[fechas.length - 1]);
  }

  function vistaDatos() {
    const e = app.estado;
    const datos = hayDatos();
    const reg = datos && e.registro.length ? e.registro[e.registro.length - 1] : null;
    const h = [cabecera('Datos', 'Todo se guarda solo en este teléfono.'), bandaVersion(), bandaErrorBD()];

    h.push(hoja('Actualizar datos',
      '<p class="explica">Cada mes, guarda la planilla en Excel y luego impórtala aquí. La app agrega los cierres nuevos y nunca borra los anteriores.</p>' +
      (reg ? dl([['Última importación', momento(reg.fecha), esc(reg.archivo)], ['Foto vigente', fecha(ultimaFoto().fecha), esc(tipoCierre(ultimaFoto().tipo))]]) : '') +
      '<div class="acciones"><button class="boton" data-accion="importar">Importar planilla</button>' +
      (app.deshacer ? '<button class="boton secundario" data-accion="deshacer">Deshacer la última actualización</button>' : '') + '</div>'));

    let estadoResp = app.ajustes.ultimoRespaldo ? 'Último respaldo: ' + momento(app.ajustes.ultimoRespaldo) + '.' : 'Aún no has creado un respaldo.';
    if (datos && reg && (!app.ajustes.ultimoRespaldo || app.ajustes.ultimoRespaldo < reg.fecha)) estadoResp += ' <b>Hay cambios sin respaldar.</b>';
    h.push(hoja('Respaldo',
      '<p class="explica">El respaldo es un archivo .json con toda tu historia. Guárdalo fuera del teléfono (por ejemplo, en Google Drive) para no perder nada si cambias de equipo o desinstalas la app.</p>' +
      '<p class="explica">' + estadoResp + '</p><div class="acciones">' +
      (datos ? '<button class="boton" data-accion="respaldo-descargar">Descargar respaldo</button>' +
        (app.puedeCompartir ? '<button class="boton secundario" data-accion="respaldo-compartir">Compartir respaldo (Drive, correo…)</button>' : '') : '') +
      '<button class="boton secundario" data-accion="restaurar">Restaurar un respaldo</button></div>'));

    h.push(hoja('Privacidad',
      ajusteInterruptor('ocultarMontos', 'Ocultar montos', 'Muestra $•••••• en vez de cifras; los porcentajes siguen visibles.', app.ocultar) +
      ajusteInterruptor('ocultarAlAbrir', 'Ocultar montos al abrir', 'Cada vez que abras la app o vuelvas a ella después de un minuto.', app.ajustes.ocultarAlAbrir) +
      ajusteInterruptor('pin', 'Bloqueo con PIN', 'Pide un PIN de 4 a 6 dígitos al abrir y al volver después de un minuto.', !!app.ajustes.pinHash) +
      (app.ajustes.pinHash ? '<button class="enlace" data-accion="pin-cambiar">Cambiar PIN</button>' : '') +
      '<p class="pie-hoja">El PIN evita miradas accidentales, pero no cifra los datos. La protección de fondo es el bloqueo de pantalla del teléfono.</p>'));

    if (datos) {
      const f = ultimaFoto();
      h.push(hoja('Parámetros de la foto', dl([
        ['Fecha de corte', fecha(f.fecha), esc(tipoCierre(f.tipo))],
        ['Dólar', precioTxt(f.tc), f.tcFuente ? 'Fuente: ' + esc(f.tcFuente) : ''],
        ['UF', precioTxt(f.uf), esc(f.ufNota || '')],
        ['Departamento', numero(f.deptoUF, 0) + ' UF neto', esNum(f.deptoValorUF) && esNum(f.deptoDeudaUF) ? 'Valor ' + numero(f.deptoValorUF, 0) + ' UF menos deuda ' + numero(f.deptoDeudaUF, 0) + ' UF' : ''],
        esNum(f.numeroLF) ? ['Número de libertad financiera', pesos(f.numeroLF)] : null,
        ['APV dentro del perímetro', f.incluirAPV ? 'Sí' : 'No'],
        ['Peso de los flujos (Dietz)', numero(f.wFlujo, 2)],
        esNum(f.retEEUU) ? ['Retención EE.UU. sobre dividendos', pct(f.retEEUU, 0)] : null
      ]) + '<p class="pie-hoja">Vienen de la hoja Parámetros. Para cambiarlos, edítalos en Excel y vuelve a importar.</p>'));

      const P = Object.keys(e.periodos).map(function (k) { return e.periodos[k]; });
      const cuenta = function (est) { return P.filter(function (p) { return (p.estado || 'activo') === est; }).length; };
      const fotos = M.fotosOrdenadas(e).map(function (x) { return x.fecha; });
      h.push(hoja('Historia guardada', dl([
        ['Cierres', numero(P.length), [cuenta('activo') + ' activos', cuenta('conservado') ? cuenta('conservado') + ' conservados' : '', cuenta('reemplazado') ? cuenta('reemplazado') + ' parciales reemplazados' : ''].filter(Boolean).join(', ')],
        ['Fotos de posiciones', numero(fotos.length), listaFechas(fotos)],
        ['Operaciones', numero(e.libros.transacciones.length)],
        ['Dividendos', numero(e.libros.dividendos.length)],
        ['Meses de Fintual', numero((e.fintualMensual || []).length)],
        ['Espacio usado', tamanoTxt(new Blob([JSON.stringify(e)]).size)],
        ['Almacenamiento persistente', '<span id="persistente">Revisando…</span>']
      ])));

      h.push(hoja('Registro de importaciones', '<ul class="registro">' + e.registro.slice().reverse().slice(0, 12).map(function (r) {
        return '<li><strong>' + momento(r.fecha) + '</strong><span>' + esc(r.archivo) + ', foto al ' + fecha(r.corte) + '. ' + esc(resumenRegistro(r.resumen)) + '</span>' +
          (r.avisos && r.avisos.length ? '<span class="avisos-registro">' + r.avisos.map(esc).join('<br>') + '</span>' : '') + '</li>';
      }).join('') + '</ul>'));

      h.push(hoja('Borrar datos', '<p class="explica">Elimina de este teléfono toda la historia, los ajustes y el PIN. Te conviene descargar un respaldo antes.</p>' +
        '<div class="acciones"><button class="boton peligro" data-accion="borrar-todo">Borrar todos los datos</button></div>'));
    }
    h.push('<p class="pie-app">Patrimonio ' + VERSION_APP + '. Funciona sin conexión; no usa servidores, cuentas ni rastreadores.</p>');
    return h.join('');
  }

  function completarDatos() {
    const el = $('#persistente');
    if (!el) return;
    if (!(navigator.storage && navigator.storage.persisted)) { el.textContent = 'No disponible'; return; }
    navigator.storage.persisted().then(function (v) {
      el.textContent = v ? 'Sí' : 'No';
      if (!v) el.insertAdjacentHTML('afterend', '<small>Chrome podría liberar el espacio si el teléfono se queda sin memoria. Instalar la app ayuda a evitarlo; igual, mantén un respaldo.</small>');
    }).catch(function () { el.textContent = 'No disponible'; });
  }

  /* ---------- Hojas inferiores (paneles) ---------- */

  let panelAbierto = false;
  let alCerrarPanel = null;

  function abrirPanel(html, etiqueta) {
    const capa = $('#capa');
    capa.innerHTML = '<div class="panel" role="dialog" aria-modal="true" tabindex="-1" aria-label="' + esc(etiqueta || 'Detalle') + '"><div class="asa"></div>' + html + '</div>';
    if (!panelAbierto) {
      panelAbierto = true;
      capa.classList.add('abierta');
      document.body.classList.add('con-panel');
      history.pushState(Object.assign({}, history.state || {}, { panel: true }), '');
    }
    const p = capa.querySelector('.panel');
    p.scrollTop = 0;
    p.focus({ preventScroll: true });
  }

  function ocultarPanel() {
    panelAbierto = false;
    const capa = $('#capa');
    capa.classList.remove('abierta');
    capa.innerHTML = '';
    document.body.classList.remove('con-panel');
    app.pendiente = null;
    pinFlujo = null;
    const cb = alCerrarPanel;
    alCerrarPanel = null;
    if (cb) cb();
  }

  function cerrarPanel() {
    return new Promise(function (res) {
      if (!panelAbierto) { res(); return; }
      alCerrarPanel = res;
      if (history.state && history.state.panel) history.back();
      else ocultarPanel();
    });
  }

  function panelCargando(titulo, texto) {
    abrirPanel('<h2>' + esc(titulo) + '</h2><div class="cargando"><i></i>' + esc(texto) + '</div>', titulo);
  }

  function panelError(titulo, mensaje, accion, textoAccion) {
    abrirPanel('<h2>' + esc(titulo) + '</h2><p class="sub">' + esc(mensaje) + '</p><div class="acciones">' +
      (accion ? '<button class="boton" data-accion="' + accion + '">' + esc(textoAccion) + '</button>' : '') +
      '<button class="boton secundario" data-accion="cerrar-panel">Cerrar</button></div>', titulo);
  }

  /* ---------- Importación de la planilla ---------- */

  function elegirArchivo(id) {
    app.eligiendo = Date.now();
    const input = document.getElementById(id);
    input.value = '';
    input.click();
  }

  function cambiosLibro(agregados, quitados, uno, varios) {
    const p = [];
    if (agregados) p.push(numero(agregados) + ' ' + (agregados === 1 ? uno : varios));
    if (quitados) p.push(numero(quitados) + ' ya no ' + (quitados === 1 ? 'está' : 'están') + ' en la planilla');
    return p.length ? p.join(', ') : 'Sin cambios';
  }

  async function alElegirPlanilla(archivo) {
    panelCargando('Actualizar datos', 'Leyendo ' + archivo.name + '…');
    try {
      if (/\.csv$/i.test(archivo.name)) throw Object.assign(new Error('Un CSV trae una sola hoja y la app necesita varias (Historial, Foto_Mes, Posiciones, Fintual y Parámetros). Importa el archivo .xlsx completo.'), { planilla: true });
      if (!/\.xls[xm]$/i.test(archivo.name) && archivo.type.indexOf('spreadsheet') < 0) throw Object.assign(new Error('El archivo debe ser una planilla de Excel (.xlsx).'), { planilla: true });
      const buf = await archivo.arrayBuffer();
      const lectura = await M.leerInversiones(buf);
      const dif = M.comparar(app.estado, lectura);
      app.pendiente = { tipo: 'planilla', lectura: lectura, dif: dif, archivo: archivo.name };
      abrirPanel(htmlVistaPrevia(app.pendiente), 'Revisar importación');
    } catch (e) {
      console.error(e);
      panelError('No pude leer la planilla', e.planilla ? e.message : 'El archivo no parece una planilla de Excel válida. Detalle técnico: ' + e.message, 'importar', 'Elegir otro archivo');
    }
  }

  function htmlVistaPrevia(p) {
    const L = p.lectura, d = p.dif, f = L.foto, per = d.periodos;
    const iconos = { ok: '✓', aviso: '!', error: '×' };
    const controles = L.controles.slice();
    if (hayDatos()) {
      const ult = ultimaFoto();
      if (f.fecha < ult.fecha) controles.push({ nivel: 'aviso', texto: 'Esta foto (' + fecha(f.fecha) + ') es anterior a la más reciente guardada (' + fecha(ult.fecha) + '). Se agregará a la historia, pero Inicio seguirá mostrando la más reciente.' });
    }
    const sinCambios = !per.nuevos.length && !per.actualizados.length && !per.reemplazados.length && d.reemplazaFoto &&
      !d.libros.txAgregadas && !d.libros.txQuitadas && !d.libros.dvAgregados && !d.libros.dvQuitados;
    const inst = d.instrumentos;
    const filas = [
      ['Foto de posiciones', d.reemplazaFoto ? 'Reemplaza la del ' + fecha(d.corte) : 'Nueva, al ' + fecha(d.corte), plural(f.tenencias.length, 'posición', 'posiciones')],
      ['Cierres nuevos', per.nuevos.length ? numero(per.nuevos.length) : 'Ninguno', per.nuevos.length ? listaFechas(per.nuevos) : ''],
      per.actualizados.length ? ['Cierres corregidos', numero(per.actualizados.length), per.actualizados.map(function (a) { return esc(fecha(a.fecha) + ': ' + a.cambios.join(', ')); }).join('<br>') + '<br>Se guarda la versión anterior.'] : null,
      per.iguales.length ? ['Cierres sin cambios', numero(per.iguales.length)] : null,
      per.reemplazados.length ? ['Parciales reemplazados', numero(per.reemplazados.length), listaFechas(per.reemplazados) + '. Quedan guardados, pero dejan de contar.'] : null,
      per.conservados.length ? ['Cierres que ya no vienen', numero(per.conservados.length), listaFechas(per.conservados) + '. Se mantienen y siguen contando.'] : null,
      inst.primera ? null : ['Instrumentos nuevos', inst.nuevos.length ? numero(inst.nuevos.length) : 'Ninguno', esc(inst.nuevos.join(', '))],
      inst.primera ? null : ['Instrumentos que salieron', inst.salientes.length ? numero(inst.salientes.length) : 'Ninguno', esc(inst.salientes.join(', '))],
      ['Operaciones', numero(d.libros.transacciones), cambiosLibro(d.libros.txAgregadas, d.libros.txQuitadas, 'nueva', 'nuevas')],
      ['Dividendos', numero(d.libros.dividendos), cambiosLibro(d.libros.dvAgregados, d.libros.dvQuitados, 'nuevo', 'nuevos')],
      ['Meses de Fintual', numero(L.fintualMensual.length)]
    ];
    return '<h2>Revisa antes de guardar</h2><p class="sub">' + esc(p.archivo) + '</p>' +
      '<p class="grande">' + pesos(f.total) + '</p><p class="sub">Foto al ' + fecha(f.fecha) + ' (' + esc(tipoCierre(f.tipo).toLowerCase()) + '), dólar ' +
      precioTxt(f.tc) + ', UF ' + precioTxt(f.uf) + '</p>' +
      '<h3>Controles</h3>' + controles.map(function (c) {
        return '<div class="control ' + c.nivel + '"><b aria-hidden="true">' + iconos[c.nivel] + '</b><span>' + esc(c.texto) + '</span></div>';
      }).join('') +
      '<h3>Qué se guardará</h3>' + dl(filas) +
      '<p class="sub nota-panel">' + (sinCambios ? 'Los cierres y los libros no cambian; solo se reemplaza la foto del mismo día. ' : '') +
      'Nada se borra: los cierres anteriores quedan guardados y puedes deshacer esta actualización desde Datos.</p>' +
      '<div class="acciones"><button class="boton" data-accion="confirmar-importacion">Guardar actualización</button>' +
      '<button class="boton secundario" data-accion="cerrar-panel">Cancelar</button></div>';
  }

  async function confirmarImportacion() {
    const p = app.pendiente;
    if (!p || p.tipo !== 'planilla') return;
    const meta = { id: 'imp-' + Date.now().toString(36), fecha: new Date().toISOString(), archivo: p.archivo };
    const nuevo = M.aplicar(app.estado, p.lectura, p.dif, meta);
    const deshacer = { estado: app.estado, fecha: meta.fecha, motivo: 'importación de ' + p.archivo };
    await BD.guardarVarios({ estado: nuevo, deshacer: deshacer });
    app.estado = nuevo;
    app.deshacer = deshacer;
    app.ui.fotoCartera = null;
    pedirPersistencia();
    await cerrarPanel();
    irA('inicio', true);
    aviso('Datos actualizados al ' + fecha(p.lectura.foto.fecha));
  }

  /* ---------- Respaldo y restauración ---------- */

  function archivoRespaldo(tipo) {
    const datos = { app: 'patrimonio', formato: M.FORMATO, version: VERSION_APP, exportado: new Date().toISOString(), estado: app.estado };
    return new File([JSON.stringify(datos)], 'patrimonio-respaldo-' + hoyISO() + '.json', { type: tipo || 'application/json' });
  }

  async function marcarRespaldo() {
    app.ajustes.ultimoRespaldo = new Date().toISOString();
    await guardarAjustes();
    if (app.vista === 'datos' && !panelAbierto) render({ mantenerScroll: true });
  }

  async function descargarRespaldo() {
    if (!hayDatos()) return;
    const archivo = archivoRespaldo();
    const url = URL.createObjectURL(archivo);
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    await marcarRespaldo();
    aviso('Respaldo descargado: ' + archivo.name);
  }

  async function compartirRespaldo() {
    if (!hayDatos()) return;
    let archivo = archivoRespaldo();
    if (!(navigator.canShare && navigator.canShare({ files: [archivo] }))) archivo = archivoRespaldo('text/plain');
    if (!(navigator.canShare && navigator.canShare({ files: [archivo] }))) return descargarRespaldo();
    try {
      app.eligiendo = Date.now();
      await navigator.share({ files: [archivo], title: 'Respaldo de Patrimonio' });
      await marcarRespaldo();
      aviso('Respaldo compartido');
    } catch (e) {
      if (e.name !== 'AbortError') aviso('No se pudo compartir: ' + e.message);
    }
  }

  async function alElegirRespaldo(archivo) {
    panelCargando('Restaurar respaldo', 'Leyendo ' + archivo.name + '…');
    try {
      const texto = await archivo.text();
      let obj;
      try { obj = JSON.parse(texto); } catch (e) { throw new Error('El archivo no es un respaldo de esta app (no es un JSON válido).'); }
      const estado = M.validarRespaldo(obj);
      app.pendiente = { tipo: 'respaldo', estado: estado, obj: obj, archivo: archivo.name };
      const fotos = M.fotosOrdenadas(estado);
      const ult = fotos[fotos.length - 1];
      abrirPanel('<h2>Restaurar respaldo</h2><p class="sub">' + esc(archivo.name) + '</p>' +
        (ult ? '<p class="grande">' + pesos(ult.total) + '</p><p class="sub">Foto más reciente: ' + fecha(ult.fecha) + '</p>' : '') +
        dl([
          ['Creado', obj.exportado ? momento(obj.exportado) : '—'],
          ['Cierres', numero(Object.keys(estado.periodos).length)],
          ['Fotos de posiciones', numero(fotos.length), listaFechas(fotos.map(function (x) { return x.fecha; }))],
          ['Importaciones registradas', numero(estado.registro.length)]
        ]) +
        '<p class="sub nota-panel">' + (hayDatos() ? 'Reemplazará los datos actuales de este teléfono. Podrás deshacerlo desde Datos.' : 'Se cargará toda la historia del respaldo.') +
        ' Tus ajustes de privacidad y el PIN no cambian.</p>' +
        '<div class="acciones"><button class="boton" data-accion="confirmar-restauracion">Restaurar</button><button class="boton secundario" data-accion="cerrar-panel">Cancelar</button></div>',
        'Restaurar respaldo');
    } catch (e) {
      panelError('No pude usar ese archivo', e.message, 'restaurar', 'Elegir otro archivo');
    }
  }

  async function confirmarRestauracion() {
    const p = app.pendiente;
    if (!p || p.tipo !== 'respaldo') return;
    const deshacer = { estado: app.estado, fecha: new Date().toISOString(), motivo: 'restauración de ' + p.archivo };
    await BD.guardarVarios({ estado: p.estado, deshacer: deshacer });
    app.estado = p.estado;
    app.deshacer = deshacer;
    app.ui.fotoCartera = null;
    pedirPersistencia();
    await cerrarPanel();
    irA('inicio', true);
    aviso('Respaldo restaurado');
  }

  /* ---------- Deshacer y borrar ---------- */

  function pedirDeshacer() {
    const d = app.deshacer;
    if (!d) return;
    abrirPanel('<h2>Deshacer la última actualización</h2><p class="sub">Tus datos volverán a como estaban antes de la ' + esc(d.motivo) + ' (' + momento(d.fecha) + ').' +
      (d.estado ? '' : ' En ese momento no había datos, así que la app quedará vacía.') + ' Solo se puede deshacer una vez.</p>' +
      '<div class="acciones"><button class="boton" data-accion="confirmar-deshacer">Deshacer</button><button class="boton secundario" data-accion="cerrar-panel">Cancelar</button></div>',
      'Deshacer');
  }

  async function confirmarDeshacer() {
    const d = app.deshacer;
    if (!d) return;
    await BD.guardarVarios({ estado: d.estado || undefined, deshacer: undefined });
    app.estado = d.estado || null;
    app.deshacer = null;
    app.ui.fotoCartera = null;
    await cerrarPanel();
    render({ mantenerScroll: true });
    aviso('Se deshizo la última actualización');
  }

  function pedirBorrado() {
    abrirPanel('<h2>¿Borrar todos los datos?</h2><p class="sub">Se eliminarán de este teléfono los cierres, fotos, operaciones, dividendos, ajustes y el PIN. No se puede deshacer.</p>' +
      '<div class="acciones">' + (hayDatos() ? '<button class="boton secundario" data-accion="respaldo-descargar">Descargar un respaldo antes</button>' : '') +
      '<button class="boton peligro" data-accion="confirmar-borrar">Borrar todo</button><button class="boton secundario" data-accion="cerrar-panel">Cancelar</button></div>',
      'Borrar datos');
  }

  function ajustesIniciales() {
    return { ocultarMontos: false, ocultarAlAbrir: false, pinHash: null, pinSal: null, pinLargo: 0, ultimoRespaldo: null };
  }

  async function borrarTodo() {
    await BD.borrarTodo();
    app.estado = null;
    app.deshacer = null;
    app.ajustes = ajustesIniciales();
    app.ocultar = false;
    app.ui.fotoCartera = null;
    app.ui.busqueda = '';
  }

  async function confirmarBorrado() {
    await borrarTodo();
    await cerrarPanel();
    irA('inicio', true);
    aviso('Se borraron todos los datos');
  }

  /* ---------- PIN y bloqueo ---------- */

  let pinFlujo = null;
  const bloqueo = { activo: false, entrada: '', intentos: 0, esperaHasta: 0 };

  function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }

  async function hashPin(pin, sal) {
    const datos = new TextEncoder().encode('patrimonio:' + sal + ':' + pin);
    return hex(await crypto.subtle.digest('SHA-256', datos));
  }

  function salNueva() { const a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a.buffer); }

  function puntosPin(llenos, total) {
    let s = '';
    for (let i = 0; i < total; i++) s += '<i class="' + (i < llenos ? 'lleno' : '') + '"></i>';
    return s;
  }

  function teclado(modo, conListo) {
    let t = '';
    for (let n = 1; n <= 9; n++) t += '<button type="button" data-pin="' + n + '">' + n + '</button>';
    t += conListo ? '<button type="button" class="texto" data-pin="ok">Listo</button>' : '<span></span>';
    t += '<button type="button" data-pin="0">0</button>';
    t += '<button type="button" class="texto" data-pin="borrar" aria-label="Borrar">' + ICONO.borrar + '</button>';
    return '<div class="teclado" data-modo="' + modo + '">' + t + '</div>';
  }

  function actualizarPuntos(raiz, llenos, total, error) {
    const p = raiz.querySelector('.puntos-pin');
    if (p) p.innerHTML = puntosPin(llenos, total);
    if (error !== undefined) { const e = raiz.querySelector('.error-pin'); if (e) e.textContent = error; }
  }

  function pinDisponible() { return !!(window.crypto && crypto.subtle); }

  function abrirConfigPin() {
    if (!pinDisponible()) {
      panelError('PIN no disponible', 'El PIN necesita que la app se abra con https (por ejemplo, desde GitHub Pages) o desde localhost.');
      return;
    }
    pinFlujo = { fase: 'nuevo', primero: '', entrada: '' };
    pintarConfigPin('');
  }

  function pintarConfigPin(error) {
    const f = pinFlujo;
    const nuevo = f.fase === 'nuevo';
    abrirPanel('<h2>' + (nuevo ? 'Elige un PIN' : 'Repite el PIN') + '</h2><p class="sub">' +
      (nuevo ? 'De 4 a 6 dígitos; toca Listo al terminar. Si lo olvidas, tendrás que borrar los datos y restaurar un respaldo.' : 'Escríbelo otra vez para confirmar.') + '</p>' +
      '<div class="caja-pin en-panel"><div class="puntos-pin">' + puntosPin(0, nuevo ? 6 : f.primero.length) + '</div><div class="error-pin" role="alert">' + esc(error) + '</div>' +
      teclado('config', nuevo) + '</div>', 'Configurar PIN');
  }

  async function teclaConfig(tecla) {
    const f = pinFlujo;
    if (!f) return;
    const total = f.fase === 'nuevo' ? 6 : f.primero.length;
    if (tecla === 'borrar') f.entrada = f.entrada.slice(0, -1);
    else if (/^\d$/.test(tecla) && f.entrada.length < total) f.entrada += tecla;
    if (f.fase === 'nuevo' && (tecla === 'ok' || f.entrada.length === 6)) {
      if (f.entrada.length < 4) { actualizarPuntos($('#capa'), f.entrada.length, total, 'Usa al menos 4 dígitos.'); return; }
      f.primero = f.entrada;
      f.entrada = '';
      f.fase = 'confirmar';
      pintarConfigPin('');
      return;
    }
    actualizarPuntos($('#capa'), f.entrada.length, total, '');
    if (f.fase === 'confirmar' && f.entrada.length === total) {
      if (f.entrada !== f.primero) {
        pinFlujo = { fase: 'nuevo', primero: '', entrada: '' };
        pintarConfigPin('Los PIN no coinciden. Vuelve a elegirlo.');
        return;
      }
      const sal = salNueva();
      app.ajustes.pinHash = await hashPin(f.primero, sal);
      app.ajustes.pinSal = sal;
      app.ajustes.pinLargo = f.primero.length;
      await guardarAjustes();
      pinFlujo = null;
      await cerrarPanel();
      render({ mantenerScroll: true });
      aviso('PIN activado');
    }
  }

  function pedirQuitarPin() {
    abrirPanel('<h2>¿Quitar el PIN?</h2><p class="sub">La app se abrirá sin pedir PIN. Tus datos no cambian.</p>' +
      '<div class="acciones"><button class="boton" data-accion="confirmar-quitar-pin">Quitar PIN</button><button class="boton secundario" data-accion="cerrar-panel">Cancelar</button></div>', 'Quitar PIN');
  }

  async function confirmarQuitarPin() {
    app.ajustes.pinHash = null;
    app.ajustes.pinSal = null;
    app.ajustes.pinLargo = 0;
    await guardarAjustes();
    await cerrarPanel();
    render({ mantenerScroll: true });
    aviso('PIN desactivado');
  }

  function mostrarBloqueo() {
    if (!app.ajustes.pinHash || !pinDisponible()) return;
    bloqueo.activo = true;
    bloqueo.entrada = '';
    document.body.classList.add('bloqueada');
    $('#bloqueo').hidden = false;
    pintarBloqueo('');
    ajustarColorBarra();
  }

  function pintarBloqueo(error) {
    $('#bloqueo').innerHTML = '<div class="caja-pin"><img src="icons/icon-192.png" alt=""><p>Ingresa tu PIN</p>' +
      '<div class="puntos-pin">' + puntosPin(0, app.ajustes.pinLargo) + '</div><div class="error-pin" role="alert">' + esc(error || '') + '</div>' +
      teclado('bloqueo', false) + '<button type="button" class="enlace olvide" data-accion="olvide-pin">Olvidé mi PIN</button></div>';
  }

  function ocultarBloqueo() {
    bloqueo.activo = false;
    const b = $('#bloqueo');
    b.hidden = true;
    b.innerHTML = '';
    document.body.classList.remove('bloqueada');
    ajustarColorBarra();
  }

  async function teclaBloqueo(tecla) {
    if (!bloqueo.activo) return;
    const raiz = $('#bloqueo');
    if (Date.now() < bloqueo.esperaHasta) return;
    const total = app.ajustes.pinLargo;
    if (tecla === 'borrar') bloqueo.entrada = bloqueo.entrada.slice(0, -1);
    else if (/^\d$/.test(tecla) && bloqueo.entrada.length < total) bloqueo.entrada += tecla;
    actualizarPuntos(raiz, bloqueo.entrada.length, total, '');
    if (bloqueo.entrada.length < total) return;
    const intento = bloqueo.entrada;
    bloqueo.entrada = '';
    if ((await hashPin(intento, app.ajustes.pinSal)) === app.ajustes.pinHash) {
      bloqueo.intentos = 0;
      ocultarBloqueo();
      return;
    }
    bloqueo.intentos++;
    if (navigator.vibrate) navigator.vibrate(120);
    let msg = 'PIN incorrecto.';
    if (bloqueo.intentos >= 5) {
      bloqueo.intentos = 0;
      bloqueo.esperaHasta = Date.now() + 30000;
      msg = 'Demasiados intentos. Espera 30 segundos.';
      setTimeout(function () { if (bloqueo.activo) actualizarPuntos($('#bloqueo'), 0, total, ''); }, 30000);
    }
    actualizarPuntos(raiz, 0, total, msg);
  }

  function olvidePin(confirmar) {
    const caja = $('#bloqueo .caja-pin');
    if (!caja) return;
    caja.innerHTML = '<img src="icons/icon-192.png" alt=""><p>¿Olvidaste el PIN?</p>' +
      '<p class="texto-bloqueo">El PIN no se puede recuperar. Puedes borrar los datos de este teléfono y luego restaurarlos desde tu último respaldo.</p>' +
      (confirmar
        ? '<button type="button" class="boton peligro-claro" data-accion="confirmar-borrar-bloqueo">Sí, borrar todo</button>'
        : '<button type="button" class="boton peligro-claro" data-accion="borrar-desde-bloqueo">Borrar los datos de este teléfono</button>') +
      '<button type="button" class="enlace olvide" data-accion="volver-bloqueo">Volver</button>';
  }

  async function borrarDesdeBloqueo() {
    await borrarTodo();
    ocultarBloqueo();
    if (panelAbierto) await cerrarPanel();
    irA('inicio', true);
    aviso('Se borraron los datos. Puedes restaurar un respaldo.');
  }

  /* ---------- Navegación ---------- */

  const VISTAS = { inicio: vistaInicio, cartera: vistaCartera, evolucion: vistaEvolucion, movimientos: vistaMovimientos, datos: vistaDatos };

  function render(op) {
    const y = window.scrollY;
    graficos = {};
    let html;
    try {
      html = VISTAS[app.vista]();
    } catch (e) {
      console.error(e);
      html = cabecera('Algo falló', 'No se pudo mostrar esta pantalla.') + hoja('', '<p class="explica">' + esc(e.message) +
        '</p><p class="explica">Prueba importando de nuevo la planilla o restaurando un respaldo desde Datos.</p>');
    }
    $('#app').innerHTML = html;
    marcarNav();
    ajustarColorBarra();
    dibujarGraficos();
    if (app.vista === 'datos') completarDatos();
    if (op && op.mantenerScroll) window.scrollTo(0, y);
  }

  function marcarNav() {
    document.querySelectorAll('#nav [data-vista]').forEach(function (b) {
      if (b.dataset.vista === app.vista) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  function ajustarColorBarra() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const cs = getComputedStyle(document.documentElement);
    const oscuro = bloqueo.activo || app.vista === 'inicio';
    meta.setAttribute('content', (cs.getPropertyValue(oscuro ? '--lapis-hondo' : '--fondo') || '#173C78').trim());
  }

  function mostrarVista(vista) {
    app.vista = vista;
    render();
    window.scrollTo(0, 0);
  }

  function irA(vista, forzar) {
    if (!VISTAS[vista]) vista = 'inicio';
    const st = history.state || {};
    if (vista === app.vista) {
      if (forzar) render();
      window.scrollTo(0, 0);
      return;
    }
    if (vista === 'inicio') {
      if (st.nivel === 1) { history.back(); return; }
      history.replaceState({ vista: 'inicio', nivel: 0 }, '');
    } else if (st.nivel === 1) {
      history.replaceState({ vista: vista, nivel: 1 }, '');
    } else {
      history.pushState({ vista: vista, nivel: 1 }, '');
    }
    mostrarVista(vista);
  }

  window.addEventListener('popstate', function (e) {
    if (panelAbierto) ocultarPanel();
    const st = e.state || { vista: 'inicio', nivel: 0 };
    if (st.panel) history.replaceState({ vista: st.vista, nivel: st.nivel || 0 }, '');
    if (st.vista && st.vista !== app.vista) mostrarVista(st.vista);
  });

  function alternarOcultar(valor) {
    app.ocultar = valor === undefined ? !app.ocultar : valor;
    app.ajustes.ocultarMontos = app.ocultar;
    guardarAjustes();
    render({ mantenerScroll: true });
  }

  function irAGrupo(dim, grupo) {
    app.ui.agrupar = dim;
    app.ui.abiertos = {};
    app.ui.abiertos[dim + '|' + grupo] = true;
    app.ui.busqueda = '';
    app.ui.fotoCartera = null;
    if (app.vista === 'cartera') render(); else irA('cartera');
    const b = document.querySelector('.cabeza-grupo[aria-expanded="true"]');
    if (b) window.scrollTo(0, Math.max(0, b.getBoundingClientRect().top + window.scrollY - 12));
  }

  /* ---------- Avisos ---------- */

  let avisoT = null;
  function aviso(texto) {
    const el = $('#aviso');
    el.textContent = texto;
    el.classList.add('visible');
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { el.classList.remove('visible'); }, 3200);
  }

  /* ---------- Eventos ---------- */

  const ACCIONES = {
    'ir': function (el) { irA(el.dataset.vista); },
    'ocultar': function () { alternarOcultar(); },
    'dist': function (el) { app.ui.dist = el.dataset.valor; render({ mantenerScroll: true }); },
    'agrupar': function (el) { app.ui.agrupar = el.dataset.valor; app.ui.abiertos = {}; render({ mantenerScroll: true }); },
    'grupo': function (el) {
      const abierto = el.getAttribute('aria-expanded') !== 'true';
      app.ui.abiertos[el.dataset.clave] = abierto;
      el.setAttribute('aria-expanded', String(abierto));
      const lista = document.getElementById(el.getAttribute('aria-controls'));
      if (lista) lista.hidden = !abierto;
    },
    'ir-grupo': function (el) { irAGrupo(el.dataset.dim, el.dataset.grupo); },
    'tenencia': function (el) { abrirTenencia(el.dataset.id, el.dataset.foto); },
    'periodo': function (el) { abrirPeriodo(el.dataset.fecha); },
    'evo-serie': function (el) { app.ui.evoSerie = el.dataset.valor; render({ mantenerScroll: true }); },
    'mov': function (el) { app.ui.mov = el.dataset.valor; render({ mantenerScroll: true }); },
    'div-plat': function (el) { app.ui.divPlataforma = el.dataset.valor; render({ mantenerScroll: true }); },
    'op-tipo': function (el) { app.ui.opTipo = el.dataset.valor; render({ mantenerScroll: true }); },
    'importar': function () { elegirArchivo('archivo-xlsx'); },
    'restaurar': function () { elegirArchivo('archivo-json'); },
    'confirmar-importacion': confirmarImportacion,
    'confirmar-restauracion': confirmarRestauracion,
    'respaldo-descargar': descargarRespaldo,
    'respaldo-compartir': compartirRespaldo,
    'deshacer': pedirDeshacer,
    'confirmar-deshacer': confirmarDeshacer,
    'borrar-todo': pedirBorrado,
    'confirmar-borrar': confirmarBorrado,
    'cerrar-panel': function () { return cerrarPanel(); },
    'pin-cambiar': abrirConfigPin,
    'confirmar-quitar-pin': confirmarQuitarPin,
    'olvide-pin': function () { olvidePin(false); },
    'borrar-desde-bloqueo': function () { olvidePin(true); },
    'confirmar-borrar-bloqueo': borrarDesdeBloqueo,
    'volver-bloqueo': function () { bloqueo.entrada = ''; pintarBloqueo(''); },
    'actualizar-app': function () {
      if (!app.swEspera) return;
      app.actualizandoApp = true;
      app.swEspera.postMessage({ tipo: 'activar' });
    }
  };

  document.addEventListener('click', function (e) {
    const tecla = e.target.closest('[data-pin]');
    if (tecla) {
      const modo = tecla.closest('.teclado').dataset.modo;
      (modo === 'bloqueo' ? teclaBloqueo : teclaConfig)(tecla.dataset.pin);
      return;
    }
    if (e.target.id === 'capa') { cerrarPanel(); return; }
    const el = e.target.closest('[data-accion]');
    if (!el || el.disabled) return;
    const fn = ACCIONES[el.dataset.accion];
    if (!fn) return;
    e.preventDefault();
    const critica = /^confirmar-/.test(el.dataset.accion);
    if (critica) {
      if (app.ocupado) return;
      app.ocupado = true;
      el.disabled = true;
    }
    Promise.resolve().then(function () { return fn(el, e); }).catch(function (err) {
      console.error(err);
      aviso('Algo falló: ' + err.message);
      if (critica) el.disabled = false;
    }).then(function () { if (critica) app.ocupado = false; });
  });

  const CAMBIOS = {
    'foto-cartera': function (el) { app.ui.fotoCartera = el.value; app.ui.abiertos = {}; render({ mantenerScroll: true }); },
    'ajuste': function (el) {
      const clave = el.dataset.ajuste, valor = el.checked;
      if (clave === 'ocultarMontos') alternarOcultar(valor);
      else if (clave === 'ocultarAlAbrir') { app.ajustes.ocultarAlAbrir = valor; guardarAjustes(); }
      else if (clave === 'pin') { el.checked = !valor; if (valor) abrirConfigPin(); else pedirQuitarPin(); }
    }
  };

  document.addEventListener('change', function (e) {
    const t = e.target;
    if (t.id === 'archivo-xlsx' || t.id === 'archivo-json') {
      app.eligiendo = 0;
      const archivo = t.files && t.files[0];
      if (archivo) (t.id === 'archivo-xlsx' ? alElegirPlanilla : alElegirRespaldo)(archivo);
      return;
    }
    const el = t.closest('[data-cambio]');
    if (el && CAMBIOS[el.dataset.cambio]) CAMBIOS[el.dataset.cambio](el, e);
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'buscar') { app.ui.busqueda = e.target.value; actualizarResultadosCartera(); }
  });

  document.addEventListener('keydown', function (e) {
    const modo = bloqueo.activo ? 'bloqueo' : (pinFlujo && panelAbierto ? 'config' : null);
    if (!modo) {
      if (e.key === 'Escape' && panelAbierto) cerrarPanel();
      return;
    }
    let tecla = null;
    if (/^\d$/.test(e.key)) tecla = e.key;
    else if (e.key === 'Backspace') tecla = 'borrar';
    else if (e.key === 'Enter') tecla = 'ok';
    if (!tecla) return;
    e.preventDefault();
    (modo === 'bloqueo' ? teclaBloqueo : teclaConfig)(tecla);
  });

  let ocultoDesde = null;
  let swRegistro = null;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ocultoDesde = Date.now(); return; }
    const fuera = ocultoDesde ? Date.now() - ocultoDesde : 0;
    ocultoDesde = null;
    const eligiendo = app.eligiendo && Date.now() - app.eligiendo < 15 * 60 * 1000;
    app.eligiendo = 0;
    if (fuera >= BLOQUEO_SEGUNDOS * 1000 && !eligiendo) {
      if (app.ajustes.ocultarAlAbrir && !app.ocultar) { app.ocultar = true; render({ mantenerScroll: true }); }
      mostrarBloqueo();
    }
    if (swRegistro) swRegistro.update().catch(function () {});
  });

  window.addEventListener('resize', debounce(dibujarGraficos, 120));
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', ajustarColorBarra);
  }

  /* ---------- Service worker (funcionamiento sin conexión) ---------- */

  function registrarSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      swRegistro = reg;
      if (reg.waiting && navigator.serviceWorker.controller) avisarVersion(reg.waiting);
      reg.addEventListener('updatefound', function () {
        const nuevo = reg.installing;
        if (!nuevo) return;
        nuevo.addEventListener('statechange', function () {
          if (nuevo.state === 'installed' && navigator.serviceWorker.controller) avisarVersion(nuevo);
        });
      });
    }).catch(function (e) { console.warn('No se pudo registrar el service worker', e); });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (app.actualizandoApp) location.reload();
    });
  }

  function avisarVersion(sw) {
    app.swEspera = sw;
    if (!panelAbierto) render({ mantenerScroll: true });
  }

  /* ---------- Inicio de la app ---------- */

  function comprobarCompartir() {
    try {
      const prueba = function (tipo) { return navigator.canShare({ files: [new File(['{}'], 'prueba.json', { type: tipo })] }); };
      app.puedeCompartir = !!(navigator.canShare && (prueba('application/json') || prueba('text/plain')));
    } catch (e) {
      app.puedeCompartir = false;
    }
  }

  async function iniciar() {
    try {
      const r = await Promise.all([BD.leer('estado'), BD.leer('ajustes'), BD.leer('deshacer')]);
      app.estado = r[0] || null;
      app.ajustes = Object.assign(ajustesIniciales(), r[1] || {});
      app.deshacer = r[2] || null;
    } catch (e) {
      console.error(e);
      app.errorBD = e;
    }
    app.ocultar = !!(app.ajustes.ocultarMontos || app.ajustes.ocultarAlAbrir);
    const st = history.state;
    if (st && VISTAS[st.vista]) {
      app.vista = st.vista;
      if (st.panel) history.replaceState({ vista: st.vista, nivel: st.nivel || 0 }, '');
    } else {
      history.replaceState({ vista: 'inicio', nivel: 0 }, '');
    }
    comprobarCompartir();
    if (app.ajustes.pinHash) mostrarBloqueo();
    render();
    registrarSW();
  }

  iniciar();
})();
