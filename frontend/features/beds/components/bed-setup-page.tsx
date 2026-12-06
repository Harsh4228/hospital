"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bed, Plus, PlusCircle } from "lucide-react";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable } from "@/shared/components/data-table";
import { StatusPill } from "@/shared/components/status-pill";
import { Alert } from "@/shared/components/alert";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { formatDay, formatMoney, parseMoneyToMinor, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import {
  useCreateBed,
  useCreateRoom,
  useCreateTariff,
  useCreateWard,
  useTariffs,
  useUpdateWard,
  useWards,
} from "../hooks/use-beds";
import {
  BED_TYPE_LABELS,
  BED_TYPES,
  type BedTariffSummary,
  type BedType,
  type WardGender,
  type WardSummary,
} from "../types";

const WARD_GENDER_LABELS: Record<WardGender | "", string> = { "": "Anyone", MALE: "Men only", FEMALE: "Women only" };

const rupees = (minor: number) => formatMoney(minor);

export function BedSetupPage() {
  const { timezone } = useSessionInfo().hospital;
  const { data: wardsData, isLoading: wardsLoading } = useWards();
  const { data: tariffsData, isLoading: tariffsLoading } = useTariffs();

  const createWardMutation = useCreateWard();
  const updateWardMutation = useUpdateWard();
  const createRoomMutation = useCreateRoom();
  const createBedMutation = useCreateBed();
  const createTariffMutation = useCreateTariff();

  const [addWardOpen, setAddWardOpen] = useState(false);
  const [addRoomWardId, setAddRoomWardId] = useState<string | null>(null);
  const [addBedRoomId, setAddBedRoomId] = useState<string | null>(null);
  const [addTariffOpen, setAddTariffOpen] = useState(false);

  // Forms
  const [wardForm, setWardForm] = useState<{ name: string; code: string; floor: string; description: string; gender: WardGender | "" }>({ name: "", code: "", floor: "", description: "", gender: "" });
  const [roomForm, setRoomForm] = useState({ name: "", code: "", roomType: "General" });
  const [bedForm, setBedForm] = useState<{ code: string; bedType: BedType; notes: string }>({
    code: "",
    bedType: "GENERAL",
    notes: "",
  });
  const [tariffForm, setTariffForm] = useState<{
    bedType: BedType;
    dailyRate: string;
    taxPercent: string;
    effectiveFrom: string;
  }>(() => ({
    bedType: "GENERAL",
    dailyRate: "1500",
    taxPercent: "5",
    // The hospital's today: before 05:30 IST, toISOString() is still yesterday.
    effectiveFrom: todayIn(timezone),
  }));
  const [tariffError, setTariffError] = useState<string | null>(null);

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
        gender: wardForm.gender || null,
      });
      toast("Ward added");
      setAddWardOpen(false);
      setWardForm({ name: "", code: "", floor: "", description: "", gender: "" });
    } catch {
      // Shown in the dialog from the mutation's error.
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
      toast("Room added");
      setAddRoomWardId(null);
      setRoomForm({ name: "", code: "", roomType: "General" });
    } catch {
      // Shown in the dialog from the mutation's error.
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
      toast("Bed added");
      setAddBedRoomId(null);
      setBedForm({ code: "", bedType: "GENERAL", notes: "" });
    } catch {
      // Shown in the dialog from the mutation's error.
    }
  };

  const handleSaveTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    // Rupees typed by staff become whole paise, never a float times 100.
    const dailyRateMinor = parseMoneyToMinor(tariffForm.dailyRate);
    const tax = tariffForm.taxPercent.trim();
    const taxPercent = /^\d{1,2}$/.test(tax) ? Number(tax) : null;
    if (dailyRateMinor === null) return setTariffError("Enter the daily rate in rupees, for example 1500 or 1500.50.");
    if (taxPercent === null || taxPercent > 28) return setTariffError("Enter GST as a whole percent from 0 to 28.");
    setTariffError(null);
    try {
      await createTariffMutation.mutateAsync({
        bedType: tariffForm.bedType,
        dailyRateMinor,
        taxPercent,
        effectiveFrom: tariffForm.effectiveFrom,
      });
      toast("Tariff saved");
      setAddTariffOpen(false);
    } catch {
      // Shown in the dialog from the mutation's error.
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/beds">
          <Button variant="ghost">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to the bed board
          </Button>
        </Link>
      </div>

      <PageHeader
        title="Wards, beds and tariffs"
        description="Wards, rooms and beds, and what a day in each kind of bed costs."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={() => setAddWardOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5" />
              Add ward
            </Button>
            <Button variant="secondary" onClick={() => setAddTariffOpen(true)}>
              <PlusCircle className="h-4 w-4 mr-1.5" />
              Set bed tariff
            </Button>
          </div>
        }
      />

      {/* Daily Tariffs Card */}
      <Card
        title="Daily bed charges"
        description="Added to an inpatient's running bill for each midnight in a bed of that type."
        action={
          <Button variant="secondary" size="sm" onClick={() => setAddTariffOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Change a tariff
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
              header: "Bed type",
              cell: (row) => (
                <span className="font-medium text-ink">{BED_TYPE_LABELS[row.bedType]}</span>
              ),
            },
            {
              key: "dailyRate",
              header: "Per day",
              cell: (row) => <span className="font-mono font-medium">{rupees(row.dailyRateMinor)}</span>,
            },
            {
              key: "taxPercent",
              header: "GST %",
              cell: (row) => <span className="font-mono">{row.taxPercent}%</span>,
            },
            {
              key: "effectiveFrom",
              header: "From",
              cell: (row) => <span className="font-mono text-ink-muted">{formatDay(row.effectiveFrom)}</span>,
            },
            {
              key: "status",
              header: "Status",
              cell: (row) =>
                row.effectiveTo ? (
                  <StatusPill tone="neutral">Ended {formatDay(row.effectiveTo)}</StatusPill>
                ) : (
                  <StatusPill tone="success">In use</StatusPill>
                ),
            },
          ]}
        />
      </Card>

      {/* Wards & Rooms Section */}
      <Card
        title="Wards and rooms"
        description="Where the beds are. A ward can be kept for men or for women."
        action={
          <Button variant="primary" size="sm" onClick={() => setAddWardOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Add ward
          </Button>
        }
      >
        <DataTable<WardSummary>
          rows={wards}
          rowKey={(r) => r.id}
          loading={wardsLoading}
          emptyMessage="No wards yet. Add the first ward."
          columns={[
            {
              key: "ward",
              header: "Ward",
              cell: (row) => (
                <div>
                  <span className="font-medium text-ink">{row.name}</span>
                  {row.description && <p className="text-caption text-ink-muted">{row.description}</p>}
                </div>
              ),
            },
            {
              key: "floor",
              header: "Floor",
              cell: (row) => row.floor ?? "—",
            },
            {
              key: "gender",
              header: "Takes",
              // Admission refuses a patient of the other gender in a one-gender ward.
              cell: (row) => (
                <Select
                  aria-label={`Who ${row.name} takes`}
                  value={row.gender ?? ""}
                  disabled={updateWardMutation.isPending}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    const gender = e.target.value as WardGender | "";
                    updateWardMutation.mutate(
                      { id: row.id, input: { gender: gender || null } },
                      { onSuccess: () => toast(`${row.name}: ${WARD_GENDER_LABELS[gender].toLowerCase()}`) },
                    );
                  }}
                >
                  {Object.entries(WARD_GENDER_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              ),
            },
            {
              key: "roomsCount",
              header: "Rooms",
              cell: (row) => `${row.roomCount} rooms`,
            },
            {
              key: "bedsCount",
              header: "Beds",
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
              header: "",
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
                    Add room
                  </Button>
                  {row.rooms[0] && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const firstRoom = row.rooms[0];
                        if (!firstRoom) return;
                        setAddBedRoomId(firstRoom.id);
                        setBedForm({ code: "", bedType: "GENERAL", notes: "" });
                      }}
                    >
                      <Bed className="h-3.5 w-3.5 mr-1" />
                      Add bed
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
        title="Add ward"
        description="A ward holds rooms, and rooms hold beds."
      >
        <form onSubmit={handleSaveWard} className="space-y-4">
          {createWardMutation.error && (
            <Alert tone="critical" title="Ward not created">
              {createWardMutation.error.message}
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name" required htmlFor="ward-name">
              <Input
                id="ward-name"
                maxLength={100}
                required
                value={wardForm.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setWardForm({ ...wardForm, name: e.target.value })
                }
                placeholder="e.g. Female surgical ward"
              />
            </Field>
            <Field label="Code" required hint="Short and unique, for example GW-F." htmlFor="ward-code">
              <Input
                id="ward-code"
                maxLength={20}
                required
                value={wardForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setWardForm({ ...wardForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. FSW"
              />
            </Field>
          </div>

          <Field label="Floor (optional)" htmlFor="ward-floor">
            <Input
              id="ward-floor"
              maxLength={50}
              value={wardForm.floor}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setWardForm({ ...wardForm, floor: e.target.value })
              }
              placeholder="e.g. Second floor, west wing"
            />
          </Field>

          <Field label="Takes" htmlFor="ward-gender" hint="A ward for one gender refuses admissions of the other.">
            <Select
              id="ward-gender"
              value={wardForm.gender}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setWardForm({ ...wardForm, gender: e.target.value as WardGender | "" })}
            >
              {Object.entries(WARD_GENDER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Description (optional)" htmlFor="ward-desc">
            <Input
              id="ward-desc"
              maxLength={500}
              value={wardForm.description}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setWardForm({ ...wardForm, description: e.target.value })
              }
              placeholder="e.g. Nursing station by the lift"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddWardOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createWardMutation.isPending}>
              {createWardMutation.isPending ? "Adding…" : "Add ward"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Room Dialog */}
      <Dialog
        open={Boolean(addRoomWardId)}
        onClose={() => setAddRoomWardId(null)}
        title="Add room"
        description="A room in this ward. Add its beds next."
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          {createRoomMutation.error && (
            <Alert tone="critical" title="Room not created">
              {createRoomMutation.error.message}
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name" required htmlFor="room-name">
              <Input
                id="room-name"
                maxLength={100}
                required
                value={roomForm.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRoomForm({ ...roomForm, name: e.target.value })
                }
                placeholder="e.g. Room 201"
              />
            </Field>
            <Field label="Code" required htmlFor="room-code">
              <Input
                id="room-code"
                maxLength={20}
                required
                value={roomForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRoomForm({ ...roomForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. R-201"
              />
            </Field>
          </div>

          <Field label="Kind of room (optional)" htmlFor="room-type">
            <Input
              id="room-type"
              maxLength={50}
              value={roomForm.roomType}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRoomForm({ ...roomForm, roomType: e.target.value })
              }
              placeholder="e.g. General, deluxe or isolation"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddRoomWardId(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createRoomMutation.isPending}>
              {createRoomMutation.isPending ? "Adding…" : "Add room"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Bed Dialog */}
      <Dialog
        open={Boolean(addBedRoomId)}
        onClose={() => setAddBedRoomId(null)}
        title="Add bed"
        description="A bed in this room. A bed that is taken out of use is switched off, never deleted."
      >
        <form onSubmit={handleSaveBed} className="space-y-4">
          {createBedMutation.error && (
            <Alert tone="critical" title="Bed not added">
              {createBedMutation.error.message}
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Bed code" required hint="What staff call the bed, for example 201-A." htmlFor="bed-code">
              <Input
                id="bed-code"
                maxLength={20}
                required
                value={bedForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setBedForm({ ...bedForm, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g. B-201-A"
              />
            </Field>

            <Field label="Bed type" required htmlFor="bed-type">
              <Select
                id="bed-type"
                value={bedForm.bedType}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setBedForm({ ...bedForm, bedType: e.target.value as BedType })}
              >
                {BED_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {BED_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Notes (optional)" htmlFor="bed-notes">
            <Input
              id="bed-notes"
              maxLength={500}
              value={bedForm.notes}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setBedForm({ ...bedForm, notes: e.target.value })
              }
              placeholder="e.g. Oxygen point, motorised backrest"
            />
          </Field>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" type="button" onClick={() => setAddBedRoomId(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={createBedMutation.isPending}>
              {createBedMutation.isPending ? "Adding…" : "Add bed"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Set Tariff Dialog */}
      <Dialog
        open={addTariffOpen}
        onClose={() => setAddTariffOpen(false)}
        title="Set bed tariff"
        description="The charge per day for this bed type, from the date you choose. Bills already made keep their old rate."
      >
        <form onSubmit={handleSaveTariff} className="space-y-4">
          {(tariffError || createTariffMutation.error) && (
            <Alert tone="critical" title="Tariff not saved">
              {tariffError ?? createTariffMutation.error?.message}
            </Alert>
          )}
          <Field label="Bed type" required htmlFor="tariff-type">
            <Select
              id="tariff-type"
              value={tariffForm.bedType}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTariffForm({ ...tariffForm, bedType: e.target.value as BedType })}
            >
              {BED_TYPES.map((type) => (
                <option key={type} value={type}>
                  {BED_TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Per day (₹)" required htmlFor="tariff-rate">
              <Input
                id="tariff-rate"
                inputMode="decimal"
                required
                value={tariffForm.dailyRate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTariffForm({ ...tariffForm, dailyRate: e.target.value })
                }
              />
            </Field>

            <Field label="GST (%)" required htmlFor="tariff-tax">
              <Input
                id="tariff-tax"
                type="number"
                min="0"
                max="28"
                step="1"
                required
                value={tariffForm.taxPercent}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTariffForm({ ...tariffForm, taxPercent: e.target.value })
                }
              />
            </Field>
          </div>

          <Field label="From" required htmlFor="tariff-date">
            <DatePicker
              id="tariff-date"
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
              {createTariffMutation.isPending ? "Saving…" : "Save tariff"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

