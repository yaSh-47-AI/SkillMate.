function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SIZES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
};

export function Avatar({ name, src, online = false, size = 'md', className = '' }) {
  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name || 'Student avatar'}
          className={`${SIZES[size] || SIZES.md} rounded-full object-cover border border-white/[0.09] bg-[#171D1A]`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`${SIZES[size] || SIZES.md} rounded-full bg-[#171D1A] border border-white/[0.09] flex items-center justify-center font-semibold text-[#C5D9A9] select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#34D399] ring-2 ring-[#111614]"
        />
      )}
    </div>
  );
}
