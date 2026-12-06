import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { SessionContext, type SessionInfo } from "@/shared/lib/session-context";
import { patientsApi } from "@/features/patients";
import { labApi } from "./api/lab-api";
import { LabOrdersTable } from "./components/lab-orders-table";
import { LabReportPrintPage } from "./components/lab-report-print-page";
import { OrderDetailPage } from "./components/order-detail-page";
import {
  FIXTURE_LAB_ORDER_COLLECTED,
  FIXTURE_LAB_ORDER_SUMMARY,
  FIXTURE_LAB_ORDER_VERIFIED,
} from "./test-fixtures";

const hospital = { id: "h1", name: "City Hospital", legalName: null, logoUrl: "/api/v1/public/hospital/logo/logo-1.png", addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, phone: null, email: null, website: null, taxNumber: null, registrationNumber: null };
vi.mock("@/features/settings", () => ({ useHospital: () => ({ isPending: false, isError: false, data: hospital }) }));

const mockSession: SessionInfo = {
  userId: "user-1",
  userName: "Lab Technician",
  roleName: "Lab",
  permissions: new Set([
    "patients.read",
    "lab.read",
    "lab.tests.manage",
    "lab.orders.create",
    "lab.samples.collect",
    "lab.results.enter",
    "lab.results.verify",
  ]),
  hospital: {
    name: "City Care Hospital",
    timezone: "Asia/Kolkata",
    currency: "INR",
  },
};

function Wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return (
    <SessionContext.Provider value={mockSession}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </SessionContext.Provider>
  );
}

describe("Lab Feature Components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("LabOrdersTable", () => {
    it("renders lab orders with number, patient, and status pill", () => {
      render(
        <Wrapper>
          <LabOrdersTable orders={[FIXTURE_LAB_ORDER_SUMMARY]} />
        </Wrapper>,
      );

      // The order opens from its date; no order number or MRN in the list.
      expect(document.querySelector('a[href="/lab/orders/ord-1"]')).not.toBeNull();
      expect(screen.queryByText("LAB-2026-0001")).not.toBeInTheDocument();
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText("Ordered")).toBeInTheDocument();
    });
  });

  describe("OrderDetailPage", () => {
    it("renders order details, specimen information, and action buttons", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(FIXTURE_LAB_ORDER_COLLECTED);
      vi.spyOn(patientsApi, "get").mockResolvedValue({ id: "pat-1", mrn: "MRN-0001", fullName: "Aarav Sharma", gender: "MALE", allergies: [{ allergen: "Penicillin", severity: "SEVERE" }], noKnownAllergies: false } as never);

      render(
        <Wrapper>
          <OrderDetailPage orderId="ord-1" />
        </Wrapper>,
      );

      expect(await screen.findByRole("heading", { name: "Lab order" })).toBeInTheDocument();
      expect(screen.getByText(/LAB-2026-0001/)).toBeInTheDocument();
      // The patient banner, with allergies, as on every patient screen.
      expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText(/Penicillin/)).toBeInTheDocument();
      expect(screen.getByText("SMP-2026-0001")).toBeInTheDocument();
      expect(screen.getByText("Enter results")).toBeInTheDocument();
    });
  });

  describe("LabReportPrintPage", () => {
    it("renders printable report layout with patient demographics and results", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(FIXTURE_LAB_ORDER_VERIFIED);

      const { container } = render(
        <Wrapper>
          <LabReportPrintPage orderId="ord-1" />
        </Wrapper>,
      );

      expect(await screen.findByRole("heading", { name: "City Hospital" })).toBeInTheDocument();
      expect(container.querySelector("img")).toHaveAttribute("src", hospital.logoUrl);
      const titleElements = await screen.findAllByText("Laboratory report");
      expect(titleElements.length).toBeGreaterThan(0);
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText("Hemoglobin")).toBeInTheDocument();
      expect(screen.getByText("6.8")).toBeInTheDocument();
      expect(screen.getByText("12.0 – 15.5 g/dL")).toBeInTheDocument();
    });
  });

  describe("Verifying", () => {
    const resultEntered = { ...FIXTURE_LAB_ORDER_VERIFIED, status: "RESULT_ENTERED" as const, verifiedAt: null };

    it("asks in the app, not a browser pop-up, before releasing results", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(resultEntered);
      const verify = vi.spyOn(labApi, "verifyOrder").mockResolvedValue(FIXTURE_LAB_ORDER_VERIFIED);
      const confirmSpy = vi.spyOn(window, "confirm");
      renderWithApp(<OrderDetailPage orderId="ord-1" />, { permissions: ["lab.read", "lab.results.verify"] });

      await userEvent.click(await screen.findByRole("button", { name: "Verify results" }));
      expect(verify).not.toHaveBeenCalled();
      await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Verify and release" }));

      await vi.waitFor(() => expect(verify).toHaveBeenCalledWith("ord-1", resultEntered.version, expect.any(String)));
      expect(confirmSpy).not.toHaveBeenCalled();
    });

    it("shows why the API refused when the same person entered the results", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(resultEntered);
      const verify = vi.spyOn(labApi, "verifyOrder").mockRejectedValue(
        new ApiError(422, {
          code: "SAME_PERSON_VERIFY",
          message: "You entered results on this order, so someone else in the lab must verify it.",
          details: null,
        }),
      );
      renderWithApp(<OrderDetailPage orderId="ord-1" />, { permissions: ["lab.read", "lab.results.verify"] });

      await userEvent.click(await screen.findByRole("button", { name: "Verify results" }));
      await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Verify and release" }));

      await vi.waitFor(() => expect(verify).toHaveBeenCalledWith("ord-1", resultEntered.version, expect.any(String)));
      const title = await screen.findByText("Someone else must verify these results");
      expect(title.closest('[role="alert"]')).toHaveTextContent("someone else in the lab must verify it");
    });

    it("shows the value a correction replaced", async () => {
      const corrected = structuredClone(FIXTURE_LAB_ORDER_VERIFIED);
      corrected.hasCritical = false;
      corrected.items[0]!.results[0] = { ...corrected.items[0]!.results[0]!, value: "13.2", flag: "NORMAL", isCorrected: true, correctionReason: "Clerical error", previousValue: "6.8" };
      vi.spyOn(labApi, "getOrder").mockResolvedValue(corrected);
      renderWithApp(<OrderDetailPage orderId="ord-1" />, { permissions: ["lab.read"] });

      expect(await screen.findByText(/Corrected from 6.8 \(Reason: Clerical error\)/)).toBeInTheDocument();
    });
  });
});
