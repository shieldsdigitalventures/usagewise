<h1>
<img alt="Usagewise. Use less of your Claude Code and Codex limits, without repeating yourself." src="docs/banner.jpg">
</h1>

Usagewise makes Claude Code and Codex use less of your plan. It keeps chats from doing more than the job needs, turns off what you never use, gives easy side jobs to a cheaper model, and hands your own words back when a long chat is shortened.

**We tested Usagewise on 31 real code changes, and it was cheaper on 30 of them.** The number we go by is **24% less**. It comes from the 13 changes we had never looked at while building it: cheaper on every single one, and all 13 finished. The 95% range is 16% to 32%, with `tune` approved. The 18 before that ran with an earlier wording of our rule.

**Behind that are more than 900 test runs** in Claude Code and Codex, on real changes from 18 open-source projects, 49 short jobs and 92 planted mistakes. We also used the chats of 64 people to test what it remembers, and ran the code that keeps your words on 3.2 million public chats, without a model. [Every number, and what did not work](docs/evidence.md)

Short jobs that a script starts with `usagewise run` cost 47% less, and 73% less on a server with 11 plugins.

**To install it, give Claude Code this link and say "install this".** [What it then does](#install)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/chart-dark.svg">
  <img alt="What the same work costs with Usagewise, when it costs 100% without. A real change, the whole chat: 76%, margin 68 to 84. A change done by a helper: 80%, margin 67 to 96. A small job from a script: 53%, margin 48 to 57." src="docs/chart-light.svg">
</picture>

The thin line shows the 95% range. Each row is a different set of jobs, all in Claude Code as a new user has it, so they do not add up. The jobs in the first row were new to us: we had not looked at them while building Usagewise.

**Read these numbers with care.** Each job ran once each way, and took up to four minutes. Cost is at API prices. We have not measured the saving in long chats; there Usagewise mainly helps the chat remember.

**On a subscription?** Then you pay with your limits instead. On the one Claude Max plan we tested with, the five-hour limit filled up in step with the API price. By that measure these jobs took 23% to 24% less of it, so about 30% more of the same work fits before you hit the limit. [How we know](docs/evidence.md#and-for-claude)

## What it does

- **Less work for each job.** Each new Claude Code chat gets a short rule: find out what is really needed, take the easiest way that fully does it, do not wander, and run only the tests the change needs. In our test it ran tests 2.9 times a job instead of 4.8. The rule tells the model never to save on security, on your data or on what you asked for.
- **Every chat starts smaller.** You see which plugins, connectors and built-in tools you never use, and turn them off with one yes. It counts for your bots too, and you can put it all back.
- **Easy side jobs go to a cheaper model.** Chats often hand work to a helper. A search then runs on Haiku or Luna, a clear change on Sonnet or Sol. Work that sounds hard or unclear stays on the model you picked. This goes by words, so it is sometimes wrong: about 1 in 11 of the jobs it moved were hard ones.
- **Your words come back.** When a long chat is cut down to a summary, Claude Code gets back your first message, your do's and don'ts and your newest messages. Codex keeps most of them itself.
- **Your own computer can do the reading.** If you run local models, one of them reads the big logs and files, and your chat gets only the lines it needs. [Who gets which job](#who-gets-which-job)

**Is it for you?** Yes, if you hit your limits, use many plugins, helpers or bots, or have long chats. With a few short chats a week you will hardly notice it.

## Try it first

This reads the logs both tools already keep and shows what uses your limits. It changes nothing and sends nothing.

```
npx github:shieldsdigitalventures/usagewise check
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/check-dark.svg">
  <img alt="What usagewise check says about 43 public chats of one developer. 55% the chat so far, 23% start-up text, 12% new text, 11% written by the model. Below stands what to change: start smaller, and start a new chat for each job." src="docs/check-light.svg">
</picture>

## Install

You need Node.js 20.10 or newer and Git, on Linux, macOS or Windows.

**Let Claude do it.** Give Claude Code the link of this page and say "install this". It asks you once before it changes your settings.

### For Claude, when a user gives you this link

1. Run `claude plugin marketplace add shieldsdigitalventures/usagewise`, then `claude plugin install usagewise@usagewise`. If `codex` is installed too, run the two Codex commands below.
2. Run `npx -y github:shieldsdigitalventures/usagewise tune`. It only shows what could be turned off.
3. Tell the user in a few lines what that is and what it saves. Then ask both at once: may you turn it off, and do they run AI models on their own computer or network?
4. After a yes to the first, run the same command with `--apply`. If they want to keep something, add `--keep <name>`.
5. After a yes to the second, run `npx -y github:shieldsdigitalventures/usagewise find`, and then the `setup` command it prints, in the background: up to half an hour for each model that thinks first, a minute or two for others. Tell them which model got everyday reading and which got careful reading.
6. End with this: it starts with their next chat, the rule for less work and the choice of a model for helpers are on by themselves, and `tune --undo`, `tune --rule --undo` and `tune --helpers --undo` turn each part off. With Codex, they must type `/hooks` there and approve the five Usagewise hooks.

Change nothing else, and do not use `--apply` before the user has said yes.

### By hand

**Claude Code**

```
/plugin marketplace add shieldsdigitalventures/usagewise
/plugin install usagewise@usagewise
```

Then start a new chat and say "set up Usagewise".

**Codex**

```
codex plugin marketplace add shieldsdigitalventures/usagewise
codex plugin add usagewise@usagewise
```

Then open Codex, type `/hooks` and approve the five Usagewise hooks. **Codex skips them, without a message, until you do, and again after every update of Usagewise.** That also goes for Codex chats inside other apps. `check` tells you when it happened. Then say "set up Usagewise" in a new chat.

**Orca**

Once it is installed as above, Usagewise also works in the chats and bots of [Orca](https://github.com/stablyai/orca). There is a panel for Orca's sidebar too. It shows what uses up your limits and what to change:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/orca-dark.png">
  <img width="380" alt="The Usagewise panel in Orca, with example numbers. 46% reading the chat again, 24% start-up text, 18% new text, 12% what the model wrote. Below stands what to change: let helpers think less, and start smaller." src="docs/orca-light.png">
</picture>

In Orca 1.4.248 or newer, open Settings, then Plugins, choose "Add plugin" and "From a Git URL…", and give it `https://github.com/shieldsdigitalventures/usagewise`. Orca asks you to approve full access, because the panel reads the logs on your computer. It changes nothing and sends nothing.

**What it changes.** It adds five hooks, small programs that Claude Code or Codex runs at set moments. They give Claude Code chats the rule, keep your messages in `~/.usagewise`, and choose the model, effort and tools of the helpers your chat starts. In Codex a helper that Usagewise changed starts without asking you; `tune --helpers --undo` turns that off. Your settings stay as they are unless you run `tune --apply`. If you have [Ponytail](https://github.com/DietrichGebert/ponytail), our rule stays off, because the two say much the same.

## What you can ask for

In a chat, use your own words. In a terminal, put `npx github:shieldsdigitalventures/usagewise` in front.

| Command                       | What it does                                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`                       | shows what eats your limits and what to change. For Codex also how much of your plan is used                                                                                                    |
| `tune`                        | finds plugins, connectors and built-in tools you never use, turns them off after your yes and shortens the list of skills. It counts for every new chat on the computer. `--undo` puts it back. |
| `tune --rule`                 | shows the rule for less work. `--undo` turns it off                                                                                                                                             |
| `notes`                       | finds what you said in earlier chats                                                                                                                                                            |
| `run claude "<job>"`          | runs one job from a script or bot with less loaded: 73% less with 11 plugins, 47% less with none, 27% less in Codex, on 49 short jobs                                                           |
| `run … --check "<your test>"` | starts with the cheapest model; a stronger one takes over only if your test fails, so it is only as good as your test                                                                           |
| `ask "<question>" --file …`   | lets a model on your own computer, or the cheapest one of your plan, read a big file. Your chat gets only the lines it finds, each checked against the file                                     |

[The guide](docs/guide.md) has the details: which model a helper gets and why, local models, limits, and what to do with Orca and other apps that start helpers.

## Who gets which job

Your chat stays on the model you picked. What it hands over goes to the cheapest model that fits:

| The job                                              | In Claude Code                            | In Codex               |
| ---------------------------------------------------- | ----------------------------------------- | ---------------------- |
| Look something up: "Find the port"                   | Haiku                                     | Luna                   |
| A clear change: "Fix the date format"                | Sonnet                                    | Sol                    |
| Hard, risky or unclear: a review, a bug hunt, a plan | the model of your chat                    | the model of your chat |
| A second try, when the first was not good enough     | the model of your chat, thinking harder   | the same               |
| Read a big file or log                               | your own everyday reader, if you have one | the same               |
| Read it when a missed line would matter              | your own careful reader                   | the same               |

In a normal chat you see each choice as it happens, such as `Usagewise: this helper runs on haiku at high effort (something to look up).` A model that you or the chat named stays. The first four rows work by themselves. For the last two you need a local model, and your chat has to think of it; say "use my local model" to be sure.

Three cases differ. In auto mode nothing is changed on the way, and your chat is asked to choose like this itself. In a workflow, looking up gets Sonnet. In Codex a clear change goes to Sol only when the helper starts without a copy of the chat.

### Use a local model

Optional, with Ollama, LM Studio, llama.cpp or vLLM. Say "set up my local models" in a chat. It tests each model on your hardware: does it find the right lines, how long does it take, does it fit in memory. Then it gives out two jobs, everyday reading and careful reading. On our Mac Studio that was:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/setup-dark.svg">
  <img alt="What usagewise setup showed for five models on a Mac Studio: how many quotes and labels each got right, how long a question took, and its job. gemma4:26b got everyday reading, at 2 seconds a question; gemma4:31b got careful reading, at 7 seconds; the other three were not chosen." src="docs/setup-light.svg">
</picture>

Every line a local model returns is checked against the file, so it cannot make one up; it can still miss one. It only reads. It does not write code or your notes. We have not measured how much of a plan this saves. No local model? `setup --cloud` uses the cheapest one of your plan. [More in the guide](docs/guide.md#let-a-model-on-your-own-computer-do-the-reading)

## What it cannot do

- **Raise your limits.** It only helps you use less.
- **Make a model obey.** Your words are there again, but a model can still ignore them.
- **Do everything in Codex.** The rule is not tested there and stays off. Codex also keeps your messages itself, so there it helps with helpers, scripts and new chats.
- **Keep a password secret.** It keeps every message you send to Claude Code or Codex in a file on your computer until you delete it, also a password you paste. On Linux and macOS only you can read it. Usagewise calls no service of its own; text leaves your computer only if you point `ask` at another machine or a cloud model.

## Where it came from

Usagewise came out of our own work, not out of someone else's project. We kept running into our limits, so we asked for what we were missing: chats that start small, side jobs on a cheaper model, and our own words back after a long chat is cut down. We built it, measured it, and then looked at who else was working on this. One idea came from outside: [Ponytail](https://github.com/DietrichGebert/ponytail) inspired the rule for less work.

Others had reached some of the same ideas on their own. But in about 40 projects, **we found no other tool that does all of this for both Claude Code and Codex with one install**: show what eats your limits, turn off what you never use, pick a model for each helper, start small jobs with less loaded, and give your words back. It decides by fixed rules, without asking a model or a service of its own. We also found no other that gives back your first message, your do's and don'ts and your newest messages together. [What we looked at](docs/evidence.md#what-is-new-and-what-is-not)

### Others worth a look

Start with `/usage` and `/doctor` in Claude Code; they already show part of this.

- **Your words back:** [AgentJournal](https://github.com/PiPercentHuman/agentjournal), [compact-ledger](https://github.com/1solomonwakhungu/compact-ledger), [rashedInt32/carryover](https://github.com/rashedInt32/carryover).
- **A model for each helper:** [jev-router](https://github.com/dominicrico/jev-router), [token-optimizer-mcp](https://github.com/ooples/token-optimizer-mcp), [tokopt](https://github.com/wfca-mz/token-optimizer), and for workflows [ultimate-deepseek-ultracode](https://github.com/Tatlatat/ultimate-deepseek-ultracode).
- **Less work to begin with:** [Ponytail](https://github.com/DietrichGebert/ponytail) gave us the idea for our rule; the words are ours. It is about writing less code, and goes further there, with reviews and a dashboard. Usagewise is also about what a chat loads, which model helps and what it remembers. You can use both: our rule then stays off, and the rest still counts. In 18 older jobs Usagewise without its rule cost 14% less, and with Ponytail next to it 21%. Ponytail alone cost 26% less in [its own test](https://github.com/DietrichGebert/ponytail/blob/main/benchmarks/results/2026-10-07-agentic.md).
- **What it costs:** [ccusage](https://github.com/ccusage/ccusage) and [token-optimizer](https://github.com/alexgreensh/token-optimizer) show far more than we do.

## Remove

```
npx github:shieldsdigitalventures/usagewise tune --undo
```

Then `/plugin uninstall usagewise@usagewise` in Claude Code, or `codex plugin remove usagewise@usagewise`, and delete `~/.usagewise`.

## How it was made

We put it to the test before we put it online: 31 real code changes, 49 short jobs, the chats of 64 people, and 3.2 million public chats for the part that keeps your words. The test plans, the raw results and what did not work are all in this repo, so you can check every number yourself.

## Licence

MIT. The idea of the rule for less work comes from [Ponytail](https://github.com/DietrichGebert/ponytail), also MIT; the words are ours. The local-model commands come from [Orca](https://github.com/stablyai/orca), also MIT; see [LICENSE](LICENSE). Usagewise is not made by or connected to Orca, Anthropic or OpenAI. The public chats in our tests are from [SWE-chat](https://arxiv.org/abs/2604.20779) and [WildChat](https://huggingface.co/datasets/allenai/WildChat-4.8M), both under the [ODC-BY licence](https://opendatacommons.org/licenses/by/1-0/), from people who shared theirs with [DataClaw](https://huggingface.co/datasets?other=dataclaw), and from the [Pi traces of MaxDevv](https://huggingface.co/datasets/MaxDevv/real-pi-coding-agent-traces-sessions). Thank you.
