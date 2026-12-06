import type { ExerciseDto } from "@template/contracts";
import { API_PREFIX } from "../../config/api-prefix";
import type { ExerciseDocument } from "./exercise.repository";

/** Media paths are stored relative to the media volume; expose them under the API. */
function mediaUrl(path: string | null): string | null {
  if (!path) return null;
  return `${API_PREFIX}/media/${path.replace(/^\/+/, "")}`;
}

export function toExerciseDto(document: ExerciseDocument): ExerciseDto {
  return {
    id: document._id,
    source: document.ownerId === null ? "catalog" : "custom",
    name: document.name,
    type: document.type,
    bodyPart: document.bodyPart,
    equipment: document.equipment,
    target: document.target,
    muscleGroup: document.muscleGroup,
    secondaryMuscles: document.secondaryMuscles,
    instructions: document.instructions,
    instructionSteps: document.instructionSteps,
    trackingType: document.trackingType,
    image: mediaUrl(document.imagePath),
    gifUrl: mediaUrl(document.gifPath),
    attribution: document.attribution,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
