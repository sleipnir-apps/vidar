import { Platform } from "react-native";

/**
 * In development the API returns the refresh token in the login body so a
 * cross-site local web client can refresh without the SameSite=Lax cookie.
 * A stale API (e.g. `bun --watch` that missed a replaced file) silently omits
 * it, which makes every web refresh fail — surface that instead of logging the
 * user out with no explanation.
 */
export function warnIfWebRefreshTokenMissing(hasRefreshToken: boolean): void {
  if (!__DEV__ || Platform.OS !== "web" || hasRefreshToken) {
    return;
  }
  console.warn(
    "[auth] L'API n'a pas renvoyé de refresh token au client web. En développement, " +
      "cela veut dire que l'API tourne sur une ancienne version : redémarre `bun run dev:api`."
  );
}
