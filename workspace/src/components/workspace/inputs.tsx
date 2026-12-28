// Form fields: labels above, a short message under the field when something is wrong, and typing help for money and phone numbers.
import { useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";

type Plain = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & { value: string; onChange: (value: string) => void; "data-testid"?: string };
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function problem(el: Control, label: string) {
  const v = el.validity, name = label.toLowerCase();
  if (v.valid) return "";
  if (v.customError) return el.validationMessage;
  if (v.valueMissing) return el.tagName === "SELECT" || el.type === "date" ? `Choose the ${name}.` : `Enter the ${name}.`;
  if (v.typeMismatch && el.type === "email") return "Enter an email address such as name@example.com.";
  if (v.tooShort) return `Enter at least ${(el as HTMLInputElement).minLength} characters.`;
  return el.validationMessage;
}
/** A label above its field. Required fields carry a star; optional ones say so. A mistake is explained once the person moves on from the field. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const [wrong, setWrong] = useState("");
  const optional = / \(optional\)$/i.test(label), name = label.replace(/ \(optional\)$/i, "");
  return (
    <label className={wrong ? "field-wrong" : undefined} onBlur={(e) => { if (e.target instanceof HTMLElement && "validity" in e.target) setWrong(problem(e.target as unknown as Control, name.replace(/ \(.*\)$/, ""))); }} onInput={() => { if (wrong) setWrong(""); }}>
      <span className="field-name">{name}{optional && <small> optional</small>}</span>
      {children}
      {hint && !wrong && <small className="field-hint">{hint}</small>}
      {wrong && <small className="field-error" role="alert">{wrong}</small>}
    </label>
  );
}

const group = (raw: string) => raw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/** Whole shillings, grouped in thousands as they are typed. The value handed on is digits only. */
export function AmountInput({ value, onChange, ...rest }: Plain) {
  const ref = useRef<HTMLInputElement>(null), after = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current, right = after.current; after.current = null;
    if (!el || right === null || document.activeElement !== el) return;
    let at = el.value.length, left = right; while (at > 0 && left > 0) { at -= 1; if (/\d/.test(el.value[at] ?? "")) left -= 1; }
    el.setSelectionRange(at, at);
  });
  return <input {...rest} ref={ref} type="text" inputMode="numeric" autoComplete="off" maxLength={15} value={group(value)} onChange={(e) => {
    if (/[^\d,\s]/.test(e.target.value)) return; // a decimal point, minus or letter is not a whole amount
    after.current = e.target.value.slice(e.target.selectionStart ?? 0).replace(/\D/g, "").length;
    onChange(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 11));
  }} />;
}

/** Spaces a Ugandan number as it is typed: 0772 123 456 or +256 772 123 456. */
export function phoneText(raw: string) {
  const plus = raw.trim().startsWith("+"), d = raw.replace(/\D/g, "");
  if (plus || (d.startsWith("256") && d.length > 9)) return `+${d.slice(0, 12)}`.replace(/^\+(\d{3})(\d{1,3})?(\d{1,3})?(\d{1,3})?.*$/, (_m, a: string, b = "", c = "", e = "") => `+${[a, b, c, e].filter(Boolean).join(" ")}`);
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 10)].filter(Boolean).join(" ");
}
export const phoneComplete = (text: string) => /^(0\d{9}|256\d{9})$/.test(text.replace(/\D/g, ""));
export function PhoneInput({ value, onChange, ...rest }: Plain) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { ref.current?.setCustomValidity(value && !phoneComplete(value) ? "Enter 10 digits starting with 0, or +256 and 9 digits." : ""); });
  return <input placeholder="e.g. 0772 123 456" {...rest} ref={ref} type="tel" inputMode="tel" autoComplete="off" value={value} onChange={(e) => {
    const typed = e.target.value, shorter = typed.length < value.length;
    onChange(shorter ? typed : phoneText(typed));
  }} />;
}
