---
title: Comprueba que todo funciona
menu: Actividad y estado
summary: Qué necesita atención y quién cambió qué.
lead: Una página dice si algo falla y cómo se arregla. Ábrela cuando alguien te diga que su firma no llega.
---
Abre **Actividad y estado**.

![status](Página Actividad y estado con un aviso sobre el envío a Gmail y la lista de cambios recientes)

- Si pone **Todo funciona**, no tienes que hacer nada.
- Si hay un aviso, dice qué pasa y lleva a la página donde se arregla. Cuando lo arregles, pulsa **Comprobar de nuevo**.
- **Detalle técnico** es para quien te ayuda con la web o para tu hosting.

## El aviso de las tareas programadas {#cron}

Enviar a Gmail, mandar recordatorios y actualizar firmas son trabajos que se hacen en segundo plano. WordPress los hace cuando alguien visita la web; si tiene pocas visitas, se atrasan.

El aviso trae una línea para copiar. En el panel de tu hosting busca *Cron jobs* o *Tareas programadas*, añade una tarea cada 5 minutos y pégala. Si no te aclaras, envíasela a tu hosting: es una petición habitual.

## Quién cambió qué {#activity}

La **Actividad reciente** guarda 180 días: quién cambió la plantilla, quién envió las firmas, quién aprobó una dirección. Puedes buscar por persona.

## Cómo va cada persona {#people}

Está en **Equipo**. El filtro **Estado** muestra solo a quien le falta algo: sin firma, con un envío fallido o con la firma desactualizada.
