import { $, el } from './ui';

// Trazos de 24×24 al estilo Lucide (línea de 2 px, color del texto).
const TRAZOS = {
  historial: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M12 7v5l4 2'],
  cancelar: ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'm15 9-6 6', 'm9 9 6 6'],
  confirmar: ['M20 6 9 17l-5-5'],
  rechazar: ['M18 6 6 18', 'm6 6 12 12'],
  entregar: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
  retirar: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  actualizar: ['M21 12a9 9 0 1 1-3-6.7L21 8', 'M21 3v5h-5'],
  anterior: ['m15 18-6-6 6-6'],
  siguiente: ['m9 18 6-6-6-6'],
  devolver: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'm10 17-5-5 5-5', 'M5 12h12'],
  editar: ['M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z', 'm15 5 4 4'],
  agregar: ['M5 12h14', 'M12 5v14'],
  descargar: ['M12 15V3', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5'],
  filtrar: ['M22 3H2l8 9.46V19l4 2v-8.54z'],
  resolver: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'm9 11 3 3L22 4'],
  calendario: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  reservar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M10 16l2 2 4-4'],
} as const;

export type NombreIcono = keyof typeof TRAZOS;

const SVG = 'http://www.w3.org/2000/svg';

/** Icono decorativo: el texto o el aria-label del botón da el nombre accesible. */
export function icono(nombre: NombreIcono) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    focusable: 'false', class: 'icono',
  })) svg.setAttribute(k, v);
  for (const d of TRAZOS[nombre]) {
    const trazo = document.createElementNS(SVG, 'path');
    trazo.setAttribute('d', d);
    svg.append(trazo);
  }
  return svg;
}

/** Antepone un icono al texto de un botón existente. */
export function conIcono<T extends HTMLElement>(boton: T, nombre: NombreIcono, alFinal = false) {
  if (alFinal) boton.append(icono(nombre));
  else boton.prepend(icono(nombre));
  return boton;
}

/** Botón solo con icono; la etiqueta queda como nombre accesible y como tooltip. */
export function botonIcono(nombre: NombreIcono, etiqueta: string, clase = 'pequeno secundario') {
  return el('button', { type: 'button', class: `${clase} solo-icono`, 'aria-label': etiqueta, title: etiqueta },
    icono(nombre));
}

/** Flechas en los botones Anterior / Siguiente de la paginación de la página. */
export function iconosPaginacion() {
  conIcono($('#anterior'), 'anterior');
  conIcono($('#siguiente'), 'siguiente', true);
}
