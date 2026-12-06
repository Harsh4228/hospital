import { PageSkeleton } from "@/shared/components/skeleton";

// Shown inside the shell the moment a sidebar tab is clicked, while the new route loads;
// the top bar and sidebar stay in place.
export default function Loading() {
  return <PageSkeleton />;
}
