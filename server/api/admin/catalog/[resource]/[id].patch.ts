import prisma from '../../../../../lib/prisma'
import { assertAdmin } from '../../../../utils/admin'
import { catalogMutation, readCatalogResource, updateCatalogTrack } from '../../../../utils/catalog'
import { readRecordId, readSetName } from '../../../../utils/music-set'

export default defineEventHandler(async (event) => {
  assertAdmin(event)
  const resource = readCatalogResource(getRouterParam(event, 'resource'))
  const id = readRecordId(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const select = { id: true } as const

  return catalogMutation(async () => {
    if (resource === 'tracks') return updateCatalogTrack(id, body)
    const data = { name: readSetName(body?.name) }
    return prisma.category.update({ where: { id }, data, select })
  })
})
