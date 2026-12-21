// Expected Delivery.js
const pool = require("../config/database");
const { parentPort } = require("worker_threads");
const { commonEmailWithReason } = require("../utils/commonEmail");
const { logEmail } = require("../utils/emailLogger");
const xlsx = require('xlsx');
const { createSummaryWorksheet, createLineManagerWorksheet } = require("../utils/reportAgeingHelper");
const convertDate = (date) => {
  if ([null, undefined, ""].includes(date)) {
    return "-";
  }
  if (date) {
    let newDate = new Date(date);
    if (isNaN(newDate.getTime())) return "-";
    return new Date(newDate.getFullYear(), newDate.getMonth(), newDate.getDate());
  }
  return "-";
};



async function processWithLimit(items, limit, handler) {
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index++;
      await handler(items[currentIndex]);
    }
  }

  const workers = Array(limit).fill(null).map(worker);
  await Promise.all(workers);
}

/* ---------------- MAIN WORKER ---------------- */

parentPort.on("message", async (rows) => {
  try {
    /* ✅ STEP 1: REMOVE DUPLICATES */
    const uniqueUsers = [];
    const seen = new Set();

    for (const r of rows) {
      if (!seen.has(r.staff_email)) {
        seen.add(r.staff_email);
        uniqueUsers.push(r);
      }
    }

    parentPort.postMessage(`Total unique users: ${uniqueUsers.length}`);
    const query = `
        SELECT 
        jobs.id AS id,
        (SELECT MAX(status_update_date) FROM job_status_updation WHERE job_id = jobs.id) AS current_status_date,
          CONCAT(
                SUBSTRING(customers.trading_name, 1, 3), '_',
                SUBSTRING(clients.trading_name, 1, 3), '_',
                SUBSTRING(job_types.type, 1, 4), '_',
                SUBSTRING(jobs.job_id, 1, 15)
                ) AS job_code_id,
        customers.id AS customer_id,
        customers.trading_name AS customer_trading_name,
        clients.id AS client_id,
        clients.trading_name AS client_trading_name,
        staffs3.id AS account_manager_id,
        CONCAT(
          staffs3.first_name, ' ', staffs3.last_name) AS account_manager_name,
          services.id AS service_id,
          services.name AS service_name,
          job_types.id AS job_type_id,
          job_types.type AS job_type_name,
          master_status.name AS status,
          staffs2.id AS reviewer_id,
          CONCAT(staffs2.first_name, ' ', staffs2.last_name) AS reviewer_name,
          staffs.id AS allocated_id,
          CONCAT(staffs.first_name, ' ', staffs.last_name) AS allocated_name,    
          DATE_FORMAT(jobs.filing_Companies_date, '%Y-%m-%d') AS filing_Companies_date,
          DATE_FORMAT(jobs.internal_deadline_date, '%Y-%m-%d') AS internal_deadline_date,
          DATE_FORMAT(jobs.customer_deadline_date, '%Y-%m-%d') AS customer_deadline_date,  
          DATE_FORMAT(queries.query_sent_date, '%Y-%m-%d') AS query_sent_date,
          DATE_FORMAT(queries.final_query_response_received_date, '%Y-%m-%d') AS final_query_response_received_date,
          DATE_FORMAT(drafts.draft_sent_on, '%Y-%m-%d') AS draft_sent_on,
          DATE_FORMAT(drafts.final_draft_sent_on, '%Y-%m-%d') AS final_draft_sent_on,
          DATE_FORMAT(jobs.created_at, '%Y-%m-%d') AS job_received_on,
          DATE_FORMAT(jobs.expected_delivery_date, '%d/%m/%Y') AS expected_delivery_date,
          DATE_FORMAT(jobs.expected_delivery_date_old, '%d/%m/%Y') AS expected_delivery_date_old,
          jobs.staff_created_id AS staff_created_id,
          CONCAT(staffs5.first_name, ' ', staffs5.last_name) AS created_by,
        GROUP_CONCAT(CONCAT(staffs4.first_name, ' ', staffs4.last_name) SEPARATOR '| ') AS multiple_staff_names
        FROM 
        jobs
        JOIN staffs AS staffs5 ON jobs.staff_created_id = staffs5.id
        LEFT JOIN 
        job_allowed_staffs ON job_allowed_staffs.job_id = jobs.id
        LEFT JOIN staffs AS staffs4 ON job_allowed_staffs.staff_id = staffs4.id
        LEFT JOIN 
        customer_contact_details ON jobs.customer_contact_details_id = customer_contact_details.id
        LEFT JOIN 
        clients ON jobs.client_id = clients.id
        LEFT JOIN 
        customers ON jobs.customer_id = customers.id
        LEFT JOIN 
        job_types ON jobs.job_type_id = job_types.id
        LEFT JOIN 
        services ON jobs.service_id = services.id
        LEFT JOIN 
        staffs ON jobs.allocated_to = staffs.id
        LEFT JOIN 
        staffs AS staffs2 ON jobs.reviewer = staffs2.id
        LEFT JOIN 
        staffs AS staffs3 ON jobs.account_manager_id = staffs3.id
        LEFT JOIN 
        master_status ON master_status.id = jobs.status_type
        LEFT JOIN
        queries ON queries.job_id = jobs.id
        LEFT JOIN
        drafts ON drafts.job_id = jobs.id
        WHERE customers.status = '1' AND jobs.expected_delivery_date <> jobs.expected_delivery_date_old
        GROUP BY jobs.id
        ORDER BY 
          jobs.id DESC;
        `;

    const [result] = await pool.execute(query);

    if (!result.length) {
      parentPort.postMessage("No jobs found");
      return;
    }
    let jobDataList = [];
    const jobMetaByIndex = [];

    if (result && result.length > 0) {
      result?.forEach((val) => {
        jobMetaByIndex.push({
          job_id: val.id,
          service_id: val.service_id,
          staff_created_id: val.staff_created_id,
        });
        jobDataList.push({
          "Job Id": val.job_code_id || ' - ',
          "Expected Delivery Date ": val.expected_delivery_date || " - ",
          "Expected Delivery Date Old": val.expected_delivery_date_old || " - ",
          "Job Received On": convertDate(val.job_received_on),
          "Customer Name": val.customer_trading_name || " - ",
          "Account Manager": val.account_manager_name || " - ",
          "Clients": val.client_trading_name || " - ",
          "Service Type": val.service_name || " - ",
          "Job Type": val.job_type_name || " - ",
          "Status": val.status || " - ",
        "Days in Current Status": (() => {
            if (!val.current_status_date) return "0 Day";
            const ms = new Date() - new Date(val.current_status_date);
            if (isNaN(ms) || ms < 0) return "0 Day";
            const days = Math.floor(ms / (1000 * 60 * 60 * 24));
            return `${days} Day${days > 1 ? 's' : ''}`;
        })(),
          "Allocated To": val.allocated_name || " - ",
          "Allocated to (Other)": val.multiple_staff_names || " - ",
          "Reviewer Name": val.reviewer_name || " - ",
          "Companies House Due Date": convertDate(val.filing_Companies_date),
          "Internal Deadline": convertDate(val.internal_deadline_date),
          "Customer Deadline": convertDate(val.customer_deadline_date),
          "Initial Query Sent Date": convertDate(val.query_sent_date),
          "Final Query Response Received Date": convertDate(val.final_query_response_received_date),
          "First Draft Sent": convertDate(val.draft_sent_on),
          "Final Draft Sent": convertDate(val.final_draft_sent_on),
          "Created By": val.created_by || " - "
        });
      });
    }

    // Pre-fetch job-to-staff assignments ONCE instead of querying assigned_jobs_staff_view per user
    const jobIds = result.map(r => r.id);
    const serviceByJobId = new Map(result.map(r => [r.id, r.service_id]));
    const staffAssignedJobsMap = new Map();
    if (jobIds.length > 0) {
      const placeholders = jobIds.map(() => '?').join(',');
      const [assignRows] = await pool.execute(
        `SELECT job_id, staff_id, source, service_id_assign
         FROM assigned_jobs_staff_view
         WHERE job_id IN (${placeholders})`,
        jobIds
      );
      for (const a of assignRows) {
        const isAllowed =
          String(a.source || '') !== 'assign_customer_service' ||
          serviceByJobId.get(a.job_id) === a.service_id_assign;
        if (!isAllowed) continue;
        if (!staffAssignedJobsMap.has(a.staff_id)) {
          staffAssignedJobsMap.set(a.staff_id, new Set());
        }
        staffAssignedJobsMap.get(a.staff_id).add(a.job_id);
      }
    }
    
    const [allStatusRecords] = await pool.execute("SELECT name FROM master_status");
    const allStatuses = allStatusRecords.map(s => s.name);
    
    /* ✅ STEP 4: SEND EMAILS WITH LIMIT */
    await processWithLimit(uniqueUsers, 5, async (user) => {
      try {
        let finalJobData = jobDataList;

        /* 👉 NON ADMIN USER (in-memory filter instead of N+1 DB query) */
        if (![1, 2, 8].includes(user.role_id)) {
          const assignedSet = staffAssignedJobsMap.get(user.id) || new Set();
          finalJobData = jobDataList.filter((_, idx) => {
            const meta = jobMetaByIndex[idx];
            return assignedSet.has(meta.job_id) || meta.staff_created_id === user.id;
          });
        }

        // Line Manager Wise Tab (Agar user Line Manager hai ya Admin hai, pure system pool se hierarchy scan hogi)
        const wsLineManager = await createLineManagerWorksheet(jobDataList, pool, user);

        // Agar user ki khud ki bhi 0 jobs hain aur Line Manager tab me bhi 0 jobs hain, tab return karein
        if (finalJobData.length === 0 && !wsLineManager) {
          return;
        }

        let toEmail = user.staff_email;
        let subjectEmail = "Alert: Jobs with Changed Expected Delivery Dates";
        let htmlEmail = `
                <h3>Alert: Jobs with Changed Expected Delivery Dates</h3>
                <p>Hello,</p>
                <p>This is to inform you that some job records have had their expected delivery dates changed.</p>
                <p>Please review the attached report for more details.</p>
                <br>
                <p>Regards,<br>Team Outbooks</p>
              `;

        const statusCounts = {};
        if (typeof allStatuses !== 'undefined') {
            allStatuses.forEach(s => { statusCounts[s] = 0; });
        }
        finalJobData.forEach(job => {
          const status = job.Status || ' - ';
          if (statusCounts[status] !== undefined) {
             statusCounts[status]++;
          } else {
             statusCounts[status] = 1;
          }
        });
        const summaryData = Object.keys(statusCounts).filter(status => statusCounts[status] > 0).map(status => ({
          "Summary": status,
          "Total Count": statusCounts[status]
        }));
        summaryData.push({ "Summary": "Total Jobs with Changed Expected Delivery Dates", "Total Count": finalJobData.length });

        const currentDate = new Date();
        const weekNum = Math.ceil(currentDate.getDate() / 7);
        const monthNum = currentDate.getMonth() + 1;
        const yearNum = currentDate.getFullYear();
        const shortDateStr = `Week ${weekNum} Month ${monthNum} Year ${yearNum}`;

        const wb = xlsx.utils.book_new();
        const wsSummary = createSummaryWorksheet(summaryData, finalJobData);
        xlsx.utils.book_append_sheet(wb, wsSummary, "Summary");

        // Line Manager Wise Tab (Agar user Line Manager hai ya Admin hai, pure system pool se hierarchy scan hogi)
        if (wsLineManager) {
          xlsx.utils.book_append_sheet(wb, wsLineManager, "Line Manager Wise");
        }

        xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(finalJobData, { cellDates: true, dateNF: 'dd-mm-yyyy' }), "Expected Date Changed");

        const excelBuffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

        const filename = `Jobs where Expected delivery date has changed. This field had some data before and now has been changed - ${new Date().toISOString().slice(0, 10)}.xlsx`;

        const emailResult = await commonEmailWithReason(
          toEmail,
          subjectEmail,
          htmlEmail,
          "",
          "",
          excelBuffer,
          filename,
        );
        
        const attachmentJson = finalJobData;
        logEmail({
          toEmail: toEmail,
          filename: filename,
          attachment: attachmentJson,
          logFileName: "expectedDeliveryDateChanged.json",
          status: emailResult.success ? "sent" : "not_sent",
          reason: emailResult.success ? null : emailResult.reason,
        });

        parentPort.postMessage(
          emailResult.success ? `✅ ${user.staff_email}` : `❌ ${user.staff_email}`,
        );
      } catch (err) {
        logEmail({
          toEmail: user.staff_email,
          filename: `Expected Delivery Date Changed - ${new Date().toISOString().slice(0, 10)}.xlsx`,
          attachment: [],
          logFileName: "expectedDeliveryDateChanged.json",
          status: "not_sent",
          reason: err.message,
        });
        parentPort.postMessage(`❌ ${user.staff_email}: ${err.message}`);
      }
    });

    parentPort.postMessage("All emails processed ✅");
  } catch (err) {
    parentPort.postMessage("Worker failed: " + err.message);
  }
});

async function otherUserDataGet(row) {
  const query = `
        SELECT 
        jobs.id AS id,
        (SELECT MAX(status_update_date) FROM job_status_updation WHERE job_id = jobs.id) AS current_status_date,
          CONCAT(
                SUBSTRING(customers.trading_name, 1, 3), '_',
                SUBSTRING(clients.trading_name, 1, 3), '_',
                SUBSTRING(job_types.type, 1, 4), '_',
                SUBSTRING(jobs.job_id, 1, 15)
                ) AS job_code_id,
        customers.id AS customer_id,
        customers.trading_name AS customer_trading_name,
        clients.id AS client_id,
        clients.trading_name AS client_trading_name,
        staffs3.id AS account_manager_id,
        CONCAT(
          staffs3.first_name, ' ', staffs3.last_name) AS account_manager_name,
          services.id AS service_id,
          services.name AS service_name,
          job_types.id AS job_type_id,
          job_types.type AS job_type_name,
          master_status.name AS status,
          staffs2.id AS reviewer_id,
          CONCAT(staffs2.first_name, ' ', staffs2.last_name) AS reviewer_name,
          staffs.id AS allocated_id,
          CONCAT(staffs.first_name, ' ', staffs.last_name) AS allocated_name,    
          DATE_FORMAT(jobs.filing_Companies_date, '%Y-%m-%d') AS filing_Companies_date,
          DATE_FORMAT(jobs.internal_deadline_date, '%Y-%m-%d') AS internal_deadline_date,
          DATE_FORMAT(jobs.customer_deadline_date, '%Y-%m-%d') AS customer_deadline_date,  
          DATE_FORMAT(queries.query_sent_date, '%Y-%m-%d') AS query_sent_date,
          DATE_FORMAT(queries.final_query_response_received_date, '%Y-%m-%d') AS final_query_response_received_date,
          DATE_FORMAT(drafts.draft_sent_on, '%Y-%m-%d') AS draft_sent_on,
          DATE_FORMAT(drafts.final_draft_sent_on, '%Y-%m-%d') AS final_draft_sent_on,
          DATE_FORMAT(jobs.created_at, '%Y-%m-%d') AS job_received_on,
          DATE_FORMAT(jobs.expected_delivery_date, '%d/%m/%Y') AS expected_delivery_date,
          DATE_FORMAT(jobs.expected_delivery_date_old, '%d/%m/%Y') AS expected_delivery_date_old,
          jobs.staff_created_id AS staff_created_id,
          CONCAT(staffs5.first_name, ' ', staffs5.last_name) AS created_by,
        GROUP_CONCAT(CONCAT(staffs4.first_name, ' ', staffs4.last_name) SEPARATOR '| ') AS multiple_staff_names,
        assigned_jobs_staff_view.source AS assigned_source,
        assigned_jobs_staff_view.service_id_assign AS service_id_assign,
        jobs.service_id AS job_service_id,
        assigned_jobs_staff_view.staff_id AS assigned_jobs_staff_view_staff_id 
        FROM 
        jobs
        JOIN staffs AS staffs5 ON jobs.staff_created_id = staffs5.id
        LEFT JOIN 
        job_allowed_staffs ON job_allowed_staffs.job_id = jobs.id
        LEFT JOIN assigned_jobs_staff_view ON assigned_jobs_staff_view.job_id = jobs.id
        LEFT JOIN staffs AS staffs4 ON job_allowed_staffs.staff_id = staffs4.id
        LEFT JOIN 
        customer_contact_details ON jobs.customer_contact_details_id = customer_contact_details.id
        LEFT JOIN 
        clients ON jobs.client_id = clients.id
        LEFT JOIN 
        customers ON jobs.customer_id = customers.id
        LEFT JOIN 
        job_types ON jobs.job_type_id = job_types.id
        LEFT JOIN 
        services ON jobs.service_id = services.id
        LEFT JOIN 
        staffs ON jobs.allocated_to = staffs.id
        LEFT JOIN 
        staffs AS staffs2 ON jobs.reviewer = staffs2.id
        LEFT JOIN 
        staffs AS staffs3 ON jobs.account_manager_id = staffs3.id
        LEFT JOIN 
        master_status ON master_status.id = jobs.status_type
        LEFT JOIN
        queries ON queries.job_id = jobs.id
        LEFT JOIN
        drafts ON drafts.job_id = jobs.id
        WHERE customers.status = '1'
        AND (jobs.expected_delivery_date <> jobs.expected_delivery_date_old)
        AND (
          (assigned_jobs_staff_view.staff_id = ${row?.id} AND (
            assigned_jobs_staff_view.source != 'assign_customer_service' COLLATE utf8mb4_unicode_ci
            OR jobs.service_id = assigned_jobs_staff_view.service_id_assign
          ))
          OR jobs.staff_created_id = ${row?.id}
        )
        GROUP BY jobs.id
        ORDER BY 
          jobs.id DESC;
        `;

  const [result] = await pool.execute(query);
  let jobDataList = [];

  if (result && result.length > 0) {
    result?.forEach((val) => {
      jobDataList.push({
        "Job Id": val.job_code_id || ' - ',
        "Expected Delivery Date ": val.expected_delivery_date || " - ",
        "Expected Delivery Date Old": val.expected_delivery_date_old || " - ",
        "Job Received On": convertDate(val.job_received_on),
        "Customer Name": val.customer_trading_name || " - ",
        "Account Manager": val.account_manager_name || " - ",
        "Clients": val.client_trading_name || " - ",
        "Service Type": val.service_name || " - ",
        "Job Type": val.job_type_name || " - ",
        "Status": val.status || " - ",
        "Days in Current Status": (() => {
            if (!val.current_status_date) return "0 Day";
            const ms = new Date() - new Date(val.current_status_date);
            if (isNaN(ms) || ms < 0) return "0 Day";
            const days = Math.floor(ms / (1000 * 60 * 60 * 24));
            return `${days} Day${days > 1 ? 's' : ''}`;
        })(),
        "Allocated To": val.allocated_name || " - ",
        "Allocated to (Other)": val.multiple_staff_names || " - ",
        "Reviewer Name": val.reviewer_name || " - ",
        "Companies House Due Date": convertDate(val.filing_Companies_date),
        "Internal Deadline": convertDate(val.internal_deadline_date),
        "Customer Deadline": convertDate(val.customer_deadline_date),
        "Initial Query Sent Date": convertDate(val.query_sent_date),
        "Final Query Response Received Date": convertDate(val.final_query_response_received_date),
        "First Draft Sent": convertDate(val.draft_sent_on),
        "Final Draft Sent": convertDate(val.final_draft_sent_on),
        "Created By": val.created_by || " - "
      });
    });

    return { status: true, jobDataList };
  } else {
    return { status: false };
  }
}
