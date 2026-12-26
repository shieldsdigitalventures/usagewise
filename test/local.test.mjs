import { askSource } from '../src/local/quotes.mjs'
import { syncBuiltinESMExports } from 'node:module'
import dns from 'node:dns'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, mock, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { digestRejection } from '../src/local/guard.mjs'
import { endpoint, howItRuns, isLocalAddress, listModels } from '../src/local/server.mjs'
import { mostCareful, neighbours, pick, rank, score } from '../src/local/setup.mjs'
import { standIn } from './stand-in.mjs'

let server, dir, answer, cut, broken, asked, useFake
const run = (...args) =>
  new Promise((done) =>
    execFile(
      process.execPath,
      [fileURLToPath(new URL('../bin/usagewise', import.meta.url)), ...args],
      { cwd: dir, env: { ...process.env, USAGEWISE_HOME: dir } },
      (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr })
    )
  )

before(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      asked = (asked ?? 0) + (req.method === 'POST')
      if (broken && req.method === 'POST') {
        return res.writeHead(500).end()
      }
      const reply =
        req.method === 'GET'
          ? { data: [{ id: 'fake:27b' }] }
          : { choices: [{ message: { content: answer(JSON.parse(body).messages) }, finish_reason: cut ? 'length' : 'stop' }] }
      res.end(JSON.stringify(reply))
    })
  })
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
  dir = mkdtempSync(join(tmpdir(), 'usagewise-local-'))
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
  const worker = { baseUrl, model: 'fake:27b', readChars: 24_000, batch: { model: 'fake:27b', readChars: 24_000 } }
  useFake = () => writeFileSync(join(dir, 'local-model.json'), JSON.stringify({ workers: [worker] }))
  useFake()
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i + 1} is ordinary`)
  lines[149] = 'ERROR disk full on volume 7'
  writeFileSync(join(dir, 'big.log'), lines.join('\n'))
  writeFileSync(join(dir, 'prompt.txt'), 'Label it.')
  writeFileSync(join(dir, 'one.txt'), 'first')
  writeFileSync(join(dir, 'two.txt'), 'second')
})
after(() => server.close())

test('ask returns only lines that are really in the file', async () => {
  answer = () =>
    '{"quotes":[{"line":150,"quote":"ERROR disk full on volume 7"},{"line":2,"quote":"made up"}],"answer":"Volume 7 is full."}'
  const { stdout } = await run('ask', 'what failed?', '--file', 'big.log')
  assert.match(stdout, /^L150: ERROR disk full on volume 7\nThe model's own words, not checked: Volume 7 is full\./)
  assert.match(
    stdout,
    /\[usagewise ask\] 1 of the model's 2 lines are really in the text, the rest was dropped; Read by fake:27b in \d+ s; Full text: /
  )
  assert.ok(!stdout.includes('made up'))
})

test('a wrapped command keeps its exit code', async () => {
  answer = () => 'Failed on volume 7.'
  const { code, stdout } = await run(
    'digest',
    '--',
    process.execPath,
    '-e',
    "console.log('volume 7 '.repeat(400)); process.exit(3)"
  )
  assert.equal(code, 3)
  assert.match(
    stdout,
    /Failed on volume 7\.\n\[usagewise digest\] A summary of 3,601 characters by fake:27b; .*; The command ended with 3; Full output: /
  )
})

test('a program that does not exist gives the code a shell gives', async () => {
  const { code, stdout } = await run('digest', '--', 'no-such-program-here')
  assert.equal(code, 127)
  assert.match(stdout, /ENOENT/)
})

test('a summary with a number that is not in the output is refused', async () => {
  answer = () => 'Failed 99 times.'
  const { stdout } = await run('digest', '--', process.execPath, '-e', "console.log('volume 7 '.repeat(400))")
  assert.match(stdout, /^No summary: the model made up numbers \(99\)\. The last 40 lines:/)
  assert.match(digestRejection('The balance is -7.', 'balance: 7'), /-7/)
  assert.match(digestRejection('The balance is 7.', 'balance: -7'), /7/)
  assert.equal(digestRejection('On 2026-12-25 lines 3-7 gave -7.', '2026-12-25, 3-7: -7'), null)
})

test('batch writes one answer a file, refuses a wrong shape and never overwrites', async () => {
  answer = ([, { content }]) => (content === 'first' ? '- good' : 'I think it is good')
  const args = ['batch', '--prompt-file', 'prompt.txt', '--out', 'out', '--line', '^(good|bad)$', 'one.txt', 'two.txt']
  const { code, stdout } = await run(...args)
  assert.equal(code, 1)
  assert.match(stdout, /^1 done, 1 failed/)
  assert.equal(readFileSync(join(dir, 'out', 'one.txt.out'), 'utf8'), 'good\n')
  answer = () => 'bad'
  assert.match((await run(...args)).stdout, /^1 done, 1 already there, 0 failed/)
  assert.equal(readFileSync(join(dir, 'out', 'one.txt.out'), 'utf8'), 'good\n')
})

test('text only ever goes to this computer or this network', () => {
  for (const good of ['127.0.0.1', '192.168.1.9', '10.0.0.1', '100.64.0.1', '::1', 'fd00::1'])
    assert.ok(isLocalAddress(good), good)
  for (const bad of ['8.8.8.8', '172.32.0.1', '169.254.169.254', '0.0.0.0', '2606:4700::1', 'x'])
    assert.ok(!isLocalAddress(bad), bad)
  for (const bad of ['http://8.8.8.8/v1', 'http://me:pw@127.0.0.1/v1', 'file:///etc/passwd', 'http://127.0.0.1/v1?x=1']) {
    assert.equal(endpoint(bad, 'models'), null, bad)
  }
  assert.equal(endpoint('http://127.0.0.1:11434/v1/', 'models').href, 'http://127.0.0.1:11434/v1/models')
})

test('finding servers and choosing which models to test', () => {
  assert.deepEqual(
    neighbours('192.168.1.5 dev eth0 REACHABLE\n172.17.0.2 dev docker0\n8.8.8.8 dev eth0\n192.168.1.6 dev eth0 FAILED'),
    ['192.168.1.5']
  )
  const order = rank([{ model: 'a:7b' }, { model: 'big:70b' }, { model: 'b:31b' }, { model: 'nomic-embed' }]).map(
    ({ model }) => model
  )
  assert.deepEqual(order, ['b:31b', 'a:7b', 'big:70b'])
})

test('setup gives up on a model that is too slow, and does not use it', async () => {
  const models = await standIn({ 'good:26b': { size: '25.8B', right: 1 } })
  const slow = await score(models.baseUrl, 'good:26b', '1 of 1', 0)
  models.close()
  assert.deepEqual(slow, { model: 'good:26b', quotes: 0, labels: 0, slow: true })
})

test('setup tests each model, shows how well it did, and uses the best one', async () => {
  const models = await standIn({
    'good:26b': { size: '25.8B', right: 1, reads: 24_000 },
    'fair:9b': { size: '9.7B', right: 0.8 },
    'poor:3b': { size: '3.2B', right: 0.5 },
    'mute:1b': { size: '1B', reads: 10 },
    'nomic-embed': {}
  })
  const { code, stdout } = await run('setup', '--url', models.baseUrl)
  models.close()
  assert.equal(code, 0)
  const row = (name) => new RegExp(`^ {2}${name} .*$`, 'm').exec(stdout)?.[0].trim().split(/ {3,}/)
  assert.deepEqual(row('good:26b'), ['good:26b', '100%', '100%', '0.0 s', 'everyday reading'])
  assert.deepEqual(row('fair:9b').slice(3), ['0.0 s', 'not chosen'])
  assert.equal(row('poor:3b')[4], 'too few right quotes')
  assert.deepEqual(row('mute:1b'), ['mute:1b', '0%', '0%', '-', 'gave no usable answer'])
  assert.ok(!stdout.includes('nomic-embed'))
  assert.match(stdout, /^This computer, port \d+$/m)
  assert.ok(!stdout.includes('127.0.0.1'), 'people share this screen')
  assert.match(stdout, /Ready\. good:26b on this computer reads up to 24,000 characters at once\./)
  const { workers } = JSON.parse(readFileSync(join(dir, 'local-model.json'), 'utf8'))
  assert.deepEqual([workers.length, workers[0].model, workers[0].batch.model], [1, 'good:26b', 'good:26b'])
  assert.deepEqual(workers[0].careful, {})
})

test('a model that thinks first gets room, and answers when asked to be careful', async () => {
  const models = await standIn({
    'thinker:28b': { size: '27.9B', right: 1, thinks: true, wait: 30 },
    'quick:9b': { size: '9.7B', right: 0.95, onCard: 0.6 }
  })
  const { stdout } = await run('setup', '--url', models.baseUrl)
  assert.match(stdout, /^ {2}thinker:28b +100% +100% .* careful reading$/m)
  assert.match(stdout, /^ {2}quick:9b .* everyday reading$/m)
  assert.match(stdout, /thinker:28b thinks before every answer/)
  assert.match(stdout, /quick:9b does not fit: 40% of it is outside the graphics memory/)
  assert.match(stdout, /add --careful\. Then thinker:28b reads it/)
  const ask = (...more) => run('ask', 'what failed?', ...more, '--file', 'big.log')
  assert.match((await ask()).stdout, /Read by quick:9b/)
  assert.match((await ask('--careful')).stdout, /Read by thinker:28b/)
  assert.match(
    (await run('help', 'ask')).stdout,
    /Here it uses quick:9b, about 1 s a question\. With --careful: thinker:28b, about 1 s a question\./
  )
  models.close()
  assert.match((await ask()).stderr, /No local model is answering/)
})

test('the user can say which model is the careful one, as long as it passes', async () => {
  const models = await standIn({
    'mine:28b': { size: '27.9B', right: 1, wait: 30 },
    'best:9b': { size: '9.7B', right: 1 },
    'poor:3b': { size: '3.2B', right: 0.5 }
  })
  const { stdout } = await run('setup', '--url', models.baseUrl, '--careful-model', 'mine:28b')
  assert.match(stdout, /^ {2}mine:28b .* careful reading$/m)
  assert.match((await run('ask', 'what failed?', '--careful', '--file', 'big.log')).stdout, /Read by mine:28b/)
  assert.match((await run('setup', '--url', models.baseUrl, '--careful-model', 'other')).stderr, /No model called other/)
  assert.doesNotMatch((await run('setup', '--url', models.baseUrl, '--careful-model', 'poor:3b')).stdout, /careful reading/)
  models.close()
})

test('a server that does not say how a model fits, or says it in another way, is fine', async () => {
  for (const said of ['Not found', '[]', '{"models":[{"name":"other"}]}']) {
    const other = http.createServer((req, res) =>
      res.end(req.url === '/api/ps' ? said : '{"choices":[{"message":{"content":"<think>hm</think>ok"}}]}')
    )
    await new Promise((ready) => other.listen(0, '127.0.0.1', ready))
    other.unref() // so a failing test does not wait for it
    assert.deepEqual(await howItRuns(`http://127.0.0.1:${other.address().port}/v1`, 'any'), { thinks: true })
    other.close()
  }
})

test('a slow model is only the everyday one when no good one is quick', () => {
  const [slow, quick, poor] = [
    { quotes: 1, seconds: 50 },
    { quotes: 0.75, seconds: 2 },
    { quotes: 0.7, seconds: 1 }
  ]
  assert.equal(pick([slow, quick, poor], 'quotes'), poor)
  assert.equal(pick([slow], 'quotes'), slow)
  assert.equal(mostCareful([slow, quick, poor], 'quotes', quick), slow)
  assert.equal(mostCareful([quick, poor], 'quotes', quick), undefined)
})

test('ask reads all of a long line, and shows the line around a quote', async () => {
  useFake() // the tests above saved others
  let sent = ''
  answer = ([, { content }]) => ((sent += content), '{"quotes":[{"line":1,"quote":"ERROR disk full"}]}')
  writeFileSync(join(dir, 'long.json'), `${'a,'.repeat(4_000)}ERROR disk full${',b'.repeat(4_000)}`)
  const { stdout } = await run('ask', 'what failed?', '--file', 'long.json')
  assert.ok(sent.includes('ERROR disk full'))
  assert.match(stdout, /^L1: \.\.\.[a,]+ERROR disk full[b,]+\.\.\.\n/)
  answer = () => '{"quotes":[{"line":2,"quote":"all tests passed"}]}'
  writeFileSync(join(dir, 'not.log'), `${'x'.repeat(2_500)}\nIt is false that all tests passed\n`)
  assert.match((await run('ask', 'did it pass?', '--file', 'not.log')).stdout, /^L2: It is false that all tests passed\n/)
})

test('ask finds repeated and coloured lines and Windows paths', async () => {
  const filler = Array.from({ length: 200 }, (_, i) => `fine ${i} `.repeat(2)).join('\n')
  for (const [text, quote, shown] of [
    ['ERROR db down\nERROR db down\nERROR db down', 'ERROR db down x3', 'ERROR db down'],
    ['\u001b[31mERROR\u001b[0m: db down', 'ERROR: db down', 'ERROR: db down'],
    ['cannot open C:\\Users\\me\\x', 'cannot open C:\\Users\\me\\x', 'cannot open C:\\Users\\me\\x']
  ]) {
    writeFileSync(join(dir, 'odd.log'), `${text}\n${filler}`)
    answer = () => `{"quotes":[{"line":1,"quote":"${quote}"}]}` // the backslashes are not escaped, as models do
    assert.ok((await run('ask', 'what failed?', '--file', 'odd.log')).stdout.startsWith(`L1: ${shown}\n`), quote)
  }
})

test('when a text is too long to read, what went wrong is read first', async () => {
  let first
  answer = ([, { content }]) => ((first ??= content), '{"quotes":[]}')
  const passed = Array.from({ length: 20_000 }, (_, i) => `ok ${i} a test with a name of about sixty characters or so`)
  writeFileSync(join(dir, 'huge.log'), [...passed, 'FAIL important fixture'].join('\n'))
  await run('ask', 'what failed?', '--file', 'huge.log')
  assert.match(first, /^20001: FAIL important fixture/)
})

test('half an answer is no answer, and a file that is gone does not stop the others', async () => {
  answer = () => 'The build compiled and then'
  cut = true
  const { stdout } = await run('digest', '--', process.execPath, '-e', "console.log('volume 7 '.repeat(400))")
  const labels = await run('batch', '--prompt-file', 'prompt.txt', '--out', 'cut', 'one.txt')
  cut = false
  assert.match(stdout, /^No summary: The answer was too long/)
  assert.match(labels.stdout, /^0 done, 1 failed/)
  assert.match(
    (await run('batch', '--prompt-file', 'prompt.txt', '--out', 'gone', 'none.txt', 'one.txt')).stdout,
    /^1 done, 1 failed/
  )
})

test('without a summary the end of the output is short, also when it is one line', async () => {
  answer = () => ''
  const { stdout } = await run('digest', '--', process.execPath, '-e', "process.stdout.write('z'.repeat(3e6))")
  assert.ok(stdout.length < 9_000, String(stdout.length))
  assert.match(digestRejection('The balance is -7', 'Ticket ABC-7'), /-7/)
})

test('a reply that cannot be read is not "nothing found", in whatever order it comes', async () => {
  for (const reply of ['I am sorry, I cannot help.', '{"quotes":[{"line":150,"quote":"ERROR disk']) {
    answer = () => reply
    assert.match((await run('ask', 'what failed?', '--file', 'big.log')).stdout, /could not answer: its reply was cut off/)
  }
  answer = () => '{"quotes":[]}'
  assert.match((await run('ask', 'what failed?', '--file', 'big.log')).stdout, /found no line/)
  answer = () => '{"quotes":[{"quote":"ERROR disk full on volume 7","line":150}]}'
  assert.match((await run('ask', 'what failed?', '--file', 'big.log')).stdout, /^L150: ERROR disk full/)
})

test('batch does not go to the cloud while the local model is up', async () => {
  const path = join(dir, 'local-model.json')
  const { workers } = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify({ workers: workers.map(({ batch, ...one }) => one), cloud: 'claude' }))
  const { code, stderr } = await run('batch', '--prompt-file', 'prompt.txt', '--out', 'none', 'one.txt')
  useFake()
  assert.equal(code, 2)
  assert.match(stderr, /none passed the labelling test/)
})

test('text from Windows is read: line ends, and the UTF-16 of PowerShell', async () => {
  writeFileSync(join(dir, 'crlf.txt'), '### a\r\nx\r\n### b\r\ny\r\n')
  answer = () => 'one\ntwo'
  const { stdout } = await run('batch', '--prompt-file', 'prompt.txt', '--out', 'crlf', '--one-per', '^### \\w+$', 'crlf.txt')
  assert.match(stdout, /1 done, 0 failed/)
  writeFileSync(join(dir, 'utf16.txt'), Buffer.from('\uFEFFhello\x1b[2J there', 'utf16le'))
  assert.equal((await run('ask', 'what?', '--file', 'utf16.txt')).stdout, 'hello there\n')
})

test('what was not read, or was cut off, is said', async () => {
  writeFileSync(join(dir, 'huge.log'), Array.from({ length: 60_000 }, (_, i) => `row ${i} of an ordinary day`).join('\n'))
  answer = () => '{"quotes":[]}'
  assert.match((await run('ask', 'what failed?', '--file', 'huge.log')).stdout, /in what it read, and \d+ parts were not read/)
  answer = () => '{"quotes":[{"line":150,"quote":"ERROR disk full on volume 7"},{"line":9,"quote":"ERR'
  cut = true
  const { stdout } = await run('ask', 'what failed?', '--file', 'big.log')
  cut = false
  assert.match(stdout, /^L150: ERROR disk full/)
  assert.match(stdout, /its reply was cut off/)
})

test('thoughts that only have an end are not the answer', async () => {
  answer = () => 'Maybe spam? No.\n</think>\n\nbug'
  await run('batch', '--prompt-file', 'prompt.txt', '--out', 'thoughts', 'one.txt')
  assert.equal(readFileSync(join(dir, 'thoughts', 'one.txt.out'), 'utf8').trim(), 'bug')
})

test('batch stops when the server is broken, and reads a prompt PowerShell wrote', async () => {
  const names = ['a1', 'a2', 'a3', 'a4', 'a5']
  names.forEach((name) => writeFileSync(join(dir, name), 'x'))
  broken = true
  asked = 0
  const { stdout, code } = await run('batch', '--prompt-file', 'prompt.txt', '--out', 'broken', ...names)
  broken = false
  assert.equal(code, 1)
  assert.equal(asked, 4)
  assert.match(stdout, /3 more +not tried/)
  writeFileSync(join(dir, 'prompt16.txt'), Buffer.from('\uFEFFSay ok.', 'utf16le'))
  let seen
  answer = ([{ content }]) => ((seen = content), 'ok')
  await run('batch', '--prompt-file', 'prompt16.txt', '--out', 'p16', 'one.txt')
  assert.match(seen, /^Say ok\./)
})

test('a name cannot drive the terminal', { skip: process.platform === 'win32' && 'no such names there' }, async () => {
  writeFileSync(join(dir, 'x\x1b]0;OWNED\x07.log'), 'short')
  const { stdout } = await run('ask', 'what?', '--file', 'x\x1b]0;OWNED\x07.log', '--file', 'one.txt')
  assert.doesNotMatch(stdout, /[\x1b\x07]/)
  assert.doesNotMatch((await run('ask', 'what?', '--file', 'gone\x1b]0;OWNED\x07')).stderr, /[\x1b\x07]/)
})

test('stopping digest stops its command', { skip: process.platform === 'win32' && 'Windows has no such signals' }, async () => {
  const path = fileURLToPath(new URL('../bin/usagewise', import.meta.url))
  const script = `require('fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 20000)`
  const child = spawn(process.execPath, [path, 'digest', '--', process.execPath, '-e', script], { cwd: dir, stdio: 'ignore' })
  while (!existsSync(join(dir, 'pid')) || !readFileSync(join(dir, 'pid'), 'utf8'))
    await new Promise((ready) => setTimeout(ready, 20))
  child.kill('SIGTERM')
  assert.equal((await once(child, 'exit'))[1], 'SIGTERM')
  assert.throws(() => process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0), { code: 'ESRCH' })
})

test('a name that leads outside this network gets nothing', async () => {
  // 0.0.0.0 is not on the list of local addresses, and still reaches the test server on Linux and macOS: nothing leaves.
  const spy = mock.method(dns, 'lookup', (name, options, done) => done(null, [{ address: '0.0.0.0', family: 4 }]))
  syncBuiltinESMExports()
  try {
    await assert.rejects(listModels(`http://models.example:${server.address().port}/v1`), /not on this computer or network/)
  } finally {
    spy.mock.restore()
    syncBuiltinESMExports()
  }
})

test('a reply over 1 MB is refused', async () => {
  const big = http.createServer((req, res) => res.end(JSON.stringify({ data: [{ id: 'x'.repeat(2 * 1024 * 1024) }] })))
  await new Promise((ready) => big.listen(0, '127.0.0.1', ready))
  try {
    await assert.rejects(listModels(`http://127.0.0.1:${big.address().port}/v1`), /sent too much/)
  } finally {
    big.close()
  }
})

test('a server that is down is asked twice, not for every part', async () => {
  const lines = Array.from({ length: 100 }, (_, i) => ({ n: i + 1, text: 'x'.repeat(1_000) }))
  let calls = 0
  const down = async () => {
    calls += 1
    throw new Error('down')
  }
  await askSource(
    lines,
    lines.map(({ text }) => text),
    'what failed?',
    down
  )
  assert.equal(calls, 2)
})
