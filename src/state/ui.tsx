import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ModalState, ViewKey } from './session';

const VALID_VIEWS = new Set<ViewKey>([
  'dashboard', 'apply', 'myapps', 'calendar', 'approvals', 'team',
  'employees', 'departments', 'leavetypes', 'holidays', 'allapps',
  'reports', 'settings',
]);

export function parseHashView(hash: string): ViewKey | null {
  const m = /^#view-([a-z]+)$/i.exec(String(hash || '').trim());
  if (!m) return null;
  const key = m[1].toLowerCase() as ViewKey;
  return VALID_VIEWS.has(key) ? key : null;
}

interface UI {
  view: ViewKey;
  showView: (v: ViewKey, highlightLeaveId?: number) => void;
  highlight: number | null;
  modal: ModalState;
  setModal: (m: ModalState) => void;
  closeModal: () => void;
  toast: (m: string) => void;
  toastMsg: string;
  toastKey: number;
}

const UICtx = createContext<UI>({
  view: 'dashboard', showView: () => {}, highlight: null, modal: { name: null }, setModal: () => {}, closeModal: () => {},
  toast: () => {}, toastMsg: '', toastKey: 0,
});

export function UIProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<ViewKey>(() => parseHashView(window.location.hash) || 'dashboard');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [modal, setModal] = useState<ModalState>({ name: null });
  const [toastMsg, setToastMsg] = useState('');
  const [toastKey, setToastKey] = useState(0);
  const timer = useRef<number | null>(null);

  const showView = useCallback((v: ViewKey, highlightLeaveId?: number) => {
    const safeView = VALID_VIEWS.has(v) ? v : 'dashboard';
    setView(safeView);
    setHighlight(highlightLeaveId ?? null);
    setModal({ name: null });
    const nextHash = `#view-${safeView}`;
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(null, '', nextHash);
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseHashView(window.location.hash);
      if (parsed) {
        setView(parsed);
        setModal({ name: null });
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const closeModal = useCallback(() => setModal({ name: null }), []);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    setToastKey((k) => k + 1);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(''), 3400);
  }, []);

  const value = useMemo(
    () => ({ view, showView, highlight, modal, setModal, closeModal, toast, toastMsg, toastKey }),
    [view, showView, highlight, modal, setModal, closeModal, toast, toastMsg, toastKey],
  );
  return <UICtx.Provider value={value}>{children}</UICtx.Provider>;
}

export function useUI() {
  return useContext(UICtx);
}
