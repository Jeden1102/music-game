import prisma from '../../../../../lib/prisma'
import { assertAdmin } from '../../../../utils/admin'
import { catalogMutation, readCatalogResource } from '../../../../utils/catalog'
import { readRecordId } from '../../../../utils/music-set'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const resource = readCatalogResource(getRouterParam(event, 'resource'))
  const id = readRecordId(getRouterParam(event, 'id'))
  const where = { id }
  const select = { id: true } as const

  return catalogMutation(() => resource === 'tracks'
    ? prisma.song.delete({ where, select })
    : prisma.category.delete({ where, select }))
})
