import prisma from '../../../../lib/prisma'
import { assertAdmin } from '../../../utils/admin'
import { readRecordId } from '../../../utils/music-set'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const categoryId = readRecordId(getRouterParam(event, 'id'))
  const { ids } = await readBody<{ ids?: unknown }>(event) ?? {}
  if (!Array.isArray(ids) || !ids.length || ids.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_TRACK_IDS' })
  }

  return prisma.song.deleteMany({
    where: { categoryId, id: { in: [...new Set<number>(ids)] } }
  })
})
