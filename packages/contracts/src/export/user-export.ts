import { z } from "zod";
import { IsoDateTimeSchema } from "../common/datetime";
import { ExerciseDtoSchema } from "../exercises/exercise";
import { ExerciseVariantDtoSchema } from "../exercises/variant";
import { ExerciseFavoriteDtoSchema } from "../favorites/favorite";
import { RoutineDtoSchema } from "../routines/routine";
import { SessionDtoSchema } from "../sessions/session";
import { UserSettingsDtoSchema } from "../settings/user-settings";
import { WorkoutTemplateDtoSchema } from "../templates/workout-template";
import { UserDtoSchema } from "../users/user.dto";

/** Portable JSON backup of everything owned by one user. */
export const UserExportSchema = z.object({
  exportedAt: IsoDateTimeSchema,
  schemaVersion: z.literal(1),
  user: UserDtoSchema,
  customExercises: z.array(ExerciseDtoSchema),
  variants: z.array(ExerciseVariantDtoSchema),
  workoutTemplates: z.array(WorkoutTemplateDtoSchema),
  routines: z.array(RoutineDtoSchema),
  favorites: z.array(ExerciseFavoriteDtoSchema),
  sessions: z.array(SessionDtoSchema),
  settings: UserSettingsDtoSchema.nullable(),
});
export type UserExport = z.infer<typeof UserExportSchema>;
