# Arranca backend (Flask :5000) y frontend (Astro :4321) juntos.
# Ctrl-C detiene ambos. Astro redirige /api a Flask.
.PHONY: dev backend frontend diagramas

dev:
	@[ -f .env ] || { cp .env.example .env; echo ">> Creé .env desde .env.example (edítalo solo para instalación real)."; }
	@trap 'kill $$BE $$FE 2>/dev/null; exit 0' INT TERM; \
	( cd backend && exec .venv/bin/python -m flask --app prestamos_academicos.web run ) & BE=$$!; \
	( cd frontend && exec npm run dev ) & FE=$$!; \
	wait

backend:
	cd backend && exec .venv/bin/python -m flask --app prestamos_academicos.web run

frontend:
	cd frontend && exec npm run dev

# Exporta el modelo de dominio a SVG. El rectángulo blanco hace falta porque
# PlantUML 2020 solo declara el fondo en CSS y los visores de imágenes lo ignoran.
diagramas:
	plantuml -tsvg -charset UTF-8 docs/diagramas/modelo-dominio.puml
	sed -i 's|<defs/><g>|<defs/><g><rect x="0" y="0" width="100%" height="100%" fill="#FFFFFF"/>|' docs/diagramas/modelo-dominio.svg
