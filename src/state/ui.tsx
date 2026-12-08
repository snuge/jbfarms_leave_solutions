import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ModalState, ViewKey } from './session';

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
  const [view, setView] = useState<ViewKey>('dashboard');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [modal, setModal] = useState<ModalState>({ name: null });
  const [toastMsg, setToastMsg] = useState('');
  const [toastKey, setToastKey] = useState(0);
  const timer = useRef<number | null>(null);

  const showView = useCallback((v: ViewKey, highlightLeaveId?: number) => {
    setView(v);
    setHighlight(highlightLeaveId ?? null);
    setModal({ name: null });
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
    [view, showView, highlight, modal, closeModal, toast, toastMsg, toastKey],
  );
  return <UICtx.Provider value={value}>{children}</UICtx.Provider>;
}

export function useUI() {
  return useContext(UICtx);
}
