# Agent guide — Crewbase Collective

**Read this first.** Works for Claude Code, Cursor, Copilot, Codex, or a human joining the project.
`CLAUDE.md` and `.cursor/rules/project-context.mdc` both point here, so this is the single source of truth for "how this repo works".

**Last full review:** 2026-10-25

---

## 1. What this project is (one paragraph)

Crewbase Collective is a community that runs hackathons, pitch competitions, workshops and mixers.
This repo is its **website** (public, on Vercel) plus a **local-only admin CMS** used to edit events, people and sponsor companies.
Content is **plain JSON files in `data/`** committed to git — there is **no content database**.
Supabase only stores newsletter email addresses. Request forms just send an email.

New to the code? Read **[docs/SIMPLE_GUIDE.md](docs/SIMPLE_GUIDE.md)** (plain-language explanation) first.

---

## 2. Doc map

| Doc | Read when you need… |
|-----|---------------------|
| [docs/SIMPLE_GUIDE.md](docs/SIMPLE_GUIDE.md) | The whole system explained simply, with analogies |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces connect, local vs production, build pipeline |
| [docs/CODE_MAP.md](docs/CODE_MAP.md) | What **every file** does, and which files are legacy/dead |
| [docs/API.md](docs/API.md) | Every HTTP endpoint (production API + CMS API) with request shapes |
| [docs/CONTENT_SCHEMA.md](docs/CONTENT_SCHEMA.md) | JSON file formats, field names, enums, image paths |
| [docs/WORKFLOWS.md](docs/WORKFLOWS.md) | Step-by-step: edit content, publish, deploy, send emails |
| [docs/TEST_CASES.md](docs/TEST_CASES.md) | Manual test checklist (partly legacy) |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | **Legacy** Postgres tables — only for re-importing to a DB |
| [data/README.md](data/README.md) | Short `data/` folder layout |
| [server/src/data/types.ts](server/src/data/types.ts) | Canonical TypeScript types for all content |

---

## 3. The 30-second architecture

```
          EDIT (your laptop only)                         SHOW (internet)
┌──────────────────────────────┐                ┌──────────────────────────────┐
│ cms/ (React, :5174)          │                │ client/ (React, Vite)        │
│  reuses client/src/pages/    │                │  reads /data/*.json          │
│  admin/* screens             │                │  served by Vercel as static  │
│        │ /api/admin/*        │                │        │ /api/subscribe      │
│        ▼                     │                │        │ /api/requests       │
│ server/src/cms-server.ts     │   git push     │        ▼                     │
│  (:4001) writes data/*.json  │ ─────────────► │ api/index.ts → server/src/   │
│  then buildDerivedData()     │                │  app.ts (forms only)         │
│  → client/public/data + imgs │                │   ├─ Supabase: subscribers   │
└──────────────────────────────┘                │   └─ SMTP: request emails    │
                                                └──────────────────────────────┘
```

- `data/` = **source of truth** (edit via CMS).
- `client/public/data/` + `client/public/images/` = **generated** by `buildDerivedData()` in `server/src/data/repository.ts`. Never hand-edit.
- Production API (`server/src/app.ts`) has only: `GET /api/health`, `POST /api/subscribe`, `POST /api/requests`.

---

## 4. Commands

```bash
npm install
npm run dev            # public site :5173 + forms API :4000
npm run dev:cms        # admin UI :5174/admin + CMS API :4001
npm run dev:all        # all four together
npm run build:data     # regenerate client/public/data + images from data/
npm run publish:content -- "message"   # build:data + git commit content + push main
npm run build          # what Vercel runs: build:data → vite build → copy to dist/
```

Config: copy `server/.env.example` → `server/.env` (Supabase + SMTP; all optional locally).

---

## 5. Rules — do / don't

**Do**
- Change content through the CMS or by editing `data/` files, then run `npm run build:data`.
- Treat `server/src/data/types.ts` as the schema. If you add a field, update: `types.ts` → `normalize.ts` (defaults for old files) → `repository.ts` (`buildPublicEventDetail` / `buildPeoplePublic` if it should be public) → `cms-routes.ts` (accept it) → admin page → public page → `docs/CONTENT_SCHEMA.md`.
- Keep admin-only fields private: `Person.email/phone/notes/roles`, event `associated`, `staffRoles` (non-visible ones) must **never** reach `client/public/data/`.
- Run `npx tsc --noEmit -p client` and `npx tsc --noEmit -p server` after code changes.

**Don't**
- Hand-edit `client/public/data/` or `client/public/images/` (overwritten on every build).
- Deploy the CMS, or add content CRUD to the production API (`app.ts`). The CMS has **no login** — it is safe only because it runs on localhost.
- Revive legacy Postgres code (`server/src/db/`, `auth.ts`, `upload.ts`, `routes/admin.ts`, `routes/public.ts`) unless asked.

---

## 5b. `aim-hack-visual.html` (archived hackathon site)

The old "AI Multiplayer Hackathon" site, packed into one file at the repo root. Double-click to open it; it needs no server and is **not deployed**. It shares nothing with the app, so ignore it for app work. Editing notes are in the comment at the top of the file.

---

## 6. Gotchas an agent will trip on

1. **Admin UI code lives in `client/`, not `cms/`.** `cms/src/App.tsx` only routes to `client/src/pages/admin/*` via the `@` alias (`cms/vite.config.ts`). Edit admin screens in `client/src/pages/admin/`.
2. **Vercel's Root Directory is `client/`** (verified 2026-11-08: `/api/index` 404s, `client/api/health.ts` answers, root `vercel.json` rewrites are ignored). So production uses `client/api/*` and `client/public/*` (no `client/vercel.json`; adding one made the deploy fail with STATIC_BUILD_NO_OUT_DIR); the root `vercel.json`, `api/` and `npm run build` only matter if the Root Directory is switched to `.`. Locally `server/src/routes/forms.ts` serves the forms API. Two copies of the forms API exist, so if you change form fields, update both.
3. **Request form types** and their fields must match in three places: `client/src/lib/work-with-us.ts` (card text + form fields), `server/src/routes/forms.ts`, `client/api/requests.ts`. Types: `cohost`, `managed_event`, `event_support`, `community_partner`, `sponsorship`, `partnership`, `host`, `ambassador`, `volunteer`, `member`, `judging_speaking`, `contact_us`.
4. **Event slugs have a random suffix** (`slugify()` appends a base-36 timestamp, e.g. `universal-hackathon-mvebl5cy`). Image folders use the **name without suffix** (`events/universal-hackathon/`). Renaming an event changes its slug; saving it under the same name does not → public JSON filename changes.
5. **`data/settings.json` is committed** and holds SMTP settings. Never put real SMTP passwords there if the repo is shared — use `server/.env` instead (env fills empty fields).
6. **Event saves are immediate.** Every CMS action writes the file and rebuilds public JSON. There is no draft/undo — git is the undo button.
7. **Competition-only features**: tracks, prizes, judges, judge/speaker invite & certificate emails only apply when `isCompetitionEvent(type)` (`hackathon` or `pitch_competition`).
8. **Deleting a person or company doesn't cascade.** `deletePerson` / `deleteCompany` only edit `people.json` / `companies.json`; events keep the dangling IDs, and the public build may show them as **"Unknown"** (e.g. judges). Remove the person from events first, or clean up event rows afterwards.
9. **Public output shows only `confirmed` assignments** (`isConfirmed()`); `maybe` / `no_response` stay CMS-only.
10. **Sponsor package slugs never change** after creation (unlike event slugs), so deck links already sent to sponsors keep working. Everything in a published package is public, including the prize / operation cost split. A package whose event was deleted is left out of the public JSON.
11. **Company hosts are partners** with `partnerType: "host"`; the "Hosts" and "Partners" tabs split the same `partners` array. `record.hosts` are people ("Hosted by"). Hosts are not listed on `/sponsors`.
12. **Event import uses fixed rules, never AI** (`server/src/import/`). It must not set images. Links other than Luma/Eventbrite live in `event.pageLinks` (`{ source, url }`).
    When testing the CMS on a copy, start **both** the API and `cms` Vite with `CMS_PORT`, or Vite talks to the real one on 4001.
13. **People have no job title or free-text employer.** `Person.companyId` (a saved company) is the only organization; `normalizePersonRecord()` drops the old fields. Do not add them back.
14. **RocketRide rules** in `.claude/rules/rocketride.md` / `.cursor/rules/rocketride.mdc` are generic tooling docs; RocketRide is **not used** by this codebase today.

---

## 7. Keeping docs current

When you change behaviour, update the matching doc in the same change:
new file → `docs/CODE_MAP.md`; new endpoint → `docs/API.md`; new field → `docs/CONTENT_SCHEMA.md`; new flow → `docs/WORKFLOWS.md`. Bump the "Last full review" date above after a full sweep.
