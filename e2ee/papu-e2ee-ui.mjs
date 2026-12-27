/**
 * Ventanas del cifrado de extremo a extremo. Las usan igual papusbank y PapusWhats.
 * Todo el texto que viene de fuera entra con textContent: nada de innerHTML con datos.
 */
import { abrirReporte, huellaBonita } from './papu-e2ee.mjs';

const CSS = `
:host { all: initial; }
.fondo { position: fixed; inset: 0; z-index: 2147483000; background: rgba(0,0,0,.68); display: flex; align-items: flex-end; justify-content: center; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--t); }
.caja { box-sizing: border-box; width: 100%; max-width: 480px; max-height: 92dvh; overflow-y: auto; background: var(--f); border: 1px solid var(--b); border-radius: 22px 22px 0 0; padding: 20px 20px calc(20px + env(safe-area-inset-bottom)); }
@media (min-width: 600px) { .fondo { align-items: center; padding: 16px; } .caja { border-radius: 22px; } }
.cab { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
h2 { font-size: 19px; line-height: 1.3; margin: 0 0 8px; } p { margin: 0 0 12px; } ul { margin: 0 0 14px; padding-left: 20px; } li { margin: 5px 0; }
.suave { opacity: .78; font-size: 14px; }
.codigo { user-select: all; font: 600 19px/1.7 ui-monospace, Menlo, Consolas, monospace; letter-spacing: 1px; text-align: center; padding: 14px 8px; margin: 0 0 12px; border-radius: 14px; border: 1px dashed var(--a); overflow-wrap: anywhere; }
.huella { font: 13px/1.7 ui-monospace, Menlo, Consolas, monospace; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--b); margin: 4px 0 12px; overflow-wrap: anywhere; }
label { display: block; font-size: 14px; margin: 0 0 6px; }
input[type=text] { box-sizing: border-box; width: 100%; height: 48px; font: 16px ui-monospace, Menlo, Consolas, monospace; color: var(--t); background: transparent; border: 1px solid var(--b); border-radius: 12px; padding: 0 12px; margin-bottom: 10px; text-transform: uppercase; }
.marca { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 14px; } .marca input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; accent-color: var(--a); }
button { font: 600 15px system-ui, sans-serif; min-height: 46px; border-radius: 999px; border: 1px solid var(--b); background: transparent; color: var(--t); padding: 0 18px; cursor: pointer; }
button.si { background: var(--a); border-color: var(--a); color: var(--s); } button.no { color: var(--r); } button:disabled { opacity: .5; cursor: default; }
button:focus-visible, input:focus-visible { outline: 3px solid var(--a); outline-offset: 2px; }
.x { min-height: 40px; width: 40px; padding: 0; flex: none; border: 0; font-size: 20px; }
.fila { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; } .fila button { flex: 1 1 140px; }
.mal { color: var(--r); min-height: 1.5em; margin: 0 0 8px; } .bien { color: var(--v); }
.rep { border-top: 1px solid var(--b); padding: 12px 0; } .rep blockquote { margin: 8px 0; padding: 8px 12px; border-left: 3px solid var(--a); white-space: pre-wrap; overflow-wrap: anywhere; }
`;

export function crearVentanas({ cifrado, openpgp, api, colores = {} }) {
  const c = { f: '#0a162c', t: '#e6f4ff', b: 'rgba(255,255,255,.16)', a: '#00d4ff', s: '#03101f', r: '#ff8a9b', v: '#5ee6a8', ...colores };
  let cerrarActual = null;

  const el = (tag, props = {}, ...hijos) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k in n && k !== 'role') n[k] = v; else n.setAttribute(k, v);
    }
    for (const h of hijos.flat()) if (h != null && h !== false) n.append(h);
    return n;
  };
  const boton = (texto, f, clase = '') => {
    const b = el('button', { type: 'button', className: clase, textContent: texto });
    b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true; try { await f(); } finally { b.disabled = false; } });
    return b;
  };

  function abrir(titulo) {
    if (cerrarActual) cerrarActual();
    const antes = document.activeElement;
    const host = el('div', { id: 'papu-e2ee' });
    const raiz = host.attachShadow({ mode: 'open' });
    const caja = el('div', { className: 'caja', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo, tabIndex: -1 });
    const fondo = el('div', { className: 'fondo' }, caja);
    for (const [k, v] of Object.entries(c)) fondo.style.setProperty('--' + k, v);
    raiz.append(el('style', { textContent: CSS }), fondo);
    let alCerrar;
    const cerrado = new Promise((r) => { alCerrar = r; });
    const cerrar = () => { if (!host.isConnected) return; host.remove(); document.removeEventListener('keydown', tecla, true); cerrarActual = null; try { antes && antes.focus && antes.focus(); } catch { /* nada */ } alCerrar(); };
    const tecla = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); cerrar(); return; }
      if (e.key !== 'Tab') return;
      const f = [...caja.querySelectorAll('button:not(:disabled),input')]; if (!f.length) return;
      const a = raiz.activeElement; const i = f.indexOf(a);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    };
    document.addEventListener('keydown', tecla, true);
    document.body.append(host);
    cerrarActual = cerrar;
    const poner = (t, ...hijos) => {
      caja.replaceChildren(el('div', { className: 'cab' }, el('h2', { textContent: t }), el('button', { type: 'button', className: 'x', 'aria-label': 'Cerrar', textContent: '✕', on: { click: cerrar } })), ...hijos.flat().filter(Boolean));
      caja.scrollTop = 0; caja.focus();
    };
    return { poner, cerrar, cerrado };
  }
  const p = (t, clase = '') => el('p', { textContent: t, className: clase });
  const lista = (...xs) => el('ul', {}, xs.map((t) => el('li', { textContent: t })));
  const aviso = () => el('p', { className: 'mal', role: 'alert' });
  const texto = (e) => (e && e.message) || 'No se pudo. Prueba otra vez.';

  /** Muestra un código y exige escribirlo antes de seguir. */
  function pasoCodigo(v, codigo, confirmar, listo) {
    const nick = cifrado.info().nick;
    const copiado = p('', 'suave');
    const copiar = async () => { try { await navigator.clipboard.writeText(codigo); copiado.textContent = 'Copiado. Pégalo en un lugar que solo tú veas.'; } catch { copiado.textContent = 'No pude copiarlo. Selecciónalo y cópialo a mano.'; } };
    const bajar = () => {
      const u = URL.createObjectURL(new Blob([`Código de recuperación de tus chats cifrados (papusbank y PapusWhats)\nCuenta: ${nick}\n\n${codigo}\n\nNo se lo des a nadie, ni a un administrador. Sin este código no se pueden recuperar tus chats.\n`], { type: 'text/plain' }));
      el('a', { href: u, download: 'codigo-de-mis-chats.txt' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    };
    v.poner('Guarda tu código',
      p('Con él recuperas tus chats en un celular nuevo. No lo guarda nadie más: si lo pierdes y también pierdes este equipo, esos chats no vuelven.'),
      el('div', { className: 'codigo', textContent: codigo }), copiado,
      el('div', { className: 'fila' }, boton('Copiar', copiar), boton('Bajar en un archivo', async () => bajar())),
      p('Nadie del clan te lo va a pedir. Si alguien lo pide, no se lo des.', 'suave'),
      el('div', { className: 'fila' }, boton('Ya lo guardé', async () => escribir(), 'si')));
    const escribir = () => {
      const err = aviso();
      const inp = el('input', { type: 'text', id: 'cod', autocomplete: 'off', spellcheck: false, placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX' });
      const ok = boton('Confirmar', async () => { err.textContent = ''; try { await confirmar(inp.value); listo(); } catch (e) { err.textContent = texto(e); } }, 'si');
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok.click(); });
      v.poner('Escríbelo para comprobar', p('Sácalo de donde lo guardaste. Así sabemos que lo tienes bien.'), el('label', { htmlFor: 'cod', textContent: 'Tu código' }), inp, err,
        el('div', { className: 'fila' }, boton('Ver el código otra vez', async () => pasoCodigo(v, codigo, confirmar, listo)), ok));
      inp.focus();
    };
  }

  async function activar(v, reemplazar) {
    const { codigo } = await cifrado.prepararActivacion({ reemplazar });
    pasoCodigo(v, codigo, (x) => cifrado.confirmarActivacion(x), () => v.poner('Listo', p('Tus chats privados se van a cifrar con quienes también lo activen. Vas a ver un candado cerrado en cada chat que ya va cifrado.'), el('div', { className: 'fila' }, boton('Entendido', async () => v.cerrar(), 'si'))));
  }

  /** Ventana principal: cambia según cómo esté la cuenta en este equipo. */
  function abrirPanel() {
    const v = abrir('Cifrado de tus chats');
    const e = cifrado.info().estado;
    if (e === 'apagado') v.poner('Cifrado de tus chats', p('Todavía no está encendido.'));
    else if (e === 'sin_activar') {
      const err = aviso();
      v.poner('Cifra tus chats privados',
        p('Tus mensajes, fotos y audios nuevos solo los podrán leer tú y con quien hablas. El servidor guarda texto que no se entiende.'),
        lista('Te damos un código. Guárdalo: es la única forma de recuperar tus chats en otro celular.', 'Empieza en cada chat cuando la otra persona también lo active.', 'Los mensajes de antes se quedan como estaban.', 'El servidor sigue viendo con quién hablas y a qué hora.'),
        err, el('div', { className: 'fila' }, boton('Ahora no', async () => v.cerrar()), boton('Crear mi código', async () => { try { await activar(v, false); } catch (x) { err.textContent = texto(x); } }, 'si')));
    } else if (e === 'falta_codigo' || e === 'otra_clave') pedirCodigo(v, e);
    else {
      const err = aviso();
      v.poner('Tus chats van cifrados', p('Esta es tu huella. Si alguien quiere comprobar que eres tú, compárenla en persona o en una llamada.'), el('div', { className: 'huella', textContent: huellaBonita(cifrado.info().huella) }), err,
        el('div', { className: 'fila' },
          boton('Crear otro código', async () => { try { const n = await cifrado.prepararCodigoNuevo(); pasoCodigo(v, n.codigo, n.confirmar, () => v.poner('Listo', p('Usa el código nuevo desde ahora. El anterior ya no abre tu copia.'), el('div', { className: 'fila' }, boton('Entendido', async () => v.cerrar(), 'si')))); } catch (x) { err.textContent = texto(x); } }),
          boton('Quitar de este equipo', async () => quitar(v), 'no')));
    }
    return v.cerrado;
  }
  function quitar(v) {
    const m = el('input', { type: 'checkbox', id: 'm' });
    const b = boton('Quitar', async () => { await cifrado.olvidarEsteEquipo(); v.cerrar(); }, 'no'); b.disabled = true;
    m.addEventListener('change', () => { b.disabled = !m.checked; });
    v.poner('¿Quitar tu clave de este equipo?', p('Sirve si el equipo es prestado. Para volver a leer tus chats aquí vas a necesitar tu código.'), el('label', { className: 'marca', htmlFor: 'm' }, m, 'Tengo mi código guardado'), el('div', { className: 'fila' }, boton('Mejor no', async () => abrirPanel()), b));
  }
  function pedirCodigo(v, e) {
    const err = aviso();
    const inp = el('input', { type: 'text', id: 'cod', autocomplete: 'off', spellcheck: false, placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX' });
    const ok = boton('Abrir mis chats', async () => { err.textContent = ''; try { await cifrado.recuperar(inp.value); v.poner('Listo', p('Ya puedes leer tus chats cifrados en este equipo.'), el('div', { className: 'fila' }, boton('Entendido', async () => v.cerrar(), 'si'))); } catch (x) { err.textContent = texto(x); } }, 'si');
    inp.addEventListener('keydown', (x) => { if (x.key === 'Enter') ok.click(); });
    v.poner('Escribe tu código', p(e === 'otra_clave' ? 'Cambiaste tu clave en otro equipo. Escribe el código nuevo para seguir aquí.' : 'Tus chats están cifrados y este equipo todavía no los puede abrir.'), el('label', { htmlFor: 'cod', textContent: 'Código de recuperación' }), inp, err,
      el('div', { className: 'fila' }, boton('No tengo el código', async () => sinCodigo(v)), ok));
    inp.focus();
  }
  function sinCodigo(v) {
    const err = aviso(); const m = el('input', { type: 'checkbox', id: 'm' });
    const b = boton('Empezar de nuevo', async () => { try { await activar(v, true); } catch (x) { err.textContent = texto(x); } }, 'no'); b.disabled = true;
    m.addEventListener('change', () => { b.disabled = !m.checked; });
    v.poner('Empezar sin tu código', p('Si tienes otro celular o PC donde sí lees tus chats, entra ahí y toca «Crear otro código». Es lo mejor.'), p('Si no, puedes empezar con una clave nueva:'), lista('Los mensajes cifrados de antes no se van a poder leer aquí. Nadie los puede recuperar, tampoco los administradores.', 'A tus contactos les sale un aviso de que tu clave cambió.'),
      el('label', { className: 'marca', htmlFor: 'm' }, m, 'Entiendo que pierdo esos mensajes'), err, el('div', { className: 'fila' }, boton('Volver', async () => abrirPanel()), b));
  }

  /** Comprobar a una persona, o decidir cuando su clave cambió. */
  async function abrirContacto(nick) {
    const v = abrir('Cifrado con ' + nick);
    v.poner('Cifrado con ' + nick, p('Un momento…', 'suave'));
    const f = await cifrado.fichaContacto(nick);
    const mia = cifrado.info().huella;
    if (!f.huella) { v.poner('Sin cifrar', p(`${nick} todavía no activó el cifrado. Cuando lo haga, este chat empieza a cifrarse solo.`)); return v.cerrado; }
    if (f.cambio) {
      v.poner(`La clave de ${nick} cambió`, p('Casi siempre es un celular nuevo sin su código. También podría ser alguien haciéndose pasar por esa persona, así que pregúntale por otro lado, como una llamada.'),
        p('Huella nueva', 'suave'), el('div', { className: 'huella', textContent: huellaBonita(f.huellaNueva) }),
        el('div', { className: 'fila' }, boton('Todavía no', async () => v.cerrar()), boton('Ya le pregunté, seguir', async () => { await cifrado.aceptarClaveNueva(nick); v.cerrar(); }, 'si')));
      return v.cerrado;
    }
    v.poner(`Cifrado con ${nick}`, f.comprobada ? p('✓ Ya comprobaste a esta persona.', 'bien') : p('Para estar seguros de que nadie se metió en medio, comparen estas huellas en persona o en una videollamada. Tienen que verse iguales en los dos equipos.'),
      p('Huella de ' + nick, 'suave'), el('div', { className: 'huella', textContent: huellaBonita(f.huella) }), mia && p('Tu huella', 'suave'), mia && el('div', { className: 'huella', textContent: huellaBonita(mia) }),
      el('div', { className: 'fila' }, boton(f.comprobada ? 'Quitar la marca' : 'Son iguales', async () => { await cifrado.marcarComprobada(nick, !f.comprobada); v.cerrar(); }, f.comprobada ? '' : 'si')));
    return v.cerrado;
  }

  /** Para administradores: solo los mensajes que alguien reportó. */
  async function abrirReportes() {
    const v = abrir('Mensajes reportados');
    v.poner('Mensajes reportados', p('Un momento…', 'suave'));
    let filas;
    try { filas = (await api.reportes()).reportes; } catch (e) { v.poner('Mensajes reportados', p(texto(e), 'mal')); return v.cerrado; }
    const cuerpos = await Promise.all(filas.map(async (r) => {
      const a = r.prueba ? await abrirReporte(openpgp, r) : null;
      let t = a ? (a.ok ? a.texto : a.motivo) : r.texto;
      try { const j = JSON.parse(t); if (j && typeof j.body === 'string') t = j.body || '[' + String(j.kind || 'mensaje') + ']'; } catch { /* texto normal */ }
      const nota = !a ? 'Mensaje sin cifrar, tal como está en la base.' : !a.ok ? '' : a.firmado ? `✓ Firma comprobada: lo escribió ${r.sobre}.` : '⚠️ La firma no coincide. No lo tomes como prueba.';
      return el('div', { className: 'rep' }, p(`${r.de} reportó a ${r.sobre} · ${new Date(r.creado_en).toLocaleString('es-CO')}`, 'suave'), p('Motivo: ' + r.motivo), el('blockquote', { textContent: String(t).slice(0, 4000) }), nota && p(nota, a && a.firmado ? 'bien' : 'suave'));
    }));
    v.poner('Mensajes reportados', p('Solo se ven los mensajes que alguien eligió reportar. El resto de los chats sigue cerrado.', 'suave'), cuerpos.length ? cuerpos : p('No hay reportes.'));
    return v.cerrado;
  }

  return { abrirPanel, abrirContacto, abrirReportes, cerrar: () => cerrarActual && cerrarActual() };
}
