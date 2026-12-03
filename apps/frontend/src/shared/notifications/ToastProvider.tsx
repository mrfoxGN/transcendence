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

/** One visible popup: each new notice replaces the previous one without a backlog. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastNotice[]>([]);
  const current = useRef(items);
  const serial = useRef(0);
  const dismissed = useRef(new Map<string, string | undefined>());

  const notify = useCallback((input: ToastInput) => {
    const id = input.id ?? 'notice-' + ++serial.current;

    if (dismissed.current.has(id) && dismissed.current.get(id) === input.version) return id;

    const next = { ...input, id };

    // Remember replaced notices so background refreshes cannot replay them.
    for (const previous of current.current) {
      if (previous.id !== id) dismissed.current.set(previous.id, previous.version);
    }

    if (dismissed.current.size > 300)
      dismissed.current.delete(dismissed.current.keys().next().value!);

    current.current = [next];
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
      items,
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
