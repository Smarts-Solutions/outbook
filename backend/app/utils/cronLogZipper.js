const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

const BACKEND_ROOT = path.join(__dirname, "../..");
const LOGS_DIR = path.join(BACKEND_ROOT, "logs");
const THRESHOLD_LOGS_DIR = path.join(BACKEND_ROOT, "threshold-logs");
const ARCHIVE_DIR = path.join(BACKEND_ROOT, "cron-logs");

/**
 * Archives backend/logs and backend/threshold-logs into a dated .zip file
 * inside backend/cron-logs/.
 */
function archiveCronLogs() {
  return new Promise((resolve) => {
    const sources = [LOGS_DIR, THRESHOLD_LOGS_DIR].filter((dir) =>
      fs.existsSync(dir)
    );

    if (sources.length === 0) {
      return resolve({ skipped: true, reason: "No log directories found" });
    }

    if (!fs.existsSync(ARCHIVE_DIR)) {
      fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const zipPath = path.join(ARCHIVE_DIR, `cron-logs-${dateStr}.zip`);

    const isWin = process.platform === "win32";
    const cmd = isWin
      ? `powershell -NoProfile -Command "Compress-Archive -Path ${sources
          .map((s) => `'${s}'`)
          .join(",")} -DestinationPath '${zipPath}' -Force"`
      : `zip -r "${zipPath}" ${sources.map((s) => `"${s}"`).join(" ")}`;

    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error("[CronLogZipper] Failed to zip logs:", stderr || err.message);
        return resolve({ skipped: false, success: false, error: err.message });
      }
      console.log(`[CronLogZipper] Logs archived to: ${zipPath}`);
      resolve({ skipped: false, success: true, zipPath });
    });
  });
}

module.exports = { archiveCronLogs };
