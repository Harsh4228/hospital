import { BackButtonExceptOn } from "@/shared/components/back-button";

// Login and password screens: one centred card, no navigation except Back (not on the login page itself).
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-full place-items-center p-4">
      <div className="w-full max-w-[400px] rounded-md border border-border bg-surface p-6 sm:p-8">
        <BackButtonExceptOn fallback="/login" paths={["/login"]} className="-ml-2 mb-3" />
        <div className="mb-6 flex items-center gap-2 text-section-title text-primary">
          <span aria-hidden className="relative size-7 rounded-sm bg-primary">
            <span className="absolute top-[6px] left-[11.5px] h-4 w-[5px] bg-on-primary" />
            <span className="absolute top-[11.5px] left-[6px] h-[5px] w-4 bg-on-primary" />
          </span>
          Hospital
        </div>
        {children}
      </div>
    </main>
  );
}
