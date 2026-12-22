import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useOutletContext } from 'react-router-dom';
import type { ShellOutletContext } from '../components/shell/AppShell.js';
import { commitClientImport, previewClientImport } from '../services/api.js';
import { parseClientCsv, type CsvClientRow } from '../lib/clientCsv.js';

interface Preview { totalRows: number; validRows: number; issues: Array<{ rowNumber: number; code: string }>; }

export default function ClientImportPage() {
  const navigate = useNavigate();
  const { role, branchId, permissions, getToken } = useOutletContext<ShellOutletContext>();
  const allowed = ['admin', 'manager', 'officer'].includes(role) && permissions.includes('clients.import');
  const [rows, setRows] = useState<CsvClientRow[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewBranchId, setPreviewBranchId] = useState('');
  const [importKey, setImportKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  if (!allowed) return <Navigate to="/clients" replace />;

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setPreview(null); setSuccess(''); setError('');
    if (!file) { setRows([]); return; }
    try {
      const parsed = parseClientCsv(await file.text());
      setRows(parsed);
      setImportKey(crypto.randomUUID());
      if (!branchId) throw new Error('Select a branch before previewing this import.');
      setBusy(true);
      const result = await previewClientImport({ branchId, rows: parsed }, await getToken());
      setPreview(result);
      setPreviewBranchId(branchId);
    } catch (caught) { setRows([]); setError(caught instanceof Error ? caught.message : 'Could not preview CSV file.'); }
    finally { setBusy(false); }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!branchId || !preview || preview.issues.length || previewBranchId !== branchId) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const result = await commitClientImport({ branchId, idempotencyKey: importKey, rows }, await getToken());
      setSuccess(`${result.importedCount} clients imported successfully.`);
      setTimeout(() => navigate('/clients', { replace: true }), 1200);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Client import failed.'); }
    finally { setBusy(false); }
  };

  return <section className="rec">
    <Link className="rec-back" to="/clients">← Clients</Link>
    <div className="rec-head"><h1>Import clients</h1></div>
    <section className="rec-card">
      <p className="note">Upload a CSV with exactly two columns: <code>externalRef,displayName</code>. Up to 500 rows per import. The import is all-or-nothing; duplicate references block it.</p>
      <p className="note">Choose the correct branch before import. Each client is created in the selected branch.</p>
      <label>Client CSV<input type="file" accept=".csv,text/csv" onChange={(event) => void chooseFile(event)} disabled={busy} /></label>
      {busy && <p className="empty-state" role="status">Checking import…</p>}
      {preview && <div className="portal-card reporting-panel"><h2>Import preview</h2><p>{preview.validRows} valid of {preview.totalRows} rows.</p>{preview.issues.length > 0 && <ul className="form-error">{preview.issues.map((issue, index) => <li key={`${issue.rowNumber}-${index}`}>Row {issue.rowNumber}: {issue.code}</li>)}</ul>}{previewBranchId !== branchId && <p className="form-error">Selected branch changed. Choose the CSV again to preview for the current branch.</p>}<p className="note">No database rows are created until you confirm the import.</p></div>}
      {error && <p className="form-error" role="alert">{error}</p>}{success && <p className="note" role="status">{success}</p>}
      <form onSubmit={(event) => void submit(event)}><button className="primary-button" type="submit" disabled={busy || !preview || Boolean(preview.issues.length) || previewBranchId !== branchId}>Import valid rows</button></form>
    </section>
  </section>;
}
