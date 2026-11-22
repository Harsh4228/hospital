import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { labApi } from "../api/lab-api";
import { FIXTURE_LAB_ORDER_COLLECTED, FIXTURE_LAB_TEST_DETAIL } from "../test-fixtures";
import type { LabTestDetail } from "../types";
import { ResultsEntryForm } from "./results-entry-form";

const cbc: LabTestDetail = {
  ...FIXTURE_LAB_TEST_DETAIL,
  parameterCount: 2,
  parameters: [
    // Out of order on purpose: rows follow `position`.
    { ...FIXTURE_LAB_TEST_DETAIL.parameters[0]!, id: "param-plt", name: "Platelet count", unit: "/µL", defaultNormalLow: 150000, defaultNormalHigh: 450000, position: 1 },
    { ...FIXTURE_LAB_TEST_DETAIL.parameters[0]!, position: 0 },
  ],
};

function setup() {
  vi.spyOn(labApi, "getTest").mockResolvedValue(cbc);
  const onSubmit = vi.fn();
  renderWithApp(<ResultsEntryForm order={FIXTURE_LAB_ORDER_COLLECTED} onSubmit={onSubmit} onCancel={() => {}} />, { permissions: ["lab.read", "lab.results.enter"] });
  return { user: userEvent.setup(), onSubmit };
}

describe("ResultsEntryForm", () => {
  it("asks for each parameter of a test with no results yet, with its usual range", async () => {
    setup();
    const hb = await screen.findByLabelText("Hemoglobin value");
    const plt = screen.getByLabelText("Platelet count value");
    expect(hb.compareDocumentPosition(plt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("12–15.5")).toBeInTheDocument();
    expect(screen.getByText("(g/dL)")).toBeInTheDocument();
  });

  it("sends one result per parameter, never one for the test as a whole", async () => {
    const { user, onSubmit } = setup();
    await user.type(await screen.findByLabelText("Hemoglobin value"), "13.4");
    await user.type(screen.getByLabelText("Platelet count value"), "250000");
    await user.click(screen.getByRole("button", { name: "Save Results" }));
    expect(onSubmit).toHaveBeenCalledWith([
      { orderItemId: "item-1", parameterId: "param-hb-1", value: "13.4", notes: null },
      { orderItemId: "item-1", parameterId: "param-plt", value: "250000", notes: null },
    ]);
  });
});
