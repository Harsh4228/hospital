import { screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { patientsApi } from "../api/patients-api";
import { TimelineTab, type TimelineSourceProps } from "./timeline-tab";

// What another feature (OPD) would report for this patient.
function VisitSource({ onEvents }: TimelineSourceProps) {
  useEffect(() => {
    onEvents([{ type: "visit", at: "2026-11-22T10:00:00Z", title: "OPD visit with Dr. Rao", detail: null, by: null, href: "/opd/visits/v-1" }]);
  }, [onEvents]);
  return null;
}

describe("TimelineTab", () => {
  it("merges other features' events with the patient record, newest first, with links", async () => {
    vi.spyOn(patientsApi, "timeline").mockResolvedValue([
      { type: "registered", at: "2026-11-22T09:00:00Z", title: "Registered as MRN-1", detail: null, by: "Front desk" },
      { type: "vitals", at: "2026-11-22T11:00:00Z", title: "Vitals recorded", detail: null, by: null },
    ]);
    renderWithApp(<TimelineTab patientId="p-1" sources={[VisitSource]} />, { permissions: ["patients.read"] });

    const visit = await screen.findByRole("link", { name: "OPD visit with Dr. Rao" });
    expect(visit).toHaveAttribute("href", "/opd/visits/v-1");
    const titles = screen.getAllByRole("listitem").map((li) => li.querySelector(".font-semibold")?.textContent);
    expect(titles).toEqual(["Vitals recorded", "OPD visit with Dr. Rao", "Registered as MRN-1"]);
  });
});
