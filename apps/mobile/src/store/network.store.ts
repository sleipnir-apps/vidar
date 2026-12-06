import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { useSyncExternalStore } from "react";

export interface NetworkState {
  /** null until the first NetInfo event has been received. */
  online: boolean | null;
  isWifi: boolean;
}

let state: NetworkState = { online: null, isWifi: false };
const listeners = new Set<() => void>();
const onlineListeners = new Set<(online: boolean) => void>();
let started = false;

function apply(next: NetInfoState): void {
  const online = next.isConnected === true && next.isInternetReachable !== false;
  const isWifi = next.type === "wifi";
  const changed = online !== state.online;
  state = { online, isWifi };
  for (const listener of listeners) listener();
  if (changed && online) {
    for (const listener of onlineListeners) listener(true);
  }
}

export function startNetworkMonitoring(): void {
  if (started) return;
  started = true;
  NetInfo.addEventListener(apply);
  void NetInfo.fetch().then(apply);
}

/** Called when the network comes back; used to resume sync and media. */
export function onNetworkOnline(listener: (online: boolean) => void): () => void {
  onlineListeners.add(listener);
  return () => onlineListeners.delete(listener);
}

export function isOnline(): boolean {
  return state.online !== false;
}

export function getNetworkState(): NetworkState {
  return state;
}

export function useNetwork(): NetworkState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state
  );
}
