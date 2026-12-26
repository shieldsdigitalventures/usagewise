# Changes

## 1.1.0

- A panel for [Orca](https://github.com/stablyai/orca): what uses up your limits and what to change, in Orca's sidebar.

## 1.0.0

The first public version. We used and tested 0.1 to 0.3 only ourselves.

- Saves your messages word for word and gives them back after a chat is shortened, in Claude Code and Codex. Points a new chat to the notes of the last one in the same folder.
- `check` shows what uses up your limits and whether that is you or your helpers, counted at each model's own price, and what to change. For Codex it also shows how much of your plan is used.
- `tune` finds plugins, connectors and four built-in tools of Claude Code that you never use, and turns them off for every new chat when you say so. `--here` does it for one project, `--undo` puts everything back.
- Gives each new Claude Code chat a short rule: no more than the job needs, the easiest way that fully does it, only the tests the change needs. `tune --rule` shows it, `--undo` turns it off. It stays off next to Ponytail.
- `run` starts one job with only what it needs loaded. With `--check` the cheapest model goes first, and your own test decides whether a stronger one has to go on.
- Helpers that a chat starts get a model and an effort that fit their job, in Claude Code and Codex, also inside workflows. In Claude Code they also load only what their job names. `tune --helpers` shows it, `--undo` turns it off.
- `notes` finds earlier chats, for Claude Code also those from before you installed it.
- `find`, `setup`, `ask`, `batch` and `digest` let a model on your own computer do the reading. `setup` looks at how each model runs on your hardware. Without a local model, `setup --cloud` lets the cheapest model of Claude or Codex read.
- Works as a plugin for both tools, or as a skill alone, on Linux, macOS and Windows.
- The numbers from public chats and jobs can be repeated with the scripts and raw results in `bench`.
