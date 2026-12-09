import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <div
      id={id}
      className={`rounded-2xl border border-gray-200/80 dark:border-zinc-800 bg-white dark:bg-[#181a1d] p-5 sm:p-6 shadow-[0_1px_2px_rgba(17,24,39,0.03)] ${className}`}
    >
      {children}
    </div>
  );
}

type BadgeTone = 'green' | 'amber' | 'red' | 'neutral' | 'blue';
const BADGE_STYLES: Record<BadgeTone, string> = {
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
  neutral: 'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-300',
};

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${BADGE_STYLES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const tone: BadgeTone =
    status === 'Approved' ? 'green'
      : status === 'Rejected' ? 'red'
        : status === 'Pending' ? 'amber'
          : status === 'SupApproved' ? 'blue'
            : 'neutral';
  return (
    <Badge tone={tone}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label ?? status}
    </Badge>
  );
}

type BtnVariant = 'primary' | 'ghost' | 'danger' | 'approve' | 'link';
const BTN_STYLES: Record<BtnVariant, string> = {
  primary: 'bg-[#046a38] text-white border-[#046a38] hover:bg-[#03532c] dark:bg-emerald-600 dark:border-emerald-600 dark:hover:bg-emerald-700',
  ghost: 'bg-white dark:bg-[#181a1d] text-gray-800 dark:text-gray-200 border-gray-200 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-800',
  danger: 'bg-red-600 text-white border-red-600 hover:bg-red-700',
  approve: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
  link: 'bg-transparent border-transparent text-[#046a38] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-zinc-800 px-2 py-1',
};

export function Button({
  variant = 'ghost',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  const pad = variant === 'link' ? 'text-xs' : size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-xs';
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${pad} ${BTN_STYLES[variant]} ${className}`}
    />
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight text-gray-900 dark:text-gray-100 m-0">{title}</h2>
        {subtitle ? <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export const INPUT_CLS =
  'w-full rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-[13px] text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:border-[#046a38] focus:outline-none focus:ring-2 focus:ring-[#046a38]/15 transition';

export const SELECT_CLS =
  'rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-gray-800 dark:text-gray-100 focus:border-[#046a38] focus:outline-none cursor-pointer';
