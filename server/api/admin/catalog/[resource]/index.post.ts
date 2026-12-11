import { MAX_SET_TRACKS } from '#shared/types/music-set'
import prisma from '../../../../../lib/prisma'
import { assertAdmin } from '../../../../utils/admin'
import { catalogMutation, readCatalogResource, readCatalogTrack } from '../../../../utils/catalog'
import { readSetName, trackKey } from '../../../../utils/music-set'
import { checkSetTracks, prepareVerifiedSetTracks } from '../../../../utils/verified-set'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const resource = readCatalogResource(getRouterParam(event, 'resource'))
  const body = await readBody(event)
  const select = { id: true } as const

  return catalogMutation(async () => {
    if (resource === 'tracks') {
      if (!Array.isArray(body?.songs)) {
        return prisma.song.create({ data: readCatalogTrack(body), select })
      }
      if (!body.songs.length || body.songs.length > MAX_SET_TRACKS) {
        throw createError({ statusCode: 422, statusMessage: 'INVALID_TRACK_COUNT' })
      }
      const songs: Record<string, unknown>[] = body.songs
      const data = songs.map(song => readCatalogTrack({
        ...song,
        categoryId: body.categoryId
      }))
      const categoryId = data[0]!.categoryId
      const category = await prisma.category.findUniqueOrThrow({
        where: { id: categoryId },
        select: { songs: { select: { title: true, artist: true } } }
      })
      const existing = new Set(category.songs.map(trackKey))
      const distinct = data.filter((song) => {
        const key = trackKey(song)
        if (existing.has(key)) return false
        existing.add(key)
        return true
      })
      const importing = body.jsonImport === true
      const checked = importing
        ? await checkSetTracks(distinct, true)
        : (await prepareVerifiedSetTracks(distinct)).map(song => ({ song, confirmed: true }))
      return prisma.$transaction(async (tx) => {
        const category = await tx.category.findUniqueOrThrow({
          where: { id: categoryId },
          select: { songs: { select: { title: true, artist: true } } }
        })
        const known = new Set(category.songs.map(trackKey))
        const newTracks = checked.filter(({ song }) => {
          const key = trackKey(song)
          if (known.has(key)) return false
          known.add(key)
          return true
        })
        const count = newTracks.length ? (await tx.song.createMany({ data: newTracks.map(result => result.song) })).count : 0
        const unverified = newTracks.filter(result => !result.confirmed).map(({ song }) => `${song.artist} – ${song.title}`)
        return { count, skipped: data.length - count, unverified }
      }, { isolationLevel: 'Serializable' })
    }
    const data = { name: readSetName(body?.name) }
    return prisma.category.create({ data, select })
  })
})
