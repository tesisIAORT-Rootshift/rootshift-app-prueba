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
- 400 mail fuera del dominio exacto `@facultad.example` o contraseña de menos de 8 caracteres
- 409 mail ya registrado (sin distinguir mayúsculas)

Todas las respuestas de error son `{ error, message }` con el mensaje en español. El rol siempre es estudiante.
