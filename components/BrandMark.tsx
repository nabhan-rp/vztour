'use client';

import Image from 'next/image';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 28, className = '' }: BrandMarkProps) {
  return (
    <Image
      src="/icon.svg"
      alt="VZ Tour Logo"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`rounded-lg shrink-0 ${className}`}
    />
  );
}
