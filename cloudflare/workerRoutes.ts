import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { SYSTEM_VERSION } from '../shared/version.js';
import { registerAccountantReportingRoutes } from '../server/src/routes/accountantReporting.js';
import { registerBranchRoutes } from '../server/src/routes/branches.js';
import { registerCollectionQueryRoutes } from '../server/src/routes/collectionQueries.js';
import { registerCollectorAssignmentRoutes } from '../server/src/routes/collectorAssignments.js';
import { registerApplicationSecurityRoutes } from '../server/src/routes/applicationSecurity.js';
import { registerLoanRestructuringRoutes } from '../server/src/routes/loanRestructuring.js';
import { registerClientImportRoutes } from '../server/src/routes/clientImport.js';
import { registerAccountingRoutes } from '../server/src/routes/accounting.js';
import { registerCollectorReportingRoutes } from '../server/src/routes/collectorReporting.js';
import { registerKycRoutes } from '../server/src/routes/kyc.js';
import { registerLifecycleRoutes } from '../server/src/routes/lifecycle.js';
import { registerLoanProductConfigRoutes } from '../server/src/routes/loanProductConfig.js';
import { registerParThresholdConfigRoutes } from '../server/src/routes/parThresholdConfig.js';
import { registerPaymentRoutes } from '../server/src/routes/payments.js';
import { registerReadApiRoutes } from '../server/src/routes/readApis.js';
import { registerReconciliationRoutes } from '../server/src/routes/reconciliations.js';
import { registerReportingRoutes } from '../server/src/routes/reporting.js';
import { registerSessionRoutes } from '../server/src/routes/session.js';
import { registerTelemetryRoutes } from '../server/src/routes/telemetryRoutes.js';
import { registerNotificationRoutes } from '../server/src/routes/notifications.js';
import type { TokenVerifier, UserResolver } from '../server/src/middleware/auth.js';
import { WorkerRouter } from './workerRouter.js';

export function buildWorkerRoutes(options: { tokenVerifier: TokenVerifier; userResolver?: UserResolver }): WorkerRouter {
  const router = new WorkerRouter();
  router.addHook('onRequest', async (request, reply) => {
    const current = request.headers['x-correlation-id'];
    const correlationId = typeof current === 'string' && current.length <= 128 ? current : randomUUID();
    request.headers['x-correlation-id'] = correlationId;
    reply.header('x-correlation-id', correlationId);
    reply.header('x-system-version', SYSTEM_VERSION);
  });
  router.setErrorHandler((error, request, reply) => {
    request.log.error('Unhandled API exception');
    const candidate = error as { statusCode?: number; code?: string; message?: string };
    const status = candidate.statusCode && candidate.statusCode >= 400 ? candidate.statusCode : 500;
    const code = status === 500 ? 'INTERNAL_ERROR' : (candidate.code ?? 'REQUEST_ERROR');
    const message = status === 500 ? 'Internal server error' : (candidate.message ?? 'Request failed');
    reply.code(status).send({ ok: false, error: { code, message }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION });
  });

  // Reuse the existing auth, branch-scope and PostgreSQL business handlers without
  // loading Fastify's runtime router or schema code generator into the Worker.
  const app = router as unknown as FastifyInstance;
  registerPaymentRoutes(app, options.tokenVerifier, options.userResolver);
  registerReconciliationRoutes(app, options.tokenVerifier, options.userResolver);
  registerTelemetryRoutes(app, options.tokenVerifier, options.userResolver);
  registerCollectionQueryRoutes(app, options.tokenVerifier, options.userResolver);
  registerLifecycleRoutes(app, options.tokenVerifier, options.userResolver);
  registerSessionRoutes(app, options.tokenVerifier, options.userResolver);
  registerReportingRoutes(app, options.tokenVerifier, options.userResolver);
  registerAccountantReportingRoutes(app, options.tokenVerifier, options.userResolver);
  registerCollectorReportingRoutes(app, options.tokenVerifier, options.userResolver);
  registerReadApiRoutes(app, options.tokenVerifier, options.userResolver);
  registerBranchRoutes(app, options.tokenVerifier, options.userResolver);
  registerParThresholdConfigRoutes(app, options.tokenVerifier, options.userResolver);
  registerLoanProductConfigRoutes(app, options.tokenVerifier, options.userResolver);
  registerCollectorAssignmentRoutes(app, options.tokenVerifier, options.userResolver);
  registerApplicationSecurityRoutes(app, options.tokenVerifier, options.userResolver);
  registerLoanRestructuringRoutes(app, options.tokenVerifier, options.userResolver);
  registerClientImportRoutes(app, options.tokenVerifier, options.userResolver);
  registerAccountingRoutes(app, options.tokenVerifier, options.userResolver);
  registerKycRoutes(app, options.tokenVerifier, options.userResolver);
  registerNotificationRoutes(app, options.tokenVerifier, options.userResolver);
  return router;
}
