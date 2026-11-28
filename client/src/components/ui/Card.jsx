export function Card({ children, className = '', as: Component = 'div', ...props }) {
  return (
    <Component
      className={`rounded-2xl bg-[#111614] border border-white/[0.07] ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}
