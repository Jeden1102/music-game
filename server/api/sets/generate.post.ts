import { MAX_LIST_THEME_LENGTH, MAX_SET_TRACKS } from '#shared/types/music-set'
import prisma from '../../../lib/prisma'
import { assertAdmin } from '../../utils/admin'
import { readRecordId, readSetTracks, trackKey } from '../../utils/music-set'
import { SET_CURATION_PROMPT } from '../../utils/set-curation-prompt'
import { verifyTrackVideos } from '../../utils/youtube-resolver'

interface DeepSeekResponse {
  choices?: { finish_reason?: string, message?: { content?: string | null } }[]
}

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const body = await readBody(event)
  const theme = typeof body?.theme === 'string' ? body.theme.trim() : ''
  if (!theme || theme.length > MAX_LIST_THEME_LENGTH) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_LIST_THEME' })
  }

  const count = body?.count
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SET_TRACKS) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_TRACK_COUNT' })
  }

  const signal = AbortSignal.timeout(50000)
  const categoryId = body.categoryId == null ? undefined : readRecordId(String(body.categoryId))
  const cachedCategory = categoryId === undefined
    ? await prisma.category.findUnique({
        where: { name: theme },
        select: {
          songs: {
            take: count,
            orderBy: { id: 'asc' },
            select: { title: true, artist: true, releaseYear: true, youtubeId: true, startTime: true, clipLength: true }
          }
        }
      })
    : null
  const cached = cachedCategory?.songs ?? []
  const verified = await verifyTrackVideos(cached, count, signal)
  const remaining = count - verified.length
  if (!remaining) return verified

  let existing: { title: string, artist: string, releaseYear: number }[] = cached
  if (categoryId !== undefined) {
    const target = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { songs: { select: { title: true, artist: true, releaseYear: true } } }
    })
    if (!target) throw createError({ statusCode: 404, statusMessage: 'NOT_FOUND' })
    existing = target.songs
  }

  const { deepseekApiKey, deepseekModel } = useRuntimeConfig(event)
  if (!deepseekApiKey) {
    if (verified.length) return verified
    throw createError({ statusCode: 503, statusMessage: 'GENERATOR_NOT_CONFIGURED' })
  }

  const candidateCount = Math.min(75, remaining + Math.ceil(remaining / 4))
  let rawSongs: unknown[]
  try {
    const result = await $fetch<DeepSeekResponse>('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${deepseekApiKey}` },
      timeout: 90000,
      retry: 0,
      body: {
        model: deepseekModel || 'deepseek-v4-pro',
        thinking: { type: 'enabled' },
        reasoning_effort: 'high',
        max_tokens: 16384,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SET_CURATION_PROMPT },
          {
            role: 'user',
            content: JSON.stringify({
              theme,
              count: candidateCount,
              existing,
              currentYear: new Date().getFullYear()
            })
          }
        ]
      }
    })
    const choice = result.choices?.[0]
    const parsed: unknown = JSON.parse(choice?.message?.content?.trim() || 'null')
    if (!parsed || typeof parsed !== 'object' || !('songs' in parsed) || !Array.isArray(parsed.songs)) {
      throw new Error('Invalid song list')
    }
    rawSongs = parsed.songs
  } catch (error) {
    console.warn('[DeepSeek] Generation failed', {
      status: (error as { statusCode?: number }).statusCode
    })
    if (verified.length) return verified
    throw createError({ statusCode: 502, statusMessage: 'GENERATION_FAILED' })
  }

  const known = new Set(existing.map(trackKey))
  const suggestions: ReturnType<typeof readSetTracks> = []
  for (const rawSong of rawSongs.slice(0, candidateCount)) {
    if (!rawSong || typeof rawSong !== 'object') continue
    const { title, artist, releaseYear } = rawSong as Record<string, unknown>
    try {
      const [song] = readSetTracks([{ title, artist, releaseYear }], 'Generated tracks')
      if (!song || known.has(trackKey(song))) continue
      known.add(trackKey(song))
      suggestions.push(song)
    } catch {
      // Keep valid suggestions when a single model entry fails validation.
    }
  }

  if (!suggestions.length && !verified.length) {
    throw createError({ statusCode: 422, statusMessage: 'NO_NEW_TRACKS' })
  }

  try {
    const confirmed = suggestions.length ? await verifyTrackVideos(suggestions, remaining, AbortSignal.timeout(50000), verified.map(song => song.youtubeId)) : []
    if (!verified.length && !confirmed.length) {
      throw createError({ statusCode: 422, statusMessage: 'NO_PLAYABLE_TRACKS' })
    }
    return [...verified, ...confirmed]
  } catch (error) {
    if (verified.length) return verified
    throw error
  }
})
