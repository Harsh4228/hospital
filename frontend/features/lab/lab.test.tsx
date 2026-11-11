import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { SessionContext, type SessionInfo } from "@/shared/lib/session-context";
import { labApi } from "./api/lab-api";
import { LabOrdersTable } from "./components/lab-orders-table";
import { LabReportPrintPage } from "./components/lab-report-print-page";
import { OrderDetailPage } from "./components/order-detail-page";
import {
  FIXTURE_LAB_ORDER_COLLECTED,
  FIXTURE_LAB_ORDER_SUMMARY,
  FIXTURE_LAB_ORDER_VERIFIED,
} from "./test-fixtures";

const mockSession: SessionInfo = {
  userId: "user-1",
  userName: "Lab Technician",
  roleName: "Lab",
  permissions: new Set([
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

      expect(screen.getByText("LAB-2026-0001")).toBeInTheDocument();
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText("Ordered")).toBeInTheDocument();
    });
  });

  describe("OrderDetailPage", () => {
    it("renders order details, specimen information, and action buttons", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(FIXTURE_LAB_ORDER_COLLECTED);

      render(
        <Wrapper>
          <OrderDetailPage orderId="ord-1" />
        </Wrapper>,
      );

      expect(await screen.findByText(/Lab Order: LAB-2026-0001/)).toBeInTheDocument();
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText("SMP-2026-0001")).toBeInTheDocument();
      expect(screen.getByText("Enter Results")).toBeInTheDocument();
    });
  });

  describe("LabReportPrintPage", () => {
    it("renders printable report layout with patient demographics and results", async () => {
      vi.spyOn(labApi, "getOrder").mockResolvedValue(FIXTURE_LAB_ORDER_VERIFIED);

      render(
        <Wrapper>
          <LabReportPrintPage orderId="ord-1" />
        </Wrapper>,
      );

      const titleElements = await screen.findAllByText("LABORATORY INVESTIGATION REPORT");
      expect(titleElements.length).toBeGreaterThan(0);
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
      expect(screen.getByText("Hemoglobin")).toBeInTheDocument();
      expect(screen.getByText("6.8")).toBeInTheDocument();
      expect(screen.getByText("12.0 – 15.5 g/dL")).toBeInTheDocument();
    });
  });

  describe("Verifying", () => {
    const resultEntered = { ...FIXTURE_LAB_ORDER_VERIFIED, status: "RESULT_ENTERED" as const, verifiedAt: null };

    it("shows why the API refused when the same person entered the results", async () => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
      vi.spyOn(labApi, "getOrder").mockResolvedValue(resultEntered);
      const verify = vi.spyOn(labApi, "verifyOrder").mockRejectedValue(
        new ApiError(422, {
          code: "SAME_PERSON_VERIFY",
          message: "You entered results on this order, so someone else in the lab must verify it.",
          details: null,
        }),
      );
      renderWithApp(<OrderDetailPage orderId="ord-1" />, { permissions: ["lab.read", "lab.results.verify"] });

      await userEvent.click(await screen.findByRole("button", { name: "Verify & Release" }));

      expect(verify).toHaveBeenCalledWith("ord-1", resultEntered.version, expect.any(String));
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
