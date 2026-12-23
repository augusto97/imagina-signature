---
title: Put the signature in everyone’s Gmail
menu: In Gmail, for everyone
summary: With Google Workspace. Nobody else has to do anything.
lead: You authorise it once in Google. From then on, the plugin writes the signature into each person’s Gmail.
---
## What you need {#need}

- Google Workspace, the paid Gmail with your company’s domain. It isn’t possible with @gmail.com accounts: use [the personal link](invite).
- To sign in to Google as a *super admin*. If you aren’t one, do this page together with whoever is.
- Each person to have a signature: [[assign]].
- Half an hour, the first time only.

> Google’s screens change now and then. The names on this page are those of December 2026.

## 1. Create the key in Google Cloud {#key}

The key is a file that lets the plugin talk to your Google.

1. In the plugin, open **Settings** → **Google Workspace**. Keep it open: it links to every Google screen you need.
2. Press **Open Google Cloud** and create a project. Call it what you like, for example *Signatures*.
3. Press **Gmail API** and, on Google’s page, __Enable__.
4. Press **Service accounts** and, in Google, __Create service account__. Give it a name and finish. Don’t give it any role: it doesn’t need one.
5. Click the account you just created → __Keys__ → __Add key__ → __Create new key__ → __JSON__ → __Create__. A file is downloaded.
6. Back in the plugin, press **Upload JSON file**, choose that file and save.

![gmail](Google Workspace settings: the six steps, with the client ID and the scope to copy)

! That file is like a password. Once the plugin says it’s connected, delete it from your computer.

? Google won’t let me create the key
   If you see *Service account key creation is disabled* or something similar, your organisation blocks it. That’s usual in accounts created since May 2024. To unblock it:

   1. In Google Cloud, choose your *organisation* at the top, not the project. You need the *Organization Policy Administrator* role; a super admin can give it to you in IAM.
   2. Open __Organization policies__ and search for `iam.disableServiceAccountKeyCreation`.
   3. Press __Manage policy__, choose to override the parent’s policy and turn enforcement off. Press __Set policy__.
   4. Wait a few minutes, create the key and turn the rule back on. The key keeps working.

## 2. Give permission in the Admin console {#authorise}

1. Open [admin.google.com](https://admin.google.com) as a super admin.
2. Go to __Security__ → __Access and data control__ → __API controls__ → __Manage Domain Wide Delegation__.
3. Press __Add new__.
4. In the plugin, copy the **Client ID** and paste it into Google. Do the same with the **Scope**: it goes in the box for OAuth scopes.
5. Press __Authorize__.

That permission only covers Gmail’s settings, which is where the signature lives. *It doesn’t allow reading or sending email.*

## 3. Test it {#test}

1. In **Allowed domains**, enter your company’s and save. If you have several, enter them all, separated by commas.
2. In **Test with an email**, enter yours and press **Test**.

If it says connected, you’re set. If it says Google doesn’t allow it, wait: the permission usually takes a few minutes and sometimes up to 24 hours.

## 4. Send the signatures {#send}

Start with yourself. If you like the result, send it to everyone.

1. Open **Team**, tick the people and press **Push to Gmail**.
2. Read the review. Anyone with a problem is left out, with a link to fix it.

   ![gmail-review](Review before sending: five ready, one with a warning and one with a problem)

3. Press the send button.

+ each person sees their signature when they reload Gmail. In **Team**, their state becomes **Pushed**.

! It replaces whatever signature that address had in Gmail.

## 5. Keep it up to date by itself {#automatic}

In **Settings** → **Google Workspace**, tick these two boxes and save:

- **Push automatically when a signature changes**: a minute after each change.
- **Daily sync**: once a day, for anything left behind.

## Good to know {#limits}

- *It shows on phones too.* The Gmail app uses this signature, unless the person has created a mobile one.
- *People can change it in their own Gmail.* Google offers no way to prevent it, and the plugin doesn’t find out. To put it back, use **Push to everyone now** with **Re-push even when Gmail is already up to date** ticked.
- *Aliases.* If someone writes from several addresses, tick **Also update send-as aliases**.
- *To stop.* Press **Remove key**. Signatures already in Gmail stay as they are.

## If something fails {#errors}

In **Team**, the reason appears next to each person. The usual ones:

| Message | What to do |
| Not a user of the Google Workspace | The WordPress email isn’t that person’s main address in Google. Correct it; an alias won’t do. |
| Domain-wide delegation is missing | Repeat step 2. Check that you copied the whole scope. |
| The Gmail API is not enabled | Repeat point 3 of step 1 and wait a few minutes. |
| No Gmail service | That person has no Gmail licence in Google Workspace. |
| Too long | Gmail accepts 10,000 characters. Remove blocks from the template. |
