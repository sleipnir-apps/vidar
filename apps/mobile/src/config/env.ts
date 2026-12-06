import { z } from "zod";

const envSchema = z.object({
  // Android emulator reaches the host through 10.0.2.2; override for a real
  // device (LAN IP) or the web build (localhost).
  apiUrl: z.url().default("http://10.0.2.2:3000"),
  jwtAccessExpireTime: z.coerce.number().default(5 * 60 * 1000),
});

export const env = envSchema.parse({
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  jwtAccessExpireTime: process.env.EXPO_PUBLIC_JWT_ACCESS_EXPIRES_MS,
});
