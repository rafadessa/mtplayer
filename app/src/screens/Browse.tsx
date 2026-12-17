import { useEffect, useMemo, useRef, useState } from 'react';

import { errorMessage, getCategories, getStreams } from '../api';
import Poster from '../components/Poster';
import TopBar from '../components/TopBar';
import { useAutoFocus } from '../remote';
import type { Category, ContentType, StreamItem } from '../types';

// Mostra em blocos para não travar em TVs com listas grandes.
const PAGE = 60;

const TITLES: Record<ContentType, string> = { live: 'Ao vivo', vod: 'Filmes', series: 'Séries' };

interface Props {
  type: ContentType;
  onBack: () => void;
  onOpen: (item: StreamItem) => void;
}

export default function Browse({ type, onBack, onOpen }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState('');
  const [items, setItems] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(PAGE);

  useAutoFocus(categories.length);

  const listRef = useRef<HTMLDivElement>(null);
  // Depois de "Mostrar mais", o foco vai para o primeiro item novo.
  const focusIndex = useRef<number | null>(null);

  useEffect(() => {
    const index = focusIndex.current;
    if (index === null) return;
    focusIndex.current = null;
    const buttons = listRef.current ? listRef.current.querySelectorAll<HTMLElement>('button') : [];
    const target = buttons[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [visible]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const list = await getCategories(type);
        if (!active) return;
        setCategories(list);
        setSelected(list[0] ? list[0].id : '');
        if (!list.length) setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(errorMessage(err, 'Não foi possível carregar as categorias.'));
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [type]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const list = await getStreams(type, selected);
        if (!active) return;
        setItems(list);
        setVisible(PAGE);
      } catch (err) {
        if (!active) return;
        setItems([]);
        setError(errorMessage(err, 'Não foi possível carregar a lista.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [type, selected]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? items.filter((item) => item.name.toLowerCase().indexOf(term) >= 0) : items;
  }, [items, search]);
  const shown = filtered.slice(0, visible);

  return (
    <div className="screen">
      <TopBar title={TITLES[type]} onBack={onBack}>
        <input
          className="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar"
          aria-label="Buscar"
        />
      </TopBar>
      <div className="screen-scroll">
        {categories.length > 0 && (
          <div className="chips">
            {categories.map((category, index) => (
              <button
                key={category.id}
                className={`chip${category.id === selected ? ' selected' : ''}`}
                data-autofocus={index === 0 ? '' : undefined}
                onClick={() => setSelected(category.id)}
              >
                {category.name}
              </button>
            ))}
          </div>
        )}
        {loading && <p className="status">Carregando…</p>}
        {!loading && error && <p className="status error">{error}</p>}
        {!loading && !error && !shown.length && <p className="status">Nada para mostrar aqui.</p>}
        <div ref={listRef}>
          {!loading && type === 'live' && (
            <div className="rows">
              {shown.map((item, index) => (
                <button key={item.id} className="row-item" onClick={() => onOpen(item)}>
                  <span className="number">{index + 1}</span>
                  <Poster src={item.icon} alt="" />
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          )}
          {!loading && type !== 'live' && (
            <div className="grid">
              {shown.map((item) => (
                <button key={item.id} className="card-item" onClick={() => onOpen(item)}>
                  <Poster src={item.icon} alt="" />
                  <span className="name">{item.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {!loading && filtered.length > visible && (
          <button
            className="btn more"
            onClick={() => {
              focusIndex.current = visible;
              setVisible((value) => value + PAGE);
            }}
          >
            Mostrar mais
          </button>
        )}
      </div>
    </div>
  );
}
