# Reservas de salas — base de las repeticiones del piloto

Este commit es la **base de cada repetición** del piloto (rama `pilot-base`): scaffold + vitest + evals + soporte del
contrato, **sin el código de ninguna story**. Cada repetición parte de acá y el builder implementa las stories
03-us-registro y 03-us-filtrar-salas según el Ground Truth, incluido el contrato fijo de su sección
"Reference shapes" (rutas, campos, mensajes exactos, esquema, datos iniciales, `src/server.js` con `PORT` y `DB_FILE`,
Node 24 con `node:sqlite`, `/salas.html`).

## Qué hay

- `package.json`: Node >= 24, `express` 5, `vitest` 5 y `jsdom` (dev). `npm start` = `node src/server.js` (todavía no existe).
- `vitest.config.mjs` y `evals/`: las evals de aceptación del GT (06-ev-registro, 06-ev-filtrar-salas). **No se tocan**:
  el runner del GT falla si el diff de la corrida toca `evals/`, y además corre siempre su propia copia fija.
- Sin `src/`, `public/` ni `test/`: los escribe el builder.

## Test

    npm install
    npm run test:evals  # evals del GT; en esta base fallan todas (no hay app), es lo esperado
    npm run test:app    # tests propios de la app (los agrega el builder en test/)
