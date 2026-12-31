/**
 * Every way to work with Crewbase Collective: the card text, the form behind it
 * and the "Work with us" deck.
 * The form types and field keys must match server/src/routes/forms.ts and client/api/requests.ts.
 */

export type Choice = { value: string; label: string };

export type FormField = {
  key: string;
  label: string;
  kind: "text" | "textarea" | "select" | "checks" | "split" | "events";
  required?: boolean;
  placeholder?: string;
  options?: Choice[];
  /** Show this field only when another field has this value. */
  showIf?: { key: string; value: string };
};

export type WorkOption = {
  type: string;
  title: string;
  /** The pitch, in a line or two. */
  bestFor: string;
  get: string[];
  provide: string[];
  contribute: string[];
  button: string;
  fields: FormField[];
};

export type WorkGroup = {
  id: string;
  title: string;
  blurb: string;
  options: WorkOption[];
};

const text = (key: string, label: string, extra: Partial<FormField> = {}): FormField => ({
  key,
  label,
  kind: "text",
  ...extra,
});

const organization = text("companyName", "Company, community or school");
const website = text("website", "Website or social link", { placeholder: "https://..." });
const city = text("eventLocation", "City or campus", { required: true });
const timing = text("eventTiming", "When", { placeholder: "A date, a month or not sure yet" });
const attendance = text("expectedAttendance", "How many people do you expect?");
const eventIdea: FormField = {
  key: "eventIdea",
  label: "Tell us about the event",
  kind: "textarea",
  required: true,
  placeholder: "Hackathon, pitch competition, workshop, mixer... and who it is for",
};
const comments: FormField = { key: "comments", label: "Anything else?", kind: "textarea" };
const events: FormField = {
  key: "eventIds",
  label: "Which events? Leave empty if you are open to any",
  kind: "events",
};

const helpWith: FormField = {
  key: "helpWith",
  label: "What can you help with?",
  kind: "checks",
  required: true,
  options: [
    { value: "run_the_event", label: "Running the event" },
    { value: "find_a_venue", label: "Finding a venue" },
    { value: "find_sponsors", label: "Finding sponsors" },
    { value: "bring_a_crowd", label: "Bringing a crowd" },
    { value: "find_partners", label: "Finding partners" },
    { value: "something_else", label: "Something else" },
  ],
};

/** The areas a second host can take, leave to us or share. The form adds a custom one. */
export const COHOST_TASKS = [
  "Marketing",
  "Venue support",
  "Sponsor arrangement",
  "Planning and execution",
];

export const COHOST_SPLIT: Choice[] = [
  { value: "applicant", label: "I can" },
  { value: "crewbase", label: "Crewbase" },
  { value: "both", label: "Together" },
];

export const WORK_GROUPS: WorkGroup[] = [
  {
    id: "sponsors-and-partners",
    title: "Sponsors and partners",
    blurb: "For companies, communities and organizers. Back an event, or build one with us.",
    options: [
      {
        type: "sponsorship",
        title: "Sponsor the event",
        bestFor: "Put your brand and product in front of the people who build.",
        get: [
          "Visibility with builders and founders",
          "Real conversations with them at the event",
        ],
        provide: [
          "Sponsorship options for different budgets",
          "An event that is planned, hosted and run for you",
        ],
        contribute: [
          "Funding, credits, prizes, food or swag",
        ],
        button: "Request sponsorship",
        fields: [
          text("companyName", "Company name", { required: true }),
          website,
          { key: "description", label: "What does your company do?", kind: "textarea" },
          {
            key: "sponsorshipDetails",
            label: "What would you like to sponsor?",
            kind: "textarea",
            placeholder: "Money, credits, prizes, food and drinks, swag...",
          },
          events,
          comments,
        ],
      },
      {
        type: "cohost",
        title: "Host with us",
        bestFor: "One event, two teams. Share the work and the spotlight.",
        get: [
          "Your name on the event as a host",
          "Both teams on the run of show",
          "A lighter workload than hosting alone",
        ],
        provide: [
          "Marketing, venue, sponsors, planning or execution, wherever you need us",
        ],
        contribute: [
          "Lead the parts you do best and hand us the rest",
        ],
        button: "Host with us",
        fields: [
          organization,
          website,
          {
            key: "responsibilities",
            label: "Who does what?",
            kind: "split",
            required: true,
          },
          eventIdea,
          city,
          timing,
          comments,
        ],
      },
      {
        type: "managed_event",
        title: "Execute the event with your community",
        bestFor: "You bring the audience and sponsors. We turn them into a well-run event, even if you're in another city or have never run a hackathon.",
        get: [
          "A complete event without building your own team",
          "Both teams on the run of show",
        ],
        provide: [
          "Planning, technical setup and execution, start to finish",
          "Help finding the right venue",
        ],
        contribute: [
          "Bring in sponsors and market the event",
          "Search for a venue with us",
        ],
        button: "Plan my event",
        fields: [
          organization,
          website,
          eventIdea,
          city,
          timing,
          attendance,
          {
            key: "canBring",
            label: "What can you bring?",
            kind: "checks",
            required: true,
            options: [
              { value: "sponsors", label: "Sponsors" },
              { value: "marketing", label: "Marketing and an audience" },
              { value: "venue_leads", label: "Venue leads" },
            ],
          },
          comments,
        ],
      },
      {
        type: "event_support",
        title: "Community support",
        bestFor: "Your event, your lead. We join as your community partner.",
        get: [
          "A builder community behind your event",
          "More reach and credibility",
        ],
        provide: [
          "Our name on your event as community partner",
          "Promotion to our community",
        ],
        contribute: [
          "Plan and run the event",
          "List Crewbase as your community partner",
        ],
        button: "Get our backing",
        fields: [
          organization,
          text("website", "Event page or website", { placeholder: "https://..." }),
          eventIdea,
          city,
          timing,
          attendance,
          {
            key: "supportNeeded",
            label: "What support would help most?",
            kind: "checks",
            required: true,
            options: [
              { value: "promotion", label: "Promotion" },
              { value: "planning_advice", label: "Planning advice" },
              { value: "something_else", label: "Something else" },
            ],
          },
          comments,
        ],
      },
      {
        type: "community_partner",
        title: "Community partner",
        bestFor: "We host the event. Your community shares the spotlight.",
        get: [
          "Exposure to our audience",
          "Your branding on the event",
        ],
        provide: [
          "We plan, host and run everything",
        ],
        contribute: [
          "Help spread the word to your community",
        ],
        button: "Become a partner",
        fields: [
          text("companyName", "Community name", { required: true }),
          website,
          text("communitySize", "Community size and location"),
          {
            key: "promotion",
            label: "How can you help spread the word?",
            kind: "textarea",
            required: true,
            placeholder: "Newsletter, social posts, group chats, campus...",
          },
          events,
          comments,
        ],
      },
      {
        type: "partnership",
        title: "Venue and strategic partners",
        bestFor: "Lend your space, reach or resources and become part of the event.",
        get: [
          "Your space or brand in front of builders and founders",
          "Recognition as an event partner",
        ],
        provide: [
          "An event that is planned, hosted and run for you",
        ],
        contribute: [
          "A venue, media coverage, food, venture support or another resource",
        ],
        button: "Partner with us",
        fields: [
          organization,
          website,
          {
            key: "partnershipType",
            label: "What kind of partner?",
            kind: "select",
            required: true,
            options: [
              { value: "venue", label: "Venue" },
              { value: "media", label: "Media" },
              { value: "food", label: "Food" },
              { value: "ventures", label: "Ventures" },
              { value: "custom", label: "Something else" },
            ],
          },
          text("partnershipCustomType", "What kind?", {
            required: true,
            showIf: { key: "partnershipType", value: "custom" },
          }),
          { key: "description", label: "What can you offer?", kind: "textarea" },
          events,
          comments,
        ],
      },
    ],
  },
  {
    id: "individual-involvement",
    title: "Individual involvement",
    blurb: "Lead, host, volunteer, speak or join the team, and grow your network along the way.",
    options: [
      {
        type: "host",
        title: "Host an event",
        bestFor: "Lead an event with our support, with no monthly commitment.",
        get: [
          "Experience running an event, on your own or with us",
          "Get to know our sponsors, partners and organizers",
        ],
        provide: [
          "Event planning",
          "Event funding in most cases",
        ],
        contribute: [
          "Help with a venue, sponsors, partners or a crowd",
          "Host on campus or anywhere else",
        ],
        button: "Host an event",
        fields: [city, helpWith, { ...eventIdea, required: false }, timing, comments],
      },
      {
        type: "ambassador",
        title: "Become an ambassador",
        bestFor: "Represent Crewbase on your campus, in your city or anywhere else.",
        get: [
          "An official title and more responsibility",
          "Access to our sponsors, partners and organizers",
          "The chance to run events, on your own or with us",
        ],
        provide: [
          "Event planning",
          "Event funding in most cases",
        ],
        contribute: [
          "Help with a venue, sponsors, partners or a crowd",
          "Commitment of one event per month",
        ],
        button: "Apply as ambassador",
        fields: [
          {
            key: "ambassadorType",
            label: "Where would you be an ambassador?",
            kind: "select",
            required: true,
            options: [
              { value: "campus", label: "On campus" },
              { value: "city", label: "In my city or anywhere else" },
            ],
          },
          text("eventLocation", "Which campus or city?", { required: true }),
          helpWith,
          {
            key: "monthlyTime",
            label: "Can you commit to one event per month?",
            kind: "select",
            required: true,
            options: [
              { value: "yes", label: "Yes" },
              { value: "more", label: "Yes, and more" },
              { value: "some_months", label: "Some months" },
            ],
          },
          { key: "comments", label: "Why would you like to be an ambassador?", kind: "textarea" },
        ],
      },
      {
        type: "volunteer",
        title: "Volunteer",
        bestFor: "See how events come together and meet the people behind them.",
        get: [
          "Get to know organizers, partners and sponsors",
          "Hands-on event experience",
        ],
        provide: [
          "A clear role at the event",
        ],
        contribute: [
          "Help with logistics, such as check-in and setup",
        ],
        button: "Volunteer",
        fields: [
          events,
          { key: "comments", label: "How would you like to help?", kind: "textarea" },
        ],
      },
      {
        type: "member",
        title: "Join the team",
        bestFor: "Help build Crewbase itself, part time or full time.",
        get: [
          "A place on the organizing team",
          "Work directly with sponsors, partners and organizers",
        ],
        provide: [
          "A role that fits your skills",
          "Events to work on with the team",
        ],
        contribute: [
          "Host events, or work on design, marketing, partnerships, sponsorships or software",
        ],
        button: "Join the team",
        fields: [
          {
            key: "teamRoles",
            label: "Which roles interest you?",
            kind: "checks",
            required: true,
            options: [
              { value: "event_host", label: "Event host" },
              { value: "designer", label: "Designer" },
              { value: "marketing", label: "Marketing" },
              { value: "event_partnerships", label: "Event partnerships" },
              { value: "event_sponsorships", label: "Event sponsorships" },
              { value: "software_developer", label: "Software developer" },
              { value: "other", label: "Another role" },
            ],
          },
          {
            key: "commitment",
            label: "How much time?",
            kind: "select",
            required: true,
            options: [
              { value: "part_time", label: "Part time" },
              { value: "full_time", label: "Full time" },
            ],
          },
          text("website", "Portfolio or website", { placeholder: "https://..." }),
          {
            key: "comments",
            label: "Tell us about your experience",
            kind: "textarea",
            placeholder: "If you picked another role, tell us which one",
          },
        ],
      },
      {
        type: "judging_speaking",
        title: "Speak or judge",
        bestFor: "Share what you know with people who are building.",
        get: [
          "Meet builders, founders and sponsors",
          "Your profile on the event page",
        ],
        provide: [
          "Event details and judging criteria",
        ],
        contribute: [
          "Give a talk, judge projects or do both",
        ],
        button: "Speak or judge",
        fields: [
          {
            key: "judgingSpeakingRole",
            label: "What would you like to do?",
            kind: "select",
            required: true,
            options: [
              { value: "speaking", label: "Speak" },
              { value: "judging", label: "Judge" },
              { value: "both", label: "Both" },
            ],
          },
          { key: "comments", label: "Your expertise or talk topic", kind: "textarea" },
          events,
        ],
      },
    ],
  },
];

export const CONTACT_FORM: Pick<WorkOption, "type" | "title" | "bestFor" | "fields"> = {
  type: "contact_us",
  title: "Contact us",
  bestFor: "Ask a question, or tell us what you have in mind and we'll suggest a fit.",
  fields: [{ key: "comments", label: "Message", kind: "textarea", required: true }],
};
