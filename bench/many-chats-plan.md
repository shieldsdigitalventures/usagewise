# Plan: the memory test with everyone in the collection

Written before any model was asked. It follows [the first test](public-chats-plan.md), which had 27 people, because it could only use chats that had been shortened back then, by old versions of Claude Code.

**What is new.** Today's Claude Code opens a chat somebody shared and shortens it itself, with `claude -p --resume … /compact`. So every long enough chat can be tested, and the shortening is the one people get now.

**Chats.** [SWE-chat](https://arxiv.org/abs/2604.20779), the [open copy](https://huggingface.co/datasets/cfahlgren1/SWE-chat): 4,806 Claude Code chats. [public-scan.mjs](public-scan.mjs) reads all of them. A chat counts when it has a name behind it and, before its own first shortening or its end, the person had typed at least 5 messages and the chat had grown to at least 60,000 tokens. We cut it there and let Claude Code shorten it.

**Closing the gaps.** Rows are missing from the shared logs, and Claude Code reads a chat backwards from row to row. In our first trial it stopped at such a gap and shortened only the end of the chat; that would have flattered us. So the gaps are closed first, and a chat only counts when Claude Code read at least 60% of the tokens it had back then, start-up text left out on both sides (24,000 tokens today). When a chat fails, the same person's next one by the hash takes its place. That happens before anything is asked.

**Main result.** One chat for each person, the first by a hash of its public name, **without the people of the first test**, since our code was changed after we had seen those results. For each chat: the share of questions answered right with Usagewise's text, minus the share without it. Mean over people, with a 95% interval (people drawn again 10,000 times).

**Second results.**

1. The main result again with only the questions that matter. Opus sees what the person typed, the end of the chat and the questions, not the answers, and says of each: needed to carry on, useful, or over. All questions are written from what the person typed, which is what Usagewise gives back, so without this check the test leans our way.
2. The chats where the person typed more than the 8,000 characters Usagewise gives back, up to three for each person, everyone with a name included. Here it has to choose, so this is the hard part.
3. The same against the simplest thing anyone could do: give back the last 8,000 characters typed. Only if Usagewise is better there does its way of choosing earn its place.
4. By size of the chat, under and over 120,000 tokens, and only the chats that were shortened in real life too.

**What we changed first.** The scan asks no model. It showed faults in our code, and we fixed them before this test: the app Conductor puts its own instructions above what a person types, in 13% of the chats, and we kept those as the person's words; and a message over 1,500 characters was cut even when there was room for all of it. With both fixed, everything typed comes back word for word in 88% of the chats with more than one message, instead of 68%. A review of 27 long chats then showed that lines out of pasted logs pushed the person's own wishes out; since that is mended, the do's and don'ts from messages of up to 1,500 characters come back in 94 of 100 cases in long chats, instead of 87. All of this counts text, and none of it asks a model.

**When the claims hold.** Each only if its whole 95% interval is above zero. We publish all of them either way, and every chat that was picked and has no result.

**How a chat is tested.** [quiz.mjs](quiz.mjs), as before: one Sonnet writes up to 8 questions from what the person typed, with quotes that are checked; another answers them from what is left after the shortening, in four ways (nothing added, the last 8,000 characters, Usagewise's text, everything the person typed); a third marks the answers without knowing which is which. Opus marks them again.

**What is left after a shortening.** `/compact` keeps next to nothing of the end of a chat. In daily use most chats are shortened by themselves in the middle of work, and then Claude Code keeps more. In 602 such shortenings of our own that was 37,000 to 84,000 characters in the middle, all of it Claude's own work: a message the person typed was among it in none of the 561 that came in the middle of work, and only the newest one in the 41 right after a message. So every side of the test also gets the last 40,000 characters of the chat, the typed messages in it included. That is more of the person's words than Claude Code keeps, so it works against us. As a check, 20 of the main chats are shortened a second time by Claude Code itself, because they are over their limit, and asked the same way.

**What it cannot show.**

- The model may not look anything up. A real chat can search its log or ask. We report how many of the wrong answers were "not in the chat".
- The folder is empty: no CLAUDE.md, no memory, no to-do list or plan comes back, as it may in a real chat. That makes the side without Usagewise look somewhat worse.
- Sonnet writes the summary. A stronger model may write a better one, so we repeat 15 of the chats with Opus.
- It tests only the text that is given back, not the request for a better summary, which the installed plugin also makes.
- The chats are from early 2026, from one collection, from people who chose to share, and most were never shortened in real life.
- It tests what a model still knows, not whether it obeys; that is [another test](obey-plan.md).

**Changes to this plan before the first question was asked.** A review of the first version found that it named the people of the first test by the wrong numbers, so 21 of 100 were not new; that `/compact` keeps less than an automatic shortening; and that nothing said which questions matter. All three are mended above. Seven chats of a trial do not count.

**Changed after 20 of 65 chats.** The questions were asked of Sonnet, at the cost of the plan we work with. From here on a model of Codex, GPT-6.2 Sol at `medium`, writes, answers and marks instead, for **all 65 main chats from the start**, with the same text and the same rule. That is the main result. The 20 chats Sonnet had done are reported next to it, not mixed in. When we changed this, we had seen those 20: 126 of 138 right without anything, 137 with the last 8,000 characters, 138 with Usagewise. So we already expect that the choice of what comes back does not beat the last 8,000 characters. The second marks by Opus and the repeat with Opus are left out for the same reason, the cost.
