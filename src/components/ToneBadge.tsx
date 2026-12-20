import type { ReactNode } from 'react';

export type BadgeTone = 'slate' | 'blue' | 'amber' | 'indigo' | 'emerald';

const TONE_CLASSES: Record<BadgeTone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200/80',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200/80',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200/90',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  slate: 'bg-slate-400',
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-500',
};

interface ToneBadgeProps {
  tone: BadgeTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

export function ToneBadge({ tone, children, dot = false, className = '' }: ToneBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_CLASSES[tone]}`} />}
      {children}
    </span>
  );
}
