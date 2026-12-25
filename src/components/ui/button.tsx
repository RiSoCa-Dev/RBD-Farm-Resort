import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary: "bg-palm text-white shadow-soft hover:bg-palm-600",
        book: "bg-champagne text-forest shadow-soft hover:bg-gold hover:shadow-lift",
        navy: "bg-forest text-white hover:bg-forest-900",
        outline: "border border-line bg-white text-forest hover:border-palm hover:text-palm",
        ghost: "text-forest hover:bg-ivory",
        glass: "glass hover:bg-midnight/70",
        danger: "bg-danger text-white hover:bg-red-800",
        "danger-outline": "border border-red-200 bg-white text-danger hover:bg-danger-50",
        success: "bg-success text-white hover:bg-green-800",
        link: "rounded-none px-0 text-palm underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-9 px-3.5 text-xs",
        md: "h-11 px-5 text-sm",
        lg: "h-13 px-7 text-base",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
