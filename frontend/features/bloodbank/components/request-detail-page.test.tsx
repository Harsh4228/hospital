import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { bloodbankApi } from "../api/bloodbank-api";
import { bloodRequest, unit } from "../test-fixtures";
import { BloodRequestDetailPage } from "./request-detail-page";

vi.mock("@/features/patients", () => ({ PatientHeader: () => null }));

const ALL = ["bloodbank.read", "bloodbank.crossmatch", "bloodbank.issue", "bloodbank.requests.create"];
const page = { data: [unit()], meta: { page: 1, pageSize: 10, total: 1 } };
const crossmatched = bloodRequest({
  crossmatches: [{ id: "xm-1", unitId: "unit-1", bagNumber: "BAG-2026-000001", bloodGroup: "O_NEG", result: "COMPATIBLE", testedBy: { id: "u1", name: "Meena Tech" }, testedAt: "2026-12-06T05:00:00Z", note: null }],
});

function setup(request = bloodRequest(), permissions = ALL) {
  vi.spyOn(bloodbankApi, "getRequest").mockResolvedValue(request);
  const listUnits = vi.spyOn(bloodbankApi, "listUnits").mockResolvedValue(page);
  renderWithApp(<BloodRequestDetailPage requestId="req-1" />, { permissions });
  return { user: userEvent.setup(), listUnits };
}

describe("BloodRequestDetailPage", () => {
  it("lists suitable bags for the request and records a cross-match", async () => {
    const { user, listUnits } = setup();
    const crossmatch = vi.spyOn(bloodbankApi, "crossmatch").mockResolvedValue(crossmatched);
    const row = (await screen.findByText("BAG-2026-000001")).closest("tr")!;
    expect(listUnits).toHaveBeenCalledWith(expect.objectContaining({ forRequest: "req-1" }));
    expect(within(row).getByText("Not tested")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Issue" })).not.toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Cross-match" }));
    await user.selectOptions(screen.getByLabelText(/Result/), "COMPATIBLE");
    await user.click(screen.getByRole("button", { name: "Record result" }));
    await vi.waitFor(() => expect(crossmatch).toHaveBeenCalledWith("req-1", { unitId: "unit-1", result: "COMPATIBLE", note: null }, expect.any(String)));
  });

  it("issues a compatible bag with the version it loaded", async () => {
    const { user } = setup(crossmatched);
    const issue = vi.spyOn(bloodbankApi, "issue").mockResolvedValue({ ...crossmatched, unitsIssued: 1, version: 4 });
    const row = (await screen.findByText("BAG-2026-000001")).closest("tr")!;
    expect(within(row).getByText("Compatible")).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Issue" }));
    await user.click(screen.getByRole("button", { name: "Issue bag" }));
    await vi.waitFor(() => expect(issue).toHaveBeenCalledWith("req-1", 3, "unit-1"));
  });

  it("shows why an issue was refused", async () => {
    const { user } = setup(crossmatched);
    vi.spyOn(bloodbankApi, "issue").mockRejectedValue(new ApiError(422, { code: "UNIT_NOT_AVAILABLE", message: "Bag BAG-2026-000001 was just issued by someone else.", details: null }));
    const row = (await screen.findByText("BAG-2026-000001")).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Issue" }));
    await user.click(screen.getByRole("button", { name: "Issue bag" }));
    expect(await screen.findByText("Bag BAG-2026-000001 was just issued by someone else.")).toBeInTheDocument();
  });

  it("hides cross-match and issue without the permissions", async () => {
    setup(crossmatched, ["bloodbank.read"]);
    const row = (await screen.findByText("BAG-2026-000001")).closest("tr")!;
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  });

  it("records a transfusion reaction to an issued bag", async () => {
    const issued = bloodRequest({ unitsIssued: 1, issuedUnits: [{ id: "unit-1", bagNumber: "BAG-2026-000001", bloodGroup: "O_NEG", component: "PRBC", issuedAt: "2026-12-06T05:10:00Z", issuedByName: "Meena Tech" }] });
    const { user } = setup(issued);
    const record = vi.spyOn(bloodbankApi, "recordReaction").mockResolvedValue(issued);
    await user.click(await screen.findByRole("button", { name: "Record reaction" }));
    await user.type(screen.getByLabelText(/^Reaction/), "Fever and chills");
    await user.type(screen.getByLabelText(/When/), "2026-12-06T11:00");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record reaction" }));
    await vi.waitFor(() =>
      expect(record).toHaveBeenCalledWith("req-1", expect.objectContaining({ unitId: "unit-1", reaction: "Fever and chills", severity: "MILD", occurredAt: new Date("2026-12-06T11:00").toISOString() }), expect.any(String)),
    );
  });
});
