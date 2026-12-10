"use client";

import { useUpdateUser } from "@/features/auth";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox } from "@/shared/components/field";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { useUpdateStaff } from "../hooks/use-staff";
import type { StaffProfile } from "../types";

// Marking staff inactive can also deactivate their login, so they cannot keep using Hospital.
export function StaffStatusDialog({ staff, open, onClose }: { staff: StaffProfile; open: boolean; onClose: () => void }) {
  const update = useUpdateStaff(staff.id);
  const updateUser = useUpdateUser();
  const canDeactivateLogin = usePermission("users.deactivate");
  const loginActive = !!staff.user?.isActive;
  const [alsoLogin, setAlsoLogin] = useState(true);
  const deactivating = staff.isActive;
  const error = [update.error, updateUser.error].find((e) => e instanceof ApiError) as ApiError | undefined;

  const confirm = () => {
    update.mutate(
      { isActive: !staff.isActive, version: staff.version },
      {
        onSuccess: () => {
          if (deactivating && loginActive && alsoLogin && canDeactivateLogin && staff.user) {
            updateUser.mutate({ id: staff.user.id, values: { isActive: false }, version: staff.user.version }, { onSuccess: onClose });
          } else onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={deactivating ? `Mark ${staff.fullName} inactive?` : `Mark ${staff.fullName} active?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={deactivating ? "danger" : "primary"} disabled={update.isPending || updateUser.isPending} onClick={confirm}>
            {deactivating ? "Mark inactive" : "Mark active"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="critical" title="Not changed">{error.message}</Alert>}
        <p>
          {deactivating
            ? "They no longer appear in staff lists for new work. Their records are kept."
            : "They appear in staff lists again. Their login, if any, is not reactivated automatically."}
        </p>
        {deactivating && loginActive && canDeactivateLogin && (
          <Checkbox
            id="also-login"
            checked={alsoLogin}
            onChange={(e) => setAlsoLogin(e.target.checked)}
            label={`Also deactivate their login (${staff.user!.email})`}
            description="They are logged out at once. Recommended when someone leaves."
          />
        )}
      </div>
    </Dialog>
  );
}
