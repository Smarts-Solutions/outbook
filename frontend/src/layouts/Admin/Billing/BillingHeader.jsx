import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Download, Plus } from "lucide-react";
import { checkApproverAccessApi, getSubmissionsForApprovalsApi } from "../../../Services/Billing/BillingService";

export const BillingHeader = ({ activeTab }) => {
  const navigate = useNavigate();

  // Tab counts state for Approvals and Credit Control
  const [tabCounts, setTabCounts] = useState({
    approvals: 0,
    credit: 0,
  });

  // Get logged-in user role
  const staffDetailsStr = localStorage.getItem("staffDetails");
  const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
  const roleId = Number(staffDetails?.role_id);
  const roleName = (staffDetails?.role_name || "").toLowerCase();
  let localRole = "";
  try {
    localRole = (JSON.parse(localStorage.getItem("role") || '""') || "").toLowerCase();
  } catch (e) {
    localRole = (localStorage.getItem("role") || "").toLowerCase();
  }

  // Superadmin check: roleId === 1 or role_name === 'superadmin'
  const isSuperAdmin = roleId === 1 || roleName === "superadmin" || localRole === "superadmin";

  // Allowed specific Staff IDs for Credit Control: 56, 134, 38, 444
  const currentStaffId = Number(staffDetails?.id);
  const creditControlAllowedStaffIds = [56, 134, 38, 444];
  const canAccessCreditControl = isSuperAdmin || creditControlAllowedStaffIds.includes(currentStaffId);

  // Super Admin (1) / Admin (2)
  const isAdmin = isSuperAdmin || roleId === 2 || roleName.includes("admin") || localRole.includes("admin");

  // Read job create permission from localStorage accessData if present
  const checkJobCreateFromLocal = () => {
    if (isAdmin) return true;
    try {
      const accessData = JSON.parse(localStorage.getItem("accessData") || "[]");
      const jobPerm = accessData.find((item) => item.permission_name === "job");
      if (jobPerm && Array.isArray(jobPerm.items)) {
        const insertItem = jobPerm.items.find((it) => it.type === "insert");
        if (insertItem !== undefined) {
          return insertItem.is_assigned === 1 || insertItem.is_assigned === true;
        }
      }
    } catch (e) {
      // fallback
    }
    return false;
  };

  // State: Can current user approve (is Line Manager)
  const [canApprove, setCanApprove] = useState(() => {
    if (isAdmin) return true;
    const cached = sessionStorage.getItem(`is_line_manager_${staffDetails?.id}`);
    return cached === "true";
  });

  // State: Can current user create job / submit billing
  const [canCreateJob, setCanCreateJob] = useState(() => {
    if (isAdmin) return true;
    const cached = sessionStorage.getItem(`can_create_job_${staffDetails?.id}`);
    if (cached !== null) return cached === "true";
    return checkJobCreateFromLocal();
  });

  const getAuthToken = () => {
    try {
      const raw = localStorage.getItem("token");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return localStorage.getItem("token");
    }
  };

  useEffect(() => {
    if (isAdmin) {
      setCanApprove(true);
      setCanCreateJob(true);
      return;
    }

    let isMounted = true;
    const verifyUserPermissions = async () => {
      try {
        const token = getAuthToken();
        const payload = { StaffUserId: staffDetails?.id };
        const res = await checkApproverAccessApi(payload, token);
        if (res && res.status && isMounted) {
          const isManager = Boolean(res.can_approve || res.is_line_manager);
          const hasJobCreate = Boolean(res.can_create_job);

          setCanApprove(isManager);
          setCanCreateJob(hasJobCreate);

          sessionStorage.setItem(`is_line_manager_${staffDetails?.id}`, String(isManager));
          sessionStorage.setItem(`can_create_job_${staffDetails?.id}`, String(hasJobCreate));
        }
      } catch (err) {
        console.error("Error verifying billing permissions:", err);
      }
    };

    if (staffDetails?.id) {
      verifyUserPermissions();
    }

    return () => {
      isMounted = false;
    };
  }, [staffDetails?.id, isAdmin]);

  // Fetch total counts for Approvals (total submissions in table) and Credit Control (ready to invoice)
  useEffect(() => {
    let isMounted = true;
    const fetchCounts = async () => {
      try {
        const token = getAuthToken();
        const payload = {
          StaffUserId: staffDetails?.id || null,
          status: "all",
        };
        const res = await getSubmissionsForApprovalsApi(payload, token);
        if (res && res.status && Array.isArray(res.data) && isMounted) {
          // Approvals tab shows only unapproved / pending approval and returned submissions
          const approvalsTotal = res.data.filter((s) => {
            const st = (s.status || "").toLowerCase();
            return (
              st !== "sent to credit control" &&
              st !== "pending credit control approval" &&
              st !== "approved" &&
              st !== "invoiced"
            );
          }).length;

          // Credit control tab shows pending credit control / approved waiting for billing
          const creditPending = res.data.filter((s) => {
            const st = (s.status || "").toLowerCase();
            return st === "sent to credit control" || st === "pending credit control approval" || st === "approved";
          }).length;

          setTabCounts({
            approvals: approvalsTotal,
            credit: creditPending,
          });
        }
      } catch (err) {
        console.error("Error fetching billing tab counts:", err);
      }
    };

    fetchCounts();
    return () => {
      isMounted = false;
    };
  }, [staffDetails?.id, activeTab]);

  const allTabs = [
    { id: "dashboard", path: "/admin/billing/dashboard", label: "My Dashboard" },
    { id: "submit", path: "/admin/billing/submit", label: "Submit Billing" },
    { id: "approvals", path: "/admin/billing/approvals", label: "Approvals", count: tabCounts.approvals },
    { id: "credit", path: "/admin/billing/credit-control", label: "Credit Control", count: tabCounts.credit },
  ];

  // Role & Hierarchy based visibility:
  // 1. Credit Control: Visible to Super Admin AND Staff IDs [56, 134, 38, 444]
  // 2. Admin: Dashboard, Submit, Approvals
  // 3. Staff / User:
  //    - "My Dashboard": Always visible
  //    - "Submit Billing": Only visible if user has job create permission (`canCreateJob`)
  //    - "Approvals": Only visible if user is a Line Manager (`canApprove`) or has create permissions
  const tabsList = allTabs.filter((tab) => {
    if (tab.id === "credit") {
      return canAccessCreditControl;
    }
    if (isAdmin) return true;
    if (tab.id === "dashboard") return true;
    if (tab.id === "submit") return canCreateJob;
    if (tab.id === "approvals") return canApprove || canCreateJob;
    return false;
  });

  return (
    <>
      {/* Content Title Header */}
      <div className="content-title">
        <div className="row align-items-center">
          <div className="col-12 col-sm-6">
            <div className="tab-title">
              <h3 className="mt-0">Billing & Invoice</h3>
            </div>
          </div>
          <div className="col-12 col-sm-6">
            <div className="d-flex justify-content-sm-end align-items-center gap-2 mt-3 mt-sm-0">
            </div>
          </div>
        </div>
      </div>

      {/* Outbook Standard nav-pills rounded-tabs */}
      <div className="page-title-box pt-2 pb-0">
        <div className="row align-items-center">
          <div className="col-12">
            <ul className="nav nav-pills rounded-tabs" id="pills-tab" role="tablist">
              {tabsList.map((tab) => (
                <li className="nav-item" role="presentation" key={tab.id}>
                  <button
                    type="button"
                    className={`nav-link ${activeTab === tab.id ? "active" : ""}`}
                    id={`${tab.id}-tab`}
                    role="tab"
                    onClick={() => navigate(tab.path)}
                  >
                    {tab.label} {typeof tab.count === "number" && tab.count > 0 ? `(${tab.count})` : ""}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
};

export default BillingHeader;
