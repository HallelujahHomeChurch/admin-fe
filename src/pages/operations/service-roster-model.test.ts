import { describe, it, expect } from "vitest";
import type {
  ServiceAssignment,
  ServiceOccurrence,
} from "@hallelujahhomechurch/operations-client";
import { monthRange, overlappingIDs, copyPlan } from "./service-roster-model";
describe("roster planning", () => {
  it("uses civil month boundaries including DST", () => {
    expect(monthRange("2026-03", "America/New_York")).toEqual({
      from: "2026-03-01T05:00:00.000Z",
      to: "2026-04-01T04:00:00.000Z",
    });
    expect(monthRange("2026-10", "Asia/Taipei").from).toBe(
      "2026-09-30T16:00:00.000Z",
    );
  });
  it("does not report touching intervals or different people as conflicts", () => {
    const a = {
      id: "a",
      assigneeMemberId: "p",
      startsAt: "2026-10-11T01:00Z",
      endsAt: "2026-10-11T02:00Z",
    } as ServiceAssignment;
    const b = {
      ...a,
      id: "b",
      startsAt: a.endsAt,
      endsAt: "2026-10-11T03:00Z",
    };
    expect([...overlappingIDs([a, b])]).toEqual([]);
    expect([...overlappingIDs([a, { ...a, id: "c" }])]).toEqual(["a", "c"]);
    expect([
      ...overlappingIDs([a, { ...a, id: "c", cancelled: true }]),
    ]).toEqual([]);
  });
  it("copies matching meetings into empty occurrences without carrying people by default", () => {
    const a = {
      id: "a",
      meetingId: "m",
      occurrenceId: "old",
      label: "主領",
      assigneeMemberId: "p",
      startsAt: "2026-09-06T01:00Z",
    } as ServiceAssignment;
    const target = {
      meetingId: "m",
      occurrenceId: "new",
      occurrenceDate: "2026-10-04",
      startsAt: "2026-10-04T01:00Z",
    } as ServiceOccurrence;
    expect(copyPlan("team", [a], [target], [], false)).toEqual([
      {
        teamId: "team",
        meetingId: "m",
        occurrenceDate: "2026-10-04",
        label: "主領",
        assigneeMemberId: undefined,
        draft: true,
      },
    ]);
    expect(
      copyPlan("team", [a], [target], [{ ...a, occurrenceId: "new" }], true),
    ).toEqual([]);
    expect(
      copyPlan("team", [a], [{ ...target, meetingId: "other" }], [], true),
    ).toEqual([]);
  });
});
