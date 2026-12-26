const FIELDS = [
  ["rules", "Rules", "Team size, what is allowed, what must be used…"],
  ["submission", "Submission", "What to hand in, where, and by when"],
  ["judging", "Judging", "Criteria and how winners are chosen"],
] as const;

/** Plain-text sections of an event. Empty ones are not shown on the website. */
export function RulesFields({
  values,
  disabled,
  onChange,
}: {
  values: Record<string, string>;
  disabled?: boolean;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <div className="space-y-4">
      {FIELDS.map(([key, label, placeholder]) => (
        <label key={key} className="block">
          <span className="label">{label}</span>
          <textarea
            className="input-field"
            rows={5}
            disabled={disabled}
            placeholder={placeholder}
            value={values[key] ?? ""}
            onChange={(e) => onChange(key, e.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
