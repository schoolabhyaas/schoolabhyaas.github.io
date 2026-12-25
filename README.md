# Abhyaas

Class 6 quiz site. The files in the root folder are the site (GitHub Pages). Accounts, scores, coins and Live Quiz are kept in Supabase.

- `cloud.js`: sign-in (username, Google, email) and the connection to Supabase
- `local.js`, `demo.js`: guests and demo mode, kept only in the visitor's browser
- `aa.js`: sidebar and page tools
- `intro.js`: welcome tour for a first sign-in
- `anim.js`: animations (none in the Admin panel)
- `server/`: the Supabase Edge Function `api` and the `live_get` database function

No names, passwords or scores are stored in this repository. The earlier site is in the `previous-login-version` branch.
