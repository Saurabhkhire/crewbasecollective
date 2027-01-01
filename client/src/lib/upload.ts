export type ImageNaming = "random" | "named" | "sequential";

type UploadOptions = {
  name?: string;
  naming?: ImageNaming;
  /** Keep the picture in this browser tab; nothing is sent anywhere. */
  local?: boolean;
  /** For the home page: no larger than it is shown there, so the page stays quick. */
  compact?: boolean;
};

/** Sanitize a display name for image filenames / folders (no URL slug suffix). */
export function sanitizeImageBasename(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return base || "image";
}

/** Event gallery folder under data/images — from event name, not URL slug. */
export function eventImageFolder(eventName: string): string {
  if (!eventName.trim()) return "events/misc";
  return `events/${sanitizeImageBasename(eventName)}`;
}

function uploadQuery(folder: string, opts?: UploadOptions): string {
  const params = new URLSearchParams({ folder });
  if (opts?.naming) params.set("naming", opts.naming);
  if (opts?.name) params.set("name", opts.name);
  return params.toString();
}

const SHRINK_ABOVE_BYTES = 3 * 1024 * 1024;
const MAX_SIDE_PX = 2560;
const COMPACT_ABOVE_BYTES = 350 * 1024;
const COMPACT_SIDE_PX = 1400;

/** Shrink big photos before upload: camera files are far larger than the site needs. */
async function prepareImage(file: File, compact = false): Promise<File> {
  if (/\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/.test(file.type)) {
    throw new Error("iPhone HEIC photos can't be shown on websites. Save it as JPG first.");
  }
  if (!file.type.startsWith("image/")) throw new Error("This is not an image file.");
  // Redrawing a GIF would lose its animation.
  if (file.size <= (compact ? COMPACT_ABOVE_BYTES : SHRINK_ABOVE_BYTES) || file.type === "image/gif") return file;

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("This image could not be opened. The file may be damaged.");
  });
  const scale = Math.min(1, (compact ? COMPACT_SIDE_PX : MAX_SIDE_PX) / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // JPG has no transparency, so other formats become WebP.
  const type = file.type === "image/jpeg" && !compact ? "image/jpeg" : "image/webp";
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, compact ? 0.8 : 0.88));
  if (!blob || blob.size >= file.size) return file;
  const stem = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${stem}.${type === "image/jpeg" ? "jpg" : "webp"}`, { type });
}

async function postImage(url: string, field: string, file: File, compact?: boolean): Promise<string> {
  const fd = new FormData();
  fd.append(field, await prepareImage(file, compact));
  const noServer = "The CMS server did not answer. Check that npm run dev:cms is running.";
  const res = await fetch(url, { method: "POST", credentials: "include", body: fd }).catch(() => {
    throw new Error(noServer);
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: unknown };
  if (!res.ok || !data.url) {
    throw new Error(typeof data.error === "string" ? data.error : noServer);
  }
  return data.url;
}

/** Upload a single image file; returns the stored URL. */
export async function uploadImage(file: File, folder = "images", opts?: UploadOptions): Promise<string> {
  if (opts?.local) return URL.createObjectURL(await prepareImage(file));
  return postImage(`/api/admin/upload-image?${uploadQuery(folder, opts)}`, "image", file, opts?.compact);
}

/**
 * Upload any number of images, one request each, so a photo that fails does not stop the rest.
 * They go in order because the server numbers gallery files 1, 2, 3…
 */
export async function uploadImages(
  files: File[],
  folder = "photos",
  opts?: UploadOptions,
  onProgress?: (current: number, total: number) => void
): Promise<{ urls: string[]; failed: { name: string; reason: string }[] }> {
  const urls: string[] = [];
  const failed: { name: string; reason: string }[] = [];
  for (const [i, file] of files.entries()) {
    onProgress?.(i + 1, files.length);
    try {
      urls.push(await uploadImage(file, folder, opts));
    } catch (err) {
      failed.push({ name: file.name, reason: err instanceof Error ? err.message : "Upload failed" });
    }
  }
  return { urls, failed };
}

/** Upload company logo saved as companies/{company-name}.ext */
export async function uploadCompanyLogo(file: File, companyName: string): Promise<string> {
  const params = new URLSearchParams({ name: companyName });
  return postImage(`/api/admin/upload-logo?${params}`, "logo", file);
}

/** Use an image already saved in data/images (searches primary folder/name plus extras). */
export async function resolveNamedImage(
  folder: string,
  name: string,
  opts?: { folders?: string[]; names?: string[] }
): Promise<string | null> {
  const params = new URLSearchParams({ folder, name });
  for (const f of opts?.folders ?? []) params.append("folders", f);
  for (const n of opts?.names ?? []) params.append("names", n);
  const res = await fetch(`/api/admin/resolve-image?${params}`, { credentials: "include" });
  if (res.status === 404) return null;
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data.error === "string" ? data.error : "Could not resolve image");
  }
  const data = (await res.json()) as { url: string };
  return data.url;
}

/** List gallery images in events/{name}/ (not the URL slug with uniquifier suffix). */
export async function listFolderImages(folder: string): Promise<string[]> {
  const params = new URLSearchParams({ folder });
  const res = await fetch(`/api/admin/list-images?${params}`, { credentials: "include" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data.error === "string" ? data.error : "Could not list images");
  }
  const data = (await res.json()) as { urls: string[] };
  return data.urls;
}

export function fileFromClipboardItem(item: DataTransferItem): File | null {
  if (item.kind !== "file") return null;
  const file = item.getAsFile();
  if (!file || !file.type.startsWith("image/")) return null;
  return file;
}
