import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { accountsApi } from "../api/accounts-api";
import { ledger, voucher } from "../test-fixtures";
import { VoucherForm } from "./voucher-form";
import { ReverseVoucherDialog } from "./vouchers-page";

const ledgers = [ledger(), ledger({ id: "ledger-rent", code: "RENT", name: "Rent", systemKey: null, cashOrBank: false, nature: "EXPENSE", groupName: "Indirect expenses" })];

describe("VoucherForm", () => {
  it("posts a balanced voucher in paise", async () => {
    const create = vi.spyOn(accountsApi, "createVoucher").mockResolvedValue(voucher());
    const onPosted = vi.fn();
    renderWithApp(<VoucherForm ledgers={ledgers} today="2026-12-06" onPosted={onPosted} />, { permissions: ["accounts.vouchers.manage"] });
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(/^Type/), "PAYMENT");
    await user.type(screen.getByLabelText(/Narration/), "December rent");
    await user.selectOptions(screen.getByLabelText("Line 1 ledger"), "ledger-rent");
    await user.type(screen.getByLabelText(/Line 1 debit/), "1500");
    await user.selectOptions(screen.getByLabelText("Line 2 ledger"), "ledger-cash");
    await user.type(screen.getByLabelText(/Line 2 credit/), "1500");
    await user.click(screen.getByRole("button", { name: "Post voucher" }));
    await vi.waitFor(() => expect(onPosted).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      {
        type: "PAYMENT",
        voucherDate: "2026-12-06",
        narration: "December rent",
        lines: [
          { ledgerId: "ledger-rent", debitMinor: 150000, creditMinor: 0, note: null },
          { ledgerId: "ledger-cash", debitMinor: 0, creditMinor: 150000, note: null },
        ],
      },
      expect.any(String),
    );
  });

  it("does not send an unbalanced voucher", async () => {
    const create = vi.spyOn(accountsApi, "createVoucher");
    renderWithApp(<VoucherForm ledgers={ledgers} today="2026-12-06" onPosted={vi.fn()} />, { permissions: ["accounts.vouchers.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Narration/), "Rent");
    await user.selectOptions(screen.getByLabelText("Line 1 ledger"), "ledger-rent");
    await user.type(screen.getByLabelText(/Line 1 debit/), "1500");
    await user.selectOptions(screen.getByLabelText("Line 2 ledger"), "ledger-cash");
    await user.type(screen.getByLabelText(/Line 2 credit/), "1000");
    await user.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(await screen.findByText("Total debits must equal total credits")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("ReverseVoucherDialog", () => {
  it("reverses with the version and reason", async () => {
    const reverse = vi.spyOn(accountsApi, "reverseVoucher").mockResolvedValue(voucher({ id: "voucher-2", voucherNumber: "JV-2026-000002", source: "REVERSAL" }));
    const onClose = vi.fn();
    renderWithApp(<ReverseVoucherDialog voucher={voucher()} onClose={onClose} />, { permissions: ["accounts.vouchers.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Reason/), "Wrong ledger");
    await user.click(screen.getByRole("button", { name: "Reverse voucher" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(reverse).toHaveBeenCalledWith("voucher-1", 1, "Wrong ledger");
  });
});
