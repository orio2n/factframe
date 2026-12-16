---
name: template
description: Manage factframe templates - list them, save a finished infographic as a personal or team template, start a project from one, or remove one.
argument-hint: "list | save <spec.json> <name> | use <name> [folder] | remove <name>"
disable-model-invocation: true
---

# Manage templates

Arguments: `$ARGUMENTS`

A template is a spec with its data files and brand kit. There are three kinds, and the first one found wins when names collide:

| Kind | Where | Who sees it |
|---|---|---|
| project | `.factframe/templates/<name>/` in the project | the team, once committed |
| personal | `~/.factframe/templates/<name>/` (or `$FACTFRAME_HOME/templates`) | the user, in all projects |
| built-in | shipped with factframe: `carousel`, `post`, `report` | everyone |

Below, `factframe` stands for `npx factframe` (or `node <root>/bin/factframe.js` in a clone). With no action, run `list`.

**list**: `factframe templates`. Show each template in one line: name, kind, format, slide count, description.

**save** `<spec> <name>`:
1. Check the spec first: `factframe lint <spec>` must show 0 errors. A template with errors spreads them.
2. Ask, if not given: a short name (kebab-case), a one-sentence description of when to use it, and whether it is for the team (project, the default) or only for the user (personal: add `--global`).
3. Run `factframe template save <spec> <name> --description "<text>"` (add `--global` for a personal template). It copies the spec, its data files and its brand kit, and marks the sources as example data, so the linter reminds whoever uses the template to replace them. Add `--keep-sources` only if the sources are meant to stay (a recurring report that always reads the same files).
4. Say where it was saved. For a project template, suggest committing `.factframe/templates` so the team gets it.

Before saving, make sure the spec holds no confidential data: a team template is shared with its data files. If it does, offer to replace the values with fictional ones labeled as such.

**use** `<name> [folder]`: run `/factframe:new` with that template.

**remove** `<name>`: say which template will be deleted (kind and folder) and ask for confirmation, then run `factframe template remove <name>` (add `--global` for a personal one). Built-in templates cannot be removed.
