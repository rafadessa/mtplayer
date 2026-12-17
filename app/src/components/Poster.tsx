import { useState } from 'react';

// Só aceita imagens http(s): o catálogo vem do servidor do revenda.
export function safeImageUrl(url: string | undefined): string {
  const value = (url || '').trim();
  return /^https?:\/\//i.test(value) ? value : '';
}

interface Props {
  src: string;
  alt: string;
}

// Imagem com espaço reservado quando não há capa ou quando ela falha.
export default function Poster({ src, alt }: Props) {
  const [failed, setFailed] = useState(false);
  const url = safeImageUrl(src);
  if (!url || failed) return <div className="poster" aria-hidden="true" />;
  return <img src={url} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}
