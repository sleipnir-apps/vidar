import type { ExerciseType, TrackingType } from "@template/contracts";

/** Internal representation produced by an adapter, independent of the source format. */
export interface RawCatalogExercise {
  id: string;
  name: string;
  type: ExerciseType;
  bodyPart: string;
  equipment: string;
  instructions: string;
  instructionSteps: string[];
  muscleGroup: string;
  secondaryMuscles: string[];
  target: string;
  mediaId: string;
  imagePath: string;
  gifPath: string;
  attribution: string;
  createdAt: string;
}

/** Optional manual overrides loaded from catalog.corrections.json. */
export interface CatalogCorrection {
  name?: string;
  type?: ExerciseType;
  bodyPart?: string;
  equipment?: string;
  target?: string;
  muscleGroup?: string;
  secondaryMuscles?: string[];
  trackingType?: TrackingType;
  duplicateOf?: string | null;
  /** A locked document is never overwritten by a re-import. */
  locked?: boolean;
}

export interface NormalizedCatalogExercise {
  id: string;
  name: string;
  nameNormalized: string;
  baseNameNormalized: string;
  type: ExerciseType;
  bodyPart: string;
  equipment: string;
  equipmentRaw: string;
  target: string;
  muscleGroup: string;
  muscleGroupRaw: string;
  secondaryMuscles: string[];
  secondaryMusclesRaw: string[];
  instructions: string;
  instructionSteps: string[];
  imagePath: string;
  gifPath: string;
  attribution: string;
  trackingType: TrackingType;
  duplicateOf: string | null;
  locked: boolean;
  sourceHash: string;
}

export interface CatalogExerciseDocument extends NormalizedCatalogExercise {
  _id: string;
  ownerId: null;
  isCustom: false;
  source: RawCatalogExercise;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: null;
  serverUpdatedAt: Date;
  schemaVersion: 1;
}

export interface CatalogMetaDocument {
  _id: "catalog";
  checksum: string;
  adapter: string;
  exerciseCount: number;
  importedAt: Date;
}
