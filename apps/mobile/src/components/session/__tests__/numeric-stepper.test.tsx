import { describe, expect, mock, test } from "bun:test";
import { createElement as h } from "react";

import { setupNativeMocks } from "./rn-test-setup";

await setupNativeMocks();

const { render, fireEvent } = await import("@testing-library/react-native");
const { NumericStepper } = await import("../numeric-stepper");
const { fieldsFor, formatFieldValue } = await import("../session-values");

const weightField = fieldsFor("weight_reps")[0]!;
const repsField = fieldsFor("weight_reps")[1]!;

describe("NumericStepper", () => {
  test("renders the value, its label and the signed unit", () => {
    const result = render(
      h(NumericStepper, {
        label: weightField.label,
        value: 42.5,
        step: weightField.step,
        formatValue: (value) => formatFieldValue(weightField, value),
        onChange: () => {},
      })
    );

    expect(result.getByText("Poids (kg)")).toBeTruthy();
    expect(result.getByText("42,5")).toBeTruthy();
    expect(result.getByLabelText("Poids (kg) : 42,5")).toBeTruthy();
  });

  test("shows a dash for an empty bodyweight charge", () => {
    const result = render(
      h(NumericStepper, {
        label: weightField.label,
        value: null,
        step: weightField.step,
        allowNegative: true,
        formatValue: (value) => formatFieldValue(weightField, value),
        onChange: () => {},
      })
    );

    expect(result.getByText("—")).toBeTruthy();
  });

  test("increments and decrements by the field step", () => {
    const onChange = mock((_value: number | null) => {});
    const result = render(
      h(NumericStepper, {
        label: repsField.label,
        value: 10,
        step: repsField.step,
        integer: repsField.integer,
        formatValue: (value) => formatFieldValue(repsField, value),
        onChange,
      })
    );

    fireEvent.press(result.getByLabelText("Augmenter Répétitions"));
    expect(onChange).toHaveBeenLastCalledWith(11);

    fireEvent.press(result.getByLabelText("Diminuer Répétitions"));
    expect(onChange).toHaveBeenLastCalledWith(9);
  });

  test("clamps at zero unless negative values are allowed", () => {
    const clamped = mock((_value: number | null) => {});
    const signed = mock((_value: number | null) => {});

    const result = render(
      h(NumericStepper, {
        label: repsField.label,
        value: 0,
        step: 1,
        onChange: clamped,
      })
    );
    fireEvent.press(result.getByLabelText("Diminuer Répétitions"));
    expect(clamped).toHaveBeenLastCalledWith(0);

    const weighted = render(
      h(NumericStepper, {
        label: weightField.label,
        value: 0,
        step: weightField.step,
        allowNegative: true,
        onChange: signed,
      })
    );
    fireEvent.press(weighted.getByLabelText("Diminuer Poids (kg)"));
    expect(signed).toHaveBeenLastCalledWith(-2.5);
  });

  test("matches the input snapshot", () => {
    const result = render(
      h(NumericStepper, {
        label: weightField.label,
        value: 42.5,
        step: weightField.step,
        formatValue: (value) => formatFieldValue(weightField, value),
        onChange: () => {},
      })
    );

    expect(result.toJSON()).toMatchSnapshot();
  });
});
