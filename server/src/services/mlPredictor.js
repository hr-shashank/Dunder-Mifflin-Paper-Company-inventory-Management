import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";

const predictorPath = fileURLToPath(new URL("../../../python-ml/predict_late.py", import.meta.url));
const validStatuses = new Set(["validated", "insufficient_data", "validation_failed"]);

function unavailable(reason) {
  return { status: "unavailable", reason, predictions: [] };
}

export function predictLateDelivery(payload) {
  return new Promise((resolve) => {
    let output = "";
    let errorOutput = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const process = spawn(env.PYTHON_EXECUTABLE, [predictorPath], { windowsHide: true });

    process.stdout.setEncoding("utf8");
    process.stderr.setEncoding("utf8");
    process.stdout.on("data", (chunk) => { output += chunk; });
    process.stderr.on("data", (chunk) => { errorOutput += chunk; });
    process.on("error", (error) => {
      console.error("Python late-delivery predictor could not start:", error.message);
      finish(unavailable("Python predictor could not start; check PYTHON_EXECUTABLE and python-ml/requirements.txt."));
    });
    process.stdin.on("error", (error) => {
      console.error("Could not send input to Python late-delivery predictor:", error.message);
    });
    process.on("close", (code) => {
      if (code !== 0) {
        console.error("Python late-delivery predictor failed:", errorOutput.slice(0, 1000));
        finish(unavailable("Python predictor returned an error; see the API log for details."));
        return;
      }

      try {
        const result = JSON.parse(output);
        if (!validStatuses.has(result.status)) throw new Error("Python predictor returned an unsupported status");
        finish(result);
      } catch (error) {
        console.error("Python late-delivery predictor returned invalid output:", error.message);
        finish(unavailable("Python predictor returned invalid output; see the API log for details."));
      }
    });
    process.stdin.end(JSON.stringify(payload));
  });
}
