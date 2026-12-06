export const pushSyncRouteSchema = {
  tags: ["Sync"],
  summary: "Push offline operations",
  description:
    "Applies idempotent upserts in dependency order. Each operation returns `applied`, " +
    "`stale` (the server kept a more recent version, returned in `current`) or `rejected`.",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    required: ["clientId", "operations"],
    properties: {
      clientId: { type: "string", minLength: 1, maxLength: 100 },
      operations: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: { type: "object" },
      },
    },
  },
} as const;

export const pullSyncRouteSchema = {
  tags: ["Sync"],
  summary: "Pull changes since a cursor",
  description:
    "Returns every change (including tombstones) ordered by `serverUpdatedAt`, then id. " +
    "Pass the returned `nextCursor` to continue; `hasMore` is true while pages remain.",
  security: [{ bearerAuth: [] }],
  querystring: {
    type: "object",
    properties: {
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 1000, default: 500 },
    },
  },
} as const;
