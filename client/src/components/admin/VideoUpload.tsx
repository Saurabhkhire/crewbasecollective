import { useState } from "react";
import { Upload } from "lucide-react";
import { MAX_VIDEO_MB, uploadVideo } from "@/lib/video-upload";

/** Uploads short videos, one after another. `room` is how many more can be added. */
export function VideoUpload({
  folder,
  room = Infinity,
  onUploaded,
}: {
  folder: string;
  room?: number;
  onUploaded: (url: string) => void | Promise<void>;
}) {
  const [progress, setProgress] = useState("");
  const [problems, setProblems] = useState<string[]>([]);

  const upload = async (files: File[]) => {
    const failed = files.slice(room).map((f) => `${f.name}: there is no room for more videos.`);
    for (const [i, file] of files.slice(0, room).entries()) {
      setProgress(`Uploading ${i + 1} of ${Math.min(files.length, room)}...`);
      try {
        await onUploaded(await uploadVideo(file, folder));
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof Error ? err.message : "upload failed."}`);
      }
    }
    setProgress("");
    setProblems(failed);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`btn-secondary ${progress || room <= 0 ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>
          <Upload className="h-4 w-4" /> {progress || "Upload videos"}
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm"
            multiple
            className="sr-only"
            disabled={Boolean(progress) || room <= 0}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void upload(files);
            }}
          />
        </label>
        <span className="text-sm text-zinc-400">
          {room <= 0 ? "Remove one to add another." : `MP4, MOV or WebM, up to ${MAX_VIDEO_MB} MB each.`}
        </span>
      </div>
      {problems.length > 0 && (
        <p role="alert" className="mt-2 whitespace-pre-line text-sm text-red-300">
          {problems.join("\n")}
        </p>
      )}
    </div>
  );
}
