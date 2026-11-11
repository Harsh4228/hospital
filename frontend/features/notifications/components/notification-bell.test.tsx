import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { notificationsApi } from "../api/notifications-api";
import { CRITICAL_FIXTURE, notificationFixture, page } from "../test-fixtures";
import { NotificationBell } from "./notification-bell";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("NotificationBell", () => {
  it("shows the unread count as a number with an accessible label", async () => {
    vi.spyOn(notificationsApi, "counts").mockResolvedValue({ unread: 3, critical: 0 });
    renderWithApp(<NotificationBell />);
    const bell = await screen.findByRole("button", { name: "Notifications, 3 unread" });
    expect(bell).toHaveTextContent("3");
  });

  it("opens the panel and marks a notification read", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationsApi, "counts").mockResolvedValue({ unread: 1, critical: 0 });
    vi.spyOn(notificationsApi, "list").mockResolvedValue(page([notificationFixture()]));
    const markRead = vi.spyOn(notificationsApi, "markRead").mockResolvedValue(notificationFixture({ readAt: "2026-11-11T05:00:00.000Z" }));

    renderWithApp(<NotificationBell />);
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    expect(await screen.findByRole("link", { name: /Lab result ready/ })).toHaveAttribute("href", "/lab/orders/order-1");

    await user.click(screen.getByRole("button", { name: "Mark read: Lab result ready" }));
    await waitFor(() => expect(markRead).toHaveBeenCalledWith("n-1"));
    expect(panel).toBeInTheDocument();
  });

  it("marks all read", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationsApi, "counts").mockResolvedValue({ unread: 1, critical: 0 });
    vi.spyOn(notificationsApi, "list").mockResolvedValue(page([notificationFixture()]));
    const markAll = vi.spyOn(notificationsApi, "markAllRead").mockResolvedValue({ updated: 1 });

    renderWithApp(<NotificationBell />);
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    await screen.findByRole("link", { name: /Lab result ready/ });
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(markAll).toHaveBeenCalled());
  });

  it("shows a critical alert in words and acknowledges it", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationsApi, "counts").mockResolvedValue({ unread: 1, critical: 1 });
    vi.spyOn(notificationsApi, "list").mockResolvedValue(page([CRITICAL_FIXTURE]));
    const acknowledge = vi
      .spyOn(notificationsApi, "acknowledge")
      .mockResolvedValue({ ...CRITICAL_FIXTURE, acknowledgedAt: "2026-11-11T05:00:00.000Z", readAt: "2026-11-11T05:00:00.000Z" });

    renderWithApp(<NotificationBell />);
    expect(await screen.findByRole("button", { name: "1 critical" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Notifications, 1 unread, 1 critical alert" }));

    const alerts = await screen.findByRole("region", { name: "Critical alerts" });
    expect(alerts).toHaveTextContent("Critical value: Potassium");
    // Shown once, in the critical section, not again in the list below.
    expect(screen.getAllByText("Critical value: Potassium")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Acknowledge alert" }));
    await waitFor(() => expect(acknowledge).toHaveBeenCalledWith("n-critical"));
  });
});
