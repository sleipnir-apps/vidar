import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { LocalSession } from "@/data/session.repository";
import type { LocalExercise } from "@/db/rows";
import type { SessionSnapshot } from "@template/contracts";
import { createElement as h } from "react";

import { labels } from "@/i18n/labels.fr";

import { setupNativeMocks } from "./rn-test-setup";

await setupNativeMocks();

const here = new URL(".", import.meta.url).pathname;

const validateSpy = mock(() => {});
const applyRatingSpy = mock(() => {});
const goToStepSpy = mock(() => {});
const skipRestSpy = mock(() => {});
const finishSpy = mock(() => {});
const cancelSpy = mock(() => {});
const setFallbackSpy = mock(() => {});

const restProps: Array<{ endsAt: string; durationSec: number | null }> = [];

const exerciseA: LocalExercise = {
  id: "ex-a",
  source: "catalog",
  name: "Développé couché",
  type: "force",
  bodyPart: "Chest",
  equipment: "Barbell",
  target: "Pectoraux",
  muscleGroup: "Chest",
  secondaryMuscles: [],
  instructions: "",
  instructionSteps: [],
  trackingType: "weight_reps",
  image: null,
  gifUrl: null,
  attribution: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  isFavorite: false,
};

const exerciseB: LocalExercise = {
  ...exerciseA,
  id: "ex-b",
  name: "Squat",
  bodyPart: "Legs",
};

const exercises = new Map([
  ["ex-a", exerciseA],
  ["ex-b", exerciseB],
]);

const snapshot: SessionSnapshot = {
  templateId: "template-1",
  name: "Test",
  note: null,
  blocks: [
    {
      id: "b1",
      kind: "single",
      rounds: 1,
      restAfterBlockSec: 0,
      items: [
        {
          id: "i1",
          exerciseId: "ex-a",
          note: null,
          restSec: null,
          fallbackVariantId: null,
          sets: [1, 2, 3].map((index) => ({
            id: `s${index}`,
            kind: "work" as const,
            restSec: null,
            target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
          })),
        },
      ],
    },
    {
      id: "b2",
      kind: "single",
      rounds: 1,
      restAfterBlockSec: 0,
      items: [
        {
          id: "i2",
          exerciseId: "ex-b",
          note: null,
          restSec: null,
          fallbackVariantId: null,
          sets: [1, 2].map((index) => ({
            id: `b2s${index}`,
            kind: "work" as const,
            restSec: null,
            target: { reps: 8, weightKg: 60, durationSec: null, distanceM: null },
          })),
        },
      ],
    },
  ],
};

const session: LocalSession = {
  id: "session-1",
  templateId: "template-1",
  loopId: null,
  loopEntryId: null,
  status: "in_progress",
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: null,
  countedInLoop: false,
  snapshot,
  performed: [],
  notes: null,
  restEndsAt: "2099-01-01T00:00:00.000Z",
  currentStepIndex: 1,
  pendingRating: null,
  restDurationSec: 90,
  restStepIndex: 0,
  pausedMs: 0,
  skippedExerciseIds: [],
  updatedAt: "2026-12-09T10:00:00.000Z",
  durationSec: null,
};

mock.module("expo-image", () => ({
  Image: (props: Record<string, unknown>) => h("ExpoImage", props),
}));

mock.module("react-native-safe-area-context", () => ({
  SafeAreaView: (props: Record<string, unknown>) => h("SafeAreaView", props),
}));

mock.module("expo-keep-awake", () => ({
  activateKeepAwakeAsync: async () => {},
  deactivateKeepAwake: async () => {},
}));

mock.module("@/store/session.store", () => ({
  useSession: () => ({ user: { id: "user-1" } }),
}));

mock.module("@/data/settings.repository", () => ({
  SettingsRepository: class {
    async getAppSetting() {
      return "later";
    }
    async setAppSetting() {}
  },
}));

mock.module("@/db/database", () => ({
  getDatabase: async () => ({}),
}));

mock.module("@/lib/alert", () => ({ showAlert: () => {} }));
mock.module("@/lib/navigation", () => ({ goBack: () => {} }));

mock.module("@/features/exercises/use-exercise-mutations", () => ({
  useVariants: () => ({ variants: [], isLoading: false }),
}));

mock.module("@/features/sessions/use-live-session", () => ({
  useValidateStep: () => ({ mutate: validateSpy, isPending: false }),
  useApplyRating: () => ({ mutate: applyRatingSpy, isPending: false }),
  useGoToStep: () => ({ mutate: goToStepSpy, isPending: false }),
  useSkipRest: () => ({ mutate: skipRestSpy, isPending: false }),
  useFinishSession: () => ({ mutate: finishSpy, isPending: false }),
  useSkipExercise: () => ({ mutate: () => {}, isPending: false }),
  useAddStep: () => ({ mutate: () => {}, isPending: false }),
  useRemoveStep: () => ({ mutate: () => {}, isPending: false }),
  useRemoveExerciseFromSession: () => ({ mutate: () => {}, isPending: false }),
  useSetSessionFallbackVariant: () => ({ mutate: setFallbackSpy, isPending: false }),
  useKeepAwakePreference: () => ({ enabled: false, isLoading: false, setEnabled: () => {} }),
  usePastSetsForExercise: () => ({ sets: [], isLoading: false }),
}));

mock.module("@/features/sessions/use-sessions", () => ({
  useCancelSession: () => ({ mutate: cancelSpy, isPending: false }),
}));

mock.module("@/features/sessions/rest-notifications", () => ({
  cancelRestNotification: async () => {},
  configureRestNotifications: async () => false,
  scheduleRestNotification: async () => {},
}));

mock.module("@/features/media/use-media-uri", () => ({
  useMediaUri: () => ({ uri: null, loading: false }),
}));

mock.module("@/features/training/use-exercise-map", () => ({
  useExerciseMap: () => ({ exercises, isLoading: false }),
}));

mock.module("@/features/training/use-templates", () => ({
  useTemplates: () => ({ templates: [], isLoading: false }),
  useUpdateTemplate: () => ({ mutate: () => {}, isPending: false }),
}));

mock.module(`${here}../rest-timer.tsx`, () => ({
  RestTimer: (props: { endsAt: string; durationSec: number | null }) => {
    restProps.push({ endsAt: props.endsAt, durationSec: props.durationSec });
    return h("View", null, h("Text", null, "REST"));
  },
}));

mock.module(`${here}../exercise-info-modal.tsx`, () => ({
  ExerciseInfoModal: (props: { exerciseId: string; onClose: () => void }) =>
    h(
      "View",
      null,
      h("Text", null, `FICHE ${props.exerciseId}`),
      h(
        "Pressable",
        { accessibilityLabel: "fermer", accessibilityRole: "button", onPress: props.onClose },
        h("Text", null, "fermer")
      )
    ),
}));

mock.module(`${here}../session-options-sheet.tsx`, () => ({
  SessionOptionsSheet: () => null,
}));

mock.module("@/components/training/variant-picker-sheet", () => ({
  VariantPickerSheet: () => null,
}));

mock.module("@/components/ui/bottom-sheet", () => ({
  BottomSheet: () => null,
}));

const { render, fireEvent, act } = await import("@testing-library/react-native");
const { LiveSessionView } = await import("../live-session-view");

beforeEach(() => {
  restProps.length = 0;
  validateSpy.mockClear();
  applyRatingSpy.mockClear();
  goToStepSpy.mockClear();
  skipRestSpy.mockClear();
  finishSpy.mockClear();
  cancelSpy.mockClear();
  setFallbackSpy.mockClear();
});

describe("LiveSessionView", () => {
  test("opens the exercise sheet and returns without touching live state", async () => {
    const before = JSON.stringify(session);
    const result = render(h(LiveSessionView, { session }));
    await act(async () => {});

    expect(result.getByText("Développé couché")).toBeTruthy();
    expect(result.getByText(/Exercice 1\/2 · Série 2\/3/)).toBeTruthy();
    expect(result.getByText("0/5")).toBeTruthy();
    expect(result.getByText("REST")).toBeTruthy();
    expect(result.getByLabelText("2").props.accessibilityState).toEqual({ selected: true });

    const openers = result.getAllByLabelText(labels.session.openExerciseInfo("Développé couché"));
    expect(openers.length).toBe(2);
    fireEvent.press(openers[0]!);

    expect(result.getByText("FICHE ex-a")).toBeTruthy();
    fireEvent.press(result.getByLabelText("fermer"));

    expect(result.queryByText("FICHE ex-a")).toBeNull();
    expect(result.getByText("REST")).toBeTruthy();
    expect(
      result.getByText(`${labels.session.lastTimeTitle} · ${labels.session.toDefine}`)
    ).toBeTruthy();
    expect(restProps.at(-1)).toEqual({ endsAt: session.restEndsAt!, durationSec: 90 });
    expect(JSON.stringify(session)).toBe(before);

    expect(validateSpy).not.toHaveBeenCalled();
    expect(applyRatingSpy).not.toHaveBeenCalled();
    expect(goToStepSpy).not.toHaveBeenCalled();
    expect(skipRestSpy).not.toHaveBeenCalled();
    expect(finishSpy).not.toHaveBeenCalled();
    expect(cancelSpy).not.toHaveBeenCalled();
    expect(setFallbackSpy).not.toHaveBeenCalled();
  });

  test("numbers the current exercise's sets globally", async () => {
    const result = render(h(LiveSessionView, { session }));
    await act(async () => {});

    expect(result.getByText("1")).toBeTruthy();
    expect(result.getByText("2")).toBeTruthy();
    expect(result.getByText("3")).toBeTruthy();
    expect(result.queryByText("4")).toBeNull();
  });
});
