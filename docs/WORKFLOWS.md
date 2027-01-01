# Workflows

**Updated:** 2026-10-25 — static JSON content + local CMS; Supabase only for newsletter subscribers.

---

## WF-01 — First-time setup

1. `npm install`
2. Copy `server/.env.example` → `server/.env` (all optional locally: Supabase for subscribe, SMTP for emails)
3. `npm run dev:all` → site http://localhost:5173, admin http://localhost:5174/admin

---

## WF-02 — Edit content in the CMS

1. `npm run dev:cms` (or `dev:all`)
2. Open http://localhost:5174/admin
3. **Events** → create an event (name, type, date) → open it → fill tabs (basics, tracks, sponsors, hosts, partners, prizes, schedule, speakers, judges, hosted by, volunteers, associated, people, links, photos, videos)
4. **Sponsors & Partners** → companies + logos. **People** → directory + role assignments
5. Every save writes `data/` and rebuilds `client/public/data` + `client/public/images` immediately
6. Check the public view at http://localhost:5173 (run `npm run dev` or `dev:all`)

Tips: set assignment status to **confirmed** or it won't show publicly. Toggle `isPublished` on basics to show/hide the event.

---

## WF-03 — Publish to production

```bash
npm run publish:content -- "Add Bay Builders hackathon"
```

Runs `build:data`, stages `data/ client/public/data client/public/images`, commits, and pushes `main`. Vercel redeploys automatically.
(Code changes are committed normally; this script only stages content.)

---

## WF-04 — Add photos to an event gallery

1. Event → **photos** tab → paste/upload images (sequential naming → `images/events/{event-name}/1.jpg, 2.jpg…`). Any number at once; photos over 3 MB are shrunk in the browser first (longest side 2560 px). iPhone HEIC files must be saved as JPG first. Photos that fail are listed by name and the rest still upload
2. Or drop files into `data/images/events/{event-name}/` by hand, then use **Sync gallery** (`entity: "sync_gallery"`) to renumber and import them into `photos`
3. To reorder, drag a photo (the page scrolls at the top and bottom edges), use its arrows or type its position
4. Short videos: the **Videos** tab. MP4, MOV or WebM, up to 50 MB each. They are kept in git, so keep them short

---

## WF-14 — Change the home page

CMS → **Home page** → change the numbers, photo box, featured sponsors and partners (up to 8), community moments (up to 6), short videos (up to 3) and featured events → **Save**. Then publish as usual.

---

## WF-05 — Send invites, certificates, sponsorship emails (CMS)

1. Settings → configure SMTP (Gmail app password or Brevo SMTP key) — or set it in `server/.env`
2. Settings → edit email templates (placeholders like `{{person_name}}`, `{{event_name}}`); upload pitch-deck PDF for sponsorship emails
3. People (or an event's People tab) → **Send email** → choose kind + event → preview → send
4. Certificates attach a PDF generated from the template's certificate text; judge/speaker kinds need a hackathon or pitch event

---

## WF-06 — Newsletter subscribe (production)

1. Run [`supabase/schema.sql`](../supabase/schema.sql) in the Supabase SQL editor
2. Set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` on Vercel
3. Footer form → `POST /api/subscribe` → `subscribers` table

---

## WF-07 — Request forms (Get Involved page)

1. Visitor picks one of the options under "Work with us" (become a sponsor or partner, individual involvement, or contact us) and fills in its form. Card text and form fields are in `client/src/lib/work-with-us.ts`; the "Work with us" deck window and its PDF use the same text
2. `POST /api/requests` → Zod validation → HTML email to `NOTIFY_EMAIL`
3. Nothing is stored. Without SMTP env, the payload is only logged

---

## WF-08 — Deploy (Vercel)

1. Push to `main` (Root Directory `.`)
2. Vercel runs `npm run build` = `build:data` → client Vite build → copy to `dist/`
3. `api/index.ts` serves only health/subscribe/requests
4. Env: Supabase + SMTP vars (see `server/.env.example`)

---

## WF-09 — Public visitor views an event

1. `/events` reads `/data/events-index.json`, splits upcoming / past by local date+time
2. `/events/:slug` reads `/data/events/{slug}.json`
3. Empty sections are omitted

---

## WF-10 — Add a new content field (developer)

1. `server/src/data/types.ts` — add to the interface (+ default in `emptyEvent` / `DEFAULT_*`)
2. `server/src/data/normalize.ts` — default for old files
3. `server/src/cms-routes.ts` — accept it in the Zod schema / `entity` case
4. `client/src/pages/admin/*` — form input
5. `server/src/data/repository.ts` — include in `buildPublicEventDetail` / `buildPeoplePublic` **only if public**
6. Public page in `client/src/pages/` — render it
7. `npm run build:data`, type-check, update `docs/CONTENT_SCHEMA.md`

---

## WF-12 — Create a sponsor package / pitch deck

1. For one event: Events → **Manage** → **Sponsor packages** tab. For a generic package: **Sponsor Packages** in the menu
2. Fill in the title, date, time and venue. Leave parts blank, give only a month or a range, or mark them as a target. Add a cover picture
3. Open each **section** and fill it in: texts, expected audience, past turnout (any number of events, from your list or written by hand, each with its own boxes), community recap, past sponsors, community partners, photos, past links. Add, reorder, hide or remove sections; empty ones stay off the deck. Any section, and the deck title, can have any number of links. Any section can have photos at its top, in between, at the bottom or beside it, and a photos section can go anywhere in the deck. **Background** has plain, gradient and pattern styles, any color and any picture, with a live preview of the deck
4. For each tier or add-on: name, amount, distribution (prizes and operation costs, or **Custom distribution** with your own names and percentages), benefits and optional sub-tiers with the same fields. **Offer a custom sponsorship** is on by default. Then the contact text, emails and LinkedIn
5. **Preview deck** and **Download PDF** include unsaved changes
6. Tick **Show in public** (in the editor or directly in the list; untick to hide it again), then `npm run publish:content`
7. Send sponsors `/packages/{slug}`, or the PDF. They can also press **Download PDF** on that page. Sponsors pick one tier, sub-tier or custom sponsorship, plus any add-ons, and the email draft lists them. At the bottom of every event page, "Want to sponsor this event?" links to that event's deck, or to `/packages` when it has none. `/packages` shows the generic deck and lists the event decks

---

### Decks made by other people

`/pitch-deck-create` has the same editor for anyone who knows the address; no page links to it. Everything stays in the visitor's browser tab: nothing is uploaded or saved, and the only result is the PDF. Keep it that way: no API calls and no link to it.

---

## WF-13 — Fill an event from its page (Sync)

1. **Add Event**, or **Manage** → **Basics**. Under **Event page links** pick the source (Luma, Eventbrite, one from Settings, or **Other…** and type a name) and paste the address. Add as many links as needed
2. Press **Sync** on a link. Empty fields are filled; what you wrote stays, with the page's version offered next to it
3. Or write the description and press **Sync from description**; or open **Paste text or use a CSV / Excel file**
   Rules, submission and judging texts fill their own boxes. A person's job title is never saved; their organization is only a choice from saved or found companies
4. Check **Found by sync** (sponsors, hosts, judges, schedule…), then save the event. Only ticked rows are added
5. Sync again any time: what is already on the event is skipped, and companies and people are matched to saved ones by name, website, LinkedIn or email
6. Add logos and pictures by hand

More sources for the list: **Settings → Event link sources**.

---

## WF-11 — One-time export from old Postgres (historical)

1. `DATABASE_URL` in `server/.env` (encode `@` as `%40`)
2. `npm run export:data` → writes `data/` + images
3. `npm run cleanup:supabase` → drops content tables, keeps `subscribers`
