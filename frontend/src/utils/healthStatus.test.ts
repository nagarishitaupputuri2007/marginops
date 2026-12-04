import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEngineStreamBadge,
  buildInfrastructureSnapshot,
  buildReconciliationStatus,
  POSTGRES_DATA_SOURCE_LABEL,
  resolveDependencyStatus,
  SYNTHETIC_DATA_SOURCE_LABEL,
} from './healthStatus.ts';
import type { HealthResponse } from '../types/api.ts';

test('reports all three dependencies as Connected when health is healthy', () => {
  const payload: HealthResponse = {
    status: 'healthy',
    app: 'marginops-backend',
    version: '0.1.0',
    environment: 'production',
    timestamp: '2026-12-04T12:00:00Z',
    dependencies: {
      postgres: { status: 'connected', latency_ms: 4.2 },
      mongodb: { status: 'connected', latency_ms: 8.5 },
      redis: { status: 'connected', latency_ms: 1.1 },
    },
  };

  const snapshot = buildInfrastructureSnapshot({
    data: payload,
    isLoading: false,
    isError: false,
  });

  assert.equal(snapshot.appStatus.label, 'HEALTHY');
  assert.equal(snapshot.appStatus.tone, 'healthy');
  assert.equal(snapshot.headerBadge.label, 'Healthy • Synthetic Demo Data');
  assert.equal(snapshot.postgres.label, 'Connected');
  assert.equal(snapshot.postgres.detail, '4.2 ms');
  assert.equal(snapshot.mongodb.label, 'Connected');
  assert.equal(snapshot.redis.label, 'Connected');
  assert.equal(snapshot.dataSourceLabel, SYNTHETIC_DATA_SOURCE_LABEL);
});

test('reports Unreachable dependencies and Degraded status without misleading fallback copy', () => {
  const payload: HealthResponse = {
    status: 'degraded',
    app: 'marginops-backend',
    version: '0.1.0',
    environment: 'production',
    timestamp: '2026-12-04T12:00:00Z',
    dependencies: {
      postgres: { status: 'unreachable', error: 'Connection refused' },
      mongodb: { status: 'connected', latency_ms: 12.0 },
      redis: { status: 'unreachable', error: 'Connection refused' },
    },
  };

  const snapshot = buildInfrastructureSnapshot({
    data: payload,
    isLoading: false,
    isError: false,
  });

  assert.equal(snapshot.appStatus.label, 'DEGRADED');
  assert.equal(snapshot.appStatus.tone, 'degraded');
  assert.equal(snapshot.headerBadge.label, 'Degraded • Synthetic Demo Data');
  assert.equal(snapshot.postgres.label, 'Unreachable');
  assert.equal(snapshot.mongodb.label, 'Connected');
  assert.equal(snapshot.redis.label, 'Unreachable');
  assert.doesNotMatch(snapshot.postgres.label, /Persistent Storage/i);
  assert.doesNotMatch(snapshot.mongodb.label, /Async Time-Series/i);
  assert.equal(snapshot.dataSourceLabel, SYNTHETIC_DATA_SOURCE_LABEL);
});

test('reports API Unreachable and Unavailable dependencies when health request fails', () => {
  const snapshot = buildInfrastructureSnapshot({
    data: undefined,
    isLoading: false,
    isError: true,
  });

  assert.equal(snapshot.headerBadge.label, 'API Unreachable');
  assert.equal(snapshot.headerBadge.tone, 'error');
  assert.equal(snapshot.appStatus.label, 'UNREACHABLE');
  assert.equal(snapshot.appStatus.tone, 'error');
  assert.equal(snapshot.postgres.label, 'Unavailable');
  assert.equal(snapshot.mongodb.label, 'Unavailable');
  assert.equal(snapshot.redis.label, 'Unavailable');
  assert.equal(snapshot.dataSourceLabel, SYNTHETIC_DATA_SOURCE_LABEL);
});

test('handles loading state cleanly without claiming healthy status', () => {
  const snapshot = buildInfrastructureSnapshot({
    data: undefined,
    isLoading: true,
    isError: false,
  });

  assert.equal(snapshot.headerBadge.label, 'Checking Health...');
  assert.equal(snapshot.appStatus.label, 'CHECKING');
  assert.equal(snapshot.postgres.label, 'Checking...');
  assert.equal(snapshot.mongodb.label, 'Checking...');
  assert.equal(snapshot.redis.label, 'Checking...');
  assert.equal(snapshot.dataSourceLabel, SYNTHETIC_DATA_SOURCE_LABEL);
});

test('handles missing, partial, or malformed dependency payloads without false healthy states', () => {
  const partialPayload = {
    status: 'healthy',
    app: 'marginops-backend',
    version: '0.1.0',
    environment: 'production',
    timestamp: '2026-12-04T12:00:00Z',
    dependencies: {
      postgres: { status: 'connected', latency_ms: 2.0 },
    },
  } as HealthResponse;

  const partialSnapshot = buildInfrastructureSnapshot({
    data: partialPayload,
    isLoading: false,
    isError: false,
  });

  assert.equal(partialSnapshot.postgres.label, 'Connected');
  assert.equal(partialSnapshot.mongodb.label, 'Unavailable');
  assert.equal(partialSnapshot.redis.label, 'Unavailable');
  assert.equal(partialSnapshot.appStatus.label, 'DEGRADED');
  assert.equal(partialSnapshot.dataSourceLabel, SYNTHETIC_DATA_SOURCE_LABEL);

  const malformedSnapshot = buildInfrastructureSnapshot({
    data: { status: 'unexpected', dependencies: [] } as unknown as HealthResponse,
    isLoading: false,
    isError: false,
  });

  assert.equal(malformedSnapshot.appStatus.label, 'UNAVAILABLE');
  assert.equal(malformedSnapshot.appStatus.tone, 'error');
  assert.equal(malformedSnapshot.headerBadge.label, 'Health Unavailable');
  assert.equal(malformedSnapshot.postgres.label, 'Unavailable');
  assert.equal(malformedSnapshot.mongodb.label, 'Unavailable');
  assert.equal(malformedSnapshot.redis.label, 'Unavailable');
  assert.equal(
    resolveDependencyStatus({ status: 'bogus' }, { isLoading: false, isError: false }).label,
    'Unavailable'
  );
});

test('derives truthful top-bar engine stream and reconciliation states without contradictions', () => {
  const errorInfra = buildInfrastructureSnapshot({
    data: undefined,
    isLoading: false,
    isError: true,
  });
  const errorStream = buildEngineStreamBadge(errorInfra, false);
  assert.equal(errorStream.label, 'API Unreachable');
  assert.equal(errorStream.tone, 'error');

  const degradedInfra = buildInfrastructureSnapshot({
    data: {
      status: 'degraded',
      app: 'marginops-backend',
      version: '0.1.0',
      environment: 'production',
      timestamp: '2026-12-04T12:00:00Z',
      dependencies: {
        postgres: { status: 'unreachable' },
        mongodb: { status: 'connected', latency_ms: 4.0 },
        redis: { status: 'unreachable' },
      },
    },
    isLoading: false,
    isError: false,
  });
  assert.equal(buildEngineStreamBadge(degradedInfra, true).label, 'Live Telemetry • Degraded');
  assert.equal(buildEngineStreamBadge(degradedInfra, false).label, 'API Degraded • WS Offline');

  assert.equal(
    buildReconciliationStatus({ isLoading: false, isError: true }).label,
    'Unavailable'
  );
  assert.equal(
    buildReconciliationStatus({
      isReconciled: true,
      delta: '0.0000',
      isLoading: false,
      isError: false,
    }).label,
    'Δ = $0.0000'
  );

  const persistedSnapshot = buildInfrastructureSnapshot({
    data: {
      status: 'degraded',
      app: 'marginops-backend',
      version: '0.1.0',
      environment: 'production',
      timestamp: '2026-12-04T12:00:00Z',
      dependencies: {
        postgres: { status: 'connected', latency_ms: 5.0 },
        mongodb: { status: 'unreachable' },
        redis: { status: 'unreachable' },
      },
    },
    isLoading: false,
    isError: false,
    persistedToDb: true,
  });
  assert.equal(persistedSnapshot.headerBadge.label, 'Degraded • PostgreSQL Persisted');
  assert.equal(persistedSnapshot.dataSourceLabel, POSTGRES_DATA_SOURCE_LABEL);
});
