import { router, type Href } from "expo-router";

/**
 * Goes back when the navigator has history. A screen opened from a deep link
 * (web refresh, shared URL, notification) has no previous entry, and
 * `router.back()` then logs the development-only GO_BACK warning with no way
 * out. Fall back to the screen's natural parent instead.
 */
export function goBack(fallback: Href): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
