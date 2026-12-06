import { redirect } from "next/navigation";

// The diet section opens on the kitchen meal list.
export default function Page() {
  redirect("/diet/kitchen");
}
