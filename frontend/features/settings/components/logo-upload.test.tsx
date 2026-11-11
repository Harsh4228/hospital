import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { settingsApi } from "../api/settings-api";
import type { Hospital } from "../types";
import { LogoUpload } from "./logo-upload";

const hospital: Hospital = {
  id: "h1",
  version: 3,
  name: "City Hospital",
  legalName: null,
  logoUrl: null,
  addressLine1: "1 MG Road",
  addressLine2: null,
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
  country: "IN",
  phone: "9876543210",
  email: null,
  website: null,
  taxNumber: null,
  registrationNumber: null,
  hfrId: null,
  timezone: "Asia/Kolkata",
  currency: "INR",
  sessionIdleMinutes: 15,
  branch: null,
  updatedAt: "2026-11-01T04:00:00Z",
};

beforeAll(() => {
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

function setup(h = hospital, canEdit = true) {
  renderWithApp(<LogoUpload hospital={h} canEdit={canEdit} />, { permissions: ["settings.hospital.update"] });
  return userEvent.setup({ applyAccept: false });
}

const png = (bytes = 2048) => new File([new Uint8Array(bytes)], "logo.png", { type: "image/png" });

describe("LogoUpload", () => {
  it("previews the chosen PNG and uploads it", async () => {
    const user = setup();
    const upload = vi.spyOn(settingsApi, "uploadLogo").mockResolvedValue({ ...hospital, logoUrl: "/api/v1/public/hospital/logo/x.png", version: 4 });
    expect(screen.getByText("No logo yet")).toBeInTheDocument();
    const file = png();
    await user.upload(screen.getByLabelText("Logo image"), file);
    expect(screen.getByRole("img", { name: "Preview of the new logo" })).toHaveAttribute("src", "blob:preview");
    await user.click(screen.getByRole("button", { name: "Upload logo" }));
    await vi.waitFor(() => expect(upload).toHaveBeenCalledWith(file, expect.any(String)));
  });

  it("refuses a file that is not PNG or JPEG, in words", async () => {
    const user = setup();
    const upload = vi.spyOn(settingsApi, "uploadLogo");
    await user.upload(screen.getByLabelText("Logo image"), new File(["%PDF-1.7"], "logo.pdf", { type: "application/pdf" }));
    expect(screen.getByText("Choose a PNG or JPEG image.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload logo" })).toBeDisabled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("refuses a logo over 1 MB", async () => {
    const user = setup();
    await user.upload(screen.getByLabelText("Logo image"), png(1024 * 1024 + 1));
    expect(screen.getByText(/Choose an image of 1 MB or less/)).toBeInTheDocument();
  });

  it("shows the API's reason when the upload is refused", async () => {
    const user = setup();
    vi.spyOn(settingsApi, "uploadLogo").mockRejectedValueOnce(
      new ApiError(422, { code: "UNSUPPORTED_FILE_TYPE", message: "Upload the logo as a PNG or JPEG image.", details: null }),
    );
    await user.upload(screen.getByLabelText("Logo image"), png());
    await user.click(screen.getByRole("button", { name: "Upload logo" }));
    expect(await screen.findByText("Upload the logo as a PNG or JPEG image.")).toBeInTheDocument();
  });

  it("shows the current logo and lets it be removed", async () => {
    const user = setup({ ...hospital, logoUrl: "/api/v1/public/hospital/logo/x.png" });
    const remove = vi.spyOn(settingsApi, "removeLogo").mockResolvedValue(hospital);
    expect(screen.getByRole("img", { name: "City Hospital logo" })).toHaveAttribute("src", "/api/v1/public/hospital/logo/x.png");
    await user.click(screen.getByRole("button", { name: "Remove logo" }));
    await vi.waitFor(() => expect(remove).toHaveBeenCalled());
  });

  it("is view only without permission", () => {
    setup(hospital, false);
    expect(screen.queryByLabelText("Logo image")).not.toBeInTheDocument();
  });
});
