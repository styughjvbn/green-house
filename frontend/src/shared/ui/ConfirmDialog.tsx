"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "destructive";
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

type PendingConfirm = ConfirmOptions & { resolve: (value: boolean) => void };

/**
 * Promise-based replacement for window.confirm. The dialog stacks above other
 * Radix dialogs, so it can be opened while a form dialog is still open.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const settle = useCallback((value: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(value);
  }, []);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        // A newer request supersedes one still waiting for an answer.
        pendingRef.current?.resolve(false);
        const next = { ...options, resolve };
        pendingRef.current = next;
        setPending(next);
      }),
    [],
  );

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={pending != null}
        onOpenChange={(open) => {
          if (!open) settle(false);
        }}
      >
        {pending ? (
          <DialogContent
            className="z-[1501] max-w-sm rounded-md p-5"
            overlayClassName="z-[1500]"
            showCloseButton={false}
            {...(pending.description ? {} : { "aria-describedby": undefined })}
          >
            <DialogHeader className="pr-0">
              <DialogTitle className="text-base font-bold text-foreground">
                {pending.title}
              </DialogTitle>
              {pending.description ? (
                <DialogDescription className="text-sm whitespace-pre-line text-muted-foreground">
                  {pending.description}
                </DialogDescription>
              ) : null}
            </DialogHeader>
            <DialogFooter className="mt-5">
              <Button variant="outline" onClick={() => settle(false)}>
                {pending.cancelLabel ?? "취소"}
              </Button>
              <Button
                variant={
                  pending.tone === "destructive" ? "destructive" : "default"
                }
                onClick={() => settle(true)}
              >
                {pending.confirmLabel ?? "확인"}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error("ConfirmProvider가 없습니다.");
  }
  return confirm;
}

export const DISCARD_DRAFT_CONFIRM: ConfirmOptions = {
  title: "작성 중인 내용을 버리고 닫을까요?",
  description: "입력한 내용은 저장되지 않습니다.",
  confirmLabel: "닫기",
  tone: "destructive",
};
