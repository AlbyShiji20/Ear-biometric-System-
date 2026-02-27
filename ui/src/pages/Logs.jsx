// ui/src/pages/Logs.jsx
import React, { useEffect, useState } from 'react';
import api from '../utils/api';

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all | recognized | unknown

  const fetchLogs = async () => {
    try {
      const { data } = await api.get('/logs?limit=200');
      setLogs(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 5000); // auto-refresh every 5s
    return () => clearInterval(interval);
  }, []);

  const filtered = logs.filter(l => {
    if (filter === 'recognized') return l.recognized;
    if (filter === 'unknown') return !l.recognized;
    return true;
  });

  const total = logs.length;
  const recCount = logs.filter(l => l.recognized).length;
  const rate = total > 0 ? ((recCount / total) * 100).toFixed(1) : 0;

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <div className="page-title">Recognition Logs</div>
          <div className="page-subtitle">Auto-refreshes every 5 seconds</div>
        </div>
        <button className="btn btn-ghost" onClick={fetchLogs}>↻ Refresh</button>
      </div>

      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', maxWidth: 500, marginBottom: 20 }}>
        <div className="stat-box">
          <div className="stat-label">Total Events</div>
          <div className="stat-value">{total}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Recognized</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{recCount}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Match Rate</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>{rate}%</div>
        </div>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
        {['all', 'recognized', 'unknown'].map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className="btn btn-ghost"
            style={{
              fontSize: 12, padding: '6px 14px',
              borderColor: filter === f ? 'var(--accent)' : undefined,
              color: filter === f ? 'var(--accent)' : undefined
            }}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        {loading ? (
          <div style={{ padding: 24, color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
            <span className="pulse">Loading logs...</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={5} style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>No events found</td></tr>
                ) : (
                  filtered.map((log, i) => (
                    <tr key={i}>
                      <td style={{ color: 'var(--muted)' }}>{i + 1}</td>
                      <td style={{ fontWeight: 700, color: log.recognized ? 'var(--green)' : 'var(--accent2)' }}>
                        {log.name}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {(log.score * 100).toFixed(1)}%
                          <div style={{ width: 60 }} className="score-bar">
                            <div className="score-fill" style={{
                              width: `${log.score * 100}%`,
                              background: log.recognized ? 'var(--green)' : 'var(--accent2)'
                            }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${log.recognized ? 'badge-ok' : 'badge-err'}`}>
                          {log.recognized ? 'Recognized' : 'Unknown'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--muted)', fontSize: 11 }}>
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
