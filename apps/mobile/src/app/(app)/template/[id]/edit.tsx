import { useLocalSearchParams } from "expo-router";

import { TemplateEditor } from "@/features/training/template-editor";

export default function EditTemplateScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  return <TemplateEditor templateId={id} />;
}
