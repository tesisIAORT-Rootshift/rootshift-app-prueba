# Reservas de salas

Registro con mail institucional (`@facultad.example`). Node >= 24, Express, SQLite embebido (`node:sqlite`); sin servicios externos.

## Run

    npm install && npm start

Abre http://localhost:3000. La base queda en `data/app.sqlite` (variable `DB_FILE` para cambiarla, `PORT` para el puerto).

## Test

    npm test

Los tests levantan la API real con una base en memoria.

## API

`POST /api/registro` con `{ "email", "password" }`:

- 201 `{ id, email, role: "estudiante" }`
- 400 mail fuera del dominio exacto `@facultad.example` o contraseña fuera de 8 a 128 caracteres
- 409 mail ya registrado (sin distinguir mayúsculas)
- 429 más de 20 intentos por minuto desde la misma IP

Todas las respuestas de error son `{ error, field, message }` con el mensaje en español; `field` es `email`, `password` o `null` si el error no es de un campo. El rol siempre es estudiante.
