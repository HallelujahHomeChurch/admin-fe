import { act, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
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
    publish: vi.fn(),
    createDrafts: vi.fn(),
    detail: vi.fn(),
  },
  getAccessToken: () => null,
  refreshAccessToken: async () => null,
}));
vi.mock("@hallelujahhomechurch/operations-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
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
vi.mock("../../preferences/locale-context", () => ({
  useLocale: () => ({ locale: "zh-Hant", messages: { discardChangesTitle: "捨棄未儲存變更？", unsavedChangesDescription: "尚有未儲存變更", discardChanges: "捨棄變更", keepEditing: "繼續編輯" } }),
}));
import { ServiceRosterPage } from "./ServiceRosterPage";
import { OperationsApiError } from "@hallelujahhomechurch/operations-client";
function mount() {
  return render(<RouterProvider router={createMemoryRouter([{ path: "/", element: <ServiceRosterPage /> }])} />);
}
const assignment = {
  id: "a",
  teamId: "team",
  meetingId: "meeting",
  occurrenceDate: "2050-10-11",
  occurrenceId: "occurrence",
  label: "主領",
  assigneeMemberId: "member",
  assigneeName: "同工",
  startsAt: "2050-10-11T01:00:00Z",
  endsAt: "2050-10-11T02:00:00Z",
  timeZone: "Asia/Taipei",
  version: 1,
  meetingVersion: 1,
  meetingName: "主日",
  teamName: "敬拜",
  cancelled: false,
  helpOpen: false,
  needsAttention: false,
  draft: true,
};
beforeEach(() => {
  vi.stubEnv("VITE_SERVICE_DUTIES_ENABLED", "true");
  vi.resetAllMocks();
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
      occurrenceDate: "2050-10-11",
      startsAt: "2050-10-11T01:00:00Z",
      timezone: "Asia/Taipei",
    },
  ]);
  mocks.client.create.mockResolvedValue({});
  mocks.client.publish.mockResolvedValue({ assignmentIds: ["a"] });
});
afterEach(() => vi.unstubAllEnvs());
describe("service roster workflow", () => {
  it("creates a draft using an existing occurrence", async () => {
    const user = userEvent.setup();
    mount();
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "新增任務" })[0],
      ).toBeEnabled(),
    );
    await user.click(screen.getAllByRole("button", { name: "新增任務" })[0]);
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("任務名稱"), "司琴");
    await user.click(within(dialog).getByRole("button", { name: "儲存草稿" }));
    await waitFor(() =>
      expect(mocks.client.create).toHaveBeenCalledWith(
        expect.objectContaining({
          teamId: "team",
          meetingId: "meeting",
          occurrenceDate: "2050-10-11",
          label: "司琴",
          draft: true,
        }),
        expect.any(String),
      ),
    );
  });
  it("requires publication review and sends exact versions", async () => {
    mocks.client.list.mockResolvedValue({ items: [assignment] });
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "發布 1" }));
    expect(mocks.client.publish).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "確認發布" }));
    await waitFor(() =>
      expect(mocks.client.publish).toHaveBeenCalledWith(
        "team",
        [{ id: "a", expectedVersion: 1 }],
        expect.any(String),
      ),
    );
  });
  it("preserves input and disables overwrite after a version conflict", async () => {
    mocks.client.list.mockResolvedValue({ items: [assignment] });
    mocks.client.command.mockRejectedValue(
      new OperationsApiError(412, "service_version_conflict"),
    );
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: /調整 主領/ }));
    const input = screen.getByLabelText("任務名稱");
    await user.clear(input);
    await user.type(input, "新主領");
    await user.click(screen.getByRole("button", { name: "儲存草稿" }));
    expect(
      await screen.findByRole("button", { name: "載入最新安排" }),
    ).toBeVisible();
    expect(input).toHaveValue("新主領");
    expect(screen.getByRole("button", { name: "儲存草稿" })).toBeDisabled();
  });
  it("allows retry after team lookup fails without displaying empty permissions", async () => {
    mocks.client.teams.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "重試" }));
    await waitFor(() => expect(mocks.client.list).toHaveBeenCalled());
    expect(screen.queryByText("目前沒有可管理的團契")).not.toBeInTheDocument();
  });
  it("keeps unavailable assignees distinct from unassigned duties", async () => {
    mocks.client.list.mockResolvedValue({
      items: [{ ...assignment, assigneeName: "原同工", needsAttention: true }],
    });
    mocks.client.candidates.mockResolvedValue([]);
    mount();
    expect(await screen.findByText("原同工")).toBeVisible();
    expect(screen.getByText("資格異動")).toBeVisible();
  });
  it("does not replay a successful save when reloading fails", async () => {
    const user = userEvent.setup();
    mount();
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "新增任務" })[0],
      ).toBeEnabled(),
    );
    await user.click(screen.getAllByRole("button", { name: "新增任務" })[0]);
    await user.type(screen.getByLabelText("任務名稱"), "司琴");
    mocks.client.list.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "儲存草稿" }));
    expect(await screen.findByText(/已儲存，但班表未能/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "重試載入" }));
    await waitFor(() => expect(mocks.client.list).toHaveBeenCalledTimes(3));
    expect(mocks.client.create).toHaveBeenCalledTimes(1);
  });
  it("keeps feature disabled without requesting data", () => {
    vi.stubEnv("VITE_SERVICE_DUTIES_ENABLED", "false");
    mount();
    expect(screen.getByText("此環境尚未開放服事排班。")).toBeVisible();
    expect(mocks.client.teams).not.toHaveBeenCalled();
  });
  it("does not let a slow previous team overwrite the current team", async () => {
    let finish: (value: { items: (typeof assignment)[] }) => void = () => {};
    mocks.client.teams.mockResolvedValue([
      { id: "team", name: "敬拜", canManage: true },
      { id: "team2", name: "接待", canManage: true },
    ]);
    mocks.client.list.mockImplementation((team: string) =>
      team === "team"
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve({ items: [] }),
    );
    const user = userEvent.setup();
    mount();
    await waitFor(() => expect(mocks.client.list).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: /團契/ }));
    await user.click(await screen.findByRole("option", { name: "接待" }));
    await waitFor(() =>
      expect(mocks.client.list).toHaveBeenCalledWith(
        "team2",
        expect.any(String),
        expect.any(String),
        undefined,
        true,
      ),
    );
    await act(async () =>
      finish({ items: [{ ...assignment, label: "舊團契任務" }] }),
    );
    expect(screen.queryByText("舊團契任務")).not.toBeInTheDocument();
  });
  it("excludes expired drafts without blocking valid publication", async () => {
    mocks.client.list.mockResolvedValue({
      items: [
        assignment,
        {
          ...assignment,
          id: "expired",
          label: "過期任務",
          startsAt: "2000-01-01T01:00:00Z",
        },
      ],
    });
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "發布 1" }));
    expect(screen.getByRole("button", { name: "確認發布" })).toBeEnabled();
    expect(
      within(screen.getByRole("dialog")).queryByText(/過期任務/),
    ).not.toBeInTheDocument();
  });
});

it("renames a help-requested assignment without resolving help", async () => {
  mocks.client.list.mockResolvedValue({ items: [{ ...assignment, draft: false, helpOpen: true }] });
  mocks.client.command.mockResolvedValue({});
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole("button", { name: /調整 主領/ }));
  const dialog = screen.getByRole("dialog");
  await user.clear(within(dialog).getByLabelText("任務名稱"));
  await user.type(within(dialog).getByLabelText("任務名稱"), "詩歌主領");
  await user.click(within(dialog).getByRole("button", { name: "儲存變更" }));
  await waitFor(() => expect(mocks.client.command).toHaveBeenCalledWith(
    "a", { action: "edit", label: "詩歌主領", expectedVersion: 1 }, expect.any(String),
  ));
});

it("protects unsaved edits on dismissal and unload", async () => {
  const user = userEvent.setup();
  mount();
  await waitFor(() => expect(screen.getAllByRole("button", { name: "新增任務" })[0]).toBeEnabled());
  await user.click(screen.getAllByRole("button", { name: "新增任務" })[0]);
  await user.type(screen.getByLabelText("任務名稱"), "司琴");
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  await user.click(screen.getByRole("button", { name: "關閉" }));
  expect(await screen.findByRole("alertdialog")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "繼續編輯" }));
  expect(screen.getByLabelText("任務名稱")).toHaveValue("司琴");
  await user.click(screen.getByRole("button", { name: "關閉" }));
  await user.click(screen.getByRole("button", { name: "捨棄變更" }));
  await waitFor(() => expect(screen.queryByLabelText("任務名稱")).not.toBeInTheDocument());
});
