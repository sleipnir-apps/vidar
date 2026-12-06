import { useLocalSearchParams } from "expo-router";

import { TemplateEditor } from "@/features/training/template-editor";

export default function NewTemplateScreen() {
  const params = useLocalSearchParams<{ fromLoop?: string }>();
  return <TemplateEditor fromLoop={params.fromLoop === "1"} />;
}
