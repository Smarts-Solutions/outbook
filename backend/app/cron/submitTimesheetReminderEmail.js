// submitTimesheetReminderEmail.js
const pool = require("../config/database");
const { parentPort } = require("worker_threads");
const { commonEmailWithReason } = require("../utils/commonEmail");
const { logEmail } = require("../utils/emailLogger");

// Submit Timesheet Report Email Worker
parentPort.on("message", async (rows) => {
  for (const row of rows) {
    try {
      const [[getStaffNameSubmitReport]] = await pool.execute(
        `CALL GetLastWeekSubmitTimesheetReport(${row.id})`,
      );
      //console.log("getStaffNameSubmitReport , ",getStaffNameSubmitReport);
      if (getStaffNameSubmitReport && getStaffNameSubmitReport.length > 0) {
        let csvContent = "Staff Name,Staff Email\n";
        // getStaffNameSubmitReport?.forEach(val => {
        //     csvContent += `${val.staff_fullname},${val.staff_email}\n`;
        // });

        let processedStaff = new Set();
        getStaffNameSubmitReport?.forEach((val) => {
          if (processedStaff.has(val?.staff_id)) {
            return;
          }

          processedStaff.add(val?.staff_id);
          csvContent += `${val?.staff_fullname},${val?.staff_email}\n`;
        });

        let toEmail = row.staff_email;
        let subjectEmail = "Submit Timesheet Reminder Report";
        let htmlEmail =
          "<h3>Please find the attached Submit Timesheet Report.</h3>";
        const dynamic_attachment = csvContent;
        const filename = "SubmitTimesheetReport.csv";

        //parentPort.postMessage(`CSV Content for ${row.id}:\n ${csvContent}`);

        const { sent: emailSent, error: emailError } = await commonEmailWithReason(
          toEmail,
          subjectEmail,
          htmlEmail,
          "",
          "",
          dynamic_attachment,
          filename,
        );
        //console.log("toEmail",toEmail)
        const csvToJson = (csv) => {
          const lines = csv.trim().split("\n");

          // header 
          const headers = lines[0].split(",");

          // data rows 
          const result = lines.slice(1).map((line) => {
            const values = line.split(",");

            return {
              staff_name: values[0],
              staff_email: values[1],
            };
          });

          return result;
        };
        const attachmentJson = csvToJson(dynamic_attachment);

        if (emailSent) {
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
            reason: emailError || "Email sending failed",
          });
          parentPort.postMessage(
            `❌ Failed to send email to: ${row.staff_email}`,
          );
        }
      } else {
        logEmail({
          toEmail: row.staff_email,
          filename: "SubmitTimesheetReport.csv",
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
        filename: "SubmitTimesheetReport.csv",
        attachment: [],
        logFileName: "submitTimesheetReminderEmail.json",
        status: "not_sent",
        reason: err.message,
      });
      parentPort.postMessage(`❌ Failed for ${row.id}: ${err.message}`);
    }
  }
});
