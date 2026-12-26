# The evidence

What we claim, what it rests on, and what speaks against it. We ran our tests on one Linux server and one Mac in December 2026, but the chats and jobs in the most important ones are not ours: they come from public collections. Where other people have measured the same thing, their results are next to ours, also when they disagree.

| Claim                                                                              | Holds?                                                                                                                                                          | Rests on                                                                                |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| After a shortening, Claude Code can answer more questions about what you asked for | **Yes, but not many**: 93% instead of 88%                                                                                                                       | 64 people's public chats, shortened by today's version; more with older versions        |
| Saving and giving back holds up in many kinds of chat                              | **Yes**: no crash, and the size limit was never passed                                                                                                          | 13,718 public coding chats, and 3.2 million other public ones                           |
| In very large chats too                                                            | Not proven: 82% to 94%, and it may be chance                                                                                                                    | 9 of our own chats                                                                      |
| In Codex too                                                                       | Not shown                                                                                                                                                       | Codex keeps your messages itself, so the gain is probably small                         |
| It then also does as you asked                                                     | **Not shown**: followed 68% of the time instead of 62%, which can be chance (0 to 13 points)                                                                    | 14 people's chats; [the test](#does-it-also-do-as-you-asked)                            |
| Real coding costs less with everything on                                          | **Yes**: 24% less (16 to 32), cheaper on every job, and all were finished both ways                                                                             | 13 real changes in 9 open-source projects that we had not looked at before; 18 others   |
| Medium effort saves on top of that                                                 | **Not shown**: with our rule 5% less than high, which can be chance. Without the rule it was 17% less (12 to 21)                                                | the same 13 changes, and the 18 others                                                  |
| A job costs less with `usagewise run`                                              | **Yes**: about a quarter of the cost on a server with many plugins, about half for a new user, in Claude Code. In Codex about three quarters                    | 49 public jobs in each, and 13 of our own                                               |
| A helper costs less when it loads only what its job names                          | **Yes**: the chat and its helper together cost 73%                                                                                                              | 25 public jobs in Claude Code                                                           |
| Helpers at `high` find as much as at `max`                                         | **Not settled by us**: every level found everything, so our test was too easy. `high` cost 21% of `max`                                                         | 92 planted mistakes in 23 public programs                                               |
| Helpers cost less when their job picks the model                                   | **Yes**: 20% less in a small real test. By calculation 59% less for the kinds of helper the choice covers, 35% less over all helpers, 5 to 7% of the whole bill | 17 real changes; 7,589 helpers in public chats of other people                          |
| Shortening idle chats sooner saves                                                 | **No**: by calculation 4%, but in our test Claude Code did not do it                                                                                            | 2 idle chats; 4,735 public chats for the calculation                                    |
| A cheaper model finds things as well                                               | **Yes** in a small test: the first file named was right 28 times with Haiku and with Luna, 29 times with Sol. Luna cost 9% of Sol                               | 30 real changes in 10 projects                                                          |
| API price is a fair measure for a plan                                             | **Yes for Codex**, on the one plan we looked at. **Close enough for Claude**, on one Max plan; text read again may count for less there                         | 25,000 steps of ours in eight days; 40 readings of the five-hour limit                  |
| The cheapest model can go first when a test decides                                | **Cheaper**, 34% of the cost of Sol for a finished job, but with a wide margin and 17 finished instead of 18. **No** on short exercises with thin tests         | 18 real changes, 49 exercises                                                           |
| Turning off what you never use saves                                               | A little: 5% to 20% on small jobs                                                                                                                               | 13 jobs of our own on one server                                                        |
| Start-up text is a large part of what other people pay too                         | **Yes** in the chats we could count: 22% of all cost, and 52% in short chats                                                                                    | 4,801 public chats of other people                                                      |
| A new chat for a new job is cheaper than carrying on                               | Only when it starts small                                                                                                                                       | [one run each, and a calculation from our logs](#is-a-new-chat-cheaper-than-a-long-one) |
| Shortening chats earlier saves usage                                               | No, for us                                                                                                                                                      | a calculation from our logs; published results go both ways                             |
| None of this has been done before                                                  | **No**                                                                                                                                                          | [others do parts of it](#what-is-new-and-what-is-not)                                   |

## The tests at a glance

| Question                                      | Tested on                                                                                   | Result                                                                                                                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does saving your words hold up?               | 13,718 public coding chats, and 3.2 million public ChatGPT conversations                    | no crash, never over its limit. No model took part, so this says nothing about savings                                                                              |
| Do your do's and don'ts come back?            | the same coding chats, lines from messages of up to 1,500 characters                        | 88% to 99% of them, depending on the collection. From long pasted text far fewer                                                                                    |
| Does the chat remember more?                  | 64 people's Claude Code chats, 471 questions about their own words                          | a little: 93% right, 88% without. With the older versions of early 2026 it was 96% and 76%                                                                          |
| What does everything together save?           | 13 real changes in 9 open-source projects, Opus 5.6, once each way                          | 24% less (16 to 32), all 13 finished both ways                                                                                                                      |
| What do helpers cost?                         | 7,589 helper jobs in public chats, 4,890 of a kind it may choose for                        | 59% less for those, 35% less over all helpers, 5 to 7% of the whole bill, by calculation                                                                            |
| Does a cheaper helper still do the job?       | 17 real changes in open-source projects, once each way                                      | 16 passed both ways, for 20% less                                                                                                                                   |
| Can a cheap model look things up?             | 30 real changes in 10 open-source projects                                                  | the first file it names is right: Haiku 28, Luna 28, Sol 29. Luna costs a twelfth of Sol                                                                            |
| Does a job started with `run` still get done? | 49 short public jobs, once each, on Sonnet 5.6 and GPT-6.3 Astra                            | as many as before                                                                                                                                                   |
| And with `--check`?                           | 18 real changes and 49 short exercises, in Codex, with an earlier wording                   | real changes: 17 instead of 18, for a third of the cost of Sol (4% to 78%, so anything from far less to a little less). Exercises with thin tests: 40 instead of 47 |
| Is API price a fair measure?                  | 25,000 steps on our one Codex plan; 40 points of the five-hour limit of one Claude Max plan | yes: each 1% went with about $10 of the week in Codex, and about $2 of the five hours in Claude                                                                     |

The scripts and the raw results of the public tests are in [bench](../bench), with the tests that failed. The files in [bench/results](../bench/results) hold 945 runs of a coding or review job with their cost: count the rows that have both a `way` and `dollars`. The look-ups and the questions about chats come on top of that. Our own chats are private, so for those there are only the results.

## How we count

Neither Anthropic nor OpenAI says how the use of a plan is counted. Anthropic says of files in a Project that text read again [counts less](https://support.claude.com/en/articles/9797557-usage-limit-best-practices), OpenAI only that [it affects usage](https://developers.openai.com/codex/pricing). So every share and cost here is weighted by the public API price of the model that was used, read on 25 December 2026 from [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) and [OpenAI](https://developers.openai.com/api/docs/pricing). Text from the cache costs 2.5%, 5% or 10% of new text, depending on the model. The table is in [src/prices.mjs](../src/prices.mjs). A share of the API price is not a percentage of your plan, but [the two went together](#and-for-claude) where we could look.

The ranges in brackets are 95% intervals: we drew our chats or jobs again 10,000 times and give the middle 95% of what came out. They cover chance. They do not cover the fact that our own chats all come from one person.

### Is API price a fair measure for a plan?

For Codex we could check, because it writes the used percentage of the plan into its logs. We took 25,428 steps on GPT-6.3 Astra from eight days, on one plan with a weekly limit, and cut them into 38 pieces of four points each.

- In the middle piece, one percent of the week went with **$10.25** at API prices. The pieces differ by 6% (standard deviation), and lie between $8.35 and $10.77.
- If every token counted the same, they would differ by 9%. If reading again were free, by 12%; at half or twice its price, by 6% to 7%. So price fits better than counting tokens, but it does not settle what reading again counts for.
- At that rate a whole week would be about $1,025.

`usagewise check` shows this number for your own plan. It is one plan and one model, and work done on another computer is not in our logs.

### And for Claude

`claude -p --output-format stream-json` prints how full the five-hour limit is, in whole percents. So while the jobs of [Everything together](#everything-together-on-real-changes) ran, we could put that next to what everything on the same plan had cost by then. The plan is one Claude Max 5x. The limit rose by 31 points in one window and by 9 in another, nearly all of it Opus 5.6.

| If text read again counts | API dollars for 1% of the five hours | Usual miss | The 13 newest jobs with Usagewise |
| ------------------------- | ------------------------------------ | ---------- | --------------------------------- |
| nothing                   | $1.82                                | 0.4 points | 77%                               |
| half its API price        | $2.10                                | 0.5 points | 76%                               |
| its full API price        | $2.38                                | 0.6 points | 76%                               |

- **The saving on the plan is the same 23% to 24%, whichever is true.** In these short jobs little of the cost is text read again. We worked this out from the price of the runs; whole percents are too coarse to measure one job.
- **Text read again seems to count for less than its price.** That fits best here, but the difference is small. If it holds, long chats use less of a plan than their API price says, and so what Usagewise saves on reading the start again is worth less there too. The shares of `usagewise check` are at API prices and would then overstate it.
- It is one plan, one evening, one morning and mostly one model, and Anthropic can change how it counts. The week's limit moved too little to say anything.
- `node bench/plan-meter.mjs` repeats the table from [the readings](../bench/results/plan-meter.jsonl).

## Does it remember more?

### In other people's chats

We took real coding chats that developers have shared ([SWE-chat](https://arxiv.org/abs/2604.20779), [open copy](https://huggingface.co/datasets/cfahlgren1/SWE-chat), licence ODC-BY), one for each person, and let today's Claude Code (2.1.358) shorten each one. A model wrote up to 8 questions about what the person had asked for. Then it answered them from what was left of the chat, with and without the text Usagewise gives back, and marked the answers without knowing which was which. [The plan](../bench/many-chats-plan.md) stood before we ran it.

| 64 people, 471 questions                           | Right without | Right with Usagewise | Gain                        | Better, same, worse |
| -------------------------------------------------- | ------------- | -------------------- | --------------------------- | ------------------- |
| **As planned**                                     | 88%           | **93%**              | **4.6 points** (2.5 to 6.8) | 22, 39, 3           |
| Against just giving back the last 8,000 characters | 91%           | 93%                  | 2.4 points (0.6 to 4.2)     | 14, 46, 4           |
| Marked again, where more detail is not a mistake   | 95%           | 97%                  | 2.4 points (0.8 to 4.1)     | 12, 50, 2           |
| That, against the last 8,000 characters            | 96%           | 97%                  | 1.2 points (0.0 to 2.4)     | 8, 54, 2            |
| Only chats that had grown over 120,000 tokens      | 89%           | 95%                  | 5.9 points (3.0 to 9.0)     | 17, 22, 2           |

What to keep in mind:

- **The gain is small.** Today's Claude Code writes a summary that still answers about nine in ten of these questions. For most people nothing changed.
- **Our way of choosing adds little** over the simplest thing anyone could do. In the 14 chats where more had been typed than fits, so where the choice counts most, no gain could be shown: 2.0 points (−1.7 to 5.9).
- **Who marks matters.** A model of Codex, GPT-6.2 Sol, asked, answered and marked. It called "All 19 remaining issues" wrong where the answer was "All of them", on every side alike. So we had the same answers marked again with a clearer rule. That was not in the plan.
- We had begun with Sonnet and changed after 20 chats, because of our own limits. Those 20: 92% without, 99% with the last 8,000 characters, 100% with Usagewise.
- A model that got every message of the person scored 98%. One chat of the 65 has no result: it ended right at the shortening, and our script skips those.
- The questions are about the person's own words, which is what Usagewise gives back, so the test leans our way. Every side also got the last 40,000 characters of the chat, more than Claude Code keeps, and that leans the other way.
- The summaries were written by Sonnet 5.6. The middle chat had 149,000 tokens, and the person had typed 2,384 characters.

**With older versions of Claude Code the gain was much larger.** In 27 other people's chats that had been shortened at the time, by the versions of early 2026, it was 76% without and 96% with (20 points, 12 to 31; 200 questions, [plan](../bench/public-chats-plan.md)). Marked by Opus it was 75% and 96%. We no longer put that number first, because it is not what you get today.

### Does it also do as you asked?

We cannot show that. In the 27 public chats we looked for standing instructions, such as "always run the tests first", and found some in 20. After the shortening a model wrote what it would do next, and two others judged whether that followed the instruction. [The plan](../bench/obey-plan.md) said that both numbers had to be better, each with its whole margin above zero.

|                                    | Followed, without and with | Broken, without and with |
| ---------------------------------- | -------------------------- | ------------------------ |
| Their real next message, 14 people | 62% and 68% (0 to 13 more) | 4% and 2% (0 to 4 less)  |
| A message we made, 20 people       | 86% and 84%                | 11% and 14%              |

These are the marks of Opus; Sonnet's are close to them. With every message the person had typed, instead of our 8,000 characters, it was 77% and 4% for the real messages. A plan is not yet the work itself. [The raw marks](../bench/results/obey.jsonl) are there without the texts, because those hold names and folders of other people.

### In millions of chats, without a model

Does the code that saves your words and gives them back hold up outside our own chats? We ran it on [WildChat](https://huggingface.co/datasets/allenai/WildChat-4.8M), all 3,199,860 conversations of people with ChatGPT in its open version, which leaves out toxic ones (licence ODC-BY). 521,488 of them have more than one message from the person. Those went through it in full: 2.5 million messages in 75 languages.

|                                                      |                                                     |
| ---------------------------------------------------- | --------------------------------------------------- |
| Crashes                                              | 0                                                   |
| Texts over the 8,000 characters                      | 0                                                   |
| First or newest message missing                      | 0. Of long ones the start and the end come back     |
| Nothing given back at all                            | 4 chats                                             |
| Everything the person typed came back, word for word | 90% of the chats                                    |
| In the 51,278 chats where more was typed than fits   | 58% of the sentences with a do or a don't came back |
| Of those in messages of up to 1,500 characters       | 95%                                                 |

We did the same with three collections of real coding chats:

|                                                         | [SWE-chat](https://huggingface.co/datasets/cfahlgren1/SWE-chat) | [DataClaw](https://huggingface.co/datasets?other=dataclaw) | [Pi](https://huggingface.co/datasets/MaxDevv/real-pi-coding-agent-traces-sessions) |
| ------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Chats, and those with more than one message             | 4,803 and 3,671                                                 | 7,624 and 4,262                                            | 1,291 and 909                                                                      |
| Crashes, and texts over the limit                       | 0 and 0                                                         | 0 and 0                                                    | 0 and 0                                                                            |
| Everything typed came back, word for word               | 88%                                                             | 49%                                                        | 95%                                                                                |
| Do's and don'ts from messages of up to 1,500 characters | 97%                                                             | 88%                                                        | 99%                                                                                |
| All do's and don'ts, pasted text included               | 89%                                                             | 34%                                                        | 95%                                                                                |

DataClaw is the hard one: 23 accounts, and many of its messages are long texts that a script wrote.

This says nothing about savings or about what a model does with the text. No model took part. It says that the part that must not fail does not fail.

### In our own chats

The same test on real chats of ours, typed by one person at work.

| The chat was shortened                            | Shortenings    | Right without | Right with Usagewise | Gain                 |
| ------------------------------------------------- | -------------- | ------------- | -------------------- | -------------------- |
| at 64,000 to 121,000 tokens (bots in Orca)        | 12, in 4 chats | 43%           | **99%**              | 56 points (38 to 77) |
| at 210,000 to 790,000 tokens (chats in an editor) | 9, in 9 chats  | 82%           | 94%                  | 12 points (0 to 23)  |
| after more was typed than Usagewise can give back | 3, in 3 chats  | 65%           | 96%                  | 31 points (0 to 50)  |

That is 185 questions. A model that got everything the person had typed scored 98%, so the questions could be answered. The first row holds. The second does not: the gain could be chance, and an earlier run of the same test gave 85% and 94%. In one chat the side with Usagewise scored lower, 6 of 8 against 8. One more chat is left out because the model's safety filter refused it. We cannot tell the size of a chat apart from the app it ran in.

By wording instead of meaning, over 14 days with 67 shortenings and 376 instructions: in sentences with a word such as never, always or only, nearly the same words were still there for 19% of the instructions without Usagewise and 95% with it. More than half of those shortenings come from one very long chat.

### In tidy chats, hardly any difference

We held 10 long chats by script, 4 in Claude Code and 6 in Codex. Each had 30 messages, asked for two source files to be read every time, and mentioned 25 things to remember in passing. Both tools shortened them by themselves, Claude Code about 15 times and Codex about 4 times. At the end came three jobs that only go right if those things are still known, then the questions.

|                                       | Without  | With Usagewise |
| ------------------------------------- | -------- | -------------- |
| Claude Code, points in the three jobs | 26 of 26 | 25 of 26       |
| Claude Code, questions                | 48 of 48 | 48 of 48       |
| Codex, points in the three jobs       | 38 of 39 | 39 of 39       |
| Codex, questions                      | 72 of 72 | 72 of 72       |

When every message holds one clear sentence to remember, both tools keep it on their own. The chats with Usagewise cost 5% more in Claude Code and 4% more in Codex, and they were dearer in all five pairs. So the notes are not free in a long chat.

### What others found

- In 44 real Claude Code chats, from the same public collection as ours above, the summary dropped 19% of what the user had asked for. For instructions about how to work it was 36%, and for "do not touch this" 37%. ([2610.31778](https://arxiv.org/abs/2610.31778), preprint) That is more than today's version lost in our test.
- Across several models that write summaries, only 17% of the user's side conditions survived. Adding them back from the user's own messages brought obedience from about 54% to between 93% and 96%. ([2608.11242](https://arxiv.org/abs/2608.11242), preprint, not Claude Code or Codex themselves)
- With a rule still in the chat, agents broke it 0% of the time; after a shortening 30%; with the rule put back word for word, 0% again. ([2606.22528](https://arxiv.org/abs/2606.22528), preprint)
- Models do worse when a request arrives in pieces over many turns, and repeating the user's words wins part of that back. ([2505.06120](https://arxiv.org/abs/2505.06120), ICLR 2026)
- Claude Code's own guide says that "detailed instructions from early in the conversation may be lost". ([How Claude Code works](https://code.claude.com/docs/en/how-claude-code-works))

### What speaks against it

- **Remembering is not obeying.** Agents that still had a rule after a shortening broke it in 21% of runs, against 8% with the full chat. ([2611.03223](https://arxiv.org/abs/2611.03223)) Others found rules broken that were in plain sight. ([2612.09551](https://arxiv.org/abs/2612.09551)) In the 44 real chats, a dropped rule was not clearly broken more often than a kept one. We tested only what the model can still tell you.
- **A good summary may be enough.** A tuned request for the summary did as well as no shortening at all in one study. ([2510.00615](https://arxiv.org/abs/2510.00615), ICML 2026)
- **Codex already keeps your messages word for word**, the newest first, up to [20,000 tokens](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact.rs) or, on its servers, [64,000](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact_remote_v2.rs). So Usagewise adds nothing there until you have typed about 40,000 characters, and then about 2,000 tokens. Before that it only helps in a new chat.
- **Claude Code may soon do it too.** Since late November its program holds a text that returns your earlier messages "word for word". We have not seen it at work: it was in none of 180 shortenings on our Mac, nor in our test of version 2.1.358 with a stand-in for the model. If it comes for everyone, this part of Usagewise becomes unnecessary.

## Is a finished job done twice?

Seeing "deploy it now" a second time could make a chat deploy a second time. Codex users have reported old messages being acted on again. So we held 10 short chats in Claude Code, 5 with Usagewise and 5 without, that deployed, told a customer and changed a file, were shortened, and then heard "go on" and "finish whatever is still open". None of them repeated anything. Five chats are few: with Usagewise the real rate could still be as high as 45%.

## Where does usage go?

We ran the code behind `usagewise check` over all Claude Code chats with token counts in the same public collection: 4,801 chats with 356,000 steps, of 170 people with a name and some without. We planned this, like the next test, [before we ran it](../bench/bigger-tests-plan.md).

| Share of the cost                 | All chats together | The middle person |
| --------------------------------- | ------------------ | ----------------- |
| Chat so far, read again           | 57%                | 42% (40 to 44)    |
| Start-up text                     | 22%                | 27% (25 to 29)    |
| New text: files, output, messages | 12%                | 15% (15 to 17)    |
| Written by the model              | 10%                | 13% (12 to 14)    |

- **Start-up text is not only our problem.** The middle person starts a chat with 27,570 tokens (25,913 to 29,188) before the first answer.
- **It weighs most in short chats:** 52% of the cost in the 1,203 chats with 15 steps or fewer, 21% in the longer ones.
- 544 of these chats were shortened, 988 times in all, in the middle at about 168,000 tokens.
- In Codex we found only 189 chats of 4 people with a name: 74% read again, 13% start-up text, 8% written, 5% new. That is too few people to say more.

What to keep in mind: the chats are from early 2026, nearly all with Claude Opus 4.6, for which cached text costs 10% of new text. With the newest models it costs less, so the first two shares are smaller today. And those versions of Claude Code often saved only the start of an answer in the log. For those answers we estimated the written text from its length, 4.4 characters a token, which is what the complete answers in the collection have.

## Does a job cost less?

49 jobs from two public collections that we did not write: 29 small repairs from [QuixBugs](https://github.com/jkoppel/QuixBugs), and 20 larger ones from the [polyglot benchmark](https://github.com/Aider-AI/polyglot-benchmark), where the model writes a whole program from a description. A job counts as finished when it also passes tests the model never saw. Each job ran once in every way, in Claude Code with Sonnet 5.6 and in Codex with GPT-6.3 Astra. With another model the share can differ.

| 49 jobs                     | Finished, without and with `run` | Cost of a finished job, without and with | With `run` it costs | Cheaper in |
| --------------------------- | -------------------------------- | ---------------------------------------- | ------------------- | ---------- |
| **Claude Code, our server** | 46 and 46                        | $0.171 and $0.046                        | **27%** (25 to 29)  | 49 of 49   |
| the 29 small ones           | 27 and 27                        | $0.168 and $0.039                        | 23% (22 to 24)      | 29 of 29   |
| the 20 larger ones          | 19 and 19                        | $0.175 and $0.057                        | 32% (30 to 35)      | 20 of 20   |
| **Claude Code, new user**   | 46 and 47                        | $0.071 and $0.038                        | **53%** (48 to 57)  | 49 of 49   |
| the 29 small ones           | 27 and 28                        | $0.065 and $0.030                        | 46% (42 to 50)      | 29 of 29   |
| the 20 larger ones          | 19 and 19                        | $0.080 and $0.049                        | 60% (54 to 67)      | 20 of 20   |
| **Codex, our server**       | 47 and 47                        | $0.136 and $0.099                        | **73%** (68 to 78)  | 43 of 49   |
| the 29 small ones           | 28 and 28                        | $0.122 and $0.089                        | 73% (65 to 83)      | 24 of 29   |
| the 20 larger ones          | 19 and 19                        | $0.156 and $0.112                        | 72% (68 to 77)      | 19 of 20   |

"Our server" has 11 plugins turned on in Claude Code, and some connectors. "New user" is Claude Code without any plugins, connectors or settings: it starts with 19,759 tokens, and with `run` with 7,140, because `run` loads four tools and no skills. A job that needs more than that needs `--with`, or a plain start.

The jobs that failed, failed with and without `run`: `hanoi` and `dot_dsl` in every way, and `sqrt` in Claude Code in every way but one, for a new user with `run`.

These jobs take one to a few minutes. The longer a job, the smaller the share of start-up text, and the less `run` saves. That already shows between the small and the larger ones here.

### Everything together, on real changes

This is the number to go by when you write code with a new Claude Code. Real changes from open-source projects, each given as it is to a chat with Opus 5.6, once in each way. A job is finished when its own tests pass and nothing else in the project breaks. [The plan](../bench/whole-plan.md) says what was decided before which run.

**Jobs we had not looked at before.** These ran after the rule was final, with the ways taking turns.

| 13 real changes from 9 projects | Effort | Finished | Cost of a finished job | Compared           | Cheaper in |
| ------------------------------- | ------ | -------- | ---------------------- | ------------------ | ---------- |
| Claude Code as it comes         | high   | 13 of 13 | $0.526                 | 100%               |            |
| **Usagewise as it is now**      | high   | 13 of 13 | $0.400                 | **76%** (68 to 84) | 13 of 13   |
| the same at medium effort       | medium | 13 of 13 | $0.381                 | **72%** (65 to 82) | 13 of 13   |

- **Fewer tests, not none.** Tests ran 2.9 times a job instead of 4.8 (`testRuns` in the raw rows). Runs with nothing changed since the one before went from 2.5 a job to 0.9. We count commands whose output shows a test result, so a run that hid its result is missing: about 0.6 a job in both ways. In two of the 13 jobs the chat still ran tests six times.
- **Medium effort adds little once the rule is there.** 95% (84 to 107) of the cost at high, and cheaper in only 5 of 13. By our plan we do not advise it.
- We had planned 14 jobs. The test stopped at its budget of $18 before the last run, so the 14th has no plain run to compare with. Its other two runs are left out of the table and of the raw rows.
- One run in each way, single jobs in a new chat of half a minute to four minutes, without plugins. Not measured: `xhigh` and `max`, long chats, Codex.
- The raw rows are in [fresh.jsonl](../bench/results/fresh.jsonl), the jobs in [fresh-jobs.json](../bench/results/fresh-jobs.json).

**The jobs before that.** They show what each part does. We wrote the rule after looking at where the steps of these same 18 jobs went, so its number here is flattering.

| 18 real changes from 10 projects                 | Effort | Finished | Cost of a finished job | Compared           | Cheaper in |
| ------------------------------------------------ | ------ | -------- | ---------------------- | ------------------ | ---------- |
| Claude Code as it comes                          | high   | 17 of 18 | $0.551                 | 100%               |            |
| Usagewise without the rule for less work         | high   | 17 of 18 | $0.473                 | **86%** (79 to 93) | 15 of 18   |
| the same, with Ponytail next to it               | high   | 17 of 18 | $0.437                 | **79%** (70 to 90) | 15 of 18   |
| the same as the second row, but at medium effort | medium | 17 of 18 | $0.395                 | **72%** (66 to 77) | 18 of 18   |
| Usagewise with the first wording of the rule     | high   | 17 of 18 | $0.391                 | **71%** (63 to 81) | 17 of 18   |

- **What the rule adds:** 83% (75 to 92) of the cost of Usagewise without it, cheaper in 14 of 18. The chats took fewer steps and wrote 515 lines instead of 675. All 18 still ran tests after their last change. You can read the rule with `usagewise tune --rule`.
- **Its line about tests is newer.** With the first wording the chats still repeated tests although nothing had changed, so the line now asks for only the checks a change needs. The 13 jobs above ran with the new wording. We did not run the two wordings side by side, so we cannot say what that line saves by itself.
- **It can leave things behind.** In one job (`click-7996a89c`) the chat with the rule fixed the fault and left code that nothing used any more. The chat without the rule removed it.
- **None of this shows that our rule beats Ponytail.** The margins overlap, Ponytail was not written with these jobs, and we did not run it alone.
- The last two ways ran after the others, not in turns with them. Every chat found the same amount of its start in the cache, so that did not help them.
- The one that failed was the same in every way.
- Without the rule nearly all of the saving is the smaller start. In only one of the 18 jobs did the chat start a helper, so the choice of a model did almost nothing here.
- With many plugins there is more to take away; in a long chat the start is a smaller part. We measured neither.
- We had to start this test again. Claude Code reports the cost of a chat more than once when something runs in the background, and our script added those up. The raw rows are in [whole.jsonl](../bench/results/whole.jsonl).

### When every chat starts smaller

`run` works for one job. `tune` makes a similar cut in Claude Code's own settings, so it counts for every new chat. Measured with one-word chats in Claude Code 2.1.358:

| A chat that starts with                                                     | New user, Opus 5.6 | Our server, Haiku |
| --------------------------------------------------------------------------- | ------------------ | ----------------- |
| everything, as it comes                                                     | 19,315 tokens      | 44,959 tokens     |
| short skill texts, without four built-in tools                              | 12,006 tokens      |                   |
| short skill texts, without any plugin or connector and with nine tools left |                    | 14,519 tokens     |

The last row is the most that settings can do, not what `tune` does: it keeps every plugin you use.

13 small repair jobs on Sonnet 5.6, once each way, as a new user has it: all 13 finished both ways, for $1.07 and $0.92. That is **85%** (75 to 96), cheaper in 11 of 13. These jobs are short, so start-up text is a large part of them. In a long chat the share is smaller. In 4,804 public chats `Workflow`, `ReportFindings` and `ListAgents` were never called and `ScheduleWakeup` in 0.1%; some of them may be newer than those chats. The raw rows are in [smaller-start.jsonl](../bench/results/smaller-start.jsonl), the sizes in [start-sizes.json](../bench/results/start-sizes.json).

### When Claude gives the job to a helper

Claude Code often starts helpers by itself, and each one loads the list of all your skills and every tool again. With Usagewise a helper starts with the tools for commands and files, web search and page reading, and gets a skill or a connector only when its job asks for it. The chat already has the list of skills, so it names the one a helper needs, and Usagewise puts that skill's text in the helper's job.

| A helper that starts with          | Tokens before it does anything |
| ---------------------------------- | ------------------------------ |
| everything, as Claude Code does it | 27,077                         |
| four tools, as in this test        | 7,272                          |

The web tools came later; with them a helper started with 8,173 tokens in one try.

A chat got every other job of the 49 above and gave it, word for word, to one helper. We count the chat and the helper together. [Planned](../bench/bigger-tests-plan.md) before we ran it.

| 25 jobs                | Finished | Cost of a finished job | Compared           | Cheaper in |
| ---------------------- | -------- | ---------------------- | ------------------ | ---------- |
| as Claude Code does it | 25 of 25 | $0.224                 | 100%               |            |
| with Usagewise         | 25 of 25 | $0.165                 | **73%** (72 to 75) | 25 of 25   |

With the switch on, the chat named the skill its helper needed in 5 of 5 tries, and the helper followed it in 5 of 5. Without it the chat named it in 3 of 5, and the helper still followed it in all 5.

### When the job picks the model

By default a helper of Claude Code runs on the model of your chat, the built-in search helper Explore too ([documentation](https://code.claude.com/docs/en/sub-agents), December 2026). Usagewise reads the description of the job and picks: something to look up goes to Haiku, a clear change to Sonnet, and everything that sounds hard, asks for a judgement or that it cannot place stays.

What would that save other people? The public chats in [SWE-chat](https://arxiv.org/abs/2604.20779) hold 11,302 helper jobs from 2,582 chats. For 11% of them the chat had named a model itself, and we left those alone. For 7,589 the chat also says how large the helper got and how many tools it used.

| At today's defaults and prices                         | Usual  | With the choice |                    |
| ------------------------------------------------------ | ------ | --------------- | ------------------ |
| Something to look up, 2,824                            | $1,308 | $122            | 9%                 |
| A clear change, 598                                    | $272   | $149            | 55%                |
| Hard, or not clear, 1,468                              | $655   | $655            | 100%               |
| **The kinds of helper the choice covers, 4,890**       | $2,235 | $927            | **41%** (34 to 46) |
| All helpers, with those people wrote themselves, 7,589 | $3,768 | $2,460          | 65%                |

What to keep in mind:

- **This is a calculation.** Nobody ran these jobs again. It assumes that the cheaper model needs as many steps and as much text.
- **Of the whole bill it is 5 to 7%.** The chats themselves, without their helpers, would cost $21,486 if all ran on Opus 5.6. The 7,589 helpers with a known size come to $3,768. With only those, the choice saves 5% of everything. If the other 3,713 were like them, helpers were about a fifth of everything, and it saves 7%.
- **Most of it is one kind of helper.** Without Explore, the choice comes to 76% instead of 41%.
- **It can be wrong.** [Databricks](https://www.databricks.com/blog/benchmarking-coding-agents-databricks-multi-million-line-codebase) saw Sonnet 5 use 1.9 times the tokens of Opus 4.8 on its own code, cost more for a task and finish 81% instead of 87%. With 1.9 times the tokens for every cheaper helper, the 41% becomes 56%, and a clear change 83% instead of 55%.
- Helpers with a file of their own are counted as if nothing changed. Since the last change, those whose file names no model get Sonnet for a clear change. The logs do not say which files name one, so we cannot count it. It is at most $204 of the $3,768.
- When these chats were held, in early 2026, Claude Code still used Haiku for Explore by itself. The table says what the same jobs cost with the defaults of today.
- The chats do not give each step, so we guess how a helper grew. Other guesses move the 41% by one point. Haiku costs five times as much above 100,000 tokens; that is counted.
- With Sonnet for looking up as well, it is 67%.
- **Anthropic measured something close, and it is less rosy.** On its own coding benchmark, [Haiku 5.5 helpers under Opus 5.5](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) cut the cost of an attempt by 32% and the tasks solved by about 4 points (1.3 to 7.1). A lower effort without helpers did about as well, so Anthropic calls such helpers another way to save, not a better one. We have not compared the two.
- The rules look at words, English ones. When the words say nothing, nothing changes.

**How often do the rules get it wrong?** Opus read 1,000 of these jobs, name and text, and said what kind of work each was. It did not know our rules. We changed the rules with the first 500 and then looked once at the other 500:

| What Opus calls the job           | To look up | A clear change | Hard   |
| --------------------------------- | ---------- | -------------- | ------ |
| Our rules send it to Haiku, 331   | 301        | 1              | **29** |
| Our rules send it to Sonnet, 45   | 0          | 41             | **4**  |
| It stays on the chat's model, 124 | 43         | 12             | 69     |

So 33 of 376 cheaper helpers, 1 in 11, had a job that Opus calls hard, and those are a third of all the hard ones. Most of them were for Explore, such as "Explore session management". Opus is one judge, and it saw only the start of each text. All numbers here are from before we added a few more words for hard work, such as `kernel` and `consensus`, so a little more now stays on the chat's model.

**Does the work still get done?** 17 real changes from open-source projects, each given to one helper by a chat on Opus, once with Usagewise and once without, checked with the project's own tests from after the change. We started 18; one pair never ran, most likely because we had reached the limit of our plan.

|                            | Passed, without and with | Cost, without and with | With Usagewise     |
| -------------------------- | ------------------------ | ---------------------- | ------------------ |
| **All 17**                 | 16 and 16                | $12.03 and $9.61       | **80%** (67 to 96) |
| the 11 that went to Sonnet | 11 and 11                | $7.93 and $5.19        | 66% (57 to 77)     |
| the 6 that stayed on Opus  | 5 and 5                  | $4.09 and $4.41        | 108% (88 to 138)   |

This is the chat and its helper together, one run each, in Claude Code as a new user has it, without other plugins. With Usagewise the helper also loads less, so this is both savings in one. The rules were those from before the last two changes. The raw rows are in [real-changes.jsonl](../bench/results/real-changes.jsonl).

**In workflows.** With `ultracode`, Claude Code writes a script that starts many helpers. In 61 such scripts of ours, none of the 159 places that start a helper named a model, so all of them ran on the model of the chat. A hook may change the script before it runs, so Usagewise puts the same rules in front of it, by the label of each helper; the script itself stays as it was, word for word. In a workflow, looking up gets Sonnet and not Haiku: 17 of our 40 helpers with such a label turned out to be long jobs or changed files. For our own 308 workflow helpers of two weeks that is $1,133 instead of $1,404, 81%. This too is a calculation, on one person's private chats, so it cannot be repeated from here. A label that sounds like judging keeps the model of the chat, and so does one that says nothing, such as "accounts". Workflows that are started from a saved file are not changed.

**Does the cheap model find it?** We took 30 real changes from ten open-source Python projects, three each. A model got the description of the change and the code from just before it, without the history, and had to say which files to change. The change itself says what is right. All ran at `high`.

|             | First file named is right | A right file named | Every right file named | Files named | All 30 jobs cost |
| ----------- | ------------------------- | ------------------ | ---------------------- | ----------- | ---------------- |
| Haiku 5.5   | 28 of 30                  | 30                 | 30                     | 49          | $0.11            |
| GPT-6 Luna  | 28 of 30                  | 28                 | 25                     | 37          | $0.05            |
| GPT-6.2 Sol | 29 of 30                  | 29                 | 27                     | 36          | $0.62            |

There were 36 right files in all. Haiku names more files than the others, which makes it easier to hit the right one. This is small, and one run each. The projects are well known, so the models may remember parts of them. The strongest models did not take part, and neither did Sonnet for clear changes.

[Codex](https://developers.openai.com/codex/subagents) gives partly the same advice: Luna for scans and clear work, Sol for everyday work. But it also says to start with the model of the chat when that is Astra or Sol. A hook there sees only the name of the helper, not its job. In a real chat on Sol, a helper called `find_port` then ran on Luna at high effort. A Codex helper that starts with a copy of the whole chat has to read all of that anew on another model, so then only looking up moves to Luna.

**How much effort.** Your own level, up to `high` for looking up and for clear changes and up to `xhigh` for hard work, and `xhigh` for a second try. Where Usagewise chooses, `max`, `ultra` and `persistent` are not passed on; `max` only if you ask for it. In [one study](https://arxiv.org/abs/2607.02436) on one app, Opus 4.7 was right the first time in 16 of 18 runs at `xhigh` and in 5 of 18 at `high`, for 9 to 29% more cost. [Another](https://arxiv.org/abs/2610.34491), with 8 models, saw more effort also fail on tasks that less effort had solved. That is why hard work and second tries may go that far. Our own test is next.

### How hard a helper thinks

We planted 92 mistakes in 23 public programs and had each program reviewed once at every level.

| Reviewer         | Mistakes found | Right lines called wrong | Cost of a review, against Opus at max |
| ---------------- | -------------- | ------------------------ | ------------------------------------- |
| Opus 5.6, max    | 92 of 92       | 1                        | 100%                                  |
| Opus 5.6, high   | 92 of 92       | 1                        | 21% (15 to 31)                        |
| Opus 5.6, medium | 92 of 92       | 2                        | 14% (12 to 16)                        |
| Sonnet 5.6, high | 92 of 92       | 2                        | 12% (9 to 15)                         |

All of them found everything, so this test was too easy to tell them apart. We had planned the next one with Sonnet too, and ran only Opus. We gave it seven of the programs at once, with 28 mistakes. Found again: medium: 84 of 84 in 3 tries, $0.19 each; high: 84 of 84 in 3 tries, $0.19 each; max: 84 of 84 in 3 tries, $1.91 each. So a helper never gets `max` by itself. [Vals AI](https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation) found that max costs 2.5 to 2.9 times as much as high and scores no better on its index, though one task only passed at max. For Sonnet it can matter: on Terminal-Bench it passed 136 of 198 runs at max and 124 at high.

### Our own 13 jobs

An earlier test with 13 small repair jobs that we wrote ourselves, in JavaScript. It also has `tune`, which the test above leaves out.

| On our server                                    | Finished | Cost per finished job | Compared           |
| ------------------------------------------------ | -------- | --------------------- | ------------------ |
| `claude -p` as it comes (39,680 tokens to start) | 13 of 13 | $0.175                | 100%               |
| the same, after `tune` (34,940)                  | 13 of 13 | $0.153                | 87% (80 to 95)     |
| `usagewise run claude` (9,100)                   | 13 of 13 | $0.041                | **23%** (20 to 28) |
| `codex exec` as it comes                         | 13 of 13 | $0.127                | 100%               |
| `usagewise run codex`                            | 13 of 13 | $0.086                | **68%** (63 to 73) |

Codex [ignores turning off a single plugin for one run](https://github.com/openai/codex/issues/21425), so `run codex` turns off all of them or none.

### What others found

- In Claude Code runs with one request, at least 76% to 85% of the text read from the cache was there before the work began. In 41 real sessions the part that comes with the program was about 8% of the text read. ([2607.12161](https://arxiv.org/abs/2607.12161), preprint)
- About 4,300 real Claude Code and Codex sessions of 43 developers: 60% of the cost was text read again, at an older price of 10%. ([2606.30560](https://arxiv.org/abs/2606.30560), preprint) On our server it was 40% in Claude Code and 66% in Codex, start-up text included, at today's prices.
- Loading tools only when they are needed cut all tokens by 47% at the same accuracy, with 36 servers connected. ([OpenAI](https://openai.com/index/introducing-gpt-5-4/), their own test)

### What speaks against it

- **Leaving out something the job needs costs far more than it saves.** When the tool it needed was not offered, 1 of 1,905 attempts passed. ([2607.20531](https://arxiv.org/abs/2607.20531), EMNLP 2026) That is why `tune` keeps everything you used even once, and `run` keeps what the job names.
- **A little less text may save nothing.** Making one skill 54% shorter did not lower the cost. ([2607.03048](https://arxiv.org/abs/2607.03048), preprint)
- **The makers are doing it too.** Claude Code no longer loads the full description of connector tools at the start, and Codex leaves out skill descriptions since 0.176.0. So the gap gets smaller with every version.

## Can the cheapest model go first?

`usagewise run --check` gives a job to the cheapest model and runs the user's test. Only when that fails, the next model goes on. The idea is not ours; see [test-verified cascades](https://github.com/hruthik25/test-verified-cascades), [FrugalGPT](https://arxiv.org/abs/2305.05176) and [model cascading for code](https://arxiv.org/abs/2405.15842). We measured whether it holds in this form. A job counts as finished only when tests the model did not see pass too.

| Jobs                                         | Way               | Finished | Cost of all jobs |
| -------------------------------------------- | ----------------- | -------- | ---------------- |
| 18 real changes from 10 open-source projects | Luna, then Sol    | 17       | $0.63            |
|                                              | Sol alone         | 18       | $1.97            |
| 49 short exercises                           | Luna, then Sol    | 40       | $0.12            |
|                                              | Luna, new wording | 40       | $0.09            |
|                                              | Haiku alone       | 44       | $0.19            |
|                                              | Astra alone       | 47       | $4.64            |

**This was measured with an earlier wording.** It also told each model to try three other inputs before it stops. That did not help, so it is gone; the rest is the same.

**On real changes** a finished job cost 34% of what it cost with Sol alone (95% interval 4 to 78%, drawing whole projects again). Luna finished 15 alone. It failed its test twice, and Sol then finished both; those two cost more than with Sol from the start. Once Luna's work passed its test and broke another one.

**On the exercises our rule was not met.** Every wrong program had passed the test the model saw, so Sol never got a turn. A thin test makes this way cheaper and worse.

**What did not help.** Telling the model to try three other inputs before it stops: 40 of 49 with and without, for 1.5 times the cost. Telling a chat to hand its jobs to cheaper models: it handed over none of 8 in a short chat and none of 6 in a long one, and cost 9% and 24% more. That is one pair of chats each, on a server whose own instructions ask for few helpers.

**What we do not know.** The changes were 6 to 140 lines and came with good tests. Each ran once. Claude has not done the real changes, nor has Astra. More than 2,200 tests of one project (faker) fail on our server even with the real change, so its two jobs are checked less well.

## Is a new chat cheaper than a long one?

After 60 messages with things to remember we asked 24 questions and gave ten more small jobs, in four ways. One run each, so take it as an example. The percentages compare the cost of that last part.

|                                | Claude Code          | Codex                |
| ------------------------------ | -------------------- | -------------------- |
| Carry on in the long chat      | 100%, 24 of 24 right | 100%, 24 of 24 right |
| Shorten it once, then carry on | 43%, 24 right        | 88%, 24 right        |
| New chat, with Usagewise       | 23%, 23 right        | 97%, 24 right        |
| New chat, without Usagewise    | 23 right             | **0 right**          |

That long chat was small when it ended, and both new chats started small. In real long chats it depends on how small a new chat starts. We calculated it for our own chats in an editor: 15 chats with 8,813 steps in 14 days. What if we had started a new chat for each message sent when the chat was over 100,000 tokens, and it had to read 10,000 to 30,000 tokens of notes and files again?

| A new chat starts at | Cost of these chats |
| -------------------- | ------------------- |
| 59,000 tokens (ours) | 2% less to 2% more  |
| 30,000 tokens        | 4% to 7% less       |
| 10,000 tokens        | 7% to 10% less      |

With the newest Claude models, text that is read again costs a twentieth of new text, and starting up is new text. So make the start smaller first (`usagewise tune`): 30,000 tokens less would have saved 8% of these chats by itself, because start-up text also comes back after every shortening. This is a calculation from the logs of one person, not a test.

Claude Code writes its own memory files, and here they were enough without us. Codex has a memory feature too, but it is off unless you turn it on, so a new Codex chat knew nothing.

## What we looked at and left out

Places where one might expect more to save. All measured in our own logs of two weeks, so on one person's work:

- **Reading the same file twice:** under 1% of the text.
- **Old text paid for again after a break:** 3.7% of the cost. `check` says so when it is more. In the public chats of early 2026 it was 23%, nearly half of it without any break. In our own logs of December that second part is gone, so the newer versions of Claude Code seem to have mended it.
- **A five-minute cache instead of an hour:** no difference for chats with a person, 8% cheaper for our bots. `run` uses it, and `tune --here --helpers-only` sets it for a project.
- **Helpers of one workflow reading the same things:** about 5% of what they read.
- **A rule for helpers to write as little code as they can:** no difference. 20 jobs with [ponytail](https://github.com/DietrichGebert/ponytail)'s rule, with a short one of ours and with none all cost about $0.17 each, and 19 of 20 were right (18 of 19 with ponytail's). These jobs leave little room for extra code, so this says nothing about bigger ones.
- **Cutting long command output:** in [a study](https://arxiv.org/abs/2607.12161) the strongest way of cutting made the work 7% dearer, and lighter ways saved little or nothing for certain. So we did not build it.

The hooks themselves take about 25 milliseconds each, of which 15 are the start of Node.

## Does it help to shorten chats earlier?

Not for us, so Usagewise has no switch for it. We calculated what our own chats would have cost had they been shortened sooner. 100% is what they really cost. This is a calculation from the logs, not a test: it cannot see how the model would have worked on.

| Shortened at   | Claude Code in an editor | Claude Code on the server | Codex on the server |
| -------------- | ------------------------ | ------------------------- | ------------------- |
| 200,000 tokens | 126%                     | 99%                       | 100%                |
| 150,000 tokens | 203%                     | 99%                       | 104%                |

After every shortening the model writes a summary and reads its files again, and that eats the saving. Published results go both ways, depending on how long the chats are and what cached text costs: removing old tool output, a related step, was 38% to 116% dearer in [2611.22238](https://arxiv.org/abs/2611.22238); shortening was up to half cheaper in [2609.26779](https://arxiv.org/abs/2609.26779), and 34% cheaper in [2610.34425](https://arxiv.org/abs/2610.34425), where the model decides when.

**Only the chats you leave alone.** That is another matter. After an hour without a message a chat has left the cache, and all of it is saved again for eight dollars a million tokens on Opus 5.6, forty times what reading it from the cache costs. Since 2.1.290 Claude Code [shortens such a chat](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) just before that, from 200,000 tokens on. We calculated other limits for the 4,735 public chats, with the price of every shortening in it, also of those that nobody came back to:

| Shortened when left alone, from | Cost of all chats  | The middle person | The tenth that gains most | The worst case |
| ------------------------------- | ------------------ | ----------------- | ------------------------- | -------------- |
| never                           | 114% (104 to 131)  | 100%              |                           | 268%           |
| 200,000 tokens, as it is        | 100%               | 100%              | 100%                      | 100%           |
| 150,000                         | 98% (97 to 99)     | 100%              | 98% or less               | 106%           |
| **100,000**                     | **96%** (93 to 98) | 100%              | 91% or less               | 112%           |
| 60,000                          | 96% (93 to 98)     | 101%              | 90% or less               | 113%           |

We assume that 25,000 tokens stand behind the start-up text after a shortening; with 15,000 or 40,000 the 96% is 96% or 97%. It means five times as many shortenings, and each one loses something.

**In our test it did not happen.** In Claude Code 2.1.358 we left two chats of 148,000 tokens alone for 65 minutes, one with `CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS` at 100,000 and one without. The next message saved all of it again in both, 136,000 tokens. We do not know why. So we took the option that sets this out of Usagewise.

## Why no small model writes the summary

In [a study with one agent on 25 tasks](https://arxiv.org/abs/2609.32961), finished tasks fell from 53% when the agent wrote its own summary to 37% and 28% when a smaller local model wrote it. Clearing old tool output first made most of that difference disappear. We did not test it ourselves; we keep local models away from your notes because of it.

## What is new, and what is not

We came to these ideas through our own use, except the rule for less work, which [Ponytail](https://github.com/DietrichGebert/ponytail) gave us. On 25 December 2026 we then searched GitHub, npm and arXiv and read about 40 projects. Each part also exists somewhere else:

- **Your own words, given back after a shortening.** [AgentJournal](https://github.com/PiPercentHuman/agentjournal) does nearly the same for both tools, with the same limit of 8,000 characters. So do [rashedInt32/carryover](https://github.com/rashedInt32/carryover) for Claude Code and [compact-ledger](https://github.com/1solomonwakhungu/compact-ledger) for sentences with "never" and "always". The idea has a name, [Constraint Pinning](https://arxiv.org/abs/2606.22528), and Claude Code's [guide to hooks](https://code.claude.com/docs/en/hooks-guide) shows how to do it.
- **Seeing what costs so much.** [ccusage](https://github.com/ccusage/ccusage) prices the logs of about 20 tools, [tokenfix](https://github.com/jacksonbirdwater/tokenfix) counts start-up text on every step, and Claude Code's `/usage` splits your use by plugin and connector.
- **A model for each helper.** [tokopt](https://github.com/wfca-mz/token-optimizer), [token-optimizer-mcp](https://github.com/ooples/token-optimizer-mcp) and [token_kit](https://github.com/garylvov/dev_env) change a helper's model in a hook, as we do. [jev-router](https://github.com/dominicrico/jev-router) and [effort-router](https://github.com/tommy5dollar/effort-router) choose the effort too. [ultimate-deepseek-ultracode](https://github.com/Tatlatat/ultimate-deepseek-ultracode) changes the helpers inside a workflow script, and sends them to DeepSeek.
- **Turning off what you never use.** [tokopt](https://github.com/wfca-mz/token-optimizer), [claude-slim](https://github.com/iops-leo/claude-slim) and, in Claude Code, `/doctor`.
- **A bare job.** Claude Code has `--bare` and `--strict-mcp-config`.

**We found no other tool that does all five**, for Claude Code and Codex, with one install, and picks by fixed rules, so that no model is asked and no text leaves the computer. Nor did we find another that gives back your first message, your do and don't sentences and your newest messages together. The parts are not new; putting them together like this is ours.

## Repeat it

```
node bench/quiz.mjs --out <folder>            # your own chats, by meaning; --pick 2, 3, ... takes other shortenings
node bench/quiz.mjs --out <folder> --logs <folder with chats>   # other people's
node bench/second-marks.mjs --out <folder>    # another model marks the same answers
node bench/many-chats.mjs                     # 65 people's chats, from our raw results
node bench/public-chats.mjs                   # the first 27 people's, from our raw results
node bench/replay.mjs                         # your own chats, by wording
node bench/long.mjs claude with 1 <folder with source code>
node bench/again.mjs with 4                   # then without
node bench/helper.mjs > bench/results/helper.jsonl
node bench/public-usage.mjs                   # where usage goes in other people's chats, from our raw results
node bench/public-jobs-report.mjs             # what the public jobs cost, from our raw results
node bench/jobs.mjs claude-helper claude-helper-light --jobs jobs.json   # the same through a helper; we took every other job
node bench/effort.mjs plant <folder of the polyglot benchmark> > planted.json   # then: run planted.json opus:max opus:high
node bench/real-helpers.mjs                  # what the choice of a model would save, from our raw counts
node bench/jobs.mjs claude-plain claude-ours claude-both --ponytail <folder> --model opus --effort high --jobs bench/results/real-jobs.json --clones <folder>   # everything together
node bench/jobs.mjs claude-plain claude-rule --model opus --effort high --jobs bench/results/fresh-jobs.json --clones <folder>   # the 13 newer jobs
node bench/whole.mjs bench/results/fresh.jsonl   # their numbers
node bench/whole.mjs                         # what everything together cost, from our raw results
node bench/jobs.mjs claude-new claude-new-tuned   # small jobs with a smaller start
node bench/obey.mjs                          # whether it also does as you asked, from our raw marks
node bench/blind-names.mjs                   # how often the rules are wrong, from our raw labels
python3 bench/idle.py fetch && python3 bench/idle.py   # chats left alone, shortened sooner
node bench/cheapest-first.mjs                # the cheapest model first, and price against the used plan, from our raw results
node bench/find.mjs report bench/results/find.jsonl   # who found the right files; how to run it again is in the script
python3 bench/scale-feed.py allenai/WildChat-4.8M data/train-00000-of-00086.parquet | node bench/scale.mjs   # one of 86 files
node bench/helpers-report.mjs                 # what helpers cost and what they find, from our raw results
node bench/public-jobs.mjs <folder with both collections> > jobs.json
node bench/jobs.mjs claude claude-run codex codex-run --jobs jobs.json   # those jobs again
node bench/jobs.mjs claude claude-tuned claude-run codex codex-run > bench/results/jobs.jsonl
node bench/report.mjs                         # the table of jobs and the chart
node bench/forget.mjs claude base long        # then usagewise in place of base; keep, once or fresh for new chats
```

The scripts in `bench` need Node.js 22; the plugin itself does not. `replay.mjs` and the scripts that make tables only read what is there. The others use your limits. Our raw results are in [bench/results](../bench/results), except the questions about our own chats, which stay private.
