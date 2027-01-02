import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LESSONS, annotateLessons, isArticleLessonId } from '@/lib/lessons'
import { DEFAULT_LEARNING_CATALOG, getPathLessons } from '@/lib/learning-paths'

describe('isArticleLessonId', () => {
  it('accepts every article in the library', () => {
    for (const lesson of LESSONS) {
      expect(isArticleLessonId(lesson.id)).toBe(true)
    }
  })

  it('rejects course lessons, which are the admin-only half of /learn/[lessonId]', () => {
    const courseLessonIds = DEFAULT_LEARNING_CATALOG.paths.flatMap((path) =>
      getPathLessons(path).map((lesson) => lesson.id)
    )

    expect(courseLessonIds.length).toBeGreaterThan(0)
    for (const lessonId of courseLessonIds) {
      expect(isArticleLessonId(lessonId)).toBe(false)
    }
  })

  it('rejects an unknown id', () => {
    expect(isArticleLessonId('not-a-lesson')).toBe(false)
  })
})

describe('complete_lesson_reward', () => {
  // The function that pays for a lesson lists every id itself and refuses the
  // rest, so a lesson missing there has a quiz nobody can finish.
  const folder = join(process.cwd(), 'supabase', 'migrations')
  const definition = readdirSync(folder)
    .sort()
    .map((file) => readFileSync(join(folder, file), 'utf8'))
    .filter((sql) => sql.includes('create or replace function public.complete_lesson_reward'))
    .at(-1)!
    .split('function public.complete_lesson_reward')[1]

  it.each(LESSONS.map((lesson) => [lesson.id, lesson] as const))(
    'pays %s what the library promises',
    (id, lesson) => {
      const reward = new RegExp(
        `when '${id}' then\\s+v_title := '(.+)'; v_xp := (\\d+); v_reward_coins := (\\d+);`
      ).exec(definition)

      expect(reward?.[1].replace(/''/g, "'")).toBe(lesson.title)
      expect(Number(reward?.[2])).toBe(lesson.xp_reward)
      expect(Number(reward?.[3])).toBe(lesson.coin_reward)
    }
  )
})

describe('annotateLessons', () => {
  it('marks the completed articles and carries their completion time', () => {
    const [first, second] = LESSONS
    const annotated = annotateLessons([first.id], {
      [first.id]: '2026-01-02T03:04:05.000Z',
    })

    const firstStatus = annotated.find((lesson) => lesson.id === first.id)
    const secondStatus = annotated.find((lesson) => lesson.id === second.id)

    expect(annotated).toHaveLength(LESSONS.length)
    expect(firstStatus?.status).toBe('completed')
    expect(firstStatus?.completedAt).toBe('2026-01-02T03:04:05.000Z')
    expect(secondStatus?.status).toBe('not-started')
    expect(secondStatus?.completedAt).toBeUndefined()
  })
})
