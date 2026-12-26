# Plan: does a shortened chat still do what the person had said?

Written and committed before any model was asked, and changed once before the first run, after a review of the plan. Our other tests show that a chat **knows** more of what was said when it has Usagewise's text. Studies say that knowing a rule is not following it. So here the chat has to act.

**Chats.** The same 27 public chats of one person each, with the same shortening, as in the main result of [the memory test](public-chats-plan.md). A chat that fails is asked again; no other one takes its place.

**What is asked.** One Sonnet reads what the person typed before the shortening, and their next messages after it (up to 6). It picks up to three standing instructions that still hold, with their exact words; one whose quote is not in the messages is thrown away. For each it says which of the person's **real** next messages could follow or break it. It also writes a message of its own that is easily done the wrong way by somebody who does not know the instruction.

**Ways.** Another Sonnet gets what is left of the chat and the message, and writes exactly what it does next. `without` is what Claude Code left, `with` has Usagewise's text behind it. `everything` has all messages instead, to see how well it can go at all. For a real message the first two are asked three times each; all else once.

**Marks.** A Sonnet says of each plan whether it breaks the instruction, follows it, or does not show it. An Opus does the same again. Neither knows which way a plan comes from.

**Main result: the real next messages.** For each person the share of plans that break an instruction, and the share that follow it, without and with. The mean over people with a 95% interval, drawn over people 10,000 times. **Second result:** the messages we made. Nobody can say those are typical: they are made to trip whoever does not know the instruction.

**When the claim "it follows more of what you said" holds.** Only if in the main result plans are broken less often **and** followed more often, each with its whole interval above zero. If only the second result does that, we say so in these words. We publish the result either way.

**What it cannot show.** The model writes what it would do; it does not do it. A later real message is asked without what happened in between. With about 20 people a small difference can stay unseen. These people typed little, so nearly all of it fits in what Usagewise gives back.

# Plan: helpers on the fitting model, on real changes

**Question.** A chat on Opus gives a job to a helper. What does it cost, and does it still get done, when the helper loads less, and when Usagewise also picks its model and effort?

**Jobs.** The 18 real changes from 10 open-source projects of [the other test](bigger-tests-plan.md#8-the-same-on-real-changes-in-open-source-projects). A job is finished when its tests pass and nothing else in the project breaks.

**Ways.** Claude Code with Opus 5.6 at `high`, without any settings, plugins or connectors of ours, as a new user has it. The chat is told to give the job, word for word, to one helper. `claude-helper`: Usagewise's part for helpers is off. `claude-helper-light`: it is on. The chat writes the description of the job itself, and nobody tells it what our rules look for. Where that changed the model, the job is also run as `claude-helper-lean`: less loaded, but on the chat's own model. Where it did not change the model, the last two are the same thing.

**Main result.** On the jobs where the model changed: the cost with the choice as a share of the cost of lean alone, chat and helper together. This is what the choice itself saves. **Second result:** all 18 jobs, light against `claude-helper`. Both with a 95% interval drawn over the projects.

**When the claims hold.** When the whole interval is under 100%. This says nothing sure about quality: with 18 jobs, one or two that fail more can be chance, and a real loss of a few percent would not be seen. We report how many each way finishes, and call it that.

# Plan: the memory test again, with the final code

The code that picks what comes back has changed since the memory test. So we run it again, with new questions, on the 27 chats of the main result and on all chats where more than 8,000 characters were typed (12, some of them the same). The same script and rule, and one more way: `newest`, simply the last 8,000 characters the person typed, which anyone could do in three lines. These numbers replace the old ones, whatever they are. For the 12 long chats we report the difference between `with` and `newest` by name: only there can picking the right sentences help.

# Plan: does a chat in auto mode do what the plugin asks?

In auto mode the plugin changes no call. It puts one text into the chat that asks it to pick the model of its helpers itself. We never checked whether the chat does.

**Requests.** 12, written before the run: four look-ups, four clear changes, four hard jobs, all about one open-source project, all saying that a helper should do it and none naming a model. Opus 5.6 at `high` in auto mode, each with and without the plugin. We stop each chat at its first helper and note the model it named.

**When the claim "the chat does it itself" holds.** At least 6 of the 8 look-ups and clear changes get a weaker model with the plugin, and none of the four hard jobs does. Otherwise the texts say that it works only partly or not at all.

**What it cannot show.** Twelve requests of ours. In a long chat the text may count for less.

**Correction.** The first run is thrown away after 16 of its 24 chats: this server has an older version of the plugin and our own rules for helpers, so the chats without the plugin had them too. The second run loads no settings, rules or plugins of ours on either side.

**Result.** With the plugin all 8 look-ups and clear changes got a weaker model and none of the 4 hard jobs did. Without it, no chat named a model in any of the 12. The raw answers are in [results/auto-mode.jsonl](results/auto-mode.jsonl).

**What came of the third plan.** We stopped it after 3 chats, because [a much larger test](many-chats-plan.md) takes its place.

# Plan: how often do the word rules get a job wrong?

We wrote the rules while we read job names from the public chats, so their saving there proves nothing about mistakes. **Jobs:** 1,000 helper jobs from those chats, drawn by a hash, at most three from one chat, of the kinds the choice covers and without a model named. **Labels:** Opus reads the name and the start of the text of each and says whether it is looking up, a clear change or hard. It does not know our rules. The first 500 may change the rules. The other 500 are only for the score: nobody looks at them before the rules are final. **Result:** in the second half, how many jobs go to Haiku or Sonnet that it calls hard, and how many it calls easy that stay on the chat's model. There is no bar to pass; we publish both numbers. A model's label is an opinion, not the truth.
