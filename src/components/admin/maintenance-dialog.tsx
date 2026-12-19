"use client";
import { useState } from "react";
import { Wrench, X } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cancelMaintenance, scheduleMaintenance } from "@/server/actions/bookings";

export function MaintenanceDialog({ pools, defaultPool, defaultDate }: { pools: { id: string; name: string }[]; defaultPool?: string; defaultDate: string }) {
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setConflict(false);
      }}
      wide
      title="Block a pool or schedule maintenance"
      description="Blocked periods can't be booked. If confirmed or pending bookings overlap, you'll be asked how they will be handled."
      trigger={
        <Button variant="outline">
          <Wrench /> Block / maintenance
        </Button>
      }
    >
      <ActionForm
        action={async (prev, fd) => {
          const result = await scheduleMaintenance(prev, fd);
          if (result && !result.ok && result.data?.conflict) setConflict(true);
          return result;
        }}
        onSuccess={() => setOpen(false)}
        className="grid gap-4 sm:grid-cols-2"
      >
        <SelectField name="poolId" label="Pool" defaultValue={defaultPool ?? pools[0]?.id}>
          {pools.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </SelectField>
        <SelectField name="kind" label="Type" defaultValue="maintenance">
          <option value="maintenance">Maintenance</option>
          <option value="blocked">Blocked (private use / closed)</option>
        </SelectField>
        <TextField name="startDate" label="From date" type="date" defaultValue={defaultDate} />
        <TextField name="startTime" label="From time" type="time" defaultValue="00:00" />
        <TextField name="endDate" label="To date" type="date" defaultValue={defaultDate} />
        <TextField name="endTime" label="To time" type="time" defaultValue="23:59" />
        <TextAreaField name="reason" label="Reason" rows={2} required className="sm:col-span-2" />
        {conflict ? (
          <TextAreaField
            name="resolution"
            label="Resolution for affected bookings"
            hint="Describe how the overlapping guests will be handled (moved, refunded, contacted). This is recorded in the audit log."
            rows={3}
            className="sm:col-span-2"
          />
        ) : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving…">{conflict ? "Schedule with resolution" : "Schedule"}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function CancelMaintenanceButton({ id }: { id: string }) {
  return (
    <ActionForm action={cancelMaintenance} showMessage={false}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="ghost" size="sm" aria-label="Remove block" pendingText="…">
        <X /> Remove
      </SubmitButton>
    </ActionForm>
  );
}
