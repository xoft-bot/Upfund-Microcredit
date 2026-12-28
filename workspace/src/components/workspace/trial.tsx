import { useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, RotateCcw, X } from "lucide-react";
import { trial, type NextFault } from "@/lib/api/trial/adapter";
import { chooseAdapter } from "@/lib/api/mode";
import { clearQueue } from "@/lib/offline-queue";
import { roleLabel } from "@/lib/permissions";
import { Drawer, Switch } from "./ui";

const faults: { value: NextFault; label: string; hint: string }[] = [
  { value: "none", label: "Works normally", hint: "" },
  { value: "fail", label: "Is lost before it arrives", hint: "Nothing is saved. Try again from the same form." },
  { value: "lost-reply", label: "Is saved, but no reply comes back", hint: "Try again from the same form: it is posted once." },
  { value: "duplicate", label: "Is sent twice", hint: "A double tap. Only one is carried out." },
  { value: "conflict", label: "Meets a colleague's change", hint: "Someone else changes the same record first." },
  { value: "busy", label: "Is refused as too many requests", hint: "Original Upfund allows 60 requests a minute." },
  { value: "session", label: "Ends the session", hint: "The form stays open while you sign in again." },
];

/** Reviewer controls for trial data. Loaded only while trial data is on. */
export default function TrialPanel({ onClose }: { onClose: () => void }) {
  const t = trial(), queryClient = useQueryClient(), navigate = useNavigate();
  const c = useSyncExternalStore(t.subscribe, t.controls, t.controls);
  const [asking, setAsking] = useState(false), [building, setBuilding] = useState(false);
  function size(on: boolean) { setBuilding(true); setTimeout(() => { t.setLarge(on); setBuilding(false); void queryClient.resetQueries(); }, 60); }
  // Leave the workspace first: a screen still open would otherwise ask the real records for its figures.
  async function leave() { await navigate({ to: "/trial", replace: true }); chooseAdapter("cloud"); queryClient.clear(); }
  const fault = faults.find((f) => f.value === c.next);
  return (
    <Drawer label="Demo data" onClose={onClose}>
      <div className="drawer-head trial-head"><div><h2>Demo data</h2><span className="mono-sub">Invented people and money. Nothing here reaches real records.</span></div><button className="icon-button" onClick={onClose} aria-label="Close demo controls"><X size={18} /></button></div>
      <div className="inline-form">
        <label>Work as<select value={c.actorId} onChange={(e) => { t.actAs(e.target.value); onClose(); void queryClient.resetQueries(); }} data-testid="trial-person">{t.people().map((p) => <option key={p.id} value={p.id}>{p.name} · {p.roles.length ? roleLabel(p.roles) : "Waiting for approval"} · {p.branch}</option>)}</select></label>
      </div>
      <h3 className="panel-title">Rehearse a problem</h3>
      <div className="inline-form">
        <label>The next change<select value={c.next} onChange={(e) => t.set({ next: e.target.value as NextFault, note: null })} data-testid="trial-next">{faults.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
        {fault?.hint && <p className="field-hint">{fault.hint}</p>}
        {c.note && <p className="field-hint" role="status" data-testid="trial-note">{c.note}</p>}
      </div>
      <div className="toggle-list trial-toggles">
        <div className="toggle-row"><div><strong>Slow connection</strong><span>Every request takes 2.5 seconds.</span></div><Switch on={c.speed === "slow"} label="Slow connection" onChange={(on) => t.set({ speed: on ? "slow" : "normal" })} testId="trial-slow" /></div>
        <div className="toggle-row"><div><strong>Pages fail to load</strong><span>Shows the error and Retry.</span></div><Switch on={c.reads === "fail"} label="Pages fail to load" onChange={(on) => { t.set({ reads: on ? "fail" : "ok" }); void queryClient.invalidateQueries({ queryKey: ["portfolio"] }); }} testId="trial-reads" /></div>
        <div className="toggle-row"><div><strong>Large book</strong><span>{building ? "Preparing the records…" : "Adds 2,000 clients, 4,000 payments and 1,000 staff. Starts the records again."}</span></div><Switch on={t.large()} disabled={building} label="Large book" onChange={size} testId="trial-large" /></div>
        <div className="toggle-row"><div><strong>Offline</strong><span>Nothing can be sent or loaded.</span></div><Switch on={c.offline} label="Offline" onChange={(on) => { t.set({ offline: on }); if (!on) void queryClient.invalidateQueries({ queryKey: ["portfolio"] }); }} testId="trial-offline" /></div>
      </div>
      <p className="field-hint" data-testid="trial-calls">{t.callsLastMinute()} requests in the last minute. Original Upfund allows 60.</p>
      <div className="row-actions row-actions-start">
        {asking ? <><span className="muted-action">Every change you made will be lost.</span><button className="button button-small button-primary" onClick={() => { t.reset(); clearQueue(); onClose(); void queryClient.resetQueries(); }} data-testid="trial-reset-confirm">Start again</button><button className="button button-small button-ghost" onClick={() => setAsking(false)}>Keep</button></> : <button className="button button-outline" onClick={() => setAsking(true)} data-testid="trial-reset"><RotateCcw size={15} /> Start again</button>}
        <button className="button button-outline" onClick={leave} data-testid="trial-leave"><LogOut size={15} /> Leave the demo</button>
      </div>
    </Drawer>
  );
}
