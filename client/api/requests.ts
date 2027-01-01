import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";
import { z } from "zod";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildRequestEmailHtml(
  data: Record<string, string | string[] | undefined>
): string {
  const rows = Object.entries(data)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([key, value]) => {
      const label = escapeHtml(key);
      const display = escapeHtml(
        Array.isArray(value) ? value.join(", ") : String(value)
      );
      return `<tr><td style="padding:8px 12px;font-weight:600;color:#374151;vertical-align:top">${label}</td><td style="padding:8px 12px;color:#111827">${display}</td></tr>`;
    })
    .join("");

  return `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto">
      <div style="background:#111a57;padding:24px;border-radius:8px 8px 0 0">
        <h1 style="color:white;margin:0;font-size:20px">Crewbase Collective</h1>
        <p style="color:#bcd4ff;margin:4px 0 0;font-size:14px">New Request Submission</p>
      </div>
      <div style="background:#f9fafb;padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
        <table style="width:100%;border-collapse:collapse">${rows}</table>
      </div>
    </div>
  `;
}

const SMTP_PRESETS = {
  gmail: { host: "smtp.gmail.com", port: "587" },
  brevo: { host: "smtp-relay.brevo.com", port: "587" },
} as const;

function parseSmtpProvider(value: string | undefined): "gmail" | "brevo" {
  const raw = (value || "").trim().toLowerCase();
  if (raw === "brevo" || raw === "sendinblue") return "brevo";
  return "gmail";
}

function extractEmailAddress(value: string): string {
  const angle = value.match(/<([^>]+)>/);
  return (angle ? angle[1] : value).trim().toLowerCase();
}

function fromAddressForMailbox(from: string, user: string): string {
  const mailbox = user.trim();
  if (!mailbox) return from;
  if (extractEmailAddress(from) === mailbox.toLowerCase()) return from;
  const nameMatch = from.match(/^(.*)</);
  const name =
    (nameMatch ? nameMatch[1] : from).trim().replace(/^"|"$/g, "") ||
    "Crewbase Collective";
  if (!from.includes("<") && from.includes("@")) {
    return `Crewbase Collective <${mailbox}>`;
  }
  return `${name} <${mailbox}>`;
}

function envSmtp() {
  const provider = parseSmtpProvider(process.env.SMTP_PROVIDER);
  const preset = SMTP_PRESETS[provider];
  const user =
    provider === "brevo"
      ? (process.env.BREVO_SMTP_USER || process.env.SMTP_USER || "").trim()
      : (process.env.GMAIL_SMTP_USER || process.env.SMTP_USER || "").trim();
  const pass =
    provider === "brevo"
      ? (
          process.env.BREVO_SMTP_KEY ||
          process.env.BREVO_SMTP_PASS ||
          process.env.SMTP_PASS ||
          ""
        ).trim()
      : (process.env.GMAIL_SMTP_PASS || process.env.SMTP_PASS || "").trim();
  const fromRaw =
    (process.env.SMTP_FROM || "").trim() ||
    "Crewbase Collective <events@crewbasecollective.com>";
  const from =
    provider === "gmail" ? fromAddressForMailbox(fromRaw, user) : fromRaw;
  const to = (process.env.NOTIFY_EMAIL || "").trim();
  return {
    host: preset.host,
    port: parseInt(preset.port, 10),
    user,
    pass,
    from,
    to,
  };
}

async function sendNotificationEmail(options: {
  subject: string;
  html: string;
}): Promise<boolean> {
  const { host, port, user, pass, from, to } = envSmtp();

  if (!host || !user || !pass || !to) {
    console.log("[Email] SMTP not configured. Would send:", options.subject);
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from,
      to,
      subject: options.subject,
      html: options.html,
    });
    return true;
  } catch (err) {
    console.error("[Email] Failed to send:", err);
    return false;
  }
}

function isSmtpConfigured(): boolean {
  const { host, user, pass, to } = envSmtp();
  return Boolean(host && user && pass && to);
}

async function loadEventsIndex(): Promise<{ id: string; name: string }[]> {
  const bases = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
    "https://crewbasecollective.com",
  ].filter(Boolean);

  for (const base of bases) {
    try {
      const res = await fetch(`${base}/data/events-index.json`);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        events?: { id: string; name: string }[];
      };
      return data.events || [];
    } catch {
      /* try next */
    }
  }
  return [];
}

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const emailData = requestEmailRows(data, await loadEventsIndex());

    const sent = await sendNotificationEmail({
      subject: `[Crewbase] ${REQUEST_TITLES[data.type]}: ${data.name}`,
      html: buildRequestEmailHtml(emailData),
    });

    if (!sent && isSmtpConfigured()) {
      res.status(500).json({ error: "Could not send request email" });
      return;
    }

    if (!sent) {
      console.log("[Request] SMTP not configured. Payload:", emailData);
    }

    res.status(201).json({ success: true, emailed: sent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
}
