# rodent-link

## Handover
_Written 2026-12-26. Repo is public: keep this file free of secrets._

### Goal
A private two-user site on port 2030 with one login for `/chat`, `/music`, `/pictures` and `/space`. The user wants it cyber secure.

### Done
- Login (forced password change on first use, per-IP brute-force limits), WebSocket chat, music pool with uploads and albums, three.js grass plane.
- Styled with the user's `/motion` and `/ui1` skills.
- 2026-12-26: Rodent Link hub, four apps with their own tabs, Rodent Music redesign (tags, covers, custom player). Parsing of uploads was security reviewed; 2 memory crashes found and fixed.
- 49 tests passed (`npm test`).
- Added: `/account`, `POST /logout-all`, `data/covers/`, packages `music-metadata`, variable font Anuphan.
- Not yet reviewed: the tag-parsing fix (`safeToParse`), and no general code review of the redesign. No favicon (404). Headless Chromium checks passed before the security fixes and Cloudflare changes.
- Security review found 7 issues, all fixed. Code changed after the review has not been reviewed.
- Live at https://rodent.achinhchin.com; public HTTPS login page and HTTP redirect verified.

### Pending
1. `marmot` still has the first password on the public site: the user should log in and change it.
2. Commit and push once the user picks a destination (nothing is committed yet).
3. Watch the first real auto-update after a teammate push (only tested on a scratch repo).

### Decisions
- Stay inside this folder; touch no other repo (user's instruction). Service files in `~/.config/systemd/user/` and scripts in `~/.local/bin/` were created for the services the user asked for.
- Usernames `marmot` and `chinchila` (user's spelling; repo description says "chinchilla").
- User chose to keep their original first password instead of random temporary ones.
- Auto-pull only when there is no conflict; on conflict do nothing.

### Live environment
- Host `cedt-chin-rd`. Cloudflare tunnel (system `cloudflared`, routes set in the dashboard): rodent.achinhchin.com -> localhost:2030.
- `rodent-link.service` (user unit, Node `--permission`: reads this folder, writes `data/`).
- `git-autopull-rodent-link.timer` (every minute) runs `~/.local/bin/git-autopull`, then `~/.local/bin/rodent-link-deploy` after a pull.
- Logs: `journalctl --user -u rodent-link` and `-u git-autopull-rodent-link`.
- `.env` (ignored) holds `INITIAL_PASSWORD`, `ALLOWED_HOSTS`, `TRUST_CLOUDFLARE`. `data/` (ignored) holds users, chat, music and pictures.

### Open questions
- Commit to the user's fork `achinhchin/rodent-link`, or a branch on `Bluecatv1/rodent-link`?
- `chinchila`'s password has been changed since setup: was that the user or their teammate? (unverified)

### Cautions
- Cloudflare caches .css/.js for 4 hours, so pages use `/v/<hash>/` addresses. The hash is set at startup: restart after editing `public/`. Imports inside scripts must be relative.
- Never commit `.env` or `data/`, and never write the password into tracked files.
- Restarting the server logs everyone out.
- Anyone with push access to the repo can run code on this host through auto-update.
- Untracked files here (including this one) make auto-pull skip if a pushed commit adds the same path.
- Do not delete `data/users.json`: it would reset accounts to the first password.
- Cloudflare's free plan caps uploads at 100 MB.

### Look (2026-12-26)
- Light washi-paper theme: earth tones, Mincho headings, red hanko seals, seigaiha waves on the login page and hub. Tokens are at the top of `public/app.css`; `--on-a` is the text colour on an `--a` fill.
- Shippori Mincho is in `public/fonts/` (OFL). The kanji file holds only 鼠話音写島私: to use another character, subset the font again (`pyftsubset`) and extend its `unicode-range` in `app.css`.
- The 3D island and its map keep their own colours; only the panels over it were restyled.

### Rodent Pictures (2026-12-26)
- Server `services/pictures.js`, page `public/pictures.{js,css}`, tests `test/pictures.test.js`.
- `img-src 'self'` blocks `blob:` previews. Day and description travel as headers because the body is the raw image.

### Rodent Space (2026-12-26)
- Server `services/space.js` keeps only what players change (`data/space.json`). Land, plants, items and animal paths are computed in the browser from `public/space/{land,life}.js`, so both players see the same world.
- A new file under `public/space/` must be listed in `src/static.js`.
- Not measured: frame rate on a real phone or computer (only software rendering was available). No emoji in the game: this computer has no emoji font.
