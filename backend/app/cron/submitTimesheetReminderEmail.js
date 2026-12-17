// submitTimesheetReminderEmail.js
const pool = require("../config/database");
const { parentPort } = require("worker_threads");
const { commonEmailWithReason } = require("../utils/commonEmail");
const { logEmail } = require("../utils/emailLogger");
const xlsx = require("xlsx");

// Submit Timesheet Report Email Worker
parentPort.on("message", async (rows) => {
  for (const row of rows) {
    try {
      const [[getStaffNameSubmitReport]] = await pool.execute(
        `CALL GetLastWeekSubmitTimesheetReport(${row.id})`,
      );

      if (getStaffNameSubmitReport && getStaffNameSubmitReport.length > 0) {
        // --- 1. Get unique staff who submitted timesheets (For Tabs 1, 2, 3) ---
        const uniqueStaffs = [];
        const processedStaff = new Set();
        getStaffNameSubmitReport.forEach((val) => {
          if (!processedStaff.has(val?.staff_id)) {
            processedStaff.add(val?.staff_id);
            uniqueStaffs.push({
              staff_id: val?.staff_id,
              staff_fullname: val?.staff_fullname,
              staff_email: val?.staff_email,
            });
          }
        });

        const staffIds = uniqueStaffs.map((s) => s.staff_id);

        // --- 2. Fetch managers for the submitted staff ---
        const managersMap = {};
        if (staffIds.length > 0) {
          const placeholders = staffIds.map(() => "?").join(",");
          const managerQuery = `
            SELECT 
              lm.staff_by AS employee_id,
              m.id AS manager_id,
              CONCAT(m.first_name, ' ', m.last_name) AS manager_name,
              m.email AS manager_email
            FROM line_managers lm
            JOIN staffs m ON lm.staff_to = m.id
            WHERE lm.staff_by IN (${placeholders})
          `;
          const [managerRows] = await pool.execute(managerQuery, staffIds);
          managerRows.forEach((mgrRow) => {
            if (!managersMap[mgrRow.employee_id]) {
              managersMap[mgrRow.employee_id] = {
                manager_id: mgrRow.manager_id,
                manager_name: mgrRow.manager_name,
                manager_email: mgrRow.manager_email,
              };
            }
          });
        }

        const emailResult = await commonEmailWithReason(
          toEmail,
          subjectEmail,
          htmlEmail,
          "",
          "",
          excelBuffer,
          filename,
        );

        const attachmentJson = {
          summary: summaryData,
          tab1: tab1Data,
          tab2: tab2Data,
          tab3: tab3Data,
        };

        logEmail({
          toEmail: toEmail,
          filename: filename,
          attachment: attachmentJson,
          logFileName: "submitTimesheetReminderEmail.json",
          status: emailSent ? "sent" : "not_sent",
          reason: emailSent ? null : "Email sending failed",
        });

        if (emailResult.success) {
          logEmail({
            toEmail: toEmail,
            filename: filename,
            attachment: attachmentJson,
            logFileName: "submitTimesheetReminderEmail.json",
            status: "sent",
            reason: null,
          });
          parentPort.postMessage(`✅ Email sent to: ${row.staff_email}`);
        } else {
          logEmail({
            toEmail: toEmail,
            filename: filename,
            attachment: attachmentJson,
            logFileName: "submitTimesheetReminderEmail.json",
            status: "not_sent",
            reason: emailResult.reason,
          });
          parentPort.postMessage(
            `❌ Failed to send email to: ${row.staff_email} (${emailResult.reason})`,
          );
        }
      } else {
        logEmail({
          toEmail: row.staff_email,
          filename: "SubmitTimesheetReport.xlsx",
          attachment: [],
          logFileName: "submitTimesheetReminderEmail.json",
          status: "not_sent",
          reason: "No submit timesheet report data",
        });
        parentPort.postMessage(
          `ℹ️ No submit timesheet report for ${row.staff_email}`,
        );
      }
    } catch (err) {
      logEmail({
        toEmail: row.staff_email,
        filename: "SubmitTimesheetReport.xlsx",
        attachment: [],
        logFileName: "submitTimesheetReminderEmail.json",
        status: "not_sent",
        reason: err.message,
      });
      parentPort.postMessage(`❌ Failed for ${row.id}: ${err.message}`);
    }
  }
});
