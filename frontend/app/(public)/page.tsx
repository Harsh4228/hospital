import type { Metadata } from "next";
import { PublicHomePage } from "@/features/settings";

export const metadata: Metadata = { title: { absolute: "Hospital: care you can trust, close to home" } };

// The public website's front page: open to everyone, no login (see proxy.ts).
export default function Page() {
  return <PublicHomePage />;
}
