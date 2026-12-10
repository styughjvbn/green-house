"use client";

import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";

export function InventoryDialogShell({
  children,
  className,
  title,
  onClose,
}: {
  children: ReactNode;
  className?: string;
  title: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className={cn(
          "max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto rounded-md p-5",
          className,
        )}
      >
        <DialogHeader>
          <DialogTitle className="text-base font-bold">{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
