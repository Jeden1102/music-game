export interface TrackDraft {
  title: string
  artist: string
  releaseYear: number
  youtubeId?: string
  audioUrl?: string
  startTime?: number
  clipLength?: number
}

export const MAX_SET_TRACKS = 60
export const MAX_LIST_THEME_LENGTH = 120

export interface MusicSet {
  id: number
  name: string
  songs: (Pick<TrackDraft, 'title' | 'artist' | 'releaseYear'> & { id: number })[]
}
