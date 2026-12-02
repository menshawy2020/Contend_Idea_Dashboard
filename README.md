# Creative Content Studio

Personal content-idea dashboard (ideas, scripts, production status, calendar, analytics).

- **Hosting:** GitHub Pages (static files in this repo, no build step)
- **Data:** Supabase project `creative-content-studio` (tables `ideas`, `reports`, `app_settings`), protected by Row Level Security. Only emails in `app_members` can read or write.
- **Sign-in:** email link / 6-digit code (Supabase Auth)
- **Daily ideas:** a scheduled Claude task appends 10 new ideas every morning (Cairo time) and never edits existing ones.

Saving: the dashboard sends only the fields that changed (`ccs_patch_idea`), compared with the copy the screen started from, so an old tab or the laptop helper cannot undo each other's edits. Restore never deletes ideas or reports missing from the file and keeps a safety copy in the browser first; Merge never overwrites existing ideas.

Planner (`planner.js`, `planner.css`): shoot/publish calendar, coming up, status counts, script editor and hook library.

Files: `index.html` (layout + styles), `app.js` (dashboard), `auth.js` (sign-in + Supabase storage), `config.js` (public project URL and publishable key).
