---
title: Where images are kept
menu: Images and storage
summary: On your website, or in an outside service.
lead: You don’t have to do anything. Logos and photos are kept on your website, in the WordPress media library.
---
! Don’t delete those images from the media library: they’d also disappear from emails you’ve already sent.

## When to use an outside service {#external}

If your company already has one, or if your website often changes address or host. The images stay put even when the website moves.

Any S3-compatible service will do: Cloudflare R2, Amazon S3, Backblaze B2, DigitalOcean Spaces, Wasabi and others. Get help from whoever handles technical matters, and have the bucket’s name and both keys at hand.

1. Open **Settings** → **Storage**.
2. Under **Driver**, choose **S3-compatible (R2, S3, Spaces, …)** and, below it, your **Provider**.
3. Enter the **Bucket**, the **Access key** and the **Secret key**.
4. In **Public URL base (optional)**, enter the address images are seen from. With Cloudflare R2 you can’t do without it.
5. Press **Test connection**. If it goes well, **Save settings**.

> The bucket’s content must be publicly readable. If it isn’t, people who receive your email will see broken images.

Images you’d already uploaded stay where they were and keep working.

## Without uploading anything {#urls}

With **External URLs only (no uploads)** nobody can upload files: each image is added by pasting its address. It suits companies with an image library of their own.
