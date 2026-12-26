import { useCallback, useState } from 'react';
import {
  runAccountingIntegritySelfTest,
  runFullSystemDiagnostics,
  runOfflineReadinessTest,
  runSupabaseConnectionTest,
  runWebRtcLoopbackTest,
  type DiagnosticCheckId,
  type DiagnosticCheckResult,
  type FullDiagnosticsReport,
} from '../core/diagnostics';
import { syncManager } from '../core/sync/syncManager';

export interface UseDiagnosticsReturn {
  isRunningAll: boolean;
  runningIds: Record<DiagnosticCheckId, boolean>;
  results: Partial<Record<DiagnosticCheckId, DiagnosticCheckResult>>;
  report: FullDiagnosticsReport | null;
  runAll: () => Promise<FullDiagnosticsReport>;
  runSingle: (id: DiagnosticCheckId) => Promise<DiagnosticCheckResult>;
  reset: () => void;
}

const INITIAL_RUNNING: Record<DiagnosticCheckId, boolean> = {
  supabase: false,
  webrtc_p2p: false,
  accounting_integrity: false,
  offline_readiness: false,
};

function syncSupaResultToStatusBar(result: DiagnosticCheckResult): void {
  if (result.id !== 'supabase') return;
  syncManager.setSupabaseConnectionStatus(
    result.status === 'pass',
    result.status === 'pass'
      ? null
      : [result.summaryFa, result.explanationFa].filter(Boolean).join(' — ')
  );
}

export function useDiagnostics(): UseDiagnosticsReturn {
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [runningIds, setRunningIds] = useState<Record<DiagnosticCheckId, boolean>>(INITIAL_RUNNING);
  const [results, setResults] = useState<Partial<Record<DiagnosticCheckId, DiagnosticCheckResult>>>({});
  const [report, setReport] = useState<FullDiagnosticsReport | null>(null);

  const runSingle = useCallback(async (id: DiagnosticCheckId): Promise<DiagnosticCheckResult> => {
    setRunningIds((prev) => ({ ...prev, [id]: true }));
    try {
      let result: DiagnosticCheckResult;
      switch (id) {
        case 'supabase':
          result = await runSupabaseConnectionTest();
          syncSupaResultToStatusBar(result);
          break;
        case 'webrtc_p2p':
          result = await runWebRtcLoopbackTest();
          break;
        case 'accounting_integrity':
          result = runAccountingIntegritySelfTest();
          break;
        case 'offline_readiness':
          result = await runOfflineReadinessTest();
          break;
      }
      setResults((prev) => ({ ...prev, [id]: result }));
      return result;
    } finally {
      setRunningIds((prev) => ({ ...prev, [id]: false }));
    }
  }, []);

  const runAll = useCallback(async (): Promise<FullDiagnosticsReport> => {
    setIsRunningAll(true);
    setRunningIds({
      supabase: true,
      webrtc_p2p: true,
      accounting_integrity: true,
      offline_readiness: true,
    });
    try {
      const fullReport = await runFullSystemDiagnostics();
      const nextMap: Partial<Record<DiagnosticCheckId, DiagnosticCheckResult>> = {};
      for (const item of fullReport.checks) {
        nextMap[item.id] = item;
        syncSupaResultToStatusBar(item);
      }
      setResults(nextMap);
      setReport(fullReport);
      return fullReport;
    } finally {
      setIsRunningAll(false);
      setRunningIds(INITIAL_RUNNING);
    }
  }, []);

  const reset = useCallback(() => {
    setResults({});
    setReport(null);
  }, []);

  return {
    isRunningAll,
    runningIds,
    results,
    report,
    runAll,
    runSingle,
    reset,
  };
}
