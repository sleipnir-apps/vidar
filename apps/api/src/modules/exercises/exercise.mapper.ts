import type { ExerciseDto } from "@template/contracts";
import type { ExerciseDocument } from "./exercise.repository";

export function toExerciseDto(document: ExerciseDocument): ExerciseDto {
  return {
    id: document._id,
    ownerId: document.ownerId,
    isCustom: document.isCustom,
    name: document.name,
    type: document.type,
    bodyPart: document.bodyPart,
    equipment: document.equipment,
    target: document.target,
    muscleGroup: document.muscleGroup,
    secondaryMuscles: document.secondaryMuscles,
    instructions: document.instructions,
    instructionSteps: document.instructionSteps,
    imagePath: document.imagePath,
    gifPath: document.gifPath,
    attribution: document.attribution,
    trackingType: document.trackingType,
    duplicateOf: document.duplicateOf,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
    deletedAt: document.deletedAt?.toISOString() ?? null,
  };
}
