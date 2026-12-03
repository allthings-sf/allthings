# Test instructions for CodeRabbit Verify

Verify's settings for this repository hold only a pointer to this file, so testers read the brief from their own pull request's checkout and each revision carries its own. Change the brief here, in the pull request whose behavior it describes; the settings don't change with it. They read:

> Before you plan or run any scenario, read `scripts/verify/instructions.md` from this pull request's checkout and follow the brief below its horizontal rule. It describes this revision: where the site is served, what to expect, and what can't be tested here. If the checkout has no such file, say so in the run summary and test only what the change itself shows. Don't submit anything to external services.

---

This is allthings, the site of a web developers' meetup, served at `http://127.0.0.1:8787` by `web/scripts/verify-serve.ts`. It runs the real Worker in workerd against core's seeded test database (`core/tests/seed.sql`), a small synthetic community, not the real one. Nothing reaches Cloudflare, and every restart starts from the same seed.

Start at `/`. Other pages: `/events`, `/talks`, `/people`, `/guide`, `/letter`, `/about`, `/coach`, `/code-of-conduct`, `/privacy` and `/rss`. An evening's page is its slug, such as `/2026-08-12-react-at-acme`, which has the fullest record (venue, hosts, talks and a recording); a person's page is `/people/<slug>`, such as `/people/ada-lovelace`. Every seeded evening is in the past, the one named `Upcoming meetup` included, so the home page shows no evening ahead. The draft evening, `Draft night`, should never be listed or found: its page, `/2026-09-01-draft-night`, answers 404.

This copy has no image store, so evenings show no photos and every person has the placeholder avatar: report a check that needs a real photo or portrait as inconclusive, not failed, and check layout, size and alt text instead. Canonical URLs, link previews, the feed and calendar files name the production site, `https://allthings.dev`, on purpose: check that they do, but don't follow them. Links to Luma, Discord and other outside sites are expected; don't follow them either.

Proposing a talk (`/propose`) can't succeed here, because only production keeps proposals: a complete proposal is checked field by field, then answered `503` with "This copy of the site doesn't take proposals." Check the form, its validation and that answer, not a successful submission. `/mcp`, the MCP server, takes POSTs only, so a browser's GET answers `405`. When a change touches layout, check desktop (1440 px) and mobile (390 px) widths, and the light and dark themes. Don't submit anything to external services.
