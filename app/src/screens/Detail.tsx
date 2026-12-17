import { useEffect, useMemo, useState } from 'react';

import { episodeUrl, errorMessage, getSeriesInfo, getVodInfo, vodUrl, type ServerCreds } from '../api';
import Poster from '../components/Poster';
import TopBar from '../components/TopBar';
import { useAutoFocus } from '../remote';
import type { SeriesInfo, StreamItem, VodInfo } from '../types';

interface Props {
  type: 'vod' | 'series';
  item: StreamItem;
  server: ServerCreds;
  onBack: () => void;
  onPlay: (title: string, url: string, isLive: boolean) => void;
}

function metaLine(parts: (string | null | undefined)[]): string {
  return parts.filter((part) => !!part && part.trim()).join(' • ');
}

export default function Detail({ type, item, server, onBack, onPlay }: Props) {
  const [vod, setVod] = useState<VodInfo | null>(null);
  const [series, setSeries] = useState<SeriesInfo | null>(null);
  const [season, setSeason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Foca no botão "Assistir" ou na primeira temporada assim que os dados chegam.
  useAutoFocus(loading ? 'loading' : 'ready');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        if (type === 'vod') {
          const info = await getVodInfo(item.id);
          if (active) setVod(info);
        } else {
          const info = await getSeriesInfo(item.id);
          if (!active) return;
          setSeries(info);
          const first = info.seasons[0];
          const firstKey = first ? first.number || first.id : Object.keys(info.episodes)[0] || '';
          setSeason(firstKey);
        }
      } catch (err) {
        if (active) setError(errorMessage(err, 'Não foi possível carregar os detalhes.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [type, item.id]);

  // Os episódios vêm indexados pelo número da temporada.
  const seasons = useMemo(() => {
    if (!series) return [];
    const list = series.seasons
      .map((s) => ({ key: s.number || s.id, name: s.name || `Temporada ${s.number}` }))
      .filter((s) => !!series.episodes[s.key]);
    const known = list.map((s) => s.key);
    for (const key of Object.keys(series.episodes)) {
      if (known.indexOf(key) < 0) list.push({ key, name: `Temporada ${key}` });
    }
    return list;
  }, [series]);

  const episodes = series && series.episodes[season] ? series.episodes[season] : [];

  if (loading) {
    return (
      <div className="screen">
        <TopBar title={item.name} onBack={onBack} />
        <div className="screen-scroll">
          <p className="status">Carregando…</p>
        </div>
      </div>
    );
  }

  if (error || (type === 'vod' && !vod) || (type === 'series' && !series)) {
    return (
      <div className="screen">
        <TopBar title={item.name} onBack={onBack} />
        <div className="screen-scroll">
          <p className="status error">{error || 'Não foi possível carregar os detalhes.'}</p>
        </div>
      </div>
    );
  }

  if (type === 'vod' && vod) {
    const name = vod.name || item.name;
    const extension = vod.extension || item.extension || 'mp4';
    return (
      <div className="screen">
        <TopBar title={name} onBack={onBack} />
        <div className="screen-scroll">
          <div className="detail">
            <Poster src={vod.icon || item.icon} alt="" />
            <div>
              <h2>{name}</h2>
              <p className="meta">{metaLine([vod.year, vod.genre, vod.duration, vod.rating])}</p>
              {vod.plot && <p className="plot">{vod.plot}</p>}
              <button
                className="btn primary"
                data-autofocus=""
                onClick={() => onPlay(name, vodUrl(server, item.id, extension), false)}
              >
                Assistir
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const info = series ? series.info : null;
  const title = (info && info.name) || item.name;
  return (
    <div className="screen">
      <TopBar title={title} onBack={onBack} />
      <div className="screen-scroll">
        <div className="detail">
          <Poster src={(info && info.cover) || item.icon} alt="" />
          <div>
            <h2>{title}</h2>
            <p className="meta">{metaLine([info && info.year, info && info.genre, info && info.rating])}</p>
            {info && info.plot && <p className="plot">{info.plot}</p>}
          </div>
        </div>
        <div className="seasons">
          {seasons.map((s, index) => (
            <button
              key={s.key}
              className={`chip${s.key === season ? ' selected' : ''}`}
              data-autofocus={index === 0 ? '' : undefined}
              onClick={() => setSeason(s.key)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="episodes">
          {episodes.map((episode) => (
            <button
              key={episode.id}
              className="row-item"
              onClick={() => onPlay(`${title} - ${episode.title}`, episodeUrl(server, episode.id, episode.extension), false)}
            >
              <span className="number">{episode.number}</span>
              <span>{episode.title}</span>
            </button>
          ))}
          {!episodes.length && <p className="status">Nenhum episódio nesta temporada.</p>}
        </div>
      </div>
    </div>
  );
}
