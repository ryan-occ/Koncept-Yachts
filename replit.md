# Koncept Yachts

Single-user yacht exterior-refit studio, built from the Koncept Kits (car body kit) app. **Draw first, render once:**

1. **Build** — pick builder, model and year, refit style, refit parts (exposed carbon or hull colour), hull and
   superstructure colours, deck finish, glazing and underwater lights. Autosaves.
2. **Drawings** — 4 orthographic AI line drawings (profile, bow, stern, deck plan) at *high* image quality (`DRAWING_QUALITY`).
   The profile is drawn first and the other three are matched to it. Tick views, write notes, redraw.
3. **Approve** — locks the drawings to the exact build config. Changing the build afterwards marks
   them out of date and blocks renders/export until new drawings are approved.
4. **Renders** — *high*-quality photos made from the approved drawings: profile/bow-on edit the matching
   drawing in place; 3/4 angles use the drawings as geometry references.
5. **Export** — production ZIP: approved drawings, renders, spec sheet PDF, BOM CSV, part specs,
   dimensioned per-part PDF/SVG sheets.

## Yacht library

The **Yacht profile** card under the yacht picker keeps what the app learns about each yacht, saved in Postgres
(the code still calls it the "vehicle" library; *make* = builder):

- **Research this yacht** asks `TEXT_MODEL` (with web search when the model supports it) for the version or series,
  build years, length overall, beam, air draft and draft, signature design details and year-to-year changes, with sources.
- Researched profiles are drafts: check them, correct them with **Edit**, then **Verify**. Only verified
  profiles are added to drawing prompts. Editing or researching again turns a profile back into a draft.
- **Reference photos** of the stock yacht (profile, bow, stern, 3/4) are sent with each yacht drawing once the
  profile is verified. This is the most reliable way to get a yacht right.
- **Add a yacht not in the list** adds any builder, model and year to the menus and researches it.
- The built-in builder/model list (`shared/catalog.ts`) is a starting point; its year ranges are approximate.
  There is no public register to check for new models (the car app's weekly NHTSA check was removed), so add
  new yachts by hand.

## Run on Replit

1. Click **Run** to start the **Start application** workflow (`npm run dev`) on port 5000.
   Express serves the API and Vite serves the React UI through the same port.
2. This workspace has **PostgreSQL** configured through `DATABASE_URL`. Tables are created on start.
3. `OPENAI_API_KEY` is not configured: the app currently runs in **mock mode**
   (clearly labelled placeholder images, no AI charges). Real image generation requires an
   OpenAI key in Replit Secrets and image/text model names available to that account.
   Restart the workflow after changing secrets or model settings.
4. Set the `PASSCODE` Replit Secret to exactly six digits to enable the page access gate.
   Production startup requires it; the existing `SESSION_SECRET` signs the 12-hour login cookie.
5. For a fresh checkout, install dependencies with `npm ci`. The test runner uses Vitest 4
   because the imported Vitest 3 dependency included a package blocked by the package security policy.
6. Publishing configuration is present: build `npm ci && npm run build`, run `npm start`.
   When publishing, choose **Reserved VM**, not Autoscale: drawing and render jobs run inside the
   server process, and Autoscale can stop or duplicate it between requests, losing jobs in progress.

## Settings (Secrets / env)

| Variable | Default | Purpose |
|---|---|---|
| `PASSCODE` | — | Six-digit page access code; required in production |
| `SESSION_SECRET` | Replit Secret | Signs secure access-session cookies |
| `OPENAI_API_KEY` | — | Required for real images |
| `DATABASE_URL` | — | Postgres; without it builds live in memory and vanish on restart |
| `IMAGE_MODEL` | `gpt-image-2.5-sunburst` | Same model the Koncept Kits app uses |
| `TEXT_MODEL` | `gpt-6-luna` | Estimates part dimensions when part drawings are made, and researches yacht profiles |
| `DRAWING_QUALITY` | `high` | `low` / `medium` / `high`; higher quality can cost more per image |
| `RENDER_QUALITY` | `high` | Render image quality |
| `DAILY_IMAGE_LIMIT` | `60` | Hard cap on images per UTC day |
| `AI_MODE` | — | Set to `mock` to force placeholder images |
| `PAINT_LIBRARY_URL` | — | Koncept Paint's published address (`https://…`), for its paint library |
| `PAINT_LIBRARY_KEY` | — | Same value as Koncept Paint's `PAINT_LIBRARY_KEY` (32+ characters) |

## Koncept Paint library

The **Koncept Paint library** group under **Paint** lists the paints saved in the Koncept Paint app.
Picking one copies its name, colour (and second colour for colour-shift paints) and finish
description into the build, so renders don't depend on Koncept Paint being awake, and changing or
removing the paint there doesn't change existing builds. The finish is added to render prompts
and the spec sheet. The list is cached for a minute; **Refresh library** asks again.

## Layout

- `server/` — Express API (`routes.ts`), workflow + jobs (`studio.ts`), OpenAI wrapper (`ai.ts`),
  storage (`store.ts`: Postgres or in-memory), prompts (`domain/prompts.ts`), export (`export/`),
  yacht library (`vehicles/`: storage, AI research, routes).
- `shared/` — build config schema (`schemas.ts`, `types.ts`), yacht catalog, refit styles and finishes (`catalog.ts`).
- `client/` — React UI (Vite). In dev, Vite runs inside the Express process on the same port.

## Commands

- `npm run dev` · `npm test` · `npm run typecheck` · `npm run build` · `npm start`
