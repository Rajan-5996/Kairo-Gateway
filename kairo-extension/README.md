# Kairo

Kairo is a coding assistant for VS Code that uses your company's Domo AI models through the Kairo desktop app.

## What it does

- Chat about your code, and edit it
- Autocomplete as you type
- Agent mode that reads, edits and runs, with **Ask**, **Auto edit** and **Auto all** approval modes
- Right-click selected code to **Explain**, **Write tests**, **Review** or **Fix**

## Before you start

1. Install and open the Kairo desktop app.
2. In the app, create an API key under **Developer > API Keys**.
3. In VS Code, paste the key when Kairo asks. To change it later, click **Kairo** in the status bar.

Kairo writes its own settings and model list. If you have Continue installed, disable it, because the keyboard shortcuts are the same.

## Approval modes

**Auto all** runs commands without asking. Commands that delete files or push with Git still ask, but that check cannot catch everything, so use it with care.

## Support

Report problems at <https://github.com/Rajan-5996/Kairo-Gateway/issues>.

## Credits

Kairo is based on [Continue](https://github.com/continuedev/continue) 2.0.0, Copyright Continue Dev, Inc., and licensed under the Apache License 2.0. It has been modified and is not affiliated with or supported by Continue.
