const billingModel = require('../models/billingModel');

// 1. Get Active Customers Controller (Supports Admin vs Staff permissions & optional search)
const getActiveCustomers = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || null;
        const search = req.body?.search || req.query?.search || req.body?.searchValue || req.query?.searchValue || '';
        const page = req.body?.page || req.query?.page || req.body?.pageNo || req.query?.pageNo || null;
        const limit = req.body?.limit || req.query?.limit || 20;

        const result = await billingModel.getActiveCustomers(staffUserId, search, page, limit);
        if (!result.status) {
            return res.status(500).json({
                status: false,
                message: result.message || "Failed to fetch active customers"
            });
        }
        return res.status(200).json({
            status: true,
            message: "Active customers fetched successfully",
            data: result.data
        });
    } catch (error) {
        console.error("Error in getActiveCustomers controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// 2. Get Active Clients Controller
const getActiveClients = async (req, res) => {
    try {
        const customer_id = req.body?.customer_id || req.query?.customer_id || null;
        const result = await billingModel.getActiveClients(customer_id);

        if (!result.status) {
            return res.status(500).json({
                status: false,
                message: result.message || "Failed to fetch active clients"
            });
        }

        return res.status(200).json({
            status: true,
            message: "Active clients fetched successfully",
            data: result.data
        });
    } catch (error) {
        console.error("Error in getActiveClients controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// 3. Get Customer Engagement Details Controller
const getCustomerEngagementDetails = async (req, res) => {
    try {
        const customerId = req.body?.customer_id || req.query?.customer_id || null;
        if (!customerId) {
            return res.status(400).json({
                status: false,
                message: "customer_id is required"
            });
        }

        const staffUserId = req.body?.StaffUserId || req.query?.StaffUserId || req.userId || null;
        const result = await billingModel.getCustomerEngagementDetails(customerId, staffUserId);
        if (!result.status) {
            return res.status(500).json({
                status: false,
                message: result.message || "Failed to fetch engagement details"
            });
        }

        return res.status(200).json({
            status: true,
            message: "Customer engagement details fetched successfully",
            data: result.data
        });
    } catch (error) {
        console.error("Error in getCustomerEngagementDetails controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};


// 4. Get Clients for a Customer Controller
const getClientsByCustomer = async (req, res) => {
    try {
        const customerId = req.body?.customer_id || req.query?.customer_id || null;
        const staffUserId = req.body?.StaffUserId || req.userId || null;
        const search = req.body?.search || req.query?.search || req.body?.searchValue || req.query?.searchValue || '';
        const page = req.body?.page || req.query?.page || req.body?.pageNo || req.query?.pageNo || null;
        const limit = req.body?.limit || req.query?.limit || 20;

        const result = await billingModel.getClientsByCustomer(customerId, staffUserId, search, page, limit);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Clients fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 5. Get Jobs Controller
const getJobs = async (req, res) => {
    try {
        const customerId = req.body?.customer_id || req.query?.customer_id || null;
        const clientId = req.body?.client_id || req.query?.client_id || null;
        const serviceId = req.body?.service_id || req.query?.service_id || null;
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        // Default to all Completed stage statuses:
        // 6: Completed - Completed
        // 7: Completed - Draft Sent
        // 17: Completed - Update Sent
        // 18: Completed - Filed with Companies House and HMRC
        // 19: Completed - Filed with Companies House
        // 20: Completed - Filed with HMRC
        const statusType = req.body?.status_type || req.query?.status_type || ['6', '7', '17', '18', '19', '20'];

        const result = await billingModel.getJobsByCustomerOrClient(customerId, clientId, serviceId, staffUserId, statusType);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Jobs fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 6. Get Services Controller
const getServices = async (req, res) => {
    try {
        const result = await billingModel.getAllActiveServices();
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Services fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 7. Get Job Types Controller
const getJobTypes = async (req, res) => {
    try {
        const serviceId = req.body?.service_id || req.query?.service_id || null;
        const result = await billingModel.getJobTypesByService(serviceId);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Job types fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 8. Get Services By Client Controller
const getServicesByClient = async (req, res) => {
    try {
        const clientId = req.body?.client_id || req.query?.client_id || null;
        const staffUserId = req.body?.StaffUserId || req.userId || null;
        const result = await billingModel.getServicesByClient(clientId, staffUserId);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Services fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};



// 8.1 Get Timesheet Contributors Controller
const getTimesheetContributors = async (req, res) => {
    try {
        const customerId = req.body?.customer_id || req.query?.customer_id || null;
        const clientId = req.body?.client_id || req.query?.client_id || null;
        const serviceId = req.body?.service_id || req.query?.service_id || null;
        const periodDate = req.body?.period_date || req.query?.period_date || null;
        const jobId = req.body?.job_id || req.query?.job_id || null;

        const result = await billingModel.getTimesheetContributors(customerId, clientId, serviceId, periodDate, jobId);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }
        return res.status(200).json({
            status: true,
            message: "Timesheet contributors fetched successfully",
            data: result.data,
            fallbackStaff: result.fallbackStaff || []
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 9. Submit Billing Controller
const submitBilling = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        if (!staffUserId) {
            return res.status(401).json({
                status: false,
                message: "Unauthorized: User session not found."
            });
        }

        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';
        const payload = { ...req.body, ip };
        const result = await billingModel.submitBilling(payload, staffUserId);

        if (!result.status) {
            if (result.isDuplicate) {
                return res.status(409).json({
                    status: false,
                    isDuplicate: true,
                    message: result.message
                });
            }
            return res.status(400).json({
                status: false,
                message: result.message || "Failed to submit billing"
            });
        }

        return res.status(201).json({
            status: true,
            message: result.message,
            data: result.data
        });
    } catch (error) {
        console.error("Error in submitBilling controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// 10. Get Submissions For Approvals Controller
const getSubmissionsForApprovals = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const status = req.body?.status || req.query?.status || 'Submitted for Approval';

        const result = await billingModel.getSubmissionsForApprovals(staffUserId, status);
        if (!result.status) {
            return res.status(500).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: "Submissions fetched successfully",
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 11. Manager Approve Controller
const managerApproveSubmission = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }

        const result = await billingModel.managerApproveSubmission(submissionId, staffUserId, ip);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 12. Manager Return Controller
const managerReturnSubmission = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const returnNote = req.body?.return_note || req.body?.note || '';
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }
        if (!returnNote.trim()) {
            return res.status(400).json({ status: false, message: "Reason (return_note) is required" });
        }

        const result = await billingModel.managerReturnSubmission(submissionId, staffUserId, returnNote, ip);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 12.1 Manager Reject Controller
const managerRejectSubmission = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const reason = req.body?.reason || req.body?.return_note || 'Rejected by Manager';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }

        const result = await billingModel.managerRejectSubmission(submissionId, staffUserId, reason);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};


// 13. Manager Edit Submission Controller
const managerEditSubmission = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const editData = req.body?.editData || req.body || {};
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }

        const result = await billingModel.managerEditSubmission(submissionId, staffUserId, editData, ip);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message,
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};



// 14. Mark Submission as Billed Controller (Supports Single & Bulk)
const markSubmissionBilled = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const submissionIds = req.body?.submission_ids || null;
        const billNumber = req.body?.bill_number || req.body?.billNumber || '';
        const billDate = req.body?.bill_date || req.body?.billDate || '';
        const dueDate = req.body?.due_date || req.body?.dueDate || null;
        const creditControlRemark = req.body?.credit_control_remark ?? req.body?.remark ?? null;
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        // If bulk submissionIds provided
        if (Array.isArray(submissionIds) && submissionIds.length > 0) {
            const result = await billingModel.markSubmissionsBulkBilled(submissionIds, staffUserId, billNumber, billDate, dueDate, ip, creditControlRemark);
            if (!result.status) {
                return res.status(400).json({ status: false, message: result.message });
            }
            return res.status(200).json({
                status: true,
                message: result.message,
                data: result.data
            });
        }

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id or submission_ids is required" });
        }

        const result = await billingModel.markSubmissionBilled(submissionId, staffUserId, billNumber, billDate, dueDate, ip, creditControlRemark);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message,
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};



// 15. Record Invoice Payment Controller
const recordInvoicePayment = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const paidDate = req.body?.paid_date || req.body?.paidDate || null;
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }

        const result = await billingModel.recordInvoicePayment(submissionId, staffUserId, paidDate, ip);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message,
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};




// 16. Check Approver Access Controller (Line Manager or Admin)
const checkApproverAccess = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || null;
        const result = await billingModel.checkApproverAccess(staffUserId);

        if (!result.status) {
            return res.status(500).json({
                status: false,
                message: result.message || "Failed to check approver access"
            });
        }

        return res.status(200).json(result);
    } catch (error) {
        console.error("Error in checkApproverAccess controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};


// 17. Get Billing Dashboard Metrics Controller
const getBillingDashboardMetrics = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || null;
        const result = await billingModel.getBillingDashboardMetrics(staffUserId);

        if (!result.status) {
            return res.status(500).json({
                status: false,
                message: result.message || "Failed to fetch dashboard metrics"
            });
        }

        return res.status(200).json(result);
    } catch (error) {
        console.error("Error in getBillingDashboardMetrics controller:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// 14.c Update Credit Control Remark
const updateCreditControlRemark = async (req, res) => {
    try {
        const staffUserId = req.body?.StaffUserId || req.userId || req.user?.id || null;
        const submissionId = req.body?.submission_id || req.params?.id || null;
        const remark = req.body?.credit_control_remark ?? req.body?.remark ?? '';
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '';

        if (!submissionId) {
            return res.status(400).json({ status: false, message: "submission_id is required" });
        }

        const result = await billingModel.updateCreditControlRemark(submissionId, remark, staffUserId, ip);
        if (!result.status) {
            return res.status(400).json({ status: false, message: result.message });
        }

        return res.status(200).json({
            status: true,
            message: result.message,
            data: result.data
        });
    } catch (error) {
        return res.status(500).json({ status: false, message: error.message });
    }
};

const createCreditNote = async (req, res) => {
    try {
        const {
            id,
            customer_id,
            client_id,
            job_id,
            job_code_id,
            service_id,
            engagement_model,
            credit_amount,
            credit_hours,
            reason,
            is_independent,
            line_items,
            billing_month
        } = req.body;

        const isIndep = Boolean(is_independent) || (Array.isArray(line_items) && line_items.length > 0);

        if (!customer_id) {
            return res.status(400).json({ status: false, message: 'customer_id is required' });
        }

        if (isIndep) {
            if (!Array.isArray(line_items) || line_items.length === 0) {
                return res.status(400).json({ status: false, message: 'At least one line item is required' });
            }
            for (let i = 0; i < line_items.length; i++) {
                const item = line_items[i];
                if (!item?.description || !String(item.description).trim()) {
                    return res.status(400).json({ status: false, message: `Line item ${i + 1}: Description is required` });
                }
                if (!(Number(item.units) > 0)) {
                    return res.status(400).json({ status: false, message: `Line item ${i + 1}: Units must be greater than 0` });
                }
                if (!(Number(item.value ?? item.unit_value) > 0)) {
                    return res.status(400).json({ status: false, message: `Line item ${i + 1}: Value must be greater than 0` });
                }
            }
        } else if (!job_id) {
            return res.status(400).json({ status: false, message: 'customer_id and job_id are required' });
        }

        const created_by = req.user?.id || req.body?.StaffUserId || null;
        const result = await billingModel.createCreditNote({
            id: id || null,
            customer_id,
            client_id: client_id || null,
            job_id: isIndep ? null : job_id,
            job_code_id,
            service_id,
            engagement_model,
            credit_amount,
            credit_hours,
            reason: reason ? String(reason).trim() : '',
            created_by,
            is_independent: isIndep,
            line_items: isIndep ? line_items : null,
            billing_month: billing_month || null
        });
        return res.status(200).json(result);
    } catch (error) {
        console.error('Error in createCreditNote controller:', error);
        return res.status(500).json({ status: false, message: error.message });
    }
};

module.exports = {
    getActiveCustomers,
    getActiveClients,
    getCustomerEngagementDetails,
    getClientsByCustomer,
    getJobs,
    getServices,
    getJobTypes,
    getServicesByClient,
    getTimesheetContributors,
    submitBilling,
    getSubmissionsForApprovals,
    managerApproveSubmission,
    managerReturnSubmission,
    managerRejectSubmission,
    managerEditSubmission,
    markSubmissionBilled,
    updateCreditControlRemark,
    recordInvoicePayment,
    checkApproverAccess,
    getBillingDashboardMetrics,
    createCreditNote
};