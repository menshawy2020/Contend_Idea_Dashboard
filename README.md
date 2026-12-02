# Creative Content Studio

Personal content-idea dashboard (ideas, scripts, production status, calendar, analytics).

- **Hosting:** GitHub Pages (static files in this repo, no build step)
- **Data:** Supabase project `creative-content-studio` (tables `ideas`, `reports`, `app_settings`), protected by Row Level Security. Only emails in `app_members` can read or write.
- **Sign-in:** email link / 6-digit code (Supabase Auth)
- **Daily ideas:** a scheduled Claude task appends 10 new ideas every morning (Cairo time) and never edits existing ones.

Saving: the dashboard sends only the fields that changed (`ccs_patch_idea`), compared with the copy the screen started from, so an old tab or the laptop helper cannot undo each other's edits. Restore never deletes ideas or reports missing from the file and keeps a safety copy in the browser first; Merge never overwrites existing ideas.

Planner (`planner.js`, `planner.css`): shoot/publish calendar, coming up, status counts, script editor and hook library.

Publishing (`publish.js`, `publish.css`, database `db/20261202_publish_items.sql`): finished videos dropped in `G:\Photography\Content-Studio\Ready to Publish` are picked up by the laptop helper, uploaded to the public `reels` bucket and listed on the Daily report page as "ready for review", with an editable Instagram and TikTok caption. Approve + time -> the helper schedules each platform through Buffer and follows it (scheduled / waiting for you to finish on the phone / published with link / failed). A video is identified by its content hash, platform states change only through `ccs_publish_platform` (compare-and-set), and the helper checks Buffer before any retry, so the same video is never scheduled twice on the same platform.

Files: `index.html` (layout + styles), `app.js` (dashboard), `auth.js` (sign-in + Supabase storage), `config.js` (public project URL and publishable key).
