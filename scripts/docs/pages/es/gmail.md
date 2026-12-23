---
title: Pon la firma en el Gmail de todos
menu: En Gmail, para todos
summary: Con Google Workspace, sin que nadie tenga que hacer nada.
lead: Lo autorizas una vez en Google. Después, el plugin escribe la firma en el Gmail de cada persona.
---
## Qué necesitas {#need}

- Google Workspace, el Gmail de pago con el dominio de tu empresa. Con cuentas @gmail.com no se puede: usa [el enlace personal](invite).
- Entrar en Google como *superadministrador*. Si no lo eres, haz esta página con quien lo sea.
- Que cada persona tenga su firma: [[assign]].
- Media hora, solo la primera vez.

> Las pantallas de Google cambian de vez en cuando. Los nombres de esta página son los de diciembre de 2026.

## 1. Crea la clave en Google Cloud {#key}

La clave es un archivo que permite al plugin hablar con tu Google.

1. En el plugin, abre **Ajustes** → **Google Workspace**. Déjalo abierto: ahí están los enlaces a cada pantalla de Google.
2. Pulsa **Abrir Google Cloud** y crea un proyecto. Llámalo como quieras, por ejemplo *Firmas*.
3. Pulsa **Gmail API** y, en la página de Google, __Habilitar__.
4. Pulsa **Cuentas de servicio** y, en Google, __Crear cuenta de servicio__. Ponle un nombre y termina. No le des ningún permiso: no lo necesita.
5. Haz clic en la cuenta que acabas de crear → __Claves__ → __Agregar clave__ → __Crear clave nueva__ → __JSON__ → __Crear__. Se descarga un archivo.
6. Vuelve al plugin, pulsa **Subir archivo JSON**, elige ese archivo y guarda.

![gmail](Ajustes de Google Workspace: los seis pasos, el ID de cliente y el ámbito para copiar)

! Ese archivo es como una contraseña. Cuando el plugin diga que está conectado, bórralo de tu computadora.

? Google no me deja crear la clave
   Si ves *Service account key creation is disabled* o un mensaje parecido, tu organización lo tiene bloqueado. Es lo habitual en las cuentas creadas desde mayo de 2024. Se desbloquea así:

   1. En Google Cloud, elige arriba tu *organización*, no el proyecto. Necesitas el rol *Administrador de políticas de la organización*; un superadministrador se lo puede dar en IAM.
   2. Abre __Políticas de la organización__ y busca `iam.disableServiceAccountKeyCreation`.
   3. Pulsa __Administrar política__, elige anular la de nivel superior y desactiva la regla. Guarda.
   4. Espera unos minutos, crea la clave y vuelve a activar la regla. La clave seguirá funcionando.

## 2. Da permiso en la consola de administración {#authorise}

1. Abre [admin.google.com](https://admin.google.com) como superadministrador.
2. Ve a __Seguridad__ → __Control de acceso y datos__ → __Controles de API__ → __Administrar la delegación de todo el dominio__.
3. Pulsa __Añadir__.
4. En el plugin, copia el **ID de cliente** y pégalo en Google. Haz lo mismo con el **Ámbito**: va en la casilla de permisos de OAuth.
5. Pulsa __Autorizar__.

Ese permiso solo sirve para los ajustes de Gmail, donde está la firma. *No permite leer correos ni enviarlos.*

## 3. Haz una prueba {#test}

1. En **Dominios permitidos**, escribe el de tu empresa y guarda. Si tienes varios, ponlos todos, separados por comas.
2. En **Probar con un correo**, escribe el tuyo y pulsa **Probar**.

Si dice que está conectado, ya está. Si dice que Google no lo permite, espera: el permiso suele tardar unos minutos y, a veces, hasta 24 horas.

## 4. Envía las firmas {#send}

Empieza por ti. Si te gusta cómo queda, envíalas a todos.

1. Abre **Equipo**, marca a las personas y pulsa **Enviar a Gmail**.
2. Lee la revisión. A quien tiene un problema se le deja fuera, con el enlace para arreglarlo.

   ![gmail-review](Revisión antes de enviar: cinco listas, una con un aviso y una con un problema)

3. Pulsa el botón de enviar.

+ cada persona ve su firma al recargar Gmail. En **Equipo**, su estado pasa a **Enviada**.

! Se reemplaza la firma que esa dirección tuviera en Gmail.

## 5. Que se actualice sola {#automatic}

En **Ajustes** → **Google Workspace**, marca estas dos casillas y guarda:

- **Enviar automáticamente cuando cambie una firma**: un minuto después de cada cambio.
- **Sincronización diaria**: una vez al día, para lo que se haya quedado atrás.

## Qué debes saber {#limits}

- *En el teléfono también sale.* La app de Gmail usa esta firma, salvo que la persona haya creado una firma para móviles.
- *Cada uno puede cambiarla en su Gmail.* Google no deja impedirlo, y el plugin no se entera. Para volver a ponerla, usa **Enviar a todos ahora** con la casilla **Volver a enviar aunque Gmail ya esté al día**.
- *Los alias.* Si alguien escribe desde varias direcciones, marca **Actualizar también los alias de envío**.
- *Para dejarlo.* Pulsa **Quitar clave**. Las firmas que ya están en Gmail se quedan como están.

## Si algo falla {#errors}

En **Equipo**, el motivo aparece junto a cada persona. Los más comunes:

| Mensaje | Qué hacer |
| No es un usuario del Google Workspace | El correo de WordPress no es el principal de esa persona en Google. Corrígelo; no vale un alias. |
| No tiene la delegación | Repite el paso 2. Revisa que copiaste el ámbito completo. |
| La API de Gmail no está habilitada | Repite el punto 3 del paso 1 y espera unos minutos. |
| No tiene el servicio de Gmail | Esa persona no tiene licencia de Gmail en Google Workspace. |
| Demasiado larga | Gmail admite 10 000 caracteres. Quita bloques de la plantilla. |
