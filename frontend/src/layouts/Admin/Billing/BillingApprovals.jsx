import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BillingHeader from "./BillingHeader";
import BillingDatatable from "./BillingDatatable";
import {
  getSubmissionsForApprovalsApi,
  managerApproveSubmissionApi,
  managerReturnSubmissionApi,
  managerEditSubmissionApi,
} from "../../../Services/Billing/BillingService";
import { convertDate1 } from "../../../Utils/Comman_function";
import CommanModal from "../../../Components/ExtraComponents/Modals/CommanModal";
import { Check, CheckCheck, CheckCircle, Eye, RotateCcw, Edit, X, Clock } from "lucide-react";
import sweatalert from "sweetalert2";

// Helper to format ISO dates (YYYY-MM-DD) to DD/MM/YYYY
export const formatPeriodDisplay = (val) => {
  if (!val) return "-";
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parts = s.split("-");
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  if (/^\d{4}-\d{2}-\d{2}\s+to\s+\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parts = s.split(/\s+to\s+/);
    return `${formatPeriodDisplay(parts[0])} to ${formatPeriodDisplay(parts[1])}`;
  }
  return s;
};

const BillingApprovals = () => {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState("all");
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [returningId, setReturningId] = useState(null);
  const [returnNote, setReturnNote] = useState("");
  const [viewDetailsModal, setViewDetailsModal] = useState(null);

  // Edit Submission State for Manager
  const [editingSubmission, setEditingSubmission] = useState(null);
  const [editGross, setEditGross] = useState("");
  const [editDiscountPct, setEditDiscountPct] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editContributors, setEditContributors] = useState([]);

  const staffDetailsStr = localStorage.getItem("staffDetails");
  const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
  const roleId = Number(staffDetails?.role_id);
  const roleName = (staffDetails?.role_name || "").toLowerCase();
  const isAdmin = roleId === 1 || roleId === 2 || roleName.includes("admin") || roleName.includes("superadmin");

  const getAuthToken = () => {
    try {
      const raw = localStorage.getItem("token");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return localStorage.getItem("token");
    }
  };

  const fetchApprovalsData = async () => {
    try {
      setLoading(true);
      const payload = {
        StaffUserId: staffDetails?.id || null,
        status: "all",
      };
      const res = await getSubmissionsForApprovalsApi(payload, getAuthToken());
      if (res && res.status && Array.isArray(res.data)) {
        setSubmissions(res.data);
      } else {
        setSubmissions([]);
      }
    } catch (err) {
      console.error("Error fetching approvals:", err);
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovalsData();
  }, []);

  const [selectedApprovalIds, setSelectedApprovalIds] = useState([]);

  const handleApproveSelected = async () => {
    if (selectedApprovalIds.length === 0) return;
    try {
      const result = await sweatalert.fire({
        title: `Approve ${selectedApprovalIds.length} Submission(s)?`,
        text: "This will approve all selected billing entries and forward them to Credit Control.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: `Yes, Approve (${selectedApprovalIds.length})`,
        confirmButtonColor: "#26bdf0",
      });
      if (!result.isConfirmed) return;

      let successCount = 0;
      for (const id of selectedApprovalIds) {
        const res = await managerApproveSubmissionApi(
          { StaffUserId: staffDetails?.id || null, submission_id: id },
          getAuthToken()
        );
        if (res && res.status) successCount++;
      }

      sweatalert.fire({
        icon: "success",
        title: "Approved!",
        text: `${successCount} of ${selectedApprovalIds.length} submission(s) approved successfully.`,
        confirmButtonColor: "#26bdf0",
      });
      setSelectedApprovalIds([]);
      fetchApprovalsData();
    } catch (err) {
      console.error("Bulk approve error:", err);
      sweatalert.fire({ icon: "error", title: "Error", text: "Failed to approve selected submissions." });
    }
  };

  const handleRejectSelected = async () => {
    if (selectedApprovalIds.length === 0) return;
    const { value: text, isConfirmed } = await sweatalert.fire({
      title: `Revert / Return ${selectedApprovalIds.length} Submission(s)?`,
      html: `<p class="text-muted small mb-2">Please enter the reason or message for returning all <b>${selectedApprovalIds.length}</b> selected billing entries:</p>`,
      input: "textarea",
      inputPlaceholder: "Enter reason / message for revert...",
      inputAttributes: {
        "aria-label": "Enter reason or message",
        rows: 3,
      },
      showCancelButton: true,
      confirmButtonText: `Confirm Revert (${selectedApprovalIds.length})`,
      confirmButtonColor: "#f06548",
      cancelButtonText: "Cancel",
      inputValidator: (value) => {
        if (!value || !value.trim()) {
          return "Please enter a message explaining why these billing entries are being reverted!";
        }
      },
    });

    if (!isConfirmed || !text) return;

    try {
      sweatalert.fire({
        title: "Reverting...",
        text: "Processing return for selected submissions...",
        allowOutsideClick: false,
        didOpen: () => {
          sweatalert.showLoading();
        },
      });

      let successCount = 0;
      for (const id of selectedApprovalIds) {
        const res = await managerReturnSubmissionApi(
          {
            StaffUserId: staffDetails?.id || null,
            submission_id: id,
            return_note: text.trim(),
          },
          getAuthToken()
        );
        if (res && res.status) successCount++;
      }

      sweatalert.fire({
        icon: "success",
        title: "Reverted!",
        text: `${successCount} of ${selectedApprovalIds.length} submission(s) reverted with your note.`,
        confirmButtonColor: "#26bdf0",
      });
      setSelectedApprovalIds([]);
      fetchApprovalsData();
    } catch (err) {
      console.error("Bulk reject error:", err);
      sweatalert.fire({ icon: "error", title: "Error", text: "Failed to revert selected submissions." });
    }
  };

  const handleApprove = async (id) => {
    try {
      const result = await sweatalert.fire({
        title: "Approve Submission?",
        text: "This will approve the billing entry and forward it to Credit Control.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Approve",
        confirmButtonColor: "#26bdf0",
      });

      if (result.isConfirmed) {
        const payload = {
          StaffUserId: staffDetails?.id || null,
          submission_id: id,
        };
        const res = await managerApproveSubmissionApi(payload, getAuthToken());
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "Approved!",
            text: res.message || "Submission approved and sent to Credit Control.",
            confirmButtonColor: "#26bdf0",
          });
          fetchApprovalsData();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not approve submission.",
            confirmButtonColor: "#26bdf0",
          });
        }
      }
    } catch (err) {
      console.error("Approve error:", err);
    }
  };

  const handleApproveAll = async () => {
    if (!submissions.length) return;
    try {
      const result = await sweatalert.fire({
        title: `Approve All (${submissions.length}) Submissions?`,
        text: "All pending submissions in this list will be approved and sent to Credit Control.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Approve All",
        confirmButtonColor: "#26bdf0",
      });

      if (result.isConfirmed) {
        const payload = {
          StaffUserId: staffDetails?.id || null,
          submission_id: "all",
        };
        const res = await managerApproveSubmissionApi(payload, getAuthToken());
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "All Approved!",
            text: res.message || "All submissions approved and sent to Credit Control.",
            confirmButtonColor: "#26bdf0",
          });
          fetchApprovalsData();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not approve all submissions.",
            confirmButtonColor: "#26bdf0",
          });
        }
      }
    } catch (err) {
      console.error("Approve all error:", err);
    }
  };

  const handleReturnClick = async (row) => {
    const { value: text, isConfirmed } = await sweatalert.fire({
      title: "Revert / Return Submission",
      html: `<p class="text-muted small mb-2">Please enter the reason or message for returning this billing entry for <b>${row.client_name || "this client"}</b>:</p>`,
      input: "textarea",
      inputPlaceholder: "Enter reason / message for revert...",
      inputAttributes: {
        "aria-label": "Enter reason or message",
        rows: 3,
      },
      showCancelButton: true,
      confirmButtonText: "Confirm Revert",
      confirmButtonColor: "#f06548",
      cancelButtonText: "Cancel",
      inputValidator: (value) => {
        if (!value || !value.trim()) {
          return "Please enter a message explaining why this billing is being reverted!";
        }
      },
    });

    if (isConfirmed && text) {
      if (returningId) return; // Prevent duplicate concurrent return triggers
      try {
        setReturningId(row.id);
        sweatalert.fire({
          title: "Reverting...",
          text: "Processing return and sending notification...",
          allowOutsideClick: false,
          didOpen: () => {
            sweatalert.showLoading();
          },
        });

        const payload = {
          StaffUserId: staffDetails?.id || null,
          submission_id: row.id,
          return_note: text.trim(),
        };
        const res = await managerReturnSubmissionApi(payload, getAuthToken());
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "Reverted!",
            text: "Billing submission has been reverted with your note.",
            confirmButtonColor: "#26bdf0",
          });
          fetchApprovalsData();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not revert submission.",
            confirmButtonColor: "#26bdf0",
          });
        }
      } catch (err) {
        console.error("Return error:", err);
      } finally {
        setReturningId(null);
      }
    }
  };

  // Open Edit in Submit Billing screen
  const openEditModal = (row) => {
    navigate("/admin/billing/submit", { state: { editSubmission: row } });
  };

  // Save Manager Edits
  const handleSaveEdit = async () => {
    const grossNum = parseFloat(editGross) || 0;
    const discPctNum = Math.min(100, Math.max(0, parseFloat(editDiscountPct) || 0));
    const discAmtNum = (grossNum * discPctNum) / 100;
    const netNum = Math.max(0, grossNum - discAmtNum);

    const totalContribPct = editContributors.reduce(
      (sum, c) => sum + (parseFloat(c.pct) || 0),
      0
    );

    if (editContributors.length > 0 && Math.round(totalContribPct) !== 100) {
      sweatalert.fire({
        icon: "warning",
        title: "Allocation Error",
        text: `Revenue split percentage must equal exactly 100%. (Current: ${totalContribPct.toFixed(0)}%)`,
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    try {
      const payload = {
        StaffUserId: staffDetails?.id || null,
        submission_id: editingSubmission.id,
        editData: {
          gross_amount: grossNum.toFixed(2),
          discount_pct: discPctNum.toFixed(2),
          discount_amt: discAmtNum.toFixed(2),
          net_amount: netNum.toFixed(2),
          calc_json: editingSubmission.calc_json,
          contributors: editContributors,
          edit_reason: editReason || "Adjusted by Approver/Manager",
        },
      };

      const res = await managerEditSubmissionApi(payload, getAuthToken());
      if (res && res.status) {
        sweatalert.fire({
          icon: "success",
          title: "Updated Successfully!",
          text: "Billing submission figures and discount have been updated.",
          confirmButtonColor: "#26bdf0",
        });
        setEditingSubmission(null);
        fetchApprovalsData();
      } else {
        sweatalert.fire({
          icon: "error",
          title: "Update Failed",
          text: res?.message || "Could not update submission.",
          confirmButtonColor: "#26bdf0",
        });
      }
    } catch (err) {
      console.error("Save edit error:", err);
    }
  };

  // Helper to split and format multiple model labels into clean badges
  const renderModelBadges = (modelStr) => {
    if (!modelStr) return <span className="badge bg-light text-dark border">—</span>;
    const parts = modelStr.split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return <span className="badge bg-light text-dark border">—</span>;

    // Show 1 badge, and if more, show +X more badge
    return (
      <div className="d-flex align-items-center gap-1 flex-wrap">
        <span
          className="badge bg-white text-dark border px-2 py-1 shadow-xs fw-medium text-truncate text-start"
          style={{ fontSize: "11px", maxWidth: "160px" }}
          title={parts[0]}
        >
          {parts[0]}
        </span>
        {parts.length > 1 && (
          <span
            className="badge bg-light text-muted border px-2 py-1 fw-semibold cursor-pointer"
            style={{ fontSize: "10.5px" }}
            title={parts.slice(1).join("\n")}
          >
            +{parts.length - 1} more
          </span>
        )}
      </div>
    );
  };

  // Helper to format Calculation Breakdown for export & table view
  const formatCalculationBreakdown = (calcJson) => {
    if (!calcJson) return "—";
    let parsed = calcJson;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch (e) {
        return parsed;
      }
    }
    if (!parsed || typeof parsed !== "object") return "—";

    const parts = [];

    // 1. Adhoc / Hourly
    if (parsed.adhoc && (parsed.adhoc.hours || parsed.adhoc.total)) {
      const role = (parsed.adhoc.role || "Standard").replace(/_/g, " ");
      const hrs = parsed.adhoc.hours || 0;
      const rate = parseFloat(parsed.adhoc.rate || 0).toFixed(2);
      const subtotal = parseFloat(parsed.adhoc.total || 0).toFixed(2);
      parts.push(`Adhoc: ${role} (${hrs} hrs @ £${rate}/hr = £${subtotal})`);
    }

    // 2. FTE Staffing
    if (parsed.fte && (parsed.fte.total || Object.values(parsed.fte).some(v => v > 0))) {
      const roles = [
        { label: "Accountants", qty: parsed.fte.accountants },
        { label: "Bookkeepers", qty: parsed.fte.bookkeepers },
        { label: "Payroll", qty: parsed.fte.payroll },
        { label: "Tax", qty: parsed.fte.tax },
        { label: "Admin", qty: parsed.fte.admin },
      ].filter((r) => r.qty > 0);

      const rolesText = roles.length > 0
        ? roles.map((r) => `${r.label}: ${r.qty}`).join(", ")
        : "Dedicated FTE";
      const subtotal = parseFloat(parsed.fte.total || 0).toFixed(2);
      parts.push(`FTE: ${rolesText} (£${subtotal})`);
    }

    // 3. Percentage Model
    if (parsed.percentage && (parsed.percentage.total || parsed.percentage.items?.length > 0 || parsed.percentage.base)) {
      if (Array.isArray(parsed.percentage.items) && parsed.percentage.items.length > 0) {
        const itemTexts = parsed.percentage.items
          .filter((it) => it.base > 0 || it.subtotal > 0)
          .map((it) => `${it.label || it.key} (Base £${parseFloat(it.base || 0).toFixed(2)} @ ${it.pct}% = £${parseFloat(it.subtotal || 0).toFixed(2)})`);
        if (itemTexts.length > 0) {
          parts.push(`Percentage: ${itemTexts.join(", ")}`);
        } else {
          const subtotal = parseFloat(parsed.percentage.total || 0).toFixed(2);
          parts.push(`Percentage Model (£${subtotal})`);
        }
      } else {
        const base = parseFloat(parsed.percentage.base || 0).toFixed(2);
        const pct = parsed.percentage.pct || 0;
        const subtotal = parseFloat(parsed.percentage.total || 0).toFixed(2);
        parts.push(`Percentage: Base £${base} @ ${pct}% = £${subtotal}`);
      }
    }

    // 4. Customised Pricing
    if (parsed.customised && (parsed.customised.count || parsed.customised.total)) {
      const count = parsed.customised.count || 0;
      const costPerJob = parseFloat(parsed.customised.costPerJob || 0).toFixed(2);
      const subtotal = parseFloat(parsed.customised.total || 0).toFixed(2);
      parts.push(`Customised: ${count} Jobs @ £${costPerJob}/Job = £${subtotal}`);
    }

    return parts.length > 0 ? parts.join(" | ") : "—";
  };

  // Approvals columns: "Created At" is now placed at the very end right before "Actions"
  const approvalsColumns = [
    {
      name: (() => {
        const pendingRows = submissions.filter((s) => {
          const st = (s.status || "").toLowerCase();
          return (st === "submitted for approval" || st === "Submitted for Approval") || st === "pending";
        });
        return (
          <input
            type="checkbox"
            className="form-check-input"
            disabled={pendingRows.length === 0}
            checked={
              pendingRows.length > 0 &&
              pendingRows.every((s) => selectedApprovalIds.includes(s.id))
            }
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedApprovalIds(pendingRows.map((s) => s.id));
              } else {
                setSelectedApprovalIds([]);
              }
            }}
          />
        );
      })(),
      width: "48px",
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      cell: (row) => {
        const st = (row.status || "").toLowerCase();
        const isPending = (st === "submitted for approval" || st === "Submitted for Approval") || st === "pending";
        if (!isPending) return null;
        return (
          <input
            type="checkbox"
            className="form-check-input"
            checked={selectedApprovalIds.includes(row.id)}
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedApprovalIds((prev) =>
                  prev.includes(row.id) ? prev : [...prev, row.id]
                );
              } else {
                setSelectedApprovalIds((prev) =>
                  prev.filter((id) => id !== row.id)
                );
              }
            }}
          />
        );
      },
    },
    {
      name: "Submitted By",
      selector: (row) => row.submitted_by_name,
      sortable: true,
      minWidth: "160px",
      cell: (row) => (
        <div title={row.submitted_by_name || `Staff #${row.submitted_by}`} className="text-break py-1">
          {row.submitted_by_name || `Staff #${row.submitted_by}`}
        </div>
      ),
    },
    {
      name: "Customer Name",
      selector: (row) => row.customer_name,
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => (
        <div
          title={row.customer_name || `Customer #${row.customer_id}`}
          className="text-break py-1"
        >
          {row.customer_name || `Customer #${row.customer_id}`}
        </div>
      ),
    },
    {
      name: "Client Name",
      selector: (row) =>
        Array.isArray(row.calc_json?.selected_clients) && row.calc_json.selected_clients.length > 0
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean).join(", ")
          : (row.client_name || `Client #${row.client_id}`),
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => {
        const fromClients = Array.isArray(row.calc_json?.selected_clients)
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean)
          : [];
        const fromJobs = [
          ...(Array.isArray(row.calc_json?.selected_jobs) ? row.calc_json.selected_jobs : []),
          ...(Array.isArray(row.calc_json?.selected_incomplete_jobs) ? row.calc_json.selected_incomplete_jobs : []),
        ]
          .map((j) => j.client_name || j.raw_job?.client_name)
          .filter(Boolean);
        const list = Array.from(new Set([...fromClients, ...fromJobs]));
        if (list.length === 0) list.push(row.client_name || `Client #${row.client_id}`);
        return (
          <div className="d-flex align-items-center gap-1 flex-wrap py-1" title={list.join(", ")}>
            <span className="text-break fw-medium text-dark">{list[0]}</span>
            {list.length > 1 && (
              <span
                className="badge bg-light text-primary border px-2 py-0 fw-semibold"
                style={{ fontSize: "11px", cursor: "pointer" }}
                onClick={() => setViewDetailsModal(row)}
              >
                +{list.length - 1} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Service Name",
      selector: (row) =>
        Array.isArray(row.calc_json?.selected_services) && row.calc_json.selected_services.length > 0
          ? row.calc_json.selected_services.map((s) => s.label).filter(Boolean).join(", ")
          : (row.service_name || "Service"),
      sortable: true,
      minWidth: "170px",
      cell: (row) => {
        const fromServices = Array.isArray(row.calc_json?.selected_services)
          ? row.calc_json.selected_services.map((s) => s.label).filter(Boolean)
          : [];
        const fromJobs = [
          ...(Array.isArray(row.calc_json?.selected_jobs) ? row.calc_json.selected_jobs : []),
          ...(Array.isArray(row.calc_json?.selected_incomplete_jobs) ? row.calc_json.selected_incomplete_jobs : []),
        ]
          .map((j) => j.service_name || j.raw_job?.service_name)
          .filter(Boolean);
        const list = Array.from(new Set([...fromServices, ...fromJobs]));
        if (list.length === 0) list.push(row.service_name || "Service");
        return (
          <div className="d-flex align-items-center gap-1 flex-wrap py-1" title={list.join(", ")}>
            <span className="text-break">{list[0]}</span>
            {list.length > 1 && (
              <span
                className="badge bg-light text-primary border px-2 py-0 fw-semibold"
                style={{ fontSize: "11px", cursor: "pointer" }}
                onClick={() => setViewDetailsModal(row)}
              >
                +{list.length - 1} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Job Name",
      selector: (row) => {
        const completed = Array.isArray(row.calc_json?.selected_jobs)
          ? row.calc_json.selected_jobs.map((j) => j.label).filter(Boolean)
          : [];
        const incomplete = Array.isArray(row.calc_json?.selected_incomplete_jobs)
          ? row.calc_json.selected_incomplete_jobs.map((j) => j.label).filter(Boolean)
          : [];
        const combined = [...completed, ...incomplete];
        return combined.length > 0
          ? combined.join(", ")
          : (row.job_name || (row.job_id ? `Job #${row.job_id}` : "—"));
      },
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => {
        const completed = Array.isArray(row.calc_json?.selected_jobs)
          ? row.calc_json.selected_jobs.map((j) => j.label).filter(Boolean)
          : [];
        const incomplete = Array.isArray(row.calc_json?.selected_incomplete_jobs)
          ? row.calc_json.selected_incomplete_jobs.map((j) => j.label).filter(Boolean)
          : [];
        const combined = [...completed, ...incomplete];
        const list = combined.length > 0
          ? combined
          : [row.job_name || (row.job_id ? `Job #${row.job_id}` : "—")];
        return (
          <div className="d-flex align-items-center gap-1 flex-wrap py-1" title={list.join(", ")}>
            <span className="text-break fw-medium text-dark">{list[0]}</span>
            {list.length > 1 && (
              <span
                className="badge bg-light text-primary border px-2 py-0 fw-semibold"
                style={{ fontSize: "11px", cursor: "pointer" }}
                onClick={() => setViewDetailsModal(row)}
              >
                +{list.length - 1} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Billing For Month",
      selector: (row) => {
        const bm = row.billing_month || row.billing_period_month || row.calc_json?.billing_month;
        if (!bm) return "—";
        const s = String(bm).trim();
        const parts = s.split("-");
        const monthNames = [
          "January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December",
        ];
        if ((parts.length === 2 || parts.length === 3) && /^\d{4}$/.test(parts[0])) {
          const monthIdx = parseInt(parts[1], 10) - 1;
          if (monthIdx >= 0 && monthIdx < 12) {
            return `${monthNames[monthIdx]} ${parts[0]}`;
          }
        }
        return s;
      },
      sortable: true,
      minWidth: "170px",
      cell: (row) => {
        const bm = row.billing_month || row.billing_period_month || row.calc_json?.billing_month;
        if (!bm) return <span className="text-muted small">—</span>;
        const s = String(bm).trim();
        const parts = s.split("-");
        const monthNames = [
          "January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December",
        ];
        let formatted = s;
        if ((parts.length === 2 || parts.length === 3) && /^\d{4}$/.test(parts[0])) {
          const monthIdx = parseInt(parts[1], 10) - 1;
          if (monthIdx >= 0 && monthIdx < 12) {
            formatted = `${monthNames[monthIdx]} ${parts[0]}`;
          }
        }
        return <span className="text-dark">{formatted}</span>;
      },
    },
    // {
    //   name: "Billing Period",
    //   selector: (row) => row.period_type || "—",
    //   sortable: true,
    //   minWidth: "150px",
    //   cell: (row) =>
    //     row.period_type ? (
    //       <span className="text-dark">{row.period_type}</span>
    //     ) : (
    //       <span className="text-muted">—</span>
    //     ),
    // },
    // {
    //   name: "Period Date",
    //   selector: (row) => formatPeriodDisplay(row.period_label || row.period_date),
    //   sortable: true,
    //   minWidth: "130px",
    //   cell: (row) => (
    //     <span className="text-dark">
    //       {formatPeriodDisplay(row.period_label || row.period_date)}
    //     </span>
    //   ),
    // },
    {
      name: "Model",
      selector: (row) => row.engagement_model,
      sortable: true,
      minWidth: "170px",
      cell: (row) => {
        const jobModels = [
          ...(Array.isArray(row.calc_json?.selected_jobs) ? row.calc_json.selected_jobs : []),
          ...(Array.isArray(row.calc_json?.selected_incomplete_jobs) ? row.calc_json.selected_incomplete_jobs : []),
        ]
          .map((j) => j.engagement_model || j.raw_job?.engagement_model)
          .filter(Boolean);
        const fallbackModels = String(row.engagement_model || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const uniqueModels = Array.from(new Set(jobModels.length > 0 ? jobModels : fallbackModels));
        const firstModel = uniqueModels[0] || row.engagement_model;
        return (
          <div className="py-2 d-flex flex-wrap align-items-center gap-1">
            {renderModelBadges(firstModel)}
            {uniqueModels.length > 1 && (
              <span
                className="badge bg-light text-primary border"
                style={{ fontSize: "10.5px", cursor: "pointer" }}
                title={uniqueModels.join(", ")}
                onClick={() => setViewDetailsModal(row)}
              >
                +{uniqueModels.length - 1} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Account Manager",
      selector: (row) => row.manager_name,
      sortable: true,
      minWidth: "160px",
      cell: (row) => (
        <div title={row.manager_name || "-"} className="text-break py-1">
          {row.manager_name || "-"}
        </div>
      ),
    },
    {
      name: "Gross Amount",
      selector: (row) => row.gross_amount,
      sortable: true,
      minWidth: "130px",
      cell: (row) => (
        <span className="text-dark fw-semibold">
          £{parseFloat(row.gross_amount || row.net_amount || 0).toFixed(2)}
        </span>
      ),
    },
    {
      name: "Discount",
      selector: (row) => row.discount_pct,
      sortable: true,
      minWidth: "110px",
      cell: (row) => {
        const pct = parseFloat(row.discount_pct) || 0;
        return pct > 0 ? (
          <span className="text-dark">{pct}% off</span>
        ) : (
          <span className="text-muted">—</span>
        );
      },
    },
    {
      name: "Net Amount",
      selector: (row) => row.net_amount,
      sortable: true,
      minWidth: "130px",
      cell: (row) => (
        <span className="text-dark fw-semibold">
          £{parseFloat(row.net_amount || 0).toFixed(2)}
        </span>
      ),
    },
    {
      name: "Credit Note Units",
      selector: (row) => (row.credit_note?.units != null ? row.credit_note.units : "-"),
      sortable: true,
      minWidth: "145px",
      cell: (row) => {
        const cnArr = Array.isArray(row.calc_json?.independent_credit_notes) &&
          row.calc_json.independent_credit_notes.length > 0
          ? row.calc_json.independent_credit_notes
          : row.credit_note ? [row.credit_note] : [];
        if (cnArr.length === 0 || cnArr[0]?.units == null) return <span className="text-muted">-</span>;
        const extraCount = cnArr.length - 1;
        return (
          <div className="d-flex flex-column align-items-start py-1">
            <span className="text-dark">{cnArr[0].units}</span>
            {extraCount > 0 && (
              <span className="badge bg-light text-secondary border mt-1" style={{ fontSize: "10.5px", fontWeight: 600 }}>
                +{extraCount} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Credit Note Value (£)",
      selector: (row) =>
        row.credit_note?.value != null ? parseFloat(row.credit_note.value).toFixed(2) : "-",
      sortable: true,
      minWidth: "165px",
      cell: (row) => {
        const cnArr = Array.isArray(row.calc_json?.independent_credit_notes) &&
          row.calc_json.independent_credit_notes.length > 0
          ? row.calc_json.independent_credit_notes
          : row.credit_note ? [row.credit_note] : [];
        if (cnArr.length === 0 || cnArr[0]?.value == null) return <span className="text-muted">-</span>;
        const extraCount = cnArr.length - 1;
        return (
          <div className="d-flex flex-column align-items-start py-1">
            <span className="text-dark">£{parseFloat(cnArr[0].value).toFixed(2)}</span>
            {extraCount > 0 && (
              <span className="badge bg-light text-secondary border mt-1" style={{ fontSize: "10.5px", fontWeight: 600 }}>
                +{extraCount} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Credit Note VAT (%)",
      selector: (row) =>
        row.credit_note?.vat_percent != null ? `${row.credit_note.vat_percent}%` : "-",
      sortable: true,
      minWidth: "155px",
      cell: (row) => {
        const cnArr = Array.isArray(row.calc_json?.independent_credit_notes) &&
          row.calc_json.independent_credit_notes.length > 0
          ? row.calc_json.independent_credit_notes
          : row.credit_note ? [row.credit_note] : [];
        if (cnArr.length === 0 || cnArr[0]?.vat_percent == null) return <span className="text-muted">-</span>;
        const extraCount = cnArr.length - 1;
        return (
          <div className="d-flex flex-column align-items-start py-1">
            <span className="text-dark">{cnArr[0].vat_percent}%</span>
            {extraCount > 0 && (
              <span className="badge bg-light text-secondary border mt-1" style={{ fontSize: "10.5px", fontWeight: 600 }}>
                +{extraCount} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Credit Note Total Credit",
      selector: (row) => {
        const cnArr = Array.isArray(row.calc_json?.independent_credit_notes) &&
          row.calc_json.independent_credit_notes.length > 0
          ? row.calc_json.independent_credit_notes
          : row.credit_note
            ? [row.credit_note]
            : [];
        if (cnArr.length === 0) return "-";
        const total = cnArr.reduce((sum, cn) => sum + (Number(cn?.total_credit) || 0), 0);
        return total.toFixed(2);
      },
      sortable: true,
      minWidth: "180px",
      cell: (row) => {
        const cnArr = Array.isArray(row.calc_json?.independent_credit_notes) &&
          row.calc_json.independent_credit_notes.length > 0
          ? row.calc_json.independent_credit_notes
          : row.credit_note
            ? [row.credit_note]
            : [];
        if (cnArr.length === 0 || cnArr[0]?.total_credit == null) {
          return <span className="text-muted">-</span>;
        }
        const firstVal = parseFloat(cnArr[0].total_credit).toFixed(2);
        const extraCount = cnArr.length - 1;
        return (
          <div className="d-flex flex-column align-items-start py-1">
            <span className="text-info fw-semibold">£{firstVal}</span>
            {extraCount > 0 && (
              <span
                className="badge bg-light text-secondary border mt-1"
                style={{ fontSize: "10.5px", fontWeight: 600 }}
              >
                +{extraCount} more
              </span>
            )}
          </div>
        );
      },
    },
    {
      name: "Credit Note Description",
      selector: (row) => row.credit_note?.description || "-",
      omit: true,
    },
    {
      name: "Credit Note Reference",
      selector: (row) => row.credit_note?.reference || "-",
      omit: true,
    },
    {
      name: "Status",
      selector: (row) => {
        const st = (row.status || "").toLowerCase().trim();
        if (st === "draft") return "Draft";
        if (st === "submit" || st === "submitted" || st === "submitted for approval" || st === "pending") return "Submit";
        if (st === "approved" || st === "sent to credit control" || st === "pending credit control approval") return "Approved";
        if (st === "return" || st === "returned" || st === "rejected") return "Returned";
        if (st === "billed" || st === "invoiced") return "Billed";
        return row.status || "Submit";
      },
      sortable: true,
      minWidth: "160px",
      cell: (row) => {
        const st = (row.status || "").toLowerCase().trim();
        let label = row.status || "Submit";
        if (st === "draft") label = "Draft";
        else if (st === "submit" || st === "submitted" || st === "submitted for approval" || st === "pending") label = "Submit";
        else if (st === "approved" || st === "sent to credit control" || st === "pending credit control approval") label = "Approved";
        else if (st === "return" || st === "returned" || st === "rejected") label = "Returned";
        else if (st === "billed" || st === "invoiced") label = "Billed";
        return <span className="text-dark fw-medium">{label}</span>;
      },
    },
    {
      name: "Action",
      selector: (row) => {
        const st = (row.status || "").toLowerCase();
        if (st.includes("return")) {
          return `Returned by ${row.returned_by_name || "Manager"}`;
        }
        if (st.includes("reject")) {
          return `Rejected by ${row.returned_by_name || row.manager_name || "Manager"}`;
        }
        const isApproved = st.includes("approved") || st.includes("credit control") || st === "invoiced";
        if (isApproved) {
          return `Approved by ${row.manager_name || "Manager"}`;
        }
        return "—";
      },
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => {
        const st = (row.status || "").toLowerCase();
        if (st.includes("return")) {
          const name = row.returned_by_name || "Manager";
          return (
            <div className="d-flex flex-column gap-1 py-1 align-items-start">
              <span
                className="badge px-2 py-0 fw-semibold text-nowrap"
                style={{
                  backgroundColor: "#ffebee",
                  color: "#c62828",
                  border: "1px solid #ffcdd2",
                  fontSize: "10.5px",
                  lineHeight: "16px",
                }}
              >
                Returned by
              </span>
              <span className="text-dark fw-medium" title={name} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                {name}
              </span>
            </div>
          );
        }
        if (st.includes("reject")) {
          const name = row.returned_by_name || row.manager_name || "Manager";
          return (
            <div className="d-flex flex-column gap-1 py-1 align-items-start">
              <span
                className="badge px-2 py-0 fw-semibold text-nowrap"
                style={{
                  backgroundColor: "#ffebee",
                  color: "#c62828",
                  border: "1px solid #ffcdd2",
                  fontSize: "10.5px",
                  lineHeight: "16px",
                }}
              >
                Rejected by
              </span>
              <span className="text-dark fw-medium" title={name} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                {name}
              </span>
            </div>
          );
        }
        const isApproved = st.includes("approved") || st.includes("credit control") || st === "invoiced";
        if (isApproved) {
          const name = row.manager_name || "Manager";
          return (
            <div className="d-flex flex-column gap-1 py-1 align-items-start">
              <span
                className="badge px-2 py-0 fw-semibold text-nowrap"
                style={{
                  backgroundColor: "#e8f5e9",
                  color: "#2e7d32",
                  border: "1px solid #c8e6c9",
                  fontSize: "10.5px",
                  lineHeight: "16px",
                }}
              >
                Approved by
              </span>
              <span className="text-dark fw-medium" title={name} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                {name}
              </span>
            </div>
          );
        }
        return <span className="text-muted small">—</span>;
      },
    },
    {
      name: "Action Date",
      selector: (row) => {
        const st = (row.status || "").toLowerCase();
        if (st.includes("return") && row.returned_at) {
          return convertDate1(row.returned_at);
        }
        const isApproved = st.includes("approved") || st.includes("credit control") || st === "invoiced";
        return isApproved && row.manager_approved_at ? convertDate1(row.manager_approved_at) : "—";
      },
      sortable: true,
      minWidth: "140px",
      cell: (row) => {
        const st = (row.status || "").toLowerCase();
        if (st.includes("return") && row.returned_at) {
          return (
            <div title={row.returned_at} className="text-dark fw-medium text-nowrap" style={{ whiteSpace: "nowrap" }}>
              {convertDate1(row.returned_at)}
            </div>
          );
        }
        const isApproved = st.includes("approved") || st.includes("credit control") || st === "invoiced";
        if (isApproved && row.manager_approved_at) {
          return (
            <div title={row.manager_approved_at} className="text-dark fw-medium text-nowrap" style={{ whiteSpace: "nowrap" }}>
              {convertDate1(row.manager_approved_at)}
            </div>
          );
        }
        return <span className="text-muted small">—</span>;
      },
    },
    {
      name: "Save Date",
      selector: (row) => row.save_date ? convertDate1(row.save_date) : "",
      sortable: true,
      minWidth: "140px",
      cell: (row) => (
        <div title={row.save_date || "-"} className="text-muted text-nowrap" style={{ whiteSpace: "nowrap" }}>
          {row.save_date ? convertDate1(row.save_date) : "—"}
        </div>
      ),
    },
    {
      name: "Submit Date",
      selector: (row) => row.submit_date ? convertDate1(row.submit_date) : "",
      sortable: true,
      minWidth: "140px",
      cell: (row) => (
        <div title={row.submit_date || "-"} className="text-muted text-nowrap" style={{ whiteSpace: "nowrap" }}>
          {row.submit_date ? convertDate1(row.submit_date) : "—"}
        </div>
      ),
    },
    {
      name: "Actions",
      minWidth: "220px",
      width: "220px",
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      cell: (row) => {
        const currentStaffId = Number(staffDetails?.id);
        const isSubmitter = Number(row.submitted_by) === currentStaffId;
        const isDesignatedManager = Number(row.manager_id) === currentStaffId;
        const isAccountManager = Number(row.account_manager_id) === currentStaffId;
        // User can take manager actions (Approve, Edit, Return) if they are Admin, designated manager, account manager,
        // or in the manager hierarchy chain (row.can_manage flag from backend).
        // If a user is purely the submitter without management authority, they only see the View button.
        const canManage = Boolean(
          isAdmin ||
          row.can_manage === 1 ||
          row.can_manage === true ||
          isDesignatedManager ||
          isAccountManager
        );

        return (
          <div className="d-flex align-items-center justify-content-start gap-1">
            {/* View Snapshot / Details Modal (Visible to Submitter, Manager, and Admin) */}
            <button
              type="button"
              className="view-icon rounded-pills border-primary"
              title="View Calculation Snapshot"
              onClick={() => setViewDetailsModal(row)}
            >
              <i className="ti-eye text-primary" />
            </button>

            {/* Edit in Submit Billing Screen:
                1) When Draft: visible to the Submitter or Admin
                2) When Pending Manager Approval: visible to Manager/Admin with management rights
                3) When Returned: ONLY visible to the user who submitted the bill (isSubmitter), or Admin */}
            {((row.status === "Draft" && (isSubmitter || isAdmin)) ||
              (canManage && (row.status === "Submitted for Approval" || row.status === "Submitted for Approval")) ||
              (row.status === "Returned" && (isSubmitter || isAdmin))) && (
                <button
                  type="button"
                  className="edit-icon rounded-pills border-warning"
                  title={row.status === "Draft" ? "Edit & Submit Draft" : row.status === "Returned" ? "Edit and Re-submit Returned Bill" : "Edit Submission"}
                  onClick={() => openEditModal(row)}
                >
                  <i className="ti-pencil-alt text-warning" />
                </button>
              )}

            {/* Manager Approve (Only when user has management rights and no rows are bulk-selected) */}
            {canManage && (row.status === "Submitted for Approval" || row.status === "Submitted for Approval") && selectedApprovalIds.length === 0 && (
              <button
                type="button"
                className="add-icon rounded-pills"
                title="Approve Submission"
                onClick={() => handleApprove(row.id)}
              >
                <i className="ti-check text-success" />
              </button>
            )}

            {/* Return / Revert for correction with message (Only when user has management rights and no rows are bulk-selected) */}
            {canManage && (row.status === "Submitted for Approval" || row.status === "Submitted for Approval") && selectedApprovalIds.length === 0 && (
              <button
                type="button"
                className="delete-icon rounded-pills"
                title="Revert / Return for correction"
                onClick={() => handleReturnClick(row)}
              >
                <i className="ti-back-left text-danger" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  // Calculated values for Edit Modal
  const editGrossNum = parseFloat(editGross) || 0;
  const editDiscPctNum = Math.min(100, Math.max(0, parseFloat(editDiscountPct) || 0));
  const editDiscAmtNum = (editGrossNum * editDiscPctNum) / 100;
  const editNetNum = Math.max(0, editGrossNum - editDiscAmtNum);

  return (
    <div>
      <div className="container-fluid">
        <BillingHeader activeTab="approvals" />

        <div className="report-data mt-4">
          <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <div>
              <h5 className="fw-bold mb-1 text-dark">
                {isAdmin
                  ? "Manager Approvals Queue (All Teams)"
                  : "Awaiting Your Approval (Your Team Submissions)"}
              </h5>
              <p className="text-muted small mb-0">
                Review and approve billing submissions entered by team members before they go to Credit Control.
              </p>
            </div>
            {selectedApprovalIds.length > 0 && (
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-info text-white d-flex align-items-center gap-2"
                  onClick={handleApproveSelected}
                >
                  <CheckCircle size={16} /> Approve Selected ({selectedApprovalIds.length})
                </button>
                <button
                  type="button"
                  className="btn btn-outline-danger rounded-pill d-flex align-items-center gap-2"
                  onClick={handleRejectSelected}
                >
                  <RotateCcw size={16} /> Return Selected ({selectedApprovalIds.length})
                </button>
              </div>
            )}

          </div>

          <BillingDatatable
            columns={approvalsColumns}
            data={statusFilter === "all" ? submissions : submissions.filter(s => {
              const st = (s.status || "").toLowerCase();
              if (statusFilter === "pending") return (st === "submitted for approval" || st === "Submitted for Approval") || st === "pending";
              if (statusFilter === "approved") return st.includes("approved") || st.includes("credit control");
              if (statusFilter === "returned") return st.includes("return");
              return true;
            })}
            loading={loading}
            title="Submissions Awaiting Manager Approval"
            exportFileName="Submissions_Awaiting_Approval"
            expandJobsOnExport={true}
          />
        </div>
      </div>

      {/* Snapshot / Details Modal */}
      <CommanModal
        isOpen={!!viewDetailsModal}
        handleClose={() => setViewDetailsModal(null)}
        setIsOpen={() => setViewDetailsModal(null)}
        hideFooter={true}
        title="Billing Submission Details & Snapshot"
        size="lg"
      >
        {viewDetailsModal && (
          <div className="p-3">
            {/* Meta Information Card */}
            <div
              className="p-3 rounded-3 mb-3 border"
              style={{ backgroundColor: "#f8fafd", borderColor: "#e2ecf5" }}
            >
              <div className="row g-3">
                <div className="col-md-6">
                  <span className="text-muted small text-uppercase fw-semibold" style={{ fontSize: "11px", letterSpacing: "0.5px" }}>
                    Customer / Practice
                  </span>
                  <div className="fw-bold text-dark fs-14 mt-1">
                    {viewDetailsModal.customer_name || "-"}
                  </div>
                </div>
                <div className="col-md-6">
                  <span className="text-muted small text-uppercase fw-semibold" style={{ fontSize: "11px", letterSpacing: "0.5px" }}>
                    Save Date
                  </span>
                  <div className="text-muted fs-13 mt-1">
                    {viewDetailsModal.save_date ? convertDate1(viewDetailsModal.save_date) : "—"}
                  </div>
                </div>
                <div className="col-md-6">
                  <span className="text-muted small text-uppercase fw-semibold" style={{ fontSize: "11px", letterSpacing: "0.5px" }}>
                    Submit Date
                  </span>
                  <div className="text-muted fs-13 mt-1">
                    {viewDetailsModal.submit_date ? convertDate1(viewDetailsModal.submit_date) : "—"}
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Jobs Aligned Table */}
            {(() => {
              const completedJobs = Array.isArray(viewDetailsModal.calc_json?.selected_jobs)
                ? viewDetailsModal.calc_json.selected_jobs.map((j) => ({ ...j, _isIncomplete: false }))
                : [];
              const incompleteJobs = Array.isArray(viewDetailsModal.calc_json?.selected_incomplete_jobs)
                ? viewDetailsModal.calc_json.selected_incomplete_jobs.map((j) => ({ ...j, _isIncomplete: true }))
                : [];
              const allJobs = [...completedJobs, ...incompleteJobs];
              if (allJobs.length === 0) return null;

              const billingPeriod = viewDetailsModal.period_type || viewDetailsModal.periodType || "—";
              const periodDate = formatPeriodDisplay(viewDetailsModal.period_label || viewDetailsModal.periodLabel || viewDetailsModal.period_date) || "—";

              return (
                <div className="mb-3">
                  <h6 className="fw-bold text-dark mb-2 fs-14">Jobs Breakdown</h6>
                  <div className="table-responsive rounded border" style={{ maxHeight: "280px", overflowY: "auto", overflowX: "auto" }}>
                    <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: "12.5px", minWidth: "950px" }}>
                      <thead style={{ backgroundColor: "#f1f5f9", position: "sticky", top: 0, zIndex: 1 }}>
                        <tr>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Client Name</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Service Name</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Job ID</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Engagement Model</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Budgeted Hours</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Billing Period</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Period Date</th>
                          <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px", whiteSpace: "nowrap" }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allJobs.map((j, idx) => {
                          const r = j.raw_job || {};
                          const hrs = j.budgeted_hours ?? r.total_hours ?? r.budgeted_hours ?? "—";
                          const statusTxt = r.status_name || (j._isIncomplete ? "Incomplete" : "Completed");
                          const rawEm = r.engagement_model_name || r.engagement_model || "";
                          const emMap = {
                            percentage_model: "Percentage Model",
                            fte_dedicated_staffing: "FTE / Dedicated Staffing",
                            adhoc_payg_hourly: "Adhoc / PAYG Hourly",
                            customised_pricing: "Customised Pricing",
                          };
                          const emLabel = emMap[String(rawEm).toLowerCase()] || rawEm || "—";
                          return (
                            <tr key={`${j.value || idx}-${j._isIncomplete ? "inc" : "cmp"}`}>
                              <td className="px-3 py-2">{r.client_name || viewDetailsModal.client_name || "—"}</td>
                              <td className="px-3 py-2">{r.service_name || viewDetailsModal.service_name || "—"}</td>
                              <td className="px-3 py-2 fw-medium" style={{ whiteSpace: "nowrap" }}>{r.job_code_id || j.label || "—"}</td>
                              <td className="px-3 py-2" style={{ whiteSpace: "nowrap" }}>{emLabel}</td>
                              <td className="px-3 py-2 fw-semibold" style={{ whiteSpace: "nowrap" }}>{hrs}</td>
                              <td className="px-3 py-2" style={{ whiteSpace: "nowrap" }}>{billingPeriod}</td>
                              <td className="px-3 py-2" style={{ whiteSpace: "nowrap" }}>{periodDate}</td>
                              <td className="px-3 py-2" style={{ whiteSpace: "nowrap" }}>
                                <span className={`badge ${j._isIncomplete ? "bg-warning text-dark" : "bg-success text-white"}`} style={{ fontSize: "11px" }}>
                                  {statusTxt}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* Credit Note Details Accordion */}
            {(() => {
              const cnArr = Array.isArray(viewDetailsModal.calc_json?.independent_credit_notes) &&
                viewDetailsModal.calc_json.independent_credit_notes.length > 0
                ? viewDetailsModal.calc_json.independent_credit_notes
                : viewDetailsModal.calc_json?.independent_credit_note
                  ? [viewDetailsModal.calc_json.independent_credit_note]
                  : viewDetailsModal.credit_note
                    ? [viewDetailsModal.credit_note]
                    : [];
              if (cnArr.length === 0) return null;
              return (
                <div className="mb-3">
                  <div className="rounded-3 border bg-white overflow-hidden" style={{ borderColor: "#e2e8f0" }}>
                    <div className="px-3 py-3 border-bottom bg-white" style={{ borderColor: "#e2e8f0" }}>
                      <h6 className="fw-bold text-dark mb-0" style={{ fontSize: "15px" }}>
                        Credit Note Details ({cnArr.length})
                      </h6>
                      <div className="text-muted mt-1" style={{ fontSize: "12px" }}>
                        Click any row to expand
                      </div>
                    </div>
                    <div>
                      {cnArr.map((cn, idx) => (
                        <details
                          key={cn?.id || idx}
                          className={idx > 0 ? "border-top" : ""}
                          style={{ borderColor: "#e2e8f0" }}
                        >
                          <summary
                            className="d-flex align-items-center justify-content-between px-3 py-3 bg-white"
                            style={{ cursor: "pointer", userSelect: "none", listStyle: "none" }}
                          >
                            <div className="d-flex align-items-center gap-2 overflow-hidden me-3">
                              <span
                                className="text-muted d-inline-flex align-items-center flex-shrink-0"
                                style={{ fontSize: "14px", lineHeight: 1 }}
                              >
                                ›
                              </span>
                              <span
                                className="fw-semibold flex-shrink-0"
                                style={{ fontSize: "12px", color: "#0284c7", letterSpacing: "0.2px" }}
                              >
                                CN-{String(idx + 1).padStart(2, "0")}
                              </span>
                              <span className="text-dark fw-medium text-truncate" style={{ fontSize: "13px" }}>
                                {cn?.description || "-"}
                              </span>
                            </div>
                            <div className="d-flex align-items-center gap-3 flex-shrink-0">
                              <span className="text-muted" style={{ fontSize: "12px" }}>
                                {cn?.vat_percent != null ? `${cn.vat_percent}% VAT` : "0% VAT"}
                              </span>
                              <span className="fw-bold text-dark" style={{ fontSize: "13.5px", fontVariantNumeric: "tabular-nums" }}>
                                {cn?.total_credit != null
                                  ? `£${parseFloat(cn.total_credit).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                  : "-"}
                              </span>
                            </div>
                          </summary>
                          <div className="border-top" style={{ borderColor: "#e2e8f0" }}>
                            <div className="row g-0 text-center border-bottom" style={{ backgroundColor: "#f8fafc", borderColor: "#e2e8f0" }}>
                              <div className="col-3 py-2 px-3 border-end" style={{ borderColor: "#e2e8f0" }}>
                                <div className="text-secondary text-uppercase fw-semibold" style={{ fontSize: "10.5px", letterSpacing: "0.4px" }}>Units</div>
                                <div className="fw-bold text-dark mt-1" style={{ fontSize: "13px" }}>
                                  {cn?.units != null ? cn.units : "-"}
                                </div>
                              </div>
                              <div className="col-3 py-2 px-3 border-end" style={{ borderColor: "#e2e8f0" }}>
                                <div className="text-secondary text-uppercase fw-semibold" style={{ fontSize: "10.5px", letterSpacing: "0.4px" }}>Value (£)</div>
                                <div className="fw-bold text-dark mt-1" style={{ fontSize: "13px" }}>
                                  {cn?.value != null ? `£${parseFloat(cn.value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "-"}
                                </div>
                              </div>
                              <div className="col-3 py-2 px-3 border-end" style={{ borderColor: "#e2e8f0" }}>
                                <div className="text-secondary text-uppercase fw-semibold" style={{ fontSize: "10.5px", letterSpacing: "0.4px" }}>VAT (%)</div>
                                <div className="fw-bold text-dark mt-1" style={{ fontSize: "13px" }}>
                                  {cn?.vat_percent != null ? `${cn.vat_percent}%` : "-"}
                                </div>
                              </div>
                              <div className="col-3 py-2 px-3">
                                <div className="text-secondary text-uppercase fw-semibold" style={{ fontSize: "10.5px", letterSpacing: "0.4px" }}>Total Credit (£)</div>
                                <div className="fw-bold text-dark mt-1" style={{ fontSize: "13px" }}>
                                  {cn?.total_credit != null ? `£${parseFloat(cn.total_credit).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "-"}
                                </div>
                              </div>
                            </div>
                            <div className="p-3 d-flex flex-column gap-2 bg-white">
                              <div className="rounded-2 p-2 px-3" style={{ backgroundColor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                                <div className="fw-semibold text-secondary mb-1" style={{ fontSize: "11.5px" }}>Description</div>
                                <div className="text-dark" style={{ fontSize: "13px", lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                                  {cn?.description || "-"}
                                </div>
                              </div>
                              <div className="rounded-2 p-2 px-3" style={{ backgroundColor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                                <div className="fw-semibold text-secondary mb-1" style={{ fontSize: "11.5px" }}>Reference</div>
                                <div className="text-dark" style={{ fontSize: "13px", lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                                  {cn?.reference || "-"}
                                </div>
                              </div>
                            </div>
                          </div>
                        </details>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Breakdown per model if structured */}
            {viewDetailsModal.calc_json && typeof viewDetailsModal.calc_json === "object" ? (
              <div className="mb-3">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <h6 className="fw-bold text-dark mb-0 fs-14">Calculation Breakdown</h6>
                </div>
                <div className="table-responsive rounded border">
                  <table className="table table-sm align-middle mb-0">
                    <thead style={{ backgroundColor: "#f1f5f9" }}>
                      <tr>
                        <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11.5px", width: "170px" }}>Model</th>
                        <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11.5px" }}>Details</th>
                        <th className="py-2 px-3 text-secondary text-uppercase text-end" style={{ fontSize: "11.5px", width: "130px" }}>Subtotal (£)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewDetailsModal.calc_json.adhoc && (Number(viewDetailsModal.calc_json.adhoc.hours) > 0 || Number(viewDetailsModal.calc_json.adhoc.total) > 0) && (
                        <tr>
                          <td className="px-3 py-2">
                            <span
                              className="badge px-2 py-1 fw-bold"
                              style={{
                                backgroundColor: "#e8f1fc",
                                color: "#0d5ca8",
                                border: "1px solid #b6d4f7",
                                fontSize: "11.5px",
                              }}
                            >
                              Adhoc / Hourly
                            </span>
                          </td>
                          <td className="px-3 py-2 text-dark fs-13">
                            <span className="fw-semibold text-capitalize">
                              {(viewDetailsModal.calc_json.adhoc.role || "Standard").replace(/_/g, " ")}
                            </span>
                            <span className="text-muted mx-1">—</span>
                            <span>{viewDetailsModal.calc_json.adhoc.hours || 0} hrs @ £{parseFloat(viewDetailsModal.calc_json.adhoc.rate || 0).toFixed(2)}/hr</span>
                          </td>
                          <td className="px-3 py-2 text-end fw-bold text-dark fs-13">
                            £{parseFloat(viewDetailsModal.calc_json.adhoc.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      )}
                      {viewDetailsModal.calc_json.fte && (Number(viewDetailsModal.calc_json.fte.total) > 0 || [viewDetailsModal.calc_json.fte.accountants, viewDetailsModal.calc_json.fte.bookkeepers, viewDetailsModal.calc_json.fte.payroll, viewDetailsModal.calc_json.fte.tax, viewDetailsModal.calc_json.fte.admin].some(v => Number(v) > 0)) && (
                        <tr>
                          <td className="px-3 py-2">
                            <span
                              className="badge px-2 py-1 fw-bold"
                              style={{
                                backgroundColor: "#eaf7ee",
                                color: "#137333",
                                border: "1px solid #b7e1cd",
                                fontSize: "11.5px",
                              }}
                            >
                              FTE Staffing
                            </span>
                          </td>
                          <td className="px-3 py-2 text-dark fs-13">
                            {(() => {
                              const roles = [
                                { label: "Accountants", qty: viewDetailsModal.calc_json.fte.accountants, fee: viewDetailsModal.calc_json.fte.fee_per_accountant },
                                { label: "Bookkeepers", qty: viewDetailsModal.calc_json.fte.bookkeepers, fee: viewDetailsModal.calc_json.fte.fee_per_bookkeeper },
                                { label: "Payroll", qty: viewDetailsModal.calc_json.fte.payroll, fee: viewDetailsModal.calc_json.fte.fee_per_payroll },
                                { label: "Tax", qty: viewDetailsModal.calc_json.fte.tax, fee: viewDetailsModal.calc_json.fte.fee_per_tax },
                                { label: "Admin", qty: viewDetailsModal.calc_json.fte.admin, fee: viewDetailsModal.calc_json.fte.fee_per_admin },
                              ].filter((r) => Number(r.qty) > 0);

                              if (roles.length > 0) {
                                return (
                                  <span>
                                    {roles.map((r, idx) => (
                                      <span key={idx} className="badge bg-light text-dark border me-1">
                                        {r.label}: <strong>{r.qty}</strong>
                                        {Number(r.fee) > 0 && <span className="text-muted ms-1">(@ £{parseFloat(r.fee).toFixed(2)})</span>}
                                      </span>
                                    ))}
                                  </span>
                                );
                              }
                              return <span className="text-muted">Dedicated FTE Resource Allocation</span>;
                            })()}
                          </td>
                          <td className="px-3 py-2 text-end fw-bold text-dark fs-13">
                            £{parseFloat(viewDetailsModal.calc_json.fte.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      )}
                      {viewDetailsModal.calc_json.percentage && (Number(viewDetailsModal.calc_json.percentage.total) > 0 || Number(viewDetailsModal.calc_json.percentage.base) > 0 || (Array.isArray(viewDetailsModal.calc_json.percentage.items) && viewDetailsModal.calc_json.percentage.items.some(it => Number(it.base) > 0 || Number(it.subtotal) > 0))) && (
                        <tr>
                          <td className="px-3 py-2">
                            <span
                              className="badge px-2 py-1 fw-bold"
                              style={{
                                backgroundColor: "#e1f5fe",
                                color: "#0277bd",
                                border: "1px solid #81d4fa",
                                fontSize: "11.5px",
                              }}
                            >
                              Percentage Model
                            </span>
                          </td>
                          <td className="px-3 py-2 text-dark fs-13">
                            {Array.isArray(viewDetailsModal.calc_json.percentage.items) && viewDetailsModal.calc_json.percentage.items.length > 0 ? (
                              <div className="d-flex flex-column gap-1">
                                {viewDetailsModal.calc_json.percentage.items
                                  .filter((it) => it.base > 0 || it.subtotal > 0)
                                  .map((it, idx) => (
                                    <div key={idx} className="d-flex justify-content-between align-items-center">
                                      <span className="fw-medium">{it.label || it.key}:</span>
                                      <span className="text-muted small">
                                        Base £{parseFloat(it.base || 0).toFixed(2)} @ {it.pct}% = £{parseFloat(it.subtotal || 0).toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                              </div>
                            ) : (
                              <span>
                                Base: £{parseFloat(viewDetailsModal.calc_json.percentage.base || 0).toFixed(2)} @ {viewDetailsModal.calc_json.percentage.pct || 0}%
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-end fw-bold text-dark fs-13">
                            £{parseFloat(viewDetailsModal.calc_json.percentage.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      )}
                      {viewDetailsModal.calc_json.customised && (Number(viewDetailsModal.calc_json.customised.count) > 0 || Number(viewDetailsModal.calc_json.customised.total) > 0) && (
                        <tr>
                          <td className="px-3 py-2">
                            <span
                              className="badge px-2 py-1 fw-bold"
                              style={{
                                backgroundColor: "#fff4e5",
                                color: "#b76e00",
                                border: "1px solid #ffd599",
                                fontSize: "11.5px",
                              }}
                            >
                              Customised Pricing
                            </span>
                          </td>
                          <td className="px-3 py-2 text-dark fs-13">
                            <span>
                              <strong>{viewDetailsModal.calc_json.customised.count || 0}</strong> {Number(viewDetailsModal.calc_json.customised.count) === 1 ? "Job" : "Jobs"}
                              <span className="text-muted mx-1">@</span>
                              £{parseFloat(viewDetailsModal.calc_json.customised.costPerJob || 0).toFixed(2)}/Job
                            </span>
                          </td>
                          <td className="px-3 py-2 text-end fw-bold text-dark fs-13">
                            £{parseFloat(viewDetailsModal.calc_json.customised.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {/* Revenue Split / Contributors */}
            {viewDetailsModal.contributors && viewDetailsModal.contributors.length > 0 && (
              <div className="mb-3">
                <h6 className="fw-bold text-dark mb-2 fs-14">Revenue Allocation</h6>
                <div className="table-responsive rounded border">
                  <table className="table table-sm align-middle mb-0">
                    <thead style={{ backgroundColor: "#f8fafc" }}>
                      <tr>
                        <th className="py-2 px-3 text-secondary text-uppercase" style={{ fontSize: "11px" }}>Contributor / Staff</th>
                        <th className="py-2 px-3 text-secondary text-uppercase text-center" style={{ fontSize: "11px", width: "120px" }}>Share %</th>
                        <th className="py-2 px-3 text-secondary text-uppercase text-end" style={{ fontSize: "11px", width: "140px" }}>Allocated Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewDetailsModal.contributors.map((c, i) => {
                        const contributorPct = parseFloat(c.pct || 0);
                        const netAmt = parseFloat(viewDetailsModal.net_amount || 0);
                        const contributorAmt = parseFloat(c.amount || 0) || ((netAmt * contributorPct) / 100);
                        return (
                          <tr key={i}>
                            <td className="px-3 py-2 fw-semibold text-dark fs-13">
                              {c.staff_name}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <span className="badge bg-light text-primary border px-2 py-1 fw-bold">
                                {contributorPct.toFixed(contributorPct % 1 === 0 ? 0 : 2)}%
                              </span>
                            </td>
                            <td className="px-3 py-2 text-end fw-bold text-dark fs-13">
                              £{contributorAmt.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Submitter Remark if available */}
            {viewDetailsModal.remark && (
              <div className="alert alert-info py-2 px-3 mb-3 border-info shadow-sm" style={{ backgroundColor: "#f0f9ff" }}>
                <div className="fw-bold fs-13 mb-1 text-info">
                  Submitter Remark:
                </div>
                <div className="small text-dark">{viewDetailsModal.remark}</div>
              </div>
            )}

            {/* Revert / Return Note if available */}
            {viewDetailsModal.return_note && (
              <div className="alert alert-danger py-2 px-3 mb-3 border-danger shadow-sm">
                <div className="fw-bold fs-13 mb-1 d-flex align-items-center gap-1 text-danger">
                  <RotateCcw size={14} /> Revert / Return Note:
                </div>
                <div className="small text-dark">{viewDetailsModal.return_note}</div>
              </div>
            )}

            {/* Grand Total & Discount Card */}
            <div
              className="rounded-3 p-3 border"
              style={{ backgroundColor: "#f8fafc", borderColor: "#e2e8f0" }}
            >
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="text-secondary small fw-medium">Gross Billable Amount:</span>
                <span className="fw-semibold text-dark fs-14">
                  £{parseFloat(viewDetailsModal.gross_amount || viewDetailsModal.net_amount || 0).toFixed(2)}
                </span>
              </div>
              {parseFloat(viewDetailsModal.discount_pct || 0) > 0 && (
                <div className="d-flex justify-content-between align-items-center mb-2 text-danger">
                  <span className="small fw-medium">
                    Discount ({parseFloat(viewDetailsModal.discount_pct)}%):
                  </span>
                  <span className="fw-semibold fs-14">
                    - £{parseFloat(viewDetailsModal.discount_amt || 0).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="d-flex justify-content-between align-items-center pt-2 border-top mt-2">
                <span className="fw-bold text-dark fs-15">Net Billable Amount:</span>
                <span className="fs-4 fw-bold text-info">
                  £{parseFloat(viewDetailsModal.net_amount || 0).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </CommanModal>

      {/* Edit Submission Modal for Approver / Manager */}
      <CommanModal
        isOpen={!!editingSubmission}
        setIsOpen={() => setEditingSubmission(null)}
        title={`Edit Billing Figures — #${editingSubmission?.id || ""}`}
        size="lg"
      >
        {editingSubmission && (
          <div className="p-3">
            <div className="alert alert-info py-2 px-3 small mb-3">
              <strong>Client:</strong> {editingSubmission.client_name || "-"} |{" "}
              <strong>Service:</strong> {editingSubmission.service_name || "-"} |{" "}
              <strong>Period:</strong>{" "}
              {editingSubmission.period_type ? (
                <span className="badge bg-light text-primary border me-1 fw-semibold">
                  {editingSubmission.period_type}
                </span>
              ) : null}
              <span>{formatPeriodDisplay(editingSubmission.period_label || editingSubmission.period_date)}</span>
            </div>

            <div className="row g-3 mb-3">
              {/* Gross Amount Input */}
              <div className="col-md-4">
                <label className="form-label text-muted small mb-1 fw-medium">
                  Gross Billable Amount (£)
                </label>
                <input
                  type="number" onWheel={(e) => e.target.blur()}
                  min="0"
                  step="0.01"
                  className="form-control rounded-pill"
                  value={editGross}
                  onChange={(e) => setEditGross(e.target.value)}
                />
              </div>

              {/* Discount % Input */}
              <div className="col-md-4">
                <label className="form-label text-muted small mb-1 fw-medium">
                  Discount % (Optional)
                </label>
                <div className="position-relative">
                  <input
                    type="number" onWheel={(e) => e.target.blur()}
                    min="0"
                    max="100"
                    step="any"
                    className="form-control rounded-pill pe-4"
                    value={editDiscountPct}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "") {
                        setEditDiscountPct("");
                        return;
                      }
                      const num = parseFloat(val);
                      if (num > 100) {
                        setEditDiscountPct("100");
                      } else if (num < 0) {
                        setEditDiscountPct("0");
                      } else {
                        setEditDiscountPct(val);
                      }
                    }}
                  />
                  <span
                    className="position-absolute end-0 top-50 translate-middle-y me-3 text-muted fw-bold"
                    style={{ pointerEvents: "none" }}
                  >
                    %
                  </span>
                </div>
              </div>

              {/* Calculated Net Amount */}
              <div className="col-md-4">
                <label className="form-label text-muted small mb-1 fw-medium">
                  Calculated Net Amount (£)
                </label>
                <input
                  type="text"
                  className="form-control rounded-pill bg-light fw-bold text-info"
                  readOnly
                  value={`£ ${editNetNum.toFixed(2)}`}
                />
              </div>
            </div>

            {/* Discount Summary Alert */}
            {editDiscPctNum > 0 && (
              <div className="text-muted small mb-3">
                Applied Discount: <strong className="text-danger">{editDiscPctNum}% (-£{editDiscAmtNum.toFixed(2)})</strong>
              </div>
            )}

            {/* Contributors Revenue Allocation */}
            {editContributors.length > 0 && (
              <div className="card border p-3 mb-3 bg-light">
                <h6 className="fw-semibold text-dark mb-2">Revenue Split Across Contributors</h6>
                {editContributors.map((c, idx) => (
                  <div key={idx} className="row g-2 align-items-center mb-2">
                    <div className="col-md-6">
                      <span className="fw-medium text-dark">{c.staff_name}</span>
                    </div>
                    <div className="col-md-4">
                      <div className="input-group input-group-sm">
                        <input
                          type="number" onWheel={(e) => e.target.blur()}
                          min="0"
                          max="100"
                          className="form-control"
                          value={c.pct}
                          onChange={(e) => {
                            const val = e.target.value;
                            let numVal = val;
                            if (val !== "") {
                              const parsed = parseFloat(val);
                              if (parsed > 100) numVal = "100";
                              else if (parsed < 0) numVal = "0";
                            }
                            setEditContributors((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, pct: numVal } : item
                              )
                            );
                          }}
                        />
                        <span className="input-group-text">%</span>
                      </div>
                    </div>
                    <div className="col-md-2 text-end text-muted small">
                      £{((editNetNum * (parseFloat(c.pct) || 0)) / 100).toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Reason for Edit */}
            <div className="mb-3">
              <label className="form-label text-muted small mb-1 fw-medium">
                Reason for Adjustment / Note
              </label>
              <textarea
                rows="2"
                className="form-control"
                placeholder="e.g. Adjusted agreed fee or applied promotional discount"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
            </div>

            {/* Modal Actions */}
            <div className="d-flex justify-content-end gap-2 pt-2 border-top">
              <button
                type="button"
                className="btn btn-secondary rounded-pill px-4"
                onClick={() => setEditingSubmission(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-info text-white rounded-pill px-4"
                onClick={handleSaveEdit}
              >
                Save Changes
              </button>
            </div>
          </div>
        )}
      </CommanModal>
    </div>
  );
};

export default BillingApprovals;
