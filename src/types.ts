export type WorkflowStep =
  | "IDLE"
  | "TRIAGE_SCAN"
  | "TRIAGE_COMPLETE"
  | "PREPARE_BRANCH"
  | "RUN_TIRION_FIX"
  | "RUN_CHECKS"
  | "RECORD_COMPLETION"
  | "UPDATE_REPORT"
  | "CYCLE_SLEEP"
  | "COMPLETED";

export type TaskSource = "sonarqube" | "local-audit";

export interface QueuedTask {
  readonly id: string;
  readonly source: TaskSource;
  readonly title: string;
  readonly description: string;
  readonly filePath: string;
  readonly line?: number;
  readonly severity: string;
  readonly rule?: string;
  readonly effortMinutes?: number;
  readonly branchName: string;
}

export interface CompletedFix {
  readonly id: string;
  readonly source: TaskSource;
  readonly title: string;
  readonly filePath: string;
  readonly branchName: string;
  readonly status: "fixed" | "checks_failed" | "skipped" | "dry_run";
  readonly summary: string;
  readonly completedAt: string;
}

export interface RecoveryEvent {
  readonly recoveryNumber: number;
  readonly recoveredAt: string;
  readonly interruptedStep: WorkflowStep;
  readonly resumedStep: WorkflowStep;
  readonly activeTaskId?: string;
  readonly details: string;
}

export interface PendingPrApproval {
  readonly taskId: string;
  readonly branchName: string;
  readonly baseBranch: string;
  readonly title: string;
  readonly checksPassed: boolean;
  readonly createdAt: string;
}

export interface SonarStatus {
  readonly configured: boolean;
  readonly projectKey?: string;
  readonly organization?: string;
  readonly openIssuesCount: number;
  readonly usedFallback: boolean;
  readonly lastCheckedAt: string;
  readonly note?: string;
}

export interface NightCrewState {
  readonly runId: string;
  readonly currentStep: WorkflowStep;
  readonly completedIds: string[];
  readonly pendingQueue: QueuedTask[];
  readonly recoveryCount: number;
  readonly activeTask?: QueuedTask;
  readonly activeTaskBranchPrepared?: boolean;
  readonly activeTaskFixApplied?: boolean;
  readonly activeTaskChecksPassed?: boolean;
  readonly activeTaskSummary?: string;
  readonly completedFixes: CompletedFix[];
  readonly recoveryEvents: RecoveryEvent[];
  readonly pendingPrApprovals: PendingPrApproval[];
  readonly sonarStatus?: SonarStatus;
  readonly cycleCount: number;
  readonly startedAt: string;
  readonly updatedAt: string;
}

export interface NightCrewConfig {
  readonly workspaceDir: string;
  readonly stateFile: string;
  readonly logFile: string;
  readonly memoryFile: string;
  readonly reportFile: string;
  readonly sonarToken?: string;
  readonly sonarProjectKey?: string;
  readonly sonarOrg?: string;
  readonly sonarApiBase: string;
  readonly geminiApiKey?: string;
  readonly cycleIntervalMs: number;
  readonly taskPaceMs: number;
  readonly maxRunHours: number;
  readonly maxItemsPerCycle: number;
  readonly tirionTimeoutMs: number;
  readonly checkCommand: string;
  readonly dryRun: boolean;
  readonly once: boolean;
}
