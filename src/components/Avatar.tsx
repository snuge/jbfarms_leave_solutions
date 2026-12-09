import { initials } from '../lib/core';

interface AvatarProps {
  name?: string;
  photo?: string | null;
  size?: number;
  fontSize?: number;
  className?: string;
  id?: string;
}

export function Avatar({ name = '?', photo, size = 34, fontSize = 11.5, className = '', id }: AvatarProps) {
  return (
    <div
      id={id}
      style={{ width: size, height: size, fontSize }}
      className={`rounded-full shrink-0 overflow-hidden grid place-items-center font-semibold bg-[#046a38] text-white dark:bg-emerald-500 dark:text-emerald-950 ${className}`}
    >
      {photo ? (
        <img src={photo} alt={name} className="w-full h-full object-cover block" />
      ) : (
        initials(name || '?')
      )}
    </div>
  );
}
