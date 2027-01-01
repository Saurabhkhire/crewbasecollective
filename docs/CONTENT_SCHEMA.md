# Content schema (static JSON)

**Updated:** 2026-10-25  
**Source of truth in code:** `server/src/data/types.ts`  
**Legacy Postgres mapping:** `docs/DATABASE_SCHEMA.md` (old Supabase tables)

This is the canonical description of how **events, people, companies (sponsors), and images** are stored now. Supabase only holds `subscribers` (newsletter emails).

---

## Where files live

```
crewbasecollective/
├── data/                              ← EDIT HERE (via local CMS or by hand)
│   ├── companies.json                 ← all sponsor/partner companies
│   ├── people.json                    ← all people
│   ├── settings.json                  ← CMS settings (sub-roles, links, SMTP, email templates)
│   ├── assets/pitch-deck.pdf          ← sponsorship deck attached to sponsor emails
│   ├── events/
│   │   └── {event-uuid}.json          ← one file per event (full nested data)
│   └── images/
│       ├── companies/{company-name}.png ← company logos (older files: random ids)
│       ├── covers/{event-name}.png      ← event cover images
│       └── events/{event-name}/         ← gallery photos (1.jpg, 2.jpg … sequential)
│                                          folder = sanitized event NAME, not the slug
│
├── client/public/data/                ← AUTO-BUILT (do not edit by hand)
│   ├── events-index.json              ← list of published events (summary)
│   ├── sponsors.json                  ← companies for /sponsors page
│   ├── people.json                    ← people + computed involvement lists
│   ├── community-links.json           ← from settings.json communityLinks
│   └── events/{slug}.json             ← denormalized event detail for public site
│
└── client/public/images/              ← AUTO-COPIED from data/images/
```

| Layer | Purpose | Who writes it |
|-------|---------|---------------|
| `data/` | Source of truth | Local CMS (`npm run dev:cms`) or `export:data` |
| `client/public/data/` | Public website JSON | `npm run build:data` or CMS after every save |
| `client/public/images/` | Public image URLs (`/images/...`) | Copied from `data/images/` on build |

**Image paths in JSON** use web paths like `/images/companies/nebius.png`, `/images/covers/bay-builders-hackathon.png` or `/images/events/bay-builders-hackathon/1.jpg`. Files live under `data/images/`; the build copies them to `client/public/images/`.

---

## File formats

### `data/companies.json`

```json
{
  "companies": [
    {
      "id": "uuid",
      "name": "Nebius",
      "logoUrl": "/images/companies/uuid.png",
      "website": "https://...",
      "linkedin": "https://...",
      "email": "optional@company.com",
      "information": "Description text",
      "createdAt": "ISO-8601",
      "updatedAt": "ISO-8601"
    }
  ]
}
```

`companies` is the overall order, used in the CMS and in every company picker. Optional `orders` holds a separate list of ids per group on the public Sponsors & Partners page (sponsors, venue partners, community partners…); a group without one follows the overall order. Both are set in CMS → Sponsors & Partners → **Change order**. New companies go last. Inside one event, sponsors and partners have their own `sortOrder`.

**Was Supabase table:** `companies`

---

### `data/home.json`

Edited in CMS → **Home page**.

| Field | What |
|-------|------|
| `stats[]` | `{ value, label }`, the numbers under the main title; an empty value hides it |
| `photoBox` | `{ visible, photos[] }`, the box to the right of the numbers |
| `featuredCompanyIds[]` | At most 8 |
| `moments[]` | At most 6 photos: `{ id, imageUrl, title, source }`. Photos picked from an event are copied to `images/home/`; `source` is the original (CMS only) |
| `videos[]` | Optional, at most 3: `{ id, videoUrl, title }`. Taking one off the page deletes its file |
| `featuredEventIds[]` | Shown at the end of the home page |

---

### `data/sponsor-packages.json`

```json
{
  "packages": [
    {
      "id": "uuid",
      "slug": "sponsor-our-hackathon-abc123",
      "title": "Sponsor our hackathon",
      "tagline": null,
      "eventId": "event-uuid, or null for a generic package",
      "isPublished": false,
      "tiers": [
        {
          "id": "uuid",
          "name": "Gold",
          "amount": 7500,
          "prizeAmount": 4500,
          "customSplit": [],
          "benefits": [{ "id": "uuid", "title": "100-150 participants", "detail": null }],
          "kind": "tier",
          "subTiers": [
            {
              "id": "uuid",
              "name": "With a workshop",
              "amount": 9000,
              "prizeAmount": 4500,
              "customSplit": [{ "id": "uuid", "name": "Food", "percent": 100 }],
              "benefits": []
            }
          ]
        }
      ],
      "customSponsorship": true,
      "coverImageUrl": "/images/packages/uuid.jpg",
      "links": [{ "title": "Event page", "url": "https://..." }],
      "background": { "preset": "crewbase", "imageUrl": "", "fade": 80 },
      "when": null,
      "sections": [
        {
          "id": "uuid",
          "type": "audience",
          "hidden": false,
          "place": "flow",
          "title": "Expected audience and turnout",
          "text": "",
          "boxes": [{ "id": "uuid", "label": "Expected reach", "value": "10,000" }],
          "events": [],
          "logos": [],
          "links": [],
          "photos": [],
          "photoPosition": "below",
          "photoLayout": "grid"
        }
      ],
      "contact": { "text": "", "emails": ["events@crewbasecollective.com"], "linkedin": [{ "title": "", "url": "" }] },
      "createdAt": "ISO-8601",
      "updatedAt": "ISO-8601"
    }
  ]
}
```

Operation costs are `amount - prizeAmount`. Array order is display order. `slug` never changes.

- `tiers[].kind`: `tier` or `addon` (listed apart, no prize split). `subTiers[]` are other versions of a tier at their own full price, with their own split and benefits. A sponsor picks one tier or sub-tier per deck, plus any add-ons. A tier with sub-tiers and `amount: 0` can't be picked on its own.
- `customSplit[]` (tiers, add-ons, sub-tiers): own names and percentages that add up to 100. Empty = prizes / operation costs. When used, `prizeAmount` is published as 0.
- `customSponsorship`: adds a "Custom sponsorship" option to the deck. On unless turned off.
- `when`: `null` = use the event's date, time and location. Otherwise `{ dateMode, date, endDate, month, weekday, dateTargeted, startTime, endTime, timeTargeted, venue, venueTargeted }`, where `dateMode` is `none`, `date`, `month` (`YYYY-MM`) or `between` (always shown as a target). `""` = blank, not shown.
- `sections[]`: the deck in display order. `type`: `text`, `audience`, `recap` (these two use `boxes`), `turnout` (`events[]`: `{ id, title, url, boxes }`, one per past event), `sponsors`, `partners` (`logos`), `photos`, `links`, `tiers`. Every type can have `title`, `text`, `photos` and `links`. The package's own `links` show under the deck title. Exactly one `tiers` section marks where the tiers go.
- `logos[]`: with a `companyId`, the name, website and logo come from `companies.json` at build time; otherwise `name`, `website` and `imageUrl` are used.
- `background`: `preset` is a style key from `client/src/lib/deck-theme.ts` (`crewbase`, `light`, `ocean`, `dots-dark`…; never rename a key, saved decks use it) or any color as `#rrggbb`. An unknown key shows as `crewbase`. With an `imageUrl`, the picture is behind the deck and `fade` percent of it is covered by the preset's color.
- `place` (photos sections only): `flow` = in list order, `top` = above the deck title, `end` = after the contact.
- `photoPosition`: `top` (above the section title), `above` (under the title), `between` (after the text), `below`, `left`, `right`. `photoLayout` (not for left / right): `grid`, `strip`, `large`.
- `contact.emails` empty = the default sponsorship address.
- Not published: hidden sections, boxes without a `value`, past events without any answered box, links without a `url`, and all tiers when the `tiers` section is hidden.
- Older shapes (top-level `photos[]`, a `turnout` section holding one event, sub-tiers with `detail`) are converted when read, in `listSponsorPackages()`.

`coverImageUrl` (top of the deck; falls back to the event cover), section photos and hand-added logos live in `images/packages/`. Pictures picked from an event gallery are copied there, because gallery files get renamed.

---

### `data/people.json`

```json
{
  "people": [
    {
      "id": "uuid",
      "username": "Display Name",
      "email": "email@example.com",
      "linkedin": "https://...",
      "role": "participant",
      "phone": null,
      "notes": null,
      "companyId": "uuid-or-null, a saved sponsor or partner organization",
      "roles": [{ "role": "judge", "subRole": null, "status": "confirmed" }],
      "createdAt": "ISO-8601",
      "updatedAt": "ISO-8601"
    }
  ]
}
```

**Was Supabase table:** `users`  
`role` values: `participant`, `speaker`, `judge`, `host`, `volunteer`, `sponsor_rep`, `organizer`, `other`  
`role` is a **legacy** single field. Real role data lives in `roles[]` (`PersonRoleAssignment`): `role` = one of the fixed roles (`judge`, `speaker`, `sponsor representative`, `partner representative`, `host`, `volunteer`, `associated`), `subRole` = optional configurable sub-role (e.g. `mc`), `status` = `confirmed` | `maybe` | `no_response`. Old files with `tags[]` are migrated by `normalizePersonRecord()`.
`email`, `phone`, `notes` and `roles` are admin-only (not written to public `people.json`).

---

### `data/events/{id}.json`

One JSON file per event. Top-level shape:

```json
{
  "event": { /* EventBasics — see types.ts */ },
  "tracks": [],
  "sponsors": [],
  "partners": [],
  "prizes": [],
  "schedule": [],
  "speakers": [],
  "judges": [],
  "hosts": [],
  "associated": [],
  "staffRoles": [],
  "links": [],
  "photos": [],
  "videos": [],
  "liveState": { "liveReassignmentAt": null }
}
```

`associated` are admin-only contacts and are **never** written to `client/public/data`. Partners may use `companyId: null` with `customName` + a representative for an individual (no company). Legacy `externals` are migrated into `associated` on load.

#### `event` (basics)

| Field | Type | Was Supabase `events` column |
|-------|------|------------------------------|
| `id` | uuid | `id` |
| `slug` | string | `slug` |
| `name` | string | `name` |
| `type` | enum | `type` |
| `description` | string \| null | `description` |
| `theme` | string \| null | `theme` |
| `dayLabel` | string \| null | `day_label` |
| `eventDate` | `YYYY-MM-DD` | `event_date` |
| `endDate` | `YYYY-MM-DD` \| null | `end_date` |
| `startTime` / `endTime` | `HH:MM:SS` \| null | `start_time` / `end_time` |
| `location` | string \| null | `location` |
| `locationLat` / `locationLng` | string \| null | `location_lat` / `location_lng` |
| `coverImageUrl` / `coverPageUrl` | string \| null | `cover_image_url` / `cover_page_url` |
| `lumaLinks` / `eventbriteLinks` | string[] | `luma_link` / `eventbrite_link` (legacy single `lumaLink`/`eventbriteLink` auto-migrated) |
| `pageLinks` | `[{ source, url }]` | — (event pages elsewhere; public, `source` is the button name) |
| `groupLink` | string \| null | `group_link` |
| `tracksText` | string \| null | — (all tracks as plain text, shown above the track list) |
| `rules` / `submission` / `judging` | string \| null | — (plain-text sections; empty ones are hidden) |
| `isPartnerEvent` | boolean | `is_partner_event` |
| `isPublished` | boolean | `is_published` — the only visibility switch; unpublished events aren't in public JSON |
| `createdAt` / `updatedAt` | ISO string | `created_at` / `updated_at` |

`type` values: `hackathon`, `pitch_competition` (shown as "Pitch Event"), `workshop`, `conference`, `panel`, `mixer`, `dinner`, `happy_hour`, `party`, `demo`, `other`

#### Assignment status

Sponsors, partners, their `representatives`, judges, speakers, hosts, associated and staff roles carry `status`: `confirmed` | `maybe` | `no_response`. **Only `confirmed` rows are published.** Schedule items also have `isSkipped` (set by the live "reassign" action). Most rows have `sortOrder`.

#### Nested arrays (inside same event file)

| JSON key | Was Supabase table(s) | Notes |
|----------|----------------------|--------|
| `tracks` | `tracks` | Hackathon / pitch only. `subtracks: [{ id, name, description }]` |
| `sponsors` | `event_sponsors` + `event_sponsor_representatives` | `representatives: [{ userId }]`, `resources: [{ label, url }]` (public links for participants) |
| `partners` | `event_partners` | `partnerType`: host (company hosting the event, own "Hosts" tab), venue, ventures, community, media, food, other, custom. `companyId` may be null for an individual (`customName` + reps) |
| `prizes` | `prizes` | `placement`: first, second, third, winning, custom |
| `schedule` | `schedule_items` + `schedule_speakers` | Nested `speakers` per slot |
| `speakers` | `event_speakers` | `userId`, `topic` (optional), `status`. No times; older files keep unused `eventDay`/`startTime`/`endTime` |
| `judges` | `event_judges` | Hackathon / pitch only |
| `hosts` | `event_hosts` | People, shown as "Hosted by". `hostType`: host, sponsor, venue_partner, volunteer, other. Volunteers are hosts with `hostType: "volunteer"` (own CMS tab) |
| `associated` | — | Admin-only associated people; never published. Legacy `externals` migrate here |
| `staffRoles` | — | Legacy sub-role rows; visible ones may appear as public `team` |
| `links` | `event_links` | |
| `photos` | `event_photos` | `imageUrl` → `/images/events/{slug}/photos/...` |
| `videos` | none | Short videos: `{ id, videoUrl, caption, sortOrder }`, files in `images/videos/{event-name}/` |
| `liveState` | `schedule_live_state` | Optional 1:1 per event |

**Not migrated to static JSON** (were empty / unused in production): `registrations`, `projects`, `track_sponsors`, `track_partners`, `requests`, `request_events`, `admin_users`.

---

## Public derived files (`client/public/data/`)

Built by `buildDerivedData()` in `server/src/data/repository.ts`:

| File | Built from | Used by |
|------|------------|---------|
| `events-index.json` | Published events only (`isPublished: true`) | `/events`, home, request forms |
| `events/{slug}.json` | Denormalized event (names, logos resolved) | `/events/:slug` |
| `sponsors.json` | Companies grouped as `sponsors`, `partners`, `venuePartners`, `communityPartners` | `/sponsors`, home |
| `home.json` | `data/home.json`, with company names and logos | home |
| `moments.json` | Photos and videos of every published event | `/moments` |
| `sponsor-packages.json` | Published packages, with event name/date/place and companies resolved | `/packages`, `/packages/:slug` |
| `people.json` | `id, username, linkedin, companyName` (name of the linked organization) + computed `judged`, `spoke`, `sponsored`, `partnered`, `hosted`, `volunteered` event lists | `/people`, home |
| `community-links.json` | `settings.json → communityLinks` (`whatsapp`, `discord`, `x`, `lumaCalendar`) | footer, `/get-involved` |

`client/public/images/thumbs/` holds small copies of event photos, also made by the build.

Run manually: `npm run build:data`  
CMS runs this automatically after every save.

---

## `data/settings.json` (CMS-only, never public except community links)

| Key | Shape | Purpose |
|-----|-------|---------|
| `linkSources` | string[] | Names offered for event page links besides Luma and Eventbrite |
| `subRoles` | `[{ key, visible }]` | Configurable sub-roles (MC, photographer…). `visible: false` = never shown publicly |
| `communityLinks` | `{ whatsapp, discord, x, lumaCalendar }` | Published to `community-links.json` |
| `smtp` | `{ provider: "gmail"\|"brevo", host, port, user, pass, from, notifyEmail, gmail:{user,pass}, brevo:{user,pass} }` | CMS email sending. Empty fields fall back to `server/.env`. ⚠️ File is committed — keep passwords in `.env` |
| `emailTemplates` | `{ sponsorshipRequest, speakerInvite, judgeInvite, judgeSpeakerInvite, judgeCertification, speakerCertification, judgeSpeakerCertification }` each `{ subject, body, certificateText? }` | Templates with `{{placeholders}}` (see docs/API.md) |

Defaults: `DEFAULT_SITE_SETTINGS` in `types.ts`; loaded by `getSiteSettings()` in `repository.ts`.

---

## Enums (same as old Postgres)

| Name | Values |
|------|--------|
| Event type | `hackathon`, `pitch_competition`, `workshop`, `conference`, `panel`, `mixer`, `dinner`, `happy_hour`, `party`, `demo`, `other` |
| Partner type | `venue`, `technology`, `community`, `media`, `food`, `other`, `custom` |
| Prize placement | `first`, `second`, `third`, `winning`, `custom` |
| Host type | `host`, `sponsor`, `venue_partner`, `volunteer`, `other` |
| Person role (legacy `role` field) | `participant`, `speaker`, `judge`, `host`, `volunteer`, `sponsor_rep`, `organizer`, `other` |
| Fixed role (`roles[].role`) | `judge`, `speaker`, `sponsor representative`, `partner representative`, `host`, `volunteer`, `associated` |
| Role status | `confirmed`, `maybe`, `no_response` |

Defined in TypeScript: `server/src/data/types.ts`  
Old Drizzle/Postgres enums: `server/src/db/schema.ts`

---

## Supabase today (production only)

| Table | Purpose |
|-------|---------|
| `subscribers` | Newsletter emails from footer `POST /api/subscribe` |

Schema: `supabase/schema.sql`  
Request forms are **email only** (not stored in DB).

---

## Re-importing to a database later

1. Read shapes from `server/src/data/types.ts`
2. Compare with `docs/DATABASE_SCHEMA.md` for column names (snake_case in SQL, camelCase in JSON)
3. One-time export script (reverse direction): `server/src/scripts/export-to-json.ts` shows the exact field mapping from Postgres → JSON
4. Drizzle schema for full SQL DDL: `server/src/db/schema.ts`

**IDs are preserved** from the Supabase migration (UUIDs in JSON match old rows), so you can round-trip if needed.

---

## Quick reference commands

```bash
npm run dev:cms          # edit content → writes data/
npm run build:data       # rebuild client/public/data + copy images
npm run export:data      # one-time Postgres → data/ (needs DATABASE_URL)
npm run dev              # preview public site from static files
```
