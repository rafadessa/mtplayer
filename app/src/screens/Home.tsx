import type { Profile } from '../api';
import { useAutoFocus } from '../remote';
import type { ContentType } from '../types';

const TILES: { type: ContentType; title: string; hint: string }[] = [
  { type: 'live', title: 'Ao vivo', hint: 'Canais' },
  { type: 'vod', title: 'Filmes', hint: 'Catálogo' },
  { type: 'series', title: 'Séries', hint: 'Temporadas e episódios' },
];

interface Props {
  profile: Profile;
  onOpen: (type: ContentType) => void;
  onLogout: () => void;
}

export default function Home({ profile, onOpen, onLogout }: Props) {
  useAutoFocus('home');

  return (
    <div className="screen">
      <div className="topbar">
        <h1>MTPLAYER</h1>
        <span className="spacer" />
        <span className="muted">{profile.label || profile.code}</span>
        <button className="btn" onClick={onLogout}>
          Sair
        </button>
      </div>
      <div className="screen-scroll">
        <div className="tiles">
          {TILES.map((tile, index) => (
            <button
              key={tile.type}
              className="tile"
              data-autofocus={index === 0 ? '' : undefined}
              onClick={() => onOpen(tile.type)}
            >
              <span className="tile-title">{tile.title}</span>
              <span className="muted">{tile.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
