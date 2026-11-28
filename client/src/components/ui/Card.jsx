export function Card({ children, className = '', as: Component = 'div', ...props }) {
  return (
    <Component
      className={`rounded-2xl bg-[#121215] border border-white/[0.08] border-t-white/[0.12] ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}
