import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loadJarvisSnapshot, type JarvisSnapshot } from './data'

/** One snapshot per request, shared by the JARVIS layout and page. */
export const getJarvisContext = cache(async (): Promise<JarvisSnapshot> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/jarvis')
  return loadJarvisSnapshot(supabase, user.id)
})
