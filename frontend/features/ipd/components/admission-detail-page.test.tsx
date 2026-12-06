import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { ipdApi } from "../api/ipd-api";
import { admission } from "../test-fixtures";
import type { IpdMedicationOrderDetail, IpdNoteDetail } from "../types";
import { AdmissionDetailPage } from "./admission-detail-page";

vi.mock("@/features/patients", () => ({ PatientHeader: () => null }));
vi.mock("@/features/beds", () => ({
  BED_TYPE_LABELS: { GENERAL: "General" },
  bedSuits: () => true,
  useBeds: () => ({
    isPending: false,
    data: {
      data: [
        { id: "bed-7", code: "G-07", wardName: "General", bedType: "GENERAL", wardGender: null },
        { id: "bed-9", code: "G-09", wardName: "General", bedType: "GENERAL", wardGender: null },
      ],
    },
  }),
}));

const note: IpdNoteDetail = {
  id: "note-1",
  admissionId: "adm-1",
  kind: "ROUND",
  note: "Fever settling",
  authorId: "doc-1",
  authorName: "Dr. Rao",
  isEnteredInError: false,
  errorReason: null,
  createdAt: "2026-11-02T05:00:00.000Z",
};

const order = {
  id: "ord-1",
  admissionId: "adm-1",
  medicine: "Amoxicillin",
  dose: "500 mg",
  route: "Oral",
  frequency: "TDS",
  instructions: null,
  startDate: "2026-11-01",
  stopDate: null,
  isStopped: false,
  stopReason: null,
  doses: [],
} as unknown as IpdMedicationOrderDetail;

function setup(permissions: string[]) {
  vi.spyOn(ipdApi, "getAdmission").mockResolvedValue({ data: admission() });
  vi.spyOn(ipdApi, "listNotes").mockResolvedValue({ data: [note] });
  vi.spyOn(ipdApi, "listMedications").mockResolvedValue({ data: [order] });
  renderWithApp(<AdmissionDetailPage id="adm-1" />, { permissions: ["ipd.read", ...permissions] });
  return userEvent.setup();
}

describe("AdmissionDetailPage", () => {
  it("asks why a note is wrong before marking it entered in error", async () => {
    const user = setup(["ipd.notes.write"]);
    const mark = vi.spyOn(ipdApi, "markNoteError").mockResolvedValue({ data: { ...note, isEnteredInError: true, errorReason: "Wrong patient" } });

    await user.click(await screen.findByRole("button", { name: "Mark entered in error" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark this note entered in error?" });
    await user.click(screen.getAllByRole("button", { name: "Mark entered in error" }).at(-1)!);
    expect(await screen.findByText("Give the reason")).toBeInTheDocument();
    expect(mark).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Why is the note wrong/), "Wrong patient");
    await user.click(screen.getAllByRole("button", { name: "Mark entered in error" }).at(-1)!);

    expect(mark).toHaveBeenCalledWith("adm-1", "note-1", { reason: "Wrong patient" }, expect.any(String));
    expect(dialog).not.toBeInTheDocument();
  });

  it("asks why a medicine is stopped before stopping it", async () => {
    const user = setup(["ipd.medications.order"]);
    const stop = vi.spyOn(ipdApi, "stopMedicationOrder").mockResolvedValue({ data: { ...order, isStopped: true, stopReason: "Rash" } });

    await user.click(await screen.findByRole("tab", { name: "Medicines" }));
    await user.click(await screen.findByRole("button", { name: "Stop medicine" }));
    expect(await screen.findByRole("dialog", { name: "Stop Amoxicillin?" })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Why is it stopped/), "Rash");
    await user.click(screen.getAllByRole("button", { name: "Stop medicine" }).at(-1)!);

    expect(stop).toHaveBeenCalledWith("adm-1", "ord-1", { reason: "Rash" }, expect.any(String));
  });

  it("makes the desk choose the new bed instead of moving to the first free one", async () => {
    const user = setup(["ipd.transfer"]);
    const transfer = vi.spyOn(ipdApi, "transferBed").mockResolvedValue({ data: admission() });

    await user.click(await screen.findByRole("button", { name: "Move to another bed" }));
    expect(screen.getByLabelText(/New bed/)).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Move patient" }));
    expect(transfer).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/New bed/), "bed-9");
    await user.type(screen.getByLabelText(/Reason for the move/), " Needs isolation ");
    await user.click(screen.getByRole("button", { name: "Move patient" }));
    expect(transfer).toHaveBeenCalledWith("adm-1", { toBedId: "bed-9", notes: "Needs isolation" }, expect.any(String));
  });

  it("links to a ward indent for this admission only with the indent permission", async () => {
    setup(["pharmacy.indents.create"]);
    const link = await screen.findByRole("link", { name: "Order medicines" });
    expect(link).toHaveAttribute("href", "/pharmacy/indents/new?admissionId=adm-1");
  });

  it("hides the indent link without the permission", async () => {
    setup([]);
    await screen.findByText(/Admission/);
    expect(screen.queryByRole("link", { name: "Order medicines" })).not.toBeInTheDocument();
  });
});
