import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const response = {
  category: "formula_install_on_request",
  total_items: 23_841,
  start_date: "2026-05-01",
  end_date: "2026-05-31",
  total_count: 9_016_160,
  items: [],
};

const item = {
  number: 1,
  formula: "gh",
  count: "249,855",
  percent: "2.77",
};

const record = recordFromItem(item, response, "install-on-request", "30d")!;

describe("Homebrew analytics subject helpers", () => {
  it("normalizes categories, periods, formula names, and counts", () => {
    expect(normalizeCategory("install")).toBe("install");
    expect(normalizeCategory("formula_install_on_request")).toBe("install-on-request");
    expect(normalizeCategory("build_error")).toBe("build-error");
    expect(normalizeCategory("bad")).toBe("install-on-request");
    expect(normalizeDays("90", "install")).toBe("90d");
    expect(normalizeDays("365d", "install-on-request")).toBe("365d");
    expect(normalizeDays("365d", "build-error")).toBe("30d");
    expect(normalizeFormula("openssl@3")).toBe("openssl@3");
    expect(normalizeFormula("xcodesorg/made/xcodes")).toBe("xcodesorg/made/xcodes");
    expect(normalizeFormula("python --HEAD")).toBe("python --HEAD");
    expect(normalizeFormula("bad formula!")).toBeUndefined();
    expect(parseCount("249,855")).toBe(249_855);
    expect(parsePercent("2.77")).toBe(2.77);
  });

  it("builds endpoint paths, URLs, and stable subject IDs", () => {
    expect(analyticsPath("install-on-request", "30d")).toBe("/analytics/install-on-request/30d.json");
    expect(analyticsUrl("install-on-request", "30d")).toBe("https://formulae.brew.sh/analytics/install-on-request/30d/");
    expect(formulaUrl("openssl@3")).toBe("https://formulae.brew.sh/formula/openssl%403");
    expect(formulaUrl("python --HEAD")).toBe("https://formulae.brew.sh/formula/python");
    expect(analyticsSubjectId("install-on-request", "30d", "openssl@3")).toBe("homebrew.analytics:install-on-request:30d:openssl%403");
    expect(parseAnalyticsSubjectId("homebrew.analytics:install-on-request:30d:openssl%403")).toEqual({ category: "install-on-request", days: "30d", formula: "openssl@3" });
  });

  it("maps analytics rows to subjects", () => {
    expect(record.formula).toBe("gh");
    expect(record.count).toBe(249_855);
    expect(record.percent).toBe(2.77);

    const subject = subjectFromRecord(record, "2026-05-31T07:00:00.000Z");
    expect(subject.id).toBe("homebrew.analytics:install-on-request:30d:gh");
    expect(subject.kind).toBe("homebrew.analytics");
    expect(subject.title).toBe("gh Homebrew install-on-request #1");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("top-10");
    expect(subject.priority).toBe(1);
    expect(subject.assignee).toBe("gh");
    expect(subject.url).toBe("https://formulae.brew.sh/formula/gh");
    expect(subject.created_at).toBe("2026-05-01T00:00:00.000Z");
    expect(subject.updated_at).toBe("2026-05-31T00:00:00.000Z");
    expect(subject.custom?.formula).toBe("gh");
    expect(subject.custom?.category).toBe("install-on-request");
    expect(subject.custom?.count).toBe(249_855);
    expect(subject.custom?.percent).toBe(2.77);
    expect(subject.custom?.total_count).toBe(9_016_160);
  });

  it("buckets rank and maps priority", () => {
    expect(rankBucket(1)).toBe("top-10");
    expect(rankBucket(99)).toBe("top-100");
    expect(rankBucket(999)).toBe("top-1000");
    expect(rankBucket(5000)).toBe("tracked");
    expect(nativeStatus(record)).toBe("top-10");
    expect(statusFromRecord(record)).toBe("ready");
    expect(priorityFromRecord({ ...record, rank: 5 })).toBe(1);
    expect(priorityFromRecord({ ...record, rank: 50 })).toBe(2);
    expect(priorityFromRecord({ ...record, rank: 500 })).toBe(3);
    expect(priorityFromRecord({ ...record, category: "build-error", rank: 25 })).toBe(1);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(record)).toEqual(expect.arrayContaining(["homebrew", "analytics", "category:install-on-request", "days:30d", "rank:top-10", "formula:gh"]));
    expect(matchesConfiguredFilters({ minCount: 1, limit: 10, apiUrl: "", category: "install-on-request", days: "30d", localQuery: "gh" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ minCount: 500_000, limit: 10, apiUrl: "", category: "install-on-request", days: "30d" }, record)).toBe(false);
    expect(matchesConfiguredFilters({ maxCount: 100, limit: 10, apiUrl: "", category: "install-on-request", days: "30d" }, record)).toBe(false);
    expect(matchesFilters({ limit: 10, apiUrl: "", category: "install-on-request", days: "30d" }, record, { labels_all: ["homebrew", "rank:top-10"] })).toBe(true);
    expect(matchesFilters({ limit: 10, apiUrl: "", category: "install-on-request", days: "30d" }, record, { assignee: ["node"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 10)).toBe(2);
    expect(listLimit({ limit: 500 }, 10)).toBe(10);
  });
});
