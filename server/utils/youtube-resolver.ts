import { clipStartTime } from '#shared/utils/playback'
import type { Song } from '@prisma/client'
import prisma from '../../lib/prisma'
import { getYouTubeOEmbedInfo } from './youtube-availability'

const YOUTUBE_API_URL = 'https://www.googleapis.com/youtube/v3'
const REQUEST_TIMEOUT_MS = 6000
const VERIFIED_TTL_MS = 7 * 24 * 60 * 60 * 1000
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000
const QUOTA_COOLDOWN_MS = 60 * 60 * 1000
const MAX_REJECTED_IDS = 10
const MIN_VIDEO_SECONDS = 20

const BAD_TITLE_WORDS = [
  'cover',
  'karaoke',
  'instrumental',
  'remix',
  'bootleg',
  'mashup',
  'nightcore',
  'slowed',
  'reverb',
  '8d',
  'sped up',
  'reaction',
  'tutorial',
  'parodia',
  'parody'
]
const STOP_WORDS = new Set([
  'the',
  'and',
  'feat',
  'ft',
  'prod',
  'official',
  'video',
  'audio',
  'music',
  'lyrics',
  'topic'
])

type TrackMetadata = Pick<Song, 'title' | 'artist' | 'startTime'>
type ResolvableSong = TrackMetadata & Pick<Song, 'id' | 'youtubeId' | 'youtubeVerifiedAt' | 'youtubeRejectedIds'>

interface YouTubeConfig {
  apiKey: string
  regionCode: string
  signal?: AbortSignal
}

interface YouTubeErrorPayload {
  error?: {
    errors?: { reason?: string }[]
  }
}

interface SearchListResponse extends YouTubeErrorPayload {
  items?: { id?: { videoId?: string } }[]
}

interface VideoDetails {
  id: string
  snippet?: {
    title?: string
    channelTitle?: string
    liveBroadcastContent?: string
  }
  status?: {
    embeddable?: boolean
    privacyStatus?: string
    uploadStatus?: string
  }
  contentDetails?: {
    regionRestriction?: {
      allowed?: string[]
      blocked?: string[]
    }
    duration?: string
    contentRating?: {
      ytRating?: string
    }
  }
}

interface VideoListResponse extends YouTubeErrorPayload {
  items?: VideoDetails[]
}

interface ResolvedVideo {
  youtubeId: string
  startTime: number
  verified?: boolean
}

const negativeCache = new Map<number, { key: string, until: number }>()
const inflightResolutions = new Map<string, Promise<ResolvedVideo | null>>()
let quotaBlockedUntil = 0

function getYouTubeConfig(): YouTubeConfig {
  try {
    const config = useRuntimeConfig()

    return {
      apiKey: typeof config.youtubeApiKey === 'string' ? config.youtubeApiKey : '',
      regionCode: typeof config.youtubeRegionCode === 'string' && config.youtubeRegionCode
        ? config.youtubeRegionCode
        : 'PL'
    }
  } catch {
    return {
      apiKey: process.env.NUXT_YOUTUBE_API_KEY ?? process.env.YOUTUBE_API_KEY ?? '',
      regionCode: process.env.NUXT_YOUTUBE_REGION_CODE ?? 'PL'
    }
  }
}

function parseRejectedIds(value: string | null): Set<string> {
  return new Set(
    (value ?? '')
      .split(',')
      .map(id => id.trim())
      .filter(Boolean)
  )
}

function serializeRejectedIds(ids: Set<string>): string {
  return [...ids].slice(-MAX_REJECTED_IDS).join(',')
}

function isFreshVerification(song: ResolvableSong): boolean {
  return Boolean(
    song.youtubeId
    && song.youtubeVerifiedAt
    && Date.now() - song.youtubeVerifiedAt.getTime() < VERIFIED_TTL_MS
  )
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/ø/g, 'o')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter(token => token.length > 1 && !STOP_WORDS.has(token))
}

function splitArtists(artist: string): string[] {
  return artist
    .split(/\s+(?:feat\.?|ft\.?|featuring|x|i)\s+|\s*[&,/]\s*/i)
    .map(value => value.trim())
    .filter(Boolean)
}

function containsPhrase(text: string, phrase: string): boolean {
  return Boolean(phrase) && ` ${text} `.includes(` ${phrase} `)
}

function titleMatches(song: TrackMetadata, title: string): boolean {
  const wantedTitle = normalizeText(song.title)
  const candidateTitle = normalizeText(title)

  if (!wantedTitle || !candidateTitle) {
    return false
  }

  if (containsPhrase(candidateTitle, wantedTitle)) {
    return true
  }

  const wantedTokens = tokenize(song.title).filter(token => token.length > 2)

  if (wantedTokens.length === 0) {
    return false
  }

  const candidateTokens = new Set(tokenize(title))
  const matches = wantedTokens.filter(token => candidateTokens.has(token)).length

  return matches / wantedTokens.length >= 0.6
}

function artistMatches(song: TrackMetadata, title: string, channelTitle: string): boolean {
  const normalizedTitle = normalizeText(title)
  const normalizedChannel = normalizeText(channelTitle)
  return [song.artist, ...splitArtists(song.artist)].some((artist) => {
    const name = normalizeText(artist)
    return containsPhrase(normalizedTitle, name) || containsPhrase(normalizedChannel, name)
  })
}

function parseDurationSeconds(value: string | undefined): number | null {
  if (!value) {
    return null
  }

  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value)

  if (!match) {
    return null
  }

  const days = Number(match[1] ?? 0)
  const hours = Number(match[2] ?? 0)
  const minutes = Number(match[3] ?? 0)
  const seconds = Number(match[4] ?? 0)

  return days * 86400 + hours * 3600 + minutes * 60 + seconds
}

function regionAllowsVideo(video: VideoDetails, regionCode: string): boolean {
  const restriction = video.contentDetails?.regionRestriction

  if (!restriction) {
    return true
  }

  if (restriction.blocked?.includes(regionCode)) {
    return false
  }

  return !restriction.allowed || restriction.allowed.includes(regionCode)
}

function isEmbeddableVideo(video: VideoDetails, regionCode: string): boolean {
  const status = video.status
  const duration = parseDurationSeconds(video.contentDetails?.duration)
  const liveState = video.snippet?.liveBroadcastContent ?? 'none'

  return status?.embeddable === true
    && status.privacyStatus === 'public'
    && status.uploadStatus === 'processed'
    && liveState !== 'live'
    && liveState !== 'upcoming'
    && video.contentDetails?.contentRating?.ytRating !== 'ytAgeRestricted'
    && regionAllowsVideo(video, regionCode)
    && (duration === null || duration >= MIN_VIDEO_SECONDS)
}

function scoreVideo(song: TrackMetadata, video: VideoDetails, rejected: Set<string>, strict = false): number | null {
  if (!isEmbeddableVideo(video, getYouTubeConfig().regionCode) || rejected.has(video.id)) {
    return null
  }

  const title = video.snippet?.title ?? ''
  const channelTitle = video.snippet?.channelTitle ?? ''

  if (!titleMatches(song, title) || !artistMatches(song, title, channelTitle)) {
    return null
  }

  const normalizedTitle = normalizeText(title)
  const normalizedChannel = normalizeText(channelTitle)
  const normalizedArtist = normalizeText(song.artist)
  let score = 90

  if (normalizedChannel.endsWith('topic')) {
    score += 60
  }

  if (normalizedChannel.includes(normalizedArtist)) {
    score += 25
  }

  if (normalizedTitle.includes('audio')) {
    score += 10
  }

  if (normalizedTitle.includes('official')) {
    score += 5
  }

  if (normalizedTitle.includes('live')) {
    score -= 15
  }

  const requestedTitle = normalizeText(song.title)
  const alternate = BAD_TITLE_WORDS.some(word => containsPhrase(normalizedTitle, word) && !containsPhrase(requestedTitle, word))
  if (strict && (alternate || !containsPhrase(normalizedTitle, requestedTitle))) return null
  if (alternate) score -= 60

  return score >= 40 ? score : null
}

function searchUnavailable() {
  return createError({
    statusCode: 503,
    statusMessage: Date.now() < quotaBlockedUntil ? 'YOUTUBE_QUOTA_LIMIT' : 'YOUTUBE_LOOKUP_FAILED'
  })
}

async function searchVideoIds(query: string, config: YouTubeConfig, relaxed: boolean): Promise<string[]> {
  if (!config.apiKey) {
    throw createError({ statusCode: 503, statusMessage: 'YOUTUBE_SEARCH_NOT_CONFIGURED' })
  }

  if (Date.now() < quotaBlockedUntil) throw searchUnavailable()

  const url = new URL(`${YOUTUBE_API_URL}/search`)

  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'video')
  url.searchParams.set('q', query)
  url.searchParams.set('maxResults', '12')
  url.searchParams.set('videoEmbeddable', 'true')
  url.searchParams.set('safeSearch', 'none')
  url.searchParams.set('regionCode', config.regionCode)
  url.searchParams.set('key', config.apiKey)

  if (!relaxed) {
    url.searchParams.set('videoSyndicated', 'true')
    url.searchParams.set('videoCategoryId', '10')
  }

  const payload = await requestYouTube<SearchListResponse>(url, config.signal)
  if (!payload) throw searchUnavailable()

  return (payload.items ?? [])
    .map(item => item.id?.videoId)
    .filter((id): id is string => Boolean(id))
}

async function fetchVideoDetails(
  ids: string[],
  config: YouTubeConfig
): Promise<VideoDetails[] | null> {
  if (!config.apiKey || ids.length === 0) {
    return []
  }

  const url = new URL(`${YOUTUBE_API_URL}/videos`)

  url.searchParams.set('part', 'snippet,status,contentDetails')
  url.searchParams.set('id', ids.slice(0, 50).join(','))
  url.searchParams.set('key', config.apiKey)

  const payload = await requestYouTube<VideoListResponse>(url, config.signal)

  if (!payload) {
    return null
  }

  return payload.items ?? []
}

function pickBestVideo(
  song: TrackMetadata,
  videos: VideoDetails[],
  rejected: Set<string>,
  strict = false
): VideoDetails | null {
  let bestVideo: VideoDetails | null = null
  let bestScore = Number.NEGATIVE_INFINITY

  for (const video of videos) {
    const score = scoreVideo(song, video, rejected, strict)

    if (score !== null && score > bestScore) {
      bestVideo = video
      bestScore = score
    }
  }

  return bestVideo
}

function resolveVideo(song: TrackMetadata, video: VideoDetails): ResolvedVideo {
  const duration = parseDurationSeconds(video.contentDetails?.duration)

  return {
    youtubeId: video.id,
    startTime: clipStartTime(song.startTime, duration ?? undefined),
    verified: true
  }
}

async function requestYouTube<T extends YouTubeErrorPayload>(url: URL, signal?: AbortSignal): Promise<T | null> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    const payload = await response.json().catch(() => null) as T | null

    if (!response.ok || !payload) {
      const reason = payload?.error?.errors?.[0]?.reason ?? ''

      if (
        reason === 'quotaExceeded'
        || reason === 'dailyLimitExceeded'
        || reason === 'rateLimitExceeded'
        || reason === 'userRateLimitExceeded'
        || response.status === 429
      ) {
        quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS
        console.warn('[youtube] data api quota exceeded, using cached ids only')
      } else {
        console.warn('[youtube] data api request failed', {
          status: response.status,
          reason
        })
      }

      return null
    }

    return payload
  } catch (error) {
    console.warn('[youtube] data api network error', {
      message: error instanceof Error ? error.message : 'unknown'
    })
    return null
  }
}

async function resolveExistingVideo(
  song: ResolvableSong,
  config: YouTubeConfig,
  rejected: Set<string>
): Promise<ResolvedVideo | null> {
  if (!song.youtubeId || rejected.has(song.youtubeId)) {
    return null
  }

  const oembed = await getYouTubeOEmbedInfo(song.youtubeId)

  if (!oembed.playable) {
    return null
  }

  if (!config.apiKey) {
    return {
      youtubeId: song.youtubeId,
      startTime: Math.max(0, song.startTime),
      verified: false
    }
  }

  const details = await fetchVideoDetails([song.youtubeId], config)
  const video = details?.find(item => item.id === song.youtubeId)

  if (!video) {
    // A temporary API failure should not discard an ID that oEmbed accepts.
    return details === null
      ? {
          youtubeId: song.youtubeId,
          startTime: Math.max(0, song.startTime),
          verified: false
        }
      : null
  }

  if (scoreVideo(song, video, rejected) === null) {
    return null
  }

  return resolveVideo(song, video)
}

async function resolveFromSearch(
  song: TrackMetadata,
  config: YouTubeConfig,
  rejected: Set<string>,
  confirmEmbed = false
): Promise<ResolvedVideo | null> {
  const primaryArtist = splitArtists(song.artist)[0] ?? song.artist
  const queries = new Set([`${primaryArtist} ${song.title}`, `${song.artist} ${song.title}`])
  let usedRelaxedSearch = false

  for (const query of queries) {
    let ids = await searchVideoIds(query, config, false)
    if (!ids.length && !usedRelaxedSearch) {
      usedRelaxedSearch = true
      ids = await searchVideoIds(query, config, true)
    }
    if (ids.length === 0) {
      continue
    }

    const details = await fetchVideoDetails(ids, config)

    if (details === null) throw searchUnavailable()

    for (let attempt = 0; attempt < 3 && !config.signal?.aborted; attempt += 1) {
      const bestVideo = pickBestVideo(song, details, rejected, confirmEmbed)
      if (!bestVideo) break
      if (!confirmEmbed) return resolveVideo(song, bestVideo)

      const embed = await getYouTubeOEmbedInfo(bestVideo.id, config.signal)
      if (embed.known && embed.playable) return resolveVideo(song, bestVideo)
      rejected.add(bestVideo.id)
    }
  }

  return null
}

export async function verifyTrackVideos<T extends TrackMetadata & { youtubeId?: string | null }>(
  candidates: T[],
  count: number,
  signal: AbortSignal,
  excludedIds: string[] = [],
  keepProvidedIds = false
): Promise<(T & { youtubeId: string })[]> {
  const config = { ...getYouTubeConfig(), signal }
  if (!config.apiKey) {
    throw createError({ statusCode: 503, statusMessage: 'YOUTUBE_SEARCH_NOT_CONFIGURED' })
  }

  const confirmed: (T & { youtubeId: string })[] = []
  const usedVideos = new Set(excludedIds)
  const existing = new Map<string, VideoDetails>()
  const ids = [...new Set(candidates.flatMap(track => track.youtubeId ? [track.youtubeId] : []))]
  for (let offset = 0; offset < ids.length && !signal.aborted; offset += 50) {
    const details = await fetchVideoDetails(ids.slice(offset, offset + 50), config)
    if (!details) throw searchUnavailable()
    for (const video of details) existing.set(video.id, video)
  }

  for (let offset = 0; offset < candidates.length && !signal.aborted; offset += 6) {
    const batch = await Promise.allSettled(candidates.slice(offset, offset + 6).map(async (track) => {
      const rejected = new Set(usedVideos)
      const saved = track.youtubeId ? existing.get(track.youtubeId) : undefined
      if (saved && scoreVideo(track, saved, rejected, true) !== null) {
        const embed = await getYouTubeOEmbedInfo(saved.id, signal)
        if (embed.known && embed.playable) {
          const video = resolveVideo(track, saved)
          return { ...track, youtubeId: video.youtubeId, startTime: video.startTime }
        }
        rejected.add(saved.id)
      }

      if (signal.aborted || (keepProvidedIds && track.youtubeId)) return null
      const video = await resolveFromSearch(track, config, rejected, true)
      return video ? { ...track, youtubeId: video.youtubeId, startTime: video.startTime } : null
    }))
    for (const result of batch) {
      if (result.status !== 'fulfilled' || !result.value || usedVideos.has(result.value.youtubeId)) continue
      usedVideos.add(result.value.youtubeId)
      confirmed.push(result.value)
    }
    const failed = batch.find(result => result.status === 'rejected')
    if (failed) {
      if (!confirmed.length) throw failed.reason
      break
    }
    if (confirmed.length >= count) break
  }

  return confirmed.slice(0, count)
}

async function persistResolution(
  song: ResolvableSong,
  resolved: ResolvedVideo,
  rejected: Set<string>,
  verified: boolean
): Promise<void> {
  const nextRejected = new Set(rejected)

  nextRejected.delete(resolved.youtubeId)

  await prisma.song.updateMany({
    where: {
      id: song.id,
      title: song.title,
      artist: song.artist,
      startTime: song.startTime,
      youtubeId: song.youtubeId,
      youtubeVerifiedAt: song.youtubeVerifiedAt,
      youtubeRejectedIds: song.youtubeRejectedIds
    },
    data: {
      youtubeId: resolved.youtubeId,
      startTime: resolved.startTime,
      youtubeVerifiedAt: verified ? new Date() : null,
      youtubeRejectedIds: serializeRejectedIds(nextRejected)
    }
  })
}

async function resolveSongVideoUncached(song: ResolvableSong, key: string): Promise<ResolvedVideo | null> {
  const rejected = parseRejectedIds(song.youtubeRejectedIds)
  const config = getYouTubeConfig()
  const existing = await resolveExistingVideo(song, config, rejected)

  if (existing) {
    await persistResolution(song, existing, rejected, existing.verified === true)
    return existing
  }

  const found = await resolveFromSearch(song, config, rejected)

  if (found) {
    await persistResolution(song, found, rejected, true)
    return found
  }

  negativeCache.set(song.id, { key, until: Date.now() + NEGATIVE_CACHE_TTL_MS })
  console.warn('[youtube] could not resolve a playable video', {
    songId: song.id,
    title: song.title,
    artist: song.artist
  })

  return null
}

export async function resolveSongVideo(song: ResolvableSong): Promise<ResolvedVideo | null> {
  if (song.youtubeId && isFreshVerification(song)) {
    return {
      youtubeId: song.youtubeId,
      startTime: song.startTime,
      verified: true
    }
  }

  const key = JSON.stringify([
    song.id,
    song.title,
    song.artist,
    song.startTime,
    song.youtubeId,
    song.youtubeVerifiedAt,
    song.youtubeRejectedIds
  ])
  const previousFailure = negativeCache.get(song.id)
  if (previousFailure?.key === key && previousFailure.until > Date.now()) {
    return null
  }

  const inflight = inflightResolutions.get(key)
  if (inflight) return inflight

  const promise = resolveSongVideoUncached(song, key)
    .finally(() => inflightResolutions.delete(key))

  inflightResolutions.set(key, promise)
  return promise
}
