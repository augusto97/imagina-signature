---
title: Da de alta a tu equipo
menu: Personas y grupos
summary: Usuarios, acceso, datos en bloque y grupos.
lead: Cada persona es un usuario de WordPress. El plugin toma de ahí el nombre y el correo, y tú completas lo demás.
---
! El correo del usuario de WordPress tiene que ser *el mismo* que el del buzón de la persona. Así sabe el plugin a quién poner cada firma.

## Decide quién puede tener firma {#access}

1. Abre **Ajustes** → **Sitio público**.
2. Marca **Activar el acceso desde el sitio público**. Así tu equipo entra por una página sencilla de tu web, sin ver el panel de WordPress.
3. En **Roles con acceso**, marca el rol que tiene tu equipo. Lo normal es *Suscriptor*.
4. Pulsa **Guardar** y copia la dirección que aparece. Es la que tienes que dar a tu equipo.

> ¿En tu web se registran clientes? No marques el rol que tienen ellos: también podrían crear firmas. Da a tu equipo otro rol.

## Carga a todos desde una hoja de cálculo {#import}

1. En tu hoja, pon una fila por persona. La primera fila lleva los títulos: correo, nombre completo, cargo, teléfono, grupo.
2. Descárgala como CSV.
3. En el plugin, abre **Grupos** → **Importar perfiles (CSV)** y pulsa **Elegir un archivo CSV**.
4. Comprueba qué es cada columna. Si tienes el nombre y los apellidos juntos, elige **Nombre público**.
5. Marca **Crear los grupos que aún no existan** y, si esas personas no tienen usuario todavía, **Crear un usuario de WordPress para las direcciones de correo desconocidas**. Elige el rol con acceso.
6. Pulsa **Simulación**. Verás qué cambiaría, sin tocar nada.
7. Si está bien, pulsa el botón de importar.

![import](Importar perfiles: el archivo equipo.csv con sus columnas ya reconocidas)

Las celdas vacías no borran nada, así que puedes importar la hoja otra vez cuando cambien datos.

## O añade personas de una en una {#one}

Créalas en WordPress → __Usuarios__. Después, en **Equipo**, abre el menú de la persona y pulsa **Editar perfil** para poner su cargo, su teléfono y su foto.

También puede hacerlo cada uno: [[details]].

## Organiza por grupos {#groups}

Un grupo es un departamento o una oficina. Sirve para tres cosas:

- Dar una plantilla solo a ese grupo. Elígela en **Plantilla asignada (opcional)**: quien entre en el grupo recibe su firma sin que hagas nada más.
- Mostrar un banner solo en sus firmas.
- Usar otro aviso legal: por ejemplo, el de la oficina de otro país.

Créalos en **Grupos** → **Nuevo grupo** y añade ahí a los **Miembros**.

> Quien ya tenga una firma propia terminada la conserva como principal. La del grupo aparece en su lista y puedes marcarla como principal con **Asignar una plantilla**.

## Añade tus propios datos {#fields}

¿Necesitas un número de colegiado o una extensión? En **Ajustes** → **Campos del perfil**, pulsa **Añadir campo personalizado**. Aparece en el perfil de todos y lo puedes usar en las firmas.

Si otro plugin ya guarda un dato, elige **Datos de usuario existentes** y escribe el nombre del campo. No habrá que escribirlo dos veces.

## Aprueba los cambios de correo {#address}

Si alguien cambia *por su cuenta* su dirección de correo, el plugin deja de enviarle la firma hasta que la apruebas. Evita que una firma de la empresa acabe en un buzón ajeno.

![address](El filtro de direcciones por aprobar y la persona que la cambió)

En **Equipo**, pulsa **Dirección por aprobar**. Si reconoces la dirección, abre el menú de la persona y pulsa **Aprobar esta dirección**. Si la cambias tú, no hay que aprobar nada.
