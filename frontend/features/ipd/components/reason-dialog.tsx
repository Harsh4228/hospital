'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert } from '@/shared/components/alert';
import { Button } from '@/shared/components/button';
import { Dialog } from '@/shared/components/dialog';
import { Field, Input } from '@/shared/components/field';
import { reasonSchema, type ReasonValues } from '../schemas/ipd-schemas';

interface ReasonDialogProps {
  id: string;
  title: string;
  description: string;
  label: string;
  confirm: string;
  pending: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

// A change to the chart that keeps the record and asks why: a note entered in error, a medicine
// stopped. Rendered only while open, so each opening starts with an empty reason.
export function ReasonDialog({ id, title, description, label, confirm, pending, error, onConfirm, onClose }: ReasonDialogProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ReasonValues>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: '' } });
  const submit = handleSubmit(({ reason }) => onConfirm(reason));
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" form={id} disabled={pending}>
            {pending ? 'Saving…' : confirm}
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={submit} noValidate className="flex flex-col gap-3">
        {error && (
          <Alert tone="critical" title="Not saved">
            {error}
          </Alert>
        )}
        <Field label={label} htmlFor={`${id}-reason`} required error={errors.reason?.message}>
          <Input id={`${id}-reason`} invalid={!!errors.reason} {...register('reason')} />
        </Field>
      </form>
    </Dialog>
  );
}
