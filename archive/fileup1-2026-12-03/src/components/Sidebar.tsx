import { useApp } from '../app/store';
import type { ViewKey } from '../app/store';
import { navItems } from '../lib/nav';
import logoMark from '../assets/logo-mark.png';

export default function Sidebar() {
  const { db, currentUser, view, showView } = useApp();
  if (!currentUser) return null;
  const items = navItems(db, currentUser);
  return (
    <aside id="sidebar">
      <div className="brand">
        <img className="brand-full" src={logoMark} alt="JB Farms Limited logo" />
        <span className="brand-jb" aria-hidden="true">
          JB
        </span>
        <small>LEAVE MANAGEMENT • V13</small>
      </div>
      <div id="nav">
        {items.map((n) => (
          <button
            key={n.key}
            className={'nav' + (view === n.key ? ' on' : '')}
            data-nav={n.key}
            title={n.label}
            aria-label={n.label}
            onClick={() => showView(n.key as ViewKey)}
          >
            <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: n.icon }} />
            {n.label}
            {n.badge ? <span className="badge">{n.badge}</span> : null}
          </button>
        ))}
      </div>
    </aside>
  );
}
