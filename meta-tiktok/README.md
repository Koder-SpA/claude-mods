# Meta & TikTok apps

Sets up the Meta and TikTok developer apps of a project and connects client
accounts to them: Pages, Instagram and WhatsApp on Meta, Login Kit and Content
Posting on TikTok. It works in the panels with you, reads before it changes
anything, and leaves passwords, codes and final approvals to you.

## Install

```
/plugin marketplace add Koder-SpA/claude-mods
/plugin install meta-tiktok@koderspa
/reload-plugins
```

## Use

```
/meta-tiktok:apps-meta-tiktok
```

It reads the project data from the repo first and asks only for what is missing.

## What it covers

- **Meta app setup:** use cases, webhook fields, Facebook Login for Business
  configuration, WhatsApp Embedded Signup and coexistence fields, business
  verification, the limits of an unpublished app, and App Review.
- **Connecting a client's Pages, Instagram and WhatsApp:** include the business
  portfolio in the grant or `/me/accounts` omits the Page; one WhatsApp provider
  per number.
- **TikTok for Developers:** URL-prefix verification, Login Kit, Share Kit,
  Content Posting, webhooks, sandbox target users, and import to production.

## Guardrails

- It never types passwords, 2FA codes or CAPTCHAs.
- It never publishes, submits for review or accepts terms without your explicit go.
- It never prints secrets; it tells you which env var to paste them into.
- It reads a panel before changing it.

The skill text is written in Spanish.

## License

MIT. See [LICENSE](./LICENSE).
