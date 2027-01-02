import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LessonReader } from './LessonReader'
import { LESSONS, completeLessonQuiz } from '@/lib/lessons'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
  }),
}))
vi.mock('@/lib/lessons', async (original) => ({
  ...(await original<typeof import('@/lib/lessons')>()),
  completeLessonQuiz: vi.fn(),
}))

const lesson = LESSONS.find((item) => item.id === 'habit-water-first')!
const complete = vi.mocked(completeLessonQuiz)

async function answerQuiz() {
  for (let step = 0; step < lesson.steps.length - 1; step += 1) {
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Take the Quiz' }))
  await screen.findByText('Quick Quiz')
  for (const question of lesson.quiz) {
    fireEvent.click(screen.getByRole('button', { name: question.options[question.correctIndex] }))
  }
  fireEvent.click(screen.getByRole('button', { name: 'Submit Quiz' }))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  complete.mockReset()
  vi.restoreAllMocks()
})

describe('LessonReader', () => {
  it('says when a passed quiz could not be saved and saves it without asking again', async () => {
    complete.mockRejectedValueOnce(new Error('Unknown lesson id')).mockResolvedValueOnce(undefined)
    render(<LessonReader lesson={lesson} alreadyCompleted={false} />)
    await answerQuiz()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('could not be saved')
    expect(alert.textContent).not.toContain('Unknown lesson id')
    expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Save again' }))
    expect(await screen.findByText('Lesson Complete!')).toBeTruthy()
    expect(complete).toHaveBeenCalledTimes(2)
  })

  it('names the button that leaves the lesson', () => {
    render(<LessonReader lesson={lesson} alreadyCompleted={false} />)
    expect(screen.getByRole('button', { name: 'Back to lessons' })).toBeTruthy()
  })
})
