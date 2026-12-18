// Layer boundaries from 08 §2.2, adjusted for D10 (no outputs/keka).
// Layer 0 platform · 1 contracts, policy · 2 spine · 3 definitions · 4 runtime · 5 edges · 6 apps
const SPINE = '^modules/(org|access|outputs/(audit|notify))/';
const DEFINITIONS = '^modules/(programme|form|scoring|workflow|visibility|guardrail)/';
const RUNTIME = '^modules/(population|cycle|component|record)/';
const EDGES = '^modules/outputs/(imports|exports|reports)/';

module.exports = {
  forbidden: [
    {
      name: 'no-deep-module-imports',
      comment: 'Across modules, import only a module\'s index.ts.',
      severity: 'error',
      from: { path: '^modules/(outputs/[^/]+|[^/]+)/', pathNot: '^modules/pilot/' },
      to: { path: '^modules/(outputs/[^/]+|[^/]+)/.+', pathNot: ['^modules/$1/', '^modules/(outputs/[^/]+|[^/]+)/index\\.ts$'] },
    },
    {
      name: 'pilot-no-deep-module-imports',
      comment: 'The pilot (pilot branch only) imports another module through its index.ts, and the workspace test kit for its Worker tests.',
      severity: 'error',
      from: { path: '^modules/pilot/' },
      to: { path: '^modules/(?!pilot/)(outputs/[^/]+|[^/]+)/.+', pathNot: ['^modules/(outputs/[^/]+|[^/]+)/index\\.ts$', '^modules/workspace/core/testkit\\.ts$'] },
    },
    {
      name: 'apps-use-module-index-only',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: '^modules/(outputs/[^/]+|[^/]+)/.+', pathNot: '^modules/(outputs/[^/]+|[^/]+)/index\\.ts$' },
    },
    { name: 'platform-is-layer-0', severity: 'error', from: { path: '^packages/platform/' }, to: { path: '^(packages/(contracts|policy|ui)|modules|apps)/' } },
    { name: 'contracts-policy-layer-1', severity: 'error', from: { path: '^packages/(contracts|policy)/' }, to: { path: '^(modules|apps|packages/ui)/' } },
    { name: 'spine-is-layer-2', severity: 'error', from: { path: SPINE }, to: { path: `${DEFINITIONS}|${RUNTIME}|${EDGES}` } },
    { name: 'definitions-not-runtime', severity: 'error', from: { path: DEFINITIONS }, to: { path: `${RUNTIME}|${EDGES}` } },
    { name: 'runtime-not-edges', severity: 'error', from: { path: RUNTIME }, to: { path: EDGES } },
    { name: 'modules-not-apps', severity: 'error', from: { path: '^modules/' }, to: { path: '^apps/' } },
    { name: 'jobs-never-decrypt', comment: 'LL-19, 07 §9.6', severity: 'error', from: { path: '^apps/pms-jobs/' }, to: { path: '^packages/platform/crypto/content', reachable: true } },
    { name: 'handlers-no-db', comment: 'AZ-43, LL-10', severity: 'error', from: { path: '(routes\\.ts$|^apps/pms-web/src/routes)' }, to: { path: '^(db/schema|packages/platform/db)' } },
    { name: 'spa-no-server-code', severity: 'error', from: { path: '^(apps/pms-web/spa|packages/ui)/' }, to: { path: '^(modules|db|packages/(platform|policy)|apps/pms-web/src|apps/pms-jobs)/' } },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|\\.wrangler|\\.claude)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.worker.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'], extensions: ['.ts', '.tsx', '.js'] },
  },
};
