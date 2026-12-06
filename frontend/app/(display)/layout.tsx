import { SessionGate } from "@/features/auth";

// Full-screen pages for a wall TV: no sidebar or top bar, and no inactivity logout.
export default function DisplayLayout({ children }: LayoutProps<"/">) {
  return <SessionGate kiosk>{children}</SessionGate>;
}
