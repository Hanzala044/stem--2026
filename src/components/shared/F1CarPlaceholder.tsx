import { CarFront } from 'lucide-react';
import { getLivery } from '../../lib/liveries';

export interface F1CarPreviewProps {
  liveryIndex: number;
  width?: number;
  shielded?: boolean;
  nitro?: boolean;
  frozen?: boolean;
  className?: string;
}

export function F1CarPlaceholder({ liveryIndex, width = 140, className = '' }: F1CarPreviewProps) {
  return (
    <div
      className={`inline-flex max-w-full items-center justify-center ${className}`}
      style={{ width, height: Math.round(width * 0.58), color: getLivery(liveryIndex).primary }}
      aria-hidden="true"
    >
      <CarFront size={Math.min(90, Math.round(width * 0.45))} strokeWidth={1.4} />
    </div>
  );
}
