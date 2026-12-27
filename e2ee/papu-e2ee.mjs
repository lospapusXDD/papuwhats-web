/**
 * Cifrado de extremo a extremo de los chats privados (papusbank y PapusWhats).
 *
 * El MISMO archivo vive en los dos repos: papubank/js/e2ee/ y papuwhats-web/public/e2ee/.
 * Si cambias uno, copia el otro (scripts/probar-e2ee.mjs compara la huella).
 *
 * Aquí no hay criptografía propia. Todo lo hace OpenPGP.js (estándar RFC 9580, la mantiene Proton):
 *   - un par de claves Curve25519 por cuenta,
 *   - cada mensaje va firmado por quien lo escribe y cifrado para quienes lo pueden leer,
 *   - cada archivo va cifrado con su propia clave, que viaja dentro del mensaje,
 *   - la copia de la clave privada va cifrada con el código de recuperación.
 * Este archivo decide para quién se cifra, comprueba lo que llega y nunca baja a texto normal
 * un chat que ya se cifró.
 *
 * Diseño y límites: papubank/docs/e2ee-diseno.md
 */

export const FORMATO = 1;
export const TEXTO_VISIBLE = '🔒 Mensaje cifrado. Actualiza la app para leerlo.';
export const MAX_GRUPO = 50;
const RE_SOBRE = /^(\[FLORES_[A-Z_]+:[^\]\n]{1,130}\] )?(\{[\s\S]*\})\s*$/;
const RE_MEDIO = /^((?:https:\/\/[^\s"'<>#]+)?\/papuwhats\/media\/[A-Za-z0-9_-]{8,80})#e2=([A-Za-z0-9_-]{43})&h=([A-Za-z0-9_-]{43})&m=([a-z]+\/[a-z0-9.+-]+)$/i;
const RE_HUELLA = /^[0-9a-f]{40}$/;

export class ErrorCifrado extends Error {
  constructor(codigo, mensaje, extra) { super(mensaje); this.name = 'ErrorCifrado'; this.codigo = codigo; Object.assign(this, extra || {}); }
}

// ─────────────── utilidades ───────────────

const bajo = (s) => String(s == null ? '' : s).trim().toLowerCase();
export function aB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deB64(texto) {
  const s = atob(texto);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const aB64u = (b) => aB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = (t) => deB64(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
const azar = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

// Código de recuperación: 25 letras y números al azar (125 bits), sin I, L, O ni U.
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function nuevoCodigo() {
  const s = Array.from(azar(25), (b) => ALFABETO[b & 31]).join('');
  return s.match(/.{5}/g).join('-');
}
export function normalizarCodigo(texto) {
  return String(texto || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}
export function codigoValido(texto) {
  const s = normalizarCodigo(texto);
  return s.length === 25 && [...s].every((c) => ALFABETO.includes(c));
}
export const huellaBonita = (h) => (String(h).toUpperCase().match(/.{4}/g) || []).join(' ');

/** ¿Este texto guardado es un sobre cifrado? Devuelve {etiqueta, sobre} o null. */
export function verSobre(texto) {
  const s = String(texto || '');
  if (!s.includes('"e2ee"')) return null;
  const m = RE_SOBRE.exec(s);
  if (!m) return null;
  try {
    const sobre = JSON.parse(m[2]);
    if (!sobre || typeof sobre !== 'object' || !sobre.e2ee || typeof sobre.c !== 'string') return null;
    return { etiqueta: m[1] || '', sobre };
  } catch { return null; }
}

/** Partes de la dirección de un archivo cifrado, o null si no lo es. */
export function verMedio(url) {
  const m = RE_MEDIO.exec(String(url || ''));
  return m ? { ruta: m[1], llave: m[2], hash: m[3], mime: m[4].toLowerCase() } : null;
}

const chatKey = (chat) => (chat.tipo === 'grupo' ? 'g:' + chat.id : 'dm:' + bajo(chat.con));

// ─────────────── almacén en el navegador ───────────────

/** Tres cajones: identidad, contactos, chats. Lo comparten papusbank y PapusWhats (mismo dominio). */
export function almacenIndexedDB(nombre = 'papu-e2ee') {
  let abierta = null;
  const abrir = () => (abierta ??= new Promise((ok, mal) => {
    const r = indexedDB.open(nombre, 1);
    r.onupgradeneeded = () => { for (const c of ['identidad', 'contactos', 'chats']) r.result.createObjectStore(c); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); abierta = null; }; ok(r.result); };
    r.onerror = () => { abierta = null; mal(r.error); };
  }));
  const op = async (cajon, modo, fn) => {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const t = db.transaction(cajon, modo);
      const r = fn(t.objectStore(cajon));
      t.oncomplete = () => ok(r && r.result);
      t.onabort = t.onerror = () => mal(t.error || (r && r.error));
    });
  };
  return {
    leer: (cajon, k) => op(cajon, 'readonly', (s) => s.get(k)),
    guardar: (cajon, k, v) => op(cajon, 'readwrite', (s) => s.put(v, k)),
    borrar: (cajon, k) => op(cajon, 'readwrite', (s) => s.delete(k)),
  };
}

/** Para pruebas. */
export function almacenMemoria() {
  const m = new Map();
  return {
    leer: async (c, k) => m.get(c + '/' + k),
    guardar: async (c, k, v) => { m.set(c + '/' + k, v); },
    borrar: async (c, k) => { m.delete(c + '/' + k); },
    _mapa: m,
  };
}

// ─────────────── sesión de cifrado ───────────────

/**
 * api = { estado(), claves(nicks), publicar(datos), respaldo(), guardarRespaldo(datos) }
 * Estados: 'apagado' (el servidor no lo tiene encendido), 'sin_activar', 'falta_codigo'
 * (la cuenta ya tiene clave pero este equipo no), 'otra_clave' (se cambió desde otro equipo), 'activo'.
 */
export function crearCifrado({ openpgp, almacen, api, ahora = () => Date.now() }) {
  const config = { aeadProtect: true, showComment: false, showVersion: false };
  let yo = '';
  let estado = 'apagado';
  let encendido = false;
  let medios = false;
  let identidad = null; // { privada, publica, huella, viejas: [PrivateKey] }
  let servidor = null; // { huella, respaldo }
  const pedidas = new Map(); // nick → { en, lista }
  const contactos = new Map(); // nick → registro ya abierto
  const chats = new Map(); // chatKey → { desde } | null
  const abiertos = new Map(); // sobre → resultado bueno (para no descifrar lo mismo cada segundo)
  const repetidos = new Map(); // chatKey → Map(id del mensaje → id de la fila)
  const oyentes = new Set();
  const avisar = () => oyentes.forEach((f) => { try { f(info()); } catch { /* sigue */ } });
  const clave = (k) => bajo(yo) + '|' + k;

  function info() {
    return { estado, encendido, medios, nick: yo, huella: identidad ? identidad.huella : null };
  }

  // ── clave privada guardada en este equipo ──
  // Va envuelta con una clave AES del navegador que no se puede exportar.
  async function guardarIdentidad() {
    const s = globalThis.crypto.subtle;
    const env = await s.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = azar(12);
    const datos = new TextEncoder().encode(JSON.stringify({ actual: identidad.privada.armor(config), viejas: identidad.viejas.map((k) => k.armor(config)) }));
    const caja = new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv }, env, datos));
    await almacen.guardar('identidad', bajo(yo), { v: 1, env, iv, caja, huella: identidad.huella });
  }
  async function cargarIdentidad() {
    const r = await almacen.leer('identidad', bajo(yo));
    if (!r) return null;
    const claro = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv }, r.env, r.caja);
    const j = JSON.parse(new TextDecoder().decode(claro));
    return armarIdentidad(await openpgp.readPrivateKey({ armoredKey: j.actual }), await Promise.all((j.viejas || []).map((a) => openpgp.readPrivateKey({ armoredKey: a }))));
  }
  function armarIdentidad(privada, viejas = []) {
    return { privada, publica: privada.toPublic(), huella: privada.getFingerprint(), viejas };
  }
  const misPrivadas = () => (identidad ? [identidad.privada, ...identidad.viejas] : []);

  // ── arranque ──
  async function iniciar(nick) {
    if (bajo(nick) !== bajo(yo)) {
      identidad = null; servidor = null; encendido = false;
      for (const m of [pedidas, contactos, chats, abiertos, repetidos]) m.clear();
    }
    yo = String(nick || '').trim();
    if (!yo) { estado = 'apagado'; avisar(); return info(); }
    if (!globalThis.crypto || !globalThis.crypto.subtle) { estado = 'apagado'; avisar(); return info(); }
    if (!identidad) identidad = await cargarIdentidad().catch(() => null);
    let r = null;
    try { r = await api.estado(); } catch { r = null; }
    if (r) {
      encendido = !!r.encendido; medios = !!r.medios;
      servidor = r.clave ? { huella: bajo(r.clave.huella), respaldo: !!r.respaldo } : null;
    }
    calcularEstado(!!r);
    avisar();
    return info();
  }
  function calcularEstado(hayRespuesta) {
    if (!hayRespuesta) { estado = identidad ? 'activo' : 'apagado'; return; } // sin conexión: con lo que hay aquí
    if (identidad) estado = !servidor || servidor.huella === identidad.huella ? 'activo' : 'otra_clave';
    else if (servidor) estado = 'falta_codigo';
    else estado = encendido ? 'sin_activar' : 'apagado';
  }

  // ── activar, recuperar, cambiar de clave ──
  let borrador = null;
  async function crearPar() {
    // Fecha un día atrás: hay celulares con el reloj atrasado y la clave no debe parecerles "del futuro".
    const { privateKey } = await openpgp.generateKey({ type: 'curve25519', userIDs: [{ name: 'papus' }], date: new Date(ahora() - 864e5), format: 'object', config });
    return privateKey;
  }
  async function cerrarRespaldo(privadas, codigo) {
    if (!codigoValido(codigo)) throw new ErrorCifrado('codigo', 'El código no está completo.');
    const texto = JSON.stringify({ v: 1, actual: privadas[0].armor(config), viejas: privadas.slice(1).map((k) => k.armor(config)) });
    const m = await openpgp.createMessage({ text: texto });
    return aB64(await openpgp.encrypt({ message: m, passwords: [normalizarCodigo(codigo)], format: 'binary', config }));
  }
  async function abrirRespaldo(caja, codigo) {
    if (!codigoValido(codigo)) throw new ErrorCifrado('codigo', 'Al código le faltan letras o números: son 25.');
    let j;
    try {
      const r = await openpgp.decrypt({ message: await openpgp.readMessage({ binaryMessage: deB64(caja) }), passwords: [normalizarCodigo(codigo)], config });
      j = JSON.parse(r.data);
    } catch { throw new ErrorCifrado('codigo', 'Ese código no abre tu copia. Revísalo letra por letra.'); }
    return armarIdentidad(await openpgp.readPrivateKey({ armoredKey: j.actual }), await Promise.all((j.viejas || []).map((a) => openpgp.readPrivateKey({ armoredKey: a }))));
  }

  /** Paso 1: crea la clave y el código. No guarda ni publica nada todavía. */
  async function prepararActivacion({ reemplazar = false } = {}) {
    if (!encendido && !reemplazar) throw new ErrorCifrado('apagado', 'El cifrado todavía no está encendido.');
    borrador = { privada: await crearPar(), codigo: nuevoCodigo(), reemplazar };
    return { codigo: borrador.codigo };
  }
  /** Paso 2: solo si la persona escribió bien el código que se le mostró. */
  async function confirmarActivacion(codigoEscrito) {
    if (!borrador) throw new ErrorCifrado('orden', 'Empieza de nuevo.');
    if (normalizarCodigo(codigoEscrito) !== normalizarCodigo(borrador.codigo)) throw new ErrorCifrado('codigo', 'No coincide con el código de arriba. Revísalo.');
    const viejas = borrador.reemplazar ? misPrivadas() : [];
    const nueva = armarIdentidad(borrador.privada, viejas);
    const caja = await cerrarRespaldo([nueva.privada, ...viejas], borrador.codigo);
    const anterior = identidad;
    identidad = nueva;
    // Primero queda en este equipo y después se publica: así nunca hay una clave pública sin su privada.
    await guardarIdentidad();
    try {
      await api.publicar({ clave: nueva.publica.armor(config), huella: nueva.huella, respaldo: caja, reemplazar: borrador.reemplazar });
    } catch (e) {
      identidad = anterior;
      if (anterior) await guardarIdentidad(); else await almacen.borrar('identidad', bajo(yo));
      throw e;
    }
    servidor = { huella: nueva.huella, respaldo: true };
    borrador = null; estado = 'activo';
    abiertos.clear(); pedidas.clear();
    persistir();
    avisar();
    return info();
  }
  /** Celular nuevo: trae la copia del servidor y la abre aquí con el código. */
  async function recuperar(codigo) {
    const r = await api.respaldo();
    if (!r || !r.respaldo) throw new ErrorCifrado('sin_copia', 'No hay una copia guardada para tu cuenta.');
    const id = await abrirRespaldo(r.respaldo, codigo);
    if (servidor && id.huella !== servidor.huella) throw new ErrorCifrado('copia_vieja', 'Esa copia es de una clave anterior.');
    // Si este equipo tenía otra clave, se conserva: sirve para leer lo que ya estaba aquí.
    const previas = misPrivadas().filter((k) => k.getFingerprint() !== id.huella && !id.viejas.some((v) => v.getFingerprint() === k.getFingerprint()));
    id.viejas.push(...previas);
    identidad = id;
    await guardarIdentidad();
    estado = 'activo'; abiertos.clear();
    persistir(); avisar();
    return info();
  }
  /** Código nuevo para la misma clave; el anterior deja de servir para la copia nueva. */
  async function prepararCodigoNuevo() {
    if (!identidad) throw new ErrorCifrado('sin_clave', 'Este equipo no tiene tu clave.');
    const codigo = nuevoCodigo();
    return { codigo, confirmar: async (escrito) => {
      if (normalizarCodigo(escrito) !== normalizarCodigo(codigo)) throw new ErrorCifrado('codigo', 'No coincide con el código de arriba. Revísalo.');
      await api.guardarRespaldo({ respaldo: await cerrarRespaldo(misPrivadas(), codigo), huella: identidad.huella });
    } };
  }
  async function olvidarEsteEquipo() {
    await almacen.borrar('identidad', bajo(yo));
    identidad = null; abiertos.clear();
    estado = servidor ? 'falta_codigo' : encendido ? 'sin_activar' : 'apagado';
    avisar();
  }
  function persistir() {
    try { globalThis.navigator?.storage?.persist?.().catch(() => {}); } catch { /* da igual */ }
  }

  // ── claves de los demás ──
  // Se confía en la primera que se ve y se recuerda. Si cambia, hay que aceptarla a mano.
  async function contacto(nick) {
    const n = bajo(nick);
    if (contactos.has(n)) return contactos.get(n);
    const r = (await almacen.leer('contactos', clave(n))) || null;
    contactos.set(n, r);
    return r;
  }
  async function guardarContacto(nick, r) {
    contactos.set(bajo(nick), r);
    await almacen.guardar('contactos', clave(bajo(nick)), r);
  }
  async function leerClavePublica(d) {
    const k = await openpgp.readKey({ armoredKey: String(d.clave) });
    if (k.isPrivate()) throw new Error('privada');
    const h = k.getFingerprint();
    if (!RE_HUELLA.test(h) || (d.huella && bajo(d.huella) !== h)) throw new Error('huella');
    return h;
  }
  /** Pide al servidor las claves que falten o tengan más de `maxMs`. */
  async function refrescarClaves(nicks, maxMs = 60000) {
    const pedir = [...new Set(nicks.map(bajo))].filter((n) => n && n !== bajo(yo) && !(pedidas.has(n) && ahora() - pedidas.get(n).en < maxMs));
    for (let i = 0; i < pedir.length; i += 60) {
      const lote = pedir.slice(i, i + 60);
      let filas;
      try { filas = await api.claves(lote); } catch { return false; } // sin conexión: se usa lo que ya se conoce
      const porNick = new Map((filas || []).map((f) => [bajo(f.nick), f]));
      for (const n of lote) {
        const f = porNick.get(n);
        let huella = null;
        if (f && f.clave) { try { huella = await leerClavePublica(f); } catch { huella = null; } }
        // Las claves que tuvo antes solo sirven para comprobar mensajes viejos; nunca se cifra con ellas.
        const antes = [];
        for (const a of huella && Array.isArray(f.anteriores) ? f.anteriores.slice(0, 11) : []) { try { antes.push({ huella: await leerClavePublica(a), clave: a.clave, desde: ahora() }); } catch { /* se salta */ } }
        pedidas.set(n, { en: ahora(), tiene: !!huella });
        const r = await contacto(n);
        if (!huella) { if (r && !r.falta) await guardarContacto(n, { ...r, falta: true }); continue; }
        if (!r) await guardarContacto(n, { claves: [{ huella, clave: f.clave, desde: ahora() }, ...antes], comprobada: false, nueva: null, falta: false });
        else if (r.claves[0].huella === huella) { if (r.nueva || r.falta) await guardarContacto(n, { ...r, nueva: null, falta: false }); }
        else if (!r.nueva || r.nueva.huella !== huella || r.falta) await guardarContacto(n, { ...r, nueva: { huella, clave: f.clave, desde: ahora(), otras: antes.filter((x) => !r.claves.some((y) => y.huella === x.huella)) }, falta: false });
      }
    }
    return true;
  }
  async function aceptarClaveNueva(nick) {
    const r = await contacto(nick);
    if (!r || !r.nueva) return;
    await guardarContacto(nick, { claves: [{ huella: r.nueva.huella, clave: r.nueva.clave, desde: r.nueva.desde }, ...(r.nueva.otras || []), ...r.claves].slice(0, 12), comprobada: false, nueva: null, falta: false });
    avisar();
  }
  async function marcarComprobada(nick, si = true) {
    const r = await contacto(nick);
    if (r) { await guardarContacto(nick, { ...r, comprobada: !!si }); avisar(); }
  }
  async function fichaContacto(nick) {
    await refrescarClaves([nick]);
    const r = await contacto(nick);
    return r ? { nick, huella: r.claves[0].huella, comprobada: r.comprobada, cambio: !!r.nueva, huellaNueva: r.nueva ? r.nueva.huella : null } : { nick, huella: null, comprobada: false, cambio: false, huellaNueva: null };
  }

  // ── memoria de qué chats ya van cifrados ──
  async function chatCifradoDesde(k) {
    if (!chats.has(k)) chats.set(k, (await almacen.leer('chats', clave(k))) || null);
    return chats.get(k);
  }
  async function marcarChat(k, desde) {
    const v = await chatCifradoDesde(k);
    if (v && v.desde <= desde) return;
    chats.set(k, { desde });
    await almacen.guardar('chats', clave(k), { desde });
  }

  /**
   * Cómo está un chat: modo 'cifrado', 'abierto' (alguien no lo ha activado) o 'pausado'
   * (ya iba cifrado y hay algo que la persona tiene que mirar antes de seguir).
   */
  async function estadoChat(chat) {
    const k = chatKey(chat);
    const fijo = await chatCifradoDesde(k);
    const otros = (chat.tipo === 'grupo' ? chat.miembros || [] : [chat.con]).filter((n) => bajo(n) !== bajo(yo));
    const base = { fijo: !!fijo, desde: fijo ? fijo.desde : null, faltan: [], cambiaron: [], motivo: '' };
    if (chat.tipo === 'grupo' && (chat.canal || otros.length + 1 > MAX_GRUPO)) return { ...base, modo: 'abierto', motivo: 'canal' };
    if (estado !== 'activo') {
      if (fijo) return { ...base, modo: 'pausado', motivo: 'yo' };
      if (estado === 'falta_codigo' || estado === 'otra_clave') {
        // La cuenta sí tiene clave, pero este equipo no: si los demás también la tienen, este chat va cifrado
        // en otro lado y no se puede seguir aquí en texto normal.
        await refrescarClaves(otros);
        const con = await Promise.all(otros.map((n) => contacto(n)));
        if (con.every(Boolean)) return { ...base, modo: 'pausado', motivo: 'yo' };
      }
      return { ...base, modo: 'abierto', motivo: estado === 'apagado' ? 'apagado' : 'yo' };
    }
    if (!encendido && !fijo) return { ...base, modo: 'abierto', motivo: 'apagado' };
    const conexion = await refrescarClaves(otros);
    const desaparecidas = [];
    for (const n of otros) {
      const r = await contacto(n);
      if (!r) base.faltan.push(n);
      else if (r.falta) desaparecidas.push(n);
      else if (r.nueva) base.cambiaron.push(n);
    }
    if (base.cambiaron.length) return { ...base, modo: 'pausado', motivo: 'cambio' };
    if (desaparecidas.length) return { ...base, faltan: desaparecidas, modo: 'pausado', motivo: 'desaparecio' };
    if (chat.tipo === 'dm') {
      if (!base.faltan.length) return { ...base, modo: 'cifrado' };
      return { ...base, modo: fijo ? 'pausado' : 'abierto', motivo: conexion ? 'otro' : 'conexion' };
    }
    if (!chat.miembros || !chat.miembros.some((n) => bajo(n) === bajo(yo))) return { ...base, modo: fijo ? 'pausado' : 'abierto', motivo: 'miembros' };
    // Grupo: empieza cuando todos lo tienen. Una vez cifrado sigue así aunque entre alguien sin clave (no podrá leer).
    if (base.faltan.length && !fijo) return { ...base, modo: 'abierto', motivo: 'otro' };
    return { ...base, modo: 'cifrado' };
  }

  // ── mandar ──
  /**
   * Devuelve { texto, cifrado }. Si el chat aún no puede ir cifrado, el mismo texto.
   * Si ya iba cifrado y algo no cuadra, lanza ErrorCifrado: nunca lo manda en texto normal.
   * opciones: { control, menciones, una_vez, etiqueta }
   */
  async function cifrar(chat, texto, opciones = {}) {
    const e = await estadoChat(chat);
    if (e.modo === 'abierto') return { texto, cifrado: false, motivo: e.motivo };
    if (e.modo === 'pausado') throw new ErrorCifrado('pausado', textoPausa(e), { motivo: e.motivo, quienes: e.cambiaron.length ? e.cambiaron : e.faltan });
    const otros = (chat.tipo === 'grupo' ? chat.miembros : [chat.con]).filter((n) => bajo(n) !== bajo(yo));
    const publicas = [identidad.publica];
    for (const n of otros) {
      const r = await contacto(n);
      if (r && !r.falta) publicas.push(await openpgp.readKey({ armoredKey: r.claves[0].clave }));
    }
    const etiqueta = opciones.etiqueta || '';
    if (etiqueta && !texto.startsWith(etiqueta)) throw new ErrorCifrado('etiqueta', 'Etiqueta equivocada');
    const dentro = { v: FORMATO, a: chat.tipo === 'grupo' ? 'g:' + chat.id : 'dm', i: aB64u(azar(12)), t: ahora(), m: texto };
    // En un chat de dos va atado a las dos claves: el servidor no puede moverlo a otra conversación.
    if (chat.tipo !== 'grupo') dentro.p = [...new Set(publicas.map((k) => k.getFingerprint()))].sort();
    const bytes = await openpgp.encrypt({
      message: await openpgp.createMessage({ text: JSON.stringify(dentro) }),
      encryptionKeys: publicas, signingKeys: identidad.privada, format: 'binary', config,
    });
    const sobre = { kind: opciones.control ? 'reaction' : 'text', body: opciones.control ? '' : TEXTO_VISIBLE, e2ee: FORMATO };
    if (opciones.menciones && opciones.menciones.length) sobre.mentions = opciones.menciones.slice(0, 20);
    if (opciones.una_vez) { sobre.kind = opciones.una_vez.kind; sobre.once = true; sobre.mediaUrl = opciones.una_vez.ruta; }
    sobre.c = aB64(bytes);
    await marcarChat(chatKey(chat), ahora());
    return { texto: etiqueta + JSON.stringify(sobre), cifrado: true };
  }

  // ── leer ──
  const fallo = (estadoMsg, texto) => ({ texto, estado: estadoMsg });
  /**
   * fila = { id, de, texto, creado (ms), suelto? }. Devuelve { texto, estado, t }:
   *   'normal'  texto sin cifrar de un chat que no lo está
   *   'ok'      cifrado, firmado por quien dice y de este chat
   *   'clave_nueva' igual que ok, pero firmado con una clave que aún no aceptas
   *   'plano'   llegó sin cifrar a un chat que ya va cifrado
   *   'cerrado' no se puede abrir aquí · 'falso' la firma o el chat no cuadran · 'repetido'
   */
  async function leer(chat, fila) {
    const v = verSobre(fila.texto);
    const k = chatKey(chat);
    if (!v) {
      const fijo = await chatCifradoDesde(k);
      return { texto: String(fila.texto ?? ''), estado: fijo && fila.creado > fijo.desde ? 'plano' : 'normal' };
    }
    if (!identidad) return fallo('cerrado', estado === 'falta_codigo' ? '🔒 Escribe tu código de recuperación para leer este mensaje.' : '🔒 Mensaje cifrado. Este equipo no tiene tu clave.');
    const mio = bajo(fila.de) === bajo(yo);
    const memo = k + '|' + bajo(fila.de) + '|' + v.etiqueta + '|' + v.sobre.c;
    let r = abiertos.get(memo);
    if (!r) {
      r = await abrir(chat, fila, v, mio);
      if (r.estado === 'ok') {
        abiertos.set(memo, r);
        if (abiertos.size > 4000) abiertos.delete(abiertos.keys().next().value);
        if (r.creadoChat !== false) await marcarChat(k, Math.min(fila.creado || ahora(), ahora()));
      }
    }
    // `suelto`: vistas previas, fijados, destacados y programados, que repiten a propósito un mensaje del chat.
    if (r.i && !fila.suelto) {
      const vistos = repetidos.get(k) || new Map();
      repetidos.set(k, vistos);
      const antes = vistos.get(r.i);
      if (antes === undefined) vistos.set(r.i, String(fila.id));
      else if (antes !== String(fila.id)) return fallo('repetido', '⚠️ Mensaje repetido por el servidor.');
    }
    return { texto: r.texto, estado: r.estado, t: r.t };
  }
  async function abrir(chat, fila, v, mio) {
    if (v.sobre.e2ee !== FORMATO) return fallo('cerrado', '🔒 Actualiza la app para leer este mensaje.');
    let autores;
    if (mio) autores = misPrivadas().map((p) => ({ huella: p.getFingerprint(), llave: p.toPublic(), nueva: false }));
    else {
      let c = await contacto(fila.de);
      if (!c) { await refrescarClaves([fila.de]); c = await contacto(fila.de); }
      autores = await llavesDe(c);
    }
    if (!autores.length) return fallo('falso', '⚠️ No se pudo comprobar quién escribió esto.');
    let mensaje, datos;
    try { mensaje = await openpgp.readMessage({ binaryMessage: deB64(v.sobre.c) }); } catch { return fallo('falso', '⚠️ Mensaje dañado.'); }
    try {
      datos = await openpgp.decrypt({ message: mensaje, decryptionKeys: misPrivadas(), verificationKeys: autores.map((a) => a.llave), date: null, config });
    } catch (e) {
      return /Session key decryption failed|No decryption key|not found/i.test(String(e && e.message)) ? fallo('cerrado', '🔒 Este mensaje no se cifró para la clave de este equipo.') : fallo('falso', '⚠️ Mensaje dañado.');
    }
    const autor = await firmante(datos, autores);
    if (!autor) {
      // Puede ser una clave que el servidor acaba de anunciar: mirar una vez más.
      if (!mio && (await refrescarClaves([fila.de], 5000))) {
        const mas = await llavesDe(await contacto(fila.de));
        if (mas.length > autores.length) return abrir(chat, fila, v, mio);
      }
      return fallo('falso', '⚠️ No se pudo comprobar quién escribió esto.');
    }
    let j;
    try { j = JSON.parse(datos.data); } catch { return fallo('falso', '⚠️ Mensaje dañado.'); }
    if (!j || j.v !== FORMATO || typeof j.m !== 'string' || typeof j.i !== 'string') return fallo('falso', '⚠️ Mensaje dañado.');
    if (v.etiqueta && !j.m.startsWith(v.etiqueta)) return fallo('falso', '⚠️ Este mensaje no era de aquí.');
    if (!v.etiqueta && /^\[(FLORES|COUPON)_/.test(j.m)) return fallo('falso', '⚠️ Este mensaje no era de aquí.');
    if (!(await esDeEsteChat(chat, j, autor.huella, mio))) return fallo('falso', '⚠️ Este mensaje no era de este chat.');
    return { texto: j.m, estado: autor.nueva ? 'clave_nueva' : 'ok', t: Number(j.t) || null, i: j.i };
  }
  async function llavesDe(c) {
    if (!c) return [];
    const lista = [...c.claves.map((x) => ({ ...x, nueva: false })), ...(c.nueva ? [c.nueva, ...(c.nueva.otras || [])].map((x) => ({ ...x, nueva: true })) : [])];
    return Promise.all(lista.map(async (x) => ({ huella: x.huella, nueva: x.nueva, llave: await openpgp.readKey({ armoredKey: x.clave }) })));
  }
  async function firmante(datos, autores) {
    // Exactamente una firma, y válida: ni sin firma ni con firmas de más.
    if (!datos.signatures || datos.signatures.length !== 1) return null;
    const f = datos.signatures[0];
    try { if ((await f.verified) !== true) return null; } catch { return null; }
    const id = f.keyID.toHex();
    return autores.find((a) => a.llave.getKeys(f.keyID).length || a.huella.endsWith(id)) || null;
  }
  async function esDeEsteChat(chat, j, huellaAutor, mio) {
    if (chat.tipo === 'grupo') return j.a === 'g:' + chat.id;
    if (j.a !== 'dm' || !Array.isArray(j.p) || j.p.length > 2 || !j.p.includes(huellaAutor)) return false;
    const mias = misPrivadas().map((p) => p.getFingerprint());
    if (bajo(chat.con) === bajo(yo)) return mio && j.p.length === 1;
    if (j.p.length !== 2) return false;
    const otra = j.p.find((h) => h !== huellaAutor);
    if (!mio) return mias.includes(otra);
    let c = await contacto(chat.con);
    if (!c) { await refrescarClaves([chat.con]); c = await contacto(chat.con); }
    return (await llavesDe(c)).some((x) => x.huella === otra);
  }

  // ── archivos ──
  /** Cifra un archivo. La llave no se sube: va en la dirección, dentro del mensaje cifrado. */
  async function cifrarArchivo(blob) {
    const data = azar(32);
    const bytes = await openpgp.encrypt({
      message: await openpgp.createMessage({ binary: new Uint8Array(await blob.arrayBuffer()) }),
      sessionKey: { data, algorithm: 'aes256', aeadAlgorithm: 'gcm' }, format: 'binary', config,
    });
    const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
    const mime = String(blob.type || 'application/octet-stream').split(';')[0].toLowerCase();
    return { blob: new Blob([bytes], { type: 'application/octet-stream' }), direccion: (ruta) => `${ruta}#e2=${aB64u(data)}&h=${aB64u(hash)}&m=${mime}` };
  }
  /** Abre un archivo bajado. `url` es la dirección completa que venía en el mensaje. */
  async function abrirArchivo(url, bytes) {
    const m = verMedio(url);
    if (!m) throw new ErrorCifrado('archivo', 'Este archivo no está cifrado.');
    const h = aB64u(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)));
    if (h !== m.hash) throw new ErrorCifrado('archivo', 'El archivo no es el que mandaron.');
    const r = await openpgp.decrypt({ message: await openpgp.readMessage({ binaryMessage: bytes }), sessionKeys: [{ data: deB64u(m.llave), algorithm: 'aes256', aeadAlgorithm: 'gcm' }], format: 'binary', config });
    return new Blob([r.data], { type: m.mime });
  }

  // ── reportes ──
  /** Quien reporta entrega la llave de UN mensaje. Con ella se abre ese mensaje y ninguno más. */
  async function pruebaDeReporte(texto) {
    const v = verSobre(texto);
    if (!v || !identidad) return null;
    const [s] = await openpgp.decryptSessionKeys({ message: await openpgp.readMessage({ binaryMessage: deB64(v.sobre.c) }), decryptionKeys: misPrivadas(), date: null, config });
    return JSON.stringify({ d: aB64(s.data), a: s.algorithm || 'aes256', e: s.aeadAlgorithm || null });
  }

  return {
    info, iniciar, alCambiar: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
    prepararActivacion, confirmarActivacion, recuperar, prepararCodigoNuevo, olvidarEsteEquipo,
    estadoChat, cifrar, leer, fichaContacto, aceptarClaveNueva, marcarComprobada,
    cifrarArchivo, abrirArchivo, pruebaDeReporte,
  };
}

/** Lo que ve el administrador: abre un mensaje reportado y dice si de verdad lo escribió esa persona. */
export async function abrirReporte(openpgp, { texto, prueba, claves }) {
  const v = verSobre(texto);
  if (!v) return { ok: false, motivo: 'El mensaje no está cifrado.' };
  try {
    const p = JSON.parse(prueba);
    const llaves = await Promise.all((claves || []).map((c) => openpgp.readKey({ armoredKey: c })));
    const r = await openpgp.decrypt({
      message: await openpgp.readMessage({ binaryMessage: deB64(v.sobre.c) }),
      sessionKeys: [{ data: deB64(p.d), algorithm: p.a, ...(p.e ? { aeadAlgorithm: p.e } : {}) }],
      verificationKeys: llaves, date: null, config: { aeadProtect: true },
    });
    let firmado = false;
    if (r.signatures.length === 1) { try { firmado = (await r.signatures[0].verified) === true; } catch { firmado = false; } }
    const j = JSON.parse(r.data);
    return { ok: true, firmado, texto: String(j.m), fecha: Number(j.t) || null, chat: j.a, participantes: j.p || null };
  } catch { return { ok: false, motivo: 'La prueba no abre este mensaje.' }; }
}

/** Texto para la persona cuando un chat cifrado queda en pausa. */
export function textoPausa(e) {
  const q = (e.cambiaron && e.cambiaron.length ? e.cambiaron : e.faltan || []).join(', ');
  switch (e.motivo) {
    case 'cambio': return `La clave de ${q} cambió. Puede ser un celular nuevo. Revísalo antes de seguir.`;
    case 'desaparecio': return `El servidor dice que ${q} ya no tiene clave. No mando nada sin cifrar en este chat.`;
    case 'otro': return `El servidor dice que ${q} no tiene clave. No mando nada sin cifrar en este chat.`;
    case 'conexion': return 'No pude comprobar las claves de este chat. Prueba cuando haya conexión.';
    case 'miembros': return 'Espera un momento: estoy cargando quién está en el grupo.';
    default: return 'Este chat va cifrado y este equipo no tiene tu clave. Escribe tu código de recuperación.';
  }
}

// ─────────────── conexión con el servidor ───────────────

/** pedir(metodo, ruta, cuerpo) → JSON, y lanza con .status si falla. */
export function apiServidor(pedir) {
  const B = '/api/v4/e2ee';
  return {
    async estado() {
      try { return await pedir('GET', B + '/estado'); } catch (e) {
        if (e && (e.status === 404 || e.status === 503)) return { encendido: false, medios: false, clave: null, respaldo: false };
        throw e;
      }
    },
    claves: async (nicks) => (await pedir('GET', B + '/claves?nicks=' + nicks.map(encodeURIComponent).join(','))).claves,
    publicar: (d) => pedir('POST', B + '/clave', d),
    respaldo: () => pedir('GET', B + '/respaldo'),
    guardarRespaldo: (d) => pedir('PUT', B + '/respaldo', d),
    reportar: (d) => pedir('POST', B + '/reportes', d),
    reportes: () => pedir('GET', B + '/reportes'),
  };
}
