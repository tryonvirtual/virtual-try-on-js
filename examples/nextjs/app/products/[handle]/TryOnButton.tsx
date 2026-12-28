'use client';
// Loads the try-on script for the current product and opens it from a button.
//
// Next.js navigates between pages without reloading, and a script added as HTML
// (dangerouslySetInnerHTML) never runs after such a navigation. Each script also fixes
// window.openTryOn to its own product. So this component adds the script itself, and
// on every product change removes the old one and clears window.openTryOn first.
import { useEffect, useState } from 'react';

declare global {
  interface Window {
    openTryOn?: () => void;
  }
}

const BOOTSTRAP_URL = 'https://widget.tryonvirtual.com/api/v1/tryon/scripts/embed/bootstrap.js';

export function TryOnButton({ shopSlug, productId, label = 'Try On' }: { shopSlug: string; productId: string; label?: string }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    delete window.openTryOn;
    const script = document.createElement('script');
    script.async = true;
    script.src = `${BOOTSTRAP_URL}?shop_slug=${encodeURIComponent(shopSlug)}&productId=${encodeURIComponent(productId)}`;
    script.onload = () => setReady(typeof window.openTryOn === 'function');
    document.body.appendChild(script);
    return () => {
      script.remove();
      delete window.openTryOn;
    };
  }, [shopSlug, productId]);

  return (
    <button type="button" disabled={!ready} onClick={() => window.openTryOn?.()}>
      {label}
    </button>
  );
}
