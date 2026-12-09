import { describe, expect, test } from "bun:test";
import { createElement as h } from "react";

import { labels } from "@/i18n/labels.fr";

import { setupNativeMocks } from "./rn-test-setup";

await setupNativeMocks();

const { render } = await import("@testing-library/react-native");
const { TemplateUpdateSwitch } = await import("../template-update-switch");

function renderSwitch(templateExists: boolean, explanation: string) {
  return render(
    h(TemplateUpdateSwitch, {
      templateExists,
      value: false,
      explanation,
      onValueChange: () => {},
    })
  );
}

describe("TemplateUpdateSwitch", () => {
  test("uses one label and explains the add case", () => {
    const result = renderSwitch(true, labels.session.templateUpdateAdd);

    expect(result.getByText(labels.session.templateUpdate)).toBeTruthy();
    expect(result.getByText(labels.session.templateUpdateAdd)).toBeTruthy();
    expect(result.getByText(labels.session.templateUpdateScope)).toBeTruthy();
    expect(result.getByLabelText(labels.session.templateUpdate).props.value).toBe(false);
  });

  test("explains the remove case", () => {
    const result = renderSwitch(true, labels.session.templateUpdateRemove);
    expect(result.getByText(labels.session.templateUpdateRemove)).toBeTruthy();
  });

  test("explains the sets case", () => {
    const result = renderSwitch(true, labels.session.templateUpdateSets);
    expect(result.getByText(labels.session.templateUpdateSets)).toBeTruthy();
  });

  test("hides the switch when the template is gone", () => {
    const result = renderSwitch(false, labels.session.templateUpdateAdd);

    expect(result.getByText(labels.session.templateMissing)).toBeTruthy();
    expect(result.queryByText(labels.session.templateUpdate)).toBeNull();
    expect(result.queryByText(labels.session.templateUpdateScope)).toBeNull();
  });
});
