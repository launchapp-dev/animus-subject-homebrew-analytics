import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-homebrew-analytics";
const VERSION = "0.1.0";
const SUBJECT_KIND = "homebrew.analytics";
const DEFAULT_API_URL = "https://formulae.brew.sh/api";
const DEFAULT_CATEGORY: HomebrewAnalyticsCategory = "install-on-request";
const DEFAULT_DAYS: HomebrewAnalyticsDays = "30d";

type HomebrewAnalyticsCategory = "install" | "install-on-request" | "build-error";
type HomebrewAnalyticsDays = "30d" | "90d" | "365d";

interface Config {
  apiUrl: string;
  category: HomebrewAnalyticsCategory;
  days: HomebrewAnalyticsDays;
  minCount?: number;
  maxCount?: number;
  localQuery?: string;
  limit: number;
}

interface HomebrewAnalyticsItem {
  number?: number;
  formula?: string;
  count?: string;
  percent?: string;
}

interface HomebrewAnalyticsResponse {
  category?: string;
  total_items?: number;
  start_date?: string;
  end_date?: string;
  total_count?: number;
  items?: HomebrewAnalyticsItem[];
}

interface AnalyticsRecord {
  formula: string;
  category: HomebrewAnalyticsCategory;
  days: HomebrewAnalyticsDays;
  rank: number;
  count: number;
  percent?: number;
  startDate?: string;
  endDate?: string;
  totalCount?: number;
  totalItems?: number;
  raw: HomebrewAnalyticsItem;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeApiUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number.parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(value) ? value : undefined;
}

function normalizeCategory(raw: string | undefined): HomebrewAnalyticsCategory {
  const value = (raw?.trim().toLowerCase() || DEFAULT_CATEGORY).replace(/_/g, "-");
  if (value === "install" || value === "formula-install") return "install";
  if (value === "install-on-request" || value === "formula-install-on-request") return "install-on-request";
  if (value === "build-error" || value === "formula-build-error") return "build-error";
  return DEFAULT_CATEGORY;
}

function normalizeDays(raw: string | undefined, category = DEFAULT_CATEGORY): HomebrewAnalyticsDays {
  const value = raw?.trim().toLowerCase() || DEFAULT_DAYS;
  let days: HomebrewAnalyticsDays = DEFAULT_DAYS;
  if (value === "30" || value === "30d") days = "30d";
  if (value === "90" || value === "90d") days = "90d";
  if (value === "365" || value === "365d") days = "365d";
  return category === "build-error" ? "30d" : days;
}

function normalizeFormula(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("\n") || trimmed.includes("\r")) return undefined;
  if (!/^[A-Za-z0-9@._+/-]+(?: --HEAD)?$/.test(trimmed)) return undefined;
  return trimmed;
}

function parseCount(raw: string | number | undefined): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.trunc(raw) : 0;
  const value = Number.parseInt((raw ?? "0").replace(/,/g, ""), 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function parsePercent(raw: string | number | undefined): number | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  if (!raw) return undefined;
  const value = Number.parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(value) ? value : undefined;
}

function readConfig(): Config {
  const category = normalizeCategory(optionalEnv("HOMEBREW_ANALYTICS_CATEGORY"));
  return {
    apiUrl: normalizeApiUrl(optionalEnv("HOMEBREW_ANALYTICS_API_URL"), DEFAULT_API_URL),
    category,
    days: normalizeDays(optionalEnv("HOMEBREW_ANALYTICS_DAYS"), category),
    minCount: readNumber(optionalEnv("HOMEBREW_ANALYTICS_MIN_COUNT")),
    maxCount: readNumber(optionalEnv("HOMEBREW_ANALYTICS_MAX_COUNT")),
    localQuery: optionalEnv("HOMEBREW_ANALYTICS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("HOMEBREW_ANALYTICS_LIMIT"), 10, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function analyticsSubjectId(category: HomebrewAnalyticsCategory, days: HomebrewAnalyticsDays, formula: string): string {
  return `${SUBJECT_KIND}:${category}:${days}:${encodePart(formula)}`;
}

function parseAnalyticsSubjectId(id: string): { category: HomebrewAnalyticsCategory; days: HomebrewAnalyticsDays; formula: string } {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const parts = raw.split(":");
  if (parts.length !== 3) throw new Error(`expected id '${SUBJECT_KIND}:<category>:<days>:<formula>', got '${id}'`);
  const category = normalizeCategory(parts[0]);
  const days = normalizeDays(parts[1], category);
  const formula = normalizeFormula(decodePart(parts[2] ?? ""));
  if (!formula) throw new Error(`expected id '${SUBJECT_KIND}:<category>:<days>:<formula>', got '${id}'`);
  return { category, days, formula };
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9@._+/-]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function analyticsPath(category: HomebrewAnalyticsCategory, days: HomebrewAnalyticsDays): string {
  return `/analytics/${category}/${days}.json`;
}

function analyticsUrl(category: HomebrewAnalyticsCategory, days: HomebrewAnalyticsDays): string {
  return `https://formulae.brew.sh/analytics/${category}/${days}/`;
}

function formulaUrl(formula: string): string {
  const [formulaName] = formula.split(" ");
  return `https://formulae.brew.sh/formula/${encodeURIComponent(formulaName ?? formula)}`;
}

function recordFromItem(item: HomebrewAnalyticsItem, response: HomebrewAnalyticsResponse, category: HomebrewAnalyticsCategory, days: HomebrewAnalyticsDays): AnalyticsRecord | undefined {
  const formula = normalizeFormula(item.formula ?? "");
  if (!formula) return undefined;
  return {
    formula,
    category,
    days,
    rank: item.number ?? 0,
    count: parseCount(item.count),
    percent: parsePercent(item.percent),
    startDate: response.start_date,
    endDate: response.end_date,
    totalCount: response.total_count,
    totalItems: response.total_items,
    raw: item,
  };
}

function rankBucket(rank: number): string {
  if (rank >= 1 && rank <= 10) return "top-10";
  if (rank <= 100) return "top-100";
  if (rank <= 1000) return "top-1000";
  return "tracked";
}

function nativeStatus(record: AnalyticsRecord): string {
  return rankBucket(record.rank);
}

function statusFromRecord(_record: AnalyticsRecord): SubjectStatus {
  return "ready";
}

function priorityFromRecord(record: AnalyticsRecord): number {
  if (record.category === "build-error" && record.rank <= 25) return 1;
  if (record.rank <= 10) return 1;
  if (record.rank <= 100) return 2;
  return 3;
}

function periodDate(value: string | undefined, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  const millis = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function labelsFromRecord(record: AnalyticsRecord): string[] {
  return [
    "homebrew",
    "analytics",
    `category:${record.category}`,
    `days:${record.days}`,
    `rank:${rankBucket(record.rank)}`,
    `formula:${normalizeLabelValue(record.formula)}`,
  ];
}

function subjectFromRecord(record: AnalyticsRecord, fetchedAt = new Date().toISOString()): Subject {
  return {
    id: analyticsSubjectId(record.category, record.days, record.formula),
    kind: SUBJECT_KIND,
    title: `${record.formula} Homebrew ${record.category} #${record.rank}`,
    description: `${record.formula} ranked #${record.rank} for Homebrew ${record.category} analytics over ${record.days} with ${record.count.toLocaleString("en-US")} events.`,
    status: statusFromRecord(record),
    created_at: periodDate(record.startDate, fetchedAt),
    updated_at: periodDate(record.endDate, fetchedAt),
    labels: labelsFromRecord(record),
    assignee: record.formula,
    url: formulaUrl(record.formula),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      formula: record.formula,
      category: record.category,
      days: record.days,
      rank: record.rank,
      count: record.count,
      percent: record.percent,
      start_date: record.startDate,
      end_date: record.endDate,
      total_count: record.totalCount,
      total_items: record.totalItems,
      analytics_url: analyticsUrl(record.category, record.days),
      formula_url: formulaUrl(record.formula),
      raw: record.raw,
    },
  };
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function matchesConfiguredFilters(config: Config, record: AnalyticsRecord): boolean {
  if (config.minCount !== undefined && record.count < config.minCount) return false;
  if (config.maxCount !== undefined && record.count > config.maxCount) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.formula,
    record.category,
    record.days,
    String(record.rank),
    String(record.count),
    String(record.percent ?? ""),
    record.startDate,
    record.endDate,
    nativeStatus(record),
  ].filter((value) => value !== undefined).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: AnalyticsRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class HomebrewAnalyticsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Homebrew Formulae API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(category = this.config.category, days = this.config.days): Promise<AnalyticsRecord[]> {
    const response = await this.requestJson<HomebrewAnalyticsResponse>(analyticsPath(category, days));
    return (response.items ?? [])
      .map((item) => recordFromItem(item, response, category, days))
      .filter((record): record is AnalyticsRecord => Boolean(record));
  }

  async get(category: HomebrewAnalyticsCategory, days: HomebrewAnalyticsDays, formula: string): Promise<AnalyticsRecord> {
    const records = await this.list(category, days);
    const record = records.find((candidate) => candidate.formula === formula);
    if (!record) throw new Error(`Homebrew analytics formula '${formula}' not found for ${category}/${days}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: HomebrewAnalyticsClient; config: Config } | null = null;
  const runtime = (): { client: HomebrewAnalyticsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new HomebrewAnalyticsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const limit = listLimit(params, config.limit);
      const records = await client.list();
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .slice(0, limit)
          .map((record) => subjectFromRecord(record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      const parsed = parseAnalyticsSubjectId(params.id);
      return subjectFromRecord(await client.get(parsed.category, parsed.days, parsed.formula));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["top-10", "top-100", "top-1000", "tracked"],
        status_dispatch_hints: [
          { native_status: "top-10", status: "ready" },
          { native_status: "top-100", status: "ready" },
          { native_status: "top-1000", status: "ready" },
          { native_status: "tracked", status: "ready" },
        ],
        custom_fields: ["formula", "category", "days", "rank", "count", "percent", "start_date", "end_date", "total_count", "total_items", "analytics_url", "formula_url", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  HomebrewAnalyticsClient,
  analyticsPath,
  analyticsSubjectId,
  analyticsUrl,
  formulaUrl,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  normalizeCategory,
  normalizeDays,
  normalizeFormula,
  parseAnalyticsSubjectId,
  parseCount,
  parsePercent,
  priorityFromRecord,
  rankBucket,
  recordFromItem,
  statusFromRecord,
  subjectFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Homebrew analytics subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "HOMEBREW_ANALYTICS_API_URL", description: `Optional Homebrew Formulae API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "HOMEBREW_ANALYTICS_CATEGORY", description: "Optional analytics category: install, install-on-request, or build-error. Defaults to install-on-request.", required: false },
    { name: "HOMEBREW_ANALYTICS_DAYS", description: "Optional analytics period: 30d, 90d, or 365d. Build-error always uses 30d.", required: false },
    { name: "HOMEBREW_ANALYTICS_MIN_COUNT", description: "Optional local minimum event-count filter.", required: false },
    { name: "HOMEBREW_ANALYTICS_MAX_COUNT", description: "Optional local maximum event-count filter.", required: false },
    { name: "HOMEBREW_ANALYTICS_LOCAL_QUERY", description: "Optional local text query applied to analytics rows after fetch.", required: false },
    { name: "HOMEBREW_ANALYTICS_LIMIT", description: "Optional maximum analytics row count from 1 to 100. Defaults to 10.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
