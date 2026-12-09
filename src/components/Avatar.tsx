import type { CSSProperties } from 'react';
import { initials } from '../lib/core';

interface AvatarProps {
  name?: string;
  photo?: string | null;
  size?: number;
  fontSize?: number;
  className?: string;
  id?: string;
  style?: CSSProperties;
}

export function Avatar({ name = '?', photo, size, fontSize, className = 'avatar', id, style }: AvatarProps) {
  const s: CSSProperties = {
    ...(size ? { width: size, height: size, flex: `0 0 ${size}px` } : {}),
    ...(fontSize ? { fontSize } : {}),
    ...style,
  };
  return (
    <div className={className} id={id} style={s}>
      {photo ? (
        <img
          src={photo}
          alt={name}
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', display: 'block' }}
        />
      ) : (
        initials(name || '?')
      )}
    </div>
  );
}
