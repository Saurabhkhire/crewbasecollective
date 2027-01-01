/** Must match MAX_VIDEO_MB in server/src/local-upload.ts. */
export const MAX_VIDEO_MB = 50;

/** iPhones can record in a format that many browsers can't show, so the file is tried out first. */
function checkPlays(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (ok: boolean) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(new Error("browsers can't play this video. Save it as MP4 (H.264) first."));
    };
    const timer = setTimeout(() => done(false), 15000);
    video.preload = "auto";
    video.muted = true;
    video.onloadeddata = () => done(video.videoWidth > 0);
    video.onerror = () => done(false);
    video.src = url;
  });
}

/** Saves a short video in data/images/videos/{folder} and returns its address. */
export async function uploadVideo(file: File, folder: string): Promise<string> {
  if (!/\.(mp4|m4v|mov|webm)$/i.test(file.name)) throw new Error("use an MP4, MOV or WebM video.");
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
    throw new Error(`this video is ${Math.round(file.size / 1024 / 1024)} MB. The limit is ${MAX_VIDEO_MB} MB.`);
  }
  await checkPlays(file);
  const body = new FormData();
  body.append("video", file);
  const res = await fetch(`/api/admin/upload-video?${new URLSearchParams({ folder })}`, { method: "POST", body });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) throw new Error(data.error || "the CMS server did not answer.");
  return data.url;
}
