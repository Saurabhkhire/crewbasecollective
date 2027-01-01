import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Lightbox, Thumb, type Photo } from "@/components/PhotoViewer";
import { VideoGrid, type Video } from "@/components/VideoGrid";
import { loadData } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface EventPhotos {
  slug: string;
  name: string;
  eventDate: string;
  photos: Photo[];
  videos: Video[];
}

const FIRST = 12;

function EventGallery({ event, onOpen }: { event: EventPhotos; onOpen: (index: number) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? event.photos : event.photos.slice(0, FIRST);
  return (
    <section>
      <h2 className="text-xl font-bold text-white">
        <Link to={`/events/${event.slug}`} className="transition hover:text-[var(--cyan)]">
          {event.name}
        </Link>
      </h2>
      <p className="mt-1 text-sm text-[var(--muted)]">{formatDate(event.eventDate)}</p>
      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((photo, i) => (
          <li key={photo.imageUrl}>
            <button
              type="button"
              aria-label={`Open ${photo.title || `photo ${i + 1} of ${event.name}`}`}
              onClick={() => onOpen(i)}
              className="block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[var(--panel)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cyan)]"
            >
              <Thumb photo={photo} className="h-full w-full object-cover transition duration-300 hover:scale-[1.03]" />
            </button>
          </li>
        ))}
      </ul>
      {!all && event.photos.length > FIRST && (
        <button type="button" className="btn-outline-pill mt-5" onClick={() => setAll(true)}>
          Show all {event.photos.length} photos
        </button>
      )}
      {event.videos.length > 0 && (
        <div className="mt-6">
          <VideoGrid videos={event.videos} />
        </div>
      )}
    </section>
  );
}

export default function MomentsPage() {
  const [events, setEvents] = useState<EventPhotos[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<{ photos: Photo[]; start: number } | null>(null);

  useEffect(() => {
    loadData<{ events: EventPhotos[] }>("/data/moments.json")
      .then((data) => setEvents(data.events))
      .catch(() => setError(true));
  }, []);

  return (
    <div className="mx-auto w-[90%] max-w-6xl pb-20 pt-[130px]">
      <h1 className="section-title">Community Moments</h1>
      <p className="section-subtitle">Photos and videos from our events, newest first.</p>
      {error ? (
        <p className="mt-12 text-[var(--muted)]">The photos couldn't load. Please try again shortly.</p>
      ) : !events ? (
        <Loader2 aria-label="Loading photos" className="mx-auto mt-12 h-8 w-8 animate-spin text-[var(--cyan)]" />
      ) : !events.length ? (
        <p className="mt-12 text-[var(--muted)]">No photos yet.</p>
      ) : (
        <div className="mt-12 space-y-16">
          {events.map((event) => (
            <EventGallery
              key={event.slug}
              event={event}
              onOpen={(start) =>
                setOpen({ photos: event.photos.map((p) => ({ ...p, title: p.title || event.name })), start })
              }
            />
          ))}
        </div>
      )}
      {open && <Lightbox photos={open.photos} start={open.start} onClose={() => setOpen(null)} />}
    </div>
  );
}
