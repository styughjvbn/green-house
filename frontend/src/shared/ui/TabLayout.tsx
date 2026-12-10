import type { ReactNode } from "react";

const defaultColumns = "lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]";

export function TabLayout({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex h-full min-h-0 flex-col gap-3 ${className}`}>
      {children}
    </div>
  );
}

export function TabStack({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex h-full min-h-0 flex-col gap-3 ${className}`}>
      {children}
    </div>
  );
}

export function TabSplit({
  children,
  columns = defaultColumns,
  gap = "gap-3",
}: {
  children: ReactNode;
  columns?: string;
  gap?: string;
}) {
  return (
    <div className={`grid min-h-0 min-w-0 flex-1 ${gap} ${columns}`}>
      {children}
    </div>
  );
}

export function TabError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }

  return (
    <p className="rounded-md border border-destructive-border bg-destructive-soft px-3 py-2 text-sm font-semibold text-destructive">
      {message}
    </p>
  );
}
