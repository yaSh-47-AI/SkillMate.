import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-[#6366F1] text-white hover:bg-[#4F46E5] active:scale-[0.98] font-semibold',
  secondary:
    'bg-[#18181B] text-[#FAFAFA] border border-white/[0.08] border-t-white/[0.12] hover:border-white/[0.16] hover:bg-[#222227] active:scale-[0.98] font-medium',
  ghost:
    'bg-transparent text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] active:scale-[0.98] font-medium',
  danger:
    'bg-[#F87171]/12 text-[#F87171] border border-[#F87171]/25 hover:bg-[#F87171]/20 active:scale-[0.98] font-medium',
};

const SIZES = {
  sm: 'min-h-[38px] px-3.5 py-2 text-xs',
  md: 'min-h-[44px] px-4.5 py-2.5 text-sm',
  lg: 'min-h-[48px] px-6 py-3 text-sm',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center gap-2 rounded-full transition duration-150 select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
