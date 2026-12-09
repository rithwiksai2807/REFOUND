import React from 'react';

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-[#F8F8F4] text-[#202522] border-[#E8EBE7]',
  processing: 'bg-amber-50 text-amber-800 border-amber-200',
  matched: 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/20',
  verification_pending: 'bg-amber-50 text-amber-800 border-amber-200',
  verified: 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/30',
  recovered: 'bg-[#176B4D] text-white border-[#176B4D]',
  'Successfully Recovered': 'bg-[#176B4D] text-white border-[#176B4D]',
  'Ownership Verified': 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/20',
  Verified: 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/20',
  'High Confidence': 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/25',
  'Medium Confidence': 'bg-amber-50 text-amber-800 border-amber-200',
  'Low Confidence': 'bg-stone-100 text-[#747B75] border-[#E8EBE7]',
  'Needs Manual Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  flagged: 'bg-rose-50 text-rose-700 border-rose-200',
  fallback: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-[#DDF3E8] text-[#176B4D] border-[#176B4D]/20',
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className = '' }) => {
  const style = STATUS_STYLES[status] || 'bg-[#F8F8F4] text-[#747B75] border-[#E8EBE7]';
  const label = status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${style} ${className}`}
    >
      {label}
    </span>
  );
};

export const SkeletonCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 animate-pulse space-y-3">
    <div className="h-4 bg-[#E8EBE7] rounded-lg w-1/3" />
    {Array.from({ length: lines }).map((_, idx) => (
      <div key={idx} className={`h-3 bg-[#F0F2EF] rounded-lg ${idx === lines - 1 ? 'w-2/3' : 'w-full'}`} />
    ))}
  </div>
);
