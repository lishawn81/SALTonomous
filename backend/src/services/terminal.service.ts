import { spawn } from "child_process";
import type { CommandResult } from "../types/index.js";

const PYTHON = "/Users/shawn.li/miniconda3/envs/auto_job/bin/python";

function workspace(): string {
  return process.env.SCRIPT_WORKSPACE ?? "/tmp";
}

export const BASE_CONTEXT = `
Python interpreter: ${PYTHON}
Workspace root: set by SCRIPT_WORKSPACE env var.

Execution rules (MANDATORY):
- NEVER use "conda activate" or "conda run".
- NEVER run scripts as direct file paths (e.g. python /path/to/script.py).
- Always use -m module.name from the workspace root (e.g. ${PYTHON} -m lib.query_products).
- All commands that run Python scripts must be executed from the workspace root directory.
- Long-running scripts like imagegen and scrape_dual_engine can take 20-30 minutes for large suppliers. Do not retry a script just because it is slow. Only retry if it exits with a non-zero exit code.
`.trim();

export const IMAGE_ACQUISITION_PROMPT = `
IMAGE ACQUISITION pipeline. Use these exact invocations (from workspace root):

  ${PYTHON} -m ai_image_gen.imagegen [args]
  ${PYTHON} -m lib.query_products [args]
  ${PYTHON} -m lib.find_supplier [args]
  ${PYTHON} -m agents.classify [args]
  ${PYTHON} -m web_scraper.scrape_dual_engine [args]

Start by running: ${PYTHON} -m ai_image_gen.imagegen --help

PIPELINE ORDER:
Step 1: Run query_products to produce a CSV of product rows.
Step 2: (if needed) Run find_supplier / classify.
Step 2.5 — COLUMN TRANSFORMATION (mandatory before imagegen):
  After query_products produces its output CSV, rename columns before passing it to imagegen:

  ${PYTHON} -c "
import pandas as pd
df = pd.read_csv('<input>.csv')
df = df.rename(columns={'uuid':'UUID','display_name':'ITEM_NAME','category':'CATEGORY'})
df.to_csv('<input>_transformed.csv', index=False)
"

  Replace <input> with the actual CSV path (without the .csv extension) from the previous step.
  Always use the <input>_transformed.csv file as the input to imagegen — never pass the raw query_products output directly.
Step 3: Run imagegen with the transformed CSV.

COMPLETION RULES:
- Once you see an output CSV produced by imagegen or scrape_dual_engine, call task_complete immediately.
- Do not verify the Python environment after it has already worked once.
- Do not write diagnostic scripts like check_python_env.py.
- Do not re-read --help output after you have already used a script successfully.
- The presence of an output CSV is your signal to stop. Call task_complete with status WAITING_CONSUMER and a summary that includes the output CSV path.
`.trim();

export const SALT_UPLOAD_PROMPT = `
SALT UPLOAD pipeline. Use these exact invocations (from workspace root):

  ${PYTHON} -m lib.master_salt_upload [args]
  ${PYTHON} -m lib.query_products [args]
  ${PYTHON} -m lib.find_supplier [args]
  ${PYTHON} -m lib.pmc_dashboard [args]
  ${PYTHON} -m lib.assign_matches [args]

Start by running: ${PYTHON} -m lib.master_salt_upload --help
`.trim();

export async function runCommand(command: string): Promise<CommandResult> {
  return new Promise<CommandResult>((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;

    const proc = spawn("bash", ["-c", command], {
      cwd: workspace(),
      detached: false,
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          process.kill(-proc.pid!, "SIGKILL");
        } catch {
          proc.kill("SIGKILL");
        }
        resolve({ stdout: stdout.trim(), stderr: "Timed out after 30 minutes", exitCode: 1 });
      }
    }, 1_800_000);

    proc.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    proc.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

    proc.on("close", (code: number | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: stdout.trim(), stderr: stderr.trim(), exitCode: code ?? 1 });
      }
    });

    proc.on("error", (err: Error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: "", stderr: err.message, exitCode: 1 });
      }
    });
  });
}

export async function runClaude(prompt: string): Promise<CommandResult> {
  return new Promise<CommandResult>((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;

    const proc = spawn("claude", ["--print", prompt], {
      cwd: workspace(),
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill();
        resolve({ stdout: stdout.trim(), stderr: "Timed out after 5 minutes", exitCode: 1 });
      }
    }, 300_000);

    proc.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    proc.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

    proc.on("close", (code: number | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: stdout.trim(), stderr: stderr.trim(), exitCode: code ?? 1 });
      }
    });

    proc.on("error", (err: Error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: "", stderr: err.message, exitCode: 1 });
      }
    });
  });
}
