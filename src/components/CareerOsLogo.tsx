import React from 'react';

interface CareerOsLogoProps {
  variant?: 'full' | 'compact';
  theme?: 'light' | 'dark' | 'mono';
  showParentBrand?: boolean;
  className?: string;
}

export const CareerOsLogo: React.FC<CareerOsLogoProps> = ({
  variant = 'full',
  theme = 'light',
  showParentBrand = true,
  className = '',
}) => {
  const isMono = theme === 'mono';
  const isDark = theme === 'dark';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 select-none ${className}`}>
      <div
        className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
          isMono
            ? 'bg-slate-900 text-white'
            : 'bg-gradient-to-br from-[#FF8C5A] via-[#FF7A45] to-[#EA580C] text-white'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" className="h-5 w-5" fill="none">
          <path
            d="M27.5 13C25.3 11 22.4 9.8 19.2 9.8C12.7 9.8 7.5 15 7.5 21.5C7.5 28 12.7 33.2 19.2 33.2C22.8 33.2 26 31.6 28.2 29"
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M17.5 23.8L25 16.3L31.8 10.5"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32.2" cy="10.2" r="2.4" fill="currentColor" />
        </svg>
      </div>

      {variant === 'full' && (
        <div className="min-w-0">
          <span
            className={`font-display text-lg font-bold tracking-tight whitespace-nowrap block leading-none ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            Career <span className={isMono ? '' : 'text-[#EA580C]'}>OS</span>
          </span>
          {showParentBrand && (
            <span
              className={`mt-0.5 block text-[10px] font-medium tracking-wide whitespace-nowrap leading-none ${
                isDark ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              A product by SRP AI LABS
            </span>
          )}
        </div>
      )}
    </div>
  );
};
