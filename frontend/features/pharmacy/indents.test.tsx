import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { pharmacyApi } from "./api/pharmacy-api";
import { IndentDetailPage } from "./components/indent-detail-page";
import { IndentReturnPage } from "./components/indent-return-page";
import { IndentsPage } from "./components/indents-page";
import { NewIndentPage } from "./components/new-indent-page";
import { mockIndentAdmission, mockIndentDetail, mockIndentMedicines, mockSaleDetail } from "./test-fixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const nurse = ["pharmacy.indents.read", "pharmacy.indents.create"];
const pharmacist = ["pharmacy.read", "pharmacy.dispense", "pharmacy.returns.create", "pharmacy.indents.read"];
const page = <T,>(data: T[]) => ({ data, meta: { page: 1, pageSize: 25, total: data.length } });

describe("IndentsPage", () => {
  it("lists what is waiting, with the ward, bed and status in words", async () => {
    const list = vi.spyOn(pharmacyApi, "listIndents").mockResolvedValue(page([mockIndentDetail]));
    renderWithApp(<IndentsPage />, { permissions: pharmacist });
    expect(await screen.findByText("PH-IND-26-27-00001")).toBeInTheDocument();
    expect(screen.getByText("GW-04")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Waiting")).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: "REQUESTED" }));
  });
});

describe("NewIndentPage", () => {
  function setup() {
    vi.spyOn(pharmacyApi, "getIndentAdmission").mockResolvedValue(mockIndentAdmission);
    vi.spyOn(pharmacyApi, "listIndentMedicines").mockResolvedValue(page(mockIndentMedicines));
    const create = vi.spyOn(pharmacyApi, "createIndent").mockResolvedValue(mockIndentDetail);
    renderWithApp(<NewIndentPage admissionId="adm-1" />, { permissions: nurse });
    return { create, user: userEvent.setup() };
  }

  it("asks to start from the admission when none is given", () => {
    renderWithApp(<NewIndentPage />, { permissions: nurse });
    expect(screen.getByText("Start from the patient's admission")).toBeInTheDocument();
  });

  it("shows the patient's allergies and sends the medicines for the admission", async () => {
    const { create, user } = setup();
    expect(await screen.findByText("Allergy: Penicillin")).toBeInTheDocument();
    await user.click(await screen.findByRole("combobox", { name: /Medicine/ }));
    await user.click(await screen.findByRole("option", { name: /Paracetamol 500mg/ }));
    await user.type(screen.getByLabelText(/^Quantity/), "10");
    await user.click(screen.getByRole("button", { name: "Send to pharmacy" }));
    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({ admissionId: "adm-1", note: null, lines: [{ medicineId: "med-1", quantity: 10, note: null }] }, expect.any(String)),
    );
    expect(push).toHaveBeenCalledWith("/pharmacy/indents/ind-1");
  });

  it("warns when a medicine matches the recorded allergy", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("combobox", { name: /Medicine/ }));
    await user.click(await screen.findByRole("option", { name: /Amoxicillin 250mg/ }));
    expect(screen.getByText(/Amoxicillin 250mg matches the recorded allergy to Penicillin/)).toBeInTheDocument();
  });

  it("needs a quantity before sending", async () => {
    const { create, user } = setup();
    await user.click(await screen.findByRole("combobox", { name: /Medicine/ }));
    await user.click(await screen.findByRole("option", { name: /Paracetamol 500mg/ }));
    await user.click(screen.getByRole("button", { name: "Send to pharmacy" }));
    expect(await screen.findByText("Enter a whole number")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("IndentDetailPage: dispensing", () => {
  const paracetamolOnly = { ...mockIndentDetail, lines: [mockIndentDetail.lines[0]] };

  it("starts each line at what is in date in stock, previews the bill, and sends the version", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue(paracetamolOnly);
    const dispense = vi.spyOn(pharmacyApi, "dispenseIndent").mockResolvedValue({ ...paracetamolOnly, status: "DISPENSED", version: 2 });
    renderWithApp(<IndentDetailPage indentId="ind-1" />, { permissions: pharmacist });
    const user = userEvent.setup();
    const form = within(await screen.findByRole("list", { name: "Medicines to give" }));
    expect(form.getByLabelText("Paracetamol 500mg")).toHaveValue("6");
    // 6 x ₹2.00 + 5% GST
    expect(screen.getByLabelText("Total")).toHaveTextContent("₹12.60");

    await user.click(screen.getByRole("button", { name: "Dispense medicines" }));
    await vi.waitFor(() => expect(dispense).toHaveBeenCalledWith("ind-1", { version: 1, note: null, allergyOverrideReason: null, items: [{ indentLineId: "il-1", quantity: 6 }] }));
  });

  it("refuses more than the ward asked for", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue(paracetamolOnly);
    const dispense = vi.spyOn(pharmacyApi, "dispenseIndent");
    renderWithApp(<IndentDetailPage indentId="ind-1" />, { permissions: pharmacist });
    const user = userEvent.setup();
    const qty = await screen.findByLabelText("Paracetamol 500mg");
    await user.clear(qty);
    await user.type(qty, "11");
    await user.click(screen.getByRole("button", { name: "Dispense medicines" }));
    expect(await screen.findByText("At most 10, as the ward asked")).toBeInTheDocument();
    expect(dispense).not.toHaveBeenCalled();
  });

  it("stops at the allergy until a reason is given", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue(mockIndentDetail);
    const dispense = vi.spyOn(pharmacyApi, "dispenseIndent").mockResolvedValue({ ...mockIndentDetail, status: "DISPENSED" });
    renderWithApp(<IndentDetailPage indentId="ind-1" />, { permissions: pharmacist });
    const user = userEvent.setup();
    expect(await screen.findByText("Allergy warning")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dispense medicines" }));
    expect(await screen.findByText("Give the reason to dispense anyway")).toBeInTheDocument();
    expect(dispense).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Reason to dispense anyway/), "Doctor confirmed");
    await user.click(screen.getByRole("button", { name: "Dispense medicines" }));
    await vi.waitFor(() => expect(dispense).toHaveBeenCalledWith("ind-1", expect.objectContaining({ allergyOverrideReason: "Doctor confirmed" })));
  });

  it("says in words when stock ran out meanwhile", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue(paracetamolOnly);
    vi.spyOn(pharmacyApi, "dispenseIndent").mockRejectedValue(new ApiError(422, { code: "INSUFFICIENT_STOCK", message: "Not enough Paracetamol 500mg in date: 2 left, 6 asked for.", details: null }));
    renderWithApp(<IndentDetailPage indentId="ind-1" />, { permissions: pharmacist });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Dispense medicines" }));
    expect(await screen.findByText("Not enough stock")).toBeInTheDocument();
    expect(screen.getByText(/2 left, 6 asked for/)).toBeInTheDocument();
  });
});

describe("IndentDetailPage: the ward", () => {
  it("withdraws an indent with a reason, and cannot dispense", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue(mockIndentDetail);
    const cancel = vi.spyOn(pharmacyApi, "cancelIndent").mockResolvedValue({ ...mockIndentDetail, status: "CANCELLED" });
    renderWithApp(<IndentDetailPage indentId="ind-1" />, { permissions: nurse });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Withdraw indent" }));
    expect(screen.queryByRole("button", { name: "Dispense medicines" })).not.toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Withdraw indent" }));
    expect(await within(dialog).findByText("Give the reason to withdraw it")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), "Medicine stopped");
    await user.click(within(dialog).getByRole("button", { name: "Withdraw indent" }));
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledWith("ind-1", { version: 1, reason: "Medicine stopped" }));
  });
});

describe("IndentReturnPage", () => {
  it("returns against the indent's sale and says the amount comes off the running bill", async () => {
    vi.spyOn(pharmacyApi, "getIndent").mockResolvedValue({ ...mockIndentDetail, status: "DISPENSED", saleId: "sale-1", saleNumber: "PHS-1" });
    vi.spyOn(pharmacyApi, "getSale").mockResolvedValue(mockSaleDetail);
    const create = vi.spyOn(pharmacyApi, "createReturn").mockResolvedValue({
      id: "ret-1",
      returnNumber: "PH-RET-1",
      saleId: "sale-1",
      patientId: "patient-1",
      totalMinor: 5250,
      reason: "Stopped",
      refundTo: "RUNNING_BILL",
      createdAt: "2026-11-12T10:00:00.000Z",
      lines: [],
    });
    renderWithApp(<IndentReturnPage indentId="ind-1" />, { permissions: pharmacist });
    const user = userEvent.setup();
    expect(await screen.findByText(/Taken off the patient's running bill/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Paracetamol 500mg"), "2");
    await user.type(screen.getByLabelText(/Reason for the return/), "Stopped");
    await user.click(screen.getByRole("button", { name: "Record return" }));
    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({ saleId: "sale-1", reason: "Stopped", items: [{ saleLineId: "sl-1", medicineId: "med-1", batchId: "batch-1", quantity: 2 }] }, expect.any(String)),
    );
    expect(push).toHaveBeenCalledWith("/pharmacy/indents/ind-1");
  });
});
