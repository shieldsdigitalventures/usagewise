// Ported from Orca (MIT, see LICENSE). Made-up material that setup scores a model on.
export const ASK_EVAL_CASES = [
  {
    name: 'pytest-failures',
    question: 'Which tests failed and why?',
    keys: ['test_login_redirect', 'test_refund_rounding']
  },
  { name: 'pytest-pass', question: 'Did any test fail?', keys: ['96 passed in 7.82s'] },
  {
    name: 'vitest-failure',
    question: 'Which test failed and why?',
    keys: ['refreshes an expired token', "expected 'expired' to be 'active'"]
  },
  {
    name: 'tsc-errors',
    question: 'Which type errors are outside the Widget components?',
    keys: ['src/api/client.ts(42,7)', 'src/store/index.ts(118,3)']
  },
  {
    name: 'npm-install',
    question: 'Are there security vulnerabilities?',
    keys: ['6 vulnerabilities (2 moderate, 4 high)']
  },
  {
    name: 'npm-eresolve',
    question: 'Why did the install fail?',
    keys: ['from chart-kit@4.2.3', 'Found: react@19.0.0']
  },
  {
    name: 'git-log',
    question: 'Which commits fix a failing build?',
    keys: ['Fix failing build on Windows paths']
  },
  {
    name: 'docker-logs',
    question: 'Why did the api container exit?',
    keys: ['ECONNREFUSED 10.0.4.12:5432', 'startup failed after 5 retries']
  },
  {
    name: 'python-traceback',
    question: 'What error stopped the ETL job?',
    keys: ['UniqueViolation', 'Key (id)=(88412) already exists']
  },
  {
    name: 'java-stack-trace',
    question: 'What exception was thrown and where?',
    keys: ['NullPointerException', 'InvoiceService.java:143']
  },
  {
    name: 'webpack-warnings',
    question: 'What warnings did the build report?',
    keys: ["Can't resolve 'moment/locale'", 'exceed the recommended size limit']
  },
  {
    name: 'cargo-errors',
    question: 'What compile errors are there?',
    keys: ['error[E0308]: mismatched types', 'error[E0425]']
  }
]

// A made-up report of about 17,000 characters: prose, tables and near-misses, asked about in other words
// than it uses. The bundled logs are short, and every mid-size model scores the same on them.
const stations = (from) =>
  Array.from({ length: 28 }, (_, i) => {
    const n = from + i
    return `| Station ${n} | ${12 + ((n * 7) % 23)} docks | ${40 + ((n * 37) % 160)} trips a day | ${20 + ((n * 13) % 70)}% full at 8 am | checked by crew ${1 + (n % 4)} |`
  })
const notes = (from) =>
  Array.from({ length: 14 }, (_, i) => {
    const n = from + i
    return `Week ${n}: crew ${1 + (n % 4)} moved ${30 + ((n * 11) % 50)} bikes, repaired ${5 + ((n * 5) % 17)} and closed ${n % 3} docks for cleaning; rain on ${n % 5} days, and trips were ${(n * 3) % 9}% ${n % 2 ? 'above' : 'below'} the week before.`
  })
/** Prose wrapped like most Markdown files, so answers run over two lines; tables and headings stay whole. */
const wrapped = (text) => (/^[|#]/.test(text) ? text : text.replace(/(.{60,90})\s/g, '$1\n'))
export const ASK_EVAL_DOCUMENT = [
  '# Harbour bike pilot: two-year review',
  '',
  'The pilot ran 112 stations for two years. This review covers what was tried, what it cost and what comes next.',
  ...notes(1),
  '## Counting',
  'Trip totals come from the docks, not from the app, because one account can take out several bikes.',
  'Bikes moved by van were logged as rides until May, which is why the spring totals were cut by a sixth.',
  'Totals after May agree with a hand count at six stations to within 2%.',
  ...stations(1),
  '## What was tried',
  'A measure counts only when it cut missed trips by 10% or more in both years.',
  '| Measure | First year | Second year |',
  '|---|---|---|',
  '| Longer opening hours | -14% missed trips | -2% missed trips |',
  '| **Reserved docks at the ferry** | -31% missed trips | -27% missed trips |',
  '| Text message when a dock frees up | -6% missed trips | -12% missed trips |',
  '| Lower price, under 20 docks | -11% missed trips | -4% missed trips |',
  '| Lower price, 20 docks and over | +1% missed trips | 0% missed trips |',
  '| Second van in the morning | -9% missed trips | -8% missed trips |',
  'The student rate looked good at first, but four in five of the extra rides came from twelve accounts, so it was dropped.',
  ...notes(15),
  '## Winter',
  'The hill route closed in January, three weeks before plan: the brake pads froze overnight and no supplier had others.',
  'The flat routes stayed open all winter and lost about a third of their riders.',
  ...stations(29),
  '## Running costs',
  'Each technician keeps 140 bikes going; above that number repairs wait more than two days.',
  'Vans cost more than wages from November to March and less for the rest of the year.',
  'The pilot lead may move money between lines. Anything beyond the month as planned waits for the harbour board.',
  ...notes(29),
  ...stations(57),
  '## Next',
  'The east side opens only after two full quarters with fewer than 5% of bikes out of service.',
  'The west side needs no such test, since its docks are already paid for.',
  ...stations(85)
]
  .map(wrapped)
  .join('\n')
export const ASK_EVAL_DOCUMENT_CASES = [
  {
    name: 'report-mistake',
    question: 'What was wrong with the early trip numbers?',
    keys: ['moved by van were logged as rides']
  },
  {
    name: 'report-both-years',
    question: 'Which measure passed the test, and how large was the effect?',
    keys: ['Reserved docks at the ferry']
  },
  {
    name: 'report-table-row',
    question: 'Did cheaper rides help at the bigger stations?',
    keys: ['Lower price, 20 docks and over']
  },
  {
    name: 'report-reason',
    question: 'Why was the discount for students not kept?',
    keys: ['twelve accounts']
  },
  {
    name: 'report-cause',
    question: 'What ended the hill route early?',
    keys: ['the brake pads froze']
  },
  {
    name: 'report-number',
    question: 'How many bikes can one repair person look after?',
    keys: ['keeps 140 bikes going']
  },
  {
    name: 'report-who',
    question: 'Who has to approve spending over the monthly budget?',
    keys: ['for the harbour board']
  },
  {
    name: 'report-condition',
    question: 'What must happen before the pilot grows to the east?',
    keys: ['two full quarters']
  }
]

/** A labelling job with known answers: [tag, text, kind, reason]. Synthetic; every item has one right line. */
export const BATCH_EVAL_ITEMS = [
  ['kfla', 'Export button does nothing since this morning.', 'broken', 'no'],
  ['wqet', 'Moved the nightly job to 3 am because the backup was still running at 2.', 'done', 'yes'],
  ['zpon', 'Can we get a dark theme? The office is dim and the white page hurts my eyes.', 'ask', 'yes'],
  ['mibr', 'Login page is live again.', 'done', 'no'],
  ['tuxo', 'Lunch is at noon on Friday, second floor.', 'other', 'no'],
  ['hsdy', 'Checkout fails for some cards today.', 'broken', 'no'],
  ['bnaj', 'Please raise my upload limit.', 'ask', 'no'],
  ['cvre', 'Totals are off by one cent. The tax line rounds twice.', 'broken', 'yes'],
  ['oplk', 'I thought about renaming the project but did not.', 'other', 'no'],
  ['qazi', 'Closed the old support inbox. Nobody has written to it since March.', 'done', 'yes'],
  ['yhgt', 'Why is the invoice number missing on page two?', 'ask', 'no'],
  ['dcru', 'The new office has plants now. People say they help the air.', 'other', 'no'],
  ['nelp', 'Search returns nothing. The index was deleted with the old disk.', 'broken', 'yes'],
  ['xiwa', 'Shipped 2.4 to everyone at 14:00 after 6 hours at 10 percent.', 'done', 'no'],
  ['guvo', 'Could someone check the Paris numbers? They look twice as high as last week.', 'ask', 'yes'],
  ['jmes', 'It crashes. Tried three times, same thing, Tuesday 09:12, 09:15 and 09:20.', 'broken', 'no'],
  ['ralt', 'We dropped support for the old app so that we can use the new login.', 'done', 'yes'],
  ['fopy', 'Happy new year to the whole team!', 'other', 'no'],
  ['sebn', 'I would like access to the finance folder, I take over from Ines on Monday.', 'ask', 'yes'],
  ['uwik', 'Emails arrive two hours late, and no, I do not know why.', 'broken', 'no'],
  ['lohq', 'Turned the banner off again.', 'done', 'no'],
  ['pgdz', 'Is there a way to undo a merge?', 'ask', 'no'],
  ['evmt', 'The chart is blank in Safari because it blocks the font we load.', 'broken', 'yes'],
  ['aycs', 'Someone said the lift is slow. I use the stairs.', 'other', 'no']
]
export const BATCH_EVAL_PROMPT = [
  'Each item starts with ### and a four letter tag. Write one line for each item, in the same order, and nothing else: no bullets, no ###, no explanation.',
  'A line is: tag KIND REASON',
  'KIND: broken when the writer reports something that does not work now; ask when they ask or request something; done when they report a change they or their team finished; other for the rest.',
  'REASON: yes only when the writer states why: the cause of what is broken, why they ask, or why they made the change. Times, counts and symptoms are not a reason. For other, always no.',
  'A full line looks like: abcd broken yes'
].join('\n')

const rows = (count, row) => Array.from({ length: count }, (_, i) => row(i + 1)).join('\n')
const pytestFailures = `============================= test session starts ==============================
platform linux -- Python 3.12.4, pytest-8.2.1, pluggy-1.5.0
rootdir: /srv/app
collected 214 items

${rows(40, (i) => `tests/test_module_${i}.py ....${i % 7 === 0 ? 'F' : '.'}...`)}

=================================== FAILURES ===================================
____________________________ test_login_redirect ______________________________
    def test_login_redirect(client):
        resp = client.get("/login?next=/dash")
>       assert resp.status_code == 302
E       AssertionError: assert 200 == 302
tests/test_module_7.py:41: AssertionError
____________________________ test_refund_rounding _____________________________
>       assert refund(19.99, 0.15) == 17.0
E       assert 16.99 == 17.0
tests/test_module_14.py:88: AssertionError
=========================== short test summary info ============================
FAILED tests/test_module_7.py::test_login_redirect - AssertionError: assert 200 == 302
FAILED tests/test_module_14.py::test_refund_rounding - assert 16.99 == 17.0
================== 2 failed, 212 passed, 3 warnings in 41.07s ==================`
const pytestPass = `============================= test session starts ==============================
platform darwin -- Python 3.11.9, pytest-8.1.0
collected 96 items

${rows(48, (i) => `tests/unit/test_parser_${i}.py::test_case_${i} PASSED                 [${String(Math.round((i / 48) * 100)).padStart(3)}%]`)}

============================== 96 passed in 7.82s ==============================`
const vitestFailure = `${rows(45, (i) => ` ✓ src/lib/util-${i}.test.ts (${i + 2} tests) ${i * 3}ms`)}
 ❯ src/api/session.test.ts (6 tests | 1 failed) 412ms
   × refreshes an expired token 38ms
     → expected 'expired' to be 'active'

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  src/api/session.test.ts > refreshes an expired token
AssertionError: expected 'expired' to be 'active'
 ❯ src/api/session.test.ts:57:24

 Test Files  1 failed | 45 passed (46)
      Tests  1 failed | 524 passed (525)
   Duration  9.41s`
const tscErrors = `> app@2.4.0 typecheck
> tsc --noEmit -p tsconfig.json

${rows(18, (i) => `src/components/Widget${i}.tsx(${i * 4},${(i % 9) + 1}): error TS2322: Type 'string | undefined' is not assignable to type 'string'.`)}
src/api/client.ts(42,7): error TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.
src/store/index.ts(118,3): error TS2554: Expected 2 arguments, but got 1.

Found 20 errors in 20 files.`
const npmInstall = `${rows(28, (i) => `npm warn deprecated legacy-pkg-${i}@1.${i}.0: This package is no longer supported.`)}

added 1,482 packages, and audited 1,483 packages in 38s

214 packages are looking for funding
  run \`npm fund\` for details

6 vulnerabilities (2 moderate, 4 high)

To address all issues, run:
  npm audit fix`
const npmEresolve = `npm error code ERESOLVE
npm error ERESOLVE unable to resolve dependency tree
npm error
npm error While resolving: dashboard@0.9.1
npm error Found: react@19.0.0
npm error node_modules/react
npm error   react@"^19.0.0" from the root project
npm error
npm error Could not resolve dependency:
npm error peer react@"^17.0.0 || ^18.0.0" from chart-kit@4.2.3
npm error node_modules/chart-kit
npm error   chart-kit@"^4.2.3" from the root project
npm error
npm error Fix the upstream dependency conflict, or retry
npm error this command with --force or --legacy-peer-deps
${rows(30, (i) => `npm verbose stack at node:internal/process/task_queues:${100 + i}:5`)}
npm error A complete log of this run can be found in: /home/dev/.npm/_logs/2026-12-13T10_02_11_406Z-debug-0.log`
const gitLog = rows(
  36,
  (i) =>
    `commit ${(i * 2654435761).toString(16).padStart(8, '0')}a1b2c3d4e5f60718293a4b5c6d7e8f9\nAuthor: Dev ${i % 4} <dev${i % 4}@example.com>\nDate:   Mon Dec ${(i % 28) + 1} 10:${String(i).padStart(2, '0')}:00 2026\n\n    ${i % 9 === 0 ? 'Fix failing build on Windows paths' : `Refactor module ${i}`}\n`
)
const dockerLogs = `${rows(32, (i) => `api-1  | 2026-12-13T09:${String(i).padStart(2, '0')}:14.201Z INFO  request GET /health 200 ${i + 3}ms`)}
api-1  | 2026-12-13T09:33:02.118Z ERROR db pool: connect ECONNREFUSED 10.0.4.12:5432
api-1  | 2026-12-13T09:33:02.119Z ERROR startup failed after 5 retries
api-1 exited with code 1`
const pythonTraceback = `${rows(40, (i) => `2026-12-13 08:00:${String(i).padStart(2, '0')} INFO worker-${i % 3} processed batch ${i * 50}`)}
Traceback (most recent call last):
  File "/srv/etl/run.py", line 212, in <module>
    main()
  File "/srv/etl/run.py", line 198, in main
    load(rows)
  File "/srv/etl/loader.py", line 77, in load
    cursor.executemany(SQL_INSERT, rows)
psycopg.errors.UniqueViolation: duplicate key value violates unique constraint "orders_pkey"
DETAIL:  Key (id)=(88412) already exists.`
const javaStack = `${rows(40, (i) => `12:00:${String(i).padStart(2, '0')}.511 [main] DEBUG c.a.billing.Scheduler - tick ${i}`)}
Exception in thread "main" java.lang.NullPointerException: Cannot invoke "Invoice.total()" because "inv" is null
	at com.acme.billing.InvoiceService.charge(InvoiceService.java:143)
	at com.acme.billing.Scheduler.run(Scheduler.java:61)
	at java.base/java.lang.Thread.run(Thread.java:1583)
Caused by: java.sql.SQLTimeoutException: Query timed out after 30000 ms
	at org.postgresql.jdbc.PgStatement.execute(PgStatement.java:428)
	... 3 more`
const webpackWarnings = `${rows(36, (i) => `asset chunk-${i}.${(i * 7919).toString(16)}.js ${(i * 13.7).toFixed(1)} KiB [emitted] [minimized]`)}

WARNING in ./src/legacy/charts.js 14:0-23
Module not found: Error: Can't resolve 'moment/locale' in '/app/src/legacy'

WARNING in asset size limit: The following asset(s) exceed the recommended size limit (244 KiB).
  vendors.3f9a.js (812 KiB)

webpack 5.94.0 compiled with 2 warnings in 18234 ms`
const cargoErrors = `${rows(60, (i) => `   Compiling dep-crate-${i} v0.${i}.0`)}
error[E0308]: mismatched types
  --> src/pricing.rs:57:18
   |
57 |     let total: u32 = subtotal * 1.08;
   |                ---   ^^^^^^^^^^^^^^^ expected \`u32\`, found \`f64\`
error[E0425]: cannot find value \`rate_table\` in this scope
  --> src/tax.rs:22:9
warning: unused variable: \`cache\`
  --> src/lib.rs:88:9
error: could not compile \`shop-core\` (lib) due to 2 previous errors; 1 warning emitted`
export const DIGEST_EVAL_FIXTURES = [
  { name: 'pytest-failures', text: pytestFailures },
  { name: 'pytest-pass', text: pytestPass },
  { name: 'vitest-failure', text: vitestFailure },
  { name: 'tsc-errors', text: tscErrors },
  { name: 'npm-install', text: npmInstall },
  { name: 'npm-eresolve', text: npmEresolve },
  { name: 'git-log', text: gitLog },
  { name: 'docker-logs', text: dockerLogs },
  { name: 'python-traceback', text: pythonTraceback },
  { name: 'java-stack-trace', text: javaStack },
  { name: 'webpack-warnings', text: webpackWarnings },
  { name: 'cargo-errors', text: cargoErrors }
]
