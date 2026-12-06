import { PageSkeleton } from "@/shared/components/skeleton";

// A patient's screens open with the patient banner's shape.
export default function Loading() {
  return <PageSkeleton variant="patient" />;
}
