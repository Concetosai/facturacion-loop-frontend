import React from 'react';

interface BrandLogoProps {
  variant?: 'horizontal' | 'compact' | 'isotipo';
  surface?: 'dark' | 'light';
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Official FacturacionLoop Identity System.
 * Minimalist dual-orbit infinity symbol connecting the business owner and their accounting firm.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  surface = 'dark',
  showSubtitle = false,
  className = '',
}) => {
  const titleColor = surface === 'dark' ? 'text-[#F2F7F5]' : 'text-[#071A19]';
  const subtitleColor = surface === 'dark' ? 'text-[#D9E8E2]/70' : 'text-[#172322]/65';
  const outerStroke = surface === 'dark' ? '#D9E8E2' : '#102B29';

  const Isotipo = (
    <svg
      viewBox="0 0 64 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={variant === 'isotipo' ? 'w-9 h-6 shrink-0' : 'w-10 h-6 shrink-0'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="flLoopAqua" x1="4" y1="6" x2="60" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9C0" />
          <stop offset="55%" stopColor="#55D6B0" />
          <stop offset="100%" stopColor="#2FA889" />
        </linearGradient>
        <linearGradient id="flLoopMetal" x1="10" y1="34" x2="54" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={outerStroke} stopOpacity="0.9" />
          <stop offset="50%" stopColor="#55D6B0" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#C6A66B" stopOpacity="0.9" />
        </linearGradient>
      </defs>

      {/* Primary intertwined orbital infinity ribbon (Empresario <-> Despacho) */}
      <path
        d="M18.5 8C11.596 8 6 13.373 6 20C6 26.627 11.596 32 18.5 32C25.9 32 29.5 24.2 32 20C34.5 15.8 38.1 8 45.5 8C52.404 8 58 13.373 58 20C58 26.627 52.404 32 45.5 32C39.6 32 36.1 27.6 33.7 23.6"
        stroke="url(#flLoopAqua)"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Counter-orbital metallic circuit trace completing the continuous loop */}
      <path
        d="M30.2 16.3C27.8 12.3 24.3 8 18.5 8C13.9 8 10.1 10.6 8 14.3M32 20C34.5 24.2 38.1 32 45.5 32C50.1 32 53.9 29.4 56 25.7"
        stroke="url(#flLoopMetal)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />

      {/* Precision synchronization nodes */}
      <circle cx="18.5" cy="20" r="2.3" fill="#00D9C0" />
      <circle cx="45.5" cy="20" r="2.3" fill="#C6A66B" />
    </svg>
  );

  if (variant === 'isotipo') {
    return <span className={`inline-flex items-center justify-center ${className}`}>{Isotipo}</span>;
  }

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {Isotipo}
      <div className="flex flex-col leading-none">
        <span className={`font-display text-[17px] font-bold tracking-tight whitespace-nowrap ${titleColor}`}>
          Facturacion<span className="text-[#55D6B0]">Loop</span>
        </span>
        {variant === 'horizontal' && showSubtitle && (
          <span className={`text-[9.5px] font-medium tracking-[0.14em] mt-1 whitespace-nowrap ${subtitleColor}`}>
            TU PLATAFORMA FISCAL Y EMPRESARIAL
          </span>
        )}
      </div>
    </div>
  );
};
