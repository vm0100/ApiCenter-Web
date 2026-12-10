export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

type Listener = (items: ToastItem[]) => void;

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit() {
  const snapshot = [...items];
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function dismiss(id: number) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = items.filter((item) => item.id !== id);
  if (next.length !== items.length) {
    items = next;
    emit();
  }
}

function push(tone: ToastTone, message: string, durationMs?: number) {
  const text = message.trim();
  if (!text) return 0;

  const id = nextId++;
  items = [...items.slice(-4), { id, tone, message: text }];
  emit();

  const ttl = durationMs ?? (tone === 'error' || tone === 'warning' ? 4200 : 2800);
  if (ttl > 0) {
    const timer = setTimeout(() => dismiss(id), ttl);
    timers.set(id, timer);
  }
  return id;
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener([...items]);
  return () => {
    listeners.delete(listener);
  };
}

export const toast = {
  success: (message: string, durationMs?: number) => push('success', message, durationMs),
  error: (message: string, durationMs?: number) => push('error', message, durationMs),
  info: (message: string, durationMs?: number) => push('info', message, durationMs),
  warning: (message: string, durationMs?: number) => push('warning', message, durationMs),
  dismiss,
};
