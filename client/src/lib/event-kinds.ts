/**
 * The kinds of events we host: the cards on the home page, and the choices under "Work with us".
 * The values must match `eventTypes` in server/src/routes/forms.ts and client/api/requests.ts.
 */
export const EVENT_KINDS = [
  { value: "hackathons", label: "Hackathons", about: "Build something real in a day or a weekend, then show it to judges." },
  { value: "workshops", label: "Workshops", about: "Hands-on sessions where you leave with a new skill or a working build." },
  { value: "conferences", label: "Conferences", about: "Talks and demos from the people shaping what comes next." },
  { value: "panels", label: "Panels", about: "Founders, operators and investors answer the questions you bring." },
  { value: "dinners", label: "Dinners", about: "A small table, good food and unhurried conversation." },
  { value: "mixers", label: "Mixers", about: "Meet future co-founders, teammates and friends." },
  { value: "pitch_events", label: "Pitch events", about: "Founders pitch, judges give feedback and the room gets to know you." },
  { value: "happy_hours", label: "Happy hours", about: "Drop in after work and catch up with the community." },
  { value: "parties", label: "Parties", about: "Celebrate launches, holidays and everything we built together." },
];
