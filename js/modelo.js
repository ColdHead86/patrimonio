/*
 * modelo.js — Convierte la planilla Inversiones.xlsx en datos de la app, calcula
 * rentabilidades (Dietz modificado, TWRR, TIR) y fusiona cada importación con la
 * historia guardada sin borrar cierres anteriores.
 */
(function (root) {
  'use strict';

  const X = root.XlsxLite || (typeof require !== 'undefined' ? require('./xlsx-lite.js') : null);
  const norm = X.normalizar;

  const FORMATO = 1;
  const NO_INVERTIDOS = ['liquidez', 'metas compartidas'];
  const PERIMETRO_LF = ['nucleo racional', 'carril renta', 'carril fire'];

  function esNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v) { return esNum(v) ? v : 0; }
  function numONulo(v) { return esNum(v) ? v : null; }
  function txt(v) { return v == null || typeof v === 'object' ? '' : String(v).trim(); }
  function redondear(v, d) { const f = Math.pow(10, d); return Math.round(v * f) / f; }
  function fechaTxt(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(iso || ''); }
  function pesosTxt(n) {
    const r = Math.round(n);
    const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (r < 0 ? '\u2212\u2060' : '') + '$' + s;
  }
  function dias(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function esInvertido(bloque) { return NO_INVERTIDOS.indexOf(norm(bloque)) < 0; }

  function ErrorPlanilla(mensaje) { const e = new Error(mensaje); e.planilla = true; return e; }

  /* ---------- Búsqueda de encabezados ---------- */

  function buscarEncabezado(h, requeridos, maxFilas) {
    const req = requeridos.map(norm);
    const limite = Math.min(h.maxFila, maxFilas || 80);
    for (let r = 1; r <= limite; r++) {
      const cols = new Map();
      for (let c = 1; c <= h.maxCol; c++) {
        const v = h.celda(r, c);
        if (typeof v === 'string' && v.trim()) {
          const k = norm(v);
          if (!cols.has(k)) cols.set(k, []);
          cols.get(k).push(c);
        }
      }
      if (req.every(function (k) { return cols.has(k); })) return { fila: r, cols: cols, hoja: h };
    }
    return null;
  }

  function col(enc, nombre, desde) {
    const lista = enc.cols.get(norm(nombre));
    if (!lista) return null;
    const d = desde || 1;
    const c = lista.find(function (x) { return x >= d; });
    return c == null ? null : c;
  }

  function colPrefijo(enc, prefijo, desde) {
    const p = norm(prefijo);
    let mejor = null;
    enc.cols.forEach(function (lista, k) {
      if (k.indexOf(p) === 0) lista.forEach(function (c) {
        if (c >= (desde || 1) && (mejor == null || c < mejor)) mejor = c;
      });
    });
    return mejor;
  }

  function exigirEncabezado(h, requeridos, nombreHoja) {
    const e = buscarEncabezado(h, requeridos);
    if (!e) throw ErrorPlanilla('No encontré los encabezados esperados en la hoja «' + nombreHoja + '» (' + requeridos.join(', ') + ').');
    return e;
  }

  /* ---------- Lectura de la planilla ---------- */

  async function leerInversiones(buf) {
    const wb = await X.leer(buf);
    const controles = [];
    const requeridas = ['Historial', 'Foto_Mes', 'Posiciones', 'Fintual', 'Parámetros'];
    const faltan = requeridas.filter(function (n) {
      return !wb.hojas.some(function (h) { return norm(h) === norm(n); });
    });
    if (faltan.length) {
      throw ErrorPlanilla('A la planilla le faltan hojas: ' + faltan.join(', ') + '. Revisa que sea tu archivo Inversiones.xlsx.');
    }

    /* Parámetros: primero por nombre definido, luego por etiqueta. */
    const hp = await wb.hoja('Parámetros');
    function filaParametro(etiqueta) {
      const k = norm(etiqueta);
      for (let r = 1; r <= hp.maxFila; r++) if (norm(hp.celda(r, 1)) === k) return r;
      return null;
    }
    async function parametro(rango, etiqueta) {
      let v = rango ? await wb.valorNombre(rango) : undefined;
      const r = etiqueta ? filaParametro(etiqueta) : null;
      if (v === undefined && r) v = hp.celda(r, 2);
      return { valor: v, nota: r ? txt(hp.celda(r, 3)) : '' };
    }

    const pFecha = await parametro('FECHA_CORTE', 'Fecha de corte vigente');
    const fechaCorte = wb.serialAFecha(pFecha.valor);
    if (!fechaCorte) throw ErrorPlanilla('No encontré la fecha de corte en la hoja Parámetros.');
    const pTC = await parametro('TC', 'Tipo de cambio vigente USD/CLP');
    if (!esNum(pTC.valor)) throw ErrorPlanilla('La planilla no tiene valores calculados (tipo de cambio vacío). Ábrela en Excel, deja que calcule y guárdala antes de importarla.');
    const pTCpq = await parametro(null, 'Tipo de cambio Power Query');
    const pTCman = await parametro(null, 'Tipo de cambio manual USD/CLP');
    const pUF = await parametro('UF', 'UF vigente');
    const pW = await parametro('W_FLUJO', 'Peso de los flujos en Dietz modificado');
    const pRet = await parametro('RET_EEUU', 'Retención EE.UU. sobre dividendos');
    const pAPV = await parametro('INCLUIR_APV', 'Incluir jubilación (APV) en el perímetro');
    const pDeptoV = await parametro(null, 'Departamento: valor');
    const pDeptoD = await parametro(null, 'Departamento: deuda hipotecaria');
    const numeroLF = numONulo(await wb.valorNombre('NUMERO_LF'));
    const perimetroLF = numONulo(await wb.valorNombre('PERIMETRO_LF'));

    let tcFuente = '';
    if (esNum(pTCpq.valor) && Math.abs(pTCpq.valor - pTC.valor) < 1e-9) tcFuente = 'Power Query';
    else if (esNum(pTCman.valor) && Math.abs(pTCman.valor - pTC.valor) < 1e-9) tcFuente = 'Manual';

    const parametros = {
      tc: pTC.valor,
      tcFuente: tcFuente,
      tcNota: pTC.nota,
      uf: numONulo(pUF.valor),
      ufNota: pUF.nota,
      wFlujo: esNum(pW.valor) ? pW.valor : 0.5,
      retEEUU: numONulo(pRet.valor),
      incluirAPV: norm(pAPV.valor) === 'si',
      deptoValorUF: numONulo(pDeptoV.valor),
      deptoDeudaUF: numONulo(pDeptoD.valor),
      numeroLF: numeroLF,
      perimetroLF: perimetroLF
    };

    /* Foto_Mes: total por bloque de la foto actual. */
    const hf = await wb.hoja('Foto_Mes');
    const ef = exigirEncabezado(hf, ['Fecha de corte', 'UF'], 'Foto_Mes');
    const rf = ef.fila + 1;
    const cUFf = col(ef, 'UF');
    const cDeptoF = colPrefijo(ef, 'depto');
    if (!cDeptoF) throw ErrorPlanilla('La hoja Foto_Mes no tiene la columna «Depto. neto (UF)».');
    const bloquesFoto = [];
    for (let c = cUFf + 1; c < cDeptoF; c++) {
      const etiqueta = txt(hf.celda(ef.fila, c));
      if (!etiqueta) continue;
      const v = hf.celda(rf, c);
      if (!esNum(v)) throw ErrorPlanilla('La hoja Foto_Mes no tiene valores calculados en «' + etiqueta + '». Abre la planilla en Excel, espera que calcule y guárdala.');
      bloquesFoto.push({ etiqueta: etiqueta, valor: v });
    }
    const deptoUFfoto = num(hf.celda(rf, cDeptoF));
    const cTotF = col(ef, 'Total financiero');
    const totalFoto = cTotF ? numONulo(hf.celda(rf, cTotF)) : null;
    const cTipoF = col(ef, 'Tipo de registro');
    const tipoFoto = cTipoF ? txt(hf.celda(rf, cTipoF)) : '';

    function bloqueCanonico(nombre) {
      const n = norm(nombre);
      const b = bloquesFoto.find(function (x) { return norm(x.etiqueta) === n; });
      return b ? b.etiqueta : nombre;
    }

    /* Historial: un registro por cierre. */
    const hh = await wb.hoja('Historial');
    const eh = exigirEncabezado(hh, ['Fecha de corte', 'Tipo de registro', 'UF'], 'Historial');
    const cF = col(eh, 'Fecha de corte');
    const cT = col(eh, 'Tipo de registro');
    const cTC = col(eh, 'Tipo de cambio USD/CLP');
    const cUF = col(eh, 'UF');
    const cDepto = colPrefijo(eh, 'depto');
    const cDiv = colPrefijo(eh, 'dividendos cobrados');
    if (!cDepto) throw ErrorPlanilla('La hoja Historial no tiene la columna «Depto. neto (UF)».');
    const colsBloque = [];
    for (let c = cUF + 1; c < cDepto; c++) {
      const e = txt(hh.celda(eh.fila, c));
      if (e) colsBloque.push({ c: c, bloque: bloqueCanonico(e) });
    }
    const colsFlujo = [];
    const limiteFlujo = cDiv || (hh.maxCol + 1);
    for (let c = cDepto + 1; c < limiteFlujo; c++) {
      const e = txt(hh.celda(eh.fila, c));
      if (norm(e).indexOf('flujo ') !== 0) continue;
      const resto = norm(e).slice(6);
      const b = colsBloque.find(function (x) {
        const nb = norm(x.bloque);
        return nb === resto || nb.indexOf(resto) === 0;
      });
      if (b) colsFlujo.push({ c: c, bloque: b.bloque });
    }
    const cXLtotal = col(eh, 'Total financiero');
    const cXLinv = col(eh, 'Portafolio invertido');
    const cXLidx = col(eh, 'Índice invertido (base 100)');

    const porFecha = {};
    let duplicadas = 0;
    for (let r = eh.fila + 1; r <= hh.maxFila; r++) {
      const f = wb.serialAFecha(hh.celda(r, cF));
      if (!f) continue;
      const bloques = {};
      colsBloque.forEach(function (x) { bloques[x.bloque] = num(hh.celda(r, x.c)); });
      const flujos = {};
      colsFlujo.forEach(function (x) { flujos[x.bloque] = num(hh.celda(r, x.c)); });
      if (porFecha[f]) duplicadas++;
      porFecha[f] = {
        fecha: f,
        tipo: txt(hh.celda(r, cT)) || 'Mensual',
        tc: numONulo(cTC ? hh.celda(r, cTC) : null),
        uf: numONulo(hh.celda(r, cUF)),
        bloques: bloques,
        deptoUF: num(hh.celda(r, cDepto)),
        flujos: flujos,
        dividendos: cDiv ? num(hh.celda(r, cDiv)) : 0,
        xl: {
          total: cXLtotal ? numONulo(hh.celda(r, cXLtotal)) : null,
          invertido: cXLinv ? numONulo(hh.celda(r, cXLinv)) : null,
          indiceInv: cXLidx ? numONulo(hh.celda(r, cXLidx)) : null
        }
      };
    }
    const periodos = Object.keys(porFecha).sort().map(function (k) { return porFecha[k]; });
    if (!periodos.length) throw ErrorPlanilla('La hoja Historial no tiene cierres con fecha.');
    if (duplicadas) controles.push({ nivel: 'aviso', texto: 'Historial tiene ' + duplicadas + ' fecha(s) repetida(s): se usó la última fila de cada una.' });

    /* Precios y hora de la cotización (para la fecha de actualización de cada posición). */
    const precios = {};
    const hpr = await wb.hoja('Precios');
    const horaPQ = {};
    const hq = await wb.hoja('PQ_Cotizaciones');
    if (hq) {
      const eq = buscarEncabezado(hq, ['SimboloYahoo', 'FechaHora']);
      if (eq) {
        const cs = col(eq, 'SimboloYahoo'), ch = col(eq, 'FechaHora');
        for (let r = eq.fila + 1; r <= hq.maxFila; r++) {
          const s = txt(hq.celda(r, cs));
          if (s) horaPQ[s] = wb.serialAFechaHora(hq.celda(r, ch));
        }
      }
    }
    if (hpr) {
      const ep = buscarEncabezado(hpr, ['Ticker', 'Nombre']);
      if (ep) {
        const cTk = col(ep, 'Ticker'), cNom = col(ep, 'Nombre'), cSim = col(ep, 'Símbolo Yahoo');
        const cFu = col(ep, 'Fuente vigente'), cFm = col(ep, 'Fecha precio manual');
        for (let r = ep.fila + 1; r <= hpr.maxFila; r++) {
          const tk = txt(hpr.celda(r, cTk));
          if (!tk) continue;
          const simbolo = cSim ? txt(hpr.celda(r, cSim)) : '';
          const fuente = cFu ? txt(hpr.celda(r, cFu)) : '';
          let fechaPrecio = cFm ? wb.serialAFecha(hpr.celda(r, cFm)) : null;
          if (norm(fuente) === 'power query' && horaPQ[simbolo]) fechaPrecio = horaPQ[simbolo];
          precios[tk] = { nombre: txt(hpr.celda(r, cNom)) || tk, fuente: fuente, fechaPrecio: fechaPrecio };
        }
      }
    }

    /* Posiciones bursátiles. */
    const posiciones = [];
    const hpo = await wb.hoja('Posiciones');
    const epo = exigirEncabezado(hpo, ['Plataforma', 'Ticker', 'Moneda', 'Valor en pesos'], 'Posiciones');
    const P = {};
    ['Plataforma', 'Ticker', 'Tipo', 'Rol', 'Clase de activo', 'Régimen tributario', 'Moneda', 'Cantidad',
      'Costo promedio', 'Costo total', 'Precio vigente', 'Valor (moneda)', 'Valor en pesos', 'Ganancia no realizada',
      '% ganancia', 'Peso en plataforma', 'Techo', 'Estado del techo', 'Dividendo neto anual en pesos', 'Rendimiento',
      'Objetivo carril renta', 'Peso en carril renta (sin ETF IPSA)', 'Brecha vs objetivo', 'Ganancia no realizada en pesos'
    ].forEach(function (n) { P[n] = col(epo, n); });
    const v = function (r, n) { return P[n] ? hpo.celda(r, P[n]) : undefined; };
    for (let r = epo.fila + 1; r <= hpo.maxFila; r++) {
      const plat = txt(v(r, 'Plataforma')), tk = txt(v(r, 'Ticker'));
      if (!plat && !tk) break;
      const cantidad = numONulo(v(r, 'Cantidad'));
      const valorCLP = v(r, 'Valor en pesos');
      if (!esNum(valorCLP)) throw ErrorPlanilla('La posición ' + tk + ' no tiene «Valor en pesos» calculado. Abre la planilla en Excel y guárdala antes de importar.');
      if (Math.abs(num(cantidad)) < 1e-9 && Math.abs(valorCLP) < 1) continue;
      const rol = txt(v(r, 'Rol'));
      const pr = precios[tk] || {};
      posiciones.push({
        id: plat + '|' + tk,
        origen: 'Posiciones',
        institucion: plat,
        cuenta: plat,
        bloque: bloquePosicion(plat, rol),
        instrumento: tk,
        ticker: tk,
        nombre: pr.nombre || tk,
        tipo: txt(v(r, 'Tipo')),
        rol: rol,
        clase: txt(v(r, 'Clase de activo')),
        regimen: txt(v(r, 'Régimen tributario')),
        moneda: txt(v(r, 'Moneda')) || 'CLP',
        cantidad: cantidad,
        costoProm: numONulo(v(r, 'Costo promedio')),
        costoTotal: numONulo(v(r, 'Costo total')),
        precio: numONulo(v(r, 'Precio vigente')),
        valorMon: numONulo(v(r, 'Valor (moneda)')),
        valorCLP: valorCLP,
        gananciaMon: numONulo(v(r, 'Ganancia no realizada')),
        gananciaPct: numONulo(v(r, '% ganancia')),
        gananciaCLP: numONulo(v(r, 'Ganancia no realizada en pesos')),
        pesoPlataforma: numONulo(v(r, 'Peso en plataforma')),
        techo: numONulo(v(r, 'Techo')),
        estadoTecho: txt(v(r, 'Estado del techo')),
        divNetoCLP: numONulo(v(r, 'Dividendo neto anual en pesos')),
        rendimiento: numONulo(v(r, 'Rendimiento')),
        objetivoRenta: numONulo(v(r, 'Objetivo carril renta')),
        pesoRenta: numONulo(v(r, 'Peso en carril renta (sin ETF IPSA)')),
        brecha: numONulo(v(r, 'Brecha vs objetivo')),
        fechaPrecio: pr.fechaPrecio || fechaCorte,
        fuentePrecio: pr.fuente || ''
      });
    }

    function bloquePosicion(plat, rol) {
      const p = norm(plat), ro = norm(rol);
      if (p === 'racional' || p === 'fintual acciones') return bloqueCanonico('Núcleo Racional');
      if (ro.indexOf('carril fire') === 0) return bloqueCanonico('Carril FIRE');
      if (p === 'zesty' && ro.indexOf('carril renta') === 0) return bloqueCanonico('Carril renta');
      return 'Sin bloque';
    }

    /* Objetivos de Fintual, APV-B, cajas. */
    const cuentas = [];
    const hfi = await wb.hoja('Fintual');
    const efi = exigirEncabezado(hfi, ['Objetivo', 'Plataforma', 'Bloque', 'Valor en pesos'], 'Fintual');
    const Q = {};
    ['Objetivo', 'Plataforma', 'Fondo', 'Bloque', 'Clase de activo', 'Valor en pesos', 'Moneda original',
      'Monto en moneda original', 'Régimen tributario', 'Aportes netos acumulados', 'Plusvalía latente'
    ].forEach(function (n) { Q[n] = col(efi, n); });
    const w = function (r, n) { return Q[n] ? hfi.celda(r, Q[n]) : undefined; };
    for (let r = efi.fila + 1; r <= hfi.maxFila; r++) {
      const obj = txt(w(r, 'Objetivo'));
      if (!obj) break;
      const plat = txt(w(r, 'Plataforma'));
      const clase = txt(w(r, 'Clase de activo'));
      const valorCLP = w(r, 'Valor en pesos');
      if (!esNum(valorCLP)) throw ErrorPlanilla('La cuenta «' + obj + '» no tiene «Valor en pesos» en la hoja Fintual.');
      const esCaja = norm(clase) === 'caja';
      const aportes = numONulo(w(r, 'Aportes netos acumulados'));
      const plusvalia = numONulo(w(r, 'Plusvalía latente'));
      const moneda = txt(w(r, 'Moneda original')) || 'CLP';
      cuentas.push({
        id: plat + '|' + obj,
        origen: 'Fintual',
        institucion: plat,
        cuenta: esCaja ? plat : obj,
        bloque: bloqueCanonico(txt(w(r, 'Bloque')) || 'Sin bloque'),
        instrumento: txt(w(r, 'Fondo')),
        ticker: '',
        nombre: obj,
        tipo: esCaja ? 'Caja' : 'Fondo',
        rol: '',
        clase: clase,
        regimen: txt(w(r, 'Régimen tributario')),
        moneda: moneda,
        cantidad: null,
        costoProm: null,
        costoTotal: aportes,
        precio: null,
        valorMon: numONulo(w(r, 'Monto en moneda original')),
        valorCLP: valorCLP,
        gananciaMon: moneda === 'CLP' ? plusvalia : null,
        gananciaPct: aportes && plusvalia != null ? plusvalia / aportes : null,
        gananciaCLP: plusvalia,
        fechaPrecio: fechaCorte,
        fuentePrecio: 'Valor informado en la hoja Fintual'
      });
    }

    const tenencias = posiciones.concat(cuentas);
    const total = tenencias.reduce(function (s, t) { return s + t.valorCLP; }, 0);
    tenencias.forEach(function (t) { t.peso = total > 0 ? t.valorCLP / total : 0; });

    /* Controles de consistencia. */
    const tol = function (a) { return Math.max(2, Math.abs(a) * 1e-7); };
    if (totalFoto != null) {
      const d = total - totalFoto;
      controles.push(Math.abs(d) <= tol(totalFoto)
        ? { nivel: 'ok', texto: 'Las ' + tenencias.length + ' posiciones suman exactamente el total financiero de Foto_Mes.' }
        : { nivel: 'aviso', texto: 'Las posiciones suman ' + pesosTxt(total) + ' y Foto_Mes informa ' + pesosTxt(totalFoto) + ' (diferencia ' + pesosTxt(d) + ').' });
    }
    const porBloque = {};
    tenencias.forEach(function (t) { porBloque[t.bloque] = (porBloque[t.bloque] || 0) + t.valorCLP; });
    const bloquesMal = bloquesFoto.filter(function (b) { return Math.abs((porBloque[b.etiqueta] || 0) - b.valor) > tol(b.valor); });
    controles.push(bloquesMal.length
      ? { nivel: 'aviso', texto: 'No cuadran con Foto_Mes los bloques: ' + bloquesMal.map(function (b) { return b.etiqueta; }).join(', ') + '.' }
      : { nivel: 'ok', texto: 'Cada bloque cuadra con Foto_Mes (' + bloquesFoto.length + ' bloques).' });
    const sinBloque = tenencias.filter(function (t) { return t.bloque === 'Sin bloque'; });
    if (sinBloque.length) controles.push({ nivel: 'aviso', texto: 'Sin bloque asignado: ' + sinBloque.map(function (t) { return t.instrumento || t.nombre; }).join(', ') + '. Revisa su Rol en Posiciones.' });

    const ultimo = periodos[periodos.length - 1];
    const mismoCorte = porFecha[fechaCorte];
    if (!mismoCorte) {
      controles.push({ nivel: 'aviso', texto: 'La foto del ' + fechaTxt(fechaCorte) + ' no tiene fila en Historial: sin esa fila no se pueden separar aportes y mercado del período.' });
    } else {
      const totH = Object.keys(mismoCorte.bloques).reduce(function (s, k) { return s + mismoCorte.bloques[k]; }, 0);
      const d = total - totH;
      controles.push(Math.abs(d) <= tol(totH)
        ? { nivel: 'ok', texto: 'La foto coincide con la fila de Historial del mismo corte.' }
        : { nivel: 'aviso', texto: 'La foto difiere de la fila de Historial del ' + fechaTxt(fechaCorte) + ' en ' + pesosTxt(d) + ' (probablemente se actualizaron precios o el dólar después de copiar la fila). La portada usa la foto; la evolución usa Historial.' });
    }
    if (ultimo.fecha > fechaCorte) controles.push({ nivel: 'aviso', texto: 'Historial tiene cierres posteriores a la fecha de corte de Parámetros (' + fechaTxt(ultimo.fecha) + ').' });

    const serie = calcularSerie(periodos, { wFlujo: parametros.wFlujo, incluirAPV: parametros.incluirAPV });
    const ultS = serie[serie.length - 1];
    if (ultimo.xl.indiceInv != null && ultimo.xl.total != null) {
      const okIdx = Math.abs(ultS.idxInv - ultimo.xl.indiceInv) < 1e-6 * Math.max(1, ultimo.xl.indiceInv);
      const okTot = Math.abs(ultS.total - ultimo.xl.total) < 1;
      controles.push(okIdx && okTot
        ? { nivel: 'ok', texto: 'La rentabilidad calculada por la app coincide con la de Historial (índice ' + ultS.idxInv.toFixed(4).replace('.', ',') + ').' }
        : { nivel: 'aviso', texto: 'La rentabilidad calculada por la app no coincide con la de Historial: revisa los flujos del período.' });
    }

    /* Libros de operaciones y dividendos. */
    const transacciones = [];
    const ht = await wb.hoja('Transacciones');
    if (ht) {
      const et = buscarEncabezado(ht, ['Fecha', 'Plataforma', 'Ticker', 'Tipo', 'Cantidad']);
      if (et) {
        const T = {};
        ['Fecha', 'Plataforma', 'Ticker', 'Tipo', 'Cantidad', 'Precio unitario', 'Comisión', 'IVA', 'Moneda', 'Monto neto', 'Resultado realizado', 'Nota']
          .forEach(function (n) { T[n] = col(et, n); });
        const tv = function (r, n) { return T[n] ? ht.celda(r, T[n]) : undefined; };
        for (let r = et.fila + 1; r <= ht.maxFila; r++) {
          const f = wb.serialAFecha(tv(r, 'Fecha'));
          if (!f) continue;
          transacciones.push({
            fecha: f,
            plataforma: txt(tv(r, 'Plataforma')),
            ticker: txt(tv(r, 'Ticker')),
            tipo: txt(tv(r, 'Tipo')),
            cantidad: num(tv(r, 'Cantidad')),
            precio: numONulo(tv(r, 'Precio unitario')),
            comision: num(tv(r, 'Comisión')) + num(tv(r, 'IVA')),
            moneda: txt(tv(r, 'Moneda')) || 'CLP',
            montoNeto: num(tv(r, 'Monto neto')),
            resultado: numONulo(tv(r, 'Resultado realizado')),
            nota: txt(tv(r, 'Nota'))
          });
        }
      }
    }
    const dividendos = [];
    const hd = await wb.hoja('Dividendos');
    if (hd) {
      const ed = buscarEncabezado(hd, ['Fecha', 'Plataforma', 'Ticker', 'Neto recibido']);
      if (ed) {
        const D = {};
        ['Fecha', 'Plataforma', 'Ticker', 'Neto recibido', 'Retención EE.UU.', 'Bruto', 'Moneda', 'Neto en pesos (aprox.)']
          .forEach(function (n) { D[n] = col(ed, n); });
        const dv = function (r, n) { return D[n] ? hd.celda(r, D[n]) : undefined; };
        for (let r = ed.fila + 1; r <= hd.maxFila; r++) {
          const f = wb.serialAFecha(dv(r, 'Fecha'));
          if (!f) continue;
          const moneda = txt(dv(r, 'Moneda')) || 'CLP';
          const neto = num(dv(r, 'Neto recibido'));
          dividendos.push({
            fecha: f,
            plataforma: txt(dv(r, 'Plataforma')),
            ticker: txt(dv(r, 'Ticker')),
            neto: neto,
            retencion: num(dv(r, 'Retención EE.UU.')),
            bruto: numONulo(dv(r, 'Bruto')),
            moneda: moneda,
            netoCLP: esNum(dv(r, 'Neto en pesos (aprox.)')) ? dv(r, 'Neto en pesos (aprox.)') : (moneda === 'USD' ? neto * pTC.valor : neto)
          });
        }
      }
    }

    /* Fintual mes a mes desde 2021 (tabla total). */
    const fintualMensual = [];
    const hfm = await wb.hoja('Fintual_Mensual');
    if (hfm) {
      const em = buscarEncabezado(hfm, ['Saldo total', 'Aportes netos acumulados']);
      if (em) {
        const cS = col(em, 'Saldo total');
        const cMes = cS - 1;
        const cFl = col(em, 'Flujo externo', cS), cAp = col(em, 'Aportes netos acumulados', cS);
        const cIdx = col(em, 'Índice (base 100)', cS);
        for (let r = em.fila + 1; r <= hfm.maxFila; r++) {
          const f = wb.serialAFecha(hfm.celda(r, cMes));
          if (!f || !esNum(hfm.celda(r, cS))) continue;
          fintualMensual.push({
            fecha: f,
            saldo: hfm.celda(r, cS),
            flujo: cFl ? num(hfm.celda(r, cFl)) : 0,
            aportado: cAp ? numONulo(hfm.celda(r, cAp)) : null,
            indice: cIdx ? numONulo(hfm.celda(r, cIdx)) : null
          });
        }
      }
    }

    const foto = {
      fecha: fechaCorte,
      tipo: mismoCorte ? mismoCorte.tipo : (tipoFoto || 'Mensual'),
      tc: parametros.tc,
      tcFuente: parametros.tcFuente,
      uf: parametros.uf,
      ufNota: parametros.ufNota,
      wFlujo: parametros.wFlujo,
      retEEUU: parametros.retEEUU,
      incluirAPV: parametros.incluirAPV,
      deptoUF: deptoUFfoto,
      deptoValorUF: parametros.deptoValorUF,
      deptoDeudaUF: parametros.deptoDeudaUF,
      numeroLF: parametros.numeroLF,
      perimetroLF: parametros.perimetroLF,
      ordenBloques: bloquesFoto.map(function (b) { return b.etiqueta; }),
      bloques: bloquesFoto.reduce(function (o, b) { o[b.etiqueta] = b.valor; return o; }, {}),
      total: total,
      tenencias: tenencias
    };

    return {
      foto: foto,
      periodos: periodos,
      libros: { transacciones: transacciones, dividendos: dividendos },
      fintualMensual: fintualMensual,
      controles: controles
    };
  }

  /* ---------- Cálculos de rentabilidad ---------- */

  function sumar(obj, filtro) {
    return Object.keys(obj || {}).reduce(function (s, k) { return s + (filtro && !filtro(k) ? 0 : num(obj[k])); }, 0);
  }

  function calcularSerie(periodos, op) {
    const w = op && esNum(op.wFlujo) ? op.wFlujo : 0.5;
    const incluirAPV = !!(op && op.incluirAPV);
    const numeroLF = op && esNum(op.numeroLF) ? op.numeroLF : null;
    const lista = periodos.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
    const out = [];
    let prev = null;
    lista.forEach(function (p) {
      const total = sumar(p.bloques);
      const invertido = sumar(p.bloques, esInvertido);
      const flujo = sumar(p.flujos);
      const flujoInv = sumar(p.flujos, esInvertido);
      const deptoCLP = num(p.deptoUF) * num(p.uf);
      const perimetro = sumar(p.bloques, function (k) {
        const n = norm(k);
        return PERIMETRO_LF.indexOf(n) >= 0 || (incluirAPV && n === 'jubilacion');
      });
      const o = {
        fecha: p.fecha, tipo: p.tipo, tc: p.tc, uf: p.uf,
        bloques: p.bloques, flujos: p.flujos, dividendos: num(p.dividendos),
        total: total, invertido: invertido, flujo: flujo, flujoInv: flujoInv,
        deptoCLP: deptoCLP, patrimonioNeto: total + deptoCLP, perimetro: perimetro,
        avanceLF: numeroLF ? perimetro / numeroLF : null
      };
      if (prev) {
        o.dias = dias(prev.fecha, p.fecha);
        o.desde = prev.fecha;
        o.variacion = total - prev.total;
        o.mercado = total - prev.total - flujo;
        const baseT = prev.total + w * flujo;
        o.rentTotal = baseT !== 0 ? o.mercado / baseT : null;
        o.mercadoInv = invertido - prev.invertido - flujoInv;
        const baseI = prev.invertido + w * flujoInv;
        o.rentInv = baseI !== 0 ? o.mercadoInv / baseI : null;
        o.idxTotal = prev.idxTotal * (1 + num(o.rentTotal));
        o.idxInv = prev.idxInv * (1 + num(o.rentInv));
        o.aportado = prev.aportado + flujo;
        o.aportadoInv = prev.aportadoInv + flujoInv;
        o.maxIdx = Math.max(prev.maxIdx, o.idxInv);
      } else {
        o.dias = null; o.desde = null; o.variacion = null; o.mercado = null; o.rentTotal = null;
        o.mercadoInv = null; o.rentInv = null; o.idxTotal = 100; o.idxInv = 100;
        o.aportado = total; o.aportadoInv = invertido; o.maxIdx = 100;
      }
      o.drawdown = o.idxInv / o.maxIdx - 1;
      o.ganancia = total - o.aportado;
      out.push(o);
      prev = o;
    });
    return out;
  }

  function xirr(flujos) {
    if (!flujos || flujos.length < 2) return null;
    const t0 = Date.parse(flujos[0].fecha);
    const t = flujos.map(function (f) { return (Date.parse(f.fecha) - t0) / 86400000 / 365; });
    const vpn = function (r) { return flujos.reduce(function (s, f, i) { return s + f.monto / Math.pow(1 + r, t[i]); }, 0); };
    const dvpn = function (r) { return flujos.reduce(function (s, f, i) { return s - t[i] * f.monto / Math.pow(1 + r, t[i] + 1); }, 0); };
    let r = 0.1;
    for (let i = 0; i < 100; i++) {
      const v = vpn(r), d = dvpn(r);
      if (!isFinite(v) || !isFinite(d) || d === 0) break;
      const nr = r - v / d;
      if (!isFinite(nr) || nr <= -0.9999) break;
      if (Math.abs(nr - r) < 1e-12) return nr;
      r = nr;
    }
    let lo = -0.99, hi = 10, flo = vpn(lo);
    if (flo * vpn(hi) > 0) return null;
    for (let i = 0; i < 300; i++) {
      const m = (lo + hi) / 2, fm = vpn(m);
      if (Math.abs(fm) < 1e-8) return m;
      if (flo * fm < 0) hi = m; else { lo = m; flo = fm; }
    }
    return (lo + hi) / 2;
  }

  function rentabilidad(serie) {
    if (!serie.length) return null;
    const a = serie[0], z = serie[serie.length - 1];
    const flujos = serie.map(function (p, i) {
      let m = i === 0 ? -p.invertido : -p.flujoInv;
      if (i === serie.length - 1 && i > 0) m += p.invertido;
      return { fecha: p.fecha, monto: m };
    });
    const twrr = z.idxInv / 100 - 1;
    const factorUF = a.uf && z.uf ? z.uf / a.uf : null;
    return {
      desde: a.fecha,
      hasta: z.fecha,
      dias: dias(a.fecha, z.fecha),
      twrr: twrr,
      twrrUF: factorUF ? (1 + twrr) / factorUF - 1 : null,
      inflacionUF: factorUF ? factorUF - 1 : null,
      tir: serie.length > 1 ? xirr(flujos) : null,
      peorCaida: serie.reduce(function (m, p) { return Math.min(m, p.drawdown); }, 0),
      ganancia: z.ganancia,
      aportado: z.aportado
    };
  }

  /* ---------- Estado, comparación y fusión ---------- */

  function estadoVacio() {
    return { formato: FORMATO, creado: new Date().toISOString(), actualizado: null, periodos: {}, fotos: {}, libros: { transacciones: [], dividendos: [] }, fintualMensual: [], registro: [] };
  }

  function periodosActivos(estado) {
    return Object.keys(estado.periodos).sort().map(function (k) { return estado.periodos[k]; })
      .filter(function (p) { return p.estado !== 'reemplazado'; });
  }

  function fotosOrdenadas(estado) {
    return Object.keys(estado.fotos).sort().map(function (k) { return estado.fotos[k]; });
  }

  function claveTx(t) { return [t.fecha, norm(t.plataforma), norm(t.ticker), norm(t.tipo), redondear(t.cantidad, 6), redondear(t.montoNeto, 2)].join('|'); }
  function claveDiv(d) { return [d.fecha, norm(d.plataforma), norm(d.ticker), redondear(d.neto, 2), d.moneda].join('|'); }

  function cambiosPeriodo(a, b) {
    const c = [];
    const difNum = function (x, y, t) { return Math.abs(num(x) - num(y)) > t; };
    if (norm(a.tipo) !== norm(b.tipo)) c.push('tipo de registro');
    if (difNum(a.tc, b.tc, 1e-6)) c.push('tipo de cambio');
    if (difNum(a.uf, b.uf, 1e-6)) c.push('UF');
    if (difNum(a.deptoUF, b.deptoUF, 1e-6)) c.push('departamento');
    if (difNum(a.dividendos, b.dividendos, 0.5)) c.push('dividendos');
    const claves = function (o1, o2) { return Object.keys(Object.assign({}, o1, o2)); };
    claves(a.bloques, b.bloques).forEach(function (k) { if (difNum(a.bloques[k], b.bloques[k], 0.5)) c.push(k); });
    claves(a.flujos, b.flujos).forEach(function (k) { if (difNum(a.flujos[k], b.flujos[k], 0.5)) c.push('flujo ' + k); });
    return c;
  }

  function comparar(estado, lectura) {
    const e = estado || estadoVacio();
    const fechasArchivo = lectura.periodos.map(function (p) { return p.fecha; });
    const maxArchivo = fechasArchivo[fechasArchivo.length - 1];
    const r = { nuevos: [], actualizados: [], iguales: [], conservados: [], reemplazados: [] };
    lectura.periodos.forEach(function (p) {
      const prev = e.periodos[p.fecha];
      if (!prev) r.nuevos.push(p.fecha);
      else {
        const c = cambiosPeriodo(prev, p);
        if (c.length) r.actualizados.push({ fecha: p.fecha, cambios: c });
        else r.iguales.push(p.fecha);
      }
    });
    r.yaConservados = [];
    Object.keys(e.periodos).sort().forEach(function (f) {
      if (fechasArchivo.indexOf(f) >= 0) return;
      const p = e.periodos[f];
      if (p.estado === 'reemplazado') return;
      if (norm(p.tipo) === 'parcial' && maxArchivo > f) r.reemplazados.push(f);
      else if (p.estado === 'conservado') r.yaConservados.push(f);
      else r.conservados.push(f);
    });

    const fotos = fotosOrdenadas(e);
    const fotoPrev = fotos.length ? fotos[fotos.length - 1] : null;
    const inst = { primera: !fotoPrev, nuevos: [], salientes: [], comparadoCon: fotoPrev ? fotoPrev.fecha : null };
    if (fotoPrev) {
      const idsPrev = new Set(fotoPrev.tenencias.map(function (t) { return t.id; }));
      const idsNew = new Set(lectura.foto.tenencias.map(function (t) { return t.id; }));
      inst.nuevos = lectura.foto.tenencias.filter(function (t) { return !idsPrev.has(t.id); }).map(etiquetaTenencia);
      inst.salientes = fotoPrev.tenencias.filter(function (t) { return !idsNew.has(t.id); }).map(etiquetaTenencia);
    }

    const txPrev = new Set(e.libros.transacciones.map(claveTx));
    const txNew = new Set(lectura.libros.transacciones.map(claveTx));
    const dvPrev = new Set(e.libros.dividendos.map(claveDiv));
    const dvNew = new Set(lectura.libros.dividendos.map(claveDiv));
    let txAgregadas = 0, txQuitadas = 0, dvAgregados = 0, dvQuitados = 0;
    txNew.forEach(function (k) { if (!txPrev.has(k)) txAgregadas++; });
    txPrev.forEach(function (k) { if (!txNew.has(k)) txQuitadas++; });
    dvNew.forEach(function (k) { if (!dvPrev.has(k)) dvAgregados++; });
    dvPrev.forEach(function (k) { if (!dvNew.has(k)) dvQuitados++; });

    return {
      corte: lectura.foto.fecha,
      reemplazaFoto: !!e.fotos[lectura.foto.fecha],
      periodos: r,
      instrumentos: inst,
      libros: {
        transacciones: lectura.libros.transacciones.length, txAgregadas: txAgregadas, txQuitadas: txQuitadas,
        dividendos: lectura.libros.dividendos.length, dvAgregados: dvAgregados, dvQuitados: dvQuitados
      }
    };
  }

  function etiquetaTenencia(t) {
    return (t.ticker || t.nombre) + ' (' + t.institucion + ')';
  }

  function aplicar(estado, lectura, dif, meta) {
    const e = estado ? JSON.parse(JSON.stringify(estado)) : estadoVacio();
    const id = meta.id;
    lectura.periodos.forEach(function (p) {
      const prev = e.periodos[p.fecha];
      const nuevo = Object.assign({}, p, { estado: 'activo', importado: id });
      if (!prev) { nuevo.revisiones = []; e.periodos[p.fecha] = nuevo; return; }
      if (cambiosPeriodo(prev, p).length) {
        const anterior = { importado: prev.importado, tipo: prev.tipo, tc: prev.tc, uf: prev.uf, bloques: prev.bloques, flujos: prev.flujos, dividendos: prev.dividendos, deptoUF: prev.deptoUF };
        nuevo.revisiones = (prev.revisiones || []).concat([anterior]).slice(-5);
        e.periodos[p.fecha] = nuevo;
      } else {
        prev.estado = 'activo';
      }
    });
    dif.periodos.reemplazados.forEach(function (f) { e.periodos[f].estado = 'reemplazado'; });
    dif.periodos.conservados.forEach(function (f) { e.periodos[f].estado = 'conservado'; });
    e.fotos[lectura.foto.fecha] = Object.assign({}, lectura.foto, { importado: id });
    e.libros = lectura.libros;
    e.fintualMensual = lectura.fintualMensual;
    e.registro.push({
      id: id,
      fecha: meta.fecha,
      archivo: meta.archivo,
      corte: lectura.foto.fecha,
      total: lectura.foto.total,
      resumen: {
        nuevos: dif.periodos.nuevos.length,
        actualizados: dif.periodos.actualizados.length,
        conservados: dif.periodos.conservados.length,
        reemplazados: dif.periodos.reemplazados.length,
        instrumentosNuevos: dif.instrumentos.nuevos,
        instrumentosSalientes: dif.instrumentos.salientes,
        txAgregadas: dif.libros.txAgregadas,
        dvAgregados: dif.libros.dvAgregados
      },
      avisos: lectura.controles.filter(function (c) { return c.nivel !== 'ok'; }).map(function (c) { return c.texto; })
    });
    e.actualizado = meta.fecha;
    return e;
  }

  /* ---------- Resumen para las pantallas ---------- */

  function resumen(estado, fechaFoto) {
    const fotos = fotosOrdenadas(estado);
    if (!fotos.length) return null;
    const foto = fechaFoto && estado.fotos[fechaFoto] ? estado.fotos[fechaFoto] : fotos[fotos.length - 1];
    const idx = fotos.indexOf(foto);
    const fotoAnterior = idx > 0 ? fotos[idx - 1] : null;
    const serie = calcularSerie(periodosActivos(estado), { wFlujo: foto.wFlujo, incluirAPV: foto.incluirAPV, numeroLF: foto.numeroLF });
    const periodoFoto = serie.find(function (p) { return p.fecha === foto.fecha; }) || null;
    const previos = serie.filter(function (p) { return p.fecha < foto.fecha; });
    const anterior = previos.length ? previos[previos.length - 1] : null;
    const w = esNum(foto.wFlujo) ? foto.wFlujo : 0.5;

    const total = foto.total;
    const deptoCLP = num(foto.deptoUF) * num(foto.uf);
    const orden = foto.ordenBloques && foto.ordenBloques.length ? foto.ordenBloques : Object.keys(foto.bloques);
    const valoresBloque = {};
    foto.tenencias.forEach(function (t) { valoresBloque[t.bloque] = (valoresBloque[t.bloque] || 0) + t.valorCLP; });
    const etiquetas = orden.slice();
    Object.keys(valoresBloque).forEach(function (k) { if (etiquetas.indexOf(k) < 0) etiquetas.push(k); });

    const bloques = etiquetas.map(function (k) {
      const v1 = valoresBloque[k] || 0;
      const b = { etiqueta: k, valor: v1, peso: total ? v1 / total : 0, invertido: esInvertido(k) };
      if (anterior) {
        const v0 = num(anterior.bloques[k]);
        b.valorAnt = v0;
        b.pesoAnt = anterior.total ? v0 / anterior.total : 0;
        b.variacion = v1 - v0;
        if (periodoFoto) {
          const f = num(periodoFoto.flujos[k]);
          b.flujo = f;
          b.mercado = v1 - v0 - f;
          const base = v0 + w * f;
          b.rent = base ? b.mercado / base : null;
        }
      }
      return b;
    });

    const invertido = bloques.filter(function (b) { return b.invertido; }).reduce(function (s, b) { return s + b.valor; }, 0);
    const res = {
      foto: foto,
      fotoAnterior: fotoAnterior,
      serie: serie,
      periodoFoto: periodoFoto,
      anterior: anterior,
      total: total,
      deptoCLP: deptoCLP,
      patrimonioNeto: total + deptoCLP,
      invertido: invertido,
      bloques: bloques,
      divAnualCLP: foto.tenencias.reduce(function (s, t) { return s + num(t.divNetoCLP); }, 0),
      rentabilidad: rentabilidad(serie)
    };
    if (anterior) {
      res.variacion = total - anterior.total;
      res.variacionPct = anterior.total ? res.variacion / anterior.total : null;
      res.desde = anterior.fecha;
      res.dias = dias(anterior.fecha, foto.fecha);
      if (periodoFoto) {
        res.aportes = periodoFoto.flujo;
        res.mercado = res.variacion - res.aportes;
        const base = anterior.total + w * res.aportes;
        res.rentPeriodo = base ? res.mercado / base : null;
        res.dividendosPeriodo = periodoFoto.dividendos;
      }
    }
    const perimetro = esNum(foto.perimetroLF) ? foto.perimetroLF : bloques.filter(function (b) {
      const n = norm(b.etiqueta);
      return PERIMETRO_LF.indexOf(n) >= 0 || (foto.incluirAPV && n === 'jubilacion');
    }).reduce(function (s, b) { return s + b.valor; }, 0);
    res.lf = esNum(foto.numeroLF) && foto.numeroLF > 0 ? { numero: foto.numeroLF, perimetro: perimetro, avance: perimetro / foto.numeroLF } : null;

    res.alertas = [];
    foto.tenencias.forEach(function (t) {
      if (norm(t.estadoTecho) === 'sobre techo') res.alertas.push({ tipo: 'techo', tenencia: t });
      if (esNum(t.brecha) && t.brecha >= 0.05) res.alertas.push({ tipo: 'objetivo', tenencia: t });
    });

    if (fotoAnterior) {
      const prevIds = {};
      fotoAnterior.tenencias.forEach(function (t) { prevIds[t.id] = t; });
      const nowIds = {};
      foto.tenencias.forEach(function (t) { nowIds[t.id] = t; });
      res.instrumentosNuevos = foto.tenencias.filter(function (t) { return !prevIds[t.id]; });
      res.instrumentosSalientes = fotoAnterior.tenencias.filter(function (t) { return !nowIds[t.id]; });
    }
    return res;
  }

  function validarRespaldo(obj) {
    if (!obj || obj.app !== 'patrimonio' || !obj.estado) throw new Error('El archivo no es un respaldo de esta app.');
    if (obj.formato > FORMATO) throw new Error('El respaldo es de una versión más nueva de la app. Actualízala antes de restaurarlo.');
    const e = obj.estado;
    if (typeof e.periodos !== 'object' || typeof e.fotos !== 'object') throw new Error('El respaldo está incompleto: faltan cierres o fotos.');
    e.libros = e.libros || { transacciones: [], dividendos: [] };
    e.fintualMensual = e.fintualMensual || [];
    e.registro = e.registro || [];
    return e;
  }

  const api = {
    FORMATO: FORMATO,
    normalizar: norm,
    esInvertido: esInvertido,
    leerInversiones: leerInversiones,
    calcularSerie: calcularSerie,
    rentabilidad: rentabilidad,
    xirr: xirr,
    estadoVacio: estadoVacio,
    periodosActivos: periodosActivos,
    fotosOrdenadas: fotosOrdenadas,
    comparar: comparar,
    aplicar: aplicar,
    resumen: resumen,
    validarRespaldo: validarRespaldo
  };
  root.Modelo = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
