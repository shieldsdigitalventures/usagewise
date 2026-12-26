# The guide

What does not fit on [the front page](../README.md). Where a command below starts with `usagewise`, put `npx github:shieldsdigitalventures/usagewise` in its place, or ask for it in a chat.

## What it does by itself

| When                                                              | Usagewise                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| You send a message                                                | saves it word for word, on your computer. In Claude Code also what you answered when it asked you something                                                                                                                         |
| The chat is about to be shortened (Claude Code)                   | asks for a summary that starts with your decisions, names, numbers and "never do this"                                                                                                                                              |
| The chat was shortened                                            | gives back your first message, your do and don't sentences and your newest messages, at most 8,000 characters, and says where the rest is. In Codex only after about 40,000 characters of yours, because it keeps the newest itself |
| The chat was shortened three times or more                        | suggests a new chat for the next job                                                                                                                                                                                                |
| You install it in the middle of a chat, or fork one (Claude Code) | reads what you said before from Claude Code's own log                                                                                                                                                                               |
| You start a chat (Claude Code)                                    | gives it a short rule for less work, again after a shortening. Not when you have Ponytail. `usagewise tune --rule` shows it, `--undo` turns it off                                                                                  |
| You start a new chat in the same folder                           | adds one line saying where the last chat's notes are. Type `/usagewise`, or ask for the earlier work, to load them                                                                                                                  |

If something goes wrong in Usagewise, your chat goes on as if it were not installed.

None of this asks a model. It adds the rule and a few lines to each new chat, and at most 8,000 characters, about 2,000 tokens, after a shortening. In our long test chats, before the rule, that came to 5% more in Claude Code and 4% more in Codex.

Only want the commands, and nothing that runs by itself? `npx skills add shieldsdigitalventures/usagewise -a claude-code -a codex` adds just the skill.

## Jobs from a script

`usagewise run claude "<job>"` or `usagewise run codex "<job>"` runs one job with only what it needs loaded. Name a plugin in the job, or add `--with <plugin>`, to keep it.

Jobs started with `run` cannot ask you for permission, so say what they may do after `--`, in the tool's own flags:

```
usagewise run claude "Fix the failing test" -- \
  --permission-mode acceptEdits --allowedTools "Bash(npm test)"
usagewise run codex "Fix the failing test" -- -s workspace-write
```

### The cheapest model first, and a test decides

Give `run` a command that fails until the job is done:

```
usagewise run codex "Fix the rounding in src/price.py" \
  --check "python3 -m pytest tests/test_price.py"
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="run-dark.svg">
  <img alt="A real run: gpt-6-luna tries first, writes bowling.py, and the user's test passes, so no other model is needed." src="run-light.svg">
</picture>

This picture also shows the weak spot. In our bench, Luna once wrote a `bowling.py` that passed this same test and failed a stricter one it had not seen.

The cheapest model tries first (Haiku, or Luna in Codex). Your command decides whether it is done, not the model. Only if it still fails, the next model goes on: Sonnet or Sol, then Opus or Astra. The job may change files in the folder and run that command, nothing else, unless you allow more after `--`. When a model stops with an error, for example at your limit, no other one is started.

On 18 real changes from open-source projects this finished 17 for $0.63, with an earlier wording of the request. GPT-6.2 Sol alone finished all 18 for $1.97. It is only as good as your test: on 49 short exercises with thin tests it finished 40, where the strongest model finished 47. We have not measured it with Claude on real changes. [All results](evidence.md#can-the-cheapest-model-go-first)

A chat does not do this by itself. We tried telling chats to hand work over, and they did not.

## Turning things off

`usagewise tune --here --keep <plugin>` lets the Claude Code chats and helpers of one project load only what you keep.

`tune` also turns off four built-in tools of Claude Code when your logs show no use of them and your settings, workflows, agents and skills do not name them: `Workflow` (for `ultracode`), `ScheduleWakeup` (for `/loop` without a fixed time), `ReportFindings` (the list `/code-review` shows) and `ListAgents` (messages between chats). Together they take up to about 5,300 tokens in every chat. While they are off, Claude cannot use those features. With fewer than 20 chats to go by, the list says that few people use them, not that you never did. `--keep Workflow` leaves one on, or brings it back. `tune --here` does not look at the logs.

Two official settings are yours to choose, so `tune` leaves them alone. After an answer Claude Code can suggest your next message in grey; [each suggestion is a small extra request](https://code.claude.com/docs/en/interactive-mode#prompt-suggestions) that counts toward your limits, and `"promptSuggestionEnabled": false` in `~/.claude/settings.json` turns them off. [Fast mode](https://code.claude.com/docs/en/fast-mode) costs more for each token; `check` tells you when it is on.

A connector is a service you linked to Claude, such as Google Drive. `tune` turns connectors off in Claude Code only, not in the Claude app. It keeps any plugin that may work by itself, such as one with hooks, and anything that was loaded in fewer than 20 chats. Shorter skill descriptions have a price: Claude may miss a skill that says when to use it only at the end. `--full-descriptions` leaves them whole.

## Helpers

A helper that a Claude Code chat starts by itself:

- A helper starts with Bash, Read, Edit, Write, web search, page reading and your CLAUDE.md: about 8,200 tokens instead of 27,100 on our server.
- When its job names a skill, it gets the text of that skill, and only that one. Usagewise tells your chat to name it.
- It gets connectors only when the job names one or needs a browser.
- When the job names a skill that Usagewise cannot hand over, such as one built into Claude Code, the helper keeps everything.

This also works in the chats of bots. It does not change what a helper may do without asking you. Helpers in a workflow load what they always did. In auto mode nothing is changed at all; the chat is asked to choose the model itself. A rule of yours for `Agent(general-purpose)` keeps that helper as it is.

Want one model or effort for all helpers instead of a choice for each job? `usagewise tune --helpers --model sonnet --effort high --apply` writes that to the tool's own settings, and workflows follow it too. With a Codex model, such as `gpt-6.2-sol`, it goes to Codex. `--undo` takes it out.

### Which model and how much effort

When a chat starts a helper, Usagewise reads what the job is and sets both. It uses fixed word rules, so this costs nothing.

| The job                                         | Claude Code     | Codex           | Effort                   |
| ----------------------------------------------- | --------------- | --------------- | ------------------------ |
| Look something up: "Find the port"              | Haiku           | Luna            | your chat's, up to high  |
| A clear change: "Fix the date format"           | Sonnet          | Sol             | your chat's, up to high  |
| Hard: a review, bugs, security, a plan, "check" | your chat's own | your chat's own | your chat's, up to xhigh |
| Not clear from the words                        | your chat's own | your chat's own | your chat's, up to xhigh |
| "Second try", when the first was not good       | your chat's own | your chat's own | xhigh                    |

- It never picks a stronger model than your chat uses, and only a second try thinks harder than your chat does.
- What you or the chat chose stays, also in the file of a helper of your own. When that file names no model and no effort, a clear change goes to Sonnet, unless the helper's name says that it reviews, plans or researches. Anything else stays.
- Explore, the search helper of Claude Code, cannot change anything. So "Find the login code" goes to Haiku, and "Find bugs in the login code" does not.
- The words are English. In another language most jobs are not clear to it, and stay on your chat's own model.
- It works inside workflows too, which `ultracode` starts by itself. There it goes by the label of each helper, and looking up gets Sonnet, because those jobs are often long. Workflows started from a saved file stay as they are.
- In auto mode Claude Code can refuse a call that a plugin has changed. So there nothing is changed, and your chat is asked to choose the same way itself. In a small test it gave 8 of 8 easy jobs to a cheaper model and none of 4 hard ones. Without Usagewise it gave none of 12.
- On Bedrock, Vertex, Foundry or a gateway, it only picks a model you have named in `ANTHROPIC_DEFAULT_HAIKU_MODEL` or `ANTHROPIC_DEFAULT_SONNET_MODEL`.
- Codex hides the job from plugins, so there the helper's name decides, such as `find_port`. A helper that starts with a copy of the whole chat, as Codex does unless told otherwise, only changes model to look something up: on another model it would have to read that copy anew.
- `usagewise tune --helpers --undo` turns all of this off.

**On `max`, `ultracode`, `ultra` or `persistent`?** Your chat stays on it. Where Usagewise chooses, helpers get `xhigh` at most. Independent tests found that [max costs 2.5 to 2.9 times as much as high and scores no better](https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation) on their index. If you do want it: `usagewise tune --helpers --effort max --apply`.

**What that is worth.** About **5 to 7% of the whole bill**, by calculation: 5% with the helpers whose size we know, 7% if the others are like them. In 4,735 public chats, helpers were about a fifth of what people spent. All helpers together would cost 35% less, and those the choice is made for 59% less (54 to 66). Most of that comes from Explore on Haiku. If you use many helpers or `ultracode`, your share is higher; without helpers it is nothing.

In 17 real code changes, each handed to a helper with and without Usagewise, it was measured and not calculated: the chat and its helper cost **20% less** (4 to 33), and 16 of 17 passed their tests both ways. The 11 that went to Sonnet cost 34% less, the 6 that stayed on Opus nothing less.

**How often it is wrong.** Opus labelled 500 real helper jobs without knowing our rules. Of the 376 that would go to a cheaper model, it called 33 hard, about 1 in 11. Anthropic saw Haiku helpers on coding tasks [cut the cost by 32% and the tasks solved by about 4 points](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence). [What we tested, and what speaks against it](evidence.md#when-the-job-picks-the-model)

## Let a model on your own computer do the reading

No local model? `usagewise setup --cloud codex` (or `claude`) lets their cheapest model read instead. It uses a little of your limits, and the text goes to OpenAI or Anthropic, as it would in a chat. GPT-6 Luna found and copied all 29 lines our 20 test questions ask for. Haiku has not been tested on them. Everything below works the same way.

Optional. A big log or file goes to a model on your computer or home network, and your chat gets only the lines it needs. It works with Ollama, LM Studio, llama.cpp and vLLM.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="setup-dark.svg">
  <img alt="What usagewise setup showed for five models on a Mac Studio: how many quotes and labels each got right, how long a question took, and its job. gemma4:26b got everyday reading, at 2 seconds a question; gemma4:31b got careful reading, at 7 seconds." src="setup-light.svg">
</picture>

| Command                          | What it does                                                                                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find`                           | asks this computer, and up to 64 addresses it has recently talked to, whether a model server answers there. On an office network, use `setup --url` instead |
| `setup --url <address>`          | tests each model on made-up material, shows how well it did and picks who does what                                                                         |
| `ask "<question>" --file <path>` | returns the lines that answer the question, each checked against the file. `--careful` takes the most accurate model instead of the quickest                |
| `ask "<question>" -- <command>`  | the same for a command's output                                                                                                                             |
| `batch …`                        | one small job over many files, one answer file each                                                                                                         |
| `digest -- <command>`            | a short summary of long output. It can be wrong                                                                                                             |

`setup` looks at how a model runs on your hardware, not only at how good it is:

- **Speed.** The everyday model is a good one that answers a question within 15 seconds, because a chat waits for it.
- **Accuracy.** If a slower model is more accurate, it is kept for `--careful`. Claude and Codex use that when a missed line would lead to a wrong decision, and let it run in the background.
- **Thinking.** Some models think before every answer, also when asked not to. They get more room and more time. Without that their answers come out empty.
- **Memory.** It tells you when part of a model does not fit in graphics memory, which makes it slow (Ollama only), and never sends more text at once than the model really reads.

The test takes a minute or two for a quick model and up to half an hour for one that thinks first. Our material is made up and not very hard: two models tied for first place in it, and then the faster one wins. If you know from your own work which model reads best, name it with `--careful-model`.

Local models only read, label and quote here. They never write your notes, because [a small model that writes the summary can cost you finished work](evidence.md#why-no-small-model-writes-the-summary).

## With Orca, or another app that starts helpers

Notes and `/usagewise` work by themselves in the chats of such an app. We tested that in the official Orca 1.4.322 with a stand-in for the model, and with two real bots in our own build of it. The smaller start of `tune --apply` reaches agents that Orca starts too: in that same official version, with Ponytail installed, a new agent loaded a third less at its start (41,330 characters instead of 61,804), and after `tune --undo` as much as before. Lean helpers need one step from you, because the app starts them, not Usagewise:

- **Claude Code helpers.** In the project's folder, run `usagewise tune --here --keep <plugin> --apply`. It writes `.claude/settings.local.json`, which helpers in the project's git worktrees read too. On our server a chat in such a worktree then started with 29,441 tokens instead of 40,327. That was before it also turned off connectors; in another chat on the same server those alone took 45,042 down to 38,441. Your own chats in that project start the same way; a bot with its own folder keeps everything. If only helpers work there, add `--helpers-only` for the cheaper five-minute cache.
- **Codex helpers.** Codex can only turn off all plugins, and that includes Usagewise, so we leave this to you. For a project where only helpers work, commit a `.codex/config.toml` with the lines below. A chat then started with 12,588 tokens instead of 16,406. Codex reads the file only in folders you trust.

  ```
  [features]
  plugins = false
  apps = false
  ```

- **Bots on Codex.** Orca sends helper mail as your messages, and Codex keeps those for a long time. Start a new chat for each job or each day; the notes stay in reach.
- **Persistent mode in Codex.** `/goal` turns it on where your model has it, and it stays on until you type `/persistent`. A goal has [no limit of its own](https://developers.openai.com/codex/config-reference) unless you set one in `~/.codex/config.toml`: `max_goal_token_budget` under `[goals]`. `usagewise check` shows how much of your use it was.

## Limits

- **It cannot see that you took a message back.** After a rewind in Claude Code, a message from before it can still come back.
- **A workflow you save keeps its choices,** also after `tune --helpers --undo`. The comment at the end of the script says what to delete.
- **It cannot look back in Codex, or read its summary.** There it saves messages from the moment you install it. In Claude Code it can read the logs, as long as Claude Code keeps them (30 days, unless you changed that).
- **It cannot spot every do and don't.** In long messages it looks for words such as never, always and only: in English, and with a shorter list in German, Dutch, Spanish, Portuguese, French, Italian, Russian, Chinese, Japanese and Korean. We measured only English. In every language your first, your newest and your short messages come back, as far as they fit.

- **In plan mode and with a workflow you resume** we have not tested the choice of a model.
- **It can take a text for yours that is not.** What `/loop` sends again and again counts as typed by you.

We use it ourselves on Linux. On macOS and Windows Server 2025 we run all tests. On both we held chats in Claude Code and Codex with a stand-in for the model.

**Older versions.** Choosing the effort needs a newer Claude Code: 2.1.177 does not have it for helpers, and 2.1.197 does not know the settings behind `tune --helpers --effort` and `--helpers-only`. Codex before 0.145 refuses to start a helper with a copy of the whole chat on another model.

## Your notes

They are in `~/.usagewise`, on Linux and macOS in files only you can read. They hold everything you type, and `notes` adds what you typed in this folder's last ten Claude Code chats, so a password you paste into a chat is in there too. It is also in the log Claude Code or Codex keeps itself, so take it out of both. `tune` keeps a copy of each settings file it changes in `~/.usagewise/backup`, with any keys that are in it. To delete everything, delete that folder.

`ask` and `digest` also leave the full output of the command you give them in your computer's temporary folder.

## Remove

If you used `tune --apply`, run `npx github:shieldsdigitalventures/usagewise tune --undo` first. Then, in Claude Code:

```
/plugin uninstall usagewise@usagewise
/plugin marketplace remove usagewise
```

For Codex: `codex plugin remove usagewise@usagewise`, then `codex plugin marketplace remove usagewise`. For the skill alone: `npx skills remove usagewise`. Your notes stay until you delete `~/.usagewise`.
