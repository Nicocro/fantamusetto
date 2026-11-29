# Fantamusetto

App for the Christmas *Verticale di Musetti*: declare musetti, parimutuel betting, voting, live reveal.

## How it works

| Phase (admin switches) | What people can do |
|---|---|
| **aperto** | Register/edit their musetti (photo, butcher, description, "dichiarazione di guerra"); place bets |
| **cottura** | Nothing changes: bets and entries frozen |
| **degustazione** | Rate every musetto 1–10 on Sapore, Consistenza, Appiccica, Aspetto (editable until the reveal) |
| **rivelazione** | Admin taps through the reveal; every phone (and the TV) follows within ~2.5s |

- **Betting:** everyone gets 100 credits. The whole pot is split among those who backed the winner, in proportion to their stake. If nobody backed the winner, the best-ranked musetto that has bets counts as the winner for payouts.
- **Score:** each voter's 4 criteria are averaged (equal weights), then averaged across voters. Tie-break: Sapore.
- **Special prizes:** best per criterion, excluding the overall winner.
- **Identity:** each person has a personal link `/?p=<token>`. The admin creates people and sends links from the Admin tab.
- The server enforces every rule (credit cap, phase locks, ownership). Scores are never sent to phones before the reveal step that shows them.

## Deploy (once, ~10 minutes)

1. Put this folder in a GitHub repo, then in Vercel: **Add New → Project → import the repo**. The defaults (Vite) are correct.
2. In the Vercel project: **Storage → Create Database → Upstash (Redis)**, free plan, and connect it to the project. This adds the `KV_REST_API_URL` / `KV_REST_API_TOKEN` env vars automatically.
3. **Settings → Environment Variables:** add `ADMIN_KEY` = a long random string (e.g. `openssl rand -base64 18`). This is your admin password.
4. **Redeploy** so the variables take effect.
5. Open `https://<your-app>.vercel.app/?p=<ADMIN_KEY>` on your phone → Admin tab → set your name, add friends, tap **Invia link** for each.
6. Everyone opens their link, then Share → **Aggiungi a schermata Home** (iPhone: Safari; Android: Chrome menu).

## Local dev

```bash
npm install
npm run dev     # http://localhost:5173/?p=admin-dev  (in-memory data, resets on restart)
```

## Code map

- `lib/logic.js`: scoring, parimutuel, reveal sequence (pure functions)
- `lib/api.js`: all actions and permission and phase checks
- `lib/db.js`: Upstash Redis, or in-memory storage when there are no env vars
- `api/rpc.js`, `api/photo.js`: Vercel functions
- `src/`: React UI (`screens.jsx`: musetti/bets/vote/admin; `reveal.jsx`: the show)
