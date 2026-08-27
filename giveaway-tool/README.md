# Community Raffle

A two-page raffle/giveaway tool:

- **`/` (public)** — community members enter an X username + wallet address to join a live raffle. Once it ends, winners are drawn automatically and their X usernames are shown publicly (wallets stay private).
- **`/host` (password-only, that's you)** — create raffles (name, end time, number of winners), see every raffle, view the full entry list, and once a raffle ends, see + export winner wallet addresses as CSV.

No database to set up — it uses **Netlify Blobs**, which comes free with any Netlify site.

## How winner selection works

Nothing runs on a timer. Every time the giveaway list is loaded (by anyone, host or participant), the server checks: has this raffle's end time passed, and does it not have winners yet? If so, it draws winners right then using a cryptographically random shuffle, and **saves them permanently** — so the first person to load the page after the deadline triggers the draw, and it can never be re-run or changed after that.

## Deploy on Netlify (recommended: via GitHub)

Functions need `npm install` to run at build time, so **use a GitHub repo connected to Netlify** rather than dragging a zip into the dashboard (drag-and-drop deploys skip the build step).

1. Push this folder to a new GitHub repo.
2. On [app.netlify.com](https://app.netlify.com), click **Add new site → Import an existing project**, and pick the repo.
3. Build settings should auto-fill from `netlify.toml` (publish: `public`, functions: `netlify/functions`) — just click **Deploy**.
4. Once the first deploy finishes, go to **Site configuration → Environment variables** and add:
   - `HOST_PASSWORD` — the password only you will use to log into `/host`.
   - `TOKEN_SECRET` — any long random string (this signs your host login session). Example: run `openssl rand -hex 32` locally, or mash the keyboard for 40+ characters.
5. Go to **Deploys → Trigger deploy → Clear cache and deploy site** so the functions pick up the new env vars.
6. Visit `your-site.netlify.app` for the participant page, and `your-site.netlify.app/host` to log in and create your first raffle.

That's it — no database, no signup elsewhere.

## Local testing (optional)

If you want to test before deploying:

```bash
npm install -g netlify-cli
npm install
netlify dev
```

This runs the functions and static site together locally (Netlify Blobs works in `netlify dev` too).

## What could slow things down later

- **Losing `TOKEN_SECRET`**: if you ever change it, every existing host login is invalidated (you'll just need to log in again — no data is lost).
- **Multiple people knowing `HOST_PASSWORD`**: anyone with it gets full host access. Rotate it in the env vars if you ever suspect it leaked.
- **Very large raffles** (thousands of entries): Netlify Blobs stores each raffle's entries as one JSON list, which is fine into the thousands but isn't built for millions of entries — not a concern at community scale.
- **Wallet format checking**: the join form only sanity-checks that the wallet address is a plausible alphanumeric string — it doesn't verify it's a real address on a specific chain. Fine for an MVP; worth tightening if you want to enforce one chain strictly.

## Roadmap ideas for later

- Per-giveaway custom rules/description text.
- Optional "verify you follow @yourhandle" step before joining.
- Discord/Telegram bot announcement when a raffle ends.
- Delete/edit a raffle from the host dashboard.
