/** The home page content chosen in the CMS, and the photos of the Community Moments page. */
import fs from "node:fs";
import path from "node:path";
import { deleteImageByUrl } from "../image-names.js";
import { DATA_DIR, IMAGES_DIR, PUBLIC_IMAGES_DIR } from "./repository.js";
import type { EventRecord, HomePhoto, HomeSettings } from "./types.js";

const homePath = () => path.join(DATA_DIR, "home.json");

const DEFAULT_HOME: HomeSettings = {
  stats: [
    { value: "50+", label: "Events" },
    { value: "100+", label: "Sponsors & Partners" },
    { value: "100K+", label: "People in our network" },
    { value: "1000+", label: "Projects Built" },
  ],
  photoBox: { visible: false, photos: [] },
  featuredCompanyIds: [],
  moments: [],
  videos: [],
  featuredEventIds: [],
};

export function getHomeSettings(): HomeSettings {
  if (!fs.existsSync(homePath())) return DEFAULT_HOME;
  return { ...DEFAULT_HOME, ...(JSON.parse(fs.readFileSync(homePath(), "utf8")) as Partial<HomeSettings>) };
}

/** Videos that were taken off the home page are deleted: they are large and used nowhere else. */
export function saveHomeSettings(next: HomeSettings) {
  const kept = new Set(next.videos.map((v) => v.videoUrl));
  const removed = getHomeSettings().videos.filter((v) => !kept.has(v.videoUrl));
  fs.writeFileSync(homePath(), JSON.stringify(next, null, 2) + "\n", "utf8");
  for (const v of removed) deleteImageByUrl(v.videoUrl);
}

const imageFile = (url: string) => path.join(IMAGES_DIR, url.slice("/images/".length));

/** A gallery can still list a photo whose file was deleted or renamed by hand. */
export const imageExists = (url: string) => !url.startsWith("/images/") || fs.existsSync(imageFile(url));

const publicPhotos = (photos: HomePhoto[]) =>
  photos.filter((p) => imageExists(p.imageUrl)).map(({ imageUrl, title }) => ({ imageUrl, title }));

type PublicCompany = { id: string; name: string; logoUrl: string | null; website: string | null };

export function buildHomePublic(featuredFrom: Map<string, PublicCompany>, allCompanies: PublicCompany[]) {
  const home = getHomeSettings();
  return {
    stats: home.stats.filter((s) => s.value),
    photoBox: home.photoBox.visible ? publicPhotos(home.photoBox.photos) : [],
    featuredCompanies: home.featuredCompanyIds.flatMap((id) => featuredFrom.get(id) ?? []),
    companies: allCompanies,
    moments: publicPhotos(home.moments),
    videos: home.videos.filter((v) => imageExists(v.videoUrl)).map(({ videoUrl, title }) => ({ videoUrl, title })),
    featuredEventIds: home.featuredEventIds,
  };
}

// ─── Community Moments ───────────────────────────────────────────────────────

const THUMBS = "thumbs";

/** The small copy of an event photo. The file size is in its name, so a replaced photo gets a new one. */
export function thumbUrl(url: string): string | null {
  if (!url.startsWith("/images/events/") || !imageExists(url)) return null;
  const { size } = fs.statSync(imageFile(url));
  return `/images/${THUMBS}/${url.slice("/images/".length).replace(/\.[^.]+$/, "")}-${size}.webp`;
}

/** Every photo and video of every published event, newest event first. */
export function buildMomentsPublic(published: EventRecord[]) {
  const events = published
    .map(({ event, photos, videos }) => ({
      slug: event.slug,
      name: event.name,
      eventDate: event.eventDate,
      photos: [...new Map(photos.map((p) => [p.imageUrl, p])).values()]
        .filter((p) => imageExists(p.imageUrl))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((p) => ({ imageUrl: p.imageUrl, thumbUrl: thumbUrl(p.imageUrl), title: p.caption })),
      videos: videos.filter((v) => imageExists(v.videoUrl)).map((v) => ({ videoUrl: v.videoUrl, title: v.caption })),
    }))
    .filter((e) => e.photos.length || e.videos.length)
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  return { events };
}

let working: Promise<void> | null = null;
let again: ReturnType<typeof buildMomentsPublic> | null = null;

/** Small copies for the photo grid: the originals together are hundreds of MB. Skips the ones already made. */
export async function makeThumbs(moments: ReturnType<typeof buildMomentsPublic>): Promise<void> {
  again = moments;
  working ??= (async () => {
    try {
      while (again) {
        const { events } = again;
        again = null;
        await writeThumbs(events.flatMap((e) => e.photos));
      }
    } finally {
      working = null;
    }
  })();
  return working;
}

async function writeThumbs(photos: { imageUrl: string; thumbUrl: string | null }[]) {
  const { default: sharp } = await import("sharp");
  const wanted = new Set<string>();
  for (const photo of photos) {
    if (!photo.thumbUrl) continue;
    const out = path.join(PUBLIC_IMAGES_DIR, photo.thumbUrl.slice("/images/".length));
    wanted.add(path.resolve(out));
    if (fs.existsSync(out)) continue;
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const data = await sharp(fs.readFileSync(imageFile(photo.imageUrl)))
        .rotate()
        .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 74 })
        .toBuffer();
      fs.writeFileSync(out, data);
    } catch (err) {
      // The page shows the original when there is no small copy.
      console.warn(`No small copy of ${photo.imageUrl}:`, err instanceof Error ? err.message : err);
    }
  }
  const root = path.join(PUBLIC_IMAGES_DIR, THUMBS);
  if (!fs.existsSync(root)) return;
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = path.resolve(entry.parentPath, entry.name);
    if (entry.isFile() && !wanted.has(file)) fs.unlinkSync(file);
  }
}
