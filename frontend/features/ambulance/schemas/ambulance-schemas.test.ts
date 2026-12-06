import { describe, expect, it } from "vitest";
import { completeSchema, dispatchSchema, tripSchema, tripToBody, vehicleSchema } from "./ambulance-schemas";

const trip = { tripType: "EMERGENCY_PICKUP", callerName: "Ravi", callerPhone: "+91 98765-43210", pickupAddress: "12 MG Road", dropTo: "HOSPITAL", dropAddress: "", patientName: "", charge: "1500.50", note: "" } as const;

describe("ambulance schemas", () => {
  it("sends the charge in paise and drops to the hospital", () => {
    const body = tripToBody(tripSchema.parse(trip), "p1");
    expect(body).toMatchObject({ callerPhone: "+919876543210", dropToHospital: true, dropAddress: null, patientId: "p1", patientName: null, chargeMinor: 150050 });
    expect(tripToBody(tripSchema.parse({ ...trip, charge: "" }), null).chargeMinor).toBeNull();
    expect(tripSchema.safeParse({ ...trip, charge: "15.555" }).success).toBe(false);
  });

  it("needs a drop address when not dropping at the hospital", () => {
    expect(tripSchema.safeParse({ ...trip, dropTo: "ADDRESS" }).success).toBe(false);
    const body = tripToBody(tripSchema.parse({ ...trip, dropTo: "ADDRESS", dropAddress: "City Care, Indiranagar", patientName: "Asha" }), null);
    expect(body).toMatchObject({ dropToHospital: false, dropAddress: "City Care, Indiranagar", patientName: "Asha" });
  });

  it("parses dispatch and odometer readings", () => {
    expect(dispatchSchema.parse({ vehicleId: "v", driverId: "d", attendantId: "", odometerStartKm: "" })).toEqual({ vehicleId: "v", driverId: "d", attendantId: null, odometerStartKm: null });
    expect(dispatchSchema.safeParse({ vehicleId: "", driverId: "d", attendantId: "", odometerStartKm: "" }).success).toBe(false);
    expect(completeSchema.parse({ odometerEndKm: "1012" }).odometerEndKm).toBe(1012);
    expect(completeSchema.safeParse({ odometerEndKm: "abc" }).success).toBe(false);
  });

  it("normalises a registration number", () => {
    expect(vehicleSchema.parse({ registrationNo: "ka 01 ab-1234", vehicleType: "ALS", fitnessExpiresOn: "", insuranceExpiresOn: "2027-01-31", note: "" })).toEqual({
      registrationNo: "KA01AB1234",
      vehicleType: "ALS",
      fitnessExpiresOn: null,
      insuranceExpiresOn: "2027-01-31",
      note: null,
    });
  });
});
