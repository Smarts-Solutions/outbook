const xlsx = require('xlsx');

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Parses date string or Date object into { year, monthIdx }
 * Handles DD/MM/YYYY, YYYY-MM-DD, or ISO strings
 */
function parseYearMonth(dateVal) {
  if (!dateVal || dateVal === '-' || dateVal === ' - ') return null;

  let d = null;
  if (dateVal instanceof Date) {
    d = dateVal;
  } else if (typeof dateVal === 'string') {
    const trimmed = dateVal.trim();
    // Check DD/MM/YYYY
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      if (parts.length === 3) {
        let yr = parseInt(parts[2], 10);
        // Fix 2-digit years if any
        if (yr < 100) yr += 2000;
        const mo = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[0], 10);
        d = new Date(yr, mo, day);
      }
    } else if (trimmed.includes('-')) {
      const parts = trimmed.split('-');
      if (parts.length >= 3) {
        let yr = parseInt(parts[0], 10);
        const mo = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2].slice(0, 2), 10);
        d = new Date(yr, mo, day);
      }
    } else {
      d = new Date(trimmed);
    }
  }

  if (!d || isNaN(d.getTime())) return null;

  let year = d.getFullYear();
  // Handle any typo year formats in DB (e.g. 1925/1926 or 0225/225 or 0205/205 -> 2025/2026/2025)
  if (year < 2020) {
    const yrStr = String(year);
    if (yrStr.endsWith('25')) year = 2025;
    else if (yrStr.endsWith('26')) year = 2026;
    else if (yrStr.endsWith('24')) year = 2024;
    else if (yrStr.endsWith('27')) year = 2027;
    else year = 2025; // fallback to 2025 so no job is dropped
  }

  return {
    year,
    monthIdx: d.getMonth(),
    sortKey: year * 100 + (d.getMonth() + 1) // e.g. 202611
  };
}

/**
 * Builds clean, simple single-header matrix in DESCENDING order:
 * Columns: [ "Status", "Nov-26", "Oct-26", "Sep-26", ..., "Grand Total" ]
 * Rows: Status names with month counts
 * Bottom row: "Grand Total" with month-wise sums
 */
function buildStatusAgeingMatrix(jobs) {
  if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
    return [];
  }

  const statusMap = {}; // status -> { [sortKey]: count }
  const monthColsMap = {}; // sortKey -> { year, monthIdx, label }
  const allStatuses = new Set();

  jobs.forEach(job => {
    const status = (job.Status || job.status || ' - ').trim();
    allStatuses.add(status);

    const rawDate = job['Job Received On'] || job.job_received_on || job.date_received_on;
    const ym = parseYearMonth(rawDate);

    if (ym) {
      const { year, monthIdx, sortKey } = ym;
      const shortYr = String(year).slice(-2);
      const label = `${MONTH_NAMES[monthIdx]}-${shortYr}`; // e.g. Nov-26

      if (!monthColsMap[sortKey]) {
        monthColsMap[sortKey] = { sortKey, label };
      }

      if (!statusMap[status]) statusMap[status] = {};
      statusMap[status][sortKey] = (statusMap[status][sortKey] || 0) + 1;
    }
  });

  // Sort months in DESCENDING order: Current month -> Last month -> Earlier...
  const sortedMonthKeys = Object.keys(monthColsMap)
    .map(Number)
    .sort((a, b) => b - a);

  if (sortedMonthKeys.length === 0) {
    return [];
  }

  const rows = [];
  const sortedStatuses = Array.from(allStatuses).sort((a, b) => a.localeCompare(b));
  const isSingleStatus = sortedStatuses.length <= 1;

  // Header Row: Status, Grand Total (Status Wise) [or Grand Total if single status], Nov-26, Oct-26, ...
  const statusTotalColName = isSingleStatus ? "Grand Total" : "Grand Total (Status Wise)";
  const header = ["Status", statusTotalColName];
  sortedMonthKeys.forEach(k => {
    header.push(monthColsMap[k].label);
  });
  rows.push(header);

  // Status rows (sorted alphabetically)
  const colTotals = new Array(sortedMonthKeys.length).fill(0);
  let totalGrandSum = 0;

  sortedStatuses.forEach(st => {
    let rowSum = 0;
    const monthCounts = [];

    sortedMonthKeys.forEach((k, idx) => {
      const count = statusMap[st] ? (statusMap[st][k] || 0) : 0;
      monthCounts.push(count > 0 ? count : "-");
      colTotals[idx] += count;
      rowSum += count;
    });

    totalGrandSum += rowSum;
    const row = [st, rowSum > 0 ? rowSum : "-", ...monthCounts];
    rows.push(row);
  });

  // Bottom Grand Total row: only add if there are multiple statuses (for single status, the status row already shows the grand total)
  if (!isSingleStatus) {
    const bottomTotalRow = ["Grand Total (Month Wise)", totalGrandSum > 0 ? totalGrandSum : "-"];
    colTotals.forEach(val => {
      bottomTotalRow.push(val > 0 ? val : "-");
    });
    rows.push(bottomTotalRow);
  }

  return rows;
}

/**
 * Builds clean, simple single-header matrix for Customers in DESCENDING order:
 * Columns: [ "Customer Name", "Nov-26", "Oct-26", "Sep-26", ..., "Grand Total" ]
 * Rows: Customer trading names with month-wise counts
 * Right column: Customer-wise Total across months
 * Bottom row: "Grand Total" with month-wise sums & overall total
 */
function buildCustomerAgeingMatrix(jobs) {
  if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
    return [];
  }

  const customerMap = {}; // customer -> { [sortKey]: count }
  const monthColsMap = {}; // sortKey -> { year, monthIdx, label }
  const allCustomers = new Set();

  jobs.forEach(job => {
    const customer = (job["Customer Name"] || job.customer_trading_name || job.customer_name || ' - ').trim();
    allCustomers.add(customer);

    const rawDate = job['Job Received On'] || job.job_received_on || job.date_received_on;
    const ym = parseYearMonth(rawDate);

    if (ym) {
      const { year, monthIdx, sortKey } = ym;
      const shortYr = String(year).slice(-2);
      const label = `${MONTH_NAMES[monthIdx]}-${shortYr}`; // e.g. Nov-26

      if (!monthColsMap[sortKey]) {
        monthColsMap[sortKey] = { sortKey, label };
      }

      if (!customerMap[customer]) customerMap[customer] = {};
      customerMap[customer][sortKey] = (customerMap[customer][sortKey] || 0) + 1;
    }
  });

  // Sort months in DESCENDING order: Current month -> Last month -> Earlier...
  const sortedMonthKeys = Object.keys(monthColsMap)
    .map(Number)
    .sort((a, b) => b - a);

  if (sortedMonthKeys.length === 0) {
    return [];
  }

  const rows = [];

  // Header Row: Customer Name, Grand Total (Customer Wise), Nov-26, Oct-26, ...
  const header = ["Customer Name", "Grand Total (Customer Wise)"];
  sortedMonthKeys.forEach(k => {
    header.push(monthColsMap[k].label);
  });
  rows.push(header);

  // Customer rows (sorted alphabetically)
  const sortedCustomers = Array.from(allCustomers).sort((a, b) => a.localeCompare(b));
  const colTotals = new Array(sortedMonthKeys.length).fill(0);
  let totalGrandSum = 0;

  sortedCustomers.forEach(cust => {
    let rowSum = 0;
    const monthCounts = [];

    sortedMonthKeys.forEach((k, idx) => {
      const count = customerMap[cust] ? (customerMap[cust][k] || 0) : 0;
      monthCounts.push(count > 0 ? count : "-");
      colTotals[idx] += count;
      rowSum += count;
    });

    totalGrandSum += rowSum;
    const row = [cust, rowSum > 0 ? rowSum : "-", ...monthCounts];
    rows.push(row);
  });

  // Bottom Grand Total row: "Grand Total (Month Wise)", overall total, then month-wise totals
  const bottomTotalRow = ["Grand Total (Month Wise)", totalGrandSum > 0 ? totalGrandSum : "-"];
  colTotals.forEach(val => {
    bottomTotalRow.push(val > 0 ? val : "-");
  });
  rows.push(bottomTotalRow);

  return rows;
}

/**
 * Builds Line Manager Hierarchy Ageing Matrix:
 * Groups jobs by Line Manager Hierarchy.
 * For each manager, combines all jobs where the manager or ANY of their subordinate staff
 * (down the line) is the Account Manager, Allocated Staff, or Reviewer.
 * Renders a clean status-wise ageing table for each manager with their combined hierarchy data:
 * 
 * Account Manager / Line Manager: Sonu Kumar
 * Status | Grand Total (Status Wise) | May-26 | Apr-26 | ...
 * Completed - Completed | 28 | 5 | 2 | ...
 * WIP - Processing | 34 | 29 | 5 | ...
 * Grand Total (Month Wise) | 177 | 61 | 32 | ...
 * 
 * If a recipient user is provided (non-admin), renders their hierarchy table (combining their jobs + their subordinate managers/staff).
 * If admin, renders each active manager's hierarchy status table in tree order.
 */
async function buildLineManagerAgeingMatrix(jobs, pool, user = null) {
  if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
    return [];
  }

  // Extract month info from jobs
  const monthColsMap = {};
  jobs.forEach(job => {
    const rawDate = job['Job Received On'] || job.job_received_on || job.date_received_on;
    const ym = parseYearMonth(rawDate);
    if (ym) {
      const { year, monthIdx, sortKey } = ym;
      const shortYr = String(year).slice(-2);
      const label = `${MONTH_NAMES[monthIdx]}-${shortYr}`;
      if (!monthColsMap[sortKey]) {
        monthColsMap[sortKey] = { sortKey, label };
      }
    }
  });

  const sortedMonthKeys = Object.keys(monthColsMap)
    .map(Number)
    .sort((a, b) => b - a);

  if (sortedMonthKeys.length === 0) {
    return [];
  }

  // Fetch line managers, staffs, and active managers
  const [lms] = await pool.query('SELECT lm.staff_to, lm.staff_by FROM line_managers lm');
  const [allStaffs] = await pool.query('SELECT id, CONCAT(first_name, " ", last_name) as name FROM staffs');
  const [activeMgrs] = await pool.query('SELECT lm.staff_to as id, CONCAT(s.first_name, " ", s.last_name) as name FROM line_managers lm JOIN staffs s ON lm.staff_to = s.id WHERE s.status = "1" AND s.is_disable = "0" GROUP BY lm.staff_to ORDER BY s.first_name');

  // Build tree
  const tree = {};
  lms.forEach(r => {
    if (r.staff_to !== r.staff_by) {
      if (!tree[r.staff_to]) tree[r.staff_to] = [];
      tree[r.staff_to].push(r.staff_by);
    }
  });

  function getSubtree(mgrId) {
    const subs = new Set();
    const queue = [mgrId];
    subs.add(mgrId);
    while (queue.length > 0) {
      const cur = queue.shift();
      const direct = tree[cur] || [];
      for (const d of direct) {
        if (!subs.has(d)) {
          subs.add(d);
          queue.push(d);
        }
      }
    }
    return subs;
  }

  const staffIdToName = {};
  allStaffs.forEach(s => {
    staffIdToName[s.id] = (s.name || '').trim().toLowerCase();
  });

  const isAdmin = !user || [1, 2, 8].includes(user.role_id) || user.is_job_creator;

  let targetMgrs = activeMgrs;
  if (!isAdmin) {
    const userSubtree = getSubtree(user.id);
    targetMgrs = activeMgrs.filter(m => userSubtree.has(m.id));
    // Ensure the recipient manager themselves is present at top
    if (!targetMgrs.some(m => m.id === user.id)) {
      const uStaff = allStaffs.find(s => s.id === user.id);
      if (uStaff) {
        targetMgrs.unshift({ id: user.id, name: uStaff.name });
      }
    }
  }

  if (!targetMgrs || targetMgrs.length === 0) {
    return [];
  }

  const targetMgrSet = new Set(targetMgrs.map(m => m.id));

  // Determine root managers among target managers
  const childOfTarget = new Set();
  targetMgrs.forEach(m => {
    const subs = tree[m.id] || [];
    subs.forEach(sid => {
      if (targetMgrSet.has(sid)) childOfTarget.add(sid);
    });
  });

  const rootMgrs = targetMgrs.filter(m => !childOfTarget.has(m.id));
  rootMgrs.sort((a, b) => a.name.localeCompare(b.name));

  const rows = [];
  const visited = new Set();

  function renderManagerHierarchyBlock(mgrId, depth) {
    visited.add(mgrId);
    const m = targetMgrs.find(x => x.id === mgrId);
    if (!m) return;

    // Subtree staff names for combined hierarchy calculation
    const subIds = getSubtree(mgrId);
    const subNames = new Set(Array.from(subIds).map(id => staffIdToName[id]).filter(Boolean));

    // Combined jobs for this manager's entire hierarchy
    const combinedJobs = jobs.filter(j => {
      const am = (j['Account Manager'] || j.account_manager_name || '').trim().toLowerCase();
      const al = (j['Allocated To'] || j.allocated_name || '').trim().toLowerCase();
      const rev = (j['Reviewer Name'] || j.reviewer_name || '').trim().toLowerCase();

      return (am && am !== '-' && subNames.has(am)) ||
             (al && al !== '-' && subNames.has(al)) ||
             (rev && rev !== '-' && subNames.has(rev));
    });

    if (combinedJobs.length > 0) {
      const prefix = depth > 0 ? '    '.repeat(depth) + '└─ ' : '';
      const sectionTitle = `Line Manager: ${prefix}${m.name}`;

      // Section title header row
      rows.push([sectionTitle]);

      // Status aggregation
      const statusMap = {};
      const colTotals = new Array(sortedMonthKeys.length).fill(0);
      let totalCount = 0;

      combinedJobs.forEach(j => {
        const st = (j['Status'] || j.status || ' - ').trim();
        if (!statusMap[st]) statusMap[st] = { total: 0, byMonth: {} };
        statusMap[st].total++;
        totalCount++;

        const rawDate = j['Job Received On'] || j.job_received_on || j.date_received_on;
        const ym = parseYearMonth(rawDate);
        if (ym) {
          statusMap[st].byMonth[ym.sortKey] = (statusMap[st].byMonth[ym.sortKey] || 0) + 1;
        }
      });

      const sortedStatuses = Object.keys(statusMap).sort((a, b) => a.localeCompare(b));
      const isSingleStatus = sortedStatuses.length <= 1;

      // Table Header: Status, Grand Total (Status Wise) [or Grand Total if single status], Month columns...
      const statusTotalColName = isSingleStatus ? "Grand Total" : "Grand Total (Status Wise)";
      const header = ["Status", statusTotalColName];
      sortedMonthKeys.forEach(k => {
        header.push(monthColsMap[k].label);
      });
      rows.push(header);

      // Status rows
      sortedStatuses.forEach(st => {
        const item = statusMap[st];
        const monthCounts = [];
        sortedMonthKeys.forEach((k, colIdx) => {
          const c = item.byMonth[k] || 0;
          monthCounts.push(c > 0 ? c : "-");
          colTotals[colIdx] += c;
        });
        rows.push([st, item.total, ...monthCounts]);
      });

      // Bottom Grand Total row: only add if multiple statuses
      if (!isSingleStatus) {
        const bottomRow = ["Grand Total (Month Wise)", totalCount];
        colTotals.forEach(val => {
          bottomRow.push(val > 0 ? val : "-");
        });
        rows.push(bottomRow);
      }

      // Blank line separator between managers
      rows.push([]);
    }

    // Children managers in hierarchy
    const children = (tree[mgrId] || []).filter(cid => targetMgrSet.has(cid));
    children.sort((a, b) => {
      const ma = targetMgrs.find(x => x.id === a);
      const mb = targetMgrs.find(x => x.id === b);
      return (ma ? ma.name : '').localeCompare(mb ? mb.name : '');
    });

    children.forEach(cid => {
      if (!visited.has(cid)) {
        renderManagerHierarchyBlock(cid, depth + 1);
      }
    });
  }

  rootMgrs.forEach(r => renderManagerHierarchyBlock(r.id, 0));
  targetMgrs.forEach(m => {
    if (!visited.has(m.id)) {
      renderManagerHierarchyBlock(m.id, 0);
    }
  });

  return rows;
}

/**
 * Creates Summary worksheet with:
 * Simple, descending-month ageing table with horizontal & vertical Grand Totals
 * (Status / Customer, Grand Total, and month-wise columns)
 * Supports groupBy: "status" (default) or "customer"
 */
function createSummaryWorksheet(summaryData, finalJobData, options = {}) {
  let matrix = [];
  if (options.groupBy === 'customer') {
    matrix = buildCustomerAgeingMatrix(finalJobData);
  } else {
    matrix = buildStatusAgeingMatrix(finalJobData);
  }

  if (matrix && matrix.length > 0) {
    return xlsx.utils.aoa_to_sheet(matrix);
  }

  return xlsx.utils.aoa_to_sheet([["No data to display"]]);
}

/**
 * Creates Line Manager Wise Data worksheet
 */
async function createLineManagerWorksheet(finalJobData, pool, user = null) {
  const matrix = await buildLineManagerAgeingMatrix(finalJobData, pool, user);
  if (matrix && matrix.length > 0) {
    return xlsx.utils.aoa_to_sheet(matrix);
  }
  return xlsx.utils.aoa_to_sheet([["Line Manager", "Grand Total (Manager Wise)"], ["No data to display", "-"]]);
}

module.exports = {
  buildStatusAgeingMatrix,
  buildCustomerAgeingMatrix,
  buildLineManagerAgeingMatrix,
  createSummaryWorksheet,
  createLineManagerWorksheet
};
