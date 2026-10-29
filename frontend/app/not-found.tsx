import type { Metadata } from "next";
import { NotFoundView } from "@/shared/components/not-found-view";

export const metadata: Metadata = { title: "Page not found" };

// Any address that matches no page, for staff and visitors alike.
export default function NotFound() {
  return <NotFoundView />;
}
