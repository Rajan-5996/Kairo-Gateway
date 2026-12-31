import * as fs from "fs";
import * as http from "http";
import * as net from "net";
import * as path from "path";

import { getContinueGlobalPath } from "core/util/paths";
import * as vscode from "vscode";

import { buildConfig, GATEWAY, MARKER } from "./config";
import { protectConfig } from "./protect";

const KEY = "kairo.apiKey";

const configPath = () => path.join(getContinueGlobalPath(), "config.yaml");

/** Kairo accepts only requests with this header and no Origin. */
function listModels(apiKey: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const request = http.get(
      `${GATEWAY}/models`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Kairo-Client": "continue",
        },
        timeout: 5000,
      },
      (response) => {
        let body = "";
        response.on("data", (part) => (body += part));
        response.on("end", () => {
          if (response.statusCode === 401) {
            return reject(new Error("Kairo did not accept the API key"));
          }
          try {
            resolve(JSON.parse(body).data.map((m: { id: string }) => m.id));
          } catch {
            reject(new Error(`Unexpected reply from Kairo (${response.statusCode})`));
          }
        });
      },
    );
    request.on("timeout", () => request.destroy(new Error("Kairo did not answer")));
    request.on("error", () => reject(new Error("Kairo is not running")));
  });
}

/** True if the config on disk was written by hand, so it is left alone. */
function isHandWritten(): boolean {
  if (!fs.existsSync(configPath())) return false;
  const text = fs.readFileSync(configPath(), "utf8");
  return text.includes("apiKey") && !text.startsWith(MARKER);
}

async function writeConfig(apiKey: string): Promise<number> {
  const ids = await listModels(apiKey);
  const next = buildConfig(ids, apiKey);
  const current = fs.existsSync(configPath()) ? fs.readFileSync(configPath(), "utf8") : "";
  if (next !== current) fs.writeFileSync(configPath(), next, { mode: 0o600 });
  return ids.length;
}

async function setUp(context: vscode.ExtensionContext): Promise<void> {
  const apiKey = await vscode.window.showInputBox({
    title: "Connect to Kairo",
    prompt: "Paste an API key from the Kairo app (Developer > API Keys)",
    password: true,
    ignoreFocusOut: true,
  });
  if (!apiKey?.trim()) return;
  try {
    await writeConfig(apiKey.trim());
    await context.secrets.store(KEY, apiKey.trim());
    void vscode.window.showInformationMessage("Kairo is connected.");
  } catch (error) {
    void vscode.window.showErrorMessage(`${(error as Error).message}.`);
  }
}

/** Only opens the port, so checking does not fill Kairo's request log. */
function isRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: 8000 });
    const done = (running: boolean) => {
      socket.destroy();
      resolve(running);
    };
    socket.setTimeout(2000, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

export function setupKairo(context: vscode.ExtensionContext): void {
  protectConfig(context);

  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = "kairo.setUp";
  status.show();

  let wasRunning = false;
  const check = async () => {
    const running = await isRunning();
    status.text = running ? "$(circle-filled) Kairo" : "$(circle-slash) Kairo not running";
    status.tooltip = running
      ? "Kairo is running. Click to change the API key."
      : "Open the Kairo app. Click to set the API key.";
    // Rebuild the config and model list each time Kairo comes up.
    if (running && !wasRunning) {
      const apiKey = await context.secrets.get(KEY);
      if (apiKey && !isHandWritten()) {
        await writeConfig(apiKey).catch((error) => console.warn(`Kairo: ${error.message}`));
      }
    }
    wasRunning = running;
  };

  const timer = setInterval(check, 15000);
  context.subscriptions.push(
    status,
    { dispose: () => clearInterval(timer) },
    vscode.commands.registerCommand("kairo.setUp", async () => {
      await setUp(context);
      await check();
    }),
  );

  void check().then(async () => {
    if (!(await context.secrets.get(KEY)) && !isHandWritten()) await setUp(context);
  });
}
