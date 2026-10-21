import type { Metadata } from "next";
import { HospitalProfilePage } from "@/features/settings";

export const metadata: Metadata = { title: "Hospital profile" };

export default function Page() {
  return <HospitalProfilePage />;
}
