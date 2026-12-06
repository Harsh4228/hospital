import type { Metadata } from "next";
import { EnquiryPage } from "@/features/frontdesk";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Enquiry desk" };

export default function Page() {
  return (
    <RequirePermission permission="frontdesk.enquiry.read">
      <EnquiryPage />
    </RequirePermission>
  );
}
