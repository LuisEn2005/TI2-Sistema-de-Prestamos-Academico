# Sistema de Préstamos — Escuela de Computación
## Análisis de Requisitos y Modelo de Dominio

**Curso:** Trabajo Interdisciplinar
**Stack tecnológico:** Python · Flask · SQLAlchemy (ORM) · PostgreSQL · Astro (frontend)

---

## 1. Introducción y alcance

El Sistema de Préstamos gestiona el préstamo de recursos (equipos, libros, materiales y mobiliario) de la escuela de computación a usuarios autorizados (estudiantes matriculados y personal perteneciente a la escuela: docentes y administrativos). Cubre todo el ciclo: catalogar el inventario, reservar, prestar, devolver, sancionar por incumplimiento y consultar historial.

**Supuestos declarados** (ajustar si el docente indica otra cosa):
- "Modalidades" = tipos de préstamo según lugar de uso (**In situ / Sala** vs. **Externo / Domicilio**), cada uno con reglas propias de plazo y elegibilidad.
- Las sanciones por retraso se generan automáticamente al devolver fuera de plazo, con una duración configurable por perfil (días de sanción por día de atraso); las de daño o pérdida las registra el gestor. Mientras estén activas bloquean nuevos préstamos y reservas.
- Puede haber recursos de distinto tipo (libro, equipo, material, mobiliario) modelados bajo un inventario común con atributos específicos por tipo.
- Un usuario puede tener varios roles a la vez (ej. estudiante que además es gestor de inventario) — se modela como perfiles, no como subtipo excluyente.

---

## 2. Actores del sistema

| Actor | Descripción |
|---|---|
| **Estudiante matriculado** | Usuario con matrícula vigente en la escuela; puede reservar y solicitar préstamos según su política de perfil. |
| **Docente / Personal de la escuela** | Usuario perteneciente a planta docente/administrativa; suele tener políticas más flexibles (más ítems, más días). |
| **Gestor de inventario** | Administra el catálogo, registra altas/bajas de ítems, confirma o rechaza reservas, entrega y recibe préstamos y registra sanciones por daño o pérdida. |
| **Administrador del sistema** | Configura las políticas del servicio (cupo, plazos, tipos permitidos y días de sanción por día de atraso), activa o desactiva modalidades, registra cierres institucionales, levanta sanciones y gestiona usuarios y roles. |
| **Sistema (automático)** | Genera la sanción por retraso al registrar una devolución tardía, actualiza estados de inventario/reserva, expira reservas no atendidas, cierra sanciones cumplidas y reprograma fechas afectadas por cierres. No envía notificaciones. |

---

## 3. Requisitos funcionales (RF)

**Gestión de usuarios**
- RF01: Registrar usuarios con datos personales, rol (estudiante/docente/administrativo) y estado de matrícula/vinculación.
- RF02: Verificar que el usuario esté habilitado (matrícula vigente, sin sanciones activas) antes de autorizar un préstamo o reserva.
- RF03: Asociar a cada usuario una política de servicio según su perfil (límite de ítems, días de préstamo, tipos de recurso permitidos).

**Gestión de inventario**
- RF04: Registrar ítems del inventario (libros, equipos, materiales) con atributos comunes (código, nombre, categoría, estado) y atributos específicos por tipo (ISBN/autor para libros; número de serie/marca-modelo para equipos).
- RF05: Actualizar el estado físico de un ítem (disponible, prestado, en mantenimiento, dado de baja o extraviado) y calcular el estado reservado para cada fecha.
- RF06: Consultar disponibilidad de ítems por tipo, categoría o palabra clave y mediante un calendario público.

**Reservas**
- RF07: Permitir que un usuario habilitado solicite un ítem para un rango futuro; el gestor elige manualmente entre solicitudes incompatibles.
- RF08: Retirar una solicitud pendiente, rechazarla, cancelar una reserva confirmada o expirar automáticamente una reserva no recogida al terminar el día inicial.
- RF09: Convertir una reserva confirmada en préstamo al momento de la entrega.

**Préstamos**
- RF10: Registrar un préstamo indicando usuario, ítem(es), modalidad (in situ / externo), fecha de entrega y fecha de devolución esperada (calculada según política).
- RF11: Registrar la devolución de un préstamo, actualizando el estado del ítem y verificando condición (daño, pérdida).
- RF12: **Descartado por decisión del equipo:** no se renuevan préstamos. Para continuar usando un recurso debe finalizar el préstamo y gestionarse una nueva reserva, respetando disponibilidad, cupo y prioridad.
- RF13: Bloquear nuevos préstamos a usuarios con sanciones activas o que excedan su límite de ítems simultáneos.

**Sanciones**
- RF14: Generar sanción automática cuando un préstamo se devuelve fuera de plazo, calculando su duración según reglas configurables (p. ej. días de sanción por día de atraso).
- RF15: Permitir registrar sanciones manuales (por daño o pérdida de un ítem) con motivo y duración/monto definidos por un administrador.
- RF16: Levantar (cerrar) una sanción al cumplirse su plazo o al resolverse (p. ej. pago o reposición del ítem).

**Historial y políticas**
- RF17: Mantener historial completo de préstamos, reservas y sanciones por usuario y por ítem, consultable por fecha o estado.
- RF18: Configurar políticas del servicio (límites por rol, duración de préstamo por modalidad, reglas de sanción) desde un módulo administrativo, sin requerir cambios de código.

---

## 4. Requisitos no funcionales (RNF)

- RNF01: Persistencia en PostgreSQL con integridad referencial garantizada por el ORM (SQLAlchemy) y restricciones a nivel de base de datos.
- RNF02: La API (Flask) debe exponer endpoints RESTful consumidos por el frontend en Astro, con separación clara backend/frontend.
- RNF03: Trazabilidad: cada cambio de estado relevante (préstamo, sanción, ítem) debe quedar registrado con fecha/hora y usuario responsable (auditoría mínima).
- RNF04: Disponibilidad de consulta de catálogo sin necesidad de autenticación; operaciones de préstamo/reserva sí requieren autenticación.
- RNF05: Tiempos de respuesta aceptables para consultas de catálogo (uso típico de laboratorio/biblioteca universitaria, no alta concurrencia masiva).
- RNF06: Extensibilidad: agregar un nuevo tipo de recurso (p. ej. visores de realidad virtual) no debe requerir rediseñar el modelo de inventario.

---

## 5. Reglas del negocio

Reglas vigentes según la implementación actual. RN1–RN10 conservan su número
original porque el código y los sprints las citan; RN11 en adelante formalizan
reglas que hoy aplica el backend.

### 5.1 Transversales

| ID | Regla |
|---|---|
| RN10 | La fecha de negocio (plazos, atrasos, vencimientos) se calcula en `America/Lima`; los instantes de auditoría se guardan en UTC y se muestran en la zona institucional. |
| RN11 | Toda operación que cambia estado se confirma en una sola transacción: si una regla falla, no se guarda nada. |
| RN12 | Una tarea diaria (00:01, Lima) expira reservas no atendidas y cierra sanciones cumplidas; también se ejecuta al arrancar el servicio y antes de las operaciones que dependen de ello. |

### 5.2 Usuarios, perfiles y acceso

| ID | Regla |
|---|---|
| RN13 | Un usuario tiene al menos un perfil y como máximo uno de cada tipo: Estudiante, Docente, Administrativo, Gestor de inventario, Administrador del sistema. Sus roles se deducen de los perfiles que posee. |
| RN14 | Solo Estudiante, Docente y Administrativo son **perfiles prestatarios**. El gestor y el administrador no reciben préstamos con esos perfiles. |
| RN15 | El correo es único y se guarda en minúsculas; los códigos de estudiante y de empleado son únicos. La contraseña tiene al menos 8 caracteres; un usuario sin contraseña no puede iniciar sesión. |
| RN1 | Un usuario está **habilitado** para reservar o recibir un préstamo solo si: está activo, tiene un perfil prestatario con matrícula/vinculación vigente y no tiene sanciones activas. |
| RN16 | Si el usuario tiene varios perfiles prestatarios debe indicar con cuál opera; ese perfil debe tener vinculación vigente y determina la política aplicada. |
| RN17 | Debe existir siempre al menos un administrador activo. Nadie puede desactivarse a sí mismo ni quitarse su propio rol de administrador. |
| RN18 | Desactivar un usuario o cambiar su contraseña invalida todas sus sesiones abiertas. |
| RN19 | Los permisos de un usuario son los de sus roles **intersectados** con los del espacio de trabajo activo: Personal (prestatarios), Inventario (gestor o administrador) y Administración (solo administrador). |

### 5.3 Inventario

| ID | Regla |
|---|---|
| RN20 | Cada recurso pertenece a un tipo registrado (Libro, Equipo, Mobiliario, Material) con atributos propios obligatorios u opcionales; el tipo no cambia después del registro. Un tipo nuevo no modifica el esquema. |
| RN21 | El código del recurso es único y se guarda en mayúsculas. Todo recurso nuevo inicia `DISPONIBLE`. |
| RN22 | Transiciones permitidas: `DISPONIBLE → PRESTADO / EN_MANTENIMIENTO / DADO_DE_BAJA / EXTRAVIADO`; `PRESTADO → DISPONIBLE / EN_MANTENIMIENTO / EXTRAVIADO / DADO_DE_BAJA`; `EN_MANTENIMIENTO → DISPONIBLE / DADO_DE_BAJA / EXTRAVIADO`; `EXTRAVIADO → DISPONIBLE / DADO_DE_BAJA`. `DADO_DE_BAJA` es final. |
| RN23 | `PRESTADO` solo lo asignan y retiran la entrega y la devolución; el gestor no puede cambiar manualmente el estado de un recurso prestado. |
| RN24 | Un recurso con reservas activas no puede marcarse como no disponible hasta resolverlas. |
| RN3 | Un recurso está en un solo préstamo activo a la vez. Las reservas futuras no cambian su estado físico; solo se reflejan en el calendario (`DISPONIBLE`, `RESERVADO`, `NO_DISPONIBLE`). |

### 5.4 Configuración del servicio

| ID | Regla |
|---|---|
| RN25 | Existe una **política por perfil prestatario** (PoliticaRol) con el cupo máximo (1–50) y los días de sanción por día de atraso (1–30). |
| RN26 | Existe una **política de servicio** por cada combinación perfil–modalidad, con el plazo en días (1–365) y los tipos de recurso permitidos. |
| RN27 | Las modalidades son *In situ (en sala)* y *Externa (a domicilio)*. In situ siempre termina el mismo día y su plazo no es editable. Una modalidad desactivada no admite nuevas reservas ni préstamos. |
| RN7 | Préstamos activos (ítems) y reservas activas (pendientes y confirmadas) comparten el cupo máximo del perfil. |

### 5.5 Calendario laboral

| ID | Regla |
|---|---|
| RN8 | No se entregan ni reciben recursos los sábados, domingos o durante un cierre institucional activo. Inicio y fin de una reserva también deben ser laborables. |
| RN28 | Un cierre (Feriado, Huelga, Otro) no puede comenzar en el pasado ni superponerse con otro cierre activo. |
| RN9 | Al registrar o activar un cierre, los préstamos que vencían en él pasan al siguiente día laborable (queda un *aplazamiento*) y las reservas activas afectadas se reprograman (queda un evento `REPROGRAMADA`), sin generar atraso. |

### 5.6 Reservas

| ID | Regla |
|---|---|
| RN29 | Solo un usuario habilitado (RN1) reserva, sobre un recurso `DISPONIBLE` o `PRESTADO`, con un tipo permitido por su política. |
| RN30 | La reserva empieza desde el siguiente día laborable y como máximo 90 días después de hoy. In situ: inicio = fin. Externa: entre 1 y el plazo de la política. |
| RN31 | El mismo usuario no puede tener dos solicitudes activas superpuestas del mismo recurso. |
| RN32 | No se acepta una solicitud si el rango choca con una reserva confirmada o un préstamo activo; el sistema propone el primer rango libre. Varias solicitudes **pendientes** de distintos usuarios sí pueden competir por el mismo rango. |
| RN33 | El gestor confirma una pendiente (puede acortar el fin, no ampliarlo) solo si el rango sigue libre y el cupo lo permite; al confirmar, las pendientes superpuestas se rechazan automáticamente. |
| RN34 | Pendiente: el titular la **retira** o el gestor la **rechaza** con motivo. Confirmada: el titular o el gestor la **cancela** (el gestor indica motivo). |
| RN4 | Una reserva pendiente o confirmada que no se atiende expira al terminar su fecha de inicio. |
| RN35 | Una reserva confirmada se convierte en préstamo solo en su fecha de inicio, con la misma modalidad, pudiendo acortar el fin; el usuario debe seguir habilitado. |
| RN36 | Cada cambio de una reserva deja un evento inmutable con actor (usuario o sistema), motivo y fechas anteriores/nuevas. |

### 5.7 Préstamos y devoluciones

| ID | Regla |
|---|---|
| RN2 | La fecha límite sale de la política del perfil y la modalidad: 1 día vence el mismo día; N días vence hoy + N, y si cae en día no laborable pasa al siguiente laborable. El gestor puede fijar una fecha anterior. |
| RN37 | Un préstamo incluye uno o más recursos distintos (máx. 50), todos `DISPONIBLE`, de tipos permitidos y sin exceder el cupo (RN7). |
| RN38 | No se presta directamente un recurso con solicitudes pendientes o reservas confirmadas dentro del rango del préstamo. |
| RN5 | No existe renovación. Un recurso devuelto vuelve a prestarse desde el siguiente día laborable, no el mismo día. |
| RN39 | La devolución es total: se indica la condición de cada recurso. Buen estado → `DISPONIBLE`; Dañado → `EN_MANTENIMIENTO`; Perdido → `EXTRAVIADO`. |
| RN40 | Si un recurso vuelve dañado o perdido, sus reservas futuras se cancelan (confirmadas) o rechazan (pendientes). Si vuelve tarde y bien, las reservas confirmadas siguientes se reprograman. |
| RN41 | Quedan registrados quién entregó y quién recibió el préstamo. |

### 5.8 Sanciones

| ID | Regla |
|---|---|
| RN6 | Toda sanción tiene origen (`RETRASO`, `DANO`, `PERDIDA`) y estado (`ACTIVA`, `CERRADA`). |
| RN42 | Una devolución con atraso genera automáticamente una sanción `RETRASO` de *días de atraso × factor del perfil* días. |
| RN43 | Una sanción manual (gestor) solo se registra sobre un recurso que el usuario devolvió `DANADO` o `PERDIDO`; el origen se deduce de esa condición. Requiere motivo y duración (1–365 días) y/o monto en PEN (0.01–99 999 999.99). Un recurso admite una sola sanción. |
| RN44 | Una sanción nueva empieza cuando termina la última activa del usuario, de modo que no se superponen. Las sanciones solo con monto no tienen fin: duran hasta cerrarse. |
| RN45 | Una sanción se cierra automáticamente al vencer su fecha fin, o manualmente por el administrador indicando la resolución (pago, reposición, etc.). Solo una sanción activa puede cerrarse. |

### 5.9 Historial y reportes

| ID | Regla |
|---|---|
| RN46 | El historial unifica préstamos, reservas y sanciones; cada usuario ve y exporta a PDF solo lo suyo; el personal ve el historial global y exporta reportes de cualquier usuario o recurso. |

---

## 6. Modelo de dominio

### 6.1 Conceptos principales

| Concepto | Responsabilidad |
|---|---|
| **Usuario** | Identidad única; decide si está habilitado (RN1). |
| **Perfiles** (5 tipos) | Rol del usuario con sus datos y vigencia (matrícula/vinculación); 0..1 de cada tipo y al menos uno. |
| **Item** (Libro, Equipo, Mobiliario, Material) | Recurso prestable con estado físico y ciclo de vida. |
| **TipoRecurso** | Catálogo de tipos; permite agregar tipos sin cambiar el modelo. |
| **Modalidad** | In situ o Externa; puede desactivarse. |
| **PoliticaRol** | Cupo compartido y factor de sanción de un perfil prestatario. |
| **PoliticaServicio** | Plazo y tipos permitidos para un par perfil–modalidad. |
| **Reserva** / **EventoReserva** | Solicitud por rango de un recurso y su historial inmutable. |
| **Prestamo** / **DetallePrestamo** | Entrega de uno o más recursos y la condición de cada uno al volver. |
| **AplazamientoPrestamo** | Registro de una fecha límite movida por un cierre. |
| **DiaNoLaborable** | Cierre institucional (feriado, huelga, otro). |
| **Sancion** | Bloqueo por retraso, daño o pérdida, con duración y/o monto. |

### 6.2 Diagrama de clases conceptual

```mermaid
classDiagram
direction LR

class Usuario {
  nombre: String
  correo: String
  activo: Boolean
  /roles: RolUsuario [1..5]
  /habilitado: Boolean
}
class PerfilEstudiante {
  codigoEstudiante: String
  matriculaVigente: Boolean
}
class PerfilDocente {
  codigoEmpleado: String
  tipoContrato: String
  vinculacionVigente: Boolean
}
class PerfilAdministrativo {
  codigoEmpleado: String
  cargoAdministrativo: String
  vinculacionVigente: Boolean
}
class PerfilGestorInventario {
  codigoEmpleado: String
  areaResponsable: String
  fechaAsignacion: Date
}
class PerfilAdministradorSistema {
  codigoEmpleado: String
  fechaAsignacion: Date
}

Usuario *-- "0..1" PerfilEstudiante : tiene
Usuario *-- "0..1" PerfilDocente : tiene
Usuario *-- "0..1" PerfilAdministrativo : tiene
Usuario *-- "0..1" PerfilGestorInventario : tiene
Usuario *-- "0..1" PerfilAdministradorSistema : tiene

class Item {
  <<abstract>>
  codigo: String
  nombre: String
  categoria: String
  estado: EstadoItem
}
class Libro {
  isbn: String
  autor: String
  editorial: String
}
class Equipo {
  numeroSerie: String
  marcaModelo: String
}
class Mobiliario {
  tipoMobiliario: String
  ubicacionHabitual: String
}
class Material {
  tipoMaterial: String
  unidadMedida: String
}
class TipoRecurso {
  codigo: String
  nombre: String
}

Item <|-- Libro
Item <|-- Equipo
Item <|-- Mobiliario
Item <|-- Material
Item "0..*" --> "1" TipoRecurso : es de tipo

class Modalidad {
  nombre: String
  activo: Boolean
}
class PoliticaRol {
  rol: RolUsuario
  maxItemsSimultaneos: int
  diasSancionPorDiaAtraso: int
}
class PoliticaServicio {
  diasPrestamo: int
}

PoliticaRol "1" --> "1..*" PoliticaServicio : se detalla en
PoliticaServicio "0..*" --> "1" Modalidad : bajo
PoliticaServicio "0..*" -- "0..*" TipoRecurso : permite

class Reserva {
  fechaSolicitud: DateTime
  fechaInicio: Date
  fechaFin: Date
  rolSolicitante: RolUsuario
  estado: EstadoReserva
  motivoResolucion: String
}
class EventoReserva {
  tipo: TipoEventoReserva
  actor: USUARIO o SISTEMA
  motivo: String
  creadoEn: DateTime
}

Usuario "1" --> "0..*" Reserva : solicita
Reserva "0..*" --> "1" Item : sobre
Reserva "0..*" --> "1" Modalidad : bajo
Reserva "1" *-- "1..*" EventoReserva : historial

class Prestamo {
  fechaEntrega: DateTime
  fechaDevolucionEsperada: Date
  fechaDevolucionReal: DateTime
  diasPlazo: int
  /rolSolicitante: RolUsuario
  /estado: EstadoPrestamo
}
class DetallePrestamo {
  condicion: CondicionDevolucion
  observacion: String
}
class AplazamientoPrestamo {
  fechaAnterior: Date
  fechaNueva: Date
  aplicadoEn: DateTime
}

Usuario "1" --> "0..*" Prestamo : recibe
Reserva "0..1" -- "0..1" Prestamo : se convierte en
Prestamo "0..*" --> "1" PoliticaServicio : aplica
Prestamo "1" *-- "1..50" DetallePrestamo : contiene
DetallePrestamo "0..*" --> "1" Item : presta
Prestamo "1" *-- "0..*" AplazamientoPrestamo : registra

class DiaNoLaborable {
  fechaInicio: Date
  fechaFin: Date
  tipo: TipoCierre
  motivo: String
  activo: Boolean
}
class Sancion {
  origen: OrigenSancion
  motivo: String
  monto: Monto
  fechaInicio: Date
  fechaFin: Date
  estado: EstadoSancion
  resolucion: String
}

AplazamientoPrestamo "0..*" --> "0..1" DiaNoLaborable : causado por
Usuario "1" --> "0..*" Sancion : recibe
Sancion "0..*" --> "1" Prestamo : originada en
Sancion "0..1" --> "0..1" DetallePrestamo : por daño o pérdida de

note for Usuario "RN1: habilitado = activo, perfil prestatario vigente y sin sanción activa"
note for PoliticaRol "RN7: ítems prestados + reservas activas ≤ maxItemsSimultaneos"
note for PoliticaServicio "RN26: única por perfil y modalidad. In situ = mismo día"
note for DetallePrestamo "RN3: un ítem en un solo préstamo activo"
note for Reserva "RN30: desde el siguiente día laborable, hasta 90 días. RN4: expira al terminar su inicio"
note for Sancion "RN42-RN44: atraso x factor, o manual por daño/pérdida; encadenadas"
note for DiaNoLaborable "RN8-RN9: sin entregas ni devoluciones; los vencimientos se aplazan"
```

Asociaciones del personal, omitidas del diagrama para mantenerlo legible (todas
`Usuario 0..1 — 0..*`): confirma `Reserva`, entrega y recibe `Prestamo`, crea y
cierra `Sancion`, registra `DiaNoLaborable`, actúa en `EventoReserva`.

### 6.3 Ciclos de vida

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PENDIENTE : solicitar
    PENDIENTE --> CONFIRMADA : gestor confirma
    PENDIENTE --> RECHAZADA : gestor rechaza / otra confirmada / recurso dañado
    PENDIENTE --> RETIRADA : titular retira
    PENDIENTE --> EXPIRADA : termina el día de inicio
    CONFIRMADA --> CONVERTIDA : entrega (préstamo)
    CONFIRMADA --> CANCELADA : titular o gestor / recurso dañado
    CONFIRMADA --> EXPIRADA : termina el día de inicio
    RECHAZADA --> [*]
    RETIRADA --> [*]
    EXPIRADA --> [*]
    CONVERTIDA --> [*]
    CANCELADA --> [*]
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> DISPONIBLE
    DISPONIBLE --> PRESTADO : entrega
    PRESTADO --> DISPONIBLE : devuelto bien
    PRESTADO --> EN_MANTENIMIENTO : devuelto dañado
    PRESTADO --> EXTRAVIADO : devuelto perdido
    DISPONIBLE --> EN_MANTENIMIENTO
    EN_MANTENIMIENTO --> DISPONIBLE
    EXTRAVIADO --> DISPONIBLE : recuperado
    DISPONIBLE --> EXTRAVIADO
    EN_MANTENIMIENTO --> EXTRAVIADO
    DISPONIBLE --> DADO_DE_BAJA
    EN_MANTENIMIENTO --> DADO_DE_BAJA
    EXTRAVIADO --> DADO_DE_BAJA
    DADO_DE_BAJA --> [*]
```

### 6.4 Notas sobre el modelo

- **Perfiles en vez de un atributo `rol`**: un usuario puede ser, por ejemplo,
  estudiante y gestor a la vez; cada perfil guarda su propia vigencia.
- **Item como jerarquía**: el dominio conserva las subclases; la persistencia usa
  una tabla común con atributos específicos en JSON (RNF06).
- **Dos niveles de política**: `PoliticaRol` (cupo, factor de sanción) es común a
  todas las modalidades de un perfil; `PoliticaServicio` (plazo, tipos) depende
  del par perfil–modalidad. La relación con `TipoRecurso` es N:N.
- **Atributos derivados** (`/`): el estado del préstamo (activo, vencido, devuelto)
  se calcula a partir de sus fechas; `habilitado` se calcula a partir de perfiles y
  sanciones.
- **Sanción ligada al recurso**: las sanciones nuevas siempre nacen de un
  préstamo; las de daño o pérdida apuntan además al detalle concreto. Algunas
  sanciones anteriores a esta regla pueden carecer de préstamo.
- **Modalidad obligatoria en la reserva**: toda reserva se solicita bajo una
  modalidad, que fija su política, plazo y validaciones (RN30, RN8).
- **El historial unificado** no es un concepto persistido: se arma al vuelo desde
  préstamos, reservas y sanciones.

---

## 7. Estado de implementación

Los Sprints 1–6 están terminados. La migración `0014` añadió rangos, calendario y
cierres institucionales; `0015` separa las políticas por rol, elimina la
renovación, agrega retiro de solicitudes y persiste los eventos de reserva y los
aplazamientos. RF17 se cierra con un historial unificado (`GET /api/historial`) que
agrega préstamos, reservas y sanciones sin una tabla nueva. El detalle de
aceptación se mantiene en el [plan de sprints](sprints/plan.md).
