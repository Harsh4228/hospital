import type { Metadata } from "next";
import { SystemGuidePage } from "@/features/guide";

export const metadata: Metadata = {
  title: "System guide & documentation",
  description: "Interactive walkthrough of all 39 Hospital modules, workflows, roles and screenshots.",
};

// Public documentation & interactive walkthrough page (see proxy.ts).
export default function Page() {
  return <SystemGuidePage />;
}
