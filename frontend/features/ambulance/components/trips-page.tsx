"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useTrips } from "../hooks/use-ambulance";
import { TRIP_STATUS, TRIP_STATUSES, type TripStatus } from "../types";
import { NewTripDialog } from "./new-trip-dialog";
import { tripColumns } from "./trip-cells";

export function AmbulanceTripsPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("ambulance.manage");
  const list = useListState({ filters: { status: "" } });
  const trips = useTrips({ ...list.query, status: (list.filters.status || undefined) as TripStatus | undefined });
  const [booking, setBooking] = useState(false);

  return (
    <>
      <PageHeader
        title="Ambulance trips"
        description="Every trip booked, newest first."
        actions={
          canManage && (
            <Button onClick={() => setBooking(true)}>
              <Plus size={18} aria-hidden /> Book ambulance
            </Button>
          )
        }
      />
      <DataTable
        caption="Ambulance trips"
        columns={tripColumns(hospital.timezone)}
        rows={trips.data?.data}
        rowKey={(t) => t.id}
        rowHref={(t) => `/ambulance/trips/${t.id}`}
        loading={trips.isPending}
        busy={trips.isPlaceholderData}
        error={trips.error?.message}
        emptyMessage="No trip matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a trip" placeholder="Trip number, caller or patient" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="trip-filter-status">
              <Select id="trip-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">Any</option>
                {TRIP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {TRIP_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={trips.data && { ...trips.data.meta, onPageChange: list.setPage }}
      />
      {booking && <NewTripDialog onClose={() => setBooking(false)} />}
    </>
  );
}
