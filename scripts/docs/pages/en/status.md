---
title: Check that everything works
menu: Activity and status
summary: What needs attention, and who changed what.
lead: One page tells you if something is failing and how to fix it. Open it when someone says their signature hasn’t arrived.
---
Open **Activity & status**.

![status](Activity and status page with a warning about sending to Gmail and the list of recent changes)

- If it says **Everything is working**, there’s nothing to do.
- If there’s a warning, it says what’s going on and takes you to the page to fix it. When you have, press **Check again**.
- **Technical detail** is for whoever helps you with the website, or for your host.

## The scheduled tasks warning {#cron}

Sending to Gmail, sending reminders and updating signatures are jobs done in the background. WordPress does them when someone visits the website; with few visits, they run late.

The warning gives you a line to copy. In your hosting panel, look for *Cron jobs* or *Scheduled tasks*, add one every 5 minutes and paste it. If you get stuck, send it to your host: they get asked all the time.

## Who changed what {#activity}

**Recent activity** goes back 180 days: who changed the template, who sent the signatures, who approved an address. You can search by person.

## How each person is doing {#people}

That’s in **Team**. The **Status** filter shows only people who need something: no signature, a failed push or an outdated one.
