import { BackButtonExceptOn } from "@/shared/components/back-button";

// Public pages (website, guide, docs, patient link). The home page is the start, so it has no Back.
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <div className="px-4 pt-3 sm:px-6">
        <BackButtonExceptOn paths={["/"]} />
      </div>
      {children}
    </>
  );
}
