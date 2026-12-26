import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  CodeView,
  Collapsible,
  EmptyState,
  Heading,
  IconButton,
  KeyValue,
  Link,
  plugin,
  Progress,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Text
} from 'orca'

type Facts = {
  size: string
  parts: { label: string; what: string; used: number }[]
  more: [string, string][]
  unknown: string[]
  advice: [string, string][]
}
type Tool = { name: string; on: boolean; facts: Facts | null }
type Usage = { at: number; days: number; tools: Tool[] }

const PAGE = 'https://github.com/shieldsdigitalventures/usagewise'
const HOUR = 3_600_000

// The last answer stays, so the panel opens with it instead of an empty page.
const usage = atom<Usage | null>('usage', null, { persist: 'plugin', version: 1 })
const busy = atom(false)
const failed = atom(false)

async function refresh() {
  if (read(busy)) {
    return
  }
  set(busy, true)
  set(failed, false)
  try {
    set(usage, (await plugin.request('usage', {}, { timeoutMs: 120_000 })) as Usage)
  } catch {
    set(failed, true)
  }
  set(busy, false)
}

export function setup() {
  if (Date.now() - (read(usage)?.at ?? 0) > HOUR) {
    void refresh()
  }
}

const NAMES: Record<string, string> = {
  Reread: 'Reading the chat again',
  'Start-up': 'Start-up text',
  'New text': 'New text',
  Written: 'What the model wrote'
}
const WHAT: Record<string, string> = { Reread: 'All of it so far, on every step' }
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** One thing to change, with the command that does it on a line of its own. */
function Advice({ title, text }: { title: string; text: string }) {
  const command = /usagewise tune(?: --[a-z]+(?: (?:high|<plugin>))?)*/.exec(text)?.[0]
  return (
    <Box border radius="md" padding="sm" gap="xs">
      <Text weight="semibold">{title}</Text>
      <Text size="sm" muted>
        {text.replace(/ See usagewise tune[^.]*\.$/, '')}
      </Text>
      {command ? (
        <CodeView
          label="Preview it in a terminal"
          code={`npx github:shieldsdigitalventures/${command}`}
          language="shell"
          wrap
          lineNumbers={false}
        />
      ) : null}
    </Box>
  )
}

function ToolView({ name, on, facts }: Tool) {
  if (!facts) {
    return <EmptyState icon="info" title={`No ${name} chats in these days`} />
  }
  return (
    <Stack gap="lg">
      {on ? (
        <Row>
          <Badge tone="success">Usagewise is on</Badge>
        </Row>
      ) : (
        <Callout tone="accent" title={`Usagewise is not on in ${name}`}>
          <Stack gap="xs" align="start">
            <Text size="sm">This panel only shows your use. To save on it, give {name} this link and say “install this”:</Text>
            <Link href={PAGE}>{PAGE.slice(8)}</Link>
          </Stack>
        </Callout>
      )}
      <Stack gap="md">
        <Heading level={2}>Where it went</Heading>
        {facts.parts.map(({ label, what, used }) => (
          <Stack key={label} gap="xs">
            <Row justify="between">
              <Text weight="medium">{NAMES[label] ?? label}</Text>
              <Text weight="semibold">{Math.round(100 * used)}%</Text>
            </Row>
            <Progress label={label} labelHidden value={Math.round(100 * used)} />
            <Text size="xs" muted>
              {WHAT[label] ?? capital(what.replace(/^by the model(, )?| too$/g, '') || 'answers, code and commands')}
            </Text>
          </Stack>
        ))}
      </Stack>
      <Stack gap="sm">
        <Heading level={2}>What to change</Heading>
        {facts.advice.length ? (
          facts.advice.map(([title, text]) => <Advice key={title} title={title} text={text} />)
        ) : (
          <Text muted>Nothing here needs a change.</Text>
        )}
      </Stack>
      <Collapsible title="More detail">
        <Stack gap="sm">
          <Text size="sm">{facts.size}</Text>
          {facts.more.length ? <KeyValue items={facts.more.map(([label, value]) => ({ label, value }))} /> : null}
          {facts.unknown.map((text) => (
            <Text key={text} size="xs" muted>
              {text}
            </Text>
          ))}
          <Text size="xs" muted>
            Shares are by API price. In our logs the Codex limit moved with that price.
          </Text>
        </Stack>
      </Collapsible>
    </Stack>
  )
}

export default function Panel() {
  const now = read(usage)
  const tools = now?.tools.filter(({ facts }) => facts) ?? []
  return (
    <Stack gap="lg">
      <Row justify="between">
        <Stack gap="none">
          <Heading>Your last {now?.days ?? 14} days</Heading>
          <Text size="xs" muted>
            {read(busy) ? 'Reading your logs…' : now ? <RelativeTime at={now.at} format="long" muted /> : 'Not read yet'}
          </Text>
        </Stack>
        <IconButton
          icon="refresh"
          label="Read the logs again"
          variant="ghost"
          disabled={read(busy)}
          onPress={() => void refresh()}
        />
      </Row>
      {read(failed) ? (
        <Callout tone="danger" title="The logs could not be read">
          <Button size="sm" variant="outline" onPress={() => void refresh()}>
            Try again
          </Button>
        </Callout>
      ) : null}
      {!now ? (
        read(busy) ? (
          <Skeleton lines={6} label="Reading your logs" />
        ) : null
      ) : tools.length === 0 ? (
        <EmptyState
          icon="info"
          title="No chats found"
          description="Usagewise looked for Claude Code and Codex chats on this computer."
        />
      ) : (
        <Tabs label="Tool" defaultValue={tools[0].name}>
          {tools.map((tool) => (
            <Tab key={tool.name} value={tool.name} label={tool.name}>
              <Box paddingY="sm">
                <ToolView {...tool} />
              </Box>
            </Tab>
          ))}
        </Tabs>
      )}
      <Text size="xs" muted>
        Read on this computer. Nothing is changed or sent.
      </Text>
    </Stack>
  )
}
