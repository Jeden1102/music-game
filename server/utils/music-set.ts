import { parseSongImport } from './song-import'

export function readSetName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 60) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_SET_NAME' })
  }

  return value.trim()
}

export function readRecordId(value: string | undefined): number {
  const id = Number(value)
  if (!value || !/^[1-9]\d*$/.test(value) || id > 2147483647) {
    throw createError({ statusCode: 404, statusMessage: 'NOT_FOUND' })
  }

  return id
}

export function trackKey(track: { artist: string, title: string }): string {
  const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
  return JSON.stringify([normalize(track.title), normalize(track.artist)])
}

export function readSetTracks(tracks: unknown[], category: string) {
  const answers = new Set<string>()

  return tracks.map((track) => {
    if (!track || typeof track !== 'object' || Array.isArray(track)) {
      throw createError({ statusCode: 422, statusMessage: 'INVALID_TRACK' })
    }

    const raw = track as Record<string, unknown>
    const [song] = parseSongImport([{ ...raw, youtubeId: raw.youtubeId || undefined, category }])
    const { title, artist, releaseYear, youtubeId, startTime, clipLength } = song!
    const answer = trackKey({ title, artist })
    if (answers.has(answer)) {
      throw createError({ statusCode: 422, statusMessage: 'DUPLICATE_TRACK' })
    }
    answers.add(answer)

    let audioUrl: string | undefined
    if (raw.audioUrl != null && raw.audioUrl !== '') {
      try {
        if (typeof raw.audioUrl !== 'string' || raw.audioUrl.length > 2000) throw new Error()
        const url = new URL(raw.audioUrl)
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error()
        audioUrl = url.href
      } catch {
        throw createError({ statusCode: 422, statusMessage: 'INVALID_AUDIO_URL' })
      }
    }

    return { title, artist, releaseYear, youtubeId, startTime, clipLength, audioUrl }
  })
}
