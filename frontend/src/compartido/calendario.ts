import { api } from './api';
import type { CalendarioItemDTO, FechaSistemaDTO } from './contratos';
import { el } from './ui';

const ETIQUETA = { DISPONIBLE: 'Disponible', RESERVADO: 'Reservado', NO_DISPONIBLE: 'No disponible' };
const iso = (fecha: Date) => fecha.toISOString().slice(0, 10);

let hoy: Promise<string> | undefined;
/** Fecha institucional (zona del servidor), pedida una sola vez por página. */
export const hoyInstitucional = () =>
  (hoy ??= api.get<FechaSistemaDTO>('/api/calendario/hoy').then((r) => r.fecha));

/** Semanas completas, de lunes a domingo, que cubren el mes AAAA-MM. */
export function rangoCuadricula(mes: string) {
  const [anio, numeroMes] = mes.split('-').map(Number);
  const inicio = new Date(Date.UTC(anio, numeroMes - 1, 1));
  inicio.setUTCDate(1 - ((inicio.getUTCDay() + 6) % 7));
  const fin = new Date(Date.UTC(anio, numeroMes, 0));
  fin.setUTCDate(fin.getUTCDate() + ((7 - fin.getUTCDay()) % 7));
  return { desde: iso(inicio), hasta: iso(fin) };
}

/** Dibuja la cuadrícula: resalta hoy, atenúa los meses vecinos y deja en gris lo pasado. */
export function dibujarCalendario(zona: HTMLElement, datos: CalendarioItemDTO, mes: string,
                                  fechaHoy: string) {
  const cabeceras = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
    .map((dia) => el('div', { class: 'cal-cabecera' }, dia));
  const dias = datos.dias.map((dia) => {
    const numero = String(Number(dia.fecha.slice(-2)));
    const otroMes = dia.fecha.startsWith(mes) ? '' : ' cal-otro-mes';
    // Fechas ISO: el orden de texto es el orden cronológico.
    if (dia.fecha < fechaHoy) {
      return el('div', { class: `cal-dia cal-pasado${otroMes}`, title: `${dia.fecha} · Pasado` },
        el('div', { class: 'cal-numero' }, el('strong', {}, numero)));
    }
    const etiqueta = ETIQUETA[dia.estado];
    const esHoy = dia.fecha === fechaHoy;
    const clases = [`cal-dia cal-${dia.estado.toLowerCase().replace('_', '-')}`,
      otroMes, esHoy ? 'cal-hoy' : ''];
    return el('div', {
      class: clases.join(' ').replace(/\s+/g, ' ').trim(), title: `${dia.fecha} · ${etiqueta}`,
      ...(esHoy ? { 'aria-current': 'date' } : {}),
    },
    el('div', { class: 'cal-numero' }, el('strong', {}, numero)),
    el('span', { class: 'cal-estado' }, etiqueta));
  });
  zona.replaceChildren(...cabeceras, ...dias);
}

/** Pinta en `zona` el calendario mensual (AAAA-MM) de disponibilidad de un recurso. */
export async function pintarCalendario(itemId: number, mes: string, zona: HTMLElement) {
  const [datos, fechaHoy] = await Promise.all([
    api.get<CalendarioItemDTO>(`/api/items/${itemId}/calendario`, rangoCuadricula(mes)),
    hoyInstitucional(),
  ]);
  dibujarCalendario(zona, datos, mes, fechaHoy);
}

export const leyendaCalendario = () => el('div', { class: 'leyenda-calendario pequeno' },
  el('span', { class: 'cal-disponible' }, 'Disponible'),
  el('span', { class: 'cal-reservado' }, 'Reservado'),
  el('span', { class: 'cal-no-disponible' }, 'No disponible'),
  el('span', { class: 'cal-hoy-muestra' }, 'Hoy'));
