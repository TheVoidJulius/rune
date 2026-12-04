export default function Field(props: { label: string; value: string; onChange: (v: string) => void; error?: string; type?: string; autoComplete?: string; min?: string; inputMode?: "numeric" }) {
  return (
    <label className="block">
      <span className="text-xs text-dim">{props.label}</span>
      <input
        type={props.type ?? "text"}
        value={props.value}
        min={props.min}
        inputMode={props.inputMode}
        autoComplete={props.autoComplete}
        aria-invalid={Boolean(props.error)}
        onChange={(e) => props.onChange(e.target.value)}
        className={`mt-1 w-full rounded-[10px] border bg-night px-3.5 py-2.5 text-sm outline-none transition-colors ${props.error ? "border-alert" : "border-line focus:border-dim"}`}
      />
      {props.error && <span className="mt-1 block text-xs text-alert">{props.error}</span>}
    </label>
  );
}
