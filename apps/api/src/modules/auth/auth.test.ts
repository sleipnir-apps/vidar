import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { API_PREFIX } from "../../config/api-prefix";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";

const MOBILE_HEADERS = { "x-client-platform": "mobile" };
const WEB_HEADERS = { "x-client-platform": "web" };

/** Reads the `Set-Cookie` headers of an inject response as a flat list. */
function setCookies(response: { headers: Record<string, unknown> }): string[] {
  const raw = response.headers["set-cookie"];
  if (Array.isArray(raw)) return raw.map(String);
  return typeof raw === "string" ? [raw] : [];
}

/** Extracts the `refresh_token=...` pair from Set-Cookie headers. */
function refreshCookie(headers: string[]): string | undefined {
  const cookie = headers.find((header) => header.startsWith("refresh_token="));
  return cookie?.split(";")[0];
}

describe("Auth routes", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp();
    // Migrations légères : index email unique
    await app.db.collection("users").createIndex({ email: 1 }, { unique: true });
  });

  afterEach(async () => {
    await app.db.collection("users").deleteMany({});
    await app.db.collection("revoked_tokens").deleteMany({});
    await app.close();
  });

  // ── Register ────────────────────────────────────────────────────────────

  describe("POST /auth/register", () => {
    it("crée un utilisateur et retourne les tokens", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/register`,
        headers: MOBILE_HEADERS,
        payload: {
          email: "new@example.com",
          displayName: "New User",
          password: "password123",
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.user.email).toBe("new@example.com");
      expect(body.accessToken).toBeString();
      expect(body.refreshToken).toBeString();
      expect(body.user.passwordHash).toBeUndefined();
    });

    it("retourne 409 si l'email est déjà utilisé", async () => {
      await seedUser(app, { email: "dup@example.com" });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/register`,
        headers: MOBILE_HEADERS,
        payload: {
          email: "dup@example.com",
          displayName: "Dup User",
          password: "password123",
        },
      });

      expect(res.statusCode).toBe(409);
    });

    it("retourne 400 si le body est invalide", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/register`,
        headers: MOBILE_HEADERS,
        payload: { email: "bad-email", password: "123" },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ── Login ────────────────────────────────────────────────────────────────

  describe("POST /auth/login", () => {
    it("retourne les tokens avec des identifiants valides", async () => {
      await seedUser(app, { email: "login@example.com" });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/login`,
        headers: MOBILE_HEADERS,
        payload: { email: "login@example.com", password: "password123" },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.accessToken).toBeString();
      expect(body.refreshToken).toBeString();
    });

    it("livre le refresh token dans un cookie scopé sur les routes d'auth pour le web", async () => {
      await seedUser(app, { email: "web@example.com" });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/login`,
        headers: WEB_HEADERS,
        payload: { email: "web@example.com", password: "password123" },
      });

      expect(res.statusCode).toBe(200);
      const header = setCookies(res).find((value) => value.startsWith("refresh_token="));
      expect(header).toBeString();
      expect(header).toContain(`Path=${API_PREFIX}/auth`);
      expect(header).toContain("HttpOnly");

      // Outside production, the body also carries it so a cross-site local web
      // client (localhost page + LAN API) can refresh without the Lax cookie.
      expect(res.json().refreshToken).toBeString();
    });

    it("retourne 401 avec un mauvais mot de passe", async () => {
      await seedUser(app, { email: "login2@example.com" });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/login`,
        headers: MOBILE_HEADERS,
        payload: { email: "login2@example.com", password: "wrongpassword" },
      });

      expect(res.statusCode).toBe(401);
    });

    it("retourne 401 si l'utilisateur n'existe pas", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/login`,
        headers: MOBILE_HEADERS,
        payload: { email: "ghost@example.com", password: "password123" },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  // ── Me ───────────────────────────────────────────────────────────────────

  describe("GET /auth/me", () => {
    it("retourne le profil avec un token valide", async () => {
      const user = await seedUser(app, { email: "me@example.com" });
      const { accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role });

      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/auth/me`,
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().user.email).toBe("me@example.com");
    });

    it("retourne 401 sans token", async () => {
      const res = await app.inject({ method: "GET", url: `${API_PREFIX}/auth/me` });
      expect(res.statusCode).toBe(401);
    });

    it("retourne 401 avec un refresh token à la place d'un access token", async () => {
      const user = await seedUser(app, { email: "me2@example.com" });
      const { refreshToken } = app.signTokens({ id: user.id, email: user.email, role: user.role });

      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/auth/me`,
        headers: { Authorization: `Bearer ${refreshToken}` },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  // ── Refresh ──────────────────────────────────────────────────────────────

  describe("POST /auth/refresh", () => {
    it("émet un nouvel access token avec un refresh token valide", async () => {
      const user = await seedUser(app, { email: "refresh@example.com" });
      const { refreshToken } = app.signTokens({ id: user.id, email: user.email, role: user.role });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/refresh`,
        headers: MOBILE_HEADERS,
        payload: { refreshToken },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().accessToken).toBeString();
    });

    it("émet un nouvel access token depuis le cookie web et le fait tourner", async () => {
      await seedUser(app, { email: "webrefresh@example.com" });

      const login = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/login`,
        headers: WEB_HEADERS,
        payload: { email: "webrefresh@example.com", password: "password123" },
      });
      const cookie = refreshCookie(setCookies(login));
      expect(cookie).toBeString();

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/refresh`,
        headers: { ...WEB_HEADERS, cookie: cookie as string },
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().accessToken).toBeString();
      expect(res.json().refreshToken).toBeString();
      // Rotation: the response carries a new cookie for the web client.
      expect(refreshCookie(setCookies(res))).toBeString();
      expect(refreshCookie(setCookies(res))).not.toBe(cookie);
    });

    it("accepte le refresh token du corps pour un web local en développement", async () => {
      const user = await seedUser(app, { email: "webdev@example.com" });
      const { refreshToken } = app.signTokens({ id: user.id, email: user.email, role: user.role });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/refresh`,
        headers: WEB_HEADERS,
        payload: { refreshToken },
      });

      expect(res.statusCode).toBe(200);
      // The dev fallback returns the rotated token in the body as well.
      expect(res.json().refreshToken).toBeString();
      expect(res.json().refreshToken).not.toBe(refreshToken);
    });

    it("retourne 401 si le refresh token est révoqué", async () => {
      const user = await seedUser(app, { email: "refresh2@example.com" });
      const { refreshToken, refreshJti } = app.signTokens({
        id: user.id,
        email: user.email,
        role: user.role,
      });

      await app.revokeRefreshToken(refreshJti, user.id, new Date(Date.now() + 1000 * 60));

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/refresh`,
        headers: MOBILE_HEADERS,
        payload: { refreshToken },
      });

      expect(res.statusCode).toBe(401);
    });

    it("retourne 401 avec un token invalide", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/refresh`,
        headers: MOBILE_HEADERS,
        payload: { refreshToken: "invalid.token.here" },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  // ── Logout ───────────────────────────────────────────────────────────────

  describe("POST /auth/logout", () => {
    it("retourne 204 et révoque le refresh token", async () => {
      const user = await seedUser(app, { email: "logout@example.com" });
      const { accessToken, refreshToken } = app.signTokens({
        id: user.id,
        email: user.email,
        role: user.role,
      });

      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/auth/logout`,
        headers: { ...MOBILE_HEADERS, Authorization: `Bearer ${accessToken}` },
        payload: { refreshToken },
      });

      expect(res.statusCode).toBe(204);
    });

    it("retourne 401 sans access token", async () => {
      const res = await app.inject({ method: "POST", url: `${API_PREFIX}/auth/logout` });
      expect(res.statusCode).toBe(401);
    });
  });
});
