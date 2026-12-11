import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import { getFlow } from '../../api';
import { toast } from '@/app/shared/lib/toast';
import type { FlowDetailDto, FlowSummaryDto } from '@/app/shared/types/apicenter';
import { FlowWorkspaceHeader, type FlowWorkspaceTab } from '../header/FlowWorkspaceHeader';

export interface FlowWorkspaceHeaderOverride {
  flowName: string;
  triggerType: 'api' | 'cron';
  isPublished: boolean;
  hasDraftVersion: boolean;
  isDirty: boolean;
  pendingTrigger: boolean;
}

export interface FlowWorkspaceOutletContext {
  flow: FlowDetailDto | null;
  loadingFlow: boolean;
  triggerType: 'api' | 'cron';
  actionsPortalEl: HTMLDivElement | null;
  syncFlow: (nextFlow: FlowDetailDto) => void;
  refreshFlow: () => Promise<FlowDetailDto | null>;
  setHeaderOverride: (override: FlowWorkspaceHeaderOverride | null) => void;
}

interface FlowWorkspaceLocationState {
  flowSummary?: FlowSummaryDto;
  initialFlow?: FlowDetailDto;
}

function resolveActiveTab(pathname: string): FlowWorkspaceTab {
  if (pathname.endsWith('/runs')) return 'runs';
  if (pathname.endsWith('/versions')) return 'versions';
  return 'editor';
}

export function useFlowWorkspaceContext(): FlowWorkspaceOutletContext | null {
  return useOutletContext<FlowWorkspaceOutletContext | null>();
}

export function FlowWorkspaceLayout() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const routeState = location.state as FlowWorkspaceLocationState | null;

  const initialSummary =
    routeState?.flowSummary && routeState.flowSummary.flowId === id ? routeState.flowSummary : null;
  const initialDetail =
    routeState?.initialFlow && routeState.initialFlow.flowId === id ? routeState.initialFlow : null;

  const [flow, setFlow] = useState<FlowDetailDto | null>(initialDetail);
  const [summaryFallback, setSummaryFallback] = useState<FlowSummaryDto | null>(initialSummary);
  const [loadingFlow, setLoadingFlow] = useState(!initialDetail);
  const [headerOverride, setHeaderOverride] = useState<FlowWorkspaceHeaderOverride | null>(null);
  const [actionsPortalEl, setActionsPortalEl] = useState<HTMLDivElement | null>(null);

  const activeTab = resolveActiveTab(location.pathname);

  useEffect(() => {
    if (!id) return;
    setHeaderOverride(null);

    const state = location.state as FlowWorkspaceLocationState | null;
    const matchedSummary =
      state?.flowSummary && state.flowSummary.flowId === id ? state.flowSummary : null;
    const matchedDetail =
      state?.initialFlow && state.initialFlow.flowId === id ? state.initialFlow : null;

    setSummaryFallback(matchedSummary);

    if (matchedDetail) {
      setFlow(matchedDetail);
      setLoadingFlow(false);
      return;
    }

    let active = true;
    setFlow((prev) => (prev?.flowId === id ? prev : null));
    setLoadingFlow(true);

    getFlow(id)
      .then((detail) => {
        if (!active) return;
        setFlow(detail);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingFlow(false);
      });

    return () => {
      active = false;
    };
    // Only re-fetch when switching to another flow id; tab changes reuse the loaded flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const syncFlow = useCallback((nextFlow: FlowDetailDto) => {
    setFlow(nextFlow);
    setLoadingFlow(false);
  }, []);

  const refreshFlow = useCallback(async (): Promise<FlowDetailDto | null> => {
    if (!id) return null;
    const detail = await getFlow(id);
    setFlow(detail);
    setLoadingFlow(false);
    return detail;
  }, [id]);

  const metaSource = flow ?? summaryFallback;
  const effectiveTriggerType = headerOverride?.triggerType ?? metaSource?.triggerType ?? 'api';

  const outletContext = useMemo<FlowWorkspaceOutletContext>(
    () => ({
      flow,
      loadingFlow,
      triggerType: effectiveTriggerType,
      actionsPortalEl,
      syncFlow,
      refreshFlow,
      setHeaderOverride,
    }),
    [flow, loadingFlow, effectiveTriggerType, actionsPortalEl, syncFlow, refreshFlow],
  );

  return (
    <div className="flex h-screen w-full min-w-[1024px] flex-col overflow-hidden bg-background text-foreground">
      <FlowWorkspaceHeader
        flowId={id ?? ''}
        flowName={headerOverride?.flowName ?? metaSource?.name ?? ''}
        flowCode={metaSource?.code}
        triggerType={effectiveTriggerType}
        isPublished={headerOverride?.isPublished ?? metaSource?.isPublished ?? false}
        hasDraftVersion={headerOverride?.hasDraftVersion ?? metaSource?.hasDraftVersion ?? false}
        isDirty={headerOverride?.isDirty ?? false}
        activeTab={activeTab}
        pendingTrigger={headerOverride?.pendingTrigger ?? false}
        loadingMeta={!headerOverride && !metaSource}
        actionsSlotRef={setActionsPortalEl}
      />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Outlet context={outletContext} />
      </div>
    </div>
  );
}
