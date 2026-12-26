# Plan: everything together, on real changes

**Question.** What does a real change cost with all that Usagewise does after one yes, and with Ponytail next to it? Does it still get done?

**Jobs.** The 18 real changes from 10 open-source projects of [the other tests](bigger-tests-plan.md#8-the-same-on-real-changes-in-open-source-projects). A job is finished when its tests pass and nothing else in the project breaks.

**Ways.** Claude Code 2.1.358 with Opus 5.6 at `high`, as a new user has it: no settings, plugins or connectors of ours. The chat gets the job as it is, and decides itself whether to start a helper.

- `claude-plain`: nothing added.
- `claude-ours`: the plugin, and the settings `usagewise tune --apply` writes for a new user.
- `claude-both`: the same, and Ponytail 5.4.0 as it comes.

Once each, one after the other, and every way gets a turn at going first.

**Main result.** The cost of all jobs with `claude-ours` as a share of `claude-plain`, over the jobs that ran in all three ways, with a 95% interval drawn over the projects. **Second:** the same for `claude-both`. Next to it always how many each way finished.

**When we say it saves.** When the whole interval is under 100%, and it finishes at most one job fewer. Otherwise we say that we could not show it. The number goes on the front page whatever it is.

**What we expect.** A small gain. The start is 38% smaller, but these jobs are longer than the 13 small ones where that gave 15%, and a chat that starts no helper gets nothing from the choice of a model.

**What it cannot show.** 18 jobs and one run each: one or two that fail more can be chance. Nothing about long chats, about people with many plugins, or about memory, because no chat here is shortened.

**Started again.** The first run was thrown away after 6 of 18 jobs: our script counted the cost of some runs twice. Nothing else was changed.

**Added after 4 of 18 jobs, before it ran: how hard the chat thinks.** The same 18 jobs with `claude-ours` once more, at `medium` in place of `high`. Its cost is compared with `claude-plain` and with `claude-ours`, both at `high`. We only advise it when the whole interval against `claude-ours` is under 100% and it finishes at most one job fewer. It would stay advice: Usagewise does not change how hard your own chat thinks. These runs come after the others and not in turns with them, so a warm cache can help them a little.

**Added after 7 of those 18, before it ran: `medium` with Ponytail too.** `claude-both` at `medium`, once each, compared with `claude-plain` at `high`. The same rule for when we say it saves. It is the last one: whatever comes out, we stop here.

**Added after 13 of the 18 jobs at `medium`, before it ran: a rule of our own.** `medium` with Ponytail was called off before its first run, and this takes its place, although we had written that nothing would come after it. Next to Ponytail the same jobs had cost less again, and what it adds is mostly a rule: do the smallest thing that does the whole job. So Usagewise gets a short rule too, in `src/rule.mjs`: what is really needed, what is the easiest way, do not get lost, check once. `claude-rule` is `claude-ours` with that rule, on the same 18 jobs at `high`, once each.

- **We keep the rule** when the whole interval of its cost against `claude-ours` is under 100% and it finishes at most one job fewer. Otherwise it comes out again, and we only point to Ponytail.
- **Also reported:** its cost against `claude-plain`, next to `claude-both`, and the lines it wrote.
- **What speaks against it:** we wrote the rule after looking at where the steps of these same 18 runs went: 60% before the first edit, 30% after the last one, often the same tests again. So it may fit these jobs better than others. And it runs after the others, not in turns with them.

# Plan: the rule on jobs it has never seen

**Why.** The rule was written after looking at the 18 jobs above, so 29% may flatter it. Since then its line about tests has changed too. In those runs Claude Code still ran tests about 6 times a job with the rule, about 4 of them after the last edit: the whole project again in pieces, or next to a copy of the old code although nothing had failed. The line now says: only the checks this change needs, and what passed stays passed until something changes.

**Jobs.** The 14 real changes that `bench/real-jobs.mjs` picked by the same rule from more projects, and that are not among the 18: from anyio, babel, loguru, markdown, pluggy, pygments, pyparsing, sqlparse, tomlkit and typing_extensions. Nobody looked at how Claude does on them before the rule was final.

**Ways.** Opus 5.6, once each, and every way gets a turn at going first:

- `claude-plain` at `high`: nothing added.
- `claude-rule` at `high`: Usagewise, its settings and the new rule.
- `claude-rule-medium`: the same at `medium`.

**Main result.** The cost of all jobs with `claude-rule` as a share of `claude-plain`, with a 95% interval drawn over the projects, and how many each finished. **We say it saves** when the whole interval is under 100% and it finishes at most one job fewer. This number replaces the 29% on the front page, whatever it is. `claude-rule-medium` is only advised against `claude-rule` by the same mark.

**Also counted:** how often each way ran tests, and how often after its last edit.

**When it stops early.** When a run is refused, or when all runs together have cost $18. Only jobs that ran in all three ways count.

**What it cannot show.** What the new line about tests does by itself, because the rule before it does not run here. Nothing about `xhigh` or `max`, where Claude checks more, nothing about long chats or Codex.

**What came of it.** It stopped at the budget before the last of the 42 runs, so 13 jobs from 9 projects count. The rule met its mark: 76% (68 to 84), all 13 finished. Medium against high did not: 95% (84 to 107), so we do not advise it. The counts of test runs in the plan above were too high: they included commands that were refused and never ran. [All results](../docs/evidence.md#everything-together-on-real-changes)
