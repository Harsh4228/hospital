import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { mortuaryApi } from "../api/mortuary-api";
import { mortuaryCase } from "../test-fixtures";
import { ReleaseDialog } from "./case-dialogs";

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Received by/), "Ravi Rao");
  await user.type(screen.getByLabelText(/^Relation/), "Son");
  await user.selectOptions(screen.getByLabelText(/ID proof/), "PAN");
  await user.type(screen.getByLabelText(/ID number/), "abcde1234f");
  await user.type(screen.getByLabelText(/^Phone/), "9876543210");
  await user.type(screen.getByLabelText(/Witness/), "Meena");
  await user.type(screen.getByLabelText(/Released at/), "2026-12-02T09:00");
}

describe("ReleaseDialog", () => {
  it("releases the body with the version it loaded", async () => {
    const release = vi.spyOn(mortuaryApi, "release").mockResolvedValue(mortuaryCase({ status: "RELEASED" }));
    const onClose = vi.fn();
    renderWithApp(<ReleaseDialog mortuaryCase={mortuaryCase()} onClose={onClose} />, { permissions: ["mortuary.release"] });
    const user = userEvent.setup();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Release body" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(release).toHaveBeenCalledWith("case-1", 3, expect.objectContaining({ receiverIdNumber: "ABCDE1234F", receiverIdType: "PAN", policeNocReference: null }));
  });

  it("asks for the police NOC for a medico-legal body before sending", async () => {
    const release = vi.spyOn(mortuaryApi, "release");
    renderWithApp(<ReleaseDialog mortuaryCase={mortuaryCase({ isMlc: true })} onClose={vi.fn()} />, { permissions: ["mortuary.release"] });
    const user = userEvent.setup();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Release body" }));
    expect(await screen.findByText(/needs the police NOC/)).toBeInTheDocument();
    expect(release).not.toHaveBeenCalled();
  });
});
