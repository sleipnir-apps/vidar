import type { UserDto } from "@template/contracts";

import { tokenStorage } from "@/lib/storage";

export const authStore = {
  /** Store the access token (and the refresh token on native only). */
  async setTokens(tokens: { accessToken: string; refreshToken?: string }): Promise<void> {
    await tokenStorage.setAccessToken(tokens.accessToken);
    if (tokens.refreshToken) {
      await tokenStorage.setRefreshToken(tokens.refreshToken);
    }
  },
  async getAccessToken(): Promise<string | null> {
    return tokenStorage.getAccessToken();
  },
  async getRefreshToken(): Promise<string | null> {
    return tokenStorage.getRefreshToken();
  },
  /** The cached profile lets the app open offline without calling /auth/me. */
  async setUser(user: UserDto): Promise<void> {
    await tokenStorage.setUser(JSON.stringify(user));
  },
  async getUser(): Promise<UserDto | null> {
    const raw = await tokenStorage.getUser();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserDto;
    } catch {
      return null;
    }
  },
  async clearTokens(): Promise<void> {
    await tokenStorage.clearAll();
  },
};
