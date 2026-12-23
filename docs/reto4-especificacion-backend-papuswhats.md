# Reto 4 — Especificación de backend de PapusWhats (40 mejoras)

Escrita el 2026-12-23 por el lado web. El backend (servidor `papusbank-api` + PostgreSQL) lo hace la sesión de la PC.
Valen igual las **reglas comunes** del reto 2 y del reto 3. Resumen:

- Las dos bases (papus y sunlit). **Solo añadir**: `CREATE TABLE IF NOT EXISTS` y `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. Copia (`pg_dump`) antes. No borrar ni cambiar datos que ya existen.
- Rutas bajo `/papuwhats/...` con el mismo middleware que `/papuwhats/messages`. Sin token → 401.
- Errores siempre `{ "error": "texto en español" }` (400/401/403/404/409/410/429).
- `chat_key`: DM = `'dm:' + nickA + '|' + nickB` (minúscula, ordenados); grupo = `'g:' + group_id`. "Chat" en un body o query = `with=<nick>` o `group_id=<id>`.
- Bloqueos (reto 2 PW8) cuentan en todo.
- **Sin leer ni mostrar `.env` ni claves.** Cuentas de prueba con prefijo `zzpt_`, borradas al final. **Que ninguna prueba mande avisos reales al grupo de WhatsApp** (desactivar el bot y avisos externos durante las pruebas).
- Al terminar: un resumen con las rutas reales y cualquier diferencia con esto, para que la web use lo real.

## Qué NO necesita backend (la web lo hace sola con mensajes JSON normales)
Efectos al enviar, doble toque ❤️, emojis grandes, álbum de fotos, editar foto, video nota circular, dibujo, ubicación, contacto, filtros y carpetas (se guardan con B12), marcar no leído (B12), borradores, galería del chat, recordatorios (B12), exportar chat, eventos con Voy/No voy (votos), quiz, responder en privado, juegos, resumen del grupo, chat con PIN (B12), responder y reaccionar a estados (son DMs normales), QR para agregarte (usa `friends/request`), tono por chat (B12), ahorro de datos, pedir PPC en el chat.

Formato nuevo en los mensajes (el servidor no tiene que entenderlo, solo guardarlo como hoy): los mensajes nuevos llevan `kind` conocido (`text`, `image`, `video`, `vote`…) más un campo `p4: {type: "...", ...}`. Los RSVP de eventos y las jugadas de juegos son `kind: "vote"` con `targetId`, así que **en canales los miembros también pueden mandarlos** (regla F9 del reto 3).

---

## B1. Ver una vez (foto o video)
Mensaje: `{"kind":"image"|"video","once":true,"mediaUrl":"/papuwhats/media/<id>","body":"📸 Foto de ver una vez"}`.
Tabla: `pw_view_once(message_ref text PK, chat_key text not null, media_id text not null, sender text not null, created_at timestamptz default now())` y `pw_once_opens(message_ref text, nick text, opened_at timestamptz default now(), PRIMARY KEY(message_ref, nick))`.
`message_ref` = `'dm:<id>'` o `'g:<id>'` (id del mensaje en su tabla).
- Al guardar un mensaje (DM, grupo o programado que sale) con JSON `once: true`: si `mediaUrl` es `/papuwhats/media/<id>` de un archivo **del autor**, insertar en `pw_view_once`. Si no es del autor → 400 `"Solo puedes mandar de ver una vez tus propios archivos"`.
- `GET /papuwhats/media/:id` de un archivo que está en `pw_view_once`:
  - el autor: sí (siempre);
  - otra persona: solo si tiene una fila en `pw_once_opens` con `opened_at` de hace **menos de 2 minutos**; si no → 410 `"Esta foto ya se abrió"`.
- `POST /papuwhats/once/open` `{ref}` (ref = `dm:<id>` o `g:<id>`) → `{url, expires_in: 120}`. Tengo que estar en ese chat y no ser el autor. Si ya lo abrí antes → 410 `"Ya lo abriste"`. Inserta la fila.
- `GET /papuwhats/once?with=<nick>` o `?group_id=<id>` → `[{ref, opened_by:[nick]}]` de los mensajes de ver una vez de ese chat (para mostrar "Abierto").
- Reenviar o guardar como sticker un media de ver una vez → 403 (en `POST /papuwhats/stickers` y si se manda otro mensaje con ese `mediaUrl` sin ser el autor).
- No borrar archivos: solo bloquear el acceso.

## B2. Buscar en todos los chats
`GET /papuwhats/search?q=<texto>&limit=<=50>` → `[{chat_key, with?, group_id?, id, from_nick, msg, created_at}]`, más nuevos primero.
- `q` de 2 a 60 caracteres. Busca con `ILIKE '%q%'` (escapando `%` y `_`) en mis DMs y en los grupos donde soy miembro.
- Sin borrados, sin vencidos (temporales), sin chats con bloqueados, sin mensajes `kind` `reaction`, `vote`, `edit` ni `once`.
- Límite 30/min por usuario.

## B3. Chat contigo mismo (notas)
- `POST /papuwhats/messages` con `to` = mi propio nick → se guarda (hoy seguramente da 400). `chat_key` = `'dm:<yo>|<yo>'`. Sin push, `read = true`.
- `GET /papuwhats/messages?with=<yo>` → esos mensajes.
- `GET /papuwhats/conversations` puede incluirlo (la web lo muestra como "Tú (notas)").

## B4. Ajustes del grupo: permisos, modo lento, bienvenida, aprobación
Columnas nuevas en `pw_groups`:
`send_policy text default 'all'` (`'all'|'admins'`), `info_policy text default 'admins'` (`'all'|'admins'`), `slow_seconds int default 0`, `welcome text`, `join_approval boolean default false`.
- `GET /papuwhats/groups/:id` devuelve también esos cinco campos.
- `PUT /papuwhats/groups/:id/settings` `{send_policy?, info_policy?, slow_seconds?, welcome?, join_approval?}` → el grupo. **Solo admins.**
  - `slow_seconds` ∈ {0, 10, 30, 60, 300, 900, 3600}. `welcome` máx. 300 caracteres o `null`.
  - Inserta mensaje de sistema, por ejemplo `"<nick> activó el modo lento: 30 s"`, `"<nick> cambió los permisos: solo admins escriben"`.
- `POST /papuwhats/groups/:id/messages` y programados que salen:
  - `send_policy = 'admins'` y no soy admin → 403 `"Solo los admins pueden escribir en este grupo"`, salvo JSON con `kind` `reaction`, `vote` o `edit`.
  - `slow_seconds > 0` y no soy admin: si mi último mensaje normal en el grupo (no reaction/vote/edit) fue hace menos de `slow_seconds` → 429 `{"error":"Modo lento: espera N s","retry_after":N}`.
- `PATCH /papuwhats/groups/:id` (nombre, descripción, foto): si `info_policy = 'all'`, cualquier miembro puede.
- **Bienvenida**: cada vez que alguien entra (lo añaden, entra por link o lo aprueban) y `welcome` no está vacío, insertar mensaje de sistema `{"kind":"system","text":"👋 <welcome con {nick} cambiado por el nick>","welcome":true}`.

## B5. Aprobar a quien entra por link
Tabla: `pw_join_requests(group_id int, nick text, created_at timestamptz default now(), status text default 'pending', decided_by text, decided_at timestamptz, PRIMARY KEY(group_id, nick))`.
- `GET /papuwhats/invites/:code` devuelve además `needs_approval` (= `join_approval`) y `request_pending` (si ya pedí).
- `POST /papuwhats/invites/:code/join` con `join_approval = true` → no entra: upsert de la solicitud `pending` y responde 202 `{pending: true}`. Aviso (`notifications` + push) a los admins: `"<nick> quiere entrar a <grupo>"`.
- `GET /papuwhats/groups/:id/requests` → `[{nick, created_at}]` pendientes. Solo admins.
- `POST /papuwhats/groups/:id/requests/:nick` `{approve: true|false}` → solo admins. Aprobar = entra como `member` (con la bienvenida B4 y el mensaje "se unió"), `status='approved'`. Rechazar = `status='rejected'`. Aviso al que pidió.

## B6. Quién leyó cada mensaje (grupos)
Columna nueva: `ALTER TABLE pw_group_members ADD COLUMN IF NOT EXISTS read_at timestamptz` — se pone `now()` cada vez que `POST /groups/:id/read` sube `last_read_id`.
- `GET /papuwhats/groups/:id/messages/:mid/receipts` → `{read: [{nick, read_at}], pending: [nick]}`. Solo el **autor** del mensaje. `read` = miembros (sin el autor) con `last_read_id >= mid`; `read_at` = su `read_at`. Quien tenga apagadas las confirmaciones de lectura (B7) sale en `pending`.

## B7. Privacidad: foto, en línea, info, estados y confirmaciones de lectura
Tabla: `pw_privacy(nick text PK, avatar text default 'all', about text default 'all', online text default 'all', statuses text default 'contacts', statuses_except text[] default '{}', read_receipts boolean default true, updated_at timestamptz default now())`.
- `GET /papuwhats/me/privacy` → la fila (o los valores por defecto).
- `PUT /papuwhats/me/privacy` `{avatar?, about?, online?, statuses?, statuses_except?, read_receipts?}` → la fila.
  - `avatar` y `about` ∈ {`all`, `contacts`, `nobody`}. `online` ∈ {`all`, `nobody`}. `statuses` ∈ {`contacts`, `except`, `nobody`}. `statuses_except`: máx. 200 nicks.
- Cumplirla en el servidor:
  - `avatar`: en `GET /papuwhats/avatars` (y donde se devuelva `avatar_url`), si no le toca verla, mandar `avatar_url: null` (emoji y color sí).
  - `about`: igual con el campo `about` en amigos, miembros y conversaciones.
  - `online`: en `GET /papuwhats/presence` no decir "en línea" a nadie si es `nobody` (la última vez sigue su ajuste de siempre).
  - `statuses`: en `GET /papuwhats/statuses` mis estados no le salen a quien no le toca (`contacts` = amigos; `except` = amigos menos la lista; `nobody`).
  - `read_receipts = false`: los mensajes que **me** mandan no le salen como leídos al que los mandó (`read` = false hacia fuera), y yo tampoco veo como leídos los que mando (como en WhatsApp). En grupos, sale en `pending` (B6).
  - "contacts" = amigos aceptados. Cuentan también los bloqueos.

## B8. No molestar con horario y respuesta automática de ausente
Tabla: `pw_notify(nick text PK, dnd_on boolean default false, dnd_start smallint default 1320, dnd_end smallint default 420, away_on boolean default false, away_text text, away_until timestamptz, updated_at timestamptz default now())`.
`dnd_start` / `dnd_end` = minutos desde la medianoche en hora de Bogotá (1320 = 22:00, 420 = 07:00). Si `start > end`, el rango cruza la medianoche.
- `GET /papuwhats/me/notify` → la fila (o valores por defecto).
- `PUT /papuwhats/me/notify` `{dnd_on?, dnd_start?, dnd_end?, away_on?, away_text?, away_until?}` → la fila. `away_text` de 1 a 300 caracteres; `away_until` `null` o fecha futura (máx. 60 días).
- **No molestar**: si `dnd_on` y la hora de Bogotá cae en el rango → no mandar push de mensajes ni de menciones. Las **llamadas sí** suenan. Los mensajes llegan igual.
- **Ausente**: cuando me llega un **DM** (no grupos) de alguien que no está bloqueado, y `away_on` y (`away_until` es null o futuro): el servidor me responde solo con un DM mío `{"kind":"text","body":"<away_text>","auto":true}`. Máximo **una vez cada 12 horas por persona** (tabla `pw_away_sent(nick text, to_nick text, sent_at timestamptz, PRIMARY KEY(nick, to_nick))`). Nunca contestar a un mensaje que ya trae `auto: true` (para que dos ausentes no se respondan en bucle). Si `away_until` ya pasó, tratarlo como apagado.

## B9. Vista previa de links
`GET /papuwhats/link-preview?url=<url>` → `{url, title, description, image, site}` (campos que falten = `null`).
- Solo `http`/`https`, puertos 80 y 443, URL de máx. 500 caracteres.
- **Antes de conectar** (y en cada redirección, máx. 3): resolver el DNS y rechazar IPs privadas, de loopback, link-local, `169.254.169.254`, `0.0.0.0/8`, `100.64.0.0/10`, IPv6 locales y `localhost` → 400 `"No se puede ver ese link"`.
- Timeout 4 s, máx. 512 KB leídos, solo `text/html`. User-Agent genérico (`PapusWhatsBot/1.0`), sin cookies.
- Sacar `og:title`/`<title>`, `og:description`/`description`, `og:image` (como URL absoluta, solo si es `https`), `og:site_name`/host. Cortar título a 120 y descripción a 240 caracteres.
- Caché: `pw_link_cache(url text PK, data jsonb, fetched_at timestamptz)`, 24 horas. Límite 30/min por usuario.

## B10. Estado de la app guardado en la cuenta
Para fijar chats, carpetas, no leídos marcados, tonos por chat, chats con PIN, recordatorios y ahorro de datos (así se ve igual en el celu y en el PC). **Aparte** de `me/prefs` del reto 3, que es solo el estilo.
Tabla: `pw_user_state(nick text, key text, value jsonb not null, updated_at timestamptz default now(), PRIMARY KEY(nick, key))`.
- `GET /papuwhats/me/state` → `{ "<key>": {value, updated_at}, ... }` (solo las mías).
- `PUT /papuwhats/me/state/:key` `{value}` → `{updated_at}`. `key` `^[a-z0-9_]{1,24}$`, máx. 12 keys por persona, `value` JSON de máx. 16 KB. Límite 30/min.
- El servidor no lo interpreta; la web lo valida al leerlo. (Ojo: el PIN de un chat se guarda como hash hecho en la web, nunca en claro.)

---

## Resumen de tablas y columnas nuevas (en las dos bases)
- `pw_view_once`, `pw_once_opens` (B1)
- `pw_groups.send_policy`, `.info_policy`, `.slow_seconds`, `.welcome`, `.join_approval` (B4)
- `pw_join_requests` (B5)
- `pw_group_members.read_at` (B6)
- `pw_privacy` (B7)
- `pw_notify`, `pw_away_sent` (B8)
- `pw_link_cache` (B9)
- `pw_user_state` (B10)

## Pruebas que conviene dejar
Mínimo: sin token → 401 en todas; ver una vez: el destinatario lo abre una vez y la segunda da 410, el archivo da 410 pasados 2 min, otro no puede reenviarlo; búsqueda no devuelve chats ajenos ni de bloqueados; mensaje a uno mismo funciona; un no admin no escribe con `send_policy='admins'` pero sí reacciona/vota; modo lento da 429 con `retry_after`; con aprobación el join da 202 y el admin aprueba; la bienvenida sale al entrar; receipts solo para el autor; privacidad `avatar='nobody'` oculta la foto a otro; `read_receipts=false` no muestra leído; no molestar no manda push (las llamadas sí); ausente responde una sola vez en 12 h y no responde a `auto:true`; link-preview rechaza `http://127.0.0.1`, `http://169.254.169.254` y un dominio que resuelve a IP privada; `me/state` rechaza más de 16 KB; cuentas `zzpt_` borradas al final.
