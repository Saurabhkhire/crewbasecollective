import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { EventCard } from "@/components/EventCard";
import { VideoGrid, type Video } from "@/components/VideoGrid";
import { WireStage } from "@/components/WireStage";
import { FeaturedLogos, MovingLogos, type LogoCompany } from "@/components/LogoRow";
import { Lightbox, PhotoBox, type Photo } from "@/components/PhotoViewer";
import { loadData } from "@/lib/api";
import { EVENT_KINDS } from "@/lib/event-kinds";
import { partitionEventsBySchedule } from "@/lib/utils";

interface EventRow {
  id: string;
  slug: string;
  name: string;
  type: string;
  isPartnerEvent: boolean;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  coverImageUrl: string | null;
}

function EventGrid({ events }: { events: EventRow[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((event) => (
        <EventCard
          key={event.id}
          slug={event.slug}
          name={event.name}
          type={event.type}
          isPartnerEvent={event.isPartnerEvent}
          eventDate={event.eventDate}
          endDate={event.endDate}
          startTime={event.startTime}
          endTime={event.endTime}
          location={event.location}
          coverImageUrl={event.coverImageUrl}
        />
      ))}
    </div>
  );
}

/** From data/home.json, edited under "Home page" in the CMS. */
interface HomeContent {
  stats: { value: string; label: string }[];
  /** Empty when the box is turned off. */
  photoBox: Photo[];
  featuredCompanies: LogoCompany[];
  companies: LogoCompany[];
  moments: Photo[];
  videos: Video[];
  featuredEventIds: string[];
}

const section = "mx-auto mb-20 w-[90%] max-w-6xl";

export default function HomePage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [home, setHome] = useState<HomeContent | null>(null);
  const [openMoment, setOpenMoment] = useState<number | null>(null);

  useEffect(() => {
    loadData<{ events: EventRow[] }>("/data/events-index.json")
      .then((data) => setEvents(data.events || []))
      .catch(() => setEvents([]));
    loadData<HomeContent>("/data/home.json")
      .then(setHome)
      .catch(() => undefined);
  }, []);

  const upcoming = partitionEventsBySchedule(events).upcoming.slice(0, 3);
  const featured = (home?.featuredEventIds ?? []).flatMap((id) => events.find((e) => e.id === id) ?? []);
  const hasBox = Boolean(home?.photoBox.length);

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Build. Meet. Grow together.</div>
          <h1 className="hero-title">
            Building communities
            <br />
            through events that
            <br />
            <span className="hero-title-accent">shape the future.</span>
          </h1>
          <p className="hero-lead">
            We bring together builders, founders, and innovators through hackathons, pitch
            events, workshops, and community events.
          </p>
          <div className="flex flex-wrap gap-4">
            <Link to="/people" className="btn-primary">
              Meet the Community <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        <WireStage />
      </section>

      {home && (
        <>
          <section
            className={`relative z-[5] mb-20 px-[5%] ${
              hasBox ? "grid items-center gap-12 lg:grid-cols-[minmax(0,540px)_minmax(0,460px)] lg:justify-between lg:gap-24" : ""
            }`}
          >
            {home.stats.length > 0 && (
              <dl className={`grid grid-cols-2 gap-x-10 gap-y-12 ${hasBox ? "" : "lg:grid-cols-4"}`}>
                {home.stats.map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-2 text-[15px] text-[var(--muted)]">{stat.label}</dt>
                    <dd className="text-[40px] font-bold leading-none text-white sm:text-[48px]">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <PhotoBox photos={home.photoBox} />
          </section>

          {home.companies.length > 0 && (
            <section className="mb-20">
              <div className="mx-auto mb-6 w-[90%] max-w-6xl">
                <h2 className="section-title">Featured Sponsors &amp; Partners</h2>
              </div>
              {home.featuredCompanies.length > 0 && (
                <div className="mx-auto mb-16 w-[90%]">
                  <FeaturedLogos companies={home.featuredCompanies} />
                </div>
              )}
              <MovingLogos companies={home.companies} />
            </section>
          )}

          {home.moments.length + home.videos.length > 0 && (
            <section className={section}>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <h2 className="section-title">Community Moments</h2>
                <Link to="/moments" className="btn-outline-pill">
                  Show more photos <ArrowRight size={14} />
                </Link>
              </div>
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {home.moments.map((photo, i) => (
                  <li key={photo.imageUrl}>
                    <button type="button" onClick={() => setOpenMoment(i)} className="group block w-full text-left">
                      <img
                        src={photo.imageUrl}
                        alt={photo.title ? "" : "Event photo"}
                        loading="lazy"
                        className="aspect-[4/3] w-full rounded-2xl bg-[var(--panel)] object-cover"
                      />
                      {photo.title && (
                        <span className="mt-3 block font-semibold text-white transition group-hover:text-[var(--cyan)]">
                          {photo.title}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              {home.videos.length > 0 && (
                <div className="mt-10">
                  <VideoGrid videos={home.videos} />
                </div>
              )}
            </section>
          )}
        </>
      )}

      <section className={section}>
        <h2 className="section-title mb-6">What we host</h2>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          {EVENT_KINDS.map((kind) => (
            <li key={kind.value} className="rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-4 sm:p-5">
              <h3 className="font-semibold text-white">{kind.label}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{kind.about}</p>
            </li>
          ))}
          <li>
            <Link
              to="/get-involved"
              className="flex h-full flex-col rounded-2xl border border-[var(--cyan)] bg-[rgba(9,247,223,0.08)] p-4 sm:p-5 transition hover:bg-[rgba(9,247,223,0.16)]"
            >
              <h3 className="font-semibold text-white">Get involved</h3>
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-[var(--cyan)]">
                Find out more <ArrowRight size={14} />
              </p>
            </Link>
          </li>
        </ul>
      </section>

      {[
        { title: "Upcoming Events", list: upcoming },
        { title: "Featured Events", list: featured },
      ].map(
        ({ title, list }) =>
          list.length > 0 && (
            <section key={title} className={section}>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <h2 className="section-title">{title}</h2>
                <Link to="/events" className="btn-outline-pill">
                  All Events <ArrowRight size={14} />
                </Link>
              </div>
              <EventGrid events={list} />
            </section>
          )
      )}

      {home && openMoment !== null && (
        <Lightbox photos={home.moments} start={openMoment} onClose={() => setOpenMoment(null)} />
      )}
    </>
  );
}
