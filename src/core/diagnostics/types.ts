export type DiagnosticCheckId =
  | 'supabase'
  | 'webrtc_p2p'
  | 'accounting_integrity'
  | 'offline_readiness';

export type DiagnosticStatus = 'pass' | 'fail' | 'running' | 'idle';

export interface DiagnosticCheckResult {
  id: DiagnosticCheckId;
  titleFa: string;
  status: 'pass' | 'fail';
  summaryFa: string;
  explanationFa?: string;
  latencyMs?: number;
  detailsFa?: string[];
  checkedAtIso: string;
}

export interface FullDiagnosticsReport {
  overallStatus: 'pass' | 'fail';
  passedCount: number;
  failedCount: number;
  totalCount: number;
  totalDurationMs: number;
  completedAtIso: string;
  checks: DiagnosticCheckResult[];
}
