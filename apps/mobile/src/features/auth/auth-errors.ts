import { ApiError } from "@/api/api-error";
import { NetworkError } from "@/api/client";
import { labels } from "@/i18n/labels.fr";

/** Maps API/network failures to the French message shown under the form. */
export function authErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return labels.auth.networkUnavailable;
  if (error instanceof ApiError) {
    if (error.statusCode === 401) return labels.auth.invalidCredentials;
    if (error.statusCode === 429) return labels.auth.rateLimited;
    if (error.statusCode >= 500) return labels.auth.networkUnavailable;
    if (error.statusCode === 409) return error.message;
    return labels.auth.unknownError;
  }
  return labels.auth.unknownError;
}
