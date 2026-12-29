import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { PURPOSES, formatVisitDate } from '../lib/validation.js';

const PAGE_SIZE = 25;

export default function VisitorTable({ refreshKey, onEdit, notify }) {
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [purpose, setPurpose] = useState('');
  const [showVoided, setShowVoided] = useState(false);
  const [inside, setInside] = useState(false);
  const [page, setPage] = useState(1);

  const [result, setResult] = useState({ data: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [voidingId, setVoidingId] = useState(null);
  const [closingId, setClosingId] = useState(null);
  const [closeReason, setCloseReason] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (debouncedQ) params.set('q', debouncedQ);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (purpose) params.set('purpose', purpose);
    if (showVoided) params.set('includeVoided', 'true');
    if (inside) params.set('inside', 'true');

    setLoading(true);
    api(`/api/visitors?${params.toString()}`)
      .then((data) => {
        if (ignore) return;
        setResult(data);
        setError('');
      })
      .catch((err) => {
        if (ignore) return;
        setError(err.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [debouncedQ, from, to, purpose, page, showVoided, inside, refreshKey]);

  function resetFilters() {
    setQ('');
    setFrom('');
    setTo('');
    setPurpose('');
    setShowVoided(false);
    setInside(false);
    setPage(1);
  }

  async function handleVoid(visitor) {
    const confirmed = window.confirm(
      `Void the entry for ${visitor.name} on ${formatVisitDate(visitor.visit_date)}?\n\nVoided entries are kept for the record and cannot be edited.`,
    );
    if (!confirmed) return;

    setVoidingId(visitor.id);
    setError('');
    try {
      await api(`/api/visitors/${visitor.id}/void`, { method: 'POST' });
      notify('Visitor log voided.');
    } catch (err) {
      setError(err.message);
    } finally {
      setVoidingId(null);
    }
  }

  async function handleClose(visitor) {
    setError('');
    try {
      await api(`/api/visitors/${visitor.id}/close`, {
        method: 'POST',
        body: { reason: closeReason.trim() },
      });
      setClosingId(null);
      setCloseReason('');
      notify('Visitor timed out without a survey.');
    } catch (err) {
      setError(err.message);
    }
  }

  function formatTime(value) {
    if (!value) return '—';
    return new Intl.DateTimeFormat('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Manila',
    }).format(new Date(value));
  }

  function formatDuration(visitor) {
    if (!visitor.time_in) return '—';
    const end = visitor.time_out ? new Date(visitor.time_out) : new Date();
    const minutes = Math.max(0, Math.floor((end - new Date(visitor.time_in)) / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const remainingMinutes = minutes % 60;
    return `${days ? `${days}d ` : ''}${hours}h ${remainingMinutes}m`;
  }

  const rows = result.data ?? [];
  const pagination = result.pagination;

  return (
    <div className="table-wrap">
      <div className="filters">
        <div className="field">
          <label htmlFor="search">Search by name</label>
          <input
            id="search"
            type="search"
            value={q}
            placeholder="Type a name…"
            onChange={(event) => setQ(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="filter-from">From</label>
          <input
            id="filter-from"
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="filter-to">To</label>
          <input
            id="filter-to"
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="filter-purpose">Purpose</label>
          <select
            id="filter-purpose"
            value={purpose}
            onChange={(event) => {
              setPurpose(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All purposes</option>
            {PURPOSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-actions">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={showVoided}
              onChange={(event) => {
                setShowVoided(event.target.checked);
                setPage(1);
              }}
            />
            Show voided
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={inside}
              onChange={(event) => {
                setInside(event.target.checked);
                setPage(1);
              }}
            />
            Still inside
          </label>
          <button type="button" className="btn btn-secondary btn-small" onClick={resetFilters}>
            Reset filters
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className={loading ? 'table-scroll is-loading' : 'table-scroll'}>
        <table className="visitor-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Name</th>
              <th scope="col">Gender</th>
              <th scope="col">Purpose</th>
              <th scope="col">Contact number</th>
              <th scope="col">Time In</th>
              <th scope="col">Time Out</th>
              <th scope="col">Duration</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr>
                <td colSpan={10} className="empty-cell">
                  No visitor logs match these filters.
                </td>
              </tr>
            ) : (
              rows.map((visitor) => (
                <tr key={visitor.id} className={visitor.voided ? 'row-voided' : ''}>
                  <td className="nowrap">{formatVisitDate(visitor.visit_date)}</td>
                  <td>{visitor.name}</td>
                  <td>{visitor.gender}</td>
                  <td>
                    {visitor.purpose}
                    {visitor.purpose_other && (
                      <span className="purpose-note"> — {visitor.purpose_other}</span>
                    )}
                  </td>
                  <td className="nowrap">{visitor.contact_number}</td>
                  <td className="nowrap">{formatTime(visitor.time_in)}</td>
                  <td className="nowrap">{formatTime(visitor.time_out)}</td>
                  <td className="nowrap">{formatDuration(visitor)}</td>
                  <td>
                    <span className={visitor.voided ? 'badge badge-void' : 'badge badge-active'}>
                      {visitor.voided
                        ? 'Voided'
                        : !visitor.time_in
                          ? 'Legacy'
                          : visitor.time_out ? 'Left' : 'Inside'}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onEdit(visitor)}
                        disabled={visitor.voided}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="link-button link-danger"
                        onClick={() => handleVoid(visitor)}
                        disabled={visitor.voided || voidingId === visitor.id}
                      >
                        {voidingId === visitor.id ? 'Voiding…' : 'Void'}
                      </button>
                      {!visitor.voided && !visitor.time_out && (
                        closingId === visitor.id ? (
                          <form
                            className="close-visit-form"
                            onSubmit={(event) => {
                              event.preventDefault();
                              handleClose(visitor);
                            }}
                          >
                            <label className="sr-only" htmlFor={`close-reason-${visitor.id}`}>
                              Reason for closing without survey
                            </label>
                            <input
                              id={`close-reason-${visitor.id}`}
                              type="text"
                              maxLength={200}
                              value={closeReason}
                              onChange={(event) => setCloseReason(event.target.value)}
                              placeholder="Short reason"
                              required
                            />
                            <button
                              type="submit"
                              className="link-button link-danger"
                              disabled={!closeReason.trim()}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => {
                                setClosingId(null);
                                setCloseReason('');
                              }}
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="link-button link-danger"
                            onClick={() => setClosingId(visitor.id)}
                          >
                            Time out without survey
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-footer">
        <span>
          {pagination
            ? `${pagination.total} record${pagination.total === 1 ? '' : 's'}`
            : 'No records'}
          {loading ? ' · loading…' : ''}
        </span>
        <div className="pager">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!pagination || page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>
          <span>
            Page {pagination?.page ?? 1} of {Math.max(pagination?.totalPages ?? 1, 1)}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!pagination || page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
