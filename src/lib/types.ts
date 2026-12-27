import type { SkillCategory } from "./skill-categories";

export interface Profile {
  id: string
  username: string | null
  avatar_url: string | null
  total_xp: number
  current_streak: number
  best_streak: number
  streak_freezes: number
  last_journal_date: string | null
  timezone: string
  onboarding_complete: boolean
  created_at: string
  updated_at: string
} // Typ für ein Nutzerprofil

export interface JournalTemplate {
  id: string
  user_id: string | null
  name: string
  description: string | null
  entry_type: string
  icon: string
  is_default: boolean
  is_system: boolean
  xp_reward: number
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
} // Template für ein Journal

export interface TemplateField {
  id: string
  template_id: string
  field_type: FieldType
  label: string
  description: string | null
  placeholder: string | null
  is_required: boolean
  sort_order: number
  config: Record<string, unknown>
  created_at: string
  xp_rules?: XpRule[]; // Optionales Feld für XP-Regeln, die mit diesem Feld verbunden sind
} //Template Feld

export type FieldType =
  | 'text'
  | 'textarea'
  | 'markdown'
  | 'number'
  | 'slider'
  | 'select'
  | 'mood'
  | 'rating'
  | 'checkbox'
  | 'checklist'
  | 'divider'
  | 'heading'
  | 'prompt'
  | 'tasks'
  | 'day_planner'
  | 'habit_tracker'
  | 'learning'
//Die verschiedenen Arten von Template-Feldern

export type InsightType = 'learning' | 'problem' | 'idea' | 'decision' | 'win'

export interface FieldValue {
  field_id: string
  value_text?: string | null
  value_number?: number | null
  value_boolean?: boolean | null
  value_json?: unknown | null
  insight_type?: InsightType | null
  topic_tags?: string[]
  insight_marked_at?: string | null
  insight_is_favorite?: boolean
} //Wert, den ein Feld annehmen kann

export interface JournalEntry {
  id: string
  user_id: string
  template_id: string
  entry_date: string
  is_complete: boolean
  xp_earned: number
  /** The prompt-library question the entry answers; missing before its migration. */
  prompt_text?: string | null
  created_at: string
  updated_at: string
  journal_templates?: JournalTemplate //welches Template wurde verwendet
  journal_responses?: JournalResponse[] //wie sind die Antworten für das Template
} //Eintrag in ein Journal

export interface JournalResponse {
  id: string
  entry_id: string
  field_id: string
  value_text: string | null
  value_number: number | null
  value_boolean: boolean | null
  value_json: unknown | null
  insight_type: InsightType | null
  topic_tags: string[]
  insight_marked_at: string | null
  insight_is_favorite: boolean
  template_fields?: TemplateField
} //Antwort auf ein Journal

export interface JournalLearning {
  id: string
  user_id: string
  entry_id: string
  field_id: string | null
  title: string
  note: string
  tags: string[]
  source_response_ids: string[]
  action_text: string | null
  is_favorite: boolean
  created_at: string
  updated_at: string
}

export interface MoodOption {
  value: string
  emoji: string
}

export interface ChecklistItem {
  label: string
  checked: boolean
}
// ============================================
// CITY BUILDER TYPES
// ============================================

export type CityTier = 'village' | 'town' | 'city' | 'metropolis' | 'capital';
export type UnlockType = 'level' | 'streak' | 'entries_count' | 'entry_types';

export interface CityBuilding {
  id: string;
  name: string;
  emoji: string;
  description: string;
  city_tier: CityTier;
  unlock_type: UnlockType;
  unlock_value: number;
  sort_order: number;
  image_url: string | null;
  created_at: string;
}

export interface UserBuilding {
  id: string;
  user_id: string;
  building_id: string;
  unlocked_at: string;
}

export interface CityBuildingWithStatus extends CityBuilding {
  is_unlocked: boolean;
  unlocked_at: string | null;
  is_newly_unlocked?: boolean;
}

export interface PlayerStats {
  level: number;
  xp: number;
  xpToNextLevel: number;
  currentStreak: number;
  longestStreak: number;
  totalEntries: number;
  uniqueTemplatesUsed: number;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  is_completed: boolean;
  project_id: string | null;
  status: TaskStatus;
  sort_order: number;
  start_date: string | null;
  estimate_minutes: number | null;
  parent_task_id: string | null;
  blocked_reason: string | null;
  due_date: string | null;
  priority: "low" | "medium" | "high";
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export type TaskStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "blocked"
  | "done"
  | "cancelled";

export type GoalCategory =
  | "personal"
  | "health"
  | "career"
  | "relationships"
  | "learning"
  | "finance"
  | "other";

export type GoalStatus = "active" | "completed" | "archived";

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  why: string | null;
  category: GoalCategory;
  target_date: string | null;
  status: GoalStatus;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type DayPlanCategory =
  | "deep_work"
  | "meeting"
  | "break"
  | "personal"
  | "exercise"
  | "other";

export type DayPlanMissionType =
  | "main_quest"
  | "side_quest"
  | "anchor"
  | "recovery";

export type DayPlanSourceType =
  | "task"
  | "habit"
  | "journal"
  | "workout"
  | "manual";

export type DayPlanOutcomeRole = "must_win" | "progress" | "health";

export interface DayPlanBlock {
  id: string;
  start_time: string; // "HH:mm"
  end_time: string;   // "HH:mm"
  title: string;
  category: DayPlanCategory;
  mission_type?: DayPlanMissionType;
  source_type?: DayPlanSourceType;
  source_id?: string | null;
  outcome_role?: DayPlanOutcomeRole;
}

export interface DayPlan {
  id: string;
  user_id: string;
  entry_id: string | null;
  field_id: string | null;
  plan_date: string; // YYYY-MM-DD
  blocks: DayPlanBlock[];
  notes: string | null;
  created_at: string;
  updated_at: string;
}


// ============================================
// Habits
// ============================================
export interface Habit {
  id: string;
  user_id: string;
  name: string;
  emoji: string;
  color: string;
  skill_category: SkillCategory | null;
  is_archived: boolean;
  sort_order: number;
  created_at: string;
}

export interface HabitLog {
  id: string;
  user_id: string;
  habit_id: string;
  entry_id: string | null;
  log_date: string;
  completed: boolean;
  created_at: string;
}

// ============================================
// Routines
// ============================================
export interface Routine {
  id: string;
  user_id: string;
  name: string;
  emoji: string;
  description: string | null;
  is_archived: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface RoutineItem {
  id: string;
  routine_id: string;
  habit_id: string;
  sort_order: number;
  created_at: string;
}

export interface RoutineItemWithHabit extends RoutineItem {
  habit: Habit;
}

export interface RoutineWithItems extends Routine {
  items: RoutineItemWithHabit[];
}

export interface RoutineProgress {
  routineId: string;
  completed: number;
  total: number;
  completedHabitIds: string[];
}

// ============================================
// XP Rules
// ============================================
export type XpRuleOperator =
  | "equals"
  | "not_equals"
  | "greater_than"
  | "less_than"
  | "contains"
  | "is_checked"
  | "is_not_checked";

export interface XpRule {
  id: string;
  operator: XpRuleOperator;
  value?: string | number;
  xp: number;
}
