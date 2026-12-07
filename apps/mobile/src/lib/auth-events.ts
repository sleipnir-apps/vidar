type Listener = () => void;

const sessionExpiredListeners = new Set<Listener>();
const tokensChangedListeners = new Set<Listener>();

export const authEvents = {
  onSessionExpired(fn: Listener) {
    sessionExpiredListeners.add(fn);

    return () => {
      sessionExpiredListeners.delete(fn);
    };
  },

  emit() {
    sessionExpiredListeners.forEach((fn) => fn());
  },

  /**
   * Fired after a successful refresh. Components that fetched with the previous
   * access token (media blobs, images) can retry instead of staying empty until
   * they remount.
   */
  onTokensChanged(fn: Listener) {
    tokensChangedListeners.add(fn);

    return () => {
      tokensChangedListeners.delete(fn);
    };
  },

  notifyTokensChanged() {
    tokensChangedListeners.forEach((fn) => fn());
  },
};
