import { parseDate, toZoned, today } from "@internationalized/date";
import type {
  ServiceAssignment,
  ServiceOccurrence,
  ServiceCreateInput,
} from "@hallelujahhomechurch/operations-client";

export function currentMonth(zone: string) {
  return today(zone).toString().slice(0, 7);
}
export function moveMonth(month: string, offset: number) {
  return parseDate(`${month}-01`)
    .add({ months: offset })
    .toString()
    .slice(0, 7);
}
export function monthRange(month: string, zone: string) {
  const start = parseDate(`${month}-01`);
  return {
    from: toZoned(start, zone).toAbsoluteString(),
    to: toZoned(start.add({ months: 1 }), zone).toAbsoluteString(),
  };
}
export function overlappingIDs(items: ServiceAssignment[]) {
  const ids = new Set<string>();
  const active = items.filter((a) => !a.cancelled && a.assigneeMemberId);
  // Bounded month-sized roster; replace with a sweep if measured roster sizes warrant it.
  for (let i = 0; i < active.length; i++)
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i],
        b = active[j];
      if (
        a.assigneeMemberId === b.assigneeMemberId &&
        Date.parse(a.startsAt) < Date.parse(b.endsAt) &&
        Date.parse(b.startsAt) < Date.parse(a.endsAt)
      ) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  return ids;
}
export function copyPlan(
  teamId: string,
  source: ServiceAssignment[],
  targets: ServiceOccurrence[],
  occupied: ServiceAssignment[],
  retainPeople: boolean,
): ServiceCreateInput[] {
  const sourceGroups = new Map<string, ServiceAssignment[]>();
  for (const a of source
    .filter((a) => !a.cancelled)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const group = sourceGroups.get(a.occurrenceId) ?? [];
    group.push(a);
    sourceGroups.set(a.occurrenceId, group);
  }
  const byMeeting = new Map<string, ServiceAssignment[][]>();
  for (const group of sourceGroups.values()) {
    const groups = byMeeting.get(group[0].meetingId) ?? [];
    groups.push(group);
    byMeeting.set(group[0].meetingId, groups);
  }
  const ordinal = new Map<string, number>();
  const plan: ServiceCreateInput[] = [];
  for (const target of [...targets].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  )) {
    const index = ordinal.get(target.meetingId) ?? 0;
    ordinal.set(target.meetingId, index + 1);
    if (
      occupied.some(
        (a) => !a.cancelled && a.occurrenceId === target.occurrenceId,
      )
    )
      continue;
    const groups = byMeeting.get(target.meetingId);
    if (!groups?.length) continue;
    const template = groups[Math.min(index, groups.length - 1)];
    for (const a of template)
      plan.push({
        teamId,
        meetingId: target.meetingId,
        occurrenceDate: target.occurrenceDate,
        label: a.label,
        assigneeMemberId:
          retainPeople && !a.needsAttention ? a.assigneeMemberId : undefined,
        draft: true,
      });
  }
  return plan;
}
