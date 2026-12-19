import prisma from '../../../lib/prisma'
import { readRecordId } from '../../utils/music-set'
import { resolveSongVideo } from '../../utils/youtube-resolver'

export default defineEventHandler(async (event) => {
  const id = readRecordId(getRouterParam(event, 'id'))
  const song = await prisma.song.findUnique({ where: { id } })
  if (!song) throw createError({ statusCode: 404, statusMessage: 'CARD_NOT_FOUND' })

  if (song.audioUrl) {
    return { source: 'audio' as const, audioUrl: song.audioUrl, clipLength: song.clipLength, startTime: song.startTime }
  }

  // Playback should try the actual saved recording even if its metadata was inconclusive.
  if (getQuery(event).mode === 'playback' && song.youtubeId) {
    return { source: 'youtube' as const, youtubeId: song.youtubeId, clipLength: song.clipLength, startTime: song.startTime, verified: false }
  }

  const video = await resolveSongVideo(song)
  if (!video) throw createError({ statusCode: 503, statusMessage: 'PLAYBACK_UNAVAILABLE' })
  return { source: 'youtube' as const, youtubeId: video.youtubeId, clipLength: song.clipLength, startTime: video.startTime, verified: video.verified === true }
})
