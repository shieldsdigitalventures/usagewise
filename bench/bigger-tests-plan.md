# Plan for two bigger tests of usage

Written and committed before the runs. Our first numbers about cost come from 13 small jobs of our own on one server. That is too few, and it is our own computer.

## 1. Where usage goes in other people's chats

**Question.** What share of the cost of a chat is start-up text, the chat read again, new text and text the model wrote, for people who are not us?

**Chats.** All Claude Code and Codex chats with token counts in [SWE-chat](https://arxiv.org/abs/2604.20779) (ODC-BY), in the open copy [cfahlgren1/SWE-chat](https://huggingface.co/datasets/cfahlgren1/SWE-chat): about 4,800 chats of 172 people with a name in Claude Code, about 180 chats of 4 people in Codex.

**How.** The same code as `usagewise check`, at today's API prices. We save one row of numbers for each chat and none of its text.

**Results.** For Claude Code: each share over all chats together, and the middle person (median over people, 95% interval by drawing people again). Chats without a name are left out of the numbers over people. The same for the start-up text of a chat in tokens, and at how many tokens chats were shortened. Codex has too few people for more than a description.

**What it cannot show.** Most of these chats are from early 2026. Start-up text, prices and the length of a chat have changed since. The people chose to share their chats.

## 2. What a job costs with and without `usagewise run`

**Jobs.** Two public collections we did not write, at a fixed commit:

- small: every program in [QuixBugs](https://github.com/jkoppel/QuixBugs) (MIT) that comes with test cases as data. One wrong line each.
- larger: 20 of the 34 Python exercises in the [polyglot benchmark](https://github.com/Aider-AI/polyglot-benchmark) (from Exercism, MIT), picked by a hash of the name. The model writes the whole program from a description.

A job is only used when the right solution passes the tests and the starting code does not. The model sees part of the tests. A job counts as finished when it also passes the full set, which the model never sees.

**Ways.** Each job runs once in each way, in turning order, in the current Claude Code with Sonnet and the current Codex with its standard model:

- the tool as it is on our server, with 11 plugins and some connectors, against `usagewise run`
- Claude Code as a new user has it, with no plugins, no connectors and no settings, against `usagewise run`

**Main result.** For each tool, on our server: the cost of a finished job with `run` as a share of the cost without it, over all jobs of both collections, with a 95% interval (jobs drawn again 10,000 times). Then the same for small and larger jobs apart, and for the new user.

**When the claim holds.** Only if the whole interval is under 100%, and `run` does not finish more than two jobs fewer. For the new user we expect a small saving or none, and report whatever comes out.

## 3. What a helper costs when it loads only what its job names

Added later, and again committed before the runs. `usagewise tune --helpers` lets the helpers Claude Code starts by itself begin with four tools and the skills their job names.

**Jobs.** Every other job of the 49 above, in the order of the list: 25 jobs. A chat gets the job and gives it to one general-purpose helper, word for word.

**Ways.** Both with this plugin, on our server, with Sonnet, in turning order: the switch off (`claude-helper`) and on (`claude-helper-light`).

**Main result.** The cost of the whole run, chat and helper together, with the switch on as a share of the cost with it off, with a 95% interval. Also the helper's text at its start, and how many jobs finish.

**When the claim holds.** The whole interval is under 100%, and the switch does not finish more than one job fewer.

**What it cannot show.** These jobs need no skills. Whether a chat names the skill a helper needs is tried apart, on a few jobs.

## 4. Do helpers that think less miss more?

Added later, and committed before the runs. Helpers and workflow agents think as hard as the chat that starts them. On one of our computers, about half of all use was workflow agents, most of them at the highest level, `max`. Claude Code can give them their own level.

**Jobs.** 23 programs of the polyglot benchmark, each with four mistakes that we planted by rule and that the program's own tests notice: 92 mistakes. The helper gets the description and the program, not the tests, and says which lines are wrong. It may run Python.

**Ways.** Opus at `max`, `high` and `medium`, and Sonnet at `high`, in turning order.

**Main result.** The mistakes found, the lines named that were right, and the cost, each against Opus at `max` on the same programs, with a 95% interval (programs drawn again 10,000 times).

**When we advise a lower level.** It costs less, with the whole interval under 100%, and the interval for mistakes found does not reach more than 5 points below `max`.

**What it cannot show.** The programs are short, 26 to 115 lines. It says nothing about design work or about reviews of a large project.

## 5. The same review, but harder

Added while test 4 was running, after 34 of its 92 reviews: every level had found every mistake, so that test is too easy to show a difference. Committed before the runs.

One helper reviews seven of the same programs at once, in three groups: 21 programs, about 28 mistakes in each review. Opus at `max`, `high` and `medium`, each group once in every way.

**Result.** Mistakes found, lines named wrongly, and cost, over the three groups. Nine reviews are few, so we give the counts and no interval. If `high` finds more than 5 points fewer than `max` here, we do not advise it for reviews, whatever test 4 says.

Added after two of these nine reviews, before we looked at them: Sonnet at `high` on the same three groups, under the same rule, because `--model` can now give helpers a model too.

## 6. Does a short rule against writing too much help?

Added later, and committed before the runs. [Ponytail](https://github.com/DietrichGebert/ponytail) (MIT) makes an agent look for what is already there and write the smallest change that does the whole job. In its own test that cut the cost by 26%. Our helpers have no such rule. We try one of two sentences, shortened from Ponytail's:

> Make the smallest change that does the whole job: use what the project already has before you write something new, and add no options, layers or files nobody asked for. Fix a cause once, where it starts, not at every place it shows.

**Jobs.** The 20 larger jobs of test 2, where the model writes a whole program. In small repairs there is little to leave out.

**Ways.** `claude-helper-light` from two copies of this plugin that differ only in these two sentences, at the same time, with Sonnet.

Corrected before the first run: our server has Ponytail itself switched on, and its rules reach every helper. So it is off in both ways above, and there is a third way without our two sentences and with Ponytail on.

**Main result.** The cost of the run with the rule as a share of the cost without it, with a 95% interval, the lines of code written, and how many jobs finish.

**When we keep the rule.** The whole interval is under 100%, and it does not finish more than one job fewer. Otherwise it stays out, and we only point to Ponytail.

Added after both ways without Ponytail were nearly done and hardly differed: these programs are fully described, so there is little to leave out. We also try Ponytail on the real changes of test 8, with Haiku and Sonnet: `usagewise run --with ponytail` against the same runs without it. We compare the cost, the lines changed, and how many jobs finish.

## 7. Can the cheapest model go first, if the job's own test decides?

Added later, and committed before the runs. The cheapest models of both makers cost a fortieth to an eightieth of the most expensive ones. They also fail more often. A job that comes with a test tells by itself whether it is done, so a failed try can go to the next model instead of to the user.

**First step: what each model can do.** All 49 jobs of test 2, each once with `usagewise run`: Claude Haiku 5.5 and Opus 5.6, and in Codex GPT-6 Luna, GPT-6.1 Terra and GPT-6.2 Sol at medium effort. Sonnet 5.6 and GPT-6.3 Astra did the same jobs in test 2. We look at three things: how often the test the model sees passes, how often the hidden test then passes too, and the cost.

**The danger.** (Added after 33 Haiku runs, of which 3 passed their test with a wrong program, and before any ladder run: the ladder tells each model to try three other inputs before it stops. In [a study of such ladders](https://github.com/hruthik25/test-verified-cascades), three more tests for each job more than halved the wrong answers that got through.)

A model can pass the test it sees with a wrong program. Then no next model gets a turn. So the number that counts is the hidden test.

**Second step, only if the first gives reason for it.** We build it into `usagewise run`, and run the same jobs again: the cheapest model first, the next one only when the test fails. Main result: the cost of all jobs as a share of what the usual model alone costs, with a 95% interval, and how many finish by the hidden test.

**When the claim holds.** The whole interval is under 100%, and the ladder finishes at most one job fewer by the hidden test than the strongest model alone.

**What it cannot show.** These jobs are short and well known, and each has a good test. So we also try it on real changes from open-source projects; the rule for picking those is written down below before their first run.

## 8. The same on real changes in open-source projects

Added later, and committed before any model saw these jobs. Test 7 uses short, well-known programs. These are real changes, made after the models learned.

**Projects.** more-itertools, click, packaging, attrs, sqlglot, werkzeug, marshmallow, pyparsing, starlette, faker, networkx, black, astroid and hypothesis: small to large Python projects that were active this autumn and need little to run their tests.

**Which changes.** `bench/real-jobs.mjs` goes through each project's changes since November 1, 2026, the newest first, and takes the first two that fit, out of at most twelve it tries:

- the change touches at most four code files and 5 to 150 lines, and comes with tests
- those tests fail before the change and pass after it
- the project's whole test suite runs within two minutes

The model gets the project before the change, without its history, with the new tests in place, and the text its authors wrote for the change. A job is **finished** when its tests pass and nothing else in the whole suite breaks. Tests that fail on our server even with the real change do not count.

**Ways.** Every job once in each way, always with `usagewise run`:

- Claude Code: Haiku, Sonnet, Opus, and Opus at low effort, each alone; and the ladder Haiku, Sonnet, Opus
- Codex at medium effort: Luna, Sol and Astra, each alone; and the ladder Luna, Sol, Astra

**Main result.** For each tool the cost of a finished job on the ladder, with every failed try included, as a share of the strongest model alone, with a 95% interval, and how many jobs each way finishes. We also compare with Opus at low effort, because Anthropic found that a lower level first can beat a cheaper model.

**When the claim holds.** The whole interval is under 100%, and the ladder finishes at most one job fewer than the strongest model alone. If a model alone does better than the ladder, we say so and advise that.

**What it cannot show.** Every job here has good tests. Work without a test, design and planning are not in it.

## 9. One chat, eight jobs: does it hand them over, and is that cheaper?

Added later, and committed before the runs. Tests 7 and 8 give each job to a model directly. In daily work a person tells one chat with the strongest model what to do, and that chat decides who does it. With `usagewise tune --helpers` on, the chat is told at its start to give a job with a test to `usagewise run ... --check`.

**Jobs.** The first 48 of the 49 jobs of test 2, in the order of their list, eight to a chat: six chats in each way. Each job is a folder with its instructions, its files and the test the model sees. The chat is asked to do all of them, in the same words both ways, and is not told about models or helpers.

**Ways.** Claude Code with Opus 5.6 and everything installed as usual, without and with the plugin and `tune --helpers`.

**What counts.** Everything: the chat, every helper it starts, and every model that `usagewise run` starts, from the logs at API prices. Main result: the cost with the plugin as a share of the cost without, over the six pairs, with a 95% interval from all ways to draw six pairs again. Next to it the number of jobs finished by the hidden test, and how many jobs the chat handed over.

**When the claim holds.** The whole interval is under 100%, and it finishes at most two of the 48 jobs fewer.

**What it cannot show.** The chats are short. In a long chat every step costs more, so handing over should save more there; we do not claim a number for that.

## Change to tests 7 and 8, before any Codex run of either

To keep our own usage low, the Codex part comes first and is smaller, one try for each job: the ladder with Luna and then Sol, without Astra as a third step, on the 49 short jobs and on the real changes; and Luna alone on the 49 short jobs, without being told to try other inputs. The strongest model alone is Astra from test 2 for the short jobs. For the real changes nothing is compared until a stronger model has done them alone, so until then we only report how many the ladder finishes and at what cost.

## Addition to test 9, before any Codex run of it

A first try with Claude Code and two one-word fixes handed nothing over and saved nothing ($0.36 with, $0.34 without). So before the full test there is a small one in Codex: one pair of chats with GPT-6.2 Sol at medium effort, and eight larger jobs (affine_cipher, beer_song, book_store, bottle_song, bowling, dot_dsl, food_chain, forth). The chat with the plugin gets the plugin's own text for Codex as an instruction. Commands have no internet, so handing over means a Codex subagent with GPT-6 Luna.

One pair proves nothing. It decides what happens next: if the chat hands over fewer than half of the jobs, or everything together costs more than 90% of the chat without, the text or the way of handing over has to change before a full test. Only the full test, with six pairs, can support a claim. **Until then handing over by the main chat is not advertised.**

## What the first Codex runs said, and what changed

- **Short jobs:** the ladder finished 40 of 49 by the hidden test. Astra alone finished 47. By our rule the claim fails for these jobs. Every wrong program had passed the test the model saw, so Sol never got a turn.
- **Trying three other inputs** changed nothing: 40 of 49 with it and 40 without, for 1.5 times the cost. It is taken out again.
- **Real changes:** 17 of 18 finished, for $0.63 together, 16 passed by Luna and two by Sol after Luna failed. No stronger model has done them alone yet, so there is no comparison. On our server over 2,200 of the tests of faker fail even with the real change, so its two jobs are checked less well.
- **Handing over in a short chat:** 0 of 8 jobs, and 9% more cost. The advice now only comes after a chat has been shortened. That is not tested yet.

## Handing over in a long chat, before its run

One pair of Codex chats with GPT-6.2 Sol at medium effort. Each begins with about 80,000 tokens of source code it has nothing to do with any more, and then gets six real changes from test 8, one from each of six projects (more-itertools-78079025, click-7996a89c, packaging-cf2cdf09, attrs-272d2fc8, marshmallow-b4bdecd4, pyparsing-3a5ecf72). One chat gets the plugin's advice for long chats. It fails by the same rule as the short one: fewer than half of the jobs handed over, or more than 90% of the cost. If it fails, the advice is taken out of the plugin, and handing over stays something the user asks for with `usagewise run --check`. If it passes, five more pairs decide.

## What the two Sol runs said

- **Real changes:** Luna first, then Sol: 17 of 18 finished for $0.63. Sol alone: 18 of 18 for $1.97. The cost of a finished job was 34% of Sol's (4 to 79%, drawing the projects again). The claim holds against Sol. Astra has not done these jobs, so nothing is said about Astra. On the two jobs where Luna failed, trying it first made the job dearer.
- **Handing over in a long chat:** 0 of 6 jobs, and 24% more cost. The advice is taken out of the plugin. The server these chats ran on has its own instruction, "Do small tasks inline; no needless subagents", which may be why; a chat without it was not tested.
