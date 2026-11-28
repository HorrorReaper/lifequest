import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loadJarvisSnapshot, type JarvisSnapshot } from './data'
import { loadJarvisDay, type JarvisDay } from './day-data'

/** One snapshot per request, shared by the JARVIS layout and page. */
export const getJarvisContext = cache(async (): Promise<JarvisSnapshot> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/jarvis')
  return loadJarvisSnapshot(supabase, user.id)
})

/** Day plan and seven-day agenda for /jarvis/tag; loaded only there. */
export const getJarvisDay = cache(async (): Promise<JarvisDay> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/jarvis/tag')
  return loadJarvisDay(supabase, user.id)
})
