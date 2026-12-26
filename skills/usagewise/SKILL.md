---
name: usagewise
description: Save Claude or Codex usage, set up Usagewise or local models, recall earlier chats, or read big files and logs cheaply.
---

Everything here runs through one command. Use the first of these that works: `usagewise`, `node <this skill's folder>/../../bin/usagewise`, `npx -y github:shieldsdigitalventures/usagewise#v1.1.0`. The last one downloads Usagewise from GitHub; say so before you use it for the first time. `usagewise help <command>` shows the options of a command.

| The user                                    | Do this                                                                                                                                      |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| runs out of limits, asks what costs so much | `usagewise check`                                                                                                                            |
| wants to use less, or smaller chats         | `usagewise tune`                                                                                                                             |
| says you forgot, or means earlier work      | `usagewise notes`                                                                                                                            |
| asks to set it up                           | the steps under **Set up**                                                                                                                   |
| typed only the name of this skill           | `usagewise check --days 7`; say what used the most and the one change that saves most; offer that change, or to look up an earlier chat here |

**Set up**, one step at a time, and only what the user says yes to:

1. `usagewise tune`: show what it would turn off and ask. After a yes, the same with `--apply`.
2. Ask if they run AI models on their own computer or network. If yes, `usagewise find`, which asks this computer and the addresses it recently talked to. Then `usagewise setup --url <address>` for the one they pick. Say first how long it takes, a minute or two for a quick model and up to half an hour for each one that thinks first, and run it in the background. Tell them which model got everyday reading and which got careful reading.
3. In Codex, remind them to type `/hooks` and approve the five Usagewise hooks.
4. End with what is on now, how to undo each part (`usagewise tune --undo`, `tune --rule --undo`, `tune --helpers --undo`), and that it starts with the next chat.

**check** has already added up the logs of both tools for the days it names. Do not count again. Answer with what used the most, its share, and the change it names, biggest first. It changes nothing.

**tune** shows which plugins, connectors and built-in tools were never used, what each adds to every chat, and what it would turn off. Show that list to the user and ask. After a yes, run it again with `--apply`; it counts for every new chat on the computer. `--keep <name>` leaves one on, such as `--keep Workflow` for someone who uses ultracode. `--undo` puts everything back. For the helpers of one project: `usagewise tune --here --keep <plugin>`. With the plugin, helpers already get a model, an effort and tools that fit their job; `usagewise tune --helpers` shows how, and `--undo` turns it off. `--model` and `--effort` with it set one choice for all helpers; ask before you apply that. `usagewise tune --rule` shows the short rule for less work that new Claude Code chats get; `--undo` turns it off.

**notes** lists this folder's chats, newest first; the top one can be this chat. Open the summary, then `said.md`, which holds the user's exact words. A later message replaces an earlier one. Say in one or two lines what you picked up, then carry on. The first time, add that what the user typed in this folder's last ten Claude Code chats is now also kept in `~/.usagewise` until they delete it.

**One job from a script or a schedule:** `usagewise run claude "<job>"` (or `codex`) loads only the plugins the job names; in Codex all of them or none.

**A job with a test that fails until it is done:** `usagewise run claude "<job>" --check "<test command>"` (or `codex`), in the job's folder. The cheapest model tries first and a stronger one only goes on when the test still fails. Use it when the user asks to save on such a job, or has many of them. The test has to cover the job: a thin one lets wrong work through.

**A cheap reader**, only if `usagewise setup` has saved a local model, or the user chose `usagewise setup --cloud claude` (or `codex`), which sends the text to that company:

- `usagewise ask "<question>" --file <path>` or `usagewise ask "<question>" -- <command>` for something specific in a big file or a noisy command. Lines that start with L and a number were checked against the source; the model's summary was not.
- `usagewise batch` for the same small job over many files. Check a few answers yourself.
- `--careful` with `ask` or `batch` uses the most accurate model instead of the quickest. Use it when a missed line would lead to a wrong decision, or when the quick model found nothing you can use. It can take minutes for a big file: run it in the background with a long time limit and go on with something else. `usagewise help ask` says which models these are and how long each takes.
- `usagewise digest -- <command>` for the gist of a noisy command. It can be wrong.

Never give it secrets, and never let it write notes, summaries of this chat, code or decisions.
