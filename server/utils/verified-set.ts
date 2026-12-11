import { trackKey } from './music-set'
import { verifyTrackVideos } from './youtube-resolver'

interface SetTrackSource {
  title: string
  artist: string
  startTime: number
  youtubeId?: string | null
  audioUrl?: string | null
}

export async function checkSetTracks<T extends SetTrackSource>(songs: T[], allowUnavailable = false) {
  if (!songs.length) return []

  // Generated drafts can be edited. Check the final recording and metadata again before writing.
  const verified = await verifyTrackVideos(songs, songs.length, AbortSignal.timeout(50000), [], true)
    .catch((error: unknown) => {
      if (allowUnavailable && (error as { statusCode?: number })?.statusCode === 503) return []
      throw error
    })
  const sources = new Map(verified.map(song => [trackKey(song), song]))

  return songs.map((song) => {
    const source = sources.get(trackKey(song))
    return source
      ? { song: { ...song, youtubeId: source.youtubeId, startTime: source.startTime, audioUrl: null }, confirmed: true }
      : { song, confirmed: false }
  })
}

export async function prepareVerifiedSetTracks<T extends SetTrackSource>(songs: T[]) {
  const checked = await checkSetTracks(songs)
  const missing = checked.filter(result => !result.confirmed)
  if (missing.length) {
    throw createError({
      statusCode: 422,
      statusMessage: 'SET_TRACKS_UNVERIFIED',
      data: { tracks: missing.map(({ song }) => `${song.artist} – ${song.title}`) }
    })
  }

  return checked.map(result => result.song)
}
