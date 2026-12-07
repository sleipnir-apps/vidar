import { z } from "zod";
import { UserDtoSchema } from "../users/user.dto";

export const LoginInputSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export type LoginInput = z.infer<typeof LoginInputSchema>;

// refreshToken is only present for native mobile clients (stored in
// expo-secure-store). On web it travels via an httpOnly cookie and is NOT in
// the body — except outside production, where the API also returns it so a
// cross-site local web client can refresh without the SameSite=Lax cookie.
export const AuthResponseSchema = z.object({
  user: UserDtoSchema,
  accessToken: z.string(),
  refreshToken: z.string().optional(),
});

export type AuthResponse = z.infer<typeof AuthResponseSchema>;

// Body sent by native clients to /auth/refresh (web normally sends the refresh
// token via cookie; local development can send the dev body fallback too).
export const RefreshInputSchema = z.object({
  refreshToken: z.string().optional(),
});

export type RefreshInput = z.infer<typeof RefreshInputSchema>;

export const RefreshResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string().optional(),
});

export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;
