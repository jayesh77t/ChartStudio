import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { loadWorkspaceDataset, removeWorkspaceDataset, saveWorkspaceDataset, workspaceStorage } from "./workspace-storage";
import { withDateParts } from "./date-parts";
import { isIdentifierColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "./kpi";
import type { Aggregation, AiMessage, AiMode, ChartSpec, DashboardDefinition, DataRow, Widget } from "./types";

const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
let datasetSaveTimer: ReturnType<typeof setTimeout> | null = null;
let ignoreNextDatasetWrite = false;

function queueDatasetSave(rows: DataRow[]) {
  if (datasetSaveTimer) clearTimeout(datasetSaveTimer);
  datasetSaveTimer = setTimeout(() => {
    datasetSaveTimer = null;
    if (!rows.length) void removeWorkspaceDataset();
    else void saveWorkspaceDataset(rows);
  }, 180);
}

interface WorkspaceState {
  rows: DataRow[];
  fileName: string;
  projectName: string;
  cloudProjectId: string | null;
  charts: ChartSpec[];
  widgets: Widget[];
  dashboards: DashboardDefinition[];
  selectedDashboardId: string;
  hiddenColumns: string[];
  aiMessages: AiMessage[];
  aiMode: AiMode;
  history: DataRow[][];
  future: DataRow[][];
  setAiMessages: (messages: AiMessage[]) => void;
  setAiMode: (mode: AiMode) => void;
  setRows: (rows: DataRow[], fileName?: string) => void;
  setProjectName: (name: string) => void;
  setCloudProjectId: (id: string | null) => void;
  setGeneratedDashboard: (charts: ChartSpec[], dashboard: DashboardDefinition) => void;
  loadCloudProject: (value: { id: string; name: string; fileName: string; rows: DataRow[]; charts: ChartSpec[]; widgets: Widget[]; dashboards?: DashboardDefinition[]; selectedDashboardId?: string }) => void;
  updateCell: (rowIndex: number, key: string, value: string) => void;
  addRow: () => void;
  removeRow: (rowIndex: number) => void;
  addColumn: (name: string) => void;
  removeColumn: (name: string) => void;
  renameColumn: (oldName: string, newName: string) => void;
  toggleColumn: (name: string) => void;
  undo: () => void;
  redo: () => void;
  saveChart: (chart: ChartSpec) => void;
  addChart: (kind?: ChartSpec["kind"]) => ChartSpec;
  removeChart: (id: string) => void;
  addWidget: (widget: Widget) => void;
  removeWidget: (id: string) => void;
  reorderWidget: (from: string, to: string) => void;
  createDashboard: (name: string) => string;
  selectDashboard: (id: string) => void;
  renameDashboard: (name: string) => void;
  updateDashboard: (patch: Partial<Pick<DashboardDefinition, "name" | "theme" | "slicers" | "slicerStyles" | "filters">>) => void;
  clearWorkspace: () => void;
}

function takeSnapshot(state: WorkspaceState): DataRow[][] {
  return [...state.history.slice(-19), state.rows.map((row) => ({ ...row }))];
}

export const useWorkspaceStore = create<WorkspaceState>()(persist((set, get) => ({
  rows: [],
  fileName: "",
  projectName: "",
  cloudProjectId: null,
  charts: [],
  widgets: [],
  dashboards: [],
  selectedDashboardId: "",
  hiddenColumns: [],
  aiMessages: [],
  aiMode: "charts",
  history: [],
  future: [],
  setAiMessages: (aiMessages) => set({ aiMessages }),
  setAiMode: (aiMode) => set({ aiMode }),
  setRows: (rows, fileName) => {
    const name = fileName ?? "Imported dataset";
    set({ rows: withDateParts(rows), fileName: name, projectName: name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), cloudProjectId: null, charts: [], widgets: [], dashboards: [], selectedDashboardId: "", hiddenColumns: [], aiMessages: [], history: [], future: [] });
  },
  setProjectName: (projectName) => set({ projectName }),
  setCloudProjectId: (cloudProjectId) => set({ cloudProjectId }),
  setGeneratedDashboard: (charts, dashboard) => set({ charts, dashboards: [dashboard], selectedDashboardId: dashboard.id, widgets: dashboard.widgets }),
  loadCloudProject: ({ id: cloudProjectId, name, fileName, rows, charts, widgets, dashboards, selectedDashboardId }) => set((state) => {
    const id = selectedDashboardId ?? state.selectedDashboardId;
    const currentDashboards = dashboards?.length ? dashboards : [{ id, name, widgets }];
    const selected = currentDashboards.find((item) => item.id === id) ?? currentDashboards[0];
    return { cloudProjectId, projectName: name, fileName, rows: withDateParts(rows), charts, widgets: selected.widgets, dashboards: currentDashboards, selectedDashboardId: selected.id, aiMessages: [], history: [], future: [] };
  }),
  updateCell: (rowIndex, key, value) => set((state) => {
    if (!state.rows[rowIndex]) return state;
    const rows = state.rows.map((row, index) => index === rowIndex ? { ...row, [key]: value } : row);
    return { rows, history: takeSnapshot(state), future: [] };
  }),
  addRow: () => set((state) => {
    const keys = Object.keys(state.rows[0] ?? { Column: "" });
    return { rows: [...state.rows, Object.fromEntries(keys.map((key) => [key, ""]))], history: takeSnapshot(state), future: [] };
  }),
  removeRow: (rowIndex) => set((state) => ({ rows: state.rows.filter((_, index) => index !== rowIndex), history: takeSnapshot(state), future: [] })),
  addColumn: (name) => set((state) => {
    const clean = name.trim();
    if (!clean || Object.keys(state.rows[0] ?? {}).includes(clean)) return state;
    return { rows: state.rows.map((row) => ({ ...row, [clean]: "" })), history: takeSnapshot(state), future: [] };
  }),
  removeColumn: (name) => set((state) => ({ rows: state.rows.map((row) => { const copy = { ...row }; delete copy[name]; return copy; }), hiddenColumns: state.hiddenColumns.filter((key) => key !== name), history: takeSnapshot(state), future: [] })),
  renameColumn: (oldName, newName) => set((state) => {
    const clean = newName.trim();
    if (!clean || clean === oldName || Object.keys(state.rows[0] ?? {}).includes(clean)) return state;
    return { rows: state.rows.map((row) => { const copy = { ...row }; copy[clean] = copy[oldName]; delete copy[oldName]; return copy; }), history: takeSnapshot(state), future: [] };
  }),
  toggleColumn: (name) => set((state) => ({ hiddenColumns: state.hiddenColumns.includes(name) ? state.hiddenColumns.filter((key) => key !== name) : [...state.hiddenColumns, name] })),
  undo: () => set((state) => {
    const prior = state.history.at(-1);
    if (!prior) return state;
    return { rows: prior, history: state.history.slice(0, -1), future: [state.rows, ...state.future].slice(0, 20) };
  }),
  redo: () => set((state) => {
    const next = state.future[0];
    if (!next) return state;
    return { rows: next, history: [...state.history, state.rows].slice(-20), future: state.future.slice(1) };
  }),
  saveChart: (chart) => set((state) => ({ charts: state.charts.some((item) => item.id === chart.id) ? state.charts.map((item) => item.id === chart.id ? chart : item) : [...state.charts, chart] })),
  addChart: (kind = "bar") => {
    const state = get();
    const profiles = profileColumns(state.rows);
    const keys = profiles.map((column) => column.name);
    const dimensions = profiles.filter((column) => column.type !== "number").map((column) => column.name);
    const measures = recommendedMeasuresFromProfiles(profiles, state.rows.length);
    const xKey = dimensions[0] ?? keys[0] ?? "Category";
    const yKey = measures[0] ?? profiles.find((column) => column.type === "number")?.name ?? keys[1] ?? keys[0] ?? "Value";
    const seriesKey = profiles.find((column) => column.name !== xKey && column.name !== yKey && column.type !== "number" && column.unique >= 2 && column.unique <= 8 && !isIdentifierColumn(column.name))?.name;
    const chart = { id: makeId(), title: "New chart", kind, xKey, yKey, seriesKey, aggregation: (measures.length ? preferredAggregation(yKey) : "COUNT") as Aggregation, color: "#6c5ce7" };
    set({ charts: [...state.charts, chart] });
    return chart;
  },
  removeChart: (id) => set((state) => {
    const widgets = state.widgets.filter((widget) => widget.kind !== "chart" || widget.chartId !== id);
    return { charts: state.charts.filter((chart) => chart.id !== id), widgets, dashboards: state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, widgets } : dashboard) };
  }),
  addWidget: (widget) => set((state) => {
    const widgets = widget.kind === "kpi"
      ? (() => { const lastKpi = state.widgets.reduce((last, item, index) => item.kind === "kpi" ? index : last, -1) + 1; return [...state.widgets.slice(0, lastKpi), widget, ...state.widgets.slice(lastKpi)]; })()
      : [...state.widgets, widget];
    return { widgets, dashboards: state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, widgets } : dashboard) };
  }),
  removeWidget: (id) => set((state) => {
    const widgets = state.widgets.filter((widget) => widget.id !== id);
    return { widgets, dashboards: state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, widgets } : dashboard) };
  }),
  reorderWidget: (from, to) => set((state) => {
    const rows = [...state.widgets];
    const fromIndex = rows.findIndex((widget) => widget.id === from);
    const toIndex = rows.findIndex((widget) => widget.id === to);
    if (fromIndex < 0 || toIndex < 0) return state;
    const [item] = rows.splice(fromIndex, 1);
    rows.splice(toIndex, 0, item);
    return { widgets: rows, dashboards: state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, widgets: rows } : dashboard) };
  }),
  createDashboard: (name) => {
    const id = makeId();
    const dashboard: DashboardDefinition = { id, name, widgets: [], theme: "classic", slicers: [], filters: {} };
    set((state) => ({ dashboards: [...state.dashboards, dashboard], selectedDashboardId: id, widgets: [] }));
    return id;
  },
  selectDashboard: (id) => set((state) => {
    const dashboard = state.dashboards.find((item) => item.id === id);
    return dashboard ? { selectedDashboardId: id, widgets: dashboard.widgets } : state;
  }),
  renameDashboard: (name) => set((state) => ({ dashboards: state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, name } : dashboard) })),
  updateDashboard: (patch) => set((state) => {
    const dashboards = state.dashboards.map((dashboard) => dashboard.id === state.selectedDashboardId ? { ...dashboard, ...patch } : dashboard);
    return { dashboards };
  }),
  clearWorkspace: () => set({ rows: [], fileName: "", projectName: "", cloudProjectId: null, charts: [], widgets: [], dashboards: [], selectedDashboardId: "", hiddenColumns: [], aiMessages: [], history: [], future: [] }),
}), {
  name: "chart-studio-workspace-v2",
  storage: createJSONStorage(() => workspaceStorage),
  skipHydration: true,
  partialize: (state) => ({ fileName: state.fileName, projectName: state.projectName, cloudProjectId: state.cloudProjectId, charts: state.charts, widgets: state.widgets, dashboards: state.dashboards, selectedDashboardId: state.selectedDashboardId, hiddenColumns: state.hiddenColumns, aiMessages: state.aiMessages, aiMode: state.aiMode }) as WorkspaceState,
}));

useWorkspaceStore.subscribe((state, previous) => {
  if (state.rows === previous.rows) return;
  if (ignoreNextDatasetWrite) { ignoreNextDatasetWrite = false; return; }
  queueDatasetSave(state.rows);
});

export async function hydrateWorkspace() {
  await useWorkspaceStore.persist.rehydrate();
  const current = useWorkspaceStore.getState();
  const loadedRows = await loadWorkspaceDataset();
  const storedRows = loadedRows ? withDateParts(loadedRows) : null;
  if (storedRows) {
    ignoreNextDatasetWrite = true;
    useWorkspaceStore.setState({ rows: storedRows });
  } else if (current.rows.length) {
    await saveWorkspaceDataset(current.rows);
  }
  // Rewrite legacy persisted state without the large row array.
  useWorkspaceStore.setState({ fileName: useWorkspaceStore.getState().fileName });
}
export const newId = makeId;

