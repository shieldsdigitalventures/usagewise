# Plan for the test on other people's chats

Written and committed before any model was asked. The results are in [results/public-chats.jsonl](results/public-chats.jsonl).

**Question.** After Claude Code shortened a chat, can a model still answer questions about what the person had asked for, and does it answer more of them when Usagewise's text is added?

**Chats.** [SWE-chat](https://arxiv.org/abs/2604.20779): real coding chats that developers shared, licence ODC-BY. We use the open copy [cfahlgren1/SWE-chat](https://huggingface.co/datasets/cfahlgren1/SWE-chat), an earlier snapshot. We take every Claude Code chat with at least 5 prompts (500), and keep those that were shortened at least once (119, from 30 people). As in our own test, at least 5 messages must have been typed before the shortening, and someone must have carried on after it. That leaves 77 chats from 27 people.

**Which shortening.** One for each chat, picked by a hash of the chat's public name.

**Main result.** One chat for each person: the first in the order of that same hash, 27 chats. For each chat, the share of questions answered right with Usagewise's text minus the share without it. We report the mean over people with a 95% interval (bootstrap over people, 10,000 draws), and in how many chats it was better, the same or worse.

**Second result.** All 77 chats, with the interval drawn over people, since one person shared 31 of them. _(Wrong, see below.)_

**When the claim holds.** Only if the whole 95% interval of the main result is above zero. We publish the result either way.

**How a chat is tested.** `bench/quiz.mjs`, unchanged from the test on our own chats. One Sonnet writes up to 8 questions from the person's messages alone. Questions whose quote is not in those messages are thrown away. Another Sonnet answers them from what was left of the chat, with and without Usagewise's text, and from all messages as a check on the questions. A third marks the answers without knowing which is which.

**A check on the marks.** Opus marks all answers again, also without knowing which is which. We report how often the two agree, and the main result by Opus's marks too.

**What it cannot show.** The chats are from early 2026 and older versions of Claude Code, which may shorten differently from today's. The people chose to share their chats. Most of them typed little, so nearly all of it fits in the 8,000 characters that Usagewise gives back. And it tests what the model can still _know_, not whether it does as it was told.

## Corrections, made after the run

- **31 of the 77 chats do not come from one person: they have no name.** They come from 7 projects. The plan counted the empty name as a person, so its main result has 26 people with a name and one chat without. We kept that result as planned. Next to it we give it without that chat, and for all 77 chats we draw over the 26 people and the 7 projects. All of them say the same.
- **A trial before the run.** We ran one of the 77 chats once with an older Sonnet, after this plan was written, to see whether the test works. That run is not counted. The chat was tested again with the others.
- **One chat was asked twice.** The first time the model left questions without an answer, so nothing was saved. The second time worked.
