import { OnboardingScene } from '@/components/onboarding/OnboardingScene'

// The frame of the signed-out auth screens (login and sign-up, password
// reset): the same column and trail scene as onboarding, so signing up and
// the first onboarding screen read as one walk. The hiker walks in on the
// path in its starter outfit and says `greeting`; the page's heading and its
// form sit under the scene.

/** The scene's and the hiker's height in px, as on onboarding's question screens. */
const SCENE_HEIGHT = 260
const AVATAR_HEIGHT = 104

export function AuthScene({
  heading,
  greeting = 'Hey, nice to see you!',
  children,
}: {
  heading: string
  /** What the hiker says in its speech bubble. */
  greeting?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-svh justify-center bg-background sm:items-center sm:py-8">
      <div
        data-slot="auth-scene"
        className="flex min-h-svh w-full max-w-md flex-col overflow-hidden bg-background sm:min-h-0 sm:rounded-[2rem] sm:border sm:shadow-xl"
      >
        {/* Bare morning, like onboarding's welcome screen that follows sign-up. */}
        <OnboardingScene stage={0} height={SCENE_HEIGHT} avatarHeight={AVATAR_HEIGHT} greeting={greeting} />

        <section className="flex flex-1 flex-col gap-6 px-6 pt-6 pb-8">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">LifeQuest</p>
            <h1 className="text-balance text-[1.75rem] leading-tight font-bold tracking-tight sm:text-3xl">
              {heading}
            </h1>
          </div>
          {children}
        </section>
      </div>
    </div>
  )
}
