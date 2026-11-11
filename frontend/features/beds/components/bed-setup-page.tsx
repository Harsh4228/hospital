"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bed, Plus, PlusCircle } from "lucide-react";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable } from "@/shared/components/data-table";
import { StatusPill } from "@/shared/components/status-pill";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { toast } from "@/shared/lib/toast";
import {
  useCreateBed,
  useCreateRoom,
  useCreateTariff,
  useCreateWard,
  useTariffs,
  useWards,
} from "../hooks/use-beds";
import {
  BED_TYPE_LABELS,
  type BedTariffSummary,
  type BedType,
  type WardSummary,
} from "../types";

const rupees = (minor: number) =>
  `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function BedSetupPage() {
  const { data: wardsData, isLoading: wardsLoading } = useWards();
  const { data: tariffsData, isLoading: tariffsLoading } = useTariffs();

  const createWardMutation = useCreateWard();
  const createRoomMutation = useCreateRoom();
  const createBedMutation = useCreateBed();
  const createTariffMutation = useCreateTariff();

  const [addWardOpen, setAddWardOpen] = useState(false);
  const [addRoomWardId, setAddRoomWardId] = useState<string | null>(null);
  const [addBedRoomId, setAddBedRoomId] = useState<string | null>(null);
  const [addTariffOpen, setAddTariffOpen] = useState(false);

  // Forms
  const [wardForm, setWardForm] = useState({ name: "", code: "", floor: "", description: "" });
  const [roomForm, setRoomForm] = useState({ name: "", code: "", roomType: "General" });
  const [bedForm, setBedForm] = useState<{ code: string; bedType: BedType; notes: string }>({
    code: "",
    bedType: "GENERAL",
    notes: "",
  });
  const [tariffForm, setTariffForm] = useState<{
    bedType: BedType;
    dailyRate: number;
    taxPercent: number;
    effectiveFrom: string;
  }>({
    bedType: "GENERAL",
    dailyRate: 1500,
    taxPercent: 5,
    effectiveFrom: new Date().toISOString().slice(0, 10),
  });

  const wards = wardsData?.data ?? [];
  const tariffs = tariffsData?.data ?? [];

  const handleSaveWard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createWardMutation.mutateAsync({
        name: wardForm.name,
        code: wardForm.code.toUpperCase(),
        floor: wardForm.floor || null,
        description: wardForm.description || null,
      });
      toast("Ward created successfully", "success");
      setAddWardOpen(false);
      setWardForm({ name: "", code: "", floor: "", description: "" });
    } catch {
      toast("Failed to create ward. Verify code is unique.");
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addRoomWardId) return;
    try {
      await createRoomMutation.mutateAsync({
        wardId: addRoomWardId,
        name: roomForm.name,
        code: roomForm.code.toUpperCase(),
        roomType: roomForm.roomType || null,
      });
      toast("Room added to ward", "success");
      setAddRoomWardId(null);
      setRoomForm({ name: "", code: "", roomType: "General" });
    } catch {
      toast("Failed to create room.");
    }
  };

  const handleSaveBed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addBedRoomId) return;
    try {
      await createBedMutation.mutateAsync({
        roomId: addBedRoomId,
        code: bedForm.code.toUpperCase(),
        bedType: bedForm.bedType,
        notes: bedForm.notes || null,
      });
      toast("Bed added to room", "success");
      setAddBedRoomId(null);
      setBedForm({ code: "", bedType: "GENERAL", notes: "" });
    } catch {
      toast("Failed to add bed. Verify code is unique.");
    }
  };

  const handleSaveTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createTariffMutation.mutateAsync({
        bedType: tariffForm.bedType,
        dailyRateMinor: Math.round(tariffForm.dailyRate * 100),
        taxPercent: tariffForm.taxPercent,
        effectiveFrom: tariffForm.effectiveFrom,
      });
      toast("Daily bed tariff recorded", "success");
      setAddTariffOpen(false);
    } catch {
      toast("Failed to save room tariff.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/beds">
          <Button variant="ghost">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Live Bed Board
          </Button>
        </Link>
      </div>

      <PageHeader
        title="Ward, Bed & Tariff Configuration"
        description="Configure inpatient departments, rooms, bed types, and daily room charges."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={() => setAddWardOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5" />
              Add Ward
            </Button>
            <Button variant="secondary" onClick={() => setAddTariffOpen(true)}>
              <PlusCircle className="h-4 w-4 mr-1.5" />
              Set Room Tariff
            </Button>
          </div>
        }
      />

      {/* Daily Tariffs Card */}
      <Card
        title="Inpatient Daily Bed Charges"
        description="Tariffs applied automatically to inpatient running bills by bed type and midnight crossing rule."
        action={
          <Button variant="secondary" size="sm" onClick={() => setAddTariffOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Update Tariff
          </Button>
        }
      >
        <DataTable<BedTariffSummary>
          rows={tariffs}
          rowKey={(r) => r.id}
          loading={tariffsLoading}
          emptyMessage="No bed tariffs configured yet."
          columns={[
            {
              key: "bedType",
              header: "Bed Classification",
              cell: (row) => (
                <div>
                  <span className="font-medium text-ink">{BED_TYPE_LABELS[row.bedType]}</span>
                  <span className="ml-2 font-mono text-caption text-ink-muted">({row.bedType})</span>
                </div>
              ),
            },
            {
              key: "dailyRate",
              header: "Daily Rate (₹)",
              cell: (row) => <span className="font-mono font-medium">{rupees(row.dailyRateMinor)} / day</span>,
            },
            {
              key: "taxPercent",
              header: "GST %",
              cell: (row) => <span className="font-mono">{row.taxPercent}%</span>,
            },
            {
              key: "effectiveFrom",
              header: "Effective From",
              cell: (row) => <span className="font-mono text-ink-muted">{row.effectiveFrom}</span>,
            },
            {
              key: "status",
              header: "Status",
              cell: (row) =>
                row.effectiveTo ? (
                  <StatusPill tone="neutral">Archived ({row.effectiveTo})</StatusPill>
                ) : (
                  <StatusPill tone="success">Active</StatusPill>
                ),
            },
          ]}
        />
      </Card>

      {/* Wards & Rooms Section */}
      <Card
        title="Wards & Physical Rooms"
        description="Master list of hospital wards, floors, rooms, and registered bed units."
        action={
          <Button variant="primary" size="sm" onClick={() => setAddWardOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Add Ward
          </Button>
        }
      >
        <DataTable<WardSummary>
          rows={wards}
          rowKey={(r) => r.id}
          loading={wardsLoading}
          emptyMessage="No wards configured. Create your first ward."
          columns={[
            {
              key: "ward",
              header: "Ward Name",
              cell: (row) => (
                <div>
                  <span className="font-medium text-ink">{row.name}</span>
                  <span className="ml-2 font-mono text-caption text-ink-muted">({row.code})</span>
                  {row.description && <p className="text-caption text-ink-muted">{row.description}</p>}
                </div>
              ),
            },
            {
              key: "floor",
              header: "Floor",
              cell: (row) => row.floor ?? "Ground Floor",
            },
            {
              key: "roomsCount",
              header: "Rooms",
              cell: (row) => `${row.roomCount} rooms`,
            },
            {
              key: "bedsCount",
              header: "Active Beds",
              cell: (row) => `${row.bedCount} beds`,
            },
            {
              key: "status",
              header: "Status",
              cell: (row) =>
                row.isActive ? (
                  <StatusPill tone="success">Active</StatusPill>
                ) : (
                  <StatusPill tone="neutral">Inactive</StatusPill>
                ),
            },
            {
              key: "actions",
              header: "Add Room / Beds",
              cell: (row) => (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAddRoomWardId(row.id);
                      setRoomForm({ name: "", code: "", roomType: "General" });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Room
                  </Button>
                  {row.rooms[0] && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAddBedRoomId(row.rooms[0].id);
                        setBedForm({ code: "", bedType: "GENERAL", notes: "" });
                      }}
                    >
                      <Bed className="h-3.5 w-3.5 mr-1" />
                      Add Bed
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* Add Ward Dialog */}
      <Dialog
        open={addWardOpen}
        onClose={() => setAddWardOpen(false)}
        title="Add Hospital Ward"
        description="Configure a new ward or inpatient department."
      >
        <form onSubmit={handleSaveWard} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Ward Name *" htmlFor="ward-name">
              <Input
                id="ward-name"
                required
                value={wardForm.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setWardForm({ ...wardForm, name: e.target.value })
                }
                placeholder="e.g. Female Surgical Ward"
              />
            </Field>
            <Field label="Ward Code *" htmlFor="ward-code">
              <Input
                id="ward-code"
                required
                value={wardForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setWardForm({ ...wardForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. FSW"
              />
            </Field>
          </div>

          <Field label="Floor / Location" htmlFor="ward-floor">
            <Input
              id="ward-floor"
              value={wardForm.floor}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setWardForm({ ...wardForm, floor: e.target.value })
              }
              placeholder="e.g. 2nd Floor, West Wing"
            />
          </Field>

          <Field label="Description (optional)" htmlFor="ward-desc">
            <Input
              id="ward-desc"
              value={wardForm.description}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setWardForm({ ...wardForm, description: e.target.value })
              }
              placeholder="Specialty details, nursing station info"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddWardOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createWardMutation.isPending}>
              {createWardMutation.isPending ? "Creating..." : "Create Ward"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Room Dialog */}
      <Dialog
        open={Boolean(addRoomWardId)}
        onClose={() => setAddRoomWardId(null)}
        title="Add Room to Ward"
        description="Create a physical room within the selected ward."
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Room Name *" htmlFor="room-name">
              <Input
                id="room-name"
                required
                value={roomForm.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRoomForm({ ...roomForm, name: e.target.value })
                }
                placeholder="e.g. Room 201"
              />
            </Field>
            <Field label="Room Code *" htmlFor="room-code">
              <Input
                id="room-code"
                required
                value={roomForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRoomForm({ ...roomForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. R-201"
              />
            </Field>
          </div>

          <Field label="Room Type" htmlFor="room-type">
            <Input
              id="room-type"
              value={roomForm.roomType}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRoomForm({ ...roomForm, roomType: e.target.value })
              }
              placeholder="e.g. General / Deluxe / Isolation"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddRoomWardId(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createRoomMutation.isPending}>
              {createRoomMutation.isPending ? "Adding..." : "Add Room"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Bed Dialog */}
      <Dialog
        open={Boolean(addBedRoomId)}
        onClose={() => setAddBedRoomId(null)}
        title="Add Bed Unit"
        description="Register a bed in this room. Beds are deactivated when retired, never deleted."
      >
        <form onSubmit={handleSaveBed} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Bed Code *" htmlFor="bed-code">
              <Input
                id="bed-code"
                required
                value={bedForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setBedForm({ ...bedForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. B-201-A"
              />
            </Field>

            <Field label="Bed Classification *" htmlFor="bed-type">
              <select
                id="bed-type"
                className="w-full h-10 rounded-sm border border-border-strong bg-surface px-3 text-body"
                value={bedForm.bedType}
                onChange={(e) => setBedForm({ ...bedForm, bedType: e.target.value as BedType })}
              >
                <option value="GENERAL">General Ward</option>
                <option value="SEMI_PRIVATE">Semi-Private Room</option>
                <option value="PRIVATE">Private Room</option>
                <option value="ICU">Intensive Care Unit (ICU)</option>
              </select>
            </Field>
          </div>

          <Field label="Notes / Equipment (optional)" htmlFor="bed-notes">
            <Input
              id="bed-notes"
              value={bedForm.notes}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setBedForm({ ...bedForm, notes: e.target.value })
              }
              placeholder="e.g. Oxygen point, motorized backrest"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddBedRoomId(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createBedMutation.isPending}>
              {createBedMutation.isPending ? "Adding..." : "Register Bed"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Set Tariff Dialog */}
      <Dialog
        open={addTariffOpen}
        onClose={() => setAddTariffOpen(false)}
        title="Configure Daily Room Tariff"
        description="Set the daily rate and tax percentage applied to inpatient stays of this bed type."
      >
        <form onSubmit={handleSaveTariff} className="space-y-4">
          <Field label="Bed Classification *" htmlFor="tariff-type">
            <select
              id="tariff-type"
              className="w-full h-10 rounded-sm border border-border-strong bg-surface px-3 text-body"
              value={tariffForm.bedType}
              onChange={(e) => setTariffForm({ ...tariffForm, bedType: e.target.value as BedType })}
            >
              <option value="GENERAL">General Ward</option>
              <option value="SEMI_PRIVATE">Semi-Private Room</option>
              <option value="PRIVATE">Private Room</option>
              <option value="ICU">Intensive Care Unit (ICU)</option>
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Daily Rate (₹) *" htmlFor="tariff-rate">
              <Input
                id="tariff-rate"
                type="number"
                min="0"
                step="1"
                required
                value={tariffForm.dailyRate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTariffForm({ ...tariffForm, dailyRate: parseFloat(e.target.value) || 0 })
                }
              />
            </Field>

            <Field label="GST Rate (%) *" htmlFor="tariff-tax">
              <Input
                id="tariff-tax"
                type="number"
                min="0"
                max="28"
                step="1"
                required
                value={tariffForm.taxPercent}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTariffForm({ ...tariffForm, taxPercent: parseInt(e.target.value) || 0 })
                }
              />
            </Field>
          </div>

          <Field label="Effective From *" htmlFor="tariff-date">
            <Input
              id="tariff-date"
              type="date"
              required
              value={tariffForm.effectiveFrom}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setTariffForm({ ...tariffForm, effectiveFrom: e.target.value })
              }
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddTariffOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createTariffMutation.isPending}>
              {createTariffMutation.isPending ? "Saving..." : "Save Daily Tariff"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

