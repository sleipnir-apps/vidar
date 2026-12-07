export interface LocalWriteOptions {
  /** Override the scheduler debounce; 0 asks for an immediate cycle. */
  delayMs?: number;
}

type Listener = (options: LocalWriteOptions) => void;

const listeners = new Set<Listener>();

/** Repositories notify here after a local write queued a sync operation. */
export const localWriteEvents = {
  emit(options: LocalWriteOptions = {}): void {
    for (const listener of listeners) listener(options);
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
