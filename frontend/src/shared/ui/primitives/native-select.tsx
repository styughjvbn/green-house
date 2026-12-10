import * as React from "react";
import { cn } from "@/shared/lib/cn";
import { controlClassName } from "./input";

/**
 * Native select keeps the OS picker, which is easier on touch devices and for
 * older users than a custom listbox.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(controlClassName, "h-10", className)}
      {...props}
    />
  );
}

export { NativeSelect };
