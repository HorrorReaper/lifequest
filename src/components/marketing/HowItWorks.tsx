"use client";

import { Reveal } from "./Reveal";
import { StepShot } from "./StepArt";
import { StepTrail } from "./StepTrail";

type Step = {
  title: string;
  body: string;
  image: string;
  alt: string;
};

const STEPS: Step[] = [
  {
    title: "Write",
    body: "Choose your journaling template and answer the available fields: Morning briefing, evening review, weekly review,... or create your own template with 14 different field-types available.",
    image: "/images/how-write.png",
    alt: "The Morning Reflection entry: a mood picker, and a bar showing one of its four required fields answered.",
  },
  {
    title: "Complete",
    body: "Finish your journal entries, tasks, habits and earn xp for doing that. So you earn xp while also getting better in real life, isn't that amazing?!",
    image: "/images/how-earn.png",
    alt: "The confirmation after saving an entry, showing the XP it paid.",
  },
  {
    title: "Level up",
    body: "Achieve higher levels with your character, level up his skills and get motivated to stay consistent!",
    image: "/images/how-levelup.png",
    alt: "The dashboard: level 10, 1,150 coins, a one-day streak, and 206 XP to level 11.",
  },
];

export default function HowItWorks() {
  return (
    <section id="how" className="px-5 py-16 sm:py-[5.75rem]">
      <div className="mx-auto flex max-w-[1040px] flex-col gap-16 sm:gap-24">
        <Reveal className="mx-auto max-w-[720px] text-center">
          <h2 className="[font-family:var(--font-nightfall-display)] text-[clamp(2.1rem,4.4vw,2.8rem)] font-extrabold leading-tight">
            How it works
          </h2>
        </Reveal>

        <StepTrail
          steps={STEPS.map((step, index) => ({
            id: step.title,
            copy: (
              <div className="flex flex-col gap-3.5">
                <p className="text-[0.74rem] font-bold uppercase tracking-[0.12em] text-[#9a6200]">
                  Step {index + 1}
                </p>
                <h3 className="text-balance [font-family:var(--font-nightfall-display)] text-[clamp(1.35rem,2.6vw,1.75rem)] font-extrabold leading-tight">
                  {step.title}
                </h3>
                <p className="text-[#6f6b63]">{step.body}</p>
              </div>
            ),
            preview: <StepShot src={step.image} alt={step.alt} />,
          }))}
        />
      </div>
    </section>
  );
}
