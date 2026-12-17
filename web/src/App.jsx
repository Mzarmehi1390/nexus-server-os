import React, { useState, useEffect } from 'react';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8443';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('nexus_token'));
  const [user, setUser] = useState(() => {
    const u = localStorage.getItem('nexus_user');
    return u ? JSON.parse(u) : null;
  });

  const handleLogin = (t, u) => {
    localStorage.setItem('nexus_token', t);
    localStorage.setItem('nexus_user', JSON.stringify(u));
    setToken(t);
    setUser(u);
  };

  const handleLogout = () => {
    localStorage.removeItem('nexus_token');
    localStorage.removeItem('nexus_user');
    setToken(null);
    setUser(null);
  };

  if (!token) return <Login api={API} onLogin={handleLogin} />;
  return <Dashboard api={API} token={token} user={user} onLogout={handleLogout} />;
}
