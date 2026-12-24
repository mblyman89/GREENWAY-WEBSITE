/** Shapes the Accounting home page needs from the compliance calendar (type-only, so the core stays light). */
import type { CalendarTaskDef, CalendarTaskId, PendingPeriod } from "@/lib/compliance/compliance-calendar-core";

export type { CalendarTaskId };
type TaskLike = Pick<CalendarTaskDef, "id" | "label" | "description" | "href" | "hrefLabel">;
type PeriodLike = Pick<PendingPeriod, "periodKey" | "periodLabel" | "dueDate">;
export type UpcomingLike = { readonly task: TaskLike; readonly period: PeriodLike; readonly overdue: boolean };
export type MissedLike = { readonly task: TaskLike; readonly period: PeriodLike };
