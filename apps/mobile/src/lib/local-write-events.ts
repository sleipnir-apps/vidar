type Listener = () => void;

const listeners = new Set<Listener>();

/** Repositories notify here after a local write queued a sync operation. */
export const localWriteEvents = {
  emit(): void {
    for (const listener of listeners) listener();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
