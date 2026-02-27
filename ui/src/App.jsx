// ui/src/App.jsx
import React, { createContext, useContext, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Enroll from './pages/Enroll';
import Logs from './pages/Logs';
import Admin from './pages/Admin';
import './index.css';

// ── Auth Context ──────────────────────────────────────────────────────────────
export const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

// Token stored in memory only (not localStorage — security best practice)
let _token = null;
let _role = null;

export function getToken() { return _token; }

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const login = (token, role, username) => {
    _token = token;
    _role = role;
    setUser({ username, role });
  };

  const logout = () => {
    _token = null;
    _role = null;
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// ── Protected Route ───────────────────────────────────────────────────────────
function Protected({ children, adminOnly = false }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

// ── Nav ───────────────────────────────────────────────────────────────────────
function Nav() {
  const { user, logout } = useAuth();
  const location = useLocation();
  if (!user) return null;

  const links = [
    { to: '/', label: 'Dashboard' },
    { to: '/enroll', label: 'Enroll' },
    { to: '/logs', label: 'Logs' },
    ...(user.role === 'admin' ? [{ to: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <nav className="nav">
      <div className="nav-brand">
        <span className="nav-logo">◈</span>
        <span className="nav-title">EarID</span>
      </div>
      <div className="nav-links">
        {links.map(l => (
          <Link
            key={l.to}
            to={l.to}
            className={`nav-link ${location.pathname === l.to ? 'active' : ''}`}
          >
            {l.label}
          </Link>
        ))}
      </div>
      <div className="nav-user">
        <span className="nav-username">{user.username}</span>
        <span className="nav-role">{user.role}</span>
        <button className="nav-logout" onClick={logout}>Logout</button>
      </div>
    </nav>
  );
}

// ── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Nav />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Protected><Dashboard /></Protected>} />
          <Route path="/enroll" element={<Protected><Enroll /></Protected>} />
          <Route path="/logs" element={<Protected><Logs /></Protected>} />
          <Route path="/admin" element={<Protected adminOnly><Admin /></Protected>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
