# Explorer Font

Shows the VSCode explorer pane in a font of your choice, for example a monospace font.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `explorerFont.family` | `Lekton, Monaco, Menlo, monospace` | Font for the explorer pane. [Lekton](https://fonts.google.com/specimen/Lekton) is a free download; if it is not installed, the next font in the list is used |
| `explorerFont.size` | `0` | Size in pixels. `0` keeps the VSCode size |

## Commands

- **Explorer Font: Pick Font** — choose from a list of monospace fonts, or type the name of any installed font.
- **Explorer Font: Apply** — apply the font from the settings.
- **Explorer Font: Remove** — go back to the VSCode font. Run it before you uninstall the extension.

A change shows after you **quit VSCode completely and reopen it** (on a Mac: `Cmd+Q`).

## Note

VSCode has no setting for this. The extension adds one style rule to a VSCode file (`workbench.html`) and updates that file's checksum in `product.json`.

VSCode reads its checksums once, when the app starts. If the file changed while VSCode runs, VSCode would say *"Your installation appears to be corrupt"*. So the extension never changes the file while VSCode runs: a small helper waits until VSCode quits and then writes the rule.

A VSCode update removes the rule. The extension puts it back without a message when you next quit VSCode, so after an update the explorer uses the normal font for one session.

The helper writes a log to the extension's global storage folder (`watcher.log`). On macOS it does not write if VSCode is already open again; it tries again at the next quit.

The extension needs write access to the VSCode install folder. If VSCode is installed for all users (for example in `Program Files`), run VSCode as administrator once.
