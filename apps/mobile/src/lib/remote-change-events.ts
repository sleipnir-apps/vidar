type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * Notified after a sync pull applied changes made on another device, so React
 * Query caches can be invalidated without coupling the sync layer to React.
 */
export const remoteChangeEvents = {
  emit(): void {
    for (const listener of listeners) listener();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
