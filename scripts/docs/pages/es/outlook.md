---
title: Pon la firma en el Outlook de todos
menu: En Outlook, para todos
summary: Con Microsoft 365 y un complemento que se instala una vez.
lead: Subes un complemento a Microsoft 365 y Outlook pone la firma en cada mensaje nuevo. Nadie tiene que instalar nada.
---
## Qué necesitas {#need}

- Microsoft 365 de empresa con el correo en la nube: Business Basic, Standard o Premium, u Office 365 E1, E3, E5 o F3. No funciona con un servidor Exchange propio ni con cuentas @outlook.com.
- Entrar en Microsoft 365 como *administrador global* o *administrador de Exchange*. Los permisos solo los puede aceptar el global.
- Que tu web use `https://`.
- Que cada persona tenga su firma: [[assign]].
- Quince minutos, y hasta un día de espera.

> Las pantallas de Microsoft cambian de vez en cuando. Los nombres de esta página son los de diciembre de 2026.

## 1. Descarga el complemento {#manifest}

1. Abre **Ajustes** → **Microsoft 365**.
2. Marca **Activar el complemento de Outlook**.
3. Si la gente ya tiene su propia firma en Outlook, marca también **Reemplazar la firma propia del usuario en Outlook**. Sin eso saldrán las dos.
4. Pulsa **Guardar** y después **Descargar manifiesto**.

![outlook](Ajustes de Microsoft 365 con el complemento activado y el botón Descargar manifiesto)

! El manifiesto lleva una clave de tu empresa. No lo publiques ni lo envíes a quien no lo necesite.

## 2. Súbelo a Microsoft 365 {#upload}

1. Abre [admin.microsoft.com](https://admin.microsoft.com).
2. Ve a __Configuración__ → __Aplicaciones integradas__ y pulsa __Cargar aplicaciones personalizadas__.
3. En el tipo de aplicación, elige __Complemento de Office__.
4. Elige el archivo que descargaste y pulsa __Siguiente__.
5. En __Agregar usuarios__, elige __Solo yo__ para probar. Más tarde lo cambias a __Toda la organización__.
6. Acepta los permisos y pulsa __Finalizar implementación__.

## 3. Pruébalo y ábrelo a todos {#test}

1. Espera. Microsoft tarda hasta 24 horas en repartirlo, aunque a menudo es menos.
2. Cierra y abre Outlook, y crea un mensaje nuevo. Tu firma aparece sola.
3. Vuelve a __Aplicaciones integradas__, abre el complemento y, en __Usuarios__, dáselo a toda la organización o a un grupo.

+ cada persona ve su firma al escribir. En **Equipo**, el estado pasa a **En uso** la primera vez que Outlook la pide.

## Qué debes saber {#limits}

- *Los cambios llegan solos.* Outlook pide la firma cada vez que se empieza un mensaje. No hay que volver a enviar nada.
- *Dónde funciona.* Outlook en la web, en Windows (nuevo y clásico), en el Mac y en las apps de iPhone y Android. En el teléfono, al responder con el cuadro rápido no se ve hasta ampliar el mensaje.
- *Grupos de Microsoft.* Vale un grupo normal, pero no un grupo dentro de otro ni uno dinámico de distribución.
- *Regenerar la clave.* Si crees que alguien tiene el manifiesto, pulsa **Regenerar clave**. El anterior deja de funcionar en ese momento, y hay que descargar el nuevo y subirlo.

## Si no puedes instalar complementos {#rule}

Hay otra opción: una regla en Exchange que añade la firma al salir el mensaje. Es más limitada, así que úsala solo si el complemento no te sirve.

- Quien escribe *no ve la firma*, ni al redactar ni en los enviados. Solo la ve quien recibe el mensaje.
- No admite la foto de cada persona, y la firma no puede pasar de 5000 caracteres.
- Los cargos y teléfonos salen del directorio de Microsoft, no del plugin.

1. En **Ajustes** → **Microsoft 365**, baja hasta **Regla de flujo de correo (sin complemento)**.
2. Elige la plantilla y, en el modo, **Prueba (solo registrar, sin cambiar nada)**.
3. Pulsa **Generar script de PowerShell** y **Descargar .ps1**.
4. Dáselo a quien administra Exchange para que lo ejecute. Si la prueba va bien, repite con **Aplicar (añadir la firma)**.

! No uses la regla y el complemento para las mismas personas: saldrían dos firmas.
