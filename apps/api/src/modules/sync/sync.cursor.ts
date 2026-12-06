import type { SyncCursor } from "./sync.repository";

/** Opaque cursor: base64url(`serverUpdatedAtISO|id`). */
export function encodeCursor(cursor: SyncCursor): string {
  return Buffer.from(`${cursor.serverUpdatedAt.toISOString()}|${cursor.id}`, "utf8").toString(
    "base64url"
  );
}

export function decodeCursor(value: string): SyncCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }

  const separator = decoded.indexOf("|");
  // An empty id is valid: the push endpoint returns a cursor positioned just
  // after a batch (`<time>|`), which means "strictly after this timestamp".
  if (separator <= 0) return null;

  const time = new Date(decoded.slice(0, separator));
  if (Number.isNaN(time.getTime())) return null;

  return { serverUpdatedAt: time, id: decoded.slice(separator + 1) };
}
