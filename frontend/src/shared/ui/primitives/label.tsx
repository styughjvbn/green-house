import * as React from "react";
import { cn } from "@/shared/lib/cn";

function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "text-xs font-semibold text-foreground-subtle peer-disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export { Label };
