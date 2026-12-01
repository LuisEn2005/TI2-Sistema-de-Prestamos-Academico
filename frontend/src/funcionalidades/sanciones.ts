import { api } from '../compartido/api';
import type { RecursoSancionableDTO, SancionDTO, UsuarioDTO } from '../compartido/contratos';
import { conIcono } from '../compartido/iconos';
import { exigirSesion, tienePermiso } from '../compartido/sesion';
import { $, avisar, el, mensajeDe, opciones, soloFecha } from '../compartido/ui';

let puedeCerrar = false;

const origen = (valor: SancionDTO['origen']) => ({
  RETRASO: 'Retraso', DANO: 'Daño', PERDIDA: 'Pérdida',
})[valor];

function fila(s: SancionDTO) {
  const acciones = el('div', { class: 'acciones' });
  if (puedeCerrar && s.estado === 'ACTIVA') {
    const cerrar = conIcono(el('button', { type: 'button', class: 'pequeno secundario', title: 'Cerrar la sanción' }, 'Cerrar'), 'resolver');
    cerrar.addEventListener('click', async () => {
      const resolucion = window.prompt('Indique cómo se resolvió la sanción:');
      if (!resolucion?.trim()) return;
      try {
        await api.post(`/api/sanciones/${s.id}/cierre`, { resolucion });
        avisar('Sanción cerrada.');
        await cargar();
      } catch (error) { avisar(mensajeDe(error), true); }
    });
    acciones.append(cerrar);
  }
  const vigencia = s.fecha_fin
    ? `${soloFecha(s.fecha_inicio)} → ${soloFecha(s.fecha_fin)}`
    : `Desde ${soloFecha(s.fecha_inicio)} hasta su resolución`;
  const monto = s.monto ? `${s.moneda === 'PEN' ? 'S/' : s.moneda} ${s.monto}` : null;
  const activa = s.estado === 'ACTIVA';
  // Tres columnas: quién y por qué · cuándo y cuánto · acción.
  return el('li', { class: 'prestamo fila-lista fila-sancion' },
    el('span', { class: 'marcador' }),
    el('div', {},
      el('h3', {}, s.usuario, ' ', el('span', { class: 'etiqueta-rol' }, origen(s.origen)), ' ',
        el('span', { class: `estado ${activa ? 'malo' : 'ok'}` }, activa ? 'Activa' : 'Cerrada')),
      s.recurso ? el('div', { class: 'meta' }, s.recurso) : null,
      el('div', { class: 'meta secundaria' }, s.motivo)),
    el('div', { class: 'sancion-plazo' },
      el('div', { class: 'meta' }, vigencia),
      monto ? el('strong', { class: 'sancion-monto' }, monto) : null,
      s.resolucion ? el('div', { class: 'meta secundaria' }, `Resolución: ${s.resolucion}`) : null),
    acciones);
}

const CONDICION = { DANADO: 'Dañado', PERDIDO: 'Perdido' } as const;
let recursos: RecursoSancionableDTO[] = [];

async function cargarRecursos() {
  const usuario = $<HTMLSelectElement>('#usuario').value;
  const lista = usuario
    ? await api.get<RecursoSancionableDTO[]>('/api/sanciones/recursos', { usuario_id: usuario })
    : [];
  // Si mientras tanto se eligió otro usuario, esta respuesta llegó tarde: se descarta.
  if ($<HTMLSelectElement>('#usuario').value !== usuario) return;
  recursos = lista;
  opciones($<HTMLSelectElement>('#recurso'), recursos.map((r, i) => [String(i),
    `${r.codigo} · ${r.nombre} · ${CONDICION[r.condicion]} · préstamo #${r.prestamo_id}`]),
  recursos.length ? 'Elija el recurso' : 'Este usuario no tiene recursos devueltos dañados o perdidos');
  $<HTMLButtonElement>('#formulario button[type="submit"]').disabled = !recursos.length;
  elegirRecurso();
}

/** El origen (daño o pérdida) lo fija la condición con que volvió el recurso: no se pregunta. */
function elegirRecurso() {
  const recurso = recursos[Number($<HTMLSelectElement>('#recurso').value || NaN)];
  const resumen = $('#resumen-recurso');
  resumen.hidden = !recurso;
  if (!recurso) return undefined;
  const fecha = recurso.fecha_devolucion ? ` el ${soloFecha(recurso.fecha_devolucion)}` : '';
  resumen.textContent = `Sanción por ${recurso.origen === 'DANO' ? 'daño' : 'pérdida'}: `
    + `se devolvió ${CONDICION[recurso.condicion].toLowerCase()}${fecha} (préstamo #${recurso.prestamo_id}).`;
  const motivo = $<HTMLInputElement>('#motivo');
  if (!motivo.value.trim() && recurso.observacion) motivo.value = recurso.observacion;
  return recurso;
}

async function cargar() {
  try {
    const sanciones = await api.get<SancionDTO[]>('/api/sanciones', {
      estado: $<HTMLSelectElement>('#estado').value,
    });
    const filas = $('#filas');
    filas.replaceChildren(...sanciones.map(fila));
    if (!sanciones.length) filas.append(el('li', { class: 'vacio' }, el('span'), 'No hay sanciones con este estado.'));
  } catch (error) { avisar(mensajeDe(error), true); }
}

const sesion = await exigirSesion();
if (sesion) {
  const puedeRegistrar = tienePermiso(sesion, 'GENERAR_SANCION_MANUAL');
  puedeCerrar = tienePermiso(sesion, 'LEVANTAR_SANCION');
  if (puedeRegistrar) {
    $('#registro').hidden = false;
    try {
      // todos: sin tope de 50 y con quienes ya tienen otra sanción (también responden por un daño).
      const usuarios = await api.get<UsuarioDTO[]>('/api/usuarios/prestatarios', { todos: 'true' });
      opciones($<HTMLSelectElement>('#usuario'),
        usuarios.map((u) => [String(u.id), `${u.nombre} (${u.correo})`]));
      // Antes de la carga inicial: un cambio de usuario durante ella no debe perderse.
      $('#usuario').addEventListener('change', () => {
        cargarRecursos().catch((error) => avisar(mensajeDe(error), true));
      });
      $('#recurso').addEventListener('change', elegirRecurso);
      await cargarRecursos();
    } catch (error) { avisar(mensajeDe(error), true); }
    $('#formulario').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const dias = $<HTMLInputElement>('#dias').value;
      const monto = $<HTMLInputElement>('#monto').value;
      if (!dias && !monto) return avisar('Indique una duración o un monto.', true);
      const recurso = elegirRecurso();
      if (!recurso) return avisar('Elija el recurso dañado o perdido.', true);
      try {
        await api.post('/api/sanciones', {
          usuario_id: Number($<HTMLSelectElement>('#usuario').value),
          prestamo_id: recurso.prestamo_id,
          item_id: recurso.item_id,
          motivo: $<HTMLInputElement>('#motivo').value,
          dias: dias ? Number(dias) : undefined,
          monto: monto || undefined,
        });
        const usuario = $<HTMLSelectElement>('#usuario').value;
        $<HTMLFormElement>('#formulario').reset();
        $<HTMLSelectElement>('#usuario').value = usuario;
        avisar('Sanción registrada.');
        await Promise.all([cargar(), cargarRecursos()]);
      } catch (error) { avisar(mensajeDe(error), true); }
    });
  }
  $('#estado').addEventListener('change', cargar);
  cargar();
}
