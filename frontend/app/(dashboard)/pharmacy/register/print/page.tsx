import type { Metadata } from "next";
import { Suspense } from "react";
import { ControlledRegisterPrintPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Controlled drug register" };

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

// The filter (?medicineId=&from=&to=) is only known at request time, so it is read inside Suspense.
async function RegisterPrint({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  return <ControlledRegisterPrintPage filter={{ medicineId: one(q.medicineId), from: one(q.from), to: one(q.to) }} />;
}

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <RequirePermission permission="pharmacy.register.read">
      <Suspense fallback={<PageSkeleton />}>
        <RegisterPrint searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
