import { useLocalSearchParams } from "expo-router";

import { LoopEditor } from "@/features/training/loop-editor";

export default function EditLoopScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  return <LoopEditor routineId={id} />;
}
