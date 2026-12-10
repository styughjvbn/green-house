import * as React from "react";
import { cn } from "@/shared/lib/cn";

/** Shared control surface for text inputs, native selects and textareas. */
const controlClassName =
  "w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm font-normal text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/30";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(controlClassName, "h-10", className)}
      {...props}
    />
  );
}

export { Input, controlClassName };
