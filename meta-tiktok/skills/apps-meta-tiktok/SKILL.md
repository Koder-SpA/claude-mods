---
name: apps-meta-tiktok
description: "Trigger: configurar app de Meta o TikTok, conectar Página/Instagram/WhatsApp/TikTok de un cliente, webhooks de Meta, Embedded Signup de WhatsApp, coexistencia, sandbox de TikTok. Crea y configura las apps de Meta y TikTok de un proyecto y conecta cuentas de clientes, sin tocar contraseñas ni publicar sin permiso."
---

Configura las integraciones de Meta (Facebook, Instagram, WhatsApp) y TikTok de este proyecto, y conecta las cuentas que te indique. Usa Claude in Chrome para los paneles.

DATOS (búscalos primero en el repo, CLAUDE.md y .env.example; pregúntame solo lo que falte)
- Nombre de la app y del producto:
- Dominio público con /privacidad, /terminos y /eliminacion-de-datos:
- Base del backend para callbacks y webhooks (ej. https://app.dominio.com/api) y las rutas que ya usa:
- Dónde viven los secretos (Render, Vercel, etc.):
- Portafolio comercial de Meta (nombre y business_id) y empresa que se verifica (razón social, RUT, sitio web):
- Cuentas a conectar: Páginas de Facebook, cuentas de Instagram, número de WhatsApp, cuentas de TikTok, y de qué cliente es cada una:
- Qué debe hacer la integración: mensajes (IG, Messenger, WhatsApp), comentarios, analítica, publicar en TikTok:

REGLAS
- Nunca escribas contraseñas ni códigos 2FA, y no resuelvas CAPTCHAs: avísame y espera a que yo (o el dueño de la cuenta) entre.
- No publiques la app, no la envíes a revisión, no aceptes términos ni otorgues permisos sin que yo lo diga en el chat.
- No muestres ni pegues secretos (App Secret, client secret, tokens): dime en qué pantalla están y qué variable de entorno usar; yo los pego en el hosting.
- Antes de cambiar algo en un panel, lee cómo está y dime qué vas a cambiar.
- Guarda en la memoria del proyecto los IDs (app, configuraciones, portafolio, sandbox), las rutas exactas del panel y el estado de cada paso.

1. APP DE META (developers.facebook.com)
a) App tipo Business ligada al portafolio. Ícono, categoría, dominio, URLs de privacidad, términos y eliminación de datos.
b) Agrega solo los casos de uso necesarios:
   - Messenger: "Configuración de la API de Messenger" > webhook del backend con verify token. En "Generar tokens", por cada Página: "Ver N campos" > Editar > messages y feed (messaging_postbacks solo si hay botones).
   - Instagram: caso "API de Instagram" > "Configurar webhooks" a nivel de app: messages, comments, mentions.
   - Inicio de sesión para canales: configuración de "Facebook Login for Business" con los permisos que use el producto (pages_show_list, pages_manage_metadata, pages_messaging, pages_read_engagement, instagram_basic, instagram_manage_messages, instagram_manage_comments, instagram_manage_insights, business_management). Guarda el config id.
   - WhatsApp: configuración de registro insertado (Embedded Signup) con token de 60 días; el token que no vence exige ser Tech Provider con negocio verificado. Campos del webhook: messages, account_update, history, smb_message_echoes, smb_app_state_sync (los tres últimos son para coexistencia con la app WhatsApp Business).
c) IDs y secretos a variables de entorno: App ID, App Secret, verify token, config ids. Dame la lista; yo los pego.
d) Verificación del negocio: Configuración del negocio > Centro de seguridad (https://business.facebook.com/latest/settings/security_center?business_id=<ID>). Datos de la empresa y documento tributario. Desbloquea el acceso avanzado y App Review.
e) Mientras la app no está publicada solo inician sesión quienes tienen rol en la app, y Meta no entrega webhooks reales. Para que un cliente pruebe, invítalo como Administrador o Tester en Roles de la app.
f) App Review y publicación, solo cuando yo lo diga: un screencast por permiso, texto de uso en inglés y una cuenta de prueba para el revisor.

2. CONECTAR LAS CUENTAS DE UN CLIENTE A LA APP DE META
a) El dueño de las cuentas inicia sesión con Facebook desde el flujo de conexión del producto (necesita rol en la app si sigue sin publicar).
b) En "Editar acceso", con "solo las Páginas y cuentas actuales", marca las Páginas, las cuentas de Instagram y también el portafolio comercial dueño de la Página. Sin el portafolio, /me/accounts no devuelve esa Página y no aparece para elegir.
c) Al activar, la suscripción de la Página reemplaza sus campos por los de la app. Revisa en Messenger > Generar tokens que queden messages y feed.
d) WhatsApp en coexistencia: un número tiene un solo proveedor a la vez. Si ya usa otro (un bot o BSP), el dueño lo desconecta en la app WhatsApp Business > Ajustes > Cuenta > Plataforma empresarial > Desconectar, y eso apaga ese bot. Después hace el registro insertado. Acuerda conmigo el momento del corte; no antes de publicar la app.
e) Prueba de punta a punta: un mensaje real por cada canal; confirma que el webhook llega y queda guardado.

3. APP DE TIKTOK (developers.tiktok.com)
a) Organización y app (si el nombre está tomado, usa una variante). Categoría Business, ícono, descripción, URLs de términos y privacidad, Web URL.
b) Verifica el prefijo de URL del dominio: TikTok entrega un archivo tiktok<token>.txt; súbelo a la carpeta pública de la landing, despliega y verifica.
c) Productos: Login Kit (redirect al callback del backend, ej. /channels/tiktok/callback), Share Kit, Content Posting API con Direct Post, Webhooks (ej. /webhooks/tiktok). Scopes: user.info.basic, user.info.profile, user.info.stats, video.list, y video.upload / video.publish si publica.
d) Producción no se puede guardar sin explicación y video demo, así que arma todo en un Sandbox con la misma configuración. Agrega los target users: cada "Add account" cierra la sesión web de TikTok y abre un login; el dueño de la cuenta entra y tú solo pulsas Continuar en el consentimiento.
e) Client key y secret del sandbox: dime la pantalla y la variable; yo los pego. Al enviar a revisión: importa el sandbox a producción y graba el video demo con el sandbox.
f) Los mensajes directos y comentarios de TikTok no vienen en estos productos: necesitan otra app en TikTok API for Business (business-api.tiktok.com, Business Messaging API, acceso restringido a cuentas Business). Solo si lo pido.

ENTREGA
Tabla con lo configurado, los IDs, las variables de entorno que debo pegar y dónde, y lo pendiente (quién y por qué).
