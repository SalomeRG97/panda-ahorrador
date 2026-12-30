import React from 'react';

interface CategoryIconProps {
  icon?: string | null;
  fallback?: string;
  className?: string;
}

/**
 * Renderiza de forma compatible tanto emojis ('🏠', '🍔', '🐼') como identificadores
 * FontAwesome guardados previamente ('fa-tv', 'fa-house', 'fa-solid fa-box').
 */
export const CategoryIcon: React.FC<CategoryIconProps> = ({
  icon,
  fallback = '🏷️',
  className,
}) => {
  const raw = (icon || '').trim();
  if (!raw) {
    return <span className={className}>{fallback}</span>;
  }

  if (/^(fa-[a-z0-9-]+|fa-(solid|regular|brands)\s+fa-[a-z0-9-]+)$/i.test(raw)) {
    const faClass = raw.startsWith('fa-solid') || raw.startsWith('fa-regular') || raw.startsWith('fa-brands')
      ? raw
      : `fa-solid ${raw}`;
    return <i className={`${faClass}${className ? ` ${className}` : ''}`} aria-hidden="true"></i>;
  }

  return <span className={className}>{raw}</span>;
};
