import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { ambulanceApi } from "../api/ambulance-api";
import { trip } from "../test-fixtures";
import { AmbulanceTripDetailPage } from "./trip-detail-page";

const onRoad = trip({
  status: "PATIENT_PICKED",
  vehicle: { id: "veh-1", registrationNo: "KA01AB1234", vehicleType: "ALS" },
  driver: { id: "crew-1", fullName: "Raju", phone: "9876543210" },
  dispatchedAt: "2026-12-06T04:35:00Z",
  pickedAt: "2026-12-06T04:50:00Z",
  odometerStartKm: 1000,
});

function setup(t = trip(), permissions = ["ambulance.read", "ambulance.manage"]) {
  vi.spyOn(ambulanceApi, "getTrip").mockResolvedValue(t);
  renderWithApp(<AmbulanceTripDetailPage tripId="trip-1" />, { permissions });
  return userEvent.setup();
}

describe("AmbulanceTripDetailPage", () => {
  it("completes a trip with the end odometer and the version it loaded, naming the charge", async () => {
    const user = setup(onRoad);
    const complete = vi.spyOn(ambulanceApi, "complete").mockResolvedValue({ ...onRoad, status: "COMPLETED", version: 4 });
    await user.click(await screen.findByRole("button", { name: "Complete trip" }));
    expect(screen.getByText(/goes to Asha Rao's bill/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Odometer at end/), "1012");
    await user.click(screen.getAllByRole("button", { name: "Complete trip" }).at(-1)!);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledWith("trip-1", 3, 1012));
  });

  it("shows why completion was refused", async () => {
    const user = setup(onRoad);
    vi.spyOn(ambulanceApi, "complete").mockRejectedValue(new ApiError(422, { code: "INVALID_ODOMETER", message: "The end reading is below the start reading (1000 km).", details: null }));
    await user.click(await screen.findByRole("button", { name: "Complete trip" }));
    await user.type(screen.getByLabelText(/Odometer at end/), "900");
    await user.click(screen.getAllByRole("button", { name: "Complete trip" }).at(-1)!);
    expect(await screen.findByText("The end reading is below the start reading (1000 km).")).toBeInTheDocument();
  });

  it("cancels with a reason", async () => {
    const user = setup();
    const cancel = vi.spyOn(ambulanceApi, "cancel").mockResolvedValue(trip({ status: "CANCELLED" }));
    await user.click(await screen.findByRole("button", { name: "Cancel trip" }));
    await user.type(screen.getByLabelText(/Reason/), "Went by taxi");
    await user.click(screen.getAllByRole("button", { name: "Cancel trip" }).at(-1)!);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledWith("trip-1", 3, "Went by taxi"));
  });

  it("hides the actions without ambulance.manage", async () => {
    setup(onRoad, ["ambulance.read"]);
    expect(await screen.findByText("KA01AB1234 (Advanced life support)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete trip" })).not.toBeInTheDocument();
  });
});
