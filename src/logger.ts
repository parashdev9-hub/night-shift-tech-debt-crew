import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type LogEventKind =
  | "SYSTEM"
  | "STEP_TRANSITION"
  | "AGENT_HANDOFF"
  | "RECOVERY"
  | "RATE_LIMIT"
  | "TASK_EVENT"
  | "ERROR";

export class NightShiftLogger {
  private readonly logFile: string;
  private readonly silentConsole: boolean;

  constructor(logFile: string, { silentConsole = false }: { silentConsole?: boolean } = {}) {
    this.logFile = logFile;
    this.silentConsole = silentConsole;
    mkdirSync(dirname(this.logFile), { recursive: true });
  }

  log(kind: LogEventKind, message: string, meta?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    const metaPart = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : "";
    const line = `[${timestamp}] [${kind}] ${message}${metaPart}\n`;
    appendFileSync(this.logFile, line, "utf8");
    if (!this.silentConsole) {
      process.stdout.write(line);
    }
  }

  stepTransition(runId: string, fromStep: string, toStep: string, meta?: Record<string, unknown>): void {
    this.log("STEP_TRANSITION", `${fromStep} -> ${toStep}`, { runId, ...meta });
  }

  agentHandoff(runId: string, fromAgent: string, toAgent: string, reason: string, meta?: Record<string, unknown>): void {
    this.log("AGENT_HANDOFF", `${fromAgent} -> ${toAgent}: ${reason}`, { runId, ...meta });
  }

  recovery(runId: string, recoveryCount: number, interruptedStep: string, meta?: Record<string, unknown>): void {
    this.log("RECOVERY", `Resuming interrupted run from step ${interruptedStep} (recovery #${recoveryCount})`, {
      runId,
      recoveryCount,
      interruptedStep,
      ...meta
    });
  }
}
