# Reservas de salas

Registro con mail institucional (`@facultad.example`). Node >= 24, Express, SQLite embebido (`node:sqlite`); sin servicios externos.

## Run

    npm install && npm start

Abre http://localhost:3000. La base queda en `data/app.sqlite` (variable `DB_FILE` para cambiarla, `PORT` para el puerto).

## Test

    npm test            # todo con vitest: tests de la app + evals
    npm run test:app    # solo test/ (tests de la app; API real con base en memoria)
    npm run test:evals  # solo evals/ (evals de aceptación del Ground Truth, 06-eval-suite)

Las evals (`evals/*.eval.test.js`) son una copia byte a byte de las del Ground Truth (06-eval-suite) y **no se editan
acá**: el runner del GT (`run-eval.mjs`, el `exec` de cada eval) falla si una corrida toca `evals/` y siempre ejecuta su
propia copia fija. Contrato de la API, datos iniciales y textos exactos: "Reference shapes" de cada story en el GT.
Son caja negra: levantan `node src/server.js` en un puerto libre con una base
SQLite temporal y le hablan por HTTP. Cada prueba lleva el id del criterio que verifica (`REG-01`, `FIL-03`, …).

## API

`POST /api/registro` con `{ "email", "password" }`:

- 201 `{ id, email, role: "estudiante" }`
- 400 mail fuera del dominio exacto `@facultad.example` o contraseña fuera de 8 a 128 caracteres
- 409 mail ya registrado (sin distinguir mayúsculas)
- 429 más de 20 intentos por minuto desde la misma IP

El mail se valida así: parte local de 1 a 64 caracteres, solo letras ASCII, números y `. _ % + -` (se rechazan acentos y otros símbolos a propósito), seguida de `@facultad.example`.

**Limitador y proxies.**

El límite (20 intentos por minuto) se cuenta por `req.ip`, en memoria y por proceso (no se comparte entre instancias ni sobrevive a reinicios). `trust proxy` no está configurado: detrás de un proxy inverso todos los pedidos aparecerían con la IP del proxy, así que configurá `trust proxy` con la cantidad exacta de saltos (por ejemplo `app.set('trust proxy', 1)`) y nunca con `true`, que deja falsificar la IP con `X-Forwarded-For`.

Todas las respuestas de error son `{ error, field, message }` con el mensaje en español; `field` es `email`, `password` o `null` si el error no es de un campo. El rol siempre es estudiante.
