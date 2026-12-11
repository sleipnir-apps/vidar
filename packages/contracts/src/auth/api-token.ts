import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

/**
 * Long-lived credentials for external clients (MCP server, scripts). Each scope
 * grants one family of operations; an API token never gets admin rights.
 */
export const ApiTokenScopeSchema = z.enum(["workouts:read", "workouts:create", "exercises:read"]);
export type ApiTokenScope = z.infer<typeof ApiTokenScopeSchema>;

export const API_TOKEN_SCOPES = ApiTokenScopeSchema.options;

export const ApiTokenDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  scopes: z.array(ApiTokenScopeSchema),
  createdAt: IsoDateTimeSchema,
  lastUsedAt: NullableIsoDateTimeSchema,
  expiresAt: NullableIsoDateTimeSchema,
  revokedAt: NullableIsoDateTimeSchema,
});
export type ApiTokenDto = z.infer<typeof ApiTokenDtoSchema>;

export const CreateApiTokenInputSchema = z.object({
  name: z
    .string({ error: "Le nom doit être une chaîne." })
    .trim()
    .min(1, "Le nom est obligatoire.")
    .max(80, "Le nom ne peut pas dépasser 80 caractères."),
  scopes: z
    .array(z.enum(ApiTokenScopeSchema.options, { error: "Portée inconnue." }), {
      error: "scopes doit être un tableau.",
    })
    .min(1, "Au moins une portée est requise.")
    .max(API_TOKEN_SCOPES.length),
  /** Optional expiry; null or omitted means the token never expires. */
  expiresAt: NullableIsoDateTimeSchema.default(null),
});
export type CreateApiTokenInput = z.infer<typeof CreateApiTokenInputSchema>;

/** The secret is returned once, at creation time, and never stored. */
export const CreateApiTokenResponseSchema = z.object({
  token: ApiTokenDtoSchema,
  secret: z.string(),
});
export type CreateApiTokenResponse = z.infer<typeof CreateApiTokenResponseSchema>;

export const ApiTokenListResponseSchema = z.object({
  data: z.array(ApiTokenDtoSchema),
});
export type ApiTokenListResponse = z.infer<typeof ApiTokenListResponseSchema>;
