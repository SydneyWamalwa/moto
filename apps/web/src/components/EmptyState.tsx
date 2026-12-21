import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center animate-fadeUp">
      <span className="mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-moto-600/15 text-moto-500"><Icon className="h-8 w-8" /></span>
      <h3 className="font-display text-xl font-bold">{title}</h3>
      {children && <div className="mt-2 text-sm text-ink-400">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
