import {
  Button,
  IconButton,
  Select,
  Field,
  SearchableSelect,
  Drawer,
  Dialog,
  StatusBadge,
  Skeleton,
  EmptyState,
} from "@hallelujahhomechurch/ui";
import {
  createServiceClient,
  OperationsApiError,
  type ServiceAssignment,
  type ServiceTeam,
  type ServiceCandidate,
  type ServiceOccurrence,
  type ServiceCommand,
  type ServiceCreateInput,
} from "@hallelujahhomechurch/operations-client";
import { ChevronLeft, ChevronRight, Plus, Copy } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../auth/auth-context";
import { readRuntimeConfig } from "../../auth/runtime-config";
import { useLocale } from "../../preferences/locale-context";
import {
  currentMonth,
  moveMonth,
  monthRange,
  overlappingIDs,
  copyPlan,
} from "./service-roster-model";
import { useUnsavedChanges } from "../../lib/use-unsaved-changes";
import "./service-roster.css";

type Client = ReturnType<typeof createServiceClient>;
async function allAssignments(
  client: Client,
  team: string,
  month: string,
  zone: string,
) {
  const { from, to } = monthRange(month, zone);
  const items: ServiceAssignment[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await client.list(team, from, to, cursor, true);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error("Invalid cursor");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}
export function ServiceRosterPage() {
  const { getAccessToken, refreshAccessToken } = useAuth();
  const { locale } = useLocale();
  const t = (zh: string, en: string) => (locale === "en" ? en : zh);
  const client = useMemo(
    () =>
      createServiceClient({
        baseUrl: readRuntimeConfig().operationsApiBaseUrl,
        getAccessToken: async () => getAccessToken(),
        refreshAfterUnauthorized: refreshAccessToken,
      }),
    [getAccessToken, refreshAccessToken],
  );
  const enabled = import.meta.env.VITE_SERVICE_DUTIES_ENABLED === "true";
  const [teams, setTeams] = useState<ServiceTeam[]>([]),
    [team, setTeam] = useState(""),
    [teamLoading, setTeamLoading] = useState(true),
    [teamError, setTeamError] = useState(false),
    [retry, setRetry] = useState(0);
  const [zone, setZone] = useState("Asia/Taipei"),
    [month, setMonth] = useState(() => currentMonth("Asia/Taipei"));
  const [items, setItems] = useState<ServiceAssignment[]>([]),
    [people, setPeople] = useState<ServiceCandidate[]>([]),
    [occurrences, setOccurrences] = useState<ServiceOccurrence[]>([]);
  const [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [ready, setReady] = useState(false);
  const [filter, setFilter] = useState("all"),
    [editor, setEditor] = useState<ServiceAssignment | "new" | null>(null),
    [label, setLabel] = useState(""),
    [assignee, setAssignee] = useState(""),
    [occurrence, setOccurrence] = useState(""),
    [search, setSearch] = useState(""),
    [editError, setEditError] = useState(""),
    [conflict, setConflict] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false),
    [publishItems, setPublishItems] = useState<ServiceAssignment[]>([]),
    [confirm, setConfirm] = useState<ServiceCommand["action"] | null>(null);
  const [copyOpen, setCopyOpen] = useState(false),
    [source, setSource] = useState<ServiceAssignment[]>([]),
    [sourceId, setSourceId] = useState("month"),
    [retain, setRetain] = useState(false),
    [copyLoading, setCopyLoading] = useState(false);
  const editorDirty = editor !== null && (editor === "new"
    ? label !== "" || assignee !== ""
    : label !== editor.label || assignee !== (editor.assigneeMemberId ?? ""));
  const unsaved = useUnsavedChanges(editorDirty);
  const scope = `${team}/${month}/${zone}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const editorRequest = useRef(0),
    copyRequest = useRef(0);
  const generation = useRef(0),
    busy = useRef(false),
    keys = useRef(new Map<string, string>());
  useEffect(
    () => () => {
      generation.current++;
      scopeRef.current = "unmounted";
    },
    [],
  );
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setTeamLoading(true);
    setTeamError(false);
    void client
      .teams()
      .then((ts) => {
        if (cancelled) return;
        const manageable = ts.filter((a) => a.canManage);
        setTeams(manageable);
        setTeam((v) =>
          manageable.some((a) => a.id === v) ? v : (manageable[0]?.id ?? ""),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setTeamError(true);
          setTeams([]);
          setTeam("");
        }
      })
      .finally(() => {
        if (!cancelled) setTeamLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, enabled, retry]);
  const load = useCallback(async () => {
    if (!team) return false;
    const epoch = ++generation.current;
    const target = scope;
    setLoading(true);
    setReady(false);
    setError("");
    try {
      const { from, to } = monthRange(month, zone);
      const [rows, candidates, occs] = await Promise.all([
        allAssignments(client, team, month, zone),
        client.candidates(team),
        client.occurrences(team, from, to),
      ]);
      if (epoch !== generation.current || target !== scopeRef.current)
        return false;
      setItems(rows);
      setPeople(candidates);
      setOccurrences(occs);
      setReady(true);
      return true;
    } catch (e) {
      if (epoch === generation.current && target === scopeRef.current)
        setError(e instanceof Error ? e.message : "載入失敗");
      return false;
    } finally {
      if (epoch === generation.current && target === scopeRef.current)
        setLoading(false);
    }
  }, [client, team, month, zone, scope]);
  const invalidateLoad = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    editorRequest.current++;
    copyRequest.current++;
    setConflict(false);
    setItems([]);
    setPeople([]);
    setOccurrences([]);
    setEditor(null);
    setPublishOpen(false);
    setCopyOpen(false);
    setNotice("");
    setReady(false);
    void load();
    return invalidateLoad;
  }, [load, invalidateLoad]);
  const describeError = (e: unknown) =>
    e instanceof OperationsApiError && e.status === 412
      ? t(
          "班表已更新，請載入最新安排後再確認。",
          "The roster changed. Load the latest assignment before confirming.",
        )
      : e instanceof Error
        ? e.message
        : t("無法完成，請重試。", "Unable to complete. Please retry.");
  async function write(
    intent: unknown,
    action: (key: string) => Promise<unknown>,
    close: () => void,
  ) {
    if (busy.current || !ready) return;
    busy.current = true;
    setSaving(true);
    setEditError("");
    setError("");
    setConflict(false);
    const target = scope;
    const fingerprint = JSON.stringify({ scope, intent });
    const key = keys.current.get(fingerprint) ?? crypto.randomUUID();
    keys.current.set(fingerprint, key);
    try {
      await action(key);
      keys.current.delete(fingerprint);
      if (target !== scopeRef.current) return;
      close();
      setNotice(t("已儲存", "Saved"));
      const ok = await load();
      if (!ok && target === scopeRef.current)
        setNotice(
          t(
            "已儲存，但班表未能重新載入。請重試載入。",
            "Saved, but the roster could not be refreshed. Retry loading.",
          ),
        );
    } catch (e) {
      if (target === scopeRef.current) {
        setEditError(describeError(e));
        setConflict(e instanceof OperationsApiError && e.status === 412);
      }
    } finally {
      busy.current = false;
      if (target === scopeRef.current) setSaving(false);
    }
  }
  function openEditor(a: ServiceAssignment | "new", occ?: string) {
    editorRequest.current++;
    setEditor(a);
    setLabel(a === "new" ? "" : a.label);
    setAssignee(a === "new" ? "" : (a.assigneeMemberId ?? ""));
    setOccurrence(
      occ ??
        (a === "new"
          ? (futureOccurrences[0]?.occurrenceId ?? "")
          : a.occurrenceId),
    );
    setSearch("");
    setEditError("");
    setConflict(false);
  }
  function save(action: ServiceCommand["action"] = "update") {
    if (editor === null) return;
    if (editor === "new") {
      const o = occurrences.find((o) => o.occurrenceId === occurrence);
      if (!o || !label.trim()) return;
      const body: ServiceCreateInput = {
        teamId: team,
        meetingId: o.meetingId,
        occurrenceDate: o.occurrenceDate,
        label: label.trim(),
        assigneeMemberId: assignee,
        draft: true,
      };
      void write(
        body,
        (key) => client.create(body, key),
        () => setEditor(null),
      );
      return;
    }
    if (action === "update" && assignee === (editor.assigneeMemberId ?? "")) action = "edit";
    const command: ServiceCommand = {
      action,
      expectedVersion: editor.version,
      ...(action === "update"
        ? { label: label.trim(), assigneeMemberId: assignee }
        : action === "edit"
          ? { label: label.trim() }
          : action === "assign"
          ? { assigneeMemberId: "" }
          : {}),
    };
    void write(
      { id: editor.id, command },
      (key) => client.command(editor.id, command, key),
      () => {
        setEditor(null);
        setConfirm(null);
      },
    );
  }
  async function refreshEditor() {
    if (!editor || editor === "new") return;
    const request = ++editorRequest.current;
    try {
      const latest = await client.detail(editor.id, true);
      if (scopeRef.current !== scope || editorRequest.current !== request)
        return;
      setEditor(latest);
      setConflict(false);
      setEditError(
        t(
          "已取得最新安排，請確認下方人選再儲存。",
          "Latest assignment loaded. Review your selection before saving.",
        ),
      );
      void load();
    } catch (e) {
      if (scopeRef.current === scope && editorRequest.current === request)
        setEditError(describeError(e));
    }
  }
  async function openCopy() {
    if (!ready) return;
    const request = ++copyRequest.current;
    setCopyOpen(true);
    setConflict(false);
    setEditError("");
    setSource([]);
    setSourceId("month");
    setRetain(false);
    setCopyLoading(true);
    const target = scope;
    try {
      const rows = await allAssignments(
        client,
        team,
        moveMonth(month, -1),
        zone,
      );
      if (target === scopeRef.current && request === copyRequest.current)
        setSource(rows);
    } catch (e) {
      if (target === scopeRef.current && request === copyRequest.current)
        setEditError(describeError(e));
    } finally {
      if (target === scopeRef.current && request === copyRequest.current)
        setCopyLoading(false);
    }
  }
  const overlaps = overlappingIDs(items),
    drafts = items.filter((a) => a.draft && !a.cancelled),
    attention = (a: ServiceAssignment) =>
      !a.cancelled &&
      (!a.assigneeMemberId ||
        a.needsAttention ||
        a.helpOpen ||
        overlaps.has(a.id));
  const publishable = drafts.filter(
    (a) => !a.needsAttention && Date.parse(a.startsAt) > Date.now(),
  );
  const futureOccurrences = occurrences.filter(
    (o) => Date.parse(o.startsAt) > Date.now(),
  );
  const name = (a: ServiceAssignment) =>
    a.assigneeMemberId
      ? a.assigneeName ||
        people.find((p) => p.id === a.assigneeMemberId)?.name ||
        t("原服事人員", "Assigned member")
      : t("待補", "Unassigned");
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, {
      timeZone: zone,
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  const visible = items.filter((a) =>
    filter === "cancelled"
      ? a.cancelled
      : !a.cancelled &&
        (filter === "draft"
          ? a.draft
          : filter === "attention"
            ? attention(a)
            : true),
  );
  const groups = new Map<
    string,
    { name: string; starts: string; rows: ServiceAssignment[] }
  >();
  if (filter === "all")
    for (const o of occurrences)
      groups.set(o.occurrenceId, {
        name: o.meetingName,
        starts: o.startsAt,
        rows: [],
      });
  for (const a of visible) {
    const group = groups.get(a.occurrenceId) ?? {
      name: a.meetingName,
      starts: a.startsAt,
      rows: [],
    };
    group.rows.push(a);
    groups.set(a.occurrenceId, group);
  }
  const plan = copyPlan(
    team,
    sourceId === "month"
      ? source
      : source.filter((a) => a.occurrenceId === sourceId),
    occurrences,
    items,
    retain,
  )
    .filter((a) =>
      futureOccurrences.some(
        (o) =>
          o.meetingId === a.meetingId && o.occurrenceDate === a.occurrenceDate,
      ),
    )
    .map((a) => ({
      ...a,
      assigneeMemberId: people.some((p) => p.id === a.assigneeMemberId)
        ? a.assigneeMemberId
        : undefined,
    }));
  const sourceGroups = [
    ...new Map(
      source.filter((a) => !a.cancelled).map((a) => [a.occurrenceId, a]),
    ).values(),
  ];
  const blocked = !!(
    editor &&
    editor !== "new" &&
    (editor.cancelled || Date.parse(editor.startsAt) <= Date.now())
  );
  if (!enabled)
    return (
      <EmptyState
        title={t(
          "此環境尚未開放服事排班。",
          "Service scheduling is unavailable.",
        )}
      />
    );
  return (
    <section className="page-stack service-roster">
      {unsaved.dialog}
      <h1>{t("服事班表", "Service roster")}</h1>
      <div className="service-toolbar">
        <Select
          label={t("團契", "Fellowship")}
          selectedKey={team}
          items={teams.map((a) => ({ id: a.id, label: a.name }))}
          onSelectionChange={(value) => unsaved.confirmDiscard(() => setTeam(value))}
          isDisabled={saving || teamLoading}
        />
        <div className="service-month">
          <IconButton
            icon={<ChevronLeft size={18} />}
            aria-label={t("上個月", "Previous month")}
            onPress={() => unsaved.confirmDiscard(() => setMonth(moveMonth(month, -1)))}
            isDisabled={saving || month <= moveMonth(currentMonth(zone), -1)}
          />
          <label>
            <span className="sr-only">{t("月份", "Month")}</span>
            <input
              type="month"
              value={month}
              min={moveMonth(currentMonth(zone), -1)}
              max={moveMonth(currentMonth(zone), 12)}
              disabled={saving}
              onChange={(e) => {
                const value = e.target.value;
                if (/^\d{4}-\d{2}$/.test(value))
                  unsaved.confirmDiscard(() => setMonth(value));
              }}
            />
          </label>
          <IconButton
            icon={<ChevronRight size={18} />}
            aria-label={t("下個月", "Next month")}
            onPress={() => unsaved.confirmDiscard(() => setMonth(moveMonth(month, 1)))}
            isDisabled={saving || month >= moveMonth(currentMonth(zone), 12)}
          />
        </div>
        <Select
          label={t("時區", "Time zone")}
          selectedKey={zone}
          items={[
            ...new Set([
              "Asia/Taipei",
              "UTC",
              zone,
              ...occurrences.map((o) => o.timezone),
            ]),
          ].map((id) => ({ id, label: id }))}
          onSelectionChange={(value) => unsaved.confirmDiscard(() => setZone(value))}
          isDisabled={saving}
        />
        <div className="service-toolbar-actions">
          <Button
            variant="secondary"
            onPress={() => void openCopy()}
            isDisabled={!ready || saving}
          >
            <Copy size={16} />
            {t("沿用上月", "Reuse last month")}
          </Button>
          <Button
            variant="secondary"
            onPress={() => openEditor("new")}
            isDisabled={!ready || saving || !futureOccurrences.length}
          >
            <Plus size={16} />
            {t("新增任務", "New assignment")}
          </Button>
          <Button
            onPress={() => {
              setPublishItems(publishable.slice(0, 100));
              setConflict(false);
              setPublishOpen(true);
              setEditError("");
            }}
            isDisabled={!ready || saving || !publishable.length}
          >
            {t("發布", "Publish")} {Math.min(publishable.length, 100)}
          </Button>
        </div>
      </div>
      {teamLoading ? (
        <Skeleton label={t("載入團契", "Loading fellowships")} />
      ) : teamError ? (
        <div role="alert" className="error-notice">
          {t("無法載入團契權限。", "Could not load management access.")}
          <Button variant="ghost" onPress={() => setRetry((v) => v + 1)}>
            {t("重試", "Retry")}
          </Button>
        </div>
      ) : !teams.length ? (
        <EmptyState
          title={t("目前沒有可管理的團契", "No fellowships to manage")}
        />
      ) : null}
      {notice ? (
        <p role="status" className="service-notice">
          {notice}
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="error-notice">
          {error}
          <Button variant="ghost" onPress={() => void load()}>
            {t("重試載入", "Retry loading")}
          </Button>
        </div>
      ) : null}
      {team && (
        <div
          className="service-filters"
          role="group"
          aria-label={t("班表篩選", "Roster filters")}
        >
          {[
            ["all", t("全部", "All"), items.filter((a) => !a.cancelled).length],
            [
              "attention",
              t("待處理", "Needs attention"),
              items.filter(attention).length,
            ],
            ["draft", t("草稿", "Drafts"), drafts.length],
            [
              "cancelled",
              t("已取消", "Cancelled"),
              items.filter((a) => a.cancelled).length,
            ],
          ].map(([id, text, count]) => (
            <Button
              key={id}
              size="sm"
              variant={filter === id ? "soft" : "ghost"}
              aria-pressed={filter === id}
              onPress={() => setFilter(String(id))}
            >
              {text} {ready ? count : ""}
            </Button>
          ))}
        </div>
      )}
      {loading ? (
        <Skeleton label={t("載入班表", "Loading roster")} />
      ) : (
        ready &&
        (!groups.size ? (
          <EmptyState
            title={t("這個範圍沒有服事任務", "No assignments in this view")}
          />
        ) : (
          <div className="service-groups">
            {[...groups.entries()]
              .sort((a, b) => a[1].starts.localeCompare(b[1].starts))
              .map(([id, g]) => (
                <section
                  key={id}
                  className="service-group"
                  aria-label={`${date(g.starts)} ${g.name}`}
                >
                  <header>
                    <div>
                      <time>{date(g.starts)}</time>
                      <h2>{g.name}</h2>
                    </div>
                    {Date.parse(g.starts) > Date.now() && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => openEditor("new", id)}
                        isDisabled={
                          saving ||
                          !occurrences.some((o) => o.occurrenceId === id)
                        }
                      >
                        {t("新增任務", "New assignment")}
                      </Button>
                    )}
                  </header>
                  {g.rows.length ? (
                    g.rows.map((a) => (
                      <div key={a.id} className="service-row">
                        <strong>{a.label}</strong>
                        <span>{name(a)}</span>
                        <div className="service-badges">
                          {a.draft && (
                            <StatusBadge>
                              {Date.parse(a.startsAt) <= Date.now()
                                ? t("草稿已過期", "Expired draft")
                                : t("草稿", "Draft")}
                            </StatusBadge>
                          )}
                          {a.cancelled ? (
                            <StatusBadge>
                              {t("已取消", "Cancelled")}
                            </StatusBadge>
                          ) : (
                            <>
                              {!a.assigneeMemberId && (
                                <StatusBadge tone="warning">
                                  {t("待補", "Unassigned")}
                                </StatusBadge>
                              )}
                              {a.needsAttention && (
                                <StatusBadge tone="danger">
                                  {t("資格異動", "Eligibility changed")}
                                </StatusBadge>
                              )}
                              {a.helpOpen && (
                                <StatusBadge tone="warning">
                                  {t("需要協助", "Help requested")}
                                </StatusBadge>
                              )}
                              {a.request?.status === "active" && (
                                <StatusBadge>
                                  {t("代班中", "Replacement pending")}
                                </StatusBadge>
                              )}
                              {overlaps.has(a.id) && (
                                <StatusBadge tone="warning">
                                  {t("本團契時段重疊", "Overlapping duties")}
                                </StatusBadge>
                              )}
                            </>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${t("調整", "Edit")} ${a.label} ${date(a.startsAt)}`}
                          onPress={() => openEditor(a)}
                          isDisabled={saving}
                        >
                          {a.cancelled || Date.parse(a.startsAt) <= Date.now()
                            ? t("檢視", "View")
                            : a.helpOpen
                              ? t("處理", "Resolve")
                              : t("調整", "Edit")}
                        </Button>
                      </div>
                    ))
                  ) : (
                    <p className="service-empty">
                      {t("尚未排班", "Not scheduled yet")}
                    </p>
                  )}
                </section>
              ))}
          </div>
        ))
      )}
      <Drawer
        title={
          editor === "new"
            ? t("新增服事任務", "New assignment")
            : t("調整服事任務", "Edit assignment")
        }
        isOpen={editor !== null}
        onOpenChange={(open) => {
          if (!open && !saving) {
            unsaved.confirmDiscard(() => {
              editorRequest.current++;
              setEditor(null);
            });
          }
        }}
        isDismissable={!saving}
        closeLabel={t("關閉", "Close")}
      >
        <form
          className="service-editor"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              editor &&
              editor !== "new" &&
              !editor.draft &&
              (editor.request?.status === "active" ||
                (!assignee && editor.assigneeMemberId))
            )
              setConfirm("update");
            else save();
          }}
        >
          {editor && editor !== "new" && (
            <div className="service-context">
              <strong>{editor.meetingName}</strong>
              <p>{date(editor.startsAt)}</p>
              <p>
                {t("目前人選：", "Currently assigned: ")}
                {name(editor)}
              </p>
              {editor.timeZone !== zone && <p>{editor.timeZone}</p>}
              {!editor.draft && !blocked && (
                <p>
                  {t(
                    "儲存後立即更新已發布安排。",
                    "Changes take effect immediately.",
                  )}
                </p>
              )}
            </div>
          )}
          {editError && (
            <p role="alert" className="error-notice">
              {editError}
            </p>
          )}
          {conflict && (
            <Button variant="secondary" onPress={() => void refreshEditor()}>
              {t("載入最新安排", "Load latest assignment")}
            </Button>
          )}
          <fieldset disabled={saving || blocked}>
            {editor === "new" && (
              <Select
                label={t("聚會場次", "Meeting occurrence")}
                selectedKey={occurrence}
                items={futureOccurrences.map((o) => ({
                  id: o.occurrenceId,
                  label: `${date(o.startsAt)} ${o.meetingName}`,
                }))}
                onSelectionChange={setOccurrence}
                isDisabled={saving}
              />
            )}
            <Field
              label={t("任務名稱", "Duty")}
              value={label}
              onChange={setLabel}
              isRequired
              maxLength={120}
            />
            <SearchableSelect
              label={t("服事人員", "Assignee")}
              inputValue={search}
              onInputChange={setSearch}
              selectedKey={assignee || null}
              selectedLabel={
                people.find((p) => p.id === assignee)?.name ||
                (assignee && editor && editor !== "new"
                  ? `${name(editor)} · ${t("資格異動", "Eligibility changed")}`
                  : t("留空待補", "Leave unassigned"))
              }
              onSelectionChange={setAssignee}
              items={people
                .filter(
                  (p) =>
                    !search ||
                    p.name
                      .toLocaleLowerCase()
                      .includes(search.toLocaleLowerCase()),
                )
                .map((p) => ({ id: p.id, label: p.name }))}
              emptyText={t("沒有符合的人員", "No matching members")}
              loadingText={t("載入中", "Loading")}
            />
            {assignee && (
              <Button variant="ghost" size="sm" onPress={() => setAssignee("")}>
                {t("移除選取人員", "Remove selection")}
              </Button>
            )}
            <Button
              type="submit"
              isDisabled={
                saving ||
                conflict ||
                !label.trim() ||
                (editor === "new" && !occurrence)
              }
            >
              {saving
                ? t("儲存中…", "Saving…")
                : editor === "new" || (editor && editor.draft)
                  ? t("儲存草稿", "Save draft")
                  : t("儲存變更", "Save changes")}
            </Button>
            {editor && editor !== "new" && (
              <div className="service-secondary">
                {editor.helpOpen && (
                  <Button
                    variant="secondary"
                    onPress={() => save("resolve-help")}
                    isDisabled={saving}
                  >
                    {t("標記求助已處理", "Resolve help request")}
                  </Button>
                )}
                {editor.assigneeMemberId && (
                  <Button
                    variant="secondary"
                    onPress={() => setConfirm("assign")}
                    isDisabled={saving}
                  >
                    {t("清空人選", "Clear assignment")}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onPress={() => setConfirm("cancel")}
                  isDisabled={saving}
                >
                  {t("取消任務", "Cancel duty")}
                </Button>
              </div>
            )}
          </fieldset>
          {editor &&
            editor !== "new" &&
            editor.draft &&
            !editor.cancelled &&
            blocked && (
              <Button
                variant="secondary"
                onPress={() => setConfirm("cancel")}
                isDisabled={saving}
              >
                {t("取消過期草稿", "Cancel expired draft")}
              </Button>
            )}
        </form>
      </Drawer>
      <Dialog
        title={
          confirm === "cancel"
            ? t("取消這項服事？", "Cancel this duty?")
            : confirm === "assign"
              ? t("清空目前人選？", "Clear the current assignee?")
              : t("確認變更人選", "Confirm reassignment")
        }
        isOpen={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setConfirm(null);
        }}
        isDismissable={!saving}
        closeLabel={t("關閉", "Close")}
      >
        <p>
          {confirm === "cancel"
            ? t("此任務將標記為已取消。", "This duty will be cancelled.")
            : confirm === "assign"
              ? t(
                  "任務會保留，並標記為待補。",
                  "The duty remains and becomes unassigned.",
                )
              : t(
                  "這次安排會立即更新。",
                  "This assignment changes immediately.",
                )}
        </p>
        {editor && editor !== "new" && editor.request?.status === "active" && (
          <p>
            {t(
              "目前的代班請求將結束。",
              "The active replacement request will close.",
            )}
          </p>
        )}
        {editError && <p role="alert">{editError}</p>}
        <div className="service-dialog-actions">
          <Button
            variant="secondary"
            onPress={() => setConfirm(null)}
            isDisabled={saving}
          >
            {t("返回", "Back")}
          </Button>
          <Button
            variant="danger"
            onPress={() => {
              if (confirm) save(confirm);
            }}
            isDisabled={saving || conflict}
          >
            {t("確認", "Confirm")}
          </Button>
        </div>
      </Dialog>
      <Dialog
        title={t("發布班表", "Publish assignments")}
        isOpen={publishOpen}
        onOpenChange={(open) => {
          if (!open && !saving) setPublishOpen(false);
        }}
        isDismissable={!saving}
        closeLabel={t("關閉", "Close")}
      >
        <div className="service-editor">
          <p>
            {t(
              `將發布 ${publishItems.length} 項草稿，成員即可查看。`,
              `Publish ${publishItems.length} drafts for members to view.`,
            )}
          </p>
          {publishable.length > 100 && (
            <p>
              {t(
                "本次先發布前 100 項，其餘仍保留為草稿。",
                "This batch contains the first 100 drafts; remaining drafts stay unpublished.",
              )}
            </p>
          )}
          <p>
            {t(
              `待補 ${publishItems.filter((a) => !a.assigneeMemberId).length} 項 · 本團契時段重疊 ${publishItems.filter((a) => overlaps.has(a.id)).length} 項`,
              `Unassigned: ${publishItems.filter((a) => !a.assigneeMemberId).length} · Overlaps: ${publishItems.filter((a) => overlaps.has(a.id)).length}`,
            )}
          </p>
          {drafts.length > publishable.length && (
            <p>
              {t(
                "已過期或資格異動的草稿不包含在本次發布。",
                "Past or ineligible drafts are excluded from this publication.",
              )}
            </p>
          )}
          <ul className="service-preview-list">
            {publishItems.map((a) => (
              <li key={a.id}>
                {date(a.startsAt)} · {a.label} · {name(a)}
              </li>
            ))}
          </ul>
          {editError && (
            <p role="alert" className="error-notice">
              {editError}
            </p>
          )}
          {conflict && (
            <Button
              variant="secondary"
              onPress={() => {
                setPublishOpen(false);
                void load();
              }}
            >
              {t("重新檢視班表", "Review latest roster")}
            </Button>
          )}
          <Button
            isDisabled={
              saving ||
              conflict ||
              publishItems.some(
                (a) => a.needsAttention || Date.parse(a.startsAt) <= Date.now(),
              )
            }
            onPress={() => {
              const refs = publishItems.map((a) => ({
                id: a.id,
                expectedVersion: a.version,
              }));
              void write(
                refs,
                (key) => client.publish(team, refs, key),
                () => setPublishOpen(false),
              );
            }}
          >
            {saving
              ? t("發布中…", "Publishing…")
              : t("確認發布", "Confirm publication")}
          </Button>
          {publishItems.some(
            (a) => a.needsAttention || Date.parse(a.startsAt) <= Date.now(),
          ) && (
            <p role="alert">
              {t(
                "請先處理已過期或資格異動的任務。",
                "Resolve past or ineligible assignments first.",
              )}
            </p>
          )}
        </div>
      </Dialog>
      <Dialog
        title={t(
          "沿用上月／套用場次範本",
          "Reuse last month / occurrence template",
        )}
        isOpen={copyOpen}
        onOpenChange={(open) => {
          if (!open && !saving) {
            copyRequest.current++;
            setCopyOpen(false);
          }
        }}
        isDismissable={!saving}
        closeLabel={t("關閉", "Close")}
      >
        <div className="service-editor">
          {copyLoading ? (
            <Skeleton label={t("載入上月班表", "Loading previous month")} />
          ) : (
            <>
              <Select
                label={t("來源範本", "Source template")}
                selectedKey={sourceId}
                onSelectionChange={setSourceId}
                isDisabled={saving}
                items={[
                  {
                    id: "month",
                    label: t(
                      "上月各場次，依同聚會順序對應",
                      "Last month, matched by meeting and occurrence order",
                    ),
                  },
                  ...sourceGroups.map((a) => ({
                    id: a.occurrenceId,
                    label: `${date(a.startsAt)} ${a.meetingName}`,
                  })),
                ]}
              />
              <label>
                <input
                  type="checkbox"
                  checked={retain}
                  disabled={saving}
                  onChange={(e) => setRetain(e.target.checked)}
                />{" "}
                {t("保留仍符合資格的人選", "Keep eligible assignees")}
              </label>
              <p>
                {t(
                  "只套用到同聚會尚未排班的未來場次。多出的場次沿用最後一場；預設人選留空。",
                  "Apply to empty future occurrences of the same meeting. Extra occurrences reuse the last template. Assignees are empty by default.",
                )}
              </p>
              <ul className="service-preview-list">
                {plan.map((a, i) => (
                  <li key={i}>
                    {a.occurrenceDate} · {a.label} ·{" "}
                    {people.find((p) => p.id === a.assigneeMemberId)?.name ??
                      t("待補", "Unassigned")}
                  </li>
                ))}
              </ul>
              {!plan.length && (
                <p>
                  {t(
                    "沒有可套用的任務或空白場次。",
                    "No matching template or empty occurrences.",
                  )}
                </p>
              )}
              {plan.length > 100 && (
                <p role="alert">
                  {t(
                    "超過 100 項，請改選單一場次範本。",
                    "More than 100 duties. Choose a single occurrence template.",
                  )}
                </p>
              )}
              <Button
                onPress={() =>
                  void write(
                    { copy: plan },
                    (key) => client.createDrafts(team, plan, key),
                    () => setCopyOpen(false),
                  )
                }
                isDisabled={saving || !plan.length || plan.length > 100}
              >
                {t(
                  `建立 ${plan.length} 項草稿`,
                  `Create ${plan.length} drafts`,
                )}
              </Button>
            </>
          )}
          {editError && (
            <p role="alert" className="error-notice">
              {editError}
            </p>
          )}
          {editError && (
            <Button
              variant="secondary"
              isDisabled={saving}
              onPress={() => {
                setCopyOpen(false);
                void load();
              }}
            >
              {t("重新載入班表", "Reload roster")}
            </Button>
          )}
        </div>
      </Dialog>
    </section>
  );
}
