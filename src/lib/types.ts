export type MediaType = "movie" | "tv";

export interface MediaItem {
  id: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  logoPath?: string | null;
  releaseYear: string;
  voteAverage: number;
  genreIds: number[];
}

export interface GenreItem {
  id: number;
  name: string;
  backdropPath?: string | null;
}

export interface ProviderItem {
  id: number;
  name: string;
  logoPath: string;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface PersonSearchResult {
  id: number;
  name: string;
  knownForDepartment: string;
  profilePath: string | null;
  knownForTitles: string[];
}

export interface PersonCreditItem extends MediaItem {
  character: string;
  popularity: number;
  releaseDate: string;
}

export interface PersonDetails {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  knownForDepartment: string;
  profilePath: string | null;
  credits: PersonCreditItem[];
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  posterPath: string | null;
  airDate: string | null;
}

export interface EpisodeItem {
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview: string;
  stillPath: string | null;
  runtime: number | null;
  airDate: string | null;
}

export interface MediaDetails extends MediaItem {
  genres: GenreItem[];
  runtime: number | null;
  tagline: string;
  releaseDate: string;
  originalLanguage: string;
  numberOfSeasons?: number;
  seasons?: SeasonSummary[];
  cast: CastMember[];
  recommendations: MediaItem[];
}

export interface HomeCatalog {
  configured: boolean;
  heroItems: MediaItem[];
  providers: ProviderItem[];
  categories: GenreItem[];
  trendingMovies: MediaItem[];
  trendingSeries: MediaItem[];
  topRatedMovies: MediaItem[];
  popularMovies: MediaItem[];
}

export interface BeamCubeAvailability {
  available: boolean;
  type?: MediaType;
  title?: string;
  year?: number;
  tmdb?: number;
  imdb?: string;
  season?: number;
  episode?: number;
  quality?: string;
  error?: string;
}

export type BeamCubeEventName =
  | "ready"
  | "play"
  | "pause"
  | "seeked"
  | "ended"
  | "time"
  | "episode"
  | "error";

export interface BeamCubeEvent {
  player: "beamcube";
  event: BeamCubeEventName;
  type?: MediaType | "anime";
  tmdb?: number;
  imdb?: string;
  season?: number;
  episode?: number;
  time?: number;
  duration?: number;
  message?: string;
}

export type BeamCubeCommand =
  | { command: "play" }
  | { command: "pause" }
  | { command: "mute" }
  | { command: "unmute" }
  | { command: "seek"; time: number }
  | { command: "volume"; volume: number };

export interface PartyState {
  code: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  season: number;
  episode: number;
  started: boolean;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  stateUpdatedAt: number;
  revision: number;
  updatedBy: string;
  hostClientId: string;
  hostName: string;
  createdAt: string;
}

export interface PartyParticipant {
  clientId: string;
  displayName: string;
  isHost: boolean;
  isAdmin: boolean;
  controlRequested: boolean;
  readyToPlay: boolean;
  lastSeenAt: string;
}

export type PartyStateAction =
  | "play"
  | "unready"
  | "force_start"
  | "pause"
  | "seek"
  | "media";

export type PartyPermissionAction =
  | "request"
  | "grant"
  | "revoke"
  | "dismiss"
  | "claim_host"
  | "transfer_host";

export interface PartyMessage {
  id: number;
  partyCode: string;
  clientId: string;
  displayName: string;
  body: string;
  kind: "chat" | "system";
  createdAt: string;
}

export interface PartySnapshotResponse {
  party: PartyState;
  participants: PartyParticipant[];
  messages: PartyMessage[];
  serverNowMs: number;
}

export interface PartyReaction {
  id: string;
  emoji: string;
  senderName: string;
  clientId: string;
  createdAtMs: number;
}

export type PartyRealtimeEvent =
  | {
      type: "state";
      party: PartyState;
      participants?: PartyParticipant[];
      serverNowMs: number;
      actorClientId?: string;
    }
  | {
      type: "message";
      message: PartyMessage;
    }
  | {
      type: "presence";
      participants: PartyParticipant[];
    }
  | {
      type: "reaction";
      reaction: PartyReaction;
    };

export interface WatchProgressItem {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  backdropPath: string | null;
  posterPath: string | null;
  season: number;
  episode: number;
  positionSec: number;
  durationSec: number;
  updatedAt: string;
}

export interface FavoriteItem {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  releaseYear: string | null;
  createdAt: string;
}
