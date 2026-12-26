import { TodayPlanScreen } from '@/components/planning/TodayPlanScreen'
import { parsePlanDay } from '@/components/planning/planner-steps'

export default async function TodayPlanPage({ searchParams }: {
  searchParams?: Promise<{ step?: string; day?: string }>
}) {
  const params = searchParams ? await searchParams : {}
  return <TodayPlanScreen requestedStep={params.step} day={parsePlanDay(params.day)} />
}
