---
title: Add your team
menu: People and groups
summary: Users, access, details in bulk and groups.
lead: Each person is a WordPress user. The plugin takes the name and email from there, and you complete the rest.
---
! The email of the WordPress user must be *the same* as the person’s mailbox. That’s how the plugin knows where each signature goes.

## Decide who can have a signature {#access}

1. Open **Settings** → **Frontend**.
2. Tick **Enable frontend access**. Your team gets a simple page on your website, without the WordPress dashboard.
3. Under **Roles with access**, tick the role your team has. Usually it’s *Subscriber*.
4. Press **Save** and copy the address shown. That’s the one to give your team.

> Do customers register on your website? Don’t tick the role they have: they could create signatures too. Give your team a different one.

## Load everybody from a spreadsheet {#import}

1. In your spreadsheet, use one row per person. The first row holds the headings: email, full name, job title, phone, group.
2. Download it as CSV.
3. In the plugin, open **Groups** → **Import profiles (CSV)** and press **Choose a CSV file**.
4. Check what each column is. If first and last names are together, choose **Display name**.
5. Tick **Create groups that do not exist yet** and, if those people have no user yet, **Create a WordPress user for unknown email addresses**. Choose the role with access.
6. Press **Dry run**. You’ll see what would change, and nothing is touched.
7. If it looks right, press the import button.

![import](Import profiles: the file team.csv with its columns already recognised)

Empty cells don’t erase anything, so you can import the spreadsheet again when details change.

## Or add people one by one {#one}

Create them in WordPress → __Users__. Then, in **Team**, open the person’s menu and press **Edit profile** to add their job title, phone and photo.

They can also do it themselves: [[details]].

## Organise them in groups {#groups}

A group is a department or an office. It’s good for three things:

- Giving a template to that group only. Choose it in **Assigned template (optional)**: whoever joins the group gets their signature without you doing anything else.
- Showing a banner only in their signatures.
- Using another legal notice: for example, for the office in another country.

Create them in **Groups** → **New group** and add the **Members** there.

> People who already have a finished signature of their own keep it as their main one. The group’s shows up in their list, and you can make it the main one with **Assign a template**.

## Add your own fields {#fields}

Do you need a licence number or an extension? In **Settings** → **Profile fields**, press **Add custom field**. It shows up in everyone’s profile and you can use it in signatures.

If another plugin already keeps something, choose **Existing user data** and type the name of the field. Nobody has to enter it twice.

## Approve changes of email {#address}

If someone changes their email address *on their own*, the plugin stops sending them the signature until you approve it. This keeps a company signature out of a stranger’s mailbox.

![address](The filter for addresses to approve, and the person who changed theirs)

In **Team**, press **Address to approve**. If you recognise the address, open the person’s menu and press **Approve this address**. When you change it yourself, there’s nothing to approve.
