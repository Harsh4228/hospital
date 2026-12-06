import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { crmApi } from "../api/crm-api";
import { lead } from "../test-fixtures";
import { NewLeadDialog } from "./leads-page";

vi.mock("@/features/settings", () => ({ useActiveDepartments: () => ({ data: { data: [] } }) }));

const page = <T,>(data: T[]) => ({ data, meta: { page: 1, pageSize: 20, total: data.length } });

describe("NewLeadDialog", () => {
  it("finds the referral source by searching the server and sends its id", async () => {
    vi.spyOn(crmApi, "assignees").mockResolvedValue([]);
    vi.spyOn(crmApi, "listCampaigns").mockResolvedValue(page([]));
    const listSources = vi.spyOn(crmApi, "listReferralSources").mockImplementation(async (q) =>
      page(
        q.search === "Mehta"
          ? [{ id: "src-9", name: "Dr Mehta", kind: "DOCTOR", phone: null, organisation: "Mehta Clinic", isActive: true, createdAt: "2026-12-01T00:00:00Z", version: 1 }]
          : [],
      ),
    );
    const create = vi.spyOn(crmApi, "createLead").mockResolvedValue(lead());
    renderWithApp(<NewLeadDialog onClose={() => {}} />, { permissions: ["crm.manage"] });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Caller name/), "Ravi Kumar");
    await user.type(screen.getByLabelText(/Phone/), "98765 43210");
    await user.selectOptions(screen.getByLabelText(/Source/), "REFERRAL");
    await user.type(screen.getByRole("combobox", { name: "Referred by" }), "Mehta");
    await vi.waitFor(() => expect(listSources).toHaveBeenCalledWith(expect.objectContaining({ search: "Mehta", activeOnly: "true" })));
    await user.click(await screen.findByRole("option", { name: /Dr Mehta/ }));
    await user.click(screen.getByRole("button", { name: "Log enquiry" }));

    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({ phone: "9876543210", source: "REFERRAL", referralSourceId: "src-9", campaignId: null });
  });
});
