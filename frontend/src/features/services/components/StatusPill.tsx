interface StatusPillProps {
  label: string;
  className: string;
}

const StatusPill = ({ label, className }: StatusPillProps) => (
  <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>
    {label}
  </span>
);

export default StatusPill;
