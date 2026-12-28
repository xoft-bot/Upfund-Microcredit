// The loans that became overdue this week: figures and names from the records, with a short AI-written note built from the totals only.
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { isTrial, overdueTextQuery } from "@/lib/workspace";
import type { OverdueFigures, OverdueRow } from "@/lib/overdue-summary";
import { money } from "./ui";

export function OverdueSummary({ rows, figures, link, note }: { rows: OverdueRow[]; figures: OverdueFigures | null; link: (row: OverdueRow, children: ReactNode) => ReactNode; note?: string }) {
  const written = useQuery(overdueTextQuery(figures));
  return (
    <section className="panel list-card" aria-label="New overdue loans" data-testid="overdue-summary">
      <div className="section-head panel-title-pad"><h2 className="panel-title">New overdue loans</h2>{figures && <small>{figures.newCount} · {money(figures.newAmount)}</small>}</div>
      {!figures ? <p className="list-empty">No loan became overdue in the last 7 days.</p> : <>
        <div className="overdue-note" aria-live="polite">
          {written.data ? <><p>{written.data}</p><small>{isTrial() ? "Example wording" : "Written by AI from the totals"}</small></>
            : written.isFetching ? <p className="muted-action">Writing a summary…</p>
              : <p className="muted-action">The written summary is unavailable. The figures are up to date. <button type="button" className="text-link" onClick={() => void written.refetch()}><RefreshCw size={13} /> Try again</button></p>}
        </div>
        <ul className="simple-list">{rows.map((r) => <li key={r.id}>{link(r, <><span className="dot fill-danger" /><span><strong>{r.name}</strong><small>{r.days === 1 ? "1 day" : `${r.days} days`} overdue</small></span><b>{money(r.amount)}</b></>)}</li>)}</ul>
      </>}
      {note && <p className="panel-note">{note}</p>}
    </section>
  );
}
