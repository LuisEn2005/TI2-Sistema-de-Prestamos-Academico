import { expect, test, type Page } from '@playwright/test';

const CLAVE = 'demo1234';

type Espacio = 'PERSONAL' | 'INVENTARIO' | 'ADMINISTRACION';
const INICIO: Record<Espacio, string> = {
  PERSONAL: '/prestamos',
  INVENTARIO: '/admin/inventario',
  ADMINISTRACION: '/admin/usuarios',
};

async function ingresar(page: Page, correo = 'admin@escuela.edu', espacio?: Espacio) {
  await page.goto('/catalogo');
  await page.evaluate((esp) => {
    localStorage.clear();
    sessionStorage.clear();
    if (esp) localStorage.setItem('prestamos.espacio', esp);
  }, espacio ?? null);
  await page.goto('/');
  await page.getByLabel('Correo institucional').fill(correo);
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  if (espacio) await expect(page).toHaveURL(INICIO[espacio]);
  else await expect(page).not.toHaveURL('/');
}

/** Presta a Jesús un libro disponible y lo recibe dañado, vía API como el gestor. */
async function recursoDevueltoDanado(page: Page) {
  const login = await page.request.post('/api/auth/login', {
    data: { correo: 'luis.ramos@escuela.edu', password: CLAVE, espacio: 'INVENTARIO' },
  });
  const headers = { Authorization: `Bearer ${(await login.json()).token}` };
  const api = async (ruta: string, data?: object) => {
    const r = data ? await page.request.post(ruta, { headers, data })
      : await page.request.get(ruta, { headers });
    expect(r.ok(), `${ruta}: ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const usuarios = await api('/api/usuarios/prestatarios');
  const usuario = usuarios.find((u: { correo: string }) => u.correo === 'jesus.perez@escuela.edu');
  const modalidad = (await api('/api/modalidades'))
    .find((m: { nombre: string }) => m.nombre === 'Externa (a domicilio)');
  const item = (await api('/api/items?limite=100')).items
    .find((i: { codigo: string; estado: string }) => i.codigo.startsWith('LIB-') && i.estado === 'DISPONIBLE');
  const prestamo = await api('/api/prestamos', {
    usuario_id: usuario.id, item_ids: [item.id], modalidad_id: modalidad.id,
  });
  await api(`/api/prestamos/${prestamo.id}/devolucion`, {
    condiciones: [{ item_id: item.id, condicion: 'DANADO', observacion: 'Daño de prueba E2E' }],
  });
  return item.codigo as string;
}

// Cambia de espacio desde el selector de la barra lateral y espera el destino.
async function seleccionarEspacio(page: Page, espacio: Espacio) {
  await page.getByLabel('Espacio de trabajo').selectOption(espacio);
  await expect(page).toHaveURL(INICIO[espacio]);
}

test('la portada ofrece acceso institucional y entrada al catálogo público', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByLabel('Correo institucional')).toBeFocused();
  await page.getByRole('link', { name: 'Consultar catálogo' }).click();
  await expect(page).toHaveURL('/catalogo');
  await expect(page.getByRole('heading', { name: 'Catálogo de recursos' })).toBeVisible();
});

test('el catálogo público permite buscar y consultar un recurso', async ({ page }) => {
  await page.goto('/catalogo');
  await page.getByLabel('Buscar').fill('clean code');
  await expect(page.getByRole('button', {
    name: 'Clean Code: A Handbook of Agile Software Craftsmanship',
  })).toBeVisible();
  await page.getByRole('button', {
    name: 'Clean Code: A Handbook of Agile Software Craftsmanship',
  }).click();
  await expect(page.getByRole('dialog')).toContainText('Robert C. Martin');
  await expect(page.getByRole('dialog')).toContainText('LIB-CLEAN');
  await page.getByRole('button', { name: 'Ver disponibilidad' }).click();
  await expect(page.getByLabel('Disponibilidad del recurso')).toContainText('Disponible');
});

test('el login descarta destinos externos escritos con barras invertidas', async ({ page }) => {
  await page.goto('/?siguiente=%2F%5Cevil.example');
  await page.getByLabel('Correo institucional').fill('admin@escuela.edu');
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  // El administrador inicia en su espacio predeterminado (Administración).
  await expect(page).toHaveURL('http://127.0.0.1:44321/admin/usuarios');
});

test('el administrador registra usuario, recurso, entrega y devolución', async ({ page }, testInfo) => {
  // Cada reintento usa datos distintos porque Playwright conserva el mismo servidor
  // y la misma base durante todo el job.
  const marca = `${testInfo.repeatEachIndex}-${testInfo.retry}`;
  const nombreUsuario = `María Prueba ${marca}`;
  const correoUsuario = `maria.prueba.${marca}@escuela.edu`;
  const codigoItem = `LIB-E2E-${marca}`;
  const nombreItem = `Libro de navegador ${marca}`;

  // La gestión de usuarios vive en Administración.
  await ingresar(page, 'admin@escuela.edu', 'ADMINISTRACION');
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  await page.getByLabel('Nombre completo').fill(nombreUsuario);
  await page.getByLabel('Correo').fill(correoUsuario);
  await page.getByLabel(/Estudiante$/).check();
  await page.getByLabel('Código de estudiante').fill(`EST-E2E-${marca}`);
  await page.getByRole('button', { name: 'Guardar usuario' }).click();
  await expect(page.locator('#mensaje')).toContainText('Usuario registrado.');
  await expect(page.getByRole('cell', { name: new RegExp(`^${nombreUsuario}`) })).toBeVisible();

  // El inventario y las entregas viven en el espacio de Inventario.
  await seleccionarEspacio(page, 'INVENTARIO');
  await page.getByRole('button', { name: 'Nuevo recurso' }).click();
  await page.getByLabel('Tipo de recurso').selectOption('LIBRO');
  await page.getByLabel('Código').fill(codigoItem.toLowerCase());
  await page.getByLabel('Categoría').fill('Pruebas');
  await page.getByLabel('Nombre', { exact: true }).fill(nombreItem);
  await page.getByLabel('ISBN').fill('978-0000000003');
  await page.getByLabel('Autor').fill('Autora E2E');
  await page.getByLabel('Editorial').fill('Editorial E2E');
  await page.getByRole('button', { name: 'Guardar recurso' }).click();
  await expect(page.locator('#mensaje')).toContainText('Recurso registrado.');
  const respuestaBusqueda = page.waitForResponse((respuesta) => {
    const url = new URL(respuesta.url());
    return url.pathname === '/api/inventario' && url.searchParams.get('q') === codigoItem
      && respuesta.ok();
  });
  await page.getByLabel('Buscar').fill(codigoItem);
  await respuestaBusqueda;
  await expect(page.locator('#filas > li').filter({ hasText: codigoItem })).toBeVisible();

  await page.goto('/prestamos');
  await page.getByLabel('Usuario habilitado').selectOption({
    label: `${nombreUsuario} (${correoUsuario})`,
  });
  await page.getByLabel('Recurso disponible').selectOption({
    label: `${nombreItem} (${codigoItem})`,
  });
  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByRole('list', { name: 'Recursos seleccionados' })).toContainText(codigoItem);
  await page.getByRole('button', { name: 'Registrar entrega' }).click();
  const prestamo = page.locator('#lista > li.prestamo').filter({ hasText: nombreItem });
  await expect(prestamo).toContainText(nombreUsuario);
  await expect(prestamo).toContainText('límite');
  await prestamo.getByRole('button', { name: 'Registrar devolución' }).click();
  await page.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(prestamo).toHaveCount(0);
  await expect(page.getByText('No hay préstamos activos.')).toBeVisible();
});

test('el gestor entrega varios recursos y devuelve cada uno con su condición', async ({ page }) => {
  await ingresar(page, 'luis.ramos@escuela.edu', 'INVENTARIO');
  await page.goto('/prestamos');
  await page.getByLabel('Usuario habilitado').selectOption({
    label: 'Jesus Gustavo Perez Villasante (jesus.perez@escuela.edu)',
  });
  const modalidad = page.getByLabel('Modalidad / lugar de uso');
  await expect(modalidad.locator('option:checked')).toHaveText('In situ (en sala)');
  await expect(page.getByText('plazo de 1 día')).toBeVisible();
  await modalidad.selectOption({ index: 1 }); // externa
  await expect(modalidad.locator('option:checked')).toHaveText('Externa (a domicilio)');
  await expect(modalidad.locator('option:checked')).not.toContainText('días');
  await expect(page.getByText('plazo de 7 días')).toBeVisible();

  const selectorRecurso = page.getByLabel('Recurso disponible');
  const recursosSeleccionados = page.locator('#seleccion');
  const recursos = [
    { etiqueta: 'Meta Quest (EQ-META)', nombre: 'Meta Quest', codigo: 'EQ-META' },
    {
      etiqueta: 'Introduction to Algorithms (CLRS) (LIB-CLRS)',
      nombre: 'Introduction to Algorithms (CLRS)', codigo: 'LIB-CLRS',
    },
  ];
  for (const { etiqueta, nombre, codigo } of recursos) {
    await selectorRecurso.selectOption({ label: etiqueta });
    await page.getByRole('button', { name: 'Agregar' }).click();
    await expect(recursosSeleccionados).toContainText(nombre);
    await expect(recursosSeleccionados).toContainText(codigo);
    await expect(selectorRecurso.locator('option', { hasText: etiqueta })).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Registrar entrega' }).click();
  await expect(page.locator('#mensaje')).toContainText('Entrega registrada. Fecha límite:');

  const prestamo = page.locator('#lista > li.prestamo').filter({ hasText: 'Meta Quest' });
  await expect(prestamo).toContainText('Introduction to Algorithms');
  await prestamo.getByRole('button', { name: 'Registrar devolución' }).click();
  await page.getByLabel('Condición de EQ-META').selectOption('DANADO');
  await page.getByLabel('Observación de EQ-META').fill('Lente rayado');
  await page.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(page.locator('#mensaje')).toContainText('En mantenimiento: EQ-META');

  await page.getByLabel('Mostrar').selectOption('devuelto');
  const devuelto = page.locator('#lista > li.prestamo').filter({ hasText: 'Lente rayado' });
  await expect(devuelto).toContainText('Dañado');
  await expect(devuelto).toContainText('Buen estado');
});

test('el gestor opera inventario y no accede a la administración de usuarios', async ({ page }) => {
  await ingresar(page, 'luis.ramos@escuela.edu', 'INVENTARIO');
  await expect(page.getByRole('navigation', { name: 'Principal' })).toContainText('Inventario');
  await expect(page.getByRole('navigation', { name: 'Principal' })).not.toContainText('Usuarios');
  await page.goto('/admin/usuarios');
  await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
});

test('el estudiante–gestor alterna entre su espacio personal y el de inventario', async ({ page }) => {
  await ingresar(page, 'luis.ramos@escuela.edu', 'PERSONAL');
  const navegacion = page.getByRole('navigation', { name: 'Principal' });
  // En Personal solo ve sus propias secciones, nunca la operación de inventario.
  await expect(navegacion).toContainText('Mis préstamos');
  await expect(navegacion).not.toContainText('Inventario');
  await expect(page.getByLabel('Usuario habilitado')).toBeHidden();

  // Al cambiar a Inventario aparecen las entregas y desaparecen las vistas personales.
  await seleccionarEspacio(page, 'INVENTARIO');
  await expect(navegacion).toContainText('Inventario');
  await expect(navegacion).not.toContainText('Mis préstamos');
  await page.goto('/prestamos');
  await expect(page.getByLabel('Usuario habilitado')).toBeVisible();
});

test('el estudiante reserva y el administrador convierte la reserva en préstamo', async ({ page }) => {
  await ingresar(page, 'jesus.perez@escuela.edu', 'PERSONAL');
  await page.goto('/reservas');
  await page.getByLabel('Buscar recurso').fill('clean code');
  const selectorRecurso = page.getByLabel('Recurso a reservar');
  const opcion = selectorRecurso.locator('option').filter({ hasText: 'LIB-CLEAN' });
  await expect(opcion).toHaveCount(1);
  await selectorRecurso.selectOption((await opcion.getAttribute('value'))!);
  await page.getByLabel('Modalidad').selectOption({ label: 'Externa (a domicilio)' });
  await expect(page.getByLabel('Desde')).toHaveValue('2026-10-20');
  await expect(page.getByLabel('Hasta')).toHaveValue('2026-10-27');
  await page.getByRole('button', { name: 'Solicitar reserva' }).click();
  await expect(page.locator('#mensaje')).toContainText('Solicitud registrada');
  const propia = page.locator('#lista > li.prestamo').filter({ hasText: 'LIB-CLEAN' });
  await expect(propia).toContainText('Pendiente');

  // La aprobación y la conversión en préstamo viven en el espacio de Inventario.
  await ingresar(page, 'admin@escuela.edu', 'INVENTARIO');
  await page.goto('/reservas');
  const gestion = page.locator('#lista > li.prestamo').filter({ hasText: 'LIB-CLEAN' });
  await gestion.getByRole('button', { name: 'Confirmar' }).click();
  await expect(gestion).toContainText('Confirmada');
  // Antes del día de inicio no se ofrece la entrega, solo se indica la fecha.
  await expect(gestion.getByRole('button', { name: 'Entregar' })).toHaveCount(0);
  await expect(gestion).toContainText('Entrega el');
  await page.request.post('/api/pruebas/avanzar-dia');
  await page.reload();
  const confirmada = page.locator('#lista > li.prestamo').filter({ hasText: 'LIB-CLEAN' });
  await confirmada.getByRole('button', { name: 'Entregar' }).click();
  await expect(page.locator('#mensaje')).toContainText('Reserva convertida en préstamo');
  await page.getByLabel('Mostrar').selectOption('HISTORIAL');
  await expect(page.locator('#lista > li.prestamo').filter({ hasText: 'LIB-CLEAN' }))
    .toContainText('Entregada · préstamo creado');
});

test('el administrador configura una política y gestiona una sanción', async ({ page }) => {
  // La configuración de políticas pertenece a Administración.
  await ingresar(page, 'admin@escuela.edu', 'ADMINISTRACION');
  await page.goto('/admin/configuracion');
  const factor = page.getByLabel('Sanción por atraso de Estudiante');
  await factor.fill('2');
  await page.getByRole('button', {
    name: 'Guardar reglas de Estudiante',
  }).click();
  await expect(page.locator('#mensaje')).toContainText('actualizada');
  // Se restaura el valor inicial para que la demostración siga siendo repetible.
  await factor.fill('1');
  await page.getByRole('button', {
    name: 'Guardar reglas de Estudiante',
  }).click();

  // La sanción manual parte de un recurso devuelto dañado: se prepara por API.
  const codigo = await recursoDevueltoDanado(page);

  // El registro operativo de una sanción vive en Inventario.
  await seleccionarEspacio(page, 'INVENTARIO');
  await page.goto('/sanciones');
  await page.getByLabel('Usuario').selectOption({
    label: 'Jesus Gustavo Perez Villasante (jesus.perez@escuela.edu)',
  });
  const recurso = page.getByLabel('Recurso dañado o perdido');
  const opcion = recurso.locator('option', { hasText: `${codigo} · ` });
  await recurso.selectOption((await opcion.getAttribute('value'))!);
  await expect(page.locator('#resumen-recurso')).toContainText('Sanción por daño');
  await expect(page.getByLabel('Motivo')).toHaveValue('Daño de prueba E2E');
  await page.getByLabel('Duración (días)').fill('1');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.locator('#mensaje')).toContainText('Sanción registrada');
  const sancion = page.locator('#filas > li').filter({ hasText: 'Daño de prueba E2E' });
  await expect(sancion).toContainText('Activa');

  // El cierre de la sanción pertenece a Administración.
  await seleccionarEspacio(page, 'ADMINISTRACION');
  await page.goto('/sanciones');
  const porCerrar = page.locator('#filas > li').filter({ hasText: 'Daño de prueba E2E' });
  page.once('dialog', (dialogo) => dialogo.accept('Prueba finalizada'));
  await porCerrar.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.locator('#mensaje')).toContainText('Sanción cerrada');
  await expect(porCerrar).toContainText('Cerrada');
});
