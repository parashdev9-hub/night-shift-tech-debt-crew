import { resolve } from "node:path";
import dotenv from "dotenv";
import type { NightCrewConfig } from "./types.js";

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePositiveFloat(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(
  workspaceDir = process.cwd(),
  overrides: Partial<NightCrewConfig> = {}
): NightCrewConfig {
  dotenv.config({ path: resolve(workspaceDir, ".env") });

  return {
    workspaceDir,
    stateFile: resolve(workspaceDir, "state/checkpoint.json"),
    logFile: resolve(workspaceDir, "runs/night-shift.log"),
    memoryFile: resolve(workspaceDir, "state/memory.json"),
    reportFile: resolve(workspaceDir, "MORNING_REPORT.md"),
    sonarToken: process.env.SONAR_TOKEN?.trim() || undefined,
    sonarProjectKey: process.env.SONAR_PROJECT_KEY?.trim() || undefined,
    sonarOrg: process.env.SONAR_ORG?.trim() || undefined,
    sonarApiBase: (process.env.SONAR_API_BASE?.trim() || "https://sonarcloud.io").replace(/\/+$/, ""),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
    cycleIntervalMs: parsePositiveInt(process.env.CYCLE_INTERVAL_MS, 240_000),
    taskPaceMs: parsePositiveInt(process.env.TASK_PACE_MS, 15_000),
    maxRunHours: parsePositiveFloat(process.env.MAX_RUN_HOURS, 6.5),
    maxItemsPerCycle: parsePositiveInt(process.env.MAX_ITEMS_PER_CYCLE, 3),
    tirionTimeoutMs: parsePositiveInt(process.env.TIRION_TIMEOUT_MS, 300_000),
    checkCommand: process.env.CHECK_COMMAND?.trim() || "npm run typecheck",
    dryRun: process.env.DRY_RUN === "true",
    once: false,
    ...overrides
  };
}
