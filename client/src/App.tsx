import { lazy, Suspense } from "react";
import { Routes, Route, Outlet, Navigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ScrollToTop } from "@/components/ScrollToTop";
import { WireAmbient } from "@/components/WireAmbient";
import HomePage from "@/pages/Home";
import EventsPage from "@/pages/Events";
import EventDetailPage from "@/pages/EventDetail";
import SponsorsPage from "@/pages/Sponsors";
import SponsorPackagesPage from "@/pages/SponsorPackages";
import SponsorDeckPage from "@/pages/SponsorDeck";
import MomentsPage from "@/pages/Moments";
import PeoplePage from "@/pages/People";
import GetInvolvedPage from "@/pages/GetInvolved";
import NotFoundPage from "@/pages/NotFound";

// Loaded on its own, so the editor does not slow down the rest of the site.
const PitchDeckCreatePage = lazy(() => import("@/pages/PitchDeckCreate"));

function PublicLayout() {
  return (
    <div className="relative flex min-h-screen flex-col">
      <ScrollToTop />
      <WireAmbient />
      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />
        <main className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* No menu, and not linked from anywhere: only for people who know the address. */}
      <Route
        path="/pitch-deck-create"
        element={
          <Suspense fallback={null}>
            <PitchDeckCreatePage />
          </Suspense>
        }
      />
      <Route element={<PublicLayout />}>
        <Route path="/packages/:slug" element={<SponsorDeckPage />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:slug" element={<EventDetailPage />} />
        <Route path="/sponsors" element={<SponsorsPage />} />
        <Route path="/packages" element={<SponsorPackagesPage />} />
        <Route path="/moments" element={<MomentsPage />} />
        <Route path="/people" element={<PeoplePage />} />
        <Route path="/join" element={<Navigate to="/get-involved" replace />} />
        <Route path="/get-involved" element={<GetInvolvedPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
