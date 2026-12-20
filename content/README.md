# Publishing an article

1. Add `content/articles/<slug>.md` with front matter (copy an existing article):
   `title`, `slug`, `date` (YYYY-MM-DD), `category`, `dek` are required.
   Optional: `updated`, `kicker`, `breaking: true`, `hero_stat`, `hero_stat_label`,
   `chart:` (list of `Label | number`), `chart_title`, `chart_note`, `sources:` (list of `Label | URL`),
   `draft: true` to hold it back.
2. Body is Markdown: `##` headings, lists, tables, `>` pull quotes,
   and callout boxes: `:::takeaways Title` / `:::watch Title` / `:::note Title` ... `:::`.
3. Run `npm run articles`, then `npm run og` (renders the 1200x630 share images into `intel/og/`). The first command writes `intel/<slug>.html`, the hero graphic, the Market Intel
   and homepage lists, `feed.xml` and `sitemap.xml`.
4. Commit and push to `main`; Vercel deploys in about 30 seconds.

Hand-built older pages that should appear in the lists go in `content/articles/legacy.json`.
