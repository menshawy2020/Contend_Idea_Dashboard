# Creative Content Studio

Personal content-idea dashboard (ideas, scripts, production status, calendar, analytics).

- **Hosting:** GitHub Pages (static files in this repo, no build step)
- **Data:** Supabase project `creative-content-studio` (tables `ideas`, `reports`, `app_settings`), protected by Row Level Security. Only emails in `app_members` can read or write.
- **Sign-in:** email link / 6-digit code (Supabase Auth)
- **Daily ideas:** a scheduled Claude task appends 10 new ideas every morning (Cairo time) and never edits existing ones.

Files: `index.html` (layout + styles), `app.js` (dashboard), `auth.js` (sign-in + Supabase storage), `config.js` (public project URL and publishable key).
