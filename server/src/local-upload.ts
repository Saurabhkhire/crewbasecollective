import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { IMAGES_DIR } from "./data/repository.js";
import {
  listAllImageUrls,
  listEventGalleryImageUrls,
  listSequentialImageUrls,
  nextSequentialBasename,
  removeSameStemFiles,
  resolveEventImageFolder,
  resolveNamedImageUrls,
  sanitizeBasename,
} from "./image-names.js";

const MAX_IMAGE_MB = 25;
/** Videos are kept in git, and GitHub refuses files over 100 MB. Must match client/src/lib/video-upload.ts. */
const MAX_VIDEO_MB = 50;
const VIDEO_EXTS: Record<string, string> = { ".mp4": "mp4", ".m4v": "mp4", ".mov": "mp4", ".webm": "webm" };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    // Browsers cannot show HEIC, and it would be saved as a broken .jpg.
    if (/hei[cf]/i.test(file.mimetype) || /\.hei[cf]$/i.test(file.originalname)) {
      cb(new Error("HEIC photos are not supported. Save it as JPG first."));
      return;
    }
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image files are allowed"));
      return;
    }
    cb(null, true);
  },
});

export const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_MB * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (VIDEO_EXTS[path.extname(file.originalname).toLowerCase()]) cb(null, true);
    else cb(new Error("Use an MP4, MOV or WebM video"));
  },
}).single("video");

/** A .mov is saved as .mp4: the contents are laid out the same, and more browsers play it that way. */
export function handleVideoUpload(req: Request, res: Response) {
  if (!req.file) {
    res.status(400).json({ error: "No video uploaded" });
    return;
  }
  const folder = sanitizeBasename(typeof req.query.folder === "string" ? req.query.folder : "");
  const ext = VIDEO_EXTS[path.extname(req.file.originalname).toLowerCase()];
  const rel = `videos/${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const abs = path.join(IMAGES_DIR, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, req.file.buffer);
  res.json({ url: `/images/${rel}` });
}

export const singleImageUpload = upload.single("image");
export const multiImageUpload = upload.array("images", 20);
export const logoUploadMiddleware = upload.single("logo");

/** Turns a rejected upload into a readable JSON error instead of an HTML error page. */
export function handleUploadError(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(err);
    return;
  }
  let message = err instanceof Error ? err.message : "Upload failed";
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") message = `This file is over ${req.path.includes("video") ? MAX_VIDEO_MB : MAX_IMAGE_MB} MB.`;
    if (err.code === "LIMIT_UNEXPECTED_FILE") message = "Too many images in one upload (20 at most).";
  }
  res.status(400).json({ error: message });
}

function extFrom(file: Express.Multer.File): string {
  const fromName = file.originalname.split(".").pop()?.toLowerCase();
  if (fromName && ["png", "jpg", "jpeg", "webp", "gif"].includes(fromName)) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  if (file.mimetype.includes("png")) return "png";
  if (file.mimetype.includes("webp")) return "webp";
  if (file.mimetype.includes("gif")) return "gif";
  return "jpg";
}

type NamingMode = "random" | "named" | "sequential";

function namingMode(req: Request): NamingMode {
  const raw = typeof req.query.naming === "string" ? req.query.naming : "random";
  if (raw === "named" || raw === "sequential") return raw;
  return "random";
}

function resolveBaseName(
  req: Request,
  relativeDir: string,
  naming: NamingMode,
  override?: string
): string | undefined {
  if (naming === "random") return undefined;
  if (naming === "sequential") return nextSequentialBasename(relativeDir);
  const rawName =
    override ||
    (typeof req.query.name === "string" ? req.query.name : "") ||
    (typeof req.body?.name === "string" ? req.body.name : "");
  const stem = sanitizeBasename(rawName);
  return stem || undefined;
}

function normalizeFolder(folder: string): string {
  return folder.startsWith("events/") ? resolveEventImageFolder(folder) : folder;
}

export function saveLocalImage(
  file: Express.Multer.File,
  relativeDir: string,
  baseName?: string
): string {
  const ext = extFrom(file);
  const name = baseName || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (baseName) {
    removeSameStemFiles(relativeDir, name);
  }
  const rel = path.join(relativeDir, `${name}.${ext}`).replace(/\\/g, "/");
  const abs = path.join(IMAGES_DIR, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, file.buffer);
  return `/images/${rel}`;
}

export async function handleLogoUpload(req: Request, res: Response) {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    const name =
      typeof req.query.name === "string"
        ? req.query.name
        : typeof req.body?.name === "string"
          ? req.body.name
          : "";
    const baseName = name ? sanitizeBasename(name) : undefined;
    const url = saveLocalImage(req.file, "companies", baseName);
    res.json({ url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Upload failed" });
  }
}

export async function handleImageUpload(req: Request, res: Response) {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    const folder = normalizeFolder(typeof req.query.folder === "string" ? req.query.folder : "misc");
    const naming = namingMode(req);
    const baseName = resolveBaseName(req, folder, naming);
    const url = saveLocalImage(req.file, folder, baseName);
    res.json({ url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Upload failed" });
  }
}

export async function handleMultiImageUpload(req: Request, res: Response) {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files?.length) {
      res.status(400).json({ error: "No files uploaded" });
      return;
    }
    const folder = normalizeFolder(typeof req.query.folder === "string" ? req.query.folder : "photos");
    const naming = namingMode(req);
    const urls = files.map((file) => {
      const baseName =
        naming === "sequential"
          ? nextSequentialBasename(folder)
          : naming === "named"
            ? resolveBaseName(req, folder, naming)
            : undefined;
      return saveLocalImage(file, folder, baseName);
    });
    res.json({ urls });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Upload failed" });
  }
}

export function handleResolveImage(req: Request, res: Response) {
  const folder = normalizeFolder(typeof req.query.folder === "string" ? req.query.folder : "");
  const name = typeof req.query.name === "string" ? req.query.name : "";
  const extraFolders = collectQueryValues(req.query.folders);
  const extraNames = collectQueryValues(req.query.names);
  const folders = [folder, ...extraFolders].filter(Boolean);
  const names = [name, ...extraNames].filter(Boolean);
  if (!folders.length || !names.length) {
    res.status(400).json({ error: "folder and name are required" });
    return;
  }
  const url = resolveNamedImageUrls(folders, names);
  if (!url) {
    res.status(404).json({ error: "Image not found in folder" });
    return;
  }
  res.json({ url });
}

function collectQueryValues(value: unknown): string[] {
  if (typeof value === "string") return value.split(",").map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap((v) => collectQueryValues(v));
  return [];
}

export function handleListImages(req: Request, res: Response) {
  const folder = normalizeFolder(typeof req.query.folder === "string" ? req.query.folder : "");
  if (!folder) {
    res.status(400).json({ error: "folder is required" });
    return;
  }
  const urls = folder.startsWith("events/")
    ? listEventGalleryImageUrls(folder)
    : folder === "covers" || folder === "companies"
      ? listAllImageUrls(folder)
      : listSequentialImageUrls(folder);
  res.json({ urls });
}
