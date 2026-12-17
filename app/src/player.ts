import Hls from 'hls.js';

// Liga o fluxo de vídeo ao elemento <video>.
// - Filmes e episódios (MP4 e afins) vão direto para o player nativo.
// - Canais ao vivo (HLS): nas TVs e nos celulares, o player nativo da plataforma;
//   no computador, o hls.js, porque o Chrome de desktop diz que aceita HLS mas não reproduz.
export function attachStream(video: HTMLVideoElement, url: string, onError: (message: string) => void): () => void {
  const isHls = /\.m3u8(\?|$)/i.test(url);
  const nativeHls = !!video.canPlayType('application/vnd.apple.mpegurl');
  const ua = navigator.userAgent || '';
  const onDevice = /Web0S|webOS|Tizen|VIDAA|Hisense|Android|iPhone|iPad|iPod/i.test(ua);
  const useHlsJs = isHls && Hls.isSupported() && !(nativeHls && onDevice);

  if (!useHlsJs) {
    video.src = url;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }

  const message = 'Não foi possível reproduzir. Tente de novo.';
  const MAX_FAILURES = 2;
  let hls: Hls | null = null;
  let failures = 0;
  let stopped = false;
  let restartTimer = 0;

  const start = () => {
    if (stopped) return;
    const instance = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      // O padrão do hls.js é tentar um trecho de vídeo 6 vezes (mais de 30 s) antes de
      // desistir. Com uma tentativa só, um canal morto é avisado em poucos segundos.
      fragLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 10000,
          maxLoadTimeMs: 120000,
          timeoutRetry: { maxNumRetry: 4, retryDelayMs: 0, maxRetryDelayMs: 0 },
          errorRetry: { maxNumRetry: 1, retryDelayMs: 1000, maxRetryDelayMs: 2000 },
        },
      },
    });
    hls = instance;

    instance.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || stopped) return;
      // Rede instável: recomeça o fluxo do zero depois de um instante. Erro de
      // mídia: o hls.js tenta se recuperar sozinho. Depois de duas falhas, avisa.
      failures += 1;
      if (failures > MAX_FAILURES) {
        instance.stopLoad();
        onError(message);
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        instance.recoverMediaError();
      } else {
        restartTimer = window.setTimeout(() => {
          instance.destroy();
          start();
        }, 2000);
      }
    });
    // Um trecho carregado com sucesso zera a contagem.
    instance.on(Hls.Events.FRAG_BUFFERED, () => {
      failures = 0;
    });

    instance.loadSource(url);
    instance.attachMedia(video);
  };

  start();

  return () => {
    stopped = true;
    window.clearTimeout(restartTimer);
    if (hls) hls.destroy();
  };
}
