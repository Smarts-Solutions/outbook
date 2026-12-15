const fs = require("fs");
const os = require("os");
const path = require("path");

const THRESHOLD_LOGS_DIR = path.join(__dirname, "../../threshold-logs");
const activeRequests = new Map();
const recentRequests = [];
const recentSlowRequests = [];
const activeCrons = new Map();

const MAX_RECENT_HISTORY = 15;
const MAX_SLOW_HISTORY = 20;
const SLOW_REQUEST_MS = 2000;

let requestSeq = 0;
let lastCpuInfo = null;
let lastAlertTime = 0;

function ensureLogsDir() {
  if (!fs.existsSync(THRESHOLD_LOGS_DIR)) {
    fs.mkdirSync(THRESHOLD_LOGS_DIR, { recursive: true });
  }
}

function getCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) {
      total += cpu.times[type];
    }
    idle += cpu.times.idle;
  }
  return { idle, total };
}

function sampleCpuPercent() {
  const current = getCpuTimes();
  if (!lastCpuInfo) {
    lastCpuInfo = current;
    return 0;
  }
  const idleDiff = current.idle - lastCpuInfo.idle;
  const totalDiff = current.total - lastCpuInfo.total;
  lastCpuInfo = current;

  if (totalDiff <= 0) return 0;
  return Number((((totalDiff - idleDiff) / totalDiff) * 100).toFixed(2));
}

function requestTrackerMiddleware(req, res, next) {
  const id = ++requestSeq;
  const startedAt = Date.now();
  const entry = {
    method: req.method,
    url: req.originalUrl || req.url,
    page: req.headers.referer || req.headers.origin || "unknown",
    startedAt,
  };

  activeRequests.set(id, entry);

  const cleanup = () => {
    activeRequests.delete(id);
    const durationMs = Date.now() - startedAt;
    const finishedEntry = {
      ...entry,
      durationMs,
      finishedAt: new Date().toISOString(),
    };
    recentRequests.unshift(finishedEntry);
    if (recentRequests.length > MAX_RECENT_HISTORY) {
      recentRequests.length = MAX_RECENT_HISTORY;
    }
    if (durationMs >= SLOW_REQUEST_MS) {
      recentSlowRequests.unshift(finishedEntry);
      if (recentSlowRequests.length > MAX_SLOW_HISTORY) {
        recentSlowRequests.length = MAX_SLOW_HISTORY;
      }
    }
  };

  res.on("finish", cleanup);
  res.on("close", cleanup);
  next();
}

function trackCronStart(name) {
  activeCrons.set(name, { name, startedAt: new Date().toISOString() });
}

function trackCronEnd(name) {
  if (name) {
    activeCrons.delete(name);
  } else {
    activeCrons.clear();
  }
}

function writeThresholdSnapshot(cpuPercent) {
  ensureLogsDir();
  const now = new Date();
  const istTime = new Date(now.getTime() + 5.5 * 60 * 60 * 1000)
    .toISOString()
    .replace("Z", "+05:30");

  const fileStamp = now.toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(THRESHOLD_LOGS_DIR, `cpu-alert-${fileStamp}.json`);

  const mem = process.memoryUsage();
  const nowMs = Date.now();

  const snapshot = {
    timestampUTC: now.toISOString(),
    timestampIST: istTime,
    cpuPercent,
    memory: {
      rssMB: Number((mem.rss / 1024 / 1024).toFixed(2)),
      heapUsedMB: Number((mem.heapUsed / 1024 / 1024).toFixed(2)),
      systemFreeMB: Number((os.freemem() / 1024 / 1024).toFixed(2)),
      systemTotalMB: Number((os.totalmem() / 1024 / 1024).toFixed(2)),
    },
    activeRequests: Array.from(activeRequests.values()).map((r) => ({
      ...r,
      durationMs: nowMs - r.startedAt,
    })),
    recentRequests: [...recentRequests],
    recentSlowRequests: [...recentSlowRequests],
    activeCrons: Array.from(activeCrons.values()),
  };

  fs.writeFile(filePath, JSON.stringify(snapshot, null, 2), (err) => {
    if (err) {
      console.error("Failed to write threshold log:", err.message);
    }
  });
}

function startThresholdMonitor({
  cpuThreshold = 90,
  intervalMs = 10000,
  cooldownMs = 60000,
} = {}) {
  // Initialize baseline CPU reading
  sampleCpuPercent();

  const timer = setInterval(() => {
    const cpuPercent = sampleCpuPercent();
    const now = Date.now();
    if (cpuPercent >= cpuThreshold && now - lastAlertTime >= cooldownMs) {
      lastAlertTime = now;
      writeThresholdSnapshot(cpuPercent);
    }
  }, intervalMs);

  // Do not block process exit
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = {
  requestTrackerMiddleware,
  startThresholdMonitor,
  trackCronStart,
  trackCronEnd,
};
