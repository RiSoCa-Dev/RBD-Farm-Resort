import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary: "bg-royal text-white shadow-soft hover:bg-royal-600",
        book: "bg-sun text-navy shadow-soft hover:bg-gold hover:shadow-lift",
        navy: "bg-navy text-white hover:bg-navy-900",
        outline: "border border-line bg-white text-navy hover:border-royal hover:text-royal",
        ghost: "text-navy hover:bg-pale",
        danger: "bg-danger text-white hover:bg-red-800",
        "danger-outline": "border border-red-200 bg-white text-danger hover:bg-danger-50",
        success: "bg-success text-white hover:bg-green-800",
        link: "rounded-none px-0 text-royal underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-5 text-sm",
        lg: "h-12 px-7 text-base",
        icon: "size-9",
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
