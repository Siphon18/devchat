import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils";

// eslint-disable-next-line react-refresh/only-export-components
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold cursor-pointer select-none transition-[background-color,border-color,color,box-shadow,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:duration-[160ms] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cobalt focus-visible:outline-offset-2",
  {
    variants: {
      variant: {
        primary:
          "bg-cobalt text-white border border-cobalt hover:bg-cobalt-hover hover:border-cobalt-hover shadow-xs",
        secondary:
          "bg-paper-elevated text-ink-primary border border-paper-border-hi hover:bg-paper-inset hover:border-ink-muted shadow-xs",
        dark:
          "bg-ink-primary text-paper-bg border border-ink-primary hover:bg-[#23252C] dark:hover:bg-[#E2E0D8]",
        ghost:
          "bg-transparent text-ink-secondary border border-transparent hover:bg-paper-hover hover:text-ink-primary",
        danger:
          "bg-signal-red text-white border border-signal-red hover:bg-[#991B1B]",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export function Button({ className, variant, size, ref, ...props }) {
  return (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
