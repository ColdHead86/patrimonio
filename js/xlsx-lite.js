/*
 * xlsx-lite.js — Lector mínimo de planillas .xlsx, sin dependencias.
 * Lee el ZIP con DataView, descomprime con DecompressionStream (nativo del navegador)
 * y extrae los valores calculados de las celdas. No evalúa fórmulas: usa el último
 * valor que Excel guardó en el archivo.
 */
(function (root) {
  'use strict';

  const utf8 = new TextDecoder('utf-8');

  function u16(dv, o) { return dv.getUint16(o, true); }
  function u32(dv, o) { return dv.getUint32(o, true); }

  function normalizar(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function decodificarXml(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, e) {
      if (e === 'amp') return '&';
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      if (e[1] === 'x') return String.fromCodePoint(parseInt(e.slice(2), 16));
      return String.fromCodePoint(parseInt(e.slice(1), 10));
    });
  }

  function atributos(s) {
    const o = {};
    const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(s))) o[m[1]] = decodificarXml(m[2] !== undefined ? m[2] : m[3]);
    return o;
  }

  function textoDe(xml) {
    const limpio = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    let out = '';
    const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let m;
    while ((m = re.exec(limpio))) out += m[1];
    return decodificarXml(out);
  }

  function refACoord(ref) {
    const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref.trim());
    if (!m) return null;
    let c = 0;
    for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
    return { r: parseInt(m[2], 10), c: c };
  }

  function listarZip(buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    const minimo = Math.max(0, buf.byteLength - 65557);
    for (let i = buf.byteLength - 22; i >= minimo; i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('El archivo no es un .xlsx válido: no se encontró su índice interno.');
    const total = u16(dv, eocd + 10);
    let p = u32(dv, eocd + 16);
    const entradas = {};
    for (let i = 0; i < total; i++) {
      if (u32(dv, p) !== 0x02014b50) throw new Error('El índice interno del .xlsx está dañado.');
      const metodo = u16(dv, p + 10);
      const tamComp = u32(dv, p + 20);
      const nlen = u16(dv, p + 28), xlen = u16(dv, p + 30), clen = u16(dv, p + 32);
      const offset = u32(dv, p + 42);
      const nombre = utf8.decode(new Uint8Array(buf, p + 46, nlen));
      entradas[nombre] = { metodo: metodo, tamComp: tamComp, offset: offset };
      p += 46 + nlen + xlen + clen;
    }
    return entradas;
  }

  async function descomprimir(u8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Este navegador no puede abrir archivos .xlsx. Actualiza Chrome a una versión reciente.');
    }
    const flujo = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }

  async function leerEntrada(buf, entradas, nombre) {
    const e = entradas[nombre];
    if (!e) return null;
    const dv = new DataView(buf);
    if (u32(dv, e.offset) !== 0x04034b50) throw new Error('Entrada dañada dentro del .xlsx: ' + nombre);
    const nlen = u16(dv, e.offset + 26), xlen = u16(dv, e.offset + 28);
    const inicio = e.offset + 30 + nlen + xlen;
    const datos = new Uint8Array(buf, inicio, e.tamComp);
    if (e.metodo === 0) return utf8.decode(datos);
    if (e.metodo === 8) return utf8.decode(await descomprimir(datos));
    throw new Error('Formato de compresión no soportado en ' + nombre);
  }

  function leerCadenasCompartidas(xml) {
    const out = [];
    if (!xml) return out;
    const re = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
    let m;
    while ((m = re.exec(xml))) out.push(m[1] !== undefined ? textoDe(m[1]) : '');
    return out;
  }

  function leerHoja(xml, cadenas) {
    const celdas = new Map();
    let maxR = 0, maxC = 0, sinValor = 0;
    const ini = xml.indexOf('<sheetData');
    const fin = xml.lastIndexOf('</sheetData>');
    const cuerpo = ini >= 0 && fin > ini ? xml.slice(ini, fin) : '';
    const reFila = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    let mf, filaActual = 0;
    while ((mf = reFila.exec(cuerpo))) {
      const af = atributos(mf[1]);
      filaActual = af.r ? parseInt(af.r, 10) : filaActual + 1;
      if (!mf[2]) continue;
      const reCelda = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let mc, colActual = 0;
      while ((mc = reCelda.exec(mf[2]))) {
        const ac = atributos(mc[1]);
        let r = filaActual, c;
        if (ac.r) { const p = refACoord(ac.r); r = p.r; c = p.c; } else { c = colActual + 1; }
        colActual = c;
        const interior = mc[2] || '';
        const mv = /<v>([\s\S]*?)<\/v>/.exec(interior);
        const t = ac.t || 'n';
        let valor;
        if (t === 's') valor = mv ? cadenas[parseInt(mv[1], 10)] : undefined;
        else if (t === 'inlineStr') { const mi = /<is>([\s\S]*?)<\/is>/.exec(interior); valor = mi ? textoDe(mi[1]) : ''; }
        else if (t === 'b') valor = mv ? mv[1] === '1' : undefined;
        else if (t === 'e') valor = { error: mv ? decodificarXml(mv[1]) : '#ERROR' };
        else if (t === 'str') valor = mv ? decodificarXml(mv[1]) : undefined;
        else valor = mv ? parseFloat(mv[1]) : undefined;
        if (valor === undefined) {
          if (/<f\b/.test(interior)) sinValor++;
          continue;
        }
        celdas.set(r * 16384 + c, valor);
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
    return {
      maxFila: maxR,
      maxCol: maxC,
      formulasSinValor: sinValor,
      celda: function (r, c) { return celdas.get(r * 16384 + c); }
    };
  }

  async function leer(buf) {
    const entradas = listarZip(buf);
    const wb = await leerEntrada(buf, entradas, 'xl/workbook.xml');
    if (!wb) throw new Error('El archivo no parece una planilla de Excel (.xlsx).');
    const rels = (await leerEntrada(buf, entradas, 'xl/_rels/workbook.xml.rels')) || '';
    const cadenas = leerCadenasCompartidas(await leerEntrada(buf, entradas, 'xl/sharedStrings.xml'));

    const destinos = {};
    let m;
    const reRel = /<Relationship\b([^>]*?)\/?>/g;
    while ((m = reRel.exec(rels))) {
      const a = atributos(m[1]);
      const t = a.Target || '';
      destinos[a.Id] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    }

    const hojas = [];
    const reHoja = /<sheet\b([^>]*?)\/?>/g;
    while ((m = reHoja.exec(wb))) {
      const a = atributos(m[1]);
      hojas.push({ nombre: a.name, ruta: destinos[a['r:id']] });
    }

    const nombres = {};
    const reNombre = /<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g;
    while ((m = reNombre.exec(wb))) {
      const a = atributos(m[1]);
      if (a.localSheetId !== undefined) continue;
      const ref = decodificarXml(m[2]).trim();
      const mm = /^(?:'((?:[^']|'')+)'|([^!]+))!(\$?[A-Z]+\$?\d+)(?::\$?[A-Z]+\$?\d+)?$/.exec(ref);
      if (!mm) continue;
      const hoja = (mm[1] !== undefined ? mm[1].replace(/''/g, "'") : mm[2]);
      const coord = refACoord(mm[3]);
      if (coord) nombres[a.name.toUpperCase()] = { hoja: hoja, r: coord.r, c: coord.c };
    }

    const fecha1904 = /<workbookPr\b[^>]*date1904\s*=\s*"(1|true)"/i.test(wb);
    const cache = {};

    async function hoja(nombre) {
      const n = normalizar(nombre);
      const h = hojas.find(function (x) { return normalizar(x.nombre) === n; });
      if (!h) return null;
      if (!cache[h.nombre]) {
        const xml = await leerEntrada(buf, entradas, h.ruta);
        cache[h.nombre] = xml ? leerHoja(xml, cadenas) : null;
        if (cache[h.nombre]) cache[h.nombre].nombre = h.nombre;
      }
      return cache[h.nombre];
    }

    async function valorNombre(nombre) {
      const d = nombres[String(nombre).toUpperCase()];
      if (!d) return undefined;
      const h = await hoja(d.hoja);
      return h ? h.celda(d.r, d.c) : undefined;
    }

    function serialAFecha(serial) {
      if (typeof serial !== 'number' || !isFinite(serial)) return null;
      const ms = Math.round((serial - (fecha1904 ? 24107 : 25569)) * 86400000);
      return new Date(ms).toISOString().slice(0, 10);
    }

    function serialAFechaHora(serial) {
      if (typeof serial !== 'number' || !isFinite(serial)) return null;
      const ms = Math.round((serial - (fecha1904 ? 24107 : 25569)) * 86400000);
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }

    return {
      hojas: hojas.map(function (h) { return h.nombre; }),
      nombres: nombres,
      hoja: hoja,
      valorNombre: valorNombre,
      serialAFecha: serialAFecha,
      serialAFechaHora: serialAFechaHora
    };
  }

  const api = { leer: leer, normalizar: normalizar };
  root.XlsxLite = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
