import type { Metadata } from "next";
import { MyAccountPage } from "@/features/auth";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return <MyAccountPage />;
}
