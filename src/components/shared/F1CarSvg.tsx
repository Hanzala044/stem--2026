import { lazy, Suspense } from 'react';
import { F1CarPlaceholder, type F1CarPreviewProps } from './F1CarPlaceholder';

const F1CarPreview = lazy(() => import('./F1CarPreview'));

export function F1CarSvg(props: F1CarPreviewProps) {
  return (
    <Suspense fallback={<F1CarPlaceholder {...props} />}>
      <F1CarPreview {...props} />
    </Suspense>
  );
}
