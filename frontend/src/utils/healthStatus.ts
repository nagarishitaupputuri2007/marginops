import type { DependencyHealth, HealthResponse } from '../types/api';

export type HealthTone = 'healthy' | 'degraded' | 'error' | 'neutral';

export interface StatusPresentation {
  label: string;
  tone: HealthTone;
  detail?: string;
}

export interface InfrastructureSnapshot {
  headerBadge: StatusPresentation;
  appStatus: StatusPresentation;
  dataSourceLabel: string;
  postgres: StatusPresentation;
  mongodb: StatusPresentation;
  redis: StatusPresentation;
}

export interface HealthQueryInput {
  data?: HealthResponse;
  isLoading: boolean;
  isError: boolean;
  persistedToDb?: boolean;
}

/**
 * Formats a single backing dependency (PostgreSQL, MongoDB, Redis) strictly from
 * the backend `/api/v1/health` payload without misleading fallback copy.
 */
export function resolveDependencyStatus(
  dependency: DependencyHealth | undefined,
  input: Pick<HealthQueryInput, 'isLoading' | 'isError'>
): StatusPresentation {
  if (input.isLoading) {
    return { label: 'Checking...', tone: 'neutral' };
  }
  if (input.isError || !dependency) {
    return { label: 'Unavailable', tone: 'error' };
  }

  const normalized = String(dependency.status || '').toLowerCase();
  if (normalized === 'connected') {
    const latencyDetail =
      typeof dependency.latency_ms === 'number'
        ? `${dependency.latency_ms.toFixed(1)} ms`
        : undefined;
    return {
      label: 'Connected',
      tone: 'healthy',
      detail: latencyDetail,
    };
  }
  if (normalized === 'unreachable') {
    return {
      label: 'Unreachable',
      tone: 'degraded',
      detail: dependency.error || undefined,
    };
  }
  return { label: 'Unavailable', tone: 'error' };
}

export interface TopBarStatus {
  engineBadge: StatusPresentation;
  reconciliationBadge: StatusPresentation;
}

export function buildEngineStreamBadge(
  infra: InfrastructureSnapshot,
  wsConnected: boolean
): StatusPresentation {
  if (infra.appStatus.tone === 'neutral') {
    return { label: 'Checking Infrastructure...', tone: 'neutral' };
  }
  if (infra.appStatus.tone === 'error') {
    return { label: 'API Unreachable', tone: 'error' };
  }
  if (wsConnected) {
    return {
      label:
        infra.appStatus.tone === 'healthy'
          ? 'Live Telemetry • Healthy'
          : 'Live Telemetry • Degraded',
      tone: infra.appStatus.tone,
    };
  }
  return {
    label:
      infra.appStatus.tone === 'healthy'
        ? 'API Healthy • WS Offline'
        : 'API Degraded • WS Offline',
    tone: infra.appStatus.tone,
  };
}

export function buildReconciliationStatus(input: {
  isReconciled?: boolean;
  delta?: string;
  isLoading: boolean;
  isError: boolean;
}): StatusPresentation {
  if (input.isLoading) {
    return { label: 'Checking...', tone: 'neutral' };
  }
  if (input.isError || input.isReconciled === undefined) {
    return { label: 'Unavailable', tone: 'error' };
  }
  const deltaText = input.delta ?? '0.0000';
  if (input.isReconciled) {
    return { label: `Δ = $${deltaText}`, tone: 'healthy' };
  }
  return { label: `Drift Δ = $${deltaText}`, tone: 'degraded' };
}

export const SYNTHETIC_DATA_SOURCE_LABEL =
  'Synthetic CSV — In-Memory (Not Database-Persisted)';
export const POSTGRES_DATA_SOURCE_LABEL =
  'PostgreSQL — Persisted Billing Ledger';

/**
 * Derives truthful infrastructure health and dataset provenance labels for DashboardPage.
 * Only reports PostgreSQL persistence when the backend confirms persisted_to_db === true.
 */
export function buildInfrastructureSnapshot(input: HealthQueryInput): InfrastructureSnapshot {
  const { data, isLoading, isError, persistedToDb } = input;
  const rawDeps = data?.dependencies;
  const deps =
    rawDeps && typeof rawDeps === 'object' && !Array.isArray(rawDeps)
      ? rawDeps
      : undefined;

  const postgres = resolveDependencyStatus(deps?.postgres, { isLoading, isError });
  const mongodb = resolveDependencyStatus(deps?.mongodb, { isLoading, isError });
  const redis = resolveDependencyStatus(deps?.redis, { isLoading, isError });
  const dataSourceLabel =
    persistedToDb === true ? POSTGRES_DATA_SOURCE_LABEL : SYNTHETIC_DATA_SOURCE_LABEL;
  const datasetTag =
    persistedToDb === true ? 'PostgreSQL Persisted' : 'Synthetic Demo Data';

  if (isLoading) {
    return {
      headerBadge: { label: 'Checking Health...', tone: 'neutral' },
      appStatus: { label: 'CHECKING', tone: 'neutral' },
      dataSourceLabel,
      postgres,
      mongodb,
      redis,
    };
  }

  if (isError || !data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      headerBadge: { label: 'API Unreachable', tone: 'error' },
      appStatus: { label: 'UNREACHABLE', tone: 'error' },
      dataSourceLabel,
      postgres,
      mongodb,
      redis,
    };
  }

  const allDependencies = [postgres, mongodb, redis];
  const allConnected = allDependencies.every((d) => d.tone === 'healthy');
  const rawAppStatus = String(data.status || '').toLowerCase();

  let appStatus: StatusPresentation;
  let headerBadge: StatusPresentation;

  if (rawAppStatus === 'healthy' && allConnected) {
    appStatus = { label: 'HEALTHY', tone: 'healthy' };
    headerBadge = { label: `Healthy • ${datasetTag}`, tone: 'healthy' };
  } else if (rawAppStatus === 'degraded' || rawAppStatus === 'healthy') {
    appStatus = { label: 'DEGRADED', tone: 'degraded' };
    headerBadge = { label: `Degraded • ${datasetTag}`, tone: 'degraded' };
  } else {
    appStatus = { label: 'UNAVAILABLE', tone: 'error' };
    headerBadge = { label: 'Health Unavailable', tone: 'error' };
  }

  return {
    headerBadge,
    appStatus,
    dataSourceLabel,
    postgres,
    mongodb,
    redis,
  };
}
