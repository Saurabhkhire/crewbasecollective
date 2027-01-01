import { Router } from "express";
import { z } from "zod";
import { getSupabase } from "../supabase.js";
import { buildRequestEmailHtml, isSmtpConfigured, resolveSmtpConfig, sendNotificationEmail } from "../email.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const publicFormsRouter = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEventsIndex(): { id: string; name: string }[] {
  const candidates = [
    path.resolve(__dirname, "../../../client/public/data/events-index.json"),
    path.resolve(process.cwd(), "client/public/data/events-index.json"),
    path.resolve(process.cwd(), "data/events-index.json"),
  ];
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
        events: { id: string; name: string }[];
      };
      return data.events || [];
    } catch {
      /* try next */
    }
  }
  return [];
}

const subscribeSchema = z.object({
  email: z.string().email(),
});

publicFormsRouter.post("/subscribe", async (req, res) => {
  try {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Valid email required" });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const supabase = getSupabase();
    if (!supabase) {
      console.error("[Subscribe] Supabase not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
      res.status(503).json({
        error: "Subscriptions are temporarily unavailable. Please try again later.",
      });
      return;
    }
    const { error } = await supabase.from("subscribers").upsert(
      { email },
      { onConflict: "email", ignoreDuplicates: true }
    );
    if (error) {
      console.error("[Subscribe] Supabase error:", error.message, error);
      // Unique race: treat as success
      if (error.code === "23505") {
        res.json({ success: true, stored: true });
        return;
      }
      res.status(500).json({
        error: "Could not save subscription. Please try again.",
      });
      return;
    }
    res.json({ success: true, stored: true });
  } catch (err) {
    console.error("[Subscribe]", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Keep the request types and fields the same in server/src/routes/forms.ts,
// client/api/requests.ts and client/src/lib/work-with-us.ts.
const optionalText = z.string().optional();
const requiredText = z.string().trim().min(1);
const eventIds = z.array(z.string()).optional().default([]);

const eventTypes = z
  .array(
    z.enum([
      "hackathons",
      "workshops",
      "conferences",
      "panels",
      "dinners",
      "mixers",
      "pitch_events",
      "happy_hours",
      "parties",
    ])
  )
  .optional()
  .default([]);

const person = {
  name: requiredText,
  email: z.string().email(),
  linkedin: optionalText,
  comments: optionalText,
  eventTypes,
};
const organization = { companyName: optionalText, website: optionalText };
const eventPlan = {
  eventIdea: requiredText,
  eventLocation: requiredText,
  eventTiming: optionalText,
};
const helpWith = z
  .array(
    z.enum([
      "run_the_event",
      "find_a_venue",
      "find_sponsors",
      "bring_a_crowd",
      "find_partners",
      "something_else",
    ])
  )
  .min(1);

const requestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("cohost"),
    ...person,
    ...organization,
    ...eventPlan,
    responsibilities: z
      .array(
        z.object({
          task: requiredText,
          who: z.enum(["applicant", "crewbase", "both", "undecided"]),
        })
      )
      .min(1),
  }),
  z.object({
    type: z.literal("managed_event"),
    ...person,
    ...organization,
    ...eventPlan,
    expectedAttendance: optionalText,
    canBring: z.array(z.enum(["sponsors", "marketing", "venue_leads"])).min(1),
  }),
  z.object({
    type: z.literal("event_support"),
    ...person,
    ...organization,
    ...eventPlan,
    expectedAttendance: optionalText,
    supportNeeded: z
      .array(z.enum(["promotion", "planning_advice", "something_else"]))
      .min(1),
  }),
  z.object({
    type: z.literal("community_partner"),
    ...person,
    companyName: requiredText,
    website: optionalText,
    communitySize: optionalText,
    promotion: requiredText,
    eventIds,
  }),
  z.object({
    type: z.literal("sponsorship"),
    ...person,
    companyName: requiredText,
    website: optionalText,
    description: optionalText,
    sponsorshipDetails: optionalText,
    eventIds,
  }),
  z.object({
    type: z.literal("partnership"),
    ...person,
    ...organization,
    partnershipType: z.enum(["venue", "media", "food", "ventures", "custom"]),
    partnershipCustomType: optionalText,
    description: optionalText,
    eventIds,
  }),
  z.object({
    type: z.literal("host"),
    ...person,
    ...eventPlan,
    eventIdea: optionalText,
    helpWith,
  }),
  z.object({
    type: z.literal("ambassador"),
    ...person,
    ambassadorType: z.enum(["campus", "city"]),
    eventLocation: requiredText,
    helpWith,
    monthlyTime: z.enum(["yes", "more", "some_months"]),
  }),
  z.object({ type: z.literal("volunteer"), ...person, eventIds }),
  z.object({
    type: z.literal("member"),
    ...person,
    teamRoles: z
      .array(
        z.enum([
          "event_host",
          "designer",
          "marketing",
          "event_partnerships",
          "event_sponsorships",
          "software_developer",
          "other",
        ])
      )
      .min(1),
    commitment: z.enum(["part_time", "full_time"]),
    website: optionalText,
  }),
  z.object({
    type: z.literal("judging_speaking"),
    ...person,
    judgingSpeakingRole: z.enum(["judging", "speaking", "both"]),
    eventIds,
  }),
  z.object({ type: z.literal("contact_us"), ...person, comments: requiredText }),
]);

type RequestData = z.infer<typeof requestSchema>;

const REQUEST_TITLES: Record<RequestData["type"], string> = {
  cohost: "Host with us",
  managed_event: "Execute the event with your community",
  event_support: "Community support",
  community_partner: "Community partner",
  sponsorship: "Sponsorship",
  partnership: "Venue or strategic partner",
  host: "Host an event (individual)",
  ambassador: "Ambassador",
  volunteer: "Volunteer",
  member: "Join the team",
  judging_speaking: "Speak or judge",
  contact_us: "Contact us",
};

const WHO_LABELS = {
  applicant: "they can do it",
  crewbase: "they want us to do it",
  both: "together",
  undecided: "not decided",
};

/** "software_developer" -> "Software developer" */
const readable = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

/** The rows of the notification email. Empty rows are left out by the email template. */
function requestEmailRows(
  data: RequestData,
  events: { id: string; name: string }[]
): Record<string, string | undefined> {
  const list = (values: string[]) => values.map(readable).join(", ");
  const rows: Record<string, string | undefined> = {
    "Request Type": REQUEST_TITLES[data.type],
    Name: data.name,
    Email: data.email,
    LinkedIn: data.linkedin,
  };
  rows["Event Types"] = list(data.eventTypes);
  if ("companyName" in data) rows.Organization = data.companyName;
  if ("website" in data) rows.Website = data.website;
  if ("description" in data) rows.Description = data.description;
  if ("sponsorshipDetails" in data) rows["Sponsorship Details"] = data.sponsorshipDetails;
  if ("partnershipType" in data) {
    rows["Partnership Type"] =
      data.partnershipType === "custom"
        ? data.partnershipCustomType || "Something else"
        : readable(data.partnershipType);
  }
  if ("communitySize" in data) rows["Community Size"] = data.communitySize;
  if ("promotion" in data) rows["How They Can Promote"] = data.promotion;
  if ("responsibilities" in data) {
    rows["Who Does What"] = data.responsibilities
      .map(({ task, who }) => `${task}: ${WHO_LABELS[who]}`)
      .join("; ");
  }
  if ("ambassadorType" in data) {
    rows["Ambassador Type"] = data.ambassadorType === "campus" ? "On campus" : "City or elsewhere";
  }
  if ("eventIdea" in data) rows["Event Idea"] = data.eventIdea;
  if ("eventLocation" in data) rows["City or Campus"] = data.eventLocation;
  if ("eventTiming" in data) rows.When = data.eventTiming;
  if ("expectedAttendance" in data) rows["Expected Attendance"] = data.expectedAttendance;
  if ("canBring" in data) rows["Can Bring"] = list(data.canBring);
  if ("supportNeeded" in data) rows["Support Needed"] = list(data.supportNeeded);
  if ("helpWith" in data) rows["Can Help With"] = list(data.helpWith);
  if ("monthlyTime" in data) rows["One Event per Month"] = readable(data.monthlyTime);
  if ("teamRoles" in data) rows.Roles = list(data.teamRoles);
  if ("commitment" in data) rows.Commitment = readable(data.commitment);
  if ("judgingSpeakingRole" in data) rows.Role = readable(data.judgingSpeakingRole);
  rows.Comments = data.comments;
  if ("eventIds" in data) {
    const names = events.filter((e) => data.eventIds.includes(e.id)).map((e) => e.name);
    rows.Events = names.join(", ") || "Any event";
  }
  return rows;
}

publicFormsRouter.post("/requests", async (req, res) => {
  try {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const data = parsed.data;
    const emailData = requestEmailRows(data, loadEventsIndex());

    const sent = await sendNotificationEmail({
      subject: `[Crewbase] ${REQUEST_TITLES[data.type]}: ${data.name}`,
      html: buildRequestEmailHtml(emailData),
    });

    if (!sent) {
      const config = resolveSmtpConfig();
      const smtpConfigured = isSmtpConfigured(config) && Boolean(config.notifyEmail);
      if (smtpConfigured) {
        res.status(500).json({ error: "Could not send request email" });
        return;
      }
      console.log("[Request] SMTP not configured. Payload:", emailData);
    }

    res.status(201).json({ success: true, emailed: sent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});
