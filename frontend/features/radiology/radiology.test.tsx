import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { radiologyApi } from "./api/radiology-api";
import { RadiologyOrderPage } from "./components/order-detail-page";
import { addendumSchema, localToIso, reportSchema } from "./schemas/radiology-schemas";
import { draftReport, radiologyOrder } from "./test-fixtures";

// The patient banner is another feature's; it is tested there.
vi.mock("@/features/patients", () => ({ PatientHeader: () => <div>Patient banner</div> }));

const RADIOLOGIST = ["radiology.read", "radiology.reports.write", "radiology.reports.verify"];

beforeEach(() => vi.restoreAllMocks());

describe("radiology schemas", () => {
  it("needs findings and an impression", () => {
    const issues = reportSchema.safeParse({ findings: " ", impression: "" }).error?.issues.map((i) => i.message);
    expect(issues).toEqual(["Write the findings", "Write the impression"]);
  });

  it("sends an empty addendum reason as null", () => {
    expect(addendumSchema.parse({ text: "Small effusion missed.", reason: " " })).toEqual({ text: "Small effusion missed.", reason: null });
  });

  it("turns the hospital's wall-clock time into UTC", () => {
    expect(localToIso("2026-12-06T09:30", "Asia/Kolkata")).toBe("2026-12-06T04:00:00.000Z");
  });
});

describe("RadiologyOrderPage", () => {
  it("saves a draft report with the version it loaded", async () => {
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(radiologyOrder());
    const save = vi.spyOn(radiologyApi, "saveReport").mockResolvedValue(radiologyOrder({ status: "REPORTED", report: draftReport, version: 4 }));
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: RADIOLOGIST });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Findings/), "Lungs clear.");
    await user.type(screen.getByLabelText(/Impression/), "Normal chest radiograph.");
    await user.click(screen.getByRole("button", { name: "Save draft report" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith("rad-1", { version: 3, findings: "Lungs clear.", impression: "Normal chest radiograph." }));
    expect(screen.getByRole("link", { name: /Open images/ })).toHaveAttribute("href", "https://pacs.example/viewer?accession=RAD-2026-000001");
  });

  it("does not save an empty report", async () => {
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(radiologyOrder());
    const save = vi.spyOn(radiologyApi, "saveReport");
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: RADIOLOGIST });
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save draft report" }));
    expect(await screen.findByText("Write the findings")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("verifies and releases a draft after confirming", async () => {
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(radiologyOrder({ status: "REPORTED", report: draftReport }));
    const verify = vi.spyOn(radiologyApi, "verify").mockResolvedValue(radiologyOrder({ status: "VERIFIED", report: { ...draftReport, status: "FINAL" }, version: 4 }));
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: RADIOLOGIST });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Verify and release/ }));
    await user.click(screen.getByRole("button", { name: "Release report" }));
    await vi.waitFor(() => expect(verify).toHaveBeenCalledWith("rad-1", { version: 3 }));
  });

  it("shows a released report read-only and corrects it with an addendum", async () => {
    const released = radiologyOrder({ status: "VERIFIED", report: { ...draftReport, status: "FINAL", verifiedBy: { id: "rad-2", name: "Dr Rao" }, verifiedAt: "2026-12-06T06:00:00.000Z" } });
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(released);
    const add = vi.spyOn(radiologyApi, "addAddendum").mockResolvedValue({ ...released, version: 4 });
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: RADIOLOGIST });
    expect(await screen.findByText("Normal chest radiograph.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft report" })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: /^Addendum/ }), "Small left effusion.");
    await user.click(screen.getByRole("button", { name: "Add addendum" }));
    await vi.waitFor(() => expect(add).toHaveBeenCalledWith("rad-1", { version: 3, text: "Small left effusion.", reason: null }));
  });

  it("gives a ward nurse no report or worklist buttons", async () => {
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(radiologyOrder({ status: "SCHEDULED", viewerUrl: null }));
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: ["radiology.read"] });
    expect(await screen.findByText("X-ray chest PA view")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark performed/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancel order/ })).not.toBeInTheDocument();
  });

  it("marks a scheduled study performed", async () => {
    vi.spyOn(radiologyApi, "getOrder").mockResolvedValue(radiologyOrder({ status: "SCHEDULED", viewerUrl: null }));
    const perform = vi.spyOn(radiologyApi, "perform").mockResolvedValue(radiologyOrder({ version: 4 }));
    renderWithApp(<RadiologyOrderPage orderId="rad-1" />, { permissions: ["radiology.read", "radiology.orders.create"] });
    await userEvent.setup().click(await screen.findByRole("button", { name: /Mark performed/ }));
    await vi.waitFor(() => expect(perform).toHaveBeenCalledWith("rad-1", { version: 3, note: null }));
  });
});
