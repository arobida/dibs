# dibs for Pi

The Pi package gives Pi the `dibs` skill, the dibs task tools, a `/todos` command, and a task panel above the editor. Pi loads dibs as a library, so it does not need the CLI.

## Install

```sh
pi install npm:@dibs.ai/pi
```

Alternatively, after user consent, run `dibs setup pi --yes` (or `dibs init --agent pi --install-agent`) to initialize storage and install the package in user configuration. Run `dibs doctor --agent pi` for read-only checks; see [Init and doctor](../../README.md#init-and-doctor). Configuration evidence does not prove loaded tools.

Run `/reload` in Pi after installation or after you edit a `config.json`.

## Tools

`todo_list`, `todo_create`, `todo_edit`, `todo_status`, `todo_link`, `todo_link_add`, `todo_link_resolve` and `todo_wait`. The task fields they read and write are in the [main README](../../README.md#tasks).

## Task panel

The panel sits above the editor and shows one of three views:

| View | Shows |
|---|---|
| `current` | Tasks worked on in this session. New top-level tasks stay in the project backlog until started |
| `project` | Every open task in the project |
| `completed` | Completed tasks |

The panel reloads when another agent changes the store. `ctrl+shift+v` cycles the view and `ctrl+shift+t` collapses or expands the panel.

## Commands

| Command | Effect |
|---|---|
| `/todos [current\|project\|completed]` | Select a view |
| `/todos export <path> [--global]` | Write todo.txt; does not overwrite an existing file |
| `/todos import <path> [--global]` | Read todo.txt; skips `dibsid:`s already in the store |
| `/todos scope project\|global` | Move the todos and sync folders (see [Storage](../../README.md#storage)) |
| `/todos migrate .dibs\|.agents/dibs` | Move the project store folder |

To connect Things 3, run `dibs init --connect` from the CLI (see the [Things adapter](../../packages/dibs/src/core/adapters/things/README.md)).
