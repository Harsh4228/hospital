"use client";

import { TariffRatesPage } from "@/features/billing";
import { AllServices } from "@/features/settings";

// Composes billing's rate editor with the service master from settings (features never import each other's internals).
export function TariffRates({ id }: { id: string }) {
  return <AllServices>{(services, loading) => <TariffRatesPage id={id} services={services} servicesLoading={loading} />}</AllServices>;
}
