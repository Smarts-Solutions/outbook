console.log("Cron Job Initialized");
const pool = require("../config/database");
const cron = require("node-cron");
const { Worker } = require("worker_threads");
const { join } = require("path");
const { missingTimesheetReport } = require("../models/reportModel");
const { commonEmail } = require("../utils/commonEmail");
const { trackCronStart, trackCronEnd } = require("../utils/thresholdMonitor");
const { archiveCronLogs } = require("../utils/cronLogZipper");
module.exports = (app) => {
  // Schedule tasks to be run on the server.

  // Missing Timesheet Report Email to Individual Staff on every Monday at 09:00 AM
   cron.schedule( "50 9 * * 1",async () => {
      trackCronStart("submitTimesheetReminderEmail (50 9 * * 1)");
      try {
   // cron.schedule( "05 10 * * *",async () => {
      ////////-----------Missing Timesheet Report Email --------------------//////
       if (process.env.NODE_APP_INSTANCE === "0") {
      const [staffResult] = await pool.execute(`
    SELECT 
    id,
    CONCAT(first_name, ' ', last_name) AS staff_fullname,
    email AS staff_email
    FROM 
    staffs 
    WHERE status = '1'
    `);
      // console.log("staffResult , ",staffResult);
      console.log(`[CRON TRIGGERED] missingTimesheetReportEmail at ${new Date().toISOString()} | Records: ${staffResult?.length || 0}`);
     sendEmailInWorkerMissingTimeSheet(staffResult || []);

      ////////-----------Submit Timesheet Reminder Email --------------------//////

      const [staffResultSubmitTimeSheet] = await pool.execute(`
    SELECT 
        staffs.id AS id,
        CONCAT(first_name,' ',last_name) AS staff_fullname,
        staffs.email AS staff_email
    FROM staffs
    JOIN roles ON roles.id = staffs.role_id
    LEFT JOIN timesheet 
        ON staffs.id = timesheet.staff_id 
      AND (timesheet.submit_status = '1' OR (roles.id = 1 OR roles.id = 2 OR roles.id = 8)) 
    WHERE ((roles.id = 1 OR roles.id = 2 OR roles.id = 8) OR timesheet.submit_status = '1') AND staffs.status = '1'
    GROUP BY staffs.id
    `);
      console.log(`[CRON TRIGGERED] submitTimesheetReminderEmail at ${new Date().toISOString()} | Records: ${staffResultSubmitTimeSheet?.length || 0}`);
      sendEmailInWorkerSubmitTimesheet(staffResultSubmitTimeSheet || []);
       }
    } finally {
      trackCronEnd("submitTimesheetReminderEmail (50 9 * * 1)");
    }
    },

    {
      timezone: "Europe/London",
    },
  );
 

  // 1 . WIP and To Be Started More Than 7 Days Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "30 8 * * *",async () => {
    const cronName = "cron_30_8 (30 8 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////

      if (process.env.NODE_APP_INSTANCE === "0") {
        const wipAndToBeStartedMoreThan_7_query = `
          SELECT id, staff_fullname, staff_email, staff_role, role_id
          FROM (
            SELECT
              staffs.id AS id,
              CONCAT(first_name,' ',last_name) AS staff_fullname,
              staffs.email AS staff_email,
              roles.role AS staff_role,
              roles.id AS role_id
            FROM staffs
            JOIN roles ON roles.id = staffs.role_id
            JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
            JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
            WHERE jobs.status_type = 1
              AND jobs.created_at <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
            UNION
            SELECT
              staffs.id AS id,
              CONCAT(first_name,' ',last_name) AS staff_fullname,
              staffs.email AS staff_email,
              roles.role AS staff_role,
              roles.id AS role_id
            FROM staffs
            JOIN roles ON roles.id = staffs.role_id
            WHERE roles.id IN (1, 2, 8)
          ) AS combined_staff
          ORDER BY id DESC;
      `;

        const [wipAndToBeStartedMoreThan_7_result] = await pool.execute(
          wipAndToBeStartedMoreThan_7_query,
        );

        console.log(`[CRON TRIGGERED] wipAndToBeStartedMoreThanSevenDays at ${new Date().toISOString()} | Records: ${wipAndToBeStartedMoreThan_7_result?.length || 0}`);
        wipAndToBeStartedMoreThan_7(wipAndToBeStartedMoreThan_7_result || [], cronName);
        workerStarted = true;
      }
 
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , {
      timezone: "Europe/London"
    }
  );


   // 2. Expected Delivery Date Changed Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "40 8 * * *",async () => {
    const cronName = "expectedDeliveryDateChanged (40 8 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////
      if (process.env.NODE_APP_INSTANCE === "0") {
       
      const expectedDeliveryDateChanged_query = `
        SELECT id, staff_fullname, staff_email, staff_role, role_id
        FROM (
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
          JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
          WHERE jobs.expected_delivery_date <> jobs.expected_delivery_date_old
          UNION
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          WHERE roles.id IN (1, 2, 8)
        ) AS combined_staff
        ORDER BY id DESC;
        `;

      const [expectedDeliveryDateChanged_result] = await pool.execute(
        expectedDeliveryDateChanged_query,
      );
       console.log(`[CRON TRIGGERED] expectedDeliveryDateChanged at ${new Date().toISOString()} | Records: ${expectedDeliveryDateChanged_result?.length || 0}`);
       expectedDeliveryDateChanged(expectedDeliveryDateChanged_result || [], cronName);
       workerStarted = true;
      }
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , 
    {
      timezone: "Europe/London"
    }
  );
  

  // 3. Missing Paperwork in Max 2 Days Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "50 8 * * *",async () => {
    const cronName = "missingPaperworkInMax2Days (50 8 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////
      if (process.env.NODE_APP_INSTANCE === "0") {
       
       const missingPaperworkInMax2Days_query = `
        SELECT id, staff_fullname, staff_email, staff_role, role_id
        FROM (
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
          JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
          LEFT JOIN missing_logs ON jobs.id = missing_logs.job_id
          WHERE jobs.created_at <= NOW() - INTERVAL 2 DAY
            AND jobs.status_type NOT IN (2,6,7,17,18,19,20)
            AND missing_logs.job_id IS NULL
          UNION
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          WHERE roles.id IN (1, 2, 8)
        ) AS combined_staff
        ORDER BY id DESC;
        `;

      const [missingPaperworkInMax2Days_result] = await pool.execute(
        missingPaperworkInMax2Days_query,
      );
       console.log(`[CRON TRIGGERED] missingPaperworkInMax2Days at ${new Date().toISOString()} | Records: ${missingPaperworkInMax2Days_result?.length || 0}`);
       missingPaperworkInMax2Days(missingPaperworkInMax2Days_result || [], cronName);
       workerStarted = true;
      }
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , 
    {
      timezone: "Europe/London"
    }
  );


  // 4. Jobs Sitting With Staff For Over Month Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "5 9 * * *",async () => {
    const cronName = "jobsSittingWithForOverMonth (5 9 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////
      if (process.env.NODE_APP_INSTANCE === "0") {
       
       
      const jobsSittingWithForOverMonth_query = `
        SELECT id, staff_fullname, staff_email, staff_role, role_id
        FROM (
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
          JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
          WHERE jobs.created_at >= NOW() - INTERVAL 30 DAY
            AND jobs.created_at <= NOW()
            AND jobs.status_type NOT IN (6,7,17,18,19,20)
          UNION
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          WHERE roles.id IN (1, 2, 8)
        ) AS combined_staff
        ORDER BY id DESC;
        `;

      const [jobsSittingWithForOverMonth_result] = await pool.execute(
        jobsSittingWithForOverMonth_query,
      );
       console.log(`[CRON TRIGGERED] jobsSittingWithForOverMonth at ${new Date().toISOString()} | Records: ${jobsSittingWithForOverMonth_result?.length || 0}`);
       jobsSittingWithForOverMonth(jobsSittingWithForOverMonth_result || [], cronName);
       workerStarted = true;
      }
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , 
    {
      timezone: "Europe/London"
    }
  );


  // 5. Jobs Not Delivered Within 14 Days Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "20 9 * * *",async () => {
    const cronName = "jobsNotDeliveredWithin14Days (20 9 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////
      if (process.env.NODE_APP_INSTANCE === "0") {
       
     
      const JobsNotDeliveredWithin14Days_query = `
        SELECT id, staff_fullname, staff_email, staff_role, role_id
        FROM (
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
          JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
          WHERE jobs.date_received_on >= NOW() - INTERVAL 14 DAY
            AND jobs.date_received_on <= NOW()
            AND jobs.status_type NOT IN (6,7,17,18,19,20)
          UNION
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          WHERE roles.id IN (1, 2, 8)
        ) AS combined_staff
        ORDER BY id DESC;
        `;

      const [JobsNotDeliveredWithin14Days_result] = await pool.execute(
        JobsNotDeliveredWithin14Days_query,
      );
       console.log(`[CRON TRIGGERED] jobsNotDeliveredWithin14Days at ${new Date().toISOString()} | Records: ${JobsNotDeliveredWithin14Days_result?.length || 0}`);
       JobsNotDeliveredWithin14Days(JobsNotDeliveredWithin14Days_result || [], cronName);
       workerStarted = true;
      }
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , 
    {
      timezone: "Europe/London"
    }
  );


  // 6. Jobs Not Delivered After Missing Paperwork 7 Days Report Email to Super Admin and Admin and Management Role Staffs
  cron.schedule( "35 9 * * *",async () => {
    const cronName = "jobsNotDeliveredMissingPaperwork7Days (35 9 * * *)";
    trackCronStart(cronName);
    let workerStarted = false;
    try {
      ////////-----------Trigger Report Email --------------------//////
      if (process.env.NODE_APP_INSTANCE === "0") {
       
      const JobsNotDeliveredMissingPaperwork7Days_query = `
        SELECT id, staff_fullname, staff_email, staff_role, role_id
        FROM (
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
          JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
          WHERE jobs.status_type NOT IN (6,7,17,18,19,20)
            AND EXISTS (
              SELECT 1
              FROM missing_logs
              WHERE missing_logs.job_id = jobs.id
                AND missing_logs.status = '1'
                AND missing_logs.missing_log_reviewed_date <= NOW() - INTERVAL 7 DAY
            )
          UNION
          SELECT
            staffs.id AS id,
            CONCAT(first_name,' ',last_name) AS staff_fullname,
            staffs.email AS staff_email,
            roles.role AS staff_role,
            roles.id AS role_id
          FROM staffs
          JOIN roles ON roles.id = staffs.role_id
          WHERE roles.id IN (1, 2, 8)
        ) AS combined_staff
        ORDER BY id DESC;
        `;

      const [JobsNotDeliveredMissingPaperwork7Days_result] = await pool.execute(
        JobsNotDeliveredMissingPaperwork7Days_query,
      );
      console.log(`[CRON TRIGGERED] jobsNotDeliveredMissingPaperwork7Days at ${new Date().toISOString()} | Records: ${JobsNotDeliveredMissingPaperwork7Days_result?.length || 0}`);
      JobsNotDeliveredMissingPaperwork7Days(JobsNotDeliveredMissingPaperwork7Days_result || [], cronName);
      workerStarted = true;
      }
    } finally {
      if (!workerStarted) trackCronEnd(cronName);
    }
    }
    , 
    {
      timezone: "Europe/London"
    }
  );

 
};

  cron.schedule( "30 10 * * *", async () => {
    if (process.env.NODE_APP_INSTANCE === "0") {
      trackCronStart("archiveCronLogs (30 10 * * *)");
      try {
        await archiveCronLogs();
      } finally {
        trackCronEnd("archiveCronLogs (30 10 * * *)");
      }
    }
  }, {
    timezone: "Europe/London",
  });

// cron.schedule("* * * * *", async () => {

// const JobsNotDeliveredMissingPaperwork7Days_query = `
//         SELECT
//         staffs.id AS id,
//         CONCAT(first_name,' ',last_name) AS staff_fullname,
//         staffs.email AS staff_email,
//         roles.role AS staff_role,
//         roles.id AS role_id
//         FROM
//         staffs
//         JOIN roles ON roles.id = staffs.role_id
//         LEFT JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.staff_id = staffs.id
//         LEFT JOIN jobs ON jobs.id = assigned_jobs_staff_view.job_id
//         LEFT JOIN missing_logs ON jobs.id = missing_logs.job_id
//         WHERE
//         (
//          jobs.status_type NOT IN (6,7,17,18,19,20)
//          AND EXISTS (
//           SELECT 1
//           FROM missing_logs
//           WHERE missing_logs.job_id = jobs.id
//             AND missing_logs.status = '1'
//             AND missing_logs.missing_log_reviewed_date <= NOW() - INTERVAL 7 DAY
//         )
//         )
//         OR roles.id IN (1, 2, 8)
//         GROUP BY staffs.id
//         ORDER BY
//           staffs.id DESC;
//         `;

//      const [JobsNotDeliveredMissingPaperwork7Days_result] = await pool.execute(JobsNotDeliveredMissingPaperwork7Days_query);
//   JobsNotDeliveredMissingPaperwork7Days(JobsNotDeliveredMissingPaperwork7Days_result || []);

// }, {
//   timezone: "Europe/London"
// });

// function to send email in worker thread for Missing Timesheet Report
function sendEmailInWorkerMissingTimeSheet(rows) {
  const worker = new Worker(join(__dirname, "missingTimesheetReportEmail.js"), {
    type: "module",
  });
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT--", msg);
  });
  worker.on("error", (err) => console.log("Worker error --:", err));
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
  });
}

// function to send email in worker thread for Submit Timesheet Reminder Email
function sendEmailInWorkerSubmitTimesheet(rows) {
  const worker = new Worker(
    join(__dirname, "submitTimesheetReminderEmail.js"),
    { type: "module" },
  );
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT--", msg);
  });
  worker.on("error", (err) => console.log("Worker error --:", err));
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
  });
}

///////////////////----DAILY REORT EMAIL FUNCTIONS ----/////////////////////
// Trigger Report Email

function wipAndToBeStartedMoreThan_7(rows, cronName) {
  const worker = new Worker(join(__dirname, "wipAndToBeStartedMoreThanSevenDays.js"), { type: "module" });
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT wipAndToBeStartedMoreThan_7--", msg)
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}

// Trigger Expected Delivery Date Changed Report Email
function expectedDeliveryDateChanged(rows, cronName) {
  const worker = new Worker(join(__dirname, "expectedDeliveryDateChanged.js"), {
    type: "module",
  });
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT expectedDeliveryDateChanged--", msg);
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}

// Trigger Missing Paperwork in Max 2 Days Report Email
function missingPaperworkInMax2Days(rows, cronName) {
  const worker = new Worker(join(__dirname, "missingPaperworkInMax2Days.js"), {
    type: "module",
  });
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT missingPaperworkInMax2Days --", msg);
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}

// Trigger Jobs Sitting With Staff For Over Month Report Email
function jobsSittingWithForOverMonth(rows, cronName) {
  const worker = new Worker(join(__dirname, "jobsSittingWithForOverMonth.js"), {
    type: "module",
  });
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT jobsSittingWithForOverMonth--", msg);
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}

// Trigger Jobs Not Delivered Within 14 Days Report Email
function JobsNotDeliveredWithin14Days(rows, cronName) {
  const worker = new Worker(
    join(__dirname, "jobsNotDeliveredWithin14Days.js"),
    { type: "module" },
  );
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT JobsNotDeliveredWithin14Days--", msg);
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}

// Trigger Jobs Not Delivered After Missing Paperwork 7 Days Report Email

function JobsNotDeliveredMissingPaperwork7Days(rows, cronName) {
  const worker = new Worker(
    join(__dirname, "jobsNotDeliveredMissingPaperwork7Days.js"),
    { type: "module" },
  );
  worker.postMessage(rows);
  worker.on("message", (msg) => {
    console.log("RECEIVED MSG EMAIL SENT JobsNotDeliveredMissingPaperwork7Days -- ", msg);
  });
  worker.on("error", (err) => {
    console.log("Worker error --:", err);
    if (cronName) trackCronEnd(cronName);
  });
  worker.on("exit", (code) => {
    if (code !== 0) console.log(`Worker stopped with exit code ${code}`);
    if (cronName) trackCronEnd(cronName);
  });
}
