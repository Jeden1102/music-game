import prisma from '../../../lib/prisma'
import { readRecordId } from '../../utils/music-set'

export default defineEventHandler(async (event) => {
  const id = readRecordId(getRouterParam(event, 'id'))
  const set = await prisma.category.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      songs: {
        select: { id: true, title: true, artist: true, releaseYear: true },
        orderBy: { id: 'asc' }
      }
    }
  })

  if (!set) throw createError({ statusCode: 404, statusMessage: 'SET_NOT_FOUND' })
  return set
})
