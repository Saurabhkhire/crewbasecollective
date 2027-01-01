# API reference

**Updated:** 2026-10-25

Two APIs exist. The **production API** is on the internet. The **CMS API** only runs on localhost and has **no authentication**.

---

## Production API (`server/src/app.ts` → `routes/forms.ts`)

Also mounted by the CMS server, so forms work locally too.

### `GET /api/health`
→ `{ ok: true, mode: "api" }` (`mode: "cms"` on the CMS server)

### `POST /api/subscribe`
Body: `{ email }` → upsert into Supabase `subscribers`.
- `200 { success: true, stored: true }` (duplicates count as success)
- `400` invalid email · `503` Supabase env not set · `500` DB error

### `POST /api/requests`
Body is a discriminated union on `type`. Common fields: `name` (required), `email` (required), `linkedin?`, `comments?`.
"Event plan" below means `eventIdea` (req), `eventLocation` (req), `eventTiming?`. `eventIds` is always optional; empty means any event.

| `type` | Extra fields |
|--------|--------------|
| `cohost` | event plan, `companyName?`, `website?`, `responsibilities`: 1 or more `{ task, who }`, `who` = `applicant` \| `crewbase` \| `both` \| `undecided` |
| `managed_event` (we run it for them) | event plan, `companyName?`, `website?`, `expectedAttendance?`, `canBring` (1 or more): `sponsors` \| `marketing` \| `venue_leads` |
| `event_support` (they run it) | event plan, `companyName?`, `website?`, `expectedAttendance?`, `supportNeeded` (1 or more): `promotion` \| `planning_advice` \| `something_else` |
| `community_partner` | `companyName` (req), `promotion` (req), `website?`, `communitySize?`, `eventIds?` |
| `sponsorship` | `companyName` (req), `website?`, `description?`, `sponsorshipDetails?`, `eventIds?` |
| `partnership` | `partnershipType`: `venue` \| `media` \| `food` \| `ventures` \| `custom`, `partnershipCustomType?`, `companyName?`, `website?`, `description?`, `eventIds?` |
| `host` | event plan (`eventIdea` optional), `helpWith` (1 or more): `run_the_event` \| `find_a_venue` \| `find_sponsors` \| `bring_a_crowd` \| `find_partners` \| `something_else` |
| `ambassador` | `ambassadorType`: `campus` \| `city`, `eventLocation` (req), `helpWith` (as above), `monthlyTime`: `yes` \| `more` \| `some_months` |
| `volunteer` | `eventIds?` |
| `member` | `teamRoles` (1 or more): `event_host` \| `designer` \| `marketing` \| `event_partnerships` \| `event_sponsorships` \| `software_developer` \| `other`; `commitment`: `part_time` \| `full_time`; `website?` |
| `judging_speaking` | `judgingSpeakingRole`: `judging` \| `speaking` \| `both`, `eventIds?` |
| `contact_us` | `comments` required |

Every type also takes `eventTypes?`, any of the kinds in `EVENT_KINDS` (`client/src/lib/event-kinds.ts`); the email shows them as "Event Types".

Event names are looked up from `events-index.json`. An HTML email goes to `NOTIFY_EMAIL`.
- `201 { success: true, emailed: boolean }` — if SMTP isn't configured, payload is logged and `emailed: false`.
- `400 { error: zodFlatten }` · `500` SMTP configured but send failed.

> Duplicate implementation: `client/api/{health,subscribe,requests}.ts` (standalone Vercel functions, only active if Vercel Root Directory = `client/`). Keep in sync.

---

## CMS API (`server/src/cms-server.ts`, port 4001, prefix `/api/admin` unless noted)

Every write saves to `data/` and calls `buildDerivedData()`.

### Places
| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/places/search?q=` | Proxy to OpenStreetMap Nominatim → `[{ label, lat, lng, type }]` (used by `LocationPicker`) |

### Uploads (`local-upload.ts`)
| Method | Path | Body / query |
|--------|------|--------------|
| POST | `/upload-logo` | multipart `logo`; query `name` → `/images/companies/...` |
| POST | `/upload-image` | multipart `image` (≤25 MB, no HEIC; errors come back as JSON); query `folder`, `naming` (`random`\|`named`\|`sequential`), `name` |
| POST | `/upload-video` | multipart `video` (MP4, MOV or WebM, ≤50 MB); query `folder`. Saved in `images/videos/{folder}/` |
| POST | `/upload-images` | multipart `images` (≤20); same query. The CMS screens send one photo per request through `/upload-image` instead |
| GET | `/resolve-image` | `folder`, `name`, optional `folders[]`, `names[]` → find existing named image URL |
| GET | `/list-images` | `folder` → URLs in folder |

### Companies
| Method | Path | Body |
|--------|------|------|
| GET | `/companies` | → companies with involvement info |
| POST | `/companies` | `{ name, logoUrl?, website?, linkedin?, email?, information? }` |
| PUT | `/companies` | `{ id, ...fields }` |
| GET | `/companies/order` | the overall order and the order of each public group |
| PUT | `/companies/order` | `{ ids, orders }`: every company id in the overall order, and the ids per group (sponsors, venue partners…) |
| DELETE | `/companies` | `{ id }` — also removes the company from every event |

### Home page
| Method | Path | Body |
|--------|------|------|
| GET | `/home` | → `data/home.json` |
| PUT | `/home` | the whole file: at most 8 featured companies, 6 moments and 3 videos |

### Sponsor packages
| Method | Path | Body |
|--------|------|------|
| GET | `/sponsor-packages` | → all packages, drafts included |
| POST | `/sponsor-packages` | `{ title, tagline?, eventId?, isPublished, coverImageUrl?, links?, background, when, sections[], contact, tiers[], customSponsorship }` (`eventId: null` = generic; fields in CONTENT_SCHEMA.md) |
| PUT | `/sponsor-packages/:id` | same body; replaces the whole package, keeps its slug |
| DELETE | `/sponsor-packages/:id` | — |
| GET | `/event-photos` | pictures in each event's image folder, to pick for a deck |
| POST | `/import/text` | `{ text, kind?, eventId? }` — a link, event text or pasted cells → `{ draft, matches, already }`; saves nothing. With `eventId`, rows the event already has are left out (`already` counts them) |
| POST | `/import/file` | multipart `file` (.csv, .tsv, .xlsx, 5 MB), `kind?`, `eventId?` → same |
| POST | `/import/apply` | `{ eventId, status, draft }` — adds the rows (no basics) to an existing event. `replace: true` on a company/person row replaces saved details; otherwise only empty ones are filled. Never touches images |
| GET | `/import/template.csv` | example file with every column |

`tiers[]`: `{ id, name, amount, prizeAmount, customSplit: [{ id, name, percent }], benefits: [{ id, title, detail? }], kind, subTiers[] }`. Whole dollars, `prizeAmount` ≤ `amount`; `customSplit` is empty or adds up to 100. `400 { error }` holds one readable message.

### People
| Method | Path | Body |
|--------|------|------|
| GET | `/people` | → people + computed main roles, sub-roles, event involvements |
| POST | `/people` | person fields (`username`, `email`, `linkedin`, `companyId`, `roles`, …). Job titles and free-text employers are ignored |
| PUT | `/people` | `{ id, ...fields }` |
| DELETE | `/people` | `{ id }` — removes from `people.json` only; event rows with that `userId` are **not** cleaned up |

### Events (basics)
| Method | Path | Body |
|--------|------|------|
| GET | `/events` | → all event records (incl. unpublished) |
| POST | `/events` | event basics → creates `data/events/{uuid}.json`, slug via `slugify()` |
| PUT | `/events` | `{ id, ...partialBasics }` |
| DELETE | `/events` | `{ id }` |
| GET | `/requests` | always `[]` (forms are email-only) |

### Event detail (nested collections)
`GET /events/:id/detail` → `adminEventDetail(record)` (record + resolved names).

`POST | PUT | DELETE /events/:id/detail` with body `{ entity, entityId?, data? }` (`entityId` required for PUT/DELETE).

| `entity` | Collection in event file |
|----------|--------------------------|
| `track` | `tracks` (`name`, `description`, `subtracks: [{ name, description }]`) |
| `sponsor` | `sponsors` (+ `representatives`, `resources: [{ label, url }]`; rows without an http(s) address are dropped) |
| `partner` | `partners` (+ `representatives`); `partnerType: "host"` = company host |
| `prize` | `prizes` |
| `schedule` / `schedule_speaker` | `schedule` / its `speakers` |
| `speaker` | `speakers` (`userId`, `topic?`, `status`; no times) |
| `judge` | `judges` |
| `host` | `hosts` (volunteers are hosts with `hostType: "volunteer"`) |
| `associated` | `associated` (admin-only) |
| `staff_role` | `staffRoles` |
| `link` | `links` |
| `photo` | `photos` |
| `reorder` | reorder any collection (`reorderEventCollection`) |
| `reorder_schedule` | reorder schedule |
| `reassign_schedule` | mark schedule slots that already ended as `isSkipped`; set `liveState.liveReassignmentAt` |
| `sync_gallery` | re-scan `images/events/{name}/` into `photos` |

### Settings
| Method | Path | Notes |
|--------|------|-------|
| GET | `/settings` | settings via `publicAdminSettings()` (SMTP passwords are returned **unmasked** — local only) + `smtpPasswordSet`, `emailPlaceholders`, `hasPitchDeck` |
| PUT | `/settings` | `{ subRoles?, communityLinks?, emailTemplates?, smtp? }` |
| POST | `/settings/pitch-deck` | multipart `file` (PDF ≤20MB) → `data/assets/pitch-deck.pdf` |

### Emails
| Method | Path | Body |
|--------|------|------|
| POST | `/emails/preview` | `{ personId, kind, eventId?, subject?, body? }` → filled subject/body |
| POST | `/emails/send` | `{ personId, kind, eventId?, toEmail?, subject?, body? }` |

`kind`: `sponsorship_request` (attaches pitch deck), `speaker_invite`, `judge_invite`, `judge_speaker_invite`, `judge_certification`, `speaker_certification`, `judge_speaker_certification` (certificates attach a generated PDF). These kinds require `eventId`; judge/speaker kinds require a competition event.

Placeholders: `{{person_name}} {{event_name}} {{event_date}} {{event_date_clause}} {{event_time}} {{event_place}} {{luma_link}} {{sponsor_names}} {{partner_names}} {{theme}} {{tracks}}`.
