import { z } from "zod";
import { IsoDateTimeSchema } from "../common/datetime";

/** User preferences that follow the account across devices. */
export const UserSettingsDataSchema = z.object({
  themeMode: z.enum(["system", "light", "dark"]).default("system"),
  /** Local media cache budget, in megabytes. */
  mediaBudgetMb: z.number().int().positive().max(100_000).default(500),
});
export type UserSettingsData = z.infer<typeof UserSettingsDataSchema>;

export const UserSettingsDtoSchema = UserSettingsDataSchema.extend({
  id: z.string(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type UserSettingsDto = z.infer<typeof UserSettingsDtoSchema>;
