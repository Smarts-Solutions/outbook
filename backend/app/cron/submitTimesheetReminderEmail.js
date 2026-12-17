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
              employee_number: val?.employee_number || "-",
            });
          }
        });

        const staffIds = uniqueStaffs.map((s) => s.staff_id);

        // --- 2. Fetch managers & employee_number for the submitted staff ---
        const managersMap = {};
        const empNumMap = {};
        const empRoleMap = {};
        if (staffIds.length > 0) {
          const placeholders = staffIds.map(() => "?").join(",");
          const [empRows] = await pool.execute(
            `SELECT s.id, s.employee_number, r.role AS role_name FROM staffs s LEFT JOIN roles r ON r.id = s.role_id WHERE s.id IN (${placeholders})`,
            staffIds,
          );
          empRows.forEach((er) => {
            empNumMap[er.id] = er.employee_number || "-";
            empRoleMap[er.id] = er.role_name || "-";
          });
          const managerQuery = `
            SELECT 
              lm.staff_by AS employee_id,
              m.id AS manager_id,
              CONCAT(m.first_name, ' ', m.last_name) AS manager_name,
              m.email AS manager_email,
              m.employee_number AS manager_employee_number,
              mr.role AS manager_role
            FROM line_managers lm
            JOIN staffs m ON lm.staff_to = m.id
            LEFT JOIN roles mr ON mr.id = m.role_id
            WHERE lm.staff_by IN (${placeholders})
          `;
          const [managerRows] = await pool.execute(managerQuery, staffIds);
          managerRows.forEach((mgrRow) => {
            if (!managersMap[mgrRow.employee_id]) {
              managersMap[mgrRow.employee_id] = {
                manager_id: mgrRow.manager_id,
                manager_name: mgrRow.manager_name,
                manager_email: mgrRow.manager_email,
                manager_employee_number: mgrRow.manager_employee_number || "-",
                manager_role: mgrRow.manager_role || "-",
              };
            }
          });
        }

        const lastWeekDate = new Date();
        lastWeekDate.setDate(lastWeekDate.getDate() - 7);
        const weekNum = Math.ceil(lastWeekDate.getDate() / 7);
        const monthNum = lastWeekDate.getMonth() + 1;
        const yearNum = lastWeekDate.getFullYear();
        const lastWeekStr = `Week ${weekNum}, Month ${monthNum}, Year ${yearNum}`;
        const shortLastWeekStr = `Week ${weekNum} Month ${monthNum} Year ${yearNum}`;

        const uniqueManagers = [];
        const seenManagerIds = new Set();
        Object.values(managersMap).forEach((m) => {
          if (!seenManagerIds.has(m.manager_id)) {
            seenManagerIds.add(m.manager_id);
            uniqueManagers.push(m);
          }
        });

        const summaryData = [
          {
            Summary: `Total employees who submitted timesheet (${lastWeekStr})`,
            "Employees Count": uniqueStaffs.length,
          },
          {
            Summary: `Total line managers of submitted employees (${lastWeekStr})`,
            "Employees Count": uniqueManagers.length,
          },
        ];
        const tab1Data = uniqueStaffs.map((s, idx) => ({
          "S.No.": idx + 1,
          "Staff Name": s.staff_fullname,
          "Staff Email": s.staff_email,
          "Employee ID": empNumMap[s.staff_id] || s.employee_number || "-",
        }));
        const tab2Data = uniqueManagers.map((m, idx) => ({
          "S.No.": idx + 1,
          "Manager Name": m.manager_name,
          "Manager Email": m.manager_email,
          "Employee ID": m.manager_employee_number || "-",
          "Role": m.manager_role || "-",
        }));
        const tab3Data = uniqueStaffs.map((s, idx) => ({
          "S.No.": idx + 1,
          "Staff Name": s.staff_fullname,
          "Staff Email": s.staff_email,
          "Employee ID": empNumMap[s.staff_id] || s.employee_number || "-",
          "Role": empRoleMap[s.staff_id] || "-",
          "Line Manager Name": managersMap[s.staff_id]?.manager_name || "-",
          "Line Manager Email": managersMap[s.staff_id]?.manager_email || "-",
        }));

        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(summaryData),
          `Summary ${shortLastWeekStr}`.substring(0, 31),
        );
        xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(tab1Data), "Submitted Employees");
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(tab2Data.length ? tab2Data : [{ Message: "No managers found." }]),
          "Line Managers",
        );
        xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(tab3Data), "Line Manager – Submitted");

        const excelBuffer = xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
        const filename = `Submit_Timesheet_Reminder_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
        const subjectEmail = "Submit Timesheet Reminder Report";
        const htmlEmail = `<p>Hi ${row.staff_fullname || "Team"},</p><p>Please find attached the Submit Timesheet Reminder Report.</p>`;

        const toEmail = row.staff_email;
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
