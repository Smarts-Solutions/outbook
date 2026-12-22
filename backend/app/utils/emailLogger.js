const fs = require("fs");
const path = require("path");

/**
 * Logs sent email details into a daily JSON file under backend/logs/.
 * @param {{ toEmail: string, filename?: string, attachment?: any, logFileName?: string }} data
 */
function logEmail(data) {
  try {
    const logsDir = path.join(__dirname, "../../logs");
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    const today = new Date().toISOString().split("T")[0];
    const baseName = data.logFileName || "emailLog.json";
    const filePath = path.join(logsDir, `${today}_${baseName}`);

    let logs = [];
    if (fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) {
          logs = parsed;
        }
      } catch {
        logs = [];
      }
    }

    const now = new Date().toISOString();
    const status = data.status || "sent";
    const reason = data.reason ?? null;
    const existingIndex = logs.findIndex(
      (entry) =>
        entry.toEmail === data.toEmail &&
        entry.filename === data.filename &&
        (entry.status || "sent") === status
    );

    if (existingIndex !== -1) {
      logs[existingIndex].attachment = data.attachment;
      logs[existingIndex].status = status;
      logs[existingIndex].reason = reason;
      logs[existingIndex].lastSentAt = now;
    } else {
      logs.push({
        toEmail: data.toEmail,
        filename: data.filename,
        attachment: data.attachment,
        status,
        reason,
        firstSentAt: now,
        lastSentAt: now,
      });
    }

    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(logs), "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error("Failed to write email log:", err);
  }
}

module.exports = { logEmail };
