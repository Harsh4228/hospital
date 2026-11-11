"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bed,
  CheckCircle2,
  Clock,
  Layers,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/button";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { StatCard } from "@/shared/components/stat-card";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { toast } from "@/shared/lib/toast";
import { useBeds, useUpdateBedStatus, useWards } from "../hooks/use-beds";
import {
  BED_STATUS_INFO,
  BED_TYPE_LABELS,
  type BedStatus,
  type BedSummary,
  type BedType,
} from "../types";

export function BedBoardPage() {
  const [search, setSearch] = useState("");
  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  const [activeBed, setActiveBed] = useState<BedSummary | null>(null);
  const [targetStatus, setTargetStatus] = useState<"FREE" | "RESERVED" | "CLEANING">("FREE");
  const [statusNotes, setStatusNotes] = useState("");

  const { data: bedsData, isLoading, refetch, isRefetching } = useBeds({
    wardId: wardFilter !== "ALL" ? wardFilter : undefined,
    status: statusFilter !== "ALL" ? (statusFilter as BedStatus) : undefined,
    bedType: typeFilter !== "ALL" ? (typeFilter as BedType) : undefined,
    search: search || undefined,
  });

  const { data: wardsData } = useWards();
  const updateStatusMutation = useUpdateBedStatus();

  const beds = useMemo(() => bedsData?.data ?? [], [bedsData?.data]);
  const wards = wardsData?.data ?? [];

  // Group beds by Ward then Room
  const wardGroups = useMemo(() => {
    const map = new Map<string, { wardName: string; rooms: Map<string, BedSummary[]> }>();

    for (const b of beds) {
      if (!map.has(b.wardId)) {
        map.set(b.wardId, { wardName: b.wardName, rooms: new Map() });
      }
      const wardEntry = map.get(b.wardId)!;
      if (!wardEntry.rooms.has(b.roomName)) {
        wardEntry.rooms.set(b.roomName, []);
      }
      wardEntry.rooms.get(b.roomName)!.push(b);
    }

    return Array.from(map.entries()).map(([wardId, val]) => ({
      wardId,
      wardName: val.wardName,
      rooms: Array.from(val.rooms.entries()).map(([roomName, roomBeds]) => ({
        roomName,
        beds: roomBeds,
      })),
    }));
  }, [beds]);

  // Overall statistics
  const stats = useMemo(() => {
    let free = 0;
    let occupied = 0;
    let cleaning = 0;
    let reserved = 0;

    for (const b of beds) {
      if (b.status === "FREE") free++;
      else if (b.status === "OCCUPIED") occupied++;
      else if (b.status === "CLEANING") cleaning++;
      else if (b.status === "RESERVED") reserved++;
    }

    return { total: beds.length, free, occupied, cleaning, reserved };
  }, [beds]);

  const handleOpenStatusDialog = (bed: BedSummary, nextStatus: "FREE" | "RESERVED" | "CLEANING") => {
    setActiveBed(bed);
    setTargetStatus(nextStatus);
    setStatusNotes("");
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBed) return;

    try {
      await updateStatusMutation.mutateAsync({
        id: activeBed.id,
        input: {
          status: targetStatus,
          notes: statusNotes || null,
        },
      });
      toast(`Bed ${activeBed.code} marked as ${BED_STATUS_INFO[targetStatus].label}`, "success");
      setActiveBed(null);
    } catch {
      toast("Could not update bed status. Please refresh.", "info");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Bed Board"
        description="Real-time inpatient occupancy, ward capacities, and housekeeping turnaround."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => refetch()}
              disabled={isRefetching}
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${isRefetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Link href="/beds/setup">
              <Button variant="secondary" size="sm">
                <Settings className="h-4 w-4 mr-1.5" />
                Ward & Bed Setup
              </Button>
            </Link>
          </div>
        }
      />

      {/* KPI Overview */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard
          label="Total Beds"
          value={stats.total}
          meta="Configured in hospital"
          icon={Bed}
        />
        <StatCard
          label="Free & Ready"
          value={stats.free}
          meta="Available for admission"
          icon={CheckCircle2}
        />
        <StatCard
          label="Occupied"
          value={stats.occupied}
          meta="Admitted patients"
          icon={Users}
        />
        <StatCard
          label="Housekeeping"
          value={stats.cleaning}
          meta="Turnover / cleaning"
          icon={Sparkles}
        />
        <StatCard
          label="Reserved"
          value={stats.reserved}
          meta="Planned admissions"
          icon={Clock}
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-surface p-4">
        <div className="w-72">
          <SearchInput
            label="Search beds"
            value={search}
            onChange={(val) => setSearch(val)}
            placeholder="Search bed code or patient name..."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-caption font-medium text-ink-muted">Ward:</label>
            <select
              className="h-9 rounded-sm border border-border bg-surface px-2.5 text-body text-ink"
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value)}
            >
              <option value="ALL">All Wards</option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-caption font-medium text-ink-muted">Type:</label>
            <select
              className="h-9 rounded-sm border border-border bg-surface px-2.5 text-body text-ink"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="ALL">All Types</option>
              <option value="GENERAL">General Ward</option>
              <option value="SEMI_PRIVATE">Semi-Private</option>
              <option value="PRIVATE">Private</option>
              <option value="ICU">ICU</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 rounded-sm bg-surface-sunken p-1 border border-border">
            <Button
              variant={statusFilter === "ALL" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("ALL")}
            >
              All
            </Button>
            <Button
              variant={statusFilter === "FREE" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("FREE")}
            >
              Free
            </Button>
            <Button
              variant={statusFilter === "OCCUPIED" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("OCCUPIED")}
            >
              Occupied
            </Button>
            <Button
              variant={statusFilter === "CLEANING" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("CLEANING")}
            >
              Cleaning
            </Button>
            <Button
              variant={statusFilter === "RESERVED" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("RESERVED")}
            >
              Reserved
            </Button>
          </div>
        </div>
      </div>

      {/* Live Board Grid */}
      {isLoading ? (
        <div className="py-12 text-center text-ink-muted">Loading live bed occupancy...</div>
      ) : wardGroups.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-12 text-center text-ink-muted">
          No beds found matching the chosen filters.
        </div>
      ) : (
        <div className="space-y-6">
          {wardGroups.map((group) => (
            <div key={group.wardId} className="rounded-md border border-border bg-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface-sunken px-4 py-3">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h2 className="text-section-title font-medium text-ink">{group.wardName}</h2>
                </div>
                <span className="text-caption text-ink-muted">
                  {group.rooms.reduce((acc, r) => acc + r.beds.length, 0)} beds
                </span>
              </div>

              <div className="p-4 space-y-5">
                {group.rooms.map((room) => (
                  <div key={room.roomName} className="space-y-2">
                    <h3 className="text-caption font-semibold uppercase tracking-wider text-ink-muted">
                      {room.roomName}
                    </h3>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                      {room.beds.map((bed) => {
                        const statusConfig = BED_STATUS_INFO[bed.status];

                        return (
                          <div
                            key={bed.id}
                            className={`flex flex-col justify-between rounded-md border p-3 transition-shadow ${
                              bed.status === "FREE"
                                ? "border-success/30 bg-success-soft/20 hover:border-success/60"
                                : bed.status === "OCCUPIED"
                                ? "border-primary/30 bg-primary-soft/30 hover:border-primary/60"
                                : bed.status === "CLEANING"
                                ? "border-warning/30 bg-warning-soft/30 hover:border-warning/60"
                                : "border-info/30 bg-info-soft/30 hover:border-info/60"
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-base font-bold text-ink">{bed.code}</span>
                                <StatusPill tone={statusConfig.tone}>{statusConfig.label}</StatusPill>
                              </div>

                              <div className="text-caption text-ink-muted">
                                {BED_TYPE_LABELS[bed.bedType]}
                              </div>

                              {bed.occupant ? (
                                <div className="rounded-sm border border-primary/20 bg-surface/80 p-2 space-y-0.5">
                                  <p className="text-caption font-semibold text-ink line-clamp-1">
                                    {bed.occupant.patientName}
                                  </p>
                                  <p className="font-mono text-[11px] text-ink-muted">
                                    {bed.occupant.uhid}
                                  </p>
                                </div>
                              ) : bed.notes ? (
                                <p className="text-caption italic text-ink-muted line-clamp-2">
                                  {bed.notes}
                                </p>
                              ) : null}
                            </div>

                            {/* Status quick action toolbar */}
                            <div className="pt-3 mt-2 border-t border-border/50 flex justify-end">
                              {bed.status === "CLEANING" && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="w-full text-xs h-7 text-success font-medium"
                                  onClick={() => handleOpenStatusDialog(bed, "FREE")}
                                >
                                  <CheckCircle2 className="h-3 w-3 mr-1" />
                                  Mark Ready
                                </Button>
                              )}
                              {bed.status === "FREE" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="w-full text-xs h-7 text-ink-muted hover:text-ink"
                                  onClick={() => handleOpenStatusDialog(bed, "RESERVED")}
                                >
                                  <Clock className="h-3 w-3 mr-1" />
                                  Reserve
                                </Button>
                              )}
                              {bed.status === "RESERVED" && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="w-full text-xs h-7 font-medium"
                                  onClick={() => handleOpenStatusDialog(bed, "FREE")}
                                >
                                  Release to Free
                                </Button>
                              )}
                              {bed.status === "OCCUPIED" && (
                                <span className="text-[11px] font-mono text-ink-muted italic">
                                  Managed in IPD
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bed Status Update Dialog */}
      <Dialog
        open={Boolean(activeBed)}
        onClose={() => setActiveBed(null)}
        title={`Update Bed ${activeBed?.code ?? ""} Status`}
        description={`Set status to ${BED_STATUS_INFO[targetStatus]?.label}. Housekeeping and nursing turnover records are audited.`}
      >
        <form onSubmit={handleConfirmStatusChange} className="space-y-4">
          <Field label="Turnover / Handover Note (optional)" htmlFor="bed-status-note">
            <Input
              id="bed-status-note"
              value={statusNotes}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStatusNotes(e.target.value)}
              placeholder="e.g. Cleaned and sanitized by housekeeping shift"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setActiveBed(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={updateStatusMutation.isPending}>
              {updateStatusMutation.isPending ? "Updating..." : `Confirm ${BED_STATUS_INFO[targetStatus]?.label}`}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

