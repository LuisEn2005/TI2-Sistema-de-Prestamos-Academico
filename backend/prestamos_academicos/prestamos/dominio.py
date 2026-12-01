"""Dominio de prestamos: entrega, plazo y devolucion de varios items."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from enum import Enum
from typing import Dict, Iterable, List, Optional, Tuple

from ..compartido import (
    ErrorDominio, ItemId, ModalidadId, PoliticaServicioId, PrestamoId, ReservaId,
    RolUsuario, UsuarioId,
)


class CondicionDevolucion(str, Enum):
    BUEN_ESTADO = "BUEN_ESTADO"
    DANADO = "DANADO"
    PERDIDO = "PERDIDO"


class EstadoPrestamo(str, Enum):
    ACTIVO = "ACTIVO"
    DEVUELTO = "DEVUELTO"
    VENCIDO = "VENCIDO"


@dataclass
class DetallePrestamo:
    id: Optional[int] = None
    itemId: Optional[ItemId] = None
    condicion: Optional[CondicionDevolucion] = None
    observacion: Optional[str] = None


@dataclass
class PrestamoRealizado:
    prestamoId: Optional[PrestamoId] = None
    itemId: Optional[ItemId] = None
    fecha: Optional[datetime] = None


@dataclass
class PrestamoDevuelto:
    prestamoId: Optional[PrestamoId] = None
    itemId: Optional[ItemId] = None
    condicion: Optional[CondicionDevolucion] = None


@dataclass
class PrestamoDevueltoTarde:
    prestamoId: Optional[PrestamoId] = None
    usuarioId: Optional[UsuarioId] = None
    diasAtraso: Optional[int] = None


@dataclass
class Prestamo:
    id: Optional[PrestamoId] = None
    usuarioId: Optional[UsuarioId] = None
    reservaId: Optional[ReservaId] = None
    politicaServicioId: Optional[PoliticaServicioId] = None
    rolSolicitante: Optional[RolUsuario] = None
    modalidadId: Optional[ModalidadId] = None
    modalidadNombre: Optional[str] = None
    diasPlazo: Optional[int] = None
    fechaEntrega: Optional[datetime] = None
    fechaDevolucionEsperada: Optional[date] = None
    fechaDevolucionReal: Optional[datetime] = None
    estado: Optional[EstadoPrestamo] = EstadoPrestamo.ACTIVO
    entregadoPorUsuarioId: Optional[UsuarioId] = None
    recibidoPorUsuarioId: Optional[UsuarioId] = None
    detalles: List[DetallePrestamo] = field(default_factory=list)
    eventos: List[object] = field(default_factory=list, repr=False, compare=False)

    @classmethod
    def entregar(cls, *, usuarioId: UsuarioId, politicaId: PoliticaServicioId,
                 rol: RolUsuario, modalidadId: ModalidadId, modalidadNombre: str,
                 diasPlazo: int,
                 items: Iterable[ItemId], ahora: datetime, hoy: date) -> "Prestamo":
        items = list(items)
        if not items:
            raise ErrorDominio("Un préstamo debe incluir al menos un ítem.")
        if len({item.valor for item in items}) != len(items):
            raise ErrorDominio("Un ítem no puede repetirse dentro del mismo préstamo.")
        prestamo = cls(
            usuarioId=usuarioId,
            politicaServicioId=politicaId,
            rolSolicitante=rol,
            modalidadId=modalidadId,
            modalidadNombre=modalidadNombre,
            diasPlazo=diasPlazo,
            fechaEntrega=ahora,
            detalles=[DetallePrestamo(itemId=item) for item in items],
        )
        prestamo.fechaDevolucionEsperada = prestamo.calcularFechaLimite(hoy, diasPlazo)
        return prestamo

    @staticmethod
    def calcularFechaLimite(hoy: date, dias: int) -> date:
        if dias < 1:
            raise ErrorDominio("La política debe otorgar al menos un día de préstamo.")
        # Un plazo de un día vence al terminar la fecha de entrega. Para plazos
        # mayores se conserva la convención institucional de sumar días calendario.
        return hoy if dias == 1 else hoy + timedelta(days=dias)

    def diasAtraso(self, hoy: date) -> int:
        if self.fechaDevolucionEsperada is None:
            return 0
        return max(0, (hoy - self.fechaDevolucionEsperada).days)

    def aplazarHasta(self, nueva_fecha: date) -> None:
        if not self.fechaDevolucionEsperada or nueva_fecha <= self.fechaDevolucionEsperada:
            return
        self.fechaDevolucionEsperada = nueva_fecha

    def estaVencido(self, hoy: date) -> bool:
        return self.estado == EstadoPrestamo.ACTIVO and self.diasAtraso(hoy) > 0

    def registrarDevolucion(self, condiciones: Dict[int, CondicionDevolucion], *,
                            hoy: date, fecha: Optional[datetime] = None,
                            observaciones: Optional[Dict[int, str]] = None) -> None:
        if self.estado == EstadoPrestamo.DEVUELTO:
            raise ErrorDominio("El préstamo ya fue devuelto.")
        esperados = {detalle.itemId.valor for detalle in self.detalles}
        if set(condiciones) != esperados:
            raise ErrorDominio(
                "Debe indicar la condición de cada ítem del préstamo, sin omitir ni añadir otros."
            )
        observaciones = observaciones or {}
        for detalle in self.detalles:
            detalle.condicion = CondicionDevolucion(condiciones[detalle.itemId.valor])
            detalle.observacion = observaciones.get(detalle.itemId.valor)
        atraso = self.diasAtraso(hoy)
        self.fechaDevolucionReal = fecha or datetime.now(timezone.utc)
        self.estado = EstadoPrestamo.DEVUELTO
        for detalle in self.detalles:
            self.eventos.append(PrestamoDevuelto(
                prestamoId=self.id,
                itemId=detalle.itemId,
                condicion=detalle.condicion,
            ))
        if atraso > 0:
            self.eventos.append(PrestamoDevueltoTarde(
                prestamoId=self.id,
                usuarioId=self.usuarioId,
                diasAtraso=atraso,
            ))

class IPrestamoRepository(ABC):
    @abstractmethod
    def save(self, prestamo: Prestamo) -> Prestamo: ...

    @abstractmethod
    def devoluciones_con_incidencia(self, usuario_id: int) -> list: ...

    @abstractmethod
    def find_by_id(self, prestamo_id: int) -> Optional[Prestamo]: ...

    @abstractmethod
    def find_by_reserva_id(self, reserva_id: int) -> Optional[Prestamo]: ...

    @abstractmethod
    def find_activos(self) -> List[Prestamo]: ...

    @abstractmethod
    def find_en_curso_cerca_de(self, fecha: date) -> List[Prestamo]:
        """Préstamos (devueltos o no) entregados hasta `fecha` y sin devolver antes de ella;
        con un día de margen para que el llamador filtre en hora local."""

    @abstractmethod
    def buscar(self, *, usuario_id: Optional[int] = None,
               estado: Optional[str] = None, hoy: Optional[date] = None,
               pagina: int = 1, limite: int = 20) -> Tuple[List[Prestamo], int]: ...

    @abstractmethod
    def contar_items_activos(self, usuario_id: int) -> int: ...

    @abstractmethod
    def ultima_devolucion_item(self, item_id: int): ...

    @abstractmethod
    def registrar_aplazamiento(self, prestamo_id: int, cierre_id: Optional[int],
                               fecha_anterior: date, fecha_nueva: date,
                               aplicado_en: datetime): ...

    @abstractmethod
    def listar_aplazamientos(self, prestamo_id: int): ...
