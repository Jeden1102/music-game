import { Prisma } from '@prisma/client'
import prisma from '../../lib/prisma'
import { readSetTracks } from './music-set'

export function readCatalogResource(value: string | undefined) {
  if (value === 'categories' || value === 'tracks') return value
  throw createError({ statusCode: 404, statusMessage: 'NOT_FOUND' })
}

function readRelationId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) {
    throw createError({ statusCode: 422, statusMessage: 'INVALID_RELATION' })
  }
  return value
}

export function readCatalogTrack(body: Record<string, unknown> | null | undefined) {
  const [track] = readSetTracks([body], 'Catalog')

  return {
    ...track!,
    youtubeId: track!.youtubeId ?? null,
    audioUrl: track!.audioUrl ?? null,
    categoryId: readRelationId(body?.categoryId)
  }
}

export async function updateCatalogTrack(id: number, body: Record<string, unknown> | null | undefined) {
  const data = readCatalogTrack(body)
  return prisma.$transaction(async (tx) => {
    const current = await tx.song.findUniqueOrThrow({ where: { id } })
    const recordingChanged = current.youtubeId !== data.youtubeId
      || current.title !== data.title
      || current.artist !== data.artist
      || current.startTime !== data.startTime
    return tx.song.update({
      where: { id },
      data: {
        ...data,
        ...(recordingChanged && { youtubeVerifiedAt: null, youtubeRejectedIds: null })
      },
      select: { id: true }
    })
  })
}

export async function catalogMutation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw createError({ statusCode: 409, statusMessage: 'SET_NAME_EXISTS' })
      }
      if (error.code === 'P2003') {
        throw createError({ statusCode: 422, statusMessage: 'INVALID_RELATION' })
      }
      if (error.code === 'P2025') {
        throw createError({ statusCode: 404, statusMessage: 'NOT_FOUND' })
      }
    }
    throw error
  }
}
