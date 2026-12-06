import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const ACCESS_TOKEN_KEY = "auth_token";
const REFRESH_TOKEN_KEY = "auth_refresh_token";
const USER_KEY = "auth_user";

// expo-secure-store has no web implementation (it throws on web), so on web we
// use localStorage. The refresh token only needs to be persisted on native
// anyway (web uses an httpOnly cookie handled by the browser).
export const storage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return localStorage.getItem(key);
    }
    return SecureStore.getItemAsync(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const tokenStorage = {
  async getAccessToken(): Promise<string | null> {
    return storage.getItem(ACCESS_TOKEN_KEY);
  },
  async setAccessToken(token: string): Promise<void> {
    await storage.setItem(ACCESS_TOKEN_KEY, token);
  },
  /**
   * Refresh token storage: expo-secure-store on native, sessionStorage on web.
   * In production the web API never puts the token in the body, so the cookie
   * remains the only transport. In development the token is also returned in
   * the body because localhost and the LAN API are cross-site and browsers do
   * not send a SameSite=Lax cookie on a cross-site fetch; sessionStorage keeps
   * that dev fallback scoped to the current tab.
   */
  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === "web") return sessionStorage.getItem(REFRESH_TOKEN_KEY);
    return storage.getItem(REFRESH_TOKEN_KEY);
  },
  async setRefreshToken(token: string): Promise<void> {
    if (Platform.OS === "web") {
      sessionStorage.setItem(REFRESH_TOKEN_KEY, token);
      return;
    }
    await storage.setItem(REFRESH_TOKEN_KEY, token);
  },
  async getUser(): Promise<string | null> {
    return storage.getItem(USER_KEY);
  },
  async setUser(value: string): Promise<void> {
    await storage.setItem(USER_KEY, value);
  },
  async clearAll(): Promise<void> {
    await storage.removeItem(ACCESS_TOKEN_KEY);
    await storage.removeItem(USER_KEY);
    if (Platform.OS === "web") {
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    } else {
      await storage.removeItem(REFRESH_TOKEN_KEY);
    }
  },
};
