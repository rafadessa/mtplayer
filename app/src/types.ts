export type ContentType = 'live' | 'vod' | 'series';

export interface Category {
  id: string;
  name: string;
}

export interface StreamItem {
  id: string;
  name: string;
  icon: string;
  category_id: string;
  epg_channel_id?: string;
  has_archive?: boolean;
  direct_source?: string;
  extension?: string;
  rating?: string;
  year?: string;
}

export interface Episode {
  id: string;
  title: string;
  number: string;
  extension: string;
  duration: string;
  plot: string;
  icon: string;
}

export interface Season {
  id: string;
  number: string;
  name: string;
}

export interface SeriesInfo {
  info: {
    name: string;
    cover: string;
    plot: string;
    cast: string;
    director: string;
    genre: string;
    year: string;
    rating: string;
  };
  seasons: Season[];
  episodes: Record<string, Episode[]>;
}

export interface VodInfo {
  id: string;
  name: string;
  icon: string;
  extension: string;
  plot: string;
  cast: string;
  director: string;
  genre: string;
  year: string;
  duration: string;
  rating: string;
}

export type Route =
  | { name: 'home' }
  | { name: 'browse'; type: ContentType }
  | { name: 'detail'; type: 'vod' | 'series'; item: StreamItem }
  | { name: 'player'; title: string; url: string; isLive: boolean };
