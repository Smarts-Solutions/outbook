const reportModel = require('../../models/reportModel');

const jobStatusReports = async (Report) => {
  return reportModel.jobStatusReports(Report);
};

const jobReceivedSentReports = async (Report) => {
  return reportModel.jobReceivedSentReports(Report);
}

const jobSummaryReports = async(Report) => {
  return reportModel.jobSummaryReports(Report);
}

const jobPendingReports = async(Report) =>{
  return reportModel.jobPendingReports(Report);
}

const teamMonthlyReports = async (Report) => {
  return reportModel.teamMonthlyReports(Report);
}
const dueByReport = async (Report) => {
  return reportModel.dueByReport(Report);
}

const reportCountJob = async (Report) => {
  return reportModel.reportCountJob(Report);
}

const taxWeeklyStatusReport = async (Report) => {
  return reportModel.taxWeeklyStatusReport(Report);
}

const taxWeeklyStatusReportFilterKey = async (Report) => {
  return reportModel.taxWeeklyStatusReportFilterKey(Report);
}

const averageTatReport = async (Report) => {
  return reportModel.averageTatReport(Report);
}

const getAllTaskByStaff = async (Report) => {
const { data } = Report;
// console.log("Action in service:", data.action);
if(data.action == "get"){
  return reportModel.getAllTaskByStaff(Report);
}
else if(data.action == "get_tasks_filter"){
  return reportModel.getTasksFilter(Report);
}
else if(data.action == "getInternalJobs"){
  return reportModel.getInternalJobs(Report);
}
else if(data.action == "getInternalTasks"){
  return reportModel.getInternalTasks(Report);
}
else if(data.action == "missingTimesheetReport"){
  return reportModel.missingTimesheetReport(Report);
}
else if(data.action == "discrepancyReport"){
  return reportModel.discrepancyReport(Report);
}
else if(data.action == "discrepancyReportProcessor"){
  return reportModel.discrepancyReportProcessor(Report);
}

else if(data.action == "capacityReport"){
  return reportModel.capacityReport(Report);
}

// Staff Work
else if(data.action == "getChangedRoleStaff"){
  return reportModel.getChangedRoleStaff(Report);
}
else if(data.action == "staffRoleChangeUpdate"){
  return reportModel.staffRoleChangeUpdate(Report);
}
else if(data.action == "staffStatusChangeUpdate"){
  return reportModel.staffStatusChangeUpdate(Report);
}

// save Filters
else if(data.action == "saveFilters"){
  return reportModel.saveFilters(Report);
}
else if(data.action == "updateFilterName"){
  return reportModel.updateFilterName(Report);
}
else if(data.action == "getAllFilters"){
  return reportModel.getAllFilters(Report);
}
else if(data.action == "deleteFilterId"){
  return reportModel.deleteFilterId(Report);
}


// Job Custom Report
else if(data.action == "getStaffWithRole"){
  return reportModel.getStaffWithRole(Report);
}

else if(data.action == "getAllService"){
  return reportModel.getAllService(Report);
}

else if(data.action == "getAllJobType"){
  return reportModel.getAllJobType(Report);
}

else if(data.action == "getAllStatus"){
  return reportModel.getAllStatus(Report);
}


else{
  return;
}
}

const getTimesheetReportData = async (Report) => {
  const { data } = Report;
  if(data.action == "get" || data.action == "export"){
    return reportModel.getTimesheetReportData(Report);
  }
  else if(data.action == "getJobCustomReport"){
    return reportModel.getJobCustomReport(Report);
  }
  else{
    return;
  }
}


module.exports = {
  jobStatusReports,
  jobReceivedSentReports,
  jobSummaryReports,
  jobPendingReports,
  teamMonthlyReports,
  dueByReport,
  reportCountJob,
  taxWeeklyStatusReport,
  taxWeeklyStatusReportFilterKey,
  averageTatReport,
  getAllTaskByStaff,
  getTimesheetReportData,
  
};