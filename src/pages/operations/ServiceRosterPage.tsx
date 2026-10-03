import {
  Button,
  DataTableFrame,
  SortableColumnHeader,
} from "@hallelujahhomechurch/ui";
import {
  createServiceClient,
  type ServiceAssignment,
  type ServiceTeam,
  type ServiceCandidate,
  type ServiceCommand,
  type ServiceOccurrence,
} from "@hallelujahhomechurch/operations-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../auth/auth-context";
import { readRuntimeConfig } from "../../auth/runtime-config";
import {
  nextSort,
  sortTableRows,
  type SortDirection,
} from "../../lib/table-sort";
export function ServiceRosterPage() {
  const { getAccessToken, refreshAccessToken } = useAuth();
  const client = useMemo(
    () =>
      createServiceClient({
        baseUrl: readRuntimeConfig().operationsApiBaseUrl,
        getAccessToken: async () => getAccessToken(),
        refreshAfterUnauthorized: refreshAccessToken,
      }),
    [getAccessToken, refreshAccessToken],
  );
  const [teams, setTeams] = useState<ServiceTeam[]>([]),
    [team, setTeam] = useState(""),
    [items, setItems] = useState<ServiceAssignment[]>([]),
    [people, setPeople] = useState<ServiceCandidate[]>([]);
  const [occurrences, setOccurrences] = useState<ServiceOccurrence[]>([]),
    [occurrence, setOccurrence] = useState(""),
    [label, setLabel] = useState(""),
    [assignee, setAssignee] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<ServiceAssignment | null>(null);
  const generation = useRef(0);
  const keys = useRef(new Map<string, string>());
  const [sort, setSort] = useState<{
    key: "time" | "label" | "person" | "state";
    direction: SortDirection;
  } | null>(null);
  const enabled = import.meta.env.VITE_SERVICE_DUTIES_ENABLED === "true";
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void client
      .teams()
      .then((ts) => {
        if (cancelled) return;
        const manageable = ts.filter((t) => t.canManage);
        setTeams(manageable);
        setTeam(manageable[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) setError("無法載入團契權限，請重試。");
      });
    return () => {
      cancelled = true;
    };
  }, [client, enabled]);
  const cancelLoad=useCallback(()=>{generation.current++},[]);
  const load=useCallback(async()=>{
    if (!team) return;
    setSelected(null);
    const epoch = ++generation.current;
    setBusy(true);
    try {
      const from = new Date(),
        to = new Date(from.getTime() + 30 * 86400000);
      const all: ServiceAssignment[] = [];
      let cursor: string | undefined;
      do {
        const page = await client.list(
          team,
          from.toISOString(),
          to.toISOString(),
          cursor,
        );
        all.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor);
      const [candidates, occs] = await Promise.all([
        client.candidates(team),
        client.occurrences(team, from.toISOString(), to.toISOString()),
      ]);
      if (epoch !== generation.current) return;
      setItems(
        all.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
      );
      setPeople(candidates);
      setOccurrences(occs);
      setOccurrence((old) =>
        occs.some((o) => o.occurrenceId === old)
          ? old
          : occs[0]?.occurrenceId || "",
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "載入失敗");
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  },[team,client]);
  useEffect(() => {
    setSelected(null);
    void load();
    return cancelLoad;
  }, [load,cancelLoad]);
  async function mutate(action: ServiceCommand["action"] | "create") {
    if (busy) return;
    const chosen = occurrences.find((o) => o.occurrenceId === occurrence);
    if (action === "create" && !chosen) {
      setError("請先選擇聚會場次。");
      return;
    }
    const meeting = chosen?.meetingId || "",
      date = chosen?.occurrenceDate || "";
    setBusy(true);
    setError("");
    const body =
      action === "create"
        ? {
            teamId: team,
            meetingId: meeting,
            occurrenceDate: date,
            label,
            assigneeMemberId: assignee,
          }
        : {
            action,
            expectedVersion: selected!.version,
            ...(action === "update"
              ? { assigneeMemberId: assignee, label }
              : {}),
          };
    const fingerprint = JSON.stringify({ id: selected?.id, body });
    const key = keys.current.get(fingerprint) || crypto.randomUUID();
    keys.current.set(fingerprint, key);
    try {
      if (action === "create")
        await client.create(
          {
            teamId: team,
            meetingId: meeting,
            occurrenceDate: date,
            label,
            assigneeMemberId: assignee,
          },
          key,
        );
      else if (selected)
        await client.command(
          selected.id,
          {
            action,
            expectedVersion: selected.version,
            ...(action === "update"
              ? { assigneeMemberId: assignee, label }
              : {}),
          },
          key,
        );
      keys.current.delete(fingerprint);
      setSelected(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新失敗；請重新整理");
    } finally {
      setBusy(false);
    }
  }
  const visibleItems = sort
    ? sortTableRows(
        items,
        (a) =>
          ({
            time: Date.parse(a.startsAt),
            label: a.meetingName + " " + a.label,
            person: people.find((p) => p.id === a.assigneeMemberId)?.name || "",
            state: a.cancelled
              ? "已取消"
              : a.helpOpen
                ? "需要協助"
                : a.request?.status === "active"
                  ? "代班中"
                  : "已安排",
          })[sort.key],
        sort.direction,
        "zh-TW",
      )
    : items;
  const header = (
    key: "time" | "label" | "person" | "state",
    label: string,
  ) => (
    <SortableColumnHeader
      direction={sort?.key === key ? sort.direction : undefined}
      onSort={() => setSort((v) => nextSort(v, key))}
    >
      {label}
    </SortableColumnHeader>
  );
  if (!enabled)
    return (
      <section>
        <h1>服事班表</h1>
        <p>此環境尚未開放服事排班。</p>
      </section>
    );
  return (
    <section className="page-stack">
      <h1>服事班表</h1>
      <p>管理你負責的團契班表。改派與清空會結束該任務的有效代班請求。</p>
      {error ? <p role="alert">{error}</p> : null}
      <label>
        團契
        <select value={team} onChange={(e) => setTeam(e.target.value)}>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {!teams.length ? <p>目前沒有可管理的團契。</p> : null}
      <Button onPress={() => void load()} isDisabled={busy}>
        重新整理
      </Button>
      <DataTableFrame>
        <table className="data-table" aria-busy={busy}>
          <thead>
            <tr>
              {header("time", "時間")}
              {header("label", "聚會／任務")}
              {header("person", "服事人員")}
              {header("state", "代班與求助")}
              <th data-sort-excluded="action">操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((a) => (
              <tr key={a.id}>
                <td>
                  {new Date(a.startsAt).toLocaleString("zh-TW", {
                    timeZone: a.timeZone,
                  })}{" "}
                  ({a.timeZone})
                </td>
                <td>
                  {a.meetingName}／{a.label}
                </td>
                <td>
                  {people.find((p) => p.id === a.assigneeMemberId)?.name ||
                    "待補"}
                </td>
                <td>
                  {a.helpOpen ? "需要協助 " : ""}
                  {a.request?.status === "active" ? "代班中" : ""}
                  {a.cancelled ? "已取消" : ""}
                  {a.needsAttention ? "資格已變更，需重新安排" : ""}
                </td>
                <td>
                  <Button
                    variant="ghost"
                    onPress={() => {
                      setSelected(a);
                      setAssignee(a.assigneeMemberId || "");
                      setLabel(a.label);
                    }}
                  >
                    調整
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableFrame>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void mutate(selected ? "update" : "create");
        }}
      >
        <h2>{selected ? "調整 " + selected.label : "新增服事任務"}</h2>
        {!selected ? (
          <>
            <label>
              聚會場次
              <select
                required
                value={occurrence}
                onChange={(e) => setOccurrence(e.target.value)}
              >
                {occurrences.map((o) => (
                  <option key={o.occurrenceId} value={o.occurrenceId}>
                    {o.meetingName} ·{" "}
                    {new Date(o.startsAt).toLocaleString("zh-TW", {
                      timeZone: o.timezone,
                    })}{" "}
                    ({o.timezone})
                  </option>
                ))}
              </select>
            </label>
            <label>
              任務名稱
              <input
                required
                maxLength={120}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
          </>
        ) : null}
        {selected ? (
          <label>
            任務名稱
            <input
              required
              maxLength={120}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
        ) : null}
        <label>
          服事人員
          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">留空待補</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {selected && !assignee ? <p>儲存後將清空目前人選並保留任務。</p> : null}
        <Button type="submit" isDisabled={busy || !team}>
          儲存
        </Button>
        {selected ? (
          <>
            <Button variant="ghost" onPress={() => setSelected(null)}>
              取消調整
            </Button>
            <Button
              variant="ghost"
              onPress={() => {
                if (window.confirm("確定取消這項服事任務？"))
                  void mutate("cancel");
              }}
            >
              取消任務
            </Button>
            {selected.helpOpen ? (
              <Button
                variant="ghost"
                onPress={() => void mutate("resolve-help")}
              >
                標記求助已處理
              </Button>
            ) : null}
          </>
        ) : null}
      </form>
    </section>
  );
}
