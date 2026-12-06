import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { formatAge, formatPhone, initials } from "@/shared/lib/format";
import { StatusPill } from "./status-pill";

// The patient banner from the design system: on every screen about one patient, so staff confirm
// who they are working on before acting. Shared by every clinical module; it only displays what
// it is given.
export interface PatientBannerProps {
  fullName: string;
  gender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
  dateOfBirth: string;
  dobIsEstimated: boolean;
  mrn: string;
  phone?: string | null;
  bloodGroup?: string | null;
  allergies: { allergen: string; severity: string; kind?: string }[];
  noKnownAllergies: boolean;
  // Bed, OPD room or treating doctor, once those modules exist.
  location?: ReactNode;
  actions?: ReactNode;
  // The patient's photo (an API URL); initials are shown without it.
  photoUrl?: string | null;
  // Short payer label, e.g. "PM-JAY" or "Corporate: Infosys". Hidden for general patients.
  category?: string | null;
  deceased?: boolean;
}

const SEX = { MALE: "M", FEMALE: "F", OTHER: "O", UNKNOWN: "Sex not known" } as const;

export function PatientBanner(props: PatientBannerProps) {
  const { fullName, gender, dateOfBirth, dobIsEstimated, mrn, phone, bloodGroup, allergies, noKnownAllergies, location, actions, photoUrl, category, deceased } = props;
  return (
    <section
      aria-label={`Patient: ${fullName}`}
      className="sticky top-[52px] z-10 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 rounded-md border border-border bg-surface p-4 lg:grid-cols-[auto_1fr_auto]"
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by the API with the session cookie
        <img src={photoUrl} alt={`Photo of ${fullName}`} className="size-11 rounded-pill border border-border object-cover" />
      ) : (
        <span aria-hidden className="grid size-11 place-items-center rounded-pill bg-primary-soft font-semibold text-primary">
          {initials(fullName)}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2 text-section-title">
          <span className="truncate">{fullName}</span>
          {deceased && <StatusPill tone="neutral">Deceased</StatusPill>}
          {category && <StatusPill tone="info">{category}</StatusPill>}
        </h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-label text-ink-muted">
          <span>
            {SEX[gender]} · {formatAge(dateOfBirth)}
            {dobIsEstimated && " (est.)"}
          </span>
          <span>
            MRN <span className="font-mono text-ink">{mrn}</span>
          </span>
          {phone && <span className="font-mono text-ink">{formatPhone(phone)}</span>}
          {bloodGroup && (
            <span>
              Blood <span className="font-mono text-ink">{bloodGroup.replace("_POS", "+").replace("_NEG", "−")}</span>
            </span>
          )}
          {location}
        </div>
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1 lg:justify-end">
        {allergies.length > 0 ? (
          allergies.map((a) => (
            <span
              key={a.allergen}
              className="inline-flex items-center gap-1.5 rounded-sm border border-critical bg-critical-soft px-2 py-1 text-label font-semibold text-critical"
            >
              <TriangleAlert size={14} aria-hidden />
              {a.kind === "DRUG" ? "Drug allergy" : "Allergy"}: {a.allergen}
              {a.severity === "SEVERE" && " (severe)"}
            </span>
          ))
        ) : noKnownAllergies ? (
          <StatusPill tone="neutral">No known allergies</StatusPill>
        ) : (
          // Never blank: blank would read as "checked, none".
          <StatusPill tone="warning">Allergies not recorded</StatusPill>
        )}
        {actions}
      </div>
    </section>
  );
}
