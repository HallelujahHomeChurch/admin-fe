import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  client: {
    teams: vi.fn(),
    list: vi.fn(),
    candidates: vi.fn(),
    occurrences: vi.fn(),
    create: vi.fn(),
    command: vi.fn(),
  },
  getAccessToken: () => null,
  refreshAccessToken: async () => null,
}));
vi.mock("@hallelujahhomechurch/operations-client", () => ({
  createServiceClient: () => mocks.client,
}));
vi.mock("../../auth/auth-context", () => ({
  useAuth: () => ({
    getAccessToken: mocks.getAccessToken,
    refreshAccessToken: mocks.refreshAccessToken,
  }),
}));
vi.mock("../../auth/runtime-config", () => ({
  readRuntimeConfig: () => ({ operationsApiBaseUrl: "" }),
}));
import { ServiceRosterPage } from "./ServiceRosterPage";
beforeEach(() => {
  vi.stubEnv("VITE_SERVICE_DUTIES_ENABLED", "true");
  vi.clearAllMocks();
  mocks.client.teams.mockResolvedValue([
    { id: "team", name: "敬拜", memberId: "owner", canManage: true },
    { id: "other", name: "其他團契", memberId: "owner", canManage: false },
  ]);
  mocks.client.list.mockResolvedValue({ items: [] });
  mocks.client.candidates.mockResolvedValue([{ id: "member", name: "同工" }]);
  mocks.client.occurrences.mockResolvedValue([
    {
      occurrenceId: "occurrence",
      meetingId: "meeting",
      meetingName: "主日",
      occurrenceDate: "2026-10-11",
      startsAt: "2026-10-11T01:00:00Z",
      timezone: "Asia/Taipei",
    },
  ]);
  mocks.client.create.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());
describe("fellowship service management", () => {
  it("creates a duty from a scoped occurrence without asking for internal identifiers", async () => {
    const user = userEvent.setup();
    render(<ServiceRosterPage />);
    await screen.findByRole("option", { name: /主日/ });
    expect(
      screen.queryByRole("option", { name: "其他團契" }),
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("任務名稱"), "司琴");
    await user.selectOptions(screen.getByLabelText("服事人員"), "member");
    await user.click(screen.getByRole("button", { name: "儲存" }));
    await waitFor(() =>
      expect(mocks.client.create).toHaveBeenCalledWith(
        {
          teamId: "team",
          meetingId: "meeting",
          occurrenceDate: "2026-10-11",
          label: "司琴",
          assigneeMemberId: "member",
        },
        expect.any(String),
      ),
    );
  });
  it("keeps the feature unavailable when disabled", () => {
    vi.stubEnv("VITE_SERVICE_DUTIES_ENABLED", "false");
    render(<ServiceRosterPage />);
    expect(screen.getByText("此環境尚未開放服事排班。")).toBeInTheDocument();
    expect(mocks.client.teams).not.toHaveBeenCalled();
  });
});
