const express = require("express");
const router = express.Router();
const { handleTriggerTest, handleGetReportList, handleGetStaffList } = require("./triggerTestController");
const { verifyToken } = require("../../middlewares/authMiddleware");

router.post("/send", verifyToken, handleTriggerTest);
router.get("/list", verifyToken, handleGetReportList);
router.get("/staffs", verifyToken, handleGetStaffList);

module.exports = router;
