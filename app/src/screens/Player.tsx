import { useCallback, useEffect, useRef, useState } from 'react';

import { attachStream } from '../player';

interface Props {
  title: string;
  url: string;
  isLive: boolean;
}

export default function Player({ title, url, isLive }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [showInfo, setShowInfo] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError('');
    const detach = attachStream(video, url, setError);
    const playing = video.play();
    if (playing && typeof playing.catch === 'function') playing.catch(() => undefined);
    return detach;
  }, [url, attempt]);

  const toggle = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      const playing = video.play();
      if (playing && typeof playing.catch === 'function') playing.catch(() => undefined);
    } else {
      video.pause();
    }
  }, []);

  // Some com o título depois de alguns segundos; qualquer tecla mostra de novo.
  useEffect(() => {
    const timer = window.setTimeout(() => setShowInfo(false), 5000);
    return () => window.clearTimeout(timer);
  }, [showInfo, url]);

  // OK pausa e continua; setas laterais avançam e voltam 10 s (menos ao vivo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const video = videoRef.current;
      // Com o erro na tela, as teclas ficam para o botão "Tentar de novo".
      if (!video || error) return;
      setShowInfo(true);
      if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32 || e.keyCode === 179) {
        e.preventDefault();
        toggle();
        return;
      }
      if (isLive) return;
      if (e.key === 'ArrowLeft' || e.keyCode === 37) {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (e.key === 'ArrowRight' || e.keyCode === 39) {
        e.preventDefault();
        const limit = Number.isFinite(video.duration) ? video.duration : video.currentTime + 10;
        video.currentTime = Math.min(limit, video.currentTime + 10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [error, isLive, toggle]);

  const retryRef = useRef<HTMLButtonElement>(null);

  // Quando o erro aparece, o foco vai para o botão de tentar de novo.
  useEffect(() => {
    if (error && retryRef.current) retryRef.current.focus();
  }, [error]);

  return (
    <div className="player">
      <video
        ref={videoRef}
        playsInline
        onClick={toggle}
        onError={() => setError('Não foi possível reproduzir este conteúdo.')}
      />
      {error && (
        <div className="player-error">
          <p className="error">{error}</p>
          <button ref={retryRef} className="btn" onClick={() => setAttempt((value) => value + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {!error && showInfo && (
        <div className="overlay">
          <h2>{title}</h2>
          <p>{isLive ? 'Ao vivo • Voltar para sair' : 'OK pausa • setas avançam e voltam • Voltar para sair'}</p>
        </div>
      )}
    </div>
  );
}
