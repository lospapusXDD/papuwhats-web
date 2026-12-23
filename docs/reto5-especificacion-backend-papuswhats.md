# Reto 5 (ideas con Grok, 1–10) — Backend de PapusWhats

Escrita el 2026-12-23 por el lado web. Lo hace la sesión de la PC en `papusbank-api`.
Mismas reglas comunes de los retos 2, 3 y 4: copia (`pg_dump`) antes, **solo añadir**, sin leer ni mostrar `.env` ni claves, sin tocar cuentas reales ni PPC, cuentas de prueba `zzpt_` borradas al final, ninguna prueba manda avisos reales al grupo de WhatsApp.

Casi todo es solo web. Lo que la web hace sola: respuestas rápidas (`/atajo`), leer en voz alta, tema oscuro de noche, encuestas anónimas (`p4: {t:"anon"}`), saltar a una fecha, listas de difusión (manda un DM normal a cada uno, con `p4: {t:"bc"}`), mensaje importante (`p4: {t:"imp"}`; las confirmaciones son `kind:"vote"` con `targetId` y `p4: {t:"ack"}`), recordatorio para todos (tarjeta `p4: {t:"rem",at,text}` + mensaje programado con `p4: {t:"rem",at,text,go:true}`) y el aviso de conexión. Todo se guarda en `me/state` con la key nueva **`app5`** (la ruta del reto 4 B10, sin cambios).

## P1. Avisos push de grupos en «solo menciones» (necesario)
Hoy la web ya calla el sonido y el aviso en la página abierta. Falta el push con la app cerrada.
- Al mandar el push de un mensaje de grupo a un miembro X: leer la fila `me/state` de X con key `app5`. Si `value.mentionsOnly` (array de strings `"g:<id>"`) incluye `"g:<este grupo>"`, **solo mandar el push si el mensaje menciona a X**.
- Texto a revisar: si `msg` es JSON con `body` string, usar `body`; si no, `msg` tal cual.
- Menciona a X si tiene `@<nick de X>` o `@todos`, sin importar mayúsculas, y lo que sigue al nick no es letra, número ni `_` (así `@Saidx` no cuenta para `Said`, y `said@correo.com` tampoco).
- Las llamadas y los DMs no cambian. Si la fila no existe o no es JSON válido, el push sale como hoy.

## P2. Programados con JSON (solo comprobar)
El recordatorio para todos usa `POST /papuwhats/scheduled` con un `msg` que es JSON, de unos 200–500 caracteres. Comprobar que se guarda tal cual, que cuando sale llega con push a todos los miembros (o al otro en un DM) y que el largo máximo es al menos 1000 caracteres. Si el límite es menor, subirlo a 2000.

## P3. `/api/health` con CORS (opcional)
El aviso de conexión prueba `GET /api/health` desde `https://lospapusxdd.github.io`. Si esa ruta no manda las cabeceras CORS de las demás, la web lo confirma con `GET /papuwhats/me/state`, así que funciona igual; con CORS en `/api/health` solo es más liviano.

## P4. Push de «mensaje importante» (opcional)
Si el mensaje trae `p4.t === "imp"`, poner el título del push como `❗ Importante · <quien o grupo>`.

## Pruebas mínimas
Grupo de prueba con `zzpt_a` y `zzpt_b`; `zzpt_b` guarda `app5 = {mentionsOnly:["g:<id>"]}`. Mensaje sin mención → sin push a `zzpt_b`. `@zzpt_b hola` → push. `@todos` → push. `@zzpt_bx` → sin push. Programado JSON de 500 caracteres sale completo. Borrar las cuentas `zzpt_` y el grupo al final.
