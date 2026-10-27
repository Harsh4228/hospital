"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { ApiError } from "@/shared/lib/api-client";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useUpdatePatient } from "../hooks/use-patients";
import { emptyPatientDetails, formToPatientBody, patientDetailsSchema, patientToForm, type PatientDetailsForm } from "../schemas/patient-schemas";
import type { Patient } from "../types";
import { PatientDetailsFields } from "./patient-details-fields";

const FORM_FIELDS = Object.keys(emptyPatientDetails);

export function EditPatientDialog({ patient, open, onClose }: { patient: Patient; open: boolean; onClose: () => void }) {
  const update = useUpdatePatient(patient.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PatientDetailsForm>({ resolver: zodResolver(patientDetailsSchema), values: patientToForm(patient) });

  const onSubmit = handleSubmit((values) => {
    if (values.idProofType && !values.idProofNumber && values.idProofType !== patient.idProof?.type) {
      setError("idProofNumber", { message: "Enter the number for the new type of ID" });
      return;
    }
    setFormError(null);
    update.mutate({ ...formToPatientBody(values, patient), version: patient.version }, {
      onSuccess: () => {
        onClose();
        toast("Patient details saved");
      },
      onError: (error) => {
        if (error instanceof ApiError && error.fieldErrors()["idProof.number"]) setError("idProofNumber", { message: error.fieldErrors()["idProof.number"] });
        setFormError(applyApiErrors(error, setError, FORM_FIELDS));
      },
    });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Edit details of ${patient.fullName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-patient-form" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id="edit-patient-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <PatientDetailsFields register={register} control={control} errors={errors} existingIdProofLast4={patient.idProof?.last4} />
      </form>
    </Dialog>
  );
}
