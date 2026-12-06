import type { ExerciseVariantDto } from "@template/contracts";
import type { ExerciseVariantDocument } from "./variant.repository";

export function toVariantDto(document: ExerciseVariantDocument): ExerciseVariantDto {
  return {
    id: document._id,
    exerciseId: document.exerciseId,
    linkedExerciseId: document.linkedExerciseId,
    label: document.label,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
    deletedAt: document.deletedAt?.toISOString() ?? null,
  };
}
