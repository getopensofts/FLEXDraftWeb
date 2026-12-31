import React, { useEffect, useState } from 'react';
import { getLocalMediaBlob } from '../storage/localMedia';

interface Props {
  imageRef: string | null | undefined;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  fallback?: React.ReactNode;
  refreshKey?: number;
}

export const LocalImage: React.FC<Props> = ({
  imageRef,
  alt = '',
  className,
  style,
  fallback = null,
  refreshKey = 0,
}) => {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    if (!imageRef) {
      setUrl(null);
      return;
    }
    getLocalMediaBlob(imageRef).then((blob) => {
      if (!active) return;
      if (blob) {
        objUrl = URL.createObjectURL(blob);
        setUrl(objUrl);
      } else {
        setUrl(null);
      }
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [imageRef, refreshKey]);

  if (!url) return <>{fallback}</>;
  return <img src={url} alt={alt} className={className} style={style} draggable={false} />;
};
