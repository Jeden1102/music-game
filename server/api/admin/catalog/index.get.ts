import prisma from '../../../../lib/prisma'
import { assertAdmin } from '../../../utils/admin'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const [categories, tracks] = await prisma.$transaction([
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
    prisma.song.findMany({
      select: {
        id: true,
        title: true,
        artist: true,
        releaseYear: true,
        startTime: true,
        clipLength: true,
        audioUrl: true,
        youtubeId: true,
        categoryId: true
      },
      orderBy: [{ artist: 'asc' }, { title: 'asc' }, { id: 'asc' }]
    })
  ])

  return { categories, tracks }
})
