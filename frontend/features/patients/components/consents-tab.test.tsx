import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { patientsApi } from "../api/patients-api";
import { consentSchema } from "../schemas/consent-schemas";
import type { Consent } from "../types";
import { ConsentsTab } from "./consents-tab";

const given: Consent = {
  id: "consent-1",
  type: "PROCEDURE",
  details: "Appendectomy",
  givenBy: "GUARDIAN",
  signerName: "Ravi Rao",
  signerRelation: "Husband",
  witnessName: "Nurse Joy",
  language: "Hindi",
  hasSignature: true,
  document: null,
  status: "GIVEN",
  givenAt: "2026-10-30T04:11:00Z",
  recordedBy: { id: "user-1", name: "Nurse Joy" },
  withdrawnAt: null,
  withdrawnReason: null,
  withdrawnBy: null,
  version: 1,
};

const form = { type: "PROCEDURE", details: "", givenBy: "GUARDIAN", signerName: "Ravi Rao", signerRelation: "", witnessName: "", language: "", signaturePng: null, documentId: "" } as const;

describe("consentSchema", () => {
  it("needs details for a procedure, a relation for a guardian, and a signature or form", () => {
    const issues = Object.fromEntries((consentSchema.safeParse(form).error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
    expect(issues).toEqual({
      details: "Say what the consent is for",
      signerRelation: "Say how the guardian is related",
      signaturePng: "Have them sign, or choose the scanned form",
    });
    expect(consentSchema.parse({ ...form, details: "Appendectomy", signerRelation: "Husband", documentId: "doc-1" })).toMatchObject({ documentId: "doc-1", signaturePng: null, witnessName: null });
  });
});

describe("ConsentsTab", () => {
  it("lists consents with who signed and how, and records a withdrawal with a reason", async () => {
    vi.spyOn(patientsApi, "listConsents").mockResolvedValue([given]);
    const withdraw = vi.spyOn(patientsApi, "withdrawConsent").mockResolvedValue({ ...given, status: "WITHDRAWN" });
    renderWithApp(<ConsentsTab patientId="patient-1" patientName="Asha Rao" />, { permissions: ["patients.read", "patients.consents.record"] });
    const row = await screen.findByRole("row", { name: /Appendectomy/ });
    expect(within(row).getByText("Ravi Rao (Husband)")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "View signature" })).toHaveAttribute("href", "/api/v1/patients/patient-1/consents/consent-1/signature");

    const user = userEvent.setup();
    await user.click(within(row).getByRole("button", { name: "Withdraw" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Reason/), "Wants a second opinion");
    await user.click(within(dialog).getByRole("button", { name: "Record withdrawal" }));
    await vi.waitFor(() => expect(withdraw).toHaveBeenCalledWith("patient-1", "consent-1", { reason: "Wants a second opinion", version: 1 }, expect.any(String)));
  });

  it("does not say no forms were uploaded while the documents are still loading", async () => {
    vi.spyOn(patientsApi, "listConsents").mockResolvedValue([]);
    vi.spyOn(patientsApi, "listDocuments").mockReturnValue(new Promise(() => {}));
    renderWithApp(<ConsentsTab patientId="patient-1" patientName="Asha Rao" />, { permissions: ["patients.read", "patients.consents.record"] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Record consent/ }));
    const select = within(screen.getByRole("dialog")).getByLabelText(/signed paper form/);
    expect(select).toBeDisabled();
    expect(within(select).getByRole("option", { name: "Checking uploaded forms…" })).toBeInTheDocument();
  });

  it("shows no actions without the permission", async () => {
    vi.spyOn(patientsApi, "listConsents").mockResolvedValue([given]);
    renderWithApp(<ConsentsTab patientId="patient-1" patientName="Asha Rao" />, { permissions: ["patients.read"] });
    await screen.findByRole("row", { name: /Appendectomy/ });
    expect(screen.queryByRole("button", { name: /Record consent|Withdraw/ })).not.toBeInTheDocument();
  });
});
