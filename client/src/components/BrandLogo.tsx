import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  darkText?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = false,
  darkText = true,
}) => {
  const iconDim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconDim} rounded-xl bg-[#176B4D] flex items-center justify-center shadow-subtle relative overflow-hidden`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-6 h-6"
          aria-hidden="true"
        >
          {/* Distinctive location-pin silhouette */}
          <path
            d="M18 5C12.753 5 8.5 9.253 8.5 14.5C8.5 21.4 18 31 18 31C18 31 27.5 21.4 27.5 14.5C27.5 9.253 23.247 5 18 5Z"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Dual connection nodes linked inside the pin */}
          <path
            d="M14.2 15.2L18 12.2L21.8 15.2"
            stroke="#C6F36B"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14.2" cy="15.4" r="1.9" fill="#C6F36B" />
          <circle cx="21.8" cy="15.4" r="1.9" fill="#FFFFFF" />
          <circle cx="18" cy="12" r="1.6" fill="#C6F36B" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-tight ${textSize} ${
            darkText ? 'text-[#202522]' : 'text-white'
          }`}
        >
          RE<span className="text-[#176B4D]">:</span>FOUND
        </span>
        {showTagline && (
          <span className="text-[11px] font-medium text-[#747B75] mt-0.5">
            Every Lost Thing Deserves a Way Back
          </span>
        )}
      </div>
    </div>
  );
};
