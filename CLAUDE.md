# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # Start dev server (Next.js)
npm run build     # Production build
npm run start     # Run production build locally
npm run lint      # ESLint

# Stock price updater (runs continuously, needs API_URL + API_SECRET_KEY in the environment)
pip install -r scripts/requirements-updater.txt && python scripts/price_updater.py
```

The site has no tests. The updater and database functions do (nothing touches the live project):
`python scripts/test_price_updater.py`, `python scripts/test_signup_mailer.py`, and `supabase/tests/*.sql` on a throwaway local Postgres database.

## Architecture

**Stack:** Next.js 16 (App Router), TypeScript, Tailwind CSS v4, Framer Motion, Supabase (Postgres + Realtime + Auth), Chart.js.

### App structure

All pages live under `src/app/` using the App Router. Every page is a `'use client'` component. Global layout (`src/app/layout.tsx`) wraps everything in `<AuthProvider>` → `<Navbar>` → `<main>` → `<Footer>`.

Pages: `/` (home), `/about`, `/credibility`, `/courses`, `/chapters`, `/medical`, `/partnerships`, `/simulator`, `/competition-rules`, `/auth`, `/set-password`, `/account`, `/settings`.

### Auth

`src/contexts/AuthContext.tsx` provides `{ user, session, profile, authLoading, signOut, refreshProfile }` via `useAuth()`. It initializes from Supabase's `getSession()` and listens for changes with `onAuthStateChange`. The `profiles` table (separate from `auth.users`) stores `full_name`, `email`, `photo_url`, `dob`.

**Dark mode** is set via a blocking inline script in `<head>` (`DarkModeScript.tsx`) that reads `localStorage.darkMode` before paint. The `dark` class is toggled on `<html>`. Never use `prefers-color-scheme` — the site always defaults to light unless the user has explicitly toggled.

### Supabase tables

- `stocks` — market data, updated by the Python script. Browsers read it through `/api/stocks` and `/api/prices`, not directly.
- `stock_history` — per-symbol JSONB array of `{ date, price }` objects, capped at 5 years.
- `game_state` — per-user portfolio simulator state (`cash`, `holdings` JSONB).
- `competition_teams`, `team_members` — teams of 1-2 with one shared portfolio per competition. Not readable from the browser; use `my_team()` and `get_team_leaderboard()`.
- `portfolio_log` — every trade, split, dividend, merger and reset, for a player (`uid`) or a team (`team_id`). Written only by the functions below. A team's cash and holdings can always be rebuilt from it (`_replay`), which is how corrected prices work, so never change a team's portfolio without logging it through `_record`.
- `company_events`, `mergers`, `trade_corrections` — Yahoo's dividend, delisting and ticker change notices; mergers entered by an admin; every admin correction. Not readable from the browser.
- `signups`, `member_links` — forms from the Google sign-up form, and each member's "Set your password" email and link. Not readable from the browser. They hold minors' details, so never log or expose them, and never keep anything about someone under 13.
- `pending_orders` — orders placed while the market is closed. The updater fills them at the opening price.
- `price_feed_status` — one row: price freshness and trading hours. `stock_splits` — splits applied, plus reverse splits still paused (`applied_at` is NULL).
- `competition_portfolios` — pre-team competitions only. No longer written.
- `profiles` — user profile data linked to `auth.users` by UUID.
- `course_progress` — per-user curriculum progress (`completed` JSONB of lesson slugs per program, `last_program`, `last_lesson`). Created by `supabase/migrations/20261207_course_progress.sql`.

RLS is enabled on all tables. `stocks` and `stock_history` are public read. `game_state` and `profiles` are user-scoped. The Python updater uses the `SUPABASE_SERVICE_ROLE_KEY` (bypasses RLS).

**Portfolio writes go through database functions only** (`supabase/migrations/20261224_02_trading_and_teams.sql`; the rules are listed at its top): `place_trade`, `cancel_order`, `reset_portfolio`, and the `admin_*` functions. Dividends, mergers, delistings, the nightly price check and trade corrections are in `20261225_01_company_events_and_checks.sql`. Competitions have no resets and minimums of $2 and $30 million (`competitions.min_price`, `min_market_cap`); the main game has neither rule. Never write portfolios from the browser, and do not re-add write policies or grants on them. Leaderboards must never return real names. `scripts/schema_master.sql` predates this, so run the `20261224_*` and `20261225_*` migrations after it, in order; `20261224_03_` only after the app is deployed.

### Team sign-ups

Google Form (`server/google-form/Code.gs`) → `/api/signups` (signed with `SIGNUP_FORM_SECRET`) → `receive_signup()`, which adds the team or holds it for an admin (`AdminSignups.tsx`). `scripts/signup_mailer.py` then creates each account through the login service and emails a link to `/set-password#<token>`. Links work once, for 7 days; only their SHA-256 hash is stored, and only setting the password uses one up. The rules are in `supabase/migrations/20261225_02_signups.sql`.

`src/lib/server/adminApi.ts` uses `API_SECRET_KEY`, which skips every access rule. Import it only in route handlers.

"Forgot password?" on `/auth` also ends at `/set-password`, as `#reset-<token hash>`. Its email is `public/email/recovery.html`, which the login service on our own server loads. The Supabase project does not use that template, so there the link only signs people in.

### Hosting

The live site is still on Vercel and Supabase. `server/` holds everything for the move to one Azure server; read `server/README.md` first. The browser API address (`NEXT_PUBLIC_SUPABASE_URL`) is also what the Content-Security-Policy allows, and both are fixed at build time.

### Simulator page

`src/app/simulator/page.tsx` is the most complex page. It:
1. Loads the full stock list once from `/api/stocks`, caching it in `localStorage`.
2. Refreshes prices every minute from `/api/prices?since=<as_of>`, which answers with only the time when nothing is new. Both routes (`src/lib/marketFeed.ts`) are shared by all visitors through the cache in front of the site, so they must never return per-user data. Do not go back to Realtime for prices.
3. Checks the player's portfolio, team and orders once a minute while the page is visible. It uses no Realtime channels, because Supabase limits how many can be open at once.

**Critical pattern for Supabase Realtime in `useEffect`:** Always declare the channel variable in the outer `useEffect` scope (not inside the async loader), then assign it during the async work. Return the cleanup `() => supabase.removeChannel(channel)` from `useEffect` directly — not from the async function — otherwise React never registers the cleanup and Supabase throws on remount.

### Styling

Tailwind v4 is used with a custom theme defined in `src/app/globals.css` via `@theme {}`. Color tokens:

| Token | Value | Alias |
|---|---|---|
| `primary` | `#2b4224` | `forest` |
| `primary-light` | `#3d6133` | `sage` |
| `mint` | `#8eba7e` | — |
| `secondary` / `gold-light` | `#c9ccb4` | — |
| `cream` | `#edf0e4` | — |
| `charcoal` | `#1c1f1a` | — |
| `warm-white` | `#f5f6f0` | — |

Fonts: every token (`font-serif`, `font-sans`, `font-mono`) maps to Montserrat. Do not use italic text anywhere on the site.

Two glassmorphism classes for the navbar: `.glass-nav` (default) and `.glass-nav-scrolled` (after scrolling 20px). Both have dark overrides.

### Navbar centering

The navbar uses Framer Motion. **Do not use Tailwind's `left-1/2 -translate-x-1/2` pattern alongside Framer Motion** — Framer Motion's inline `transform` overrides the Tailwind transform class. Instead use `style={{ left: '50%', x: '-50%' }}` on `motion.nav` so Framer Motion composes both values into a single transform.

### USMap component

`src/components/USMap.tsx` contains all 50 states + territories as inline SVG path data (~1800 lines). Many path entries have empty `code` and `name` (sub-paths for states with disconnected regions). Use array index as key fallback: `key={state.code || state.name || idx}`.

**Do not use `whileHover={{ scale }}` on `motion.path` elements** — scaling an SVG path from its bounding-box center doesn't align with the geographic shape, making highlights visually inaccurate. Use CSS `transition: fill` instead, which follows the exact path boundary.

### Shared components

- `RevealOnScroll` — Framer Motion `whileInView` wrapper with `viewport={{ once: true }}`.
- `PageHero` — standard hero section with eyebrow label, large serif title, description.
- `SectionHeader` — reusable section label + title + subtitle block.

### Stock price updater (Python)

`scripts/price_updater.py` prices every Nasdaq company stock and S&P 500 stock (`scripts/sp500.txt`, updated by hand) from Yahoo's bulk quote endpoint every 5 minutes in market hours. After each pass it fills waiting orders, applies stock splits, dividends and mergers, recalculates portfolio values and closes shorts past the limit; after the close it saves `stock_history`. At 10 PM Central it reprices the day's team trades with Yahoo's one-minute prices. Trading stops if it stops for 15 minutes. `scripts/update_prices.py` is the retired version.

### Simulator subdomain

The simulator is served at `simulator.brightsidefinance.org` from this same app. `src/proxy.ts` (Next 16's renamed middleware) rewrites that host's `/` to `/simulator`, redirects its other paths to `www`, and redirects `www…/simulator` to the subdomain. Localhost and Vercel preview hosts are untouched. Link to the simulator with `SIMULATOR_URL` from `src/lib/site.ts` (it is `/simulator` in dev). On `*.brightsidefinance.org` the Supabase session is kept in chunked cookies scoped to the root domain (`src/lib/supabase.ts`), so login carries across subdomains. Sign-in from the simulator uses `/auth?next=simulator`.

### Competition rules

`/competition-rules` must say the same as the official rules document. If a rule changes, change the page, the database functions and the document together.

### Editorial layout

Home, Medical and Partnerships use the shared section blocks in `src/components/Editorial.tsx`: `EditorialHero`, `IntroBlock`, `QuoteBand`, `NumberedList`, `Split`, `ThreeUp`, `FAQ` and `CTABand`. Each follows the pattern eyebrow, then serif headline, then short body.

### Curriculum

Lesson content lives in `src/data/curriculum/` (one file per program, typed by `types.ts`). Lesson pages are statically generated at `/courses/[program]/[lesson]`. `useCourseProgress()` (`src/lib/courseProgress.ts`) keeps progress in localStorage and, for signed-in users, syncs it to `course_progress` (merging guest progress on sign-in). `/courses` shows a "continue where you left off" card from that state.
