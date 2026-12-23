---
title: Frequently asked questions
menu: Frequent questions
summary: Privacy, limits and what the plugin doesn’t do.
lead: What people usually ask before rolling it out to the whole company.
---
## Privacy and security {#privacy}

? Does the plugin read my team’s email?
   No. In Gmail it asks for a single permission, the one for settings, where the signature lives. In Outlook, the add-in puts the signature in the message being written and keeps nothing from it.

? Where is the data?
   In your WordPress. The plugin sends nothing to its authors. It only talks to the services you connect: Google, Microsoft or the outside storage.

? Can I tell who opens my emails or clicks?
   No. Signatures carry no tracking.

? Can an employee see someone else’s signatures?
   No. Each person sees only their own. Whoever manages the team can see and edit everyone’s, and it’s recorded in **Activity & status**.

## Using it {#use}

? Does it work with my host’s email, or with Thunderbird, Zoho or Yahoo?
   Yes, with [the personal link](invite): each person copies their signature and pastes it. Setting it up automatically is only for Google Workspace and Microsoft 365.

? Can I stop someone from changing their signature in Gmail or Outlook?
   Not entirely. In the plugin you can lock the design, but Gmail and Outlook let people change what’s in their own email.

? Do emails I’ve already sent change?
   The text doesn’t. If you replace or delete an image file, that image does change or disappear in old emails.

? Is there a limit on people?
   The plugin sets none. Large sends are done in parts, in the background.

? How many images can each person upload?
   Up to 100 MB each.

? Can we use it in Spanish and English at the same time?
   Yes. Each person sees the plugin in the language of their WordPress profile.

## Maintenance {#maintenance}

? What happens if I deactivate the plugin?
   Signatures in Gmail and those pasted by hand stay as they are. In Outlook, the add-in stops adding the signature. Your data isn’t deleted, not even if you remove the plugin: install it again and it’s all there.

? What if my website’s domain changes?
   Emails you’ve already sent get their images from the old domain, so keep it working for a while. After the move, check that the logo and photos show, send the signatures to Gmail again, upload the new manifest to Microsoft 365 and invite again anyone who pasted theirs by hand.

? What does my hosting need?
   An ordinary one will do: WordPress 6.0 or later and PHP 7.4 or later. Outlook also needs `https://`.
