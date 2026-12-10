export function SectionTitle({ children }: { children: string }) {
  return <h3 className="text-sm font-bold text-[#26352b]">{children}</h3>;
}

export function EmptyText({ children }: { children: string }) {
  return <p className="mt-3 text-xs text-[#5c6a60]">{children}</p>;
}

export function LoadingMessage() {
  return (
    <p className="rounded-md bg-muted p-3 text-xs text-[#5c6a60]">
      실행 내역 확인 중
    </p>
  );
}

export function ErrorMessage({ children }: { children: string }) {
  return (
    <p className="rounded-md border border-[#e2b5aa] bg-[#fff8f6] p-3 text-xs font-semibold text-[#a33a24]">
      {children}
    </p>
  );
}
