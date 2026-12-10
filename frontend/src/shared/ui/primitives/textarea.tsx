import * as React from "react";
import { cn } from "@/shared/lib/cn";
import { controlClassName } from "./input";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(controlClassName, "min-h-20 py-2", className)}
      {...props}
    />
  );
}

export { Textarea };
