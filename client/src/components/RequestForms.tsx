import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle, Loader2 } from "lucide-react";
import { Modal } from "./Modal";
import { EventMultiSelect } from "./EventMultiSelect";
import { loadData } from "@/lib/api";
import { EVENT_KINDS } from "@/lib/event-kinds";
import {
  COHOST_SPLIT,
  COHOST_TASKS,
  CONTACT_FORM,
  WORK_GROUPS,
  type FormField,
  type WorkOption,
} from "@/lib/work-with-us";

type EventOption = { id: string; name: string; type: string; eventDate: string };
type ActiveForm = Pick<WorkOption, "type" | "title" | "bestFor" | "fields">;
type Split = { tasks: Record<string, string>; customTask: string; customWho: string };
type Values = Record<string, string | string[]>;

const emptySplit: Split = { tasks: {}, customTask: "", customWho: "" };

function splitToList(split: Split) {
  const list = COHOST_TASKS.filter((task) => split.tasks[task]).map((task) => ({
    task,
    who: split.tasks[task],
  }));
  const custom = split.customTask.trim();
  return custom ? [...list, { task: custom, who: split.customWho || "undecided" }] : list;
}

function CardList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h5 className="text-xs font-semibold text-[var(--cyan)]">{title}</h5>
      <ul className="mt-1.5 space-y-1 text-sm leading-relaxed text-[#d8e1e8]">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function OptionCard({ option, onOpen }: { option: WorkOption; onOpen: () => void }) {
  return (
    <article className="card flex flex-col hover:translate-y-0">
      <h4 className="text-lg font-semibold text-white">{option.title}</h4>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{option.bestFor}</p>
      <div className="mb-6 mt-5 space-y-4">
        <CardList title="What you get" items={option.get} />
        <CardList title="What we provide" items={option.provide} />
        <CardList title="How you contribute" items={option.contribute} />
      </div>
      <button type="button" onClick={onOpen} className="btn-outline-pill mt-auto self-start">
        {option.button}
      </button>
    </article>
  );
}

/** Rounded boxes to pick any number of event types. */
function KindPicker({ label, value, onChange }: { label: string; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="relative mt-1 flex flex-wrap gap-2">
        {EVENT_KINDS.map((kind) => (
          <label
            key={kind.value}
            className="cursor-pointer rounded-full border border-[var(--border)] px-4 py-2 text-sm text-[#d8e1e8] transition focus-within:ring-2 focus-within:ring-[var(--cyan)] hover:border-[var(--cyan)] has-[:checked]:border-[var(--cyan)] has-[:checked]:bg-[rgba(9,247,223,0.14)] has-[:checked]:text-white"
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={value.includes(kind.value)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, kind.value] : value.filter((v) => v !== kind.value))
              }
            />
            {kind.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** You / us / together, for each part of an event we host together. */
function SplitField({ value, onChange }: { value: Split; onChange: (value: Split) => void }) {
  const picker = (name: string, label: string, who: string, pick: (who: string) => void) => (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 gap-1">
      {COHOST_SPLIT.map((choice) => (
        <label
          key={choice.value}
          className="cursor-pointer rounded-md border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 focus-within:ring-1 focus-within:ring-[var(--cyan)] has-[:checked]:border-[var(--cyan)] has-[:checked]:bg-[rgba(9,247,223,0.12)] has-[:checked]:text-white"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={who === choice.value}
            onChange={() => pick(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </div>
  );
  const row = "flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between";

  return (
    <div className="relative divide-y divide-zinc-800 rounded-lg border border-zinc-700 px-3">
      {COHOST_TASKS.map((task) => (
        <div key={task} className={row}>
          <span className="text-sm text-zinc-200">{task}</span>
          {picker(`split-${task}`, task, value.tasks[task] ?? "", (who) =>
            onChange({ ...value, tasks: { ...value.tasks, [task]: who } })
          )}
        </div>
      ))}
      <div className={row}>
        <input
          className="input-field min-w-0 sm:max-w-[190px]"
          aria-label="Something else"
          placeholder="Something else"
          required={!!value.customWho}
          value={value.customTask}
          onChange={(e) =>
            onChange({
              ...value,
              customTask: e.target.value,
              customWho: e.target.value ? value.customWho : "",
            })
          }
        />
        {picker("split-custom", "Something else", value.customWho, (who) =>
          onChange({ ...value, customWho: who })
        )}
      </div>
    </div>
  );
}

export function RequestForms() {
  const [active, setActive] = useState<ActiveForm | null>(null);
  /** Picked above the cards; every form starts with them. */
  const [kinds, setKinds] = useState<string[]>([]);
  const [values, setValues] = useState<Values>({});
  const [split, setSplit] = useState<Split>(emptySplit);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  // Which opening of the form a reply belongs to, so a late one can't touch another form.
  const session = useRef(0);

  useEffect(() => {
    let cancelled = false;
    loadData<{ events: EventOption[] }>("/data/events-index.json")
      .then((data) => !cancelled && setEvents(data.events ?? []))
      .catch(() => undefined)
      .finally(() => !cancelled && setEventsLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const show = (form: ActiveForm | null) => {
    session.current += 1;
    setActive(form);
    setValues({ eventTypes: kinds });
    setSplit(emptySplit);
    setError("");
    setSuccess(false);
    setLoading(false);
  };

  const setValue = (key: string, value: string | string[]) =>
    setValues((prev) => ({ ...prev, [key]: value }));
  const textOf = (key: string) => (values[key] as string) || "";
  const listOf = (key: string) => (values[key] as string[]) || [];
  const isShown = (field: FormField) =>
    !field.showIf || values[field.showIf.key] === field.showIf.value;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    setError("");

    const body: Record<string, unknown> = {
      type: active.type,
      name: textOf("name"),
      email: textOf("email"),
      linkedin: textOf("linkedin"),
      eventTypes: listOf("eventTypes"),
    };
    for (const field of active.fields.filter(isShown)) {
      if (field.kind === "split") body[field.key] = splitToList(split);
      else if (field.kind === "checks" || field.kind === "events") body[field.key] = listOf(field.key);
      else body[field.key] = textOf(field.key).trim();

      if (field.required && !(body[field.key] as string | unknown[]).length) {
        setError(
          field.kind === "checks" || field.kind === "split"
            ? `Pick at least one option for "${field.label}"`
            : `Please fill in "${field.label}"`
        );
        return;
      }
    }

    const mine = session.current;
    setLoading(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Your request wasn't sent. Check the required fields and try again."
        );
      }
      if (mine === session.current) setSuccess(true);
    } catch (err) {
      if (mine === session.current) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      if (mine === session.current) setLoading(false);
    }
  };

  const renderField = (field: FormField) => {
    const label = field.required ? `${field.label} *` : field.label;

    if (field.kind === "events") {
      return (
        <EventMultiSelect
          key={field.key}
          events={events}
          selected={listOf(field.key)}
          onChange={(ids) => setValue(field.key, ids)}
          loading={eventsLoading}
          label={field.label}
        />
      );
    }
    if (field.kind === "split") {
      return (
        <fieldset key={field.key}>
          <legend className="label">{label}</legend>
          <SplitField value={split} onChange={setSplit} />
        </fieldset>
      );
    }
    if (field.kind === "checks") {
      const picked = listOf(field.key);
      return (
        <fieldset key={field.key}>
          <legend className="label">{label}</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {field.options?.map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer items-center gap-2 py-1.5 text-sm text-zinc-200"
              >
                <input
                  type="checkbox"
                  checked={picked.includes(option.value)}
                  onChange={(e) =>
                    setValue(
                      field.key,
                      e.target.checked
                        ? [...picked, option.value]
                        : picked.filter((value) => value !== option.value)
                    )
                  }
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }

    const shared = {
      className: "input-field",
      required: field.required,
      value: textOf(field.key),
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
      ) => setValue(field.key, e.target.value),
    };
    return (
      <label key={field.key} className="block">
        <span className="label">{label}</span>
        {field.kind === "select" ? (
          <select {...shared}>
            <option value="">Select...</option>
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : field.kind === "textarea" ? (
          <textarea {...shared} rows={3} placeholder={field.placeholder} />
        ) : (
          <input {...shared} placeholder={field.placeholder} />
        )}
      </label>
    );
  };

  return (
    <>
      <KindPicker label="Pick the events you like. We'll add them to your form." value={kinds} onChange={setKinds} />

      {WORK_GROUPS.map((group) => (
        <section key={group.id} id={group.id} className="scroll-mt-28 pt-12">
          <h3 className="text-2xl font-bold text-white">{group.title}</h3>
          <p className="mt-1.5 text-sm text-[var(--muted)]">{group.blurb}</p>
          {group.id === "sponsors-and-partners" && (
            <Link to="/packages" className="btn-primary mt-5">
              See sponsor packages <ArrowRight size={16} />
            </Link>
          )}
          <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {group.options.map((option) => (
              <OptionCard key={option.type} option={option} onOpen={() => show(option)} />
            ))}
          </div>
        </section>
      ))}

      <section className="mt-14 flex flex-col items-start gap-4 border-t border-[var(--border)] pt-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Not sure which one fits?</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">{CONTACT_FORM.bestFor}</p>
        </div>
        <button
          type="button"
          onClick={() => show(CONTACT_FORM)}
          className="btn-outline-pill shrink-0"
        >
          Contact us
        </button>
      </section>

      <Modal open={active !== null} onClose={() => show(null)} title={active?.title ?? ""}>
        {success ? (
          <div role="status" className="flex flex-col items-center py-8 text-center">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <p className="mt-3 text-lg font-semibold text-zinc-100">Request sent</p>
            <p className="mt-1 text-sm text-zinc-400">Thanks. We'll be in touch soon.</p>
            <button type="button" onClick={() => show(null)} className="btn-outline-pill mt-6">
              Close
            </button>
          </div>
        ) : (
          <form key={active?.type} onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-zinc-400">{active?.bestFor}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Your name *</span>
                <input
                  className="input-field"
                  required
                  autoComplete="name"
                  value={textOf("name")}
                  onChange={(e) => setValue("name", e.target.value)}
                />
              </label>
              <label className="block">
                <span className="label">Email *</span>
                <input
                  type="email"
                  className="input-field"
                  required
                  autoComplete="email"
                  value={textOf("email")}
                  onChange={(e) => setValue("email", e.target.value)}
                />
              </label>
            </div>
            <label className="block">
              <span className="label">LinkedIn</span>
              <input
                className="input-field"
                placeholder="https://linkedin.com/in/..."
                value={textOf("linkedin")}
                onChange={(e) => setValue("linkedin", e.target.value)}
              />
            </label>

            <KindPicker
              label="Which types of events? Pick any"
              value={listOf("eventTypes")}
              onChange={(next) => setValue("eventTypes", next)}
            />

            {active?.fields.filter(isShown).map(renderField)}

            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Sending...
                </>
              ) : (
                "Send request"
              )}
            </button>
          </form>
        )}
      </Modal>
    </>
  );
}
