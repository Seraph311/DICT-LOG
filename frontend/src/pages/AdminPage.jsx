import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { api } from '../api.js';

const LOOKUP_TYPES = ['purposes', 'offices', 'regions'];

function UserPanel() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: '', full_name: '', role: 'front_desk', password: '' });
  const [error, setError] = useState('');

  async function load() {
    setUsers((await api('/api/admin/users')).users);
  }
  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  async function create(event) {
    event.preventDefault();
    try {
      await api('/api/admin/users', { method: 'POST', body: form });
      setForm({ username: '', full_name: '', role: 'front_desk', password: '' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateUser(user, changes) {
    try {
      await api(`/api/admin/users/${user.id}`, { method: 'PATCH', body: changes });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card">
      <h2>Users</h2>
      {error && <div className="alert alert-error">{error}</div>}
      <form className="admin-inline-form" onSubmit={create}>
        <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <input placeholder="Full name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="front_desk">Front Desk</option>
          <option value="administrator">Administrator</option>
        </select>
        <input type="password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <button className="btn btn-primary" type="submit">Create user</button>
      </form>
      <div className="admin-list">
        {users.map((user) => (
          <div className="admin-row" key={user.id}>
            <strong>{user.full_name}</strong>
            <span className="muted">@{user.username}</span>
            <select value={user.role} onChange={(e) => updateUser(user, { role: e.target.value })}>
              <option value="front_desk">Front Desk</option>
              <option value="administrator">Administrator</option>
            </select>
            <button className="btn btn-small btn-secondary" type="button" onClick={() => updateUser(user, { is_active: !user.is_active })}>
              {user.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function LookupPanel() {
  const [type, setType] = useState('purposes');
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [serviceType, setServiceType] = useState('External/Serbisyong Panlabas');
  const [error, setError] = useState('');

  async function load() {
    setItems((await api(`/api/admin/lookups/${type}`)).items);
  }
  useEffect(() => { load().catch((err) => setError(err.message)); }, [type]);

  async function add(event) {
    event.preventDefault();
    try {
      await api(`/api/admin/lookups/${type}`, {
        method: 'POST',
        body: { name, ...(type === 'offices' ? { service_type: serviceType } : {}) },
      });
      setName('');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggle(item) {
    try {
      await api(`/api/admin/lookups/${type}/${item.id}`, {
        method: 'PATCH',
        body: { active: !item.active },
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card">
      <h2>Lookups</h2>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="admin-tabs">
        {LOOKUP_TYPES.map((value) => <button className={`dashboard-tab ${type === value ? 'is-active' : ''}`} type="button" key={value} onClick={() => setType(value)}>{value}</button>)}
      </div>
      <form className="admin-inline-form" onSubmit={add}>
        <input placeholder="New lookup name" value={name} onChange={(e) => setName(e.target.value)} />
        {type === 'offices' && (
          <select value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
            <option>External/Serbisyong Panlabas</option>
            <option>Internal/Serbisyong Panloob</option>
          </select>
        )}
        <button className="btn btn-primary" type="submit">Add</button>
      </form>
      <div className="admin-list">
        {items.map((item) => (
          <div className="admin-row" key={item.id}>
            <span>{item.name}</span>
            {item.service_type && <span className="muted">{item.service_type}</span>}
            <button className="btn btn-small btn-secondary" type="button" onClick={() => toggle(item)}>
              {item.active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function AuditPanel() {
  const [data, setData] = useState({ data: [], pagination: {} });
  const [action, setAction] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/api/admin/audit?page=1&pageSize=50${action ? `&action=${action}` : ''}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [action]);

  return (
    <section className="card">
      <h2>Audit log</h2>
      {error && <div className="alert alert-error">{error}</div>}
      <select value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">All actions</option>
        {['create', 'edit', 'void', 'import', 'export'].map((value) => <option key={value}>{value}</option>)}
      </select>
      <div className="table-scroll">
        <table className="visitor-table">
          <thead><tr><th>When</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
          <tbody>
            {data.data.map((row) => (
              <tr key={row.id}><td>{new Date(row.created_at).toLocaleString()}</td><td>{row.full_name || 'Public'}</td><td>{row.action}</td><td>{row.entity}</td><td>{JSON.stringify(row.details)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ImportPanel() {
  const [type, setType] = useState('visitors');
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [mapping, setMapping] = useState({});
  const [confirmPreviousImport, setConfirmPreviousImport] = useState(false);
  const [importedAt, setImportedAt] = useState(null);
  const [committed, setCommitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/import/status')
      .then((status) => setImportedAt(status.importedAt))
      .catch((err) => setError(err.message));
  }, []);

  function formData() {
    const data = new FormData();
    data.append('file', file);
    data.append('mapping', JSON.stringify(mapping));
    data.append('confirmPreviousImport', String(confirmPreviousImport));
    return data;
  }

  async function runDryRun(event) {
    event?.preventDefault();
    if (!file || busy) return;
    setError('');
    setBusy(true);
    setCommitted(false);
    try {
      const response = await fetch(`/api/import/${type}`, {
        method: 'POST',
        credentials: 'include',
        body: formData(),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || 'Dry run failed');
      }
      const report = await response.json();
      setResult(report);
      setImportedAt(report.importedAt);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!file || !result || result.missingFields.length || busy) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch(`/api/import/${type}/confirm`, {
        method: 'POST',
        credentials: 'include',
        body: formData(),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || 'Import confirmation failed');
      }
      const report = await response.json();
      setResult(report);
      setImportedAt(report.importedAt);
      setCommitted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function downloadRejectedRows() {
    if (!result?.rejectedCsv) return;
    const url = URL.createObjectURL(new Blob([result.rejectedCsv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${type}-rejections.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function resetImport() {
    setResult(null);
    setMapping({});
    setConfirmPreviousImport(false);
    setCommitted(false);
  }

  const needsPreviousConfirmation = type === 'visitors' && importedAt;
  const labels = {
    visit_date: 'Visit date',
    name: 'Name',
    gender: 'Gender',
    purpose: 'Purpose',
    contact_number: 'Contact number',
    response_date: 'Response date',
    age_group: 'Age',
    sex: 'Sex',
    region: 'Region of residence',
    service_type: 'Type of service',
    office: 'Office',
  };

  return (
    <section className="card" id="import">
      <h2>Import legacy logsheet</h2>
      <p className="muted">CSV only, up to 5 MB. Review a dry run before records are added.</p>
      {error && <div className="alert alert-error">{error}</div>}
      <form className="admin-inline-form" onSubmit={runDryRun}>
        <select
          aria-label="Import type"
          value={type}
          disabled={busy}
          onChange={(event) => {
            setType(event.target.value);
            resetImport();
          }}
        >
          <option value="visitors">Visitors</option>
          <option value="csm">CSM responses</option>
        </select>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(event) => {
            setFile(event.target.files[0] ?? null);
            resetImport();
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={!file || busy}>
          {busy ? 'Reviewing…' : 'Run dry run'}
        </button>
      </form>

      {result?.missingFields.length > 0 && (
        <div className="form-grid">
          {result.missingFields.map((field) => (
            <div className="field" key={field}>
              <label htmlFor={`import-map-${field}`}>Map {labels[field] ?? field}</label>
              <select
                id={`import-map-${field}`}
                value={mapping[field] ?? ''}
                onChange={(event) => {
                  const nextMapping = { ...mapping };
                  if (event.target.value === '') delete nextMapping[field];
                  else nextMapping[field] = Number(event.target.value);
                  setMapping(nextMapping);
                }}
              >
                <option value="">Choose a CSV column</option>
                {result.headers.map((header) => (
                  <option value={header.index} key={header.index}>{header.name}</option>
                ))}
              </select>
            </div>
          ))}
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={runDryRun}>
            Re-run dry run with mapping
          </button>
        </div>
      )}

      {result && (
        <>
          <div className="summary-grid" aria-live="polite">
            {[
              ['Accepted', result.accepted],
              ['Rejected', result.rejected],
              ['Duplicates', result.duplicates],
              ['Mapped', result.mapped],
            ].map(([label, count]) => (
              <div className="summary-card" key={label}>
                <p className="summary-label">{label}</p>
                <p className="summary-value">{count}</p>
              </div>
            ))}
          </div>
          {needsPreviousConfirmation && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={confirmPreviousImport}
                onChange={(event) => setConfirmPreviousImport(event.target.checked)}
              />
              A visitor import was recorded on {new Date(importedAt).toLocaleString()}. I understand this import will add records and confirm it should proceed.
            </label>
          )}
          {result.preview.length > 0 && (
            <div className="table-scroll">
              <table className="visitor-table">
                <thead><tr><th>CSV row</th><th>Status</th><th>Details</th></tr></thead>
                <tbody>
                  {result.preview.map((row) => (
                    <tr key={row.rowNumber}>
                      <td>{row.rowNumber}</td>
                      <td>{row.status}</td>
                      <td>{row.reason || (row.data ? JSON.stringify(row.data) : '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="form-buttons">
            {result.rejected > 0 && (
              <button className="btn btn-secondary" type="button" onClick={downloadRejectedRows}>
                Download rejected rows
              </button>
            )}
            {!committed && (
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy || result.missingFields.length > 0 || (needsPreviousConfirmation && !confirmPreviousImport)}
                onClick={confirmImport}
              >
                {busy ? 'Importing…' : 'Confirm import'}
              </button>
            )}
          </div>
          {committed && <div className="alert alert-success">Import complete. Batch #{result.batchId} was recorded.</div>}
        </>
      )}
    </section>
  );
}

export default function AdminPage() {
  return (
    <Layout>
      <div className="page-heading"><div><p className="eyebrow">Administrator</p><h1>System administration</h1><p className="muted">Manage staff accounts, lookup lists, and audit history.</p></div></div>
      <section className="card">
        <h2>Import legacy logsheet</h2>
        <p className="muted">Review a CSV dry run before adding visitor or survey records.</p>
        <Link className="btn btn-primary" to="/admin#import">Open legacy import</Link>
      </section>
      <UserPanel />
      <LookupPanel />
      <ImportPanel />
      <AuditPanel />
    </Layout>
  );
}
