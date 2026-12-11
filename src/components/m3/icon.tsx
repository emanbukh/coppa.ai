import { cn } from "@/lib/utils";

interface IconProps {
  name: string;
  size?: 18 | 20 | 24 | 40 | 48;
  weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700;
  fill?: boolean;
  className?: string;
  label?: string;
}

export function Icon({ name, size = 24, weight = 400, fill = false, className, label }: IconProps) {
  return (
    <span
      className={cn("material-symbols-rounded select-none overflow-hidden", className)}
      style={{
        fontSize: `${size}px`,
        width: `${size}px`,
        height: `${size}px`,
        lineHeight: `${size}px`,
        fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${size}`,
      }}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    >
      {name}
    </span>
  );
}
