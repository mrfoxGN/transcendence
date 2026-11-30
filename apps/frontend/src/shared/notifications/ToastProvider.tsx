import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from 'react';

export type ToastKind = 'message' | 'friend-request' | 'success' | 'warning' | 'error';
export type ToastAction = {
  label: string;
  primary?: boolean;
  run: () => boolean | void | Promise<boolean | void>;
};
export type ToastNotice = {
  id: string;
  kind: ToastKind;
  title?: string;
  message: string;
  context?: string;
  avatar?: { name: string; url?: string | null };
  count?: number;
  duration?: number | null;
  version?: string;
  onOpen?: () => void;
  onDismiss?: () => void;
  actions?: ToastAction[];
};
type ToastInput = Omit<ToastNotice, 'id'> & { id?: string };
const Context = createContext<{
  items: ToastNotice[];
  notify: (notice: ToastInput) => string;
  dismiss: (id: string, invoke?: boolean) => void;
} | null>(null);
const priorities: Record<ToastKind, number> = {
  error: 0,
  warning: 1,
  'friend-request': 2,
  message: 3,
  success: 4,
};

/** One shared queue: preserve important failures and avoid competing fixed-position cards. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastNotice[]>([]);
  const current = useRef(items);
  const serial = useRef(0);
  const dismissed = useRef(new Map<string, string | undefined>());
  const notify = useCallback((input: ToastInput) => {
    const id = input.id ?? 'notice-' + ++serial.current;
    if (dismissed.current.has(id) && dismissed.current.get(id) === input.version) return id;
    const next = { ...input, id };
    const index = current.current.findIndex((item) => item.id === id);
    current.current =
      index < 0
        ? [...current.current, next]
        : current.current.map((item) => (item.id === id ? next : item));
    // Repeated feedback has a stable ID; keep only a bounded history of transient notices.
    if (current.current.length > 30) {
      const expendable = current.current.find(
        (item) => item.kind === 'success' || item.kind === 'message',
      );
      if (expendable) current.current = current.current.filter((item) => item.id !== expendable.id);
    }
    setItems(current.current);
    return id;
  }, []);
  const dismiss = useCallback((id: string, invoke = true) => {
    const notice = current.current.find((item) => item.id === id);
    current.current = current.current.filter((item) => item.id !== id);
    if (!invoke) dismissed.current.delete(id);
    if (invoke && notice) {
      dismissed.current.set(id, notice.version);
      if (dismissed.current.size > 300)
        dismissed.current.delete(dismissed.current.keys().next().value!);
    }
    setItems(current.current);
    if (invoke) notice?.onDismiss?.();
  }, []);
  const value = useMemo(
    () => ({
      items: [...items].sort((a, b) => priorities[a.kind] - priorities[b.kind]),
      notify,
      dismiss,
    }),
    [items, notify, dismiss],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useToasts() {
  const context = useContext(Context);
  if (!context) throw new Error('ToastProvider is required');
  return context;
}

/** Bridge existing operation feedback without moving inline validation away from its form. */
export function useFeedbackToast(message: string | undefined, kind: ToastKind = 'error') {
  const { notify, dismiss } = useToasts();
  const id = 'feedback-' + useId();
  useEffect(() => {
    if (message) notify({ id, kind, message, version: message });
    else dismiss(id, false);
  }, [message, kind, id, notify, dismiss]);
  useEffect(() => () => dismiss(id, false), [dismiss, id]);
}
