import { Routes, Route, Navigate } from "react-router-dom";
import AdminLayout from "@/pages/admin/Layout";
import AdminHome from "@/pages/admin/Home";
import AdminCompanies from "@/pages/admin/Companies";
import AdminPeople from "@/pages/admin/People";
import AdminEvents from "@/pages/admin/Events";
import AdminEventDetail from "@/pages/admin/EventDetail";
import AdminSponsorPackages from "@/pages/admin/SponsorPackages";
import AdminSettings from "@/pages/admin/Settings";

/** Reuses client admin pages — same /admin/* paths. */
export default function App() {
  return (
    <Routes>
      <Route path="/admin/login" element={<Navigate to="/admin/events" replace />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="/admin/events" replace />} />
        <Route path="home" element={<AdminHome />} />
        <Route path="companies" element={<AdminCompanies />} />
        <Route path="people" element={<AdminPeople />} />
        <Route path="events" element={<AdminEvents />} />
        <Route path="events/:id" element={<AdminEventDetail />} />
        <Route path="packages" element={<AdminSponsorPackages />} />
        <Route path="emails" element={<Navigate to="/admin/settings" replace />} />
        <Route path="settings" element={<AdminSettings />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin/events" replace />} />
    </Routes>
  );
}
