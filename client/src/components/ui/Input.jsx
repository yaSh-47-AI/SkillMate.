import { useId, useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';

export function Input({
  id,
  name,
  label,
  hint,
  error,
  type = 'text',
  showPasswordToggle = false,
  className = '',
  inputClassName = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const [revealed, setRevealed] = useState(false);

  const effectiveType =
    showPasswordToggle && type === 'password'
      ? revealed
        ? 'text'
        : 'password'
      : type;

  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
        >
          {label}
        </label>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-[#71717A] leading-snug">
          {hint}
        </p>
      )}
      <div className="relative">
        <input
          id={inputId}
          name={name || inputId}
          type={effectiveType}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={`studio-input w-full min-h-[44px] rounded-xl bg-[#09090B] border ${
            error ? 'border-[#F87171]' : 'border-white/[0.08] focus:border-[#6366F1]/80'
          } px-3.5 py-2.5 text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] transition-colors duration-150 ${
            showPasswordToggle ? 'pr-11' : ''
          } ${inputClassName}`}
          {...props}
        />
        {showPasswordToggle && type === 'password' && (
          <button
            type="button"
            onClick={() => setRevealed((prev) => !prev)}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            aria-pressed={revealed}
            className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
          >
            {revealed ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {error && (
        <p
          id={errorId}
          className="flex items-center gap-1.5 text-xs text-[#F87171] leading-snug"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
