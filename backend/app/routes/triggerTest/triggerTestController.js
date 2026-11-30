const { dispatchReports, getActiveStaffs, REPORT_CONFIG } = require("./triggerTestService");

const handleTriggerTest = async (req, res) => {
  try {
    const { email, reportType, staffEmail } = req.body;
    const result = await dispatchReports({ email, reportType, staffEmail });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ status: false, message: err.message });
  }
};

const handleGetReportList = async (req, res) => {
  try {
    const list = Object.keys(REPORT_CONFIG).map((k) => ({
      key: k,
      name: REPORT_CONFIG[k].name
    }));
    return res.status(200).json({ status: true, data: list });
  } catch (err) {
    return res.status(500).json({ status: false, message: err.message });
  }
};

const handleGetStaffList = async (req, res) => {
  try {
    const staffs = await getActiveStaffs();
    return res.status(200).json({ status: true, data: staffs });
  } catch (err) {
    return res.status(500).json({ status: false, message: err.message });
  }
};

module.exports = {
  handleTriggerTest,
  handleGetReportList,
  handleGetStaffList
};
