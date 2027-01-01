export type Video = { videoUrl: string; title?: string | null };

/** Short videos with the browser's own controls. They load when played; `#t` shows a first picture. */
export function VideoGrid({ videos }: { videos: Video[] }) {
  return (
    <ul className="flex flex-wrap gap-5">
      {videos.map((video) => (
        <li key={video.videoUrl} className="w-full sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)]">
          <video
            src={`${video.videoUrl}#t=0.1`}
            controls
            playsInline
            preload="metadata"
            aria-label={video.title || "Event video"}
            className="aspect-video w-full rounded-2xl bg-black object-contain"
          />
          {video.title && <p className="mt-3 font-semibold text-white">{video.title}</p>}
        </li>
      ))}
    </ul>
  );
}
