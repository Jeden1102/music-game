import prisma from '../../../lib/prisma'

export default defineEventHandler(() => prisma.category.findMany({
  select: { id: true, name: true, _count: { select: { songs: true } } },
  orderBy: { name: 'asc' }
}))
