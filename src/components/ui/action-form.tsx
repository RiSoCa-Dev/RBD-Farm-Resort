"use client";
import * as React from "react";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import type { ActionState } from "@/lib/utils";

const PendingContext = React.createContext(false);

export function SubmitButton({ children, pendingText, disabled, ...props }: ButtonProps & { pendingText?: string }) {
  const status = useFormStatus();
  const formPending = React.useContext(PendingContext);
  const pending = status.pending || formPending;
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending} {...props}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending ? (pendingText ?? children) : children}
    </Button>
  );
}

const ErrorsContext = React.createContext<Record<string, string>>({});
export function useFieldError(name: string) {
  return React.useContext(ErrorsContext)[name];
}

/**
 * Wraps a server action with pending state, inline validation errors and a
 * toast on completion. Server actions return ActionState and never throw for
 * expected errors.
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  resetOnSuccess = false,
  showMessage = true,
  successToast = true,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode | ((state: ActionState) => React.ReactNode);
  className?: string;
  onSuccess?: (state: NonNullable<ActionState>) => void;
  resetOnSuccess?: boolean;
  showMessage?: boolean;
  successToast?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const handled = useRef<ActionState>(null);

  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) {
      if (successToast && state.message) toast.success(state.message);
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    } else if (state.message && !showMessage) {
      toast.error(state.message);
    }
  }, [state, onSuccess, resetOnSuccess, showMessage, successToast]);

  // React clears a form after its action runs. Submitting by hand keeps what the person typed when something needs fixing.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => formAction(data));
  };

  return (
    <ErrorsContext.Provider value={state?.errors ?? {}}>
     <PendingContext.Provider value={pending}>
      <form ref={ref} action={formAction} onSubmit={submit} className={className} noValidate>
        {showMessage && state && !state.ok ? (
          <div className="mb-4">
            <FormMessage state={state} />
          </div>
        ) : null}
        {typeof children === "function" ? children(state) : children}
      </form>
     </PendingContext.Provider>
    </ErrorsContext.Provider>
  );
}
