"use client";
import * as React from "react";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import type { ActionState } from "@/lib/utils";

export function SubmitButton({ children, pendingText, ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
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
  const [state, formAction] = useActionState(action, null);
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

  return (
    <ErrorsContext.Provider value={state?.errors ?? {}}>
      <form ref={ref} action={formAction} className={className} noValidate>
        {showMessage && state && !state.ok ? (
          <div className="mb-4">
            <FormMessage state={state} />
          </div>
        ) : null}
        {typeof children === "function" ? children(state) : children}
      </form>
    </ErrorsContext.Provider>
  );
}
