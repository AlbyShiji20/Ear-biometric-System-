// ui/src/pages/Admin.jsx
import React, { useEffect, useState } from 'react';
import api from '../utils/api';

export default function Admin() {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [embeddings, setEmbeddings] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [audit, setAudit] = useState([]);
  const [newUser, setNewUser] = useState({ username: '', password: '', role: 'viewer' });
  const [msg, setMsg] = useState('');

  const fetchData = async () => {
    try {
      if (tab === 'users') {
        const { data } = await api.get('/admin/users');
        setUsers(data);
      } else if (tab === 'embeddings') {
        const { data } = await api.get('/admin/embeddings');
        setEmbeddings(data);
      } else if (tab === 'analytics') {
        const { data } = await api.get('/admin/analytics');
        setAnalytics(data);
      } else if (tab === 'audit') {
        const { data } = await api.get('/admin/audit?limit=100');
        setAudit(data);
      }
    } catch (err) {
      setMsg('Error: ' + (err.response?.data?.detail || err.message));
    }
  };

  useEffect(() => { fetchData(); }, [tab]);

  const createUser = async () => {
    try {
      await api.post('/admin/users', null, {
        params: {
          username: newUser.username,
          password: newUser.password,
          role: newUser.role
        }
      });
      setMsg('User created successfully');
      setNewUser({ username: '', password: '', role: 'viewer' });
      fetchData();
    } catch (err) {
      setMsg('Error: ' + (err.response?.data?.detail || err.message));
    }
  };

  const deleteUser = async (id) => {
    if (!window.confirm('Delete this user?')) return;
    try {
      await api.delete(`/admin/users/${id}`);
      setMsg('User deleted successfully');
      fetchData();
    } catch (err) {
      setMsg('Error: ' + (err.response?.data?.detail || err.message));
    }
  };

  const deleteEmbedding = async (id, name) => {
    if (!window.confirm(`Delete embedding for ${name}?`)) return;
    try {
      await api.delete(`/admin/embeddings/${id}`);
      setMsg('Embedding deleted successfully');
      fetchData();
    } catch (err) {
      setMsg('Error: ' + (err.response?.data?.detail || err.message));
    }
  };

  const triggerBackup = async () => {
    try {
      const { data } = await api.post('/admin/backup');
      setMsg('Backup created: ' + data.file);
    } catch (err) {
      setMsg('Backup failed: ' + (err.response?.data?.detail || err.message));
    }
  };

  const tabs = ['users', 'embeddings', 'analytics', 'audit'];

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="page-title">Admin Panel</div>
          <div className="page-subtitle">Manage users, embeddings, and system settings</div>
        </div>
        <button className="btn btn-ghost" onClick={triggerBackup}>💾 Backup DB</button>
      </div>

      {msg && (
        <div style={{
          marginBottom: 16, padding: '10px 16px',
          background: 'var(--accent-dim)', border: '1px solid var(--accent)',
          borderRadius: 6, fontSize: 13, fontFamily: 'var(--font-mono)', color: 'var(--accent)'
        }}>
          {msg} <button onClick={() => setMsg('')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', marginLeft: 8 }}>✕</button>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, background: 'var(--surface)', padding: 4, borderRadius: 8, border: '1px solid var(--border)', width: 'fit-content' }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{
              padding: '8px 18px', border: 'none', borderRadius: 6, cursor: 'pointer',
              fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, letterSpacing: '0.04em',
              background: tab === t ? 'var(--border)' : 'transparent',
              color: tab === t ? 'var(--accent)' : 'var(--muted)',
              textTransform: 'capitalize'
            }}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Users Tab */}
      {tab === 'users' && (
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-title">Create New User</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Username" value={newUser.username} onChange={e => setNewUser(u => ({ ...u, username: e.target.value }))} />
              <input className="input" type="password" style={{ flex: 1, minWidth: 140 }} placeholder="Password" value={newUser.password} onChange={e => setNewUser(u => ({ ...u, password: e.target.value }))} />
              <select className="input" style={{ width: 130 }} value={newUser.role} onChange={e => setNewUser(u => ({ ...u, role: e.target.value }))}>
                <option value="viewer">viewer</option>
                <option value="operator">operator</option>
                <option value="admin">admin</option>
              </select>
              <button className="btn btn-primary" onClick={createUser}>+ Create</button>
            </div>
          </div>
          <div className="card" style={{ padding: 0 }}>
            <table>
              <thead><tr><th>ID</th><th>Username</th><th>Role</th><th>Created</th><th>Action</th></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td style={{ color: 'var(--muted)' }}>{u.id}</td>
                    <td style={{ fontWeight: 700 }}>{u.username}</td>
                    <td><span className={`badge ${u.role === 'admin' ? 'badge-warn' : 'badge-ok'}`}>{u.role}</span></td>
                    <td style={{ color: 'var(--muted)', fontSize: 11 }}>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td><button className="btn btn-danger" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => deleteUser(u.id)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Embeddings Tab */}
      {tab === 'embeddings' && (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>ID</th><th>Name</th><th>Enrolled By</th><th>Date</th><th>Action</th></tr></thead>
            <tbody>
              {embeddings.map(e => (
                <tr key={e.id}>
                  <td style={{ color: 'var(--muted)' }}>{e.id}</td>
                  <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{e.name}</td>
                  <td style={{ color: 'var(--muted)' }}>{e.enrolled_by || '—'}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 11 }}>{new Date(e.created_at).toLocaleDateString()}</td>
                  <td><button className="btn btn-danger" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => deleteEmbedding(e.id, e.name)}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Analytics Tab */}
      {tab === 'analytics' && analytics && (
        <div>
          <div className="stats-grid">
            <div className="stat-box"><div className="stat-label">Total Events</div><div className="stat-value">{analytics.total_events}</div></div>
            <div className="stat-box"><div className="stat-label">Recognized</div><div className="stat-value" style={{ color: 'var(--green)' }}>{analytics.recognized_count}</div></div>
            <div className="stat-box"><div className="stat-label">Unknown</div><div className="stat-value" style={{ color: 'var(--accent2)' }}>{analytics.unknown_count}</div></div>
            <div className="stat-box"><div className="stat-label">Avg Confidence</div><div className="stat-value" style={{ color: 'var(--accent)' }}>{(analytics.avg_confidence * 100).toFixed(1)}%</div></div>
          </div>
          <div className="card">
            <div className="card-title">Top Recognized Identities</div>
            {analytics.top_recognized.map(r => (
              <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontWeight: 700 }}>{r.name}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>{r.count} events</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit Tab */}
      {tab === 'audit' && (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Actor</th><th>Action</th><th>Detail</th><th>Timestamp</th></tr></thead>
            <tbody>
              {audit.map((a, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 700 }}>{a.actor}</td>
                  <td><span className="badge badge-warn">{a.action}</span></td>
                  <td style={{ color: 'var(--muted)', fontSize: 11 }}>{a.detail || '—'}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 11 }}>{new Date(a.timestamp).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}