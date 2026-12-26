'use client';

import { useEffect, useState } from 'react';
import { apiDownload } from '../lib/api';

type AuthImageProps = {
  token: string;
  path: string;
  alt: string;
  className?: string;
  // Fotoğraf değişince yeniden yüklemek için.
  version?: number;
  fallback: string;
};

// Yetkili görsel: <img> Authorization başlığı gönderemediği için görsel önce fetch ile alınır.
// Yoksa veya yüklenemezse baş harflerden oluşan yedek gösterilir.
export function AuthImage({ token, path, alt, className, version = 0, fallback }: AuthImageProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    apiDownload(path, token)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, path, version]);

  if (!src) return <span className={className}>{fallback}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} />;
}
