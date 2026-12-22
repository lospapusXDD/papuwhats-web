# Reto 3 — Especificación de backend de PapusWhats (10 funciones + 10 de personalización)

Escrita el 2026-12-22 por el lado web. El backend (servidor `papusbank-api` + PostgreSQL) lo hace la sesión de la PC.
Las **reglas comunes 1 a 12** del reto 2 (`reto2-especificacion-backend.md`) siguen valiendo igual. Resumen de lo más importante:

- Las dos bases (papus y sunlit). **Solo añadir**: `CREATE TABLE IF NOT EXISTS` y `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. Copia (`pg_dump`) antes. No borrar ni cambiar datos.
- Rutas bajo `/papuwhats/...` con el mismo middleware que `/papuwhats/messages`. Sin token → 401.
- Errores siempre `{ "error": "texto en español" }` (400/401/403/404/409/429).
- `chat_key`: DM = `'dm:' + nickA + '|' + nickB` (minúscula, ordenados); grupo = `'g:' + group_id`. Donde dice "chat": `with=<nick>` o `group_id=<id>`.
- Bloqueos (PW8 del reto 2) cuentan en todo: un bloqueado no ve ni hace nada contigo.
- **Sin leer ni mostrar `.env` ni claves.** Cuentas de prueba con prefijo `zzpt_`, borradas al final. **Que ninguna prueba mande avisos reales al grupo de WhatsApp** (en el reto 2 una prueba mandó 4 avisos falsos de baneo): si alguna ruta toca el bot o avisos externos, desactivarlo durante las pruebas.
- Al terminar: un resumen con las rutas reales y cualquier diferencia con esto, para que la web use lo real.

Qué funciones NO necesitan backend (las hace la web sola): notas de voz con onda y velocidad, deslizar para responder, encuestas de varias respuestas y con cierre, reenviar con etiqueta, burbujas, tamaño de letra, fuente, tonos, lista de chats, reacciones rápidas, temas de color y modo claro (se guardan con R1 abajo).

---

## Funciones

### F4. Menciones @ en grupos
Sin tabla nueva.
- Al guardar un mensaje de grupo (`POST /papuwhats/groups/:id/messages` y los programados que salgan a un grupo), buscar menciones:
  - en texto plano: `@nick` con la expresión `/(^|[^\w])@([A-Za-z0-9_.\-]{2,30})/g`;
  - si el mensaje es JSON, también la lista `mentions: [nick]` si viene (máx. 20).
- Solo cuentan nicks que son **miembros** del grupo, distintos del autor y que no lo bloquearon. Además `@todos` avisa a todos los miembros, pero solo si el autor es admin.
- A cada mencionado: fila en `notifications` (como en el reto 2) con texto `"<autor> te mencionó en <grupo>"`, y push (PW10) **aunque tenga el grupo silenciado** (F7).
- Respuesta del POST: igual que hoy, más `mentioned: [nick]`.

### F5. Invitar a un grupo con link o QR
Tabla: `pw_group_invites(code text PK, group_id int not null, created_by text not null, created_at timestamptz default now(), expires_at timestamptz, revoked boolean default false, uses int default 0, max_uses int)` + índice `(group_id)`.
- `POST /papuwhats/groups/:id/invite` `{expires_hours?: 1|24|168|null, max_uses?: int<=1000|null}` → `{code, expires_at, max_uses}`. Solo admins. `code` = `randomToken(9)` en base64url (12 caracteres). Si ya hay uno activo del grupo, devolverlo en vez de crear otro (salvo que mande `new: true`).
- `DELETE /papuwhats/groups/:id/invite` → revoca todos los códigos activos del grupo (`revoked=true`). Solo admins.
- `GET /papuwhats/invites/:code` → `{group: {id, name, about, avatar_url, kind, members_count}, already_member}`. 404 si no existe, está revocado, vencido o agotado. Límite 30/min por usuario.
- `POST /papuwhats/invites/:code/join` → entra como `member` (no hace falta ser amigo de nadie), `uses = uses + 1`, mensaje de sistema `"<nick> se unió con el link de invitación"`. 409 si ya es miembro. Respeta el máximo de miembros (50 en grupos, 1000 en canales, ver F9). Si un admin del grupo bloqueó a esa persona → 403.

### F7. Archivar y silenciar chats (y F10 temas y fondos por chat)
Una sola tabla para las preferencias de cada persona en cada chat:
`pw_chat_prefs(nick text, chat_key text, archived boolean default false, muted_until timestamptz, theme text, wallpaper text, wallpaper_dim int, updated_at timestamptz default now(), PRIMARY KEY(nick, chat_key))`.
- `GET /papuwhats/chat-prefs` → `[{chat_key, archived, muted_until, theme, wallpaper, wallpaper_dim, updated_at}]` (solo las mías).
- `PUT /papuwhats/chat-prefs` `{with | group_id, archived?, muted_until?, theme?, wallpaper?, wallpaper_dim?}` → la fila guardada (upsert, solo los campos que vengan).
  - `muted_until`: `null` (quitar), una fecha ISO futura (máx. 1 año), o el texto `"forever"` (guardar `'9999-12-31'`).
  - `theme`: texto corto `^[a-z0-9-]{1,24}$` o `null`.
  - `wallpaper`: `null`, un nombre de fondo de la web `^preset:[a-z0-9-]{1,24}$`, o `"/papuwhats/media/<id>"` de una imagen **subida por mí** (comprobar dueño y que el mime empiece por `image/`).
  - `wallpaper_dim`: entero 0–90.
  - Tengo que estar en ese chat (amigo o miembro del grupo).
- Push y avisos: si `muted_until > now()` para el destinatario en ese chat, **no mandar push** de mensajes normales (sí de menciones F4 y de llamadas).

### F8. Stickers propios hechos desde una foto
La web recorta la foto a 512×512 WebP y la sube con `POST /papuwhats/media` (ya existe). Tabla: `pw_stickers(id serial PK, nick text not null, media_id text not null, created_at timestamptz default now(), UNIQUE(nick, media_id))`.
- `GET /papuwhats/stickers` → `[{id, url: "/papuwhats/media/<media_id>", created_at}]` (los míos, más nuevos primero).
- `POST /papuwhats/stickers` `{media_id}` → guarda. El `media_id` tiene que existir en `pw_media` y ser imagen (`image/webp`, `image/png` o `image/gif`), de cualquier dueño (así puedes guardar un sticker que te mandaron). Máx. 120 por persona (409 "Ya tienes 120 stickers").
- `DELETE /papuwhats/stickers/:id` → solo los míos.
- Mandar un sticker es un mensaje normal: JSON `{"kind":"image","sticker":true,"mediaUrl":"/papuwhats/media/<id>"}`. El servidor no tiene que hacer nada especial.

### F9. Canal de anuncios
Columna nueva: `ALTER TABLE pw_groups ADD COLUMN IF NOT EXISTS kind text default 'group'` (valores `'group'` o `'channel'`).
- `POST /papuwhats/groups` acepta `kind` (`'group'` por defecto). En un canal el máximo de miembros es 1000 (en grupos sigue 50).
- `GET /papuwhats/groups` y `GET /papuwhats/groups/:id` devuelven `kind`.
- `POST /papuwhats/groups/:id/messages` en un canal: si no soy admin → 403 `"Solo los admins escriben en este canal"`, **excepto** si el mensaje es JSON con `kind` `"reaction"` o `"vote"` (así los miembros pueden reaccionar y votar en encuestas).
- Mensajes programados (PW4) a un canal: misma regla al salir.
- Las menciones (F4) en canales solo las pueden hacer admins.

---

## Personalización

### R1. Tu estilo guardado en la cuenta (temas, modo, burbujas, letra, fuente, tonos, lista, reacciones)
Tabla: `pw_profile(nick text PK, avatar_url text, avatar_emoji text, avatar_color text, prefs jsonb default '{}'::jsonb, prefs_updated_at timestamptz)`.
- `GET /papuwhats/me/prefs` → `{prefs, updated_at}` (`prefs = {}` si no hay fila).
- `PUT /papuwhats/me/prefs` `{prefs}` → `{updated_at}`. `prefs` tiene que ser un objeto JSON, máx. 8 KB al convertirlo a texto (400 si no). Se guarda tal cual; la web lo valida al leerlo. Límite 20/min.

### R2. Foto de perfil de verdad (y color + emoji si no hay foto)
Misma tabla `pw_profile`.
- `PUT /papuwhats/me/avatar` `{avatar_url?, avatar_emoji?, avatar_color?}` → la fila.
  - `avatar_url`: `null` o `"/papuwhats/media/<id>"` de una **imagen mía** (dueño = yo, mime `image/*`).
  - `avatar_emoji`: `null` o texto de máx. 8 caracteres (un emoji).
  - `avatar_color`: `null` o `^#[0-9a-fA-F]{6}$`.
- `GET /papuwhats/avatars?nicks=a,b,c` (máx. 100) → `[{nick, avatar_url, avatar_emoji, avatar_color}]`. Solo devuelve datos de: yo, mis amigos, y gente con la que comparto un grupo. Al resto y a quien me bloqueó o bloqueé → no aparece en la lista.
- Si es fácil: incluir `avatar_url`, `avatar_emoji` y `avatar_color` también en `GET /papuwhats/conversations`, `GET /papuwhats/friends` y en los miembros de `GET /papuwhats/groups/:id`. Si no, la web usa `/papuwhats/avatars`.

---

## Resumen de tablas y columnas nuevas (en las dos bases)
- `pw_group_invites` (F5)
- `pw_chat_prefs` (F7 + F10)
- `pw_stickers` (F8)
- `pw_groups.kind` (F9)
- `pw_profile` (R1 + R2)

## Pruebas que conviene dejar
Mínimo: sin token → 401 en todas; un no admin no puede crear invitación ni escribir en un canal; un miembro sí puede reaccionar en el canal; código revocado → 404; `chat-prefs` rechaza un fondo de media ajeno; `avatars` no muestra a desconocidos ni a bloqueados; `prefs` de más de 8 KB → 400; una mención a alguien con el grupo silenciado sí genera aviso; las cuentas `zzpt_` borradas al final.
