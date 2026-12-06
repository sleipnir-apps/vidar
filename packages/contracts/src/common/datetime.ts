import { z } from "zod";

/**
 * ISO-8601 datetime accepted with or without an explicit UTC offset.
 * The catalog uses `+00:00`, clients use `toISOString()` (`Z`).
 */
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const NullableIsoDateTimeSchema = IsoDateTimeSchema.nullable();
