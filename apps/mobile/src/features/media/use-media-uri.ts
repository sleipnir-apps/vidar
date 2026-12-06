import { useEffect, useState } from "react";

import { getDatabase } from "@/db/database";
import { ensureMediaCached } from "@/features/media/media-cache.service";
import type { MediaKind } from "@/data/media-cache.repository";
import { authEvents } from "@/lib/auth-events";
import { useNetwork } from "@/store/network.store";
import { useSession } from "@/store/session.store";

interface MediaState {
  uri: string | null;
  loading: boolean;
}

/**
 * Resolves a media path to a local file. The request is cancelled when the
 * component unmounts (the row scrolled away) and retried when the network
 * comes back.
 */
export function useMediaUri(
  exerciseId: string | undefined,
  remotePath: string | null | undefined,
  kind: MediaKind
): MediaState {
  const { user } = useSession();
  const { online } = useNetwork();
  const userId = user?.id ?? "";
  const [state, setState] = useState<MediaState>({ uri: null, loading: false });
  const [tokenVersion, setTokenVersion] = useState(0);

  // A download that started with an expired token fails once; retry it after
  // the refresh instead of leaving the image blank until the row remounts.
  useEffect(() => authEvents.onTokensChanged(() => setTokenVersion((value) => value + 1)), []);

  useEffect(() => {
    if (!userId || !exerciseId || !remotePath) {
      setState({ uri: null, loading: false });
      return;
    }
    const controller = new AbortController();
    let active = true;
    setState((previous) => ({ ...previous, loading: true }));

    void getDatabase()
      .then((db) =>
        ensureMediaCached(db, {
          userId,
          exerciseId,
          remotePath,
          kind,
          signal: controller.signal,
        })
      )
      .then((uri) => {
        if (active) setState({ uri, loading: false });
      })
      .catch(() => {
        if (active) setState({ uri: null, loading: false });
      });

    return () => {
      active = false;
      controller.abort();
    };
    // `online` retriggers the download when connectivity returns, `tokenVersion`
    // after a token refresh.
  }, [userId, exerciseId, remotePath, kind, online, tokenVersion]);

  return state;
}
