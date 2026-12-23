---
title: Dónde se guardan las imágenes
menu: Imágenes y almacenamiento
summary: En tu web o en un servicio externo.
lead: No tienes que tocar nada. Los logos y las fotos se guardan en tu web, en la biblioteca de medios de WordPress.
---
! No borres esas imágenes de la biblioteca de medios: desaparecerían también de los correos que ya enviaste.

## Cuándo usar un servicio externo {#external}

Si tu empresa ya tiene uno, o si tu web cambia a menudo de dirección o de hosting. Las imágenes siguen en su sitio aunque la web se mueva.

Vale cualquiera compatible con S3: Cloudflare R2, Amazon S3, Backblaze B2, DigitalOcean Spaces, Wasabi y otros. Pide ayuda a quien lleve lo técnico y ten a mano el nombre del bucket y las dos claves.

1. Abre **Ajustes** → **Almacenamiento**.
2. En **Controlador**, elige **Compatible con S3 (R2, S3, Spaces, …)** y, debajo, tu **Proveedor**.
3. Escribe el **Bucket**, la **Clave de acceso** y la **Clave secreta**.
4. En **URL pública base (opcional)**, pon la dirección desde la que se ven las imágenes. En Cloudflare R2 es imprescindible.
5. Pulsa **Probar conexión**. Si va bien, **Guardar ajustes**.

> El contenido del bucket tiene que ser público para leer. Si no, quien reciba el correo verá las imágenes rotas.

Las imágenes que ya habías subido se quedan donde estaban y siguen funcionando.

## Sin subir nada {#urls}

Con **Solo URL externas (sin subidas)** nadie puede subir archivos: cada imagen se añade pegando su dirección. Sirve si tu empresa tiene un banco de imágenes propio.
