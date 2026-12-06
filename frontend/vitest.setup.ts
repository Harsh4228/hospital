import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(cleanup);

// findBy* and waitFor wait up to 5 s (default 1 s): the first test in a file also pays for loading
// its modules, which on a busy machine or a CI runner can take longer than a second.
configure({ asyncUtilTimeout: 5000 });

// The App Router is not mounted in tests; components get a router whose calls can be checked.
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
  return {
    useRouter: () => router,
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  };
});

// jsdom has no layout or media queries: report reduced motion, so every animation is off.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});

// jsdom's <dialog> has no showModal/close; enough of both for the shared Dialog.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// Loaders stay up at least 1.5 s in the app so they never flash; tests do not wait for that.
// use-minimum-loading.test.ts checks the real hook with vi.importActual.
vi.mock("@/shared/hooks/use-minimum-loading", () => ({
  LOADER_MIN_MS: 1500,
  IN_PAGE_LOADER_MIN_MS: 500,
  useMinimumLoading: (loading: boolean | undefined) => Boolean(loading),
}));
