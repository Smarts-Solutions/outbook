// submitTimesheetReminderEmail.js
const pool = require("../config/database");
const { parentPort } = require("worker_threads");
const { commonEmail } = require("../utils/commonEmail");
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

        // Fetch all staffs details
        const [allStaffsRaw] = await pool.execute(
          "SELECT s.id AS staff_id, s.employee_number, CONCAT(s.first_name, ' ', s.last_name) AS staff_fullname, s.email AS staff_email, DATE_FORMAT(s.created_at, '%d-%m-%y') AS created_at_date, s.created_at, s.status, s.is_disable, r.role AS role_name FROM staffs s LEFT JOIN roles r ON s.role_id = r.id",
        );

        const staffDetailsMap = {};
        allStaffsRaw.forEach((s) => {
          staffDetailsMap[s.staff_id] = s;
        });

        // Historical submission counts (1M, 3M, 6M, 1Y)
        const historicalSubmissions = {};
        if (staffIds.length > 0) {
          const placeholders = staffIds.map(() => "?").join(",");
          const histQuery = `
            SELECT 
              staff_id,
              COUNT(DISTINCT CASE WHEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) >= YEARWEEK(CURDATE() - INTERVAL 4 WEEK, 1) THEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) ELSE NULL END) AS submitted_1m,
              COUNT(DISTINCT CASE WHEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) >= YEARWEEK(CURDATE() - INTERVAL 13 WEEK, 1) THEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) ELSE NULL END) AS submitted_3m,
              COUNT(DISTINCT CASE WHEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) >= YEARWEEK(CURDATE() - INTERVAL 26 WEEK, 1) THEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) ELSE NULL END) AS submitted_6m,
              COUNT(DISTINCT CASE WHEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) >= YEARWEEK(CURDATE() - INTERVAL 52 WEEK, 1) THEN YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) ELSE NULL END) AS submitted_1y
            FROM timesheet
            WHERE staff_id IN (${placeholders})
              AND submit_status = '1'
              AND YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) >= YEARWEEK(CURDATE() - INTERVAL 52 WEEK, 1)
              AND YEARWEEK(COALESCE(monday_date, tuesday_date, wednesday_date, thursday_date, friday_date, saturday_date, sunday_date), 1) <= YEARWEEK(CURDATE() - INTERVAL 1 WEEK, 1)
            GROUP BY staff_id
          `;
          const [histRows] = await pool.execute(histQuery, staffIds);
          histRows.forEach((r) => {
            historicalSubmissions[r.staff_id] = {
              submitted_1m: parseInt(r.submitted_1m || 0, 10),
              submitted_3m: parseInt(r.submitted_3m || 0, 10),
              submitted_6m: parseInt(r.submitted_6m || 0, 10),
              submitted_1y: parseInt(r.submitted_1y || 0, 10),
            };
          });
        }

        // --- 3. Process Tab 1: Submitted Employees ---
        const tab1Data = [];
        let sno = 1;
        uniqueStaffs.forEach((staff) => {
          const mgr = managersMap[staff.staff_id];
          const managerName = mgr ? mgr.manager_name : "-";
          const staffInfo = staffDetailsMap[staff.staff_id];
          const createdAtStr = staffInfo ? staffInfo.created_at_date : "-";
          const hist = historicalSubmissions[staff.staff_id] || {
            submitted_1m: 0,
            submitted_3m: 0,
            submitted_6m: 0,
            submitted_1y: 0,
          };

          tab1Data.push({
            "S.No.": sno++,
            "Staff Name": staff.staff_fullname,
            "Staff Email": staff.staff_email,
            "Line Manager": managerName,
            "Employee ID": staffInfo ? staffInfo.employee_number : "-",
            "Monthly Submitted": hist.submitted_1m,
            "Quarterly Submitted": hist.submitted_3m,
            "Half Yearly Submitted": hist.submitted_6m,
            "Yearly Submitted": hist.submitted_1y,
            "Created Date": createdAtStr,
          });
        });

        // --- 4. Process Tab 2: Submitted Line Managers ---
        const [allManagers] = await pool.execute(
          "SELECT DISTINCT staff_to FROM line_managers",
        );
        const allManagerIds = new Set(allManagers.map((m) => m.staff_to));

        const tab2Data = [];
        let snoTab2 = 1;
        uniqueStaffs.forEach((staff) => {
          if (allManagerIds.has(staff.staff_id)) {
            const staffInfo = staffDetailsMap[staff.staff_id];
            const createdAtStr = staffInfo ? staffInfo.created_at_date : "-";
            const hist = historicalSubmissions[staff.staff_id] || {
              submitted_1m: 0,
              submitted_3m: 0,
              submitted_6m: 0,
              submitted_1y: 0,
            };

            tab2Data.push({
              "S.No.": snoTab2++,
              "Manager Name": staff.staff_fullname,
              "Manager Email": staff.staff_email,
              "Employee ID": staffInfo ? staffInfo.employee_number : "-",
              "Monthly Submitted": hist.submitted_1m,
              "Quarterly Submitted": hist.submitted_3m,
              "Half Yearly Submitted": hist.submitted_6m,
              "Yearly Submitted": hist.submitted_1y,
              "Created Date": createdAtStr,
            });
          }
        });

        // --- 5. Process Tab 3: Grouped by Line Manager ---
        const groupedByManager = {};
        uniqueStaffs.forEach((staff) => {
          const mgr = managersMap[staff.staff_id];
          if (mgr) {
            if (!groupedByManager[mgr.manager_id]) {
              groupedByManager[mgr.manager_id] = {
                manager_name: mgr.manager_name,
                manager_email: mgr.manager_email,
                employees: [],
              };
            }
            groupedByManager[mgr.manager_id].employees.push(staff);
          } else {
            if (!groupedByManager.unassigned) {
              groupedByManager.unassigned = {
                manager_name: "Unassigned",
                manager_email: "-",
                employees: [],
              };
            }
            groupedByManager.unassigned.employees.push(staff);
          }
        });

        const tab3Data = [];
        let snoTab3 = 1;
        for (const [managerId, data] of Object.entries(groupedByManager)) {
          const managerStaffInfo = staffDetailsMap[managerId];
          tab3Data.push({
            "S.No.": snoTab3++,
            Name: `Manager: ${data.manager_name}`,
            Email: data.manager_email,
            "Employee ID": managerStaffInfo?.employee_number || "-",
            Role: managerStaffInfo?.role_name || "-",
          });
          data.employees.forEach((emp) => {
            const empInfo = staffDetailsMap[emp.staff_id];
            tab3Data.push({
              "S.No.": "",
              Name: emp.staff_fullname,
              Email: emp.staff_email,
              "Employee ID": empInfo?.employee_number || "-",
              Role: empInfo?.role_name || "-",
            });
          });
          tab3Data.push({
            "S.No.": "",
            Name: "",
            Email: "",
            "Employee ID": "",
            Role: "",
          });
        }

        // --- 6. Generate Excel File ---
        const lastWeekDate = new Date();
        lastWeekDate.setDate(lastWeekDate.getDate() - 7);
        const weekNum = Math.ceil(lastWeekDate.getDate() / 7);
        const monthNum = lastWeekDate.getMonth() + 1;
        const yearNum = lastWeekDate.getFullYear();
        const lastWeekStr = `Week ${weekNum}, Month ${monthNum}, Year ${yearNum}`;
        const shortLastWeekStr = `Week ${weekNum} Month ${monthNum} Year ${yearNum}`;

        const summaryData = [
          {
            Summary: `Total employees who submitted timesheet (${lastWeekStr})`,
            "Employees Count": tab1Data.length,
          },
          {
            Summary: `Total line managers who submitted timesheet (${lastWeekStr})`,
            "Employees Count": tab2Data.length,
          },
        ];

        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(summaryData),
          `Summary ${shortLastWeekStr}`.substring(0, 31),
        );
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(tab1Data),
          "Submitted Employees",
        );
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(
            tab2Data.length
              ? tab2Data
              : [{ Message: "No line managers submitted." }],
          ),
          "Submitted Line Managers",
        );
        xlsx.utils.book_append_sheet(
          wb,
          xlsx.utils.json_to_sheet(tab3Data),
          "Line Manager – Employee",
        );

        const excelBuffer = xlsx.write(wb, { type: "buffer", bookType: "xlsx" });

        // --- 7. Prepare Email Content ---
        const toEmail = row.staff_email;
        const subjectEmail = `Submit Timesheet Reminder Report - ${lastWeekStr}`;
        const filename = `SubmitTimesheetReport_${shortLastWeekStr}.xlsx`;
        const htmlEmail = `<h3>Please find the attached Submit Timesheet Report for ${lastWeekStr}.</h3>`;

        // --- 8. Send Email and Log ---
        const emailSent = await commonEmail(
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

        if (emailSent) {
          parentPort.postMessage(`✅ Email sent to: ${row.staff_email}`);
        } else {
          parentPort.postMessage(
            `❌ Failed to send email to: ${row.staff_email}`,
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
