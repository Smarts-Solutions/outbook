const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

const BACKEND_ROOT = path.join(__dirname, "../..");
const LOGS_DIR = path.join(BACKEND_ROOT, "logs");
const ARCHIVE_DIR = path.join(BACKEND_ROOT, "cron-logs");

// Wait at least 2 minutes after a file was last modified so we never zip a file that is still being written
const MIN_FILE_AGE_MS = 2 * 60 * 1000;

/**
 * Archives ONLY today's completed cron log files from backend/logs
 * into backend/cron-logs/cron-logs-YYYY-MM-DD.zip (excludes threshold-logs).
 * Deletes only the files that were successfully added to the zip.
 */
function archiveCronLogs(targetDateStr = null) {
  return new Promise((resolve) => {
    if (!fs.existsSync(LOGS_DIR)) {
      return resolve({ skipped: true, reason: "Logs directory not found" });
    }

    const dateStr = targetDateStr || new Date().toISOString().slice(0, 10);
    const now = Date.now();

    const filesToZip = fs
      .readdirSync(LOGS_DIR)
      .filter((name) => name.startsWith(dateStr))
      .map((name) => path.join(LOGS_DIR, name))
      .filter((fullPath) => {
        try {
          const stat = fs.statSync(fullPath);
          return stat.isFile() && now - stat.mtimeMs >= MIN_FILE_AGE_MS;
        } catch (err) {
          return false;
        }
      });

    if (filesToZip.length === 0) {
      return resolve({
        skipped: true,
        reason: `No completed log files found for ${dateStr}`,
      });
    }

    if (!fs.existsSync(ARCHIVE_DIR)) {
      fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    }

    const zipPath = path.join(ARCHIVE_DIR, `cron-logs-${dateStr}.zip`);

    const isWin = process.platform === "win32";
    const cmd = isWin
      ? `powershell -NoProfile -Command "Compress-Archive -Path ${filesToZip
          .map((f) => `'${f}'`)
          .join(",")} -DestinationPath '${zipPath}' -Update"`
      : `nice -n 19 zip -1 -j "${zipPath}" ${filesToZip.map((f) => `"${f}"`).join(" ")}`;

    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error("[CronLogZipper] Failed to zip logs:", stderr || err.message);
        return resolve({ skipped: false, success: false, error: err.message });
      }

      // Delete ONLY the files that were just zipped
      let deletedCount = 0;
      for (const filePath of filesToZip) {
        try {
          fs.unlinkSync(filePath);
          deletedCount++;
        } catch (unlinkErr) {
          console.error(`[CronLogZipper] Failed to delete ${filePath}:`, unlinkErr.message);
        }
      }

      console.log(
        `[CronLogZipper] Archived ${filesToZip.length} file(s) to ${zipPath} and deleted ${deletedCount} original file(s).`
      );
      resolve({
        skipped: false,
        success: true,
        zipPath,
        archivedCount: filesToZip.length,
        deletedCount,
      });
    });
  });
}

module.exports = { archiveCronLogs };
