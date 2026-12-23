---
title: Put the signature in everyone’s Outlook
menu: In Outlook, for everyone
summary: With Microsoft 365 and an add-in you install once.
lead: You upload an add-in to Microsoft 365, and Outlook adds the signature to every new message. Nobody else has to install anything.
---
## What you need {#need}

- Microsoft 365 for business with email in the cloud: Business Basic, Standard or Premium, or Office 365 E1, E3, E5 or F3. It doesn’t work with your own Exchange server or with @outlook.com accounts.
- To sign in to Microsoft 365 as a *global administrator* or *Exchange administrator*. Only the global one can accept the permissions.
- Your website to use `https://`.
- Each person to have a signature: [[assign]].
- Fifteen minutes, and up to a day’s wait.

> Microsoft’s screens change now and then. The names on this page are those of December 2026.

## 1. Download the add-in {#manifest}

1. Open **Settings** → **Microsoft 365**.
2. Tick **Enable the Outlook add-in**.
3. If people already have their own signature in Outlook, tick **Replace the user's own Outlook signature** as well. Otherwise both will appear.
4. Press **Save** and then **Download manifest**.

![outlook](Microsoft 365 settings with the add-in enabled and the Download manifest button)

! The manifest carries a key that belongs to your company. Don’t publish it or send it to anyone who doesn’t need it.

## 2. Upload it to Microsoft 365 {#upload}

1. Open [admin.microsoft.com](https://admin.microsoft.com).
2. Go to __Settings__ → __Integrated apps__ and press __Upload custom apps__.
3. As the app type, choose __Office Add-in__.
4. Choose the file you downloaded and press __Next__.
5. Under __Add users__, choose __Just me__ to try it. Later you’ll change it to __Entire organization__.
6. Accept the permissions and press __Finish deployment__.

## 3. Try it, then open it to everyone {#test}

1. Wait. Microsoft takes up to 24 hours to hand it out, though often less.
2. Close and open Outlook, and start a new message. Your signature appears by itself.
3. Go back to __Integrated apps__, open the add-in and, under __Users__, give it to the whole organisation or to a group.

+ each person sees their signature as they write. In **Team**, the state becomes **In use** the first time Outlook asks for it.

## Good to know {#limits}

- *Changes arrive by themselves.* Outlook asks for the signature every time a message is started. There’s nothing to send again.
- *Where it works.* Outlook on the web, on Windows (new and classic), on the Mac and in the iPhone and Android apps. On a phone, when you answer in the quick reply box, it isn’t shown until you expand the message.
- *Microsoft groups.* An ordinary group is fine, but not a group inside another or a dynamic distribution group.
- *Regenerating the key.* If you think someone has the manifest, press **Regenerate key**. The old one stops working at once, and you need to download the new one and upload it.

## If you can’t install add-ins {#rule}

There’s another way: a rule in Exchange that adds the signature as the message leaves. It’s more limited, so use it only if the add-in isn’t an option.

- The person writing *doesn’t see the signature*, either while writing or in sent items. Only the recipient sees it.
- It can’t include each person’s photo, and the signature can’t go over 5,000 characters.
- Job titles and phone numbers come from Microsoft’s directory, not from the plugin.

1. In **Settings** → **Microsoft 365**, scroll down to **Mail flow rule (no add-in)**.
2. Choose the template and, as the mode, **Test (log only, change nothing)**.
3. Press **Generate PowerShell script** and **Download .ps1**.
4. Give it to whoever manages Exchange, to run it. If the test goes well, repeat with **Enforce (add the signature)**.

! Don’t use the rule and the add-in for the same people: they’d get two signatures.
