import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { aiApi } from "../api/ai-api";
import { consultDraft, statusOff, statusOn } from "../test-fixtures";
import { ConsultNoteDraftPanel } from "./consult-note-draft-panel";

describe("ConsultNoteDraftPanel", () => {
  it("says AI helpers are off and offers no button", async () => {
    vi.spyOn(aiApi, "status").mockResolvedValue(statusOff);
    const consult = vi.spyOn(aiApi, "consultNote");
    renderWithApp(<ConsultNoteDraftPanel patientId="p1" onAccept={vi.fn()} />, { permissions: ["ai.use"] });
    expect(await screen.findByText("AI helpers are off")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Suggest sections/ })).not.toBeInTheDocument();
    expect(consult).not.toHaveBeenCalled();
  });

  it("shows a draft to review and hands it over only when accepted", async () => {
    vi.spyOn(aiApi, "status").mockResolvedValue(statusOn);
    const consult = vi.spyOn(aiApi, "consultNote").mockResolvedValue({ draft: consultDraft, model: "m", isDraft: true });
    const onAccept = vi.fn();
    renderWithApp(<ConsultNoteDraftPanel patientId="p1" onAccept={onAccept} />, { permissions: ["ai.use"] });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Consultation note"), "Fever 3 days, temp 101 F");
    await user.click(screen.getByRole("button", { name: /Suggest sections/ }));
    expect(await screen.findByText("AI draft: check every line")).toBeInTheDocument();
    expect(consult).toHaveBeenCalledWith("Fever 3 days, temp 101 F", "p1");
    expect(onAccept).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText("Diagnosis"));
    await user.type(screen.getByLabelText("Diagnosis"), "Dengue suspected");
    await user.click(screen.getByRole("button", { name: "Use this draft" }));
    expect(onAccept).toHaveBeenCalledWith({ ...consultDraft, diagnosis: "Dengue suspected" });
  });
});
