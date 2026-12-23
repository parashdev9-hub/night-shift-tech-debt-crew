import "dotenv/config";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";

import * as omegaCore from "@future-agi/omega-core";
import * as omegaMemory from "@future-agi/omega-memory";
import * as omegaSdk from "@future-agi/omega-sdk";

const execFileAsync = promisify(execFile);

interface CheckpointState {
  cycle: number;
  lastRunAt: string;
  status: "idle" | "running" | "completed" | "failed";
  sonarStatus?: string;
  lastError?: string;
  omegaModulesLoaded: {
    coreKeys: number;
    sdkKeys: number;
    memoryKeys: number;
  };
}

const workspaceDir = process.cwd();
const stateFile = resolve(workspaceDir, process.env.STATE_FILE ?? "state/checkpoint.json");
const logFile = resolve(workspaceDir, process.env.LOG_FILE ?? "runs/night-shift.log");

const maxCyclesEnv = process.env.MAX_CYCLES ? Number(process.env.MAX_CYCLES) : 0;
const maxCycles = Number.isFinite(maxCyclesEnv) && maxCyclesEnv > 0 ? maxCyclesEnv : Infinity;
const intervalMs = Number(process.env.LOOP_INTERVAL_MS ?? "300000"); // 5 min default
const runTirionHandoff = process.env.RUN_TIRION_HANDOFF === "true";
const tirionTimeoutMs = Number(process.env.TIRION_TIMEOUT_MS ?? "120000");

function ensureParentDirs(): void {
  mkdirSync(dirname(stateFile), { recursive: true });
  mkdirSync(dirname(logFile), { recursive: true });
}

function appendLog(level: "INFO" | "WARN" | "ERROR", message: string): void {
  ensureParentDirs();
  const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
  writeFileSync(logFile, line, { flag: "a", encoding: "utf8" });
}

function loadCheckpoint(): CheckpointState {
  const defaultState: CheckpointState = {
    cycle: 0,
    lastRunAt: new Date(0).toISOString(),
    status: "idle",
    omegaModulesLoaded: {
      coreKeys: Object.keys(omegaCore).length,
      sdkKeys: Object.keys(omegaSdk).length,
      memoryKeys: Object.keys(omegaMemory).length,
    },
  };

  if (!existsSync(stateFile)) {
    return defaultState;
  }

  try {
    const raw = readFileSync(stateFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<CheckpointState>;
    return {
      ...defaultState,
      ...parsed,
      omegaModulesLoaded: defaultState.omegaModulesLoaded,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendLog("WARN", `Checkpoint parse failed, starting fresh: ${msg}`);
    return defaultState;
  }
}

function saveCheckpointAtomic(state: CheckpointState): void {
  ensureParentDirs();
  const tmpFile = `${stateFile}.tmp.${process.pid}`;
  const payload = JSON.stringify(state, null, 2) + "\n";
  writeFileSync(tmpFile, payload, { encoding: "utf8" });
  renameSync(tmpFile, stateFile);
}

async function checkSonarQualityGate(): Promise<string> {
  const baseUrl = (process.env.SONAR_API_BASE ?? "https://sonarcloud.io").replace(/\/+$/, "");
  const projectKey = process.env.SONAR_PROJECT_KEY;
  const token = process.env.SONAR_TOKEN;

  if (!projectKey) {
    return "skipped (SONAR_PROJECT_KEY not set)";
  }

  const url = `${baseUrl}/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      return `http_${res.status}`;
    }
    const data = (await res.json()) as {
      projectStatus?: { status?: string };
    };
    return data.projectStatus?.status ?? "unknown";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return `error (${msg})`;
  } finally {
    clearTimeout(timer);
  }
}

async function runOptionalTirionFix(sonarStatus: string): Promise<void> {
  if (!runTirionHandoff) {
    return;
  }

  const prompt = [
    `Night crew cycle check. Sonar quality gate status: ${sonarStatus}.`,
    "Inspect only critical TypeScript or lint blockers in src/ and report concise findings without hanging.",
  ].join(" ");

  appendLog("INFO", "Starting non-interactive Tirion handoff");
  const { stdout, stderr } = await execFileAsync(
    "tirion",
    ["--prompt", prompt, "--prompt-permission-mode", "fail-on-ask"],
    {
      cwd: workspaceDir,
      timeout: tirionTimeoutMs,
      env: {
        ...process.env,
        PATH: `/usr/local/bin:${process.env.PATH ?? ""}`,
      },
    }
  );
  if (stdout.trim()) {
    appendLog("INFO", `Tirion stdout: ${stdout.trim().slice(0, 500)}`);
  }
  if (stderr.trim()) {
    appendLog("WARN", `Tirion stderr: ${stderr.trim().slice(0, 500)}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function main(): Promise<void> {
  ensureParentDirs();
  const state = loadCheckpoint();

  appendLog(
    "INFO",
    `Booting night-crew (resumed cycle=${state.cycle}, omega keys core=${state.omegaModulesLoaded.coreKeys}, sdk=${state.omegaModulesLoaded.sdkKeys}, memory=${state.omegaModulesLoaded.memoryKeys})`
  );

  let executedInSession = 0;

  while (executedInSession < maxCycles) {
    state.cycle += 1;
    executedInSession += 1;
    state.status = "running";
    state.lastRunAt = new Date().toISOString();
    delete state.lastError;
    saveCheckpointAtomic(state);

    appendLog("INFO", `Cycle ${state.cycle} started`);

    try {
      const sonarStatus = await checkSonarQualityGate();
      state.sonarStatus = sonarStatus;
      appendLog("INFO", `Cycle ${state.cycle} Sonar quality gate: ${sonarStatus}`);

      await runOptionalTirionFix(sonarStatus);

      state.status = "completed";
      state.lastRunAt = new Date().toISOString();
      saveCheckpointAtomic(state);
      appendLog("INFO", `Cycle ${state.cycle} completed`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      state.status = "failed";
      state.lastError = msg;
      state.lastRunAt = new Date().toISOString();
      saveCheckpointAtomic(state);
      appendLog("ERROR", `Cycle ${state.cycle} failed: ${msg}`);
    }

    if (executedInSession >= maxCycles) {
      break;
    }

    await sleep(intervalMs);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  appendLog("ERROR", `Fatal night-crew error: ${msg}`);
  process.exitCode = 1;
});
