import { useEffect } from 'react';
import { useUI } from '../state/ui';

// Scrolls to and flashes the row matching the search/notification highlight.
export function useHighlight(view: string, deps: unknown[] = []) {
  const { highlight } = useUI();
  useEffect(() => {
    if (highlight == null) return;
    const t = window.setTimeout(() => {
      const el = document.querySelector(`[data-detail="${highlight}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.style.outline = '2px solid #1fb69e';
        el.style.borderRadius = '8px';
        window.setTimeout(() => {
          el.style.outline = '';
        }, 2600);
      }
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight, view, ...deps]);
}
