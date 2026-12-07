import { NavLink } from 'react-router-dom';
import { Activity, Database, Film, Menu, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import type { SocStatusResponse } from '../types';

interface NavbarProps {
  socStatus: SocStatusResponse | null;
}

export function Navbar({ socStatus }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/', label: 'Overview', icon: Activity },
    { to: '/catalog', label: 'Movie Catalog', icon: Film },
    { to: '/pipeline', label: 'dbt Pipeline', icon: Database },
    { to: '/threat-analysis', label: 'Threat Analysis', icon: ShieldAlert },
  ];

  const elasticLive = socStatus?.mode === 'elasticsearch';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <NavLink to="/" className="brand" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark">N</span>
          <div className="brand-text">
            <span className="brand-title">NETFLIX DATA &amp; SOC</span>
            <span className="brand-sub">MovieLens 20M · dbt · Elastic</span>
          </div>
        </NavLink>

        <nav className={`nav-links ${mobileOpen ? 'open' : ''}`} aria-label="Main navigation">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={16} />
              <span>{label}</span>
              {to === '/threat-analysis' && <span className="nav-pill">SOC</span>}
            </NavLink>
          ))}
        </nav>

        <div className="navbar-right">
          <div
            className={`status-chip ${elasticLive ? 'status-live' : 'status-fallback'}`}
            title={
              elasticLive
                ? `Connected to Elasticsearch (${socStatus?.elasticsearch.indexedDocs ?? 0} docs)`
                : 'Using local ECS telemetry engine (start Docker Elastic/Kibana for live mode)'
            }
          >
            <span className="status-dot" />
            <span>{elasticLive ? 'Elastic Live' : 'ECS Fallback'}</span>
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Toggle navigation"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}
