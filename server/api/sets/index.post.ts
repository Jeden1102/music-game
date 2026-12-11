import { Prisma } from '@prisma/client'
import { MAX_SET_TRACKS } from '#shared/types/music-set'
import prisma from '../../../lib/prisma'
import { assertAdmin } from '../../utils/admin'
import { readSetName, readSetTracks } from '../../utils/music-set'
import { prepareVerifiedSetTracks } from '../../utils/verified-set'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const body = await readBody(event)
  const name = readSetName(body?.name)
  if (!Array.isArray(body?.songs) || !body.songs.length || body.songs.length > MAX_SET_TRACKS) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_TRACK_COUNT' })
  }

  const songs = await prepareVerifiedSetTracks(readSetTracks(body.songs, name))

  try {
    return await prisma.category.create({
      data: { name, songs: { create: songs } },
      select: { id: true }
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: 'SET_NAME_EXISTS' })
    }
    throw error
  }
})
