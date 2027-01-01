import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BillingHeader from "./BillingHeader";
import BillingDatatable from "./BillingDatatable";
import { getSubmissionsForApprovalsApi, markSubmissionBilledApi, updateCreditControlRemarkApi, recordInvoicePaymentApi } from "../../../Services/Billing/BillingService";
import { convertDate1 } from "../../../Utils/Comman_function";
import CommanModal from "../../../Components/ExtraComponents/Modals/CommanModal";
import { Check, Eye, FileText, CheckCircle, Undo2, ShieldAlert, MessageSquare } from "lucide-react";
import sweatalert from "sweetalert2";
import { formatPeriodDisplay } from "./BillingApprovals";

const CreditControl = () => {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [readyToInvoiceList, setReadyToInvoiceList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewDetailsModal, setViewDetailsModal] = useState(null);
  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState([]);
  const billingMonth = "Sep-26";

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

  // Strictly check if current logged-in user is Super Admin or in allowed Staff IDs [56, 134, 38, 444]
  const isSuperAdmin = roleId === 1 || roleName === "superadmin" || localRole === "superadmin";
  const currentStaffId = Number(staffDetails?.id);
  const creditControlAllowedStaffIds = [56, 134, 38, 444];
  const canAccessCreditControl = isSuperAdmin || creditControlAllowedStaffIds.includes(currentStaffId);

  const getAuthToken = () => {
    try {
      const raw = localStorage.getItem("token");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return localStorage.getItem("token");
    }
  };

  const fetchCreditControlSubmissions = async () => {
    try {
      setLoading(true);
      const payload = {
        StaffUserId: staffDetails?.id || null,
        status: "all",
      };
      const res = await getSubmissionsForApprovalsApi(payload, getAuthToken());
      if (res && res.status && Array.isArray(res.data)) {
        // 1. Ready To Invoice: manager approved entries waiting to be billed
        const approvedForCredit = res.data.filter((s) => {
          const st = (s.status || "").toLowerCase();
          return st === "sent to credit control" || st === "pending credit control approval" || st === "approved" || st === "billed" || st === "invoiced";
        });
        setReadyToInvoiceList(approvedForCredit);
        setSelectedSubmissionIds((prev) => prev.filter((id) => approvedForCredit.some((item) => item.id === id)));

        // 2. Invoiced Register: entries that have been billed / invoiced
        const invoicedList = res.data
          .filter((s) => (s.status || "").toLowerCase() === "invoiced")
          .map((s) => {
            const today = new Date().toISOString().split("T")[0];
            const isOverdue = !s.paid_date && s.due_date && s.due_date < today;
            return {
              ...s,
              id: s.id,
              practice: s.customer_name || `Customer #${s.customer_id}`,
              client: s.client_name || `Client #${s.client_id}`,
              number: s.nomisma_bill_number || `INV-${s.id}`,
              billDate: s.nomisma_bill_date || s.submitted_at || null,
              dueDate: s.due_date || null,
              amount: parseFloat(s.net_amount || 0),
              currency: s.currency || "GBP",
              paidDate: s.paid_date || null,
              status: s.paid_date ? "Paid" : isOverdue ? "Overdue" : "Outstanding",
            };
          });
        setInvoices(invoicedList);
      } else {
        setReadyToInvoiceList([]);
        setInvoices([]);
      }
    } catch (err) {
      console.error("Error fetching credit control submissions:", err);
      setReadyToInvoiceList([]);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCreditControlSubmissions();
  }, []);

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
    if (parsed.fte && (parsed.fte.total || Object.values(parsed.fte).some((v) => v > 0))) {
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

  // Add / Edit Remark for a single row (read-only if already billed)
  const handleEditRemark = async (row) => {
    const isBilled = (row.status || "").toLowerCase() === "invoiced";
    if (isBilled) {
      await sweatalert.fire({
        title: "Credit Control Remark",
        text: row.credit_control_remark || "No remark added.",
        icon: "info",
        confirmButtonText: "Close",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    const { isConfirmed, value: remarkText } = await sweatalert.fire({
      title: "Credit Control Remark",
      text: `Add or update remark for ${row.client_name || "this submission"}`,
      input: "textarea",
      inputValue: row.credit_control_remark || "",
      inputPlaceholder: "Enter remark...",
      showCancelButton: true,
      confirmButtonText: "Save Remark",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#26bdf0",
    });

    if (isConfirmed) {
      try {
        const res = await updateCreditControlRemarkApi(
          {
            StaffUserId: staffDetails?.id || null,
            submission_id: row.id,
            credit_control_remark: remarkText || "",
          },
          getAuthToken()
        );
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "Saved!",
            text: "Remark updated successfully.",
            confirmButtonColor: "#26bdf0",
          });
          fetchCreditControlSubmissions();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not save remark.",
            confirmButtonColor: "#26bdf0",
          });
        }
      } catch (err) {
        console.error("Update remark error:", err);
      }
    }
  };

  // Mark as Billed (simple Yes/No confirmation)
  const handleGenerateBill = async (row) => {
    const today = new Date().toISOString().split("T")[0];
    const defaultBillNum = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { isConfirmed } = await sweatalert.fire({
      title: "Mark as Billed?",
      text: `Are you sure you want to mark ${row.client_name || "this submission"} (£${parseFloat(row.net_amount || 0).toFixed(2)}) as billed?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes",
      cancelButtonText: "No",
      confirmButtonColor: "#26bdf0",
    });

    if (isConfirmed) {
      try {
        const payload = {
          StaffUserId: staffDetails?.id || null,
          submission_id: row.id,
          billNumber: defaultBillNum,
          billDate: today,
        };

        const res = await markSubmissionBilledApi(payload, getAuthToken());
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "Marked as Billed!",
            text: "Submission has been marked as billed successfully.",
            confirmButtonColor: "#26bdf0",
          });
          setSelectedSubmissionIds((prev) => prev.filter((id) => id !== row.id));
          fetchCreditControlSubmissions();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not mark as billed.",
            confirmButtonColor: "#26bdf0",
          });
        }
      } catch (err) {
        console.error("Mark as billed error:", err);
      }
    }
  };

  // Bulk Generate Bill for selected rows
  const handleBulkGenerateBill = async () => {
    if (!selectedSubmissionIds.length) {
      sweatalert.fire({
        icon: "warning",
        title: "No Rows Selected",
        text: "Please select at least one row from Ready To Invoice table.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    const selectedRows = readyToInvoiceList.filter((r) => selectedSubmissionIds.includes(r.id));
    const totalAmount = selectedRows.reduce((acc, r) => acc + parseFloat(r.net_amount || 0), 0);
    const today = new Date().toISOString().split("T")[0];
    const defaultBillNum = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { isConfirmed, value: bulkRemark } = await sweatalert.fire({
      title: `Mark ${selectedRows.length} Item(s) as Billed?`,
      text: `Are you sure you want to mark ${selectedRows.length} selected submission(s) (£${totalAmount.toFixed(2)}) as billed?`,
      icon: "question",
      input: "textarea",
      inputLabel: "Remark (Optional)",
      inputPlaceholder: "Enter a remark to apply to all selected items...",
      showCancelButton: true,
      confirmButtonText: "Yes, Mark as Billed",
      cancelButtonText: "No",
      confirmButtonColor: "#26bdf0",
    });

    if (isConfirmed) {
      try {
        const payload = {
          StaffUserId: staffDetails?.id || null,
          submission_ids: selectedSubmissionIds,
          billNumber: defaultBillNum,
          billDate: today,
          credit_control_remark: bulkRemark && bulkRemark.trim() ? bulkRemark.trim() : null,
        };

        const res = await markSubmissionBilledApi(payload, getAuthToken());
        if (res && res.status) {
          sweatalert.fire({
            icon: "success",
            title: "Marked as Billed!",
            text: res.message || `${selectedRows.length} submission(s) marked as billed successfully.`,
            confirmButtonColor: "#26bdf0",
          });
          setSelectedSubmissionIds([]);
          fetchCreditControlSubmissions();
        } else {
          sweatalert.fire({
            icon: "error",
            title: "Failed",
            text: res?.message || "Could not mark selected submissions as billed.",
            confirmButtonColor: "#26bdf0",
          });
        }
      } catch (err) {
        console.error("Bulk mark as billed error:", err);
      }
    }
  };

  // Toggle Payment (Mark Paid / Undo)
  const handlePaymentToggle = async (row) => {
    try {
      const isCurrentlyPaid = !!row.paidDate;
      const today = new Date().toISOString().split("T")[0];

      if (!isCurrentlyPaid) {
        const { value: paidDate, isConfirmed } = await sweatalert.fire({
          title: "Record Payment",
          html: `<p class="text-muted small mb-2">Marking Invoice <b>#${row.number}</b> as Paid. Select payment date:</p>`,
          input: "date",
          inputValue: today,
          showCancelButton: true,
          confirmButtonText: "Confirm Payment",
          confirmButtonColor: "#0ab39c",
        });

        if (isConfirmed && paidDate) {
          const payload = {
            StaffUserId: staffDetails?.id || null,
            submission_id: row.id,
            paidDate: paidDate,
          };
          const res = await recordInvoicePaymentApi(payload, getAuthToken());
          if (res && res.status) {
            sweatalert.fire({
              icon: "success",
              title: "Payment Recorded!",
              text: `Invoice #${row.number} marked as Paid.`,
              confirmButtonColor: "#26bdf0",
            });
            fetchCreditControlSubmissions();
          }
        }
      } else {
        const confirm = await sweatalert.fire({
          title: "Undo Payment?",
          text: `Mark Invoice #${row.number} back to Outstanding?`,
          icon: "question",
          showCancelButton: true,
          confirmButtonText: "Yes, Undo",
          confirmButtonColor: "#f06548",
        });

        if (confirm.isConfirmed) {
          const payload = {
            StaffUserId: staffDetails?.id || null,
            submission_id: row.id,
            paidDate: null,
          };
          const res = await recordInvoicePaymentApi(payload, getAuthToken());
          if (res && res.status) {
            sweatalert.fire({
              icon: "success",
              title: "Payment Cleared",
              text: `Invoice #${row.number} status reverted to Outstanding.`,
              confirmButtonColor: "#26bdf0",
            });
            fetchCreditControlSubmissions();
          }
        }
      }
    } catch (err) {
      console.error("Payment toggle error:", err);
    }
  };

  // Ready To Invoice Datatable Columns matching Approvals standard
  const selectableReadyRows = readyToInvoiceList.filter(
    (r) => (r.status || "").toLowerCase() !== "invoiced"
  );
  const isAllReadySelected =
    selectableReadyRows.length > 0 &&
    selectedSubmissionIds.length === selectableReadyRows.length;
  const isIndeterminate = selectedSubmissionIds.length > 0 && !isAllReadySelected;

  const handleSelectAllToggle = () => {
    if (isAllReadySelected) {
      setSelectedSubmissionIds([]);
    } else {
      setSelectedSubmissionIds(selectableReadyRows.map((r) => r.id));
    }
  };

  const handleRowCheckboxToggle = (rowId) => {
    setSelectedSubmissionIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
    );
  };

  const readyColumns = [
    {
      name: (
        <div className="d-flex align-items-center justify-content-center w-100" title="Select All">
          <input
            type="checkbox"
            className="form-check-input mt-0 cursor-pointer"
            style={{ width: "16px", height: "16px", cursor: "pointer" }}
            checked={isAllReadySelected}
            ref={(el) => {
              if (el) el.indeterminate = isIndeterminate;
            }}
            onChange={handleSelectAllToggle}
          />
        </div>
      ),
      width: "55px",
      minWidth: "55px",
      sortable: false,
      ignoreRowClick: true,
      cell: (row) => {
        if ((row.status || "").toLowerCase() === "invoiced") return null;
        return (
          <div className="d-flex align-items-center justify-content-center w-100">
            <input
              type="checkbox"
              className="form-check-input mt-0 cursor-pointer"
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
              checked={selectedSubmissionIds.includes(row.id)}
              onChange={() => handleRowCheckboxToggle(row.id)}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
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
      selector: (row) => row.customer_name || row.practice,
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => (
        <div
          title={row.customer_name || row.practice || `Customer #${row.customer_id}`}
          className="text-break py-1"
        >
          {row.customer_name || row.practice || `Customer #${row.customer_id}`}
        </div>
      ),
    },
    {
      name: "Client Name",
      selector: (row) =>
        Array.isArray(row.calc_json?.selected_clients) && row.calc_json.selected_clients.length > 0
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean).join(", ")
          : (row.client_name || row.client || `Client #${row.client_id}`),
      sortable: true,
      minWidth: "220px",
      wrap: true,
      cell: (row) => {
        const list = Array.isArray(row.calc_json?.selected_clients) && row.calc_json.selected_clients.length > 0
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean)
          : [row.client_name || row.client || `Client #${row.client_id}`];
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
          : (row.service_name || row.assignmentName || "Service"),
      sortable: true,
      minWidth: "170px",
      cell: (row) => {
        const list = Array.isArray(row.calc_json?.selected_services) && row.calc_json.selected_services.length > 0
          ? row.calc_json.selected_services.map((s) => s.label).filter(Boolean)
          : [row.service_name || row.assignmentName || "Service"];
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
    //   selector: (row) => row.period_type || row.periodType || "—",
    //   sortable: true,
    //   minWidth: "150px",
    //   cell: (row) => {
    //     const periodType = row.period_type || row.periodType;
    //     return periodType ? (
    //       <span className="text-dark">{periodType}</span>
    //     ) : (
    //       <span className="text-muted">—</span>
    //     );
    //   },
    // },
    // {
    //   name: "Period Date",
    //   selector: (row) => formatPeriodDisplay(row.period_label || row.periodLabel || row.period_date),
    //   sortable: true,
    //   minWidth: "130px",
    //   cell: (row) => (
    //     <span className="text-dark">
    //       {formatPeriodDisplay(row.period_label || row.periodLabel || row.period_date)}
    //     </span>
    //   ),
    // },
    {
      name: "Model",
      selector: (row) => row.engagement_model || row.model,
      sortable: true,
      minWidth: "170px",
      cell: (row) => {
        const jobModels = [
          ...(Array.isArray(row.calc_json?.selected_jobs) ? row.calc_json.selected_jobs : []),
          ...(Array.isArray(row.calc_json?.selected_incomplete_jobs) ? row.calc_json.selected_incomplete_jobs : []),
        ]
          .map((j) => j.engagement_model || j.raw_job?.engagement_model)
          .filter(Boolean);
        const fallbackModels = String(row.engagement_model || row.model || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const uniqueModels = Array.from(new Set(jobModels.length > 0 ? jobModels : fallbackModels));
        const firstModel = uniqueModels[0] || row.engagement_model || row.model;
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
          £{parseFloat(row.gross_amount || row.net_amount || row.net || 0).toFixed(2)}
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
      selector: (row) => parseFloat(row.net_amount || row.net || 0),
      sortable: true,
      minWidth: "130px",
      cell: (row) => (
        <span className="fw-semibold text-dark">
          £{parseFloat(row.net_amount || row.net || 0).toFixed(2)}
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
        if (st === "billed" || st === "invoiced") return "Billed";
        if (st === "draft") return "Draft";
        if (st === "submit" || st === "submitted" || st === "submitted for approval" || st === "pending") return "Submit";
        if (st === "return" || st === "returned" || st === "rejected") return "Returned";
        return "Approved";
      },
      sortable: true,
      minWidth: "160px",
      wrap: true,
      cell: (row) => {
        const st = (row.status || "").toLowerCase().trim();
        let label = "Approved";
        if (st === "billed" || st === "invoiced") label = "Billed";
        else if (st === "draft") label = "Draft";
        else if (st === "submit" || st === "submitted" || st === "submitted for approval" || st === "pending") label = "Submit";
        else if (st === "return" || st === "returned" || st === "rejected") label = "Returned";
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
      name: "Credit Control Remark",
      selector: (row) => row.credit_control_remark || "",
      sortable: true,
      omit: true,
      minWidth: "180px",
      cell: (row) => (
        <div
          title={row.credit_control_remark || "-"}
          className="text-muted text-truncate"
          style={{ maxWidth: "180px" }}
        >
          {row.credit_control_remark || "—"}
        </div>
      ),
    },
    {
      name: "Nomi Description",
      omit: true,
      selector: (row) => {
        if (row.nomisma_description) return row.nomisma_description;
        const clientName = Array.isArray(row.calc_json?.selected_clients) && row.calc_json.selected_clients.length > 0
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean).join(", ")
          : (row.client_name || "");
        const serviceName = Array.isArray(row.calc_json?.selected_services) && row.calc_json.selected_services.length > 0
          ? row.calc_json.selected_services.map((s) => s.label).filter(Boolean).join(", ")
          : (row.service_name || "");
        const period = formatPeriodDisplay(row.period_label || row.periodLabel || row.period_date) || "";
        return [clientName, serviceName, period].filter(Boolean).join(" - ") || "—";
      },
    },
    {
      name: "Actions",
      minWidth: "245px",
      width: "245px",
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      cell: (row) => (
        <div className="d-flex align-items-center justify-content-start gap-2 text-nowrap w-100">
          {/* View Snapshot / Details Modal */}
          <button
            type="button"
            className="view-icon rounded-pills border-primary flex-shrink-0"
            title="View Details"
            onClick={() => setViewDetailsModal(row)}
          >
            <i className="ti-eye text-primary" />
          </button>

          {/* Remark Button - visible when 0 or 1 row is selected; read-only if already billed */}
          {selectedSubmissionIds.length <= 1 && (
            <button
              type="button"
              className={`view-icon rounded-pills flex-shrink-0 ${row.credit_control_remark ? "border-warning bg-warning bg-opacity-10" : "border-secondary"}`}
              title={
                (row.status || "").toLowerCase() === "invoiced"
                  ? (row.credit_control_remark ? `Remark (Read-only): ${row.credit_control_remark}` : "No Remark (Read-only)")
                  : (row.credit_control_remark ? `Remark: ${row.credit_control_remark}` : "Add Remark")
              }
              onClick={() => handleEditRemark(row)}
            >
              <MessageSquare size={14} className={row.credit_control_remark ? "text-warning" : "text-secondary"} />
            </button>
          )}

          {/* Raise Bill Button - only visible if not already billed and 0 or 1 row is selected */}
          {(row.status || "").toLowerCase() !== "invoiced" && selectedSubmissionIds.length <= 1 && (
            <button
              type="button"
              className="btn btn-sm btn-info text-white py-1 px-3 fs-12 rounded-pill shadow-xs d-inline-flex align-items-center gap-1 fw-medium text-nowrap"
              style={{ whiteSpace: "nowrap" }}
              onClick={() => handleGenerateBill(row)}
            >
              <FileText size={13} className="flex-shrink-0" /> Mark as Billed
            </button>
          )}
        </div>
      ),
    },
  ];

  const invoiceColumns = [
    {
      name: "Invoice #",
      selector: (row) => row.number,
      sortable: true,
      minWidth: "140px",
      cell: (row) => <span className="fw-bold text-dark">{row.number}</span>,
    },
    {
      name: "Customer Name",
      selector: (row) => row.practice,
      sortable: true,
      minWidth: "170px",
      cell: (row) => (
        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {row.practice}
        </div>
      ),
    },
    {
      name: "Client Name",
      selector: (row) => row.client,
      sortable: true,
      minWidth: "170px",
      cell: (row) => (
        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {row.client}
        </div>
      ),
    },
    {
      name: "Bill Date",
      selector: (row) => row.billDate ? convertDate1(row.billDate) : "",
      sortable: true,
      minWidth: "110px",
      width: "120px",
      cell: (row) => <div className="text-muted">{row.billDate ? convertDate1(row.billDate) : "-"}</div>,
    },
    {
      name: "Amount",
      selector: (row) => parseFloat(row.amount || 0).toFixed(2),
      sortable: true,
      minWidth: "120px",
      cell: (row) => (
        <span className="fw-bold text-dark fs-6">
          {row.currency === "AUD" ? "AUD " : "£"}
          {parseFloat(row.amount || 0).toFixed(2)}
        </span>
      ),
    },
    {
      name: "Status",
      selector: (row) => (row.status || "").toLowerCase() === "invoiced" ? "Billed" : "Sent to Credit Control",
      sortable: true,
      minWidth: "120px",
      width: "130px",
      cell: (row) => {
        if (row.paidDate) {
          return (
            <span className="badge rounded-pill px-3 py-1 fw-semibold shadow-xs" style={{ backgroundColor: "#dcfce7", color: "#15803d", border: "1px solid #bbf7d0", fontSize: "11.5px" }}>
              ✓ Paid
            </span>
          );
        }
        if (row.status === "Overdue") {
          return (
            <span className="badge rounded-pill px-3 py-1 fw-semibold shadow-xs" style={{ backgroundColor: "#fee2e2", color: "#b91c1c", border: "1px solid #fca5a5", fontSize: "11.5px" }}>
              ⚠ Overdue
            </span>
          );
        }
        return (
          <span className="badge rounded-pill px-3 py-1 fw-semibold shadow-xs" style={{ backgroundColor: "#fef3c7", color: "#b45309", border: "1px solid #fde68a", fontSize: "11.5px" }}>
            Outstanding
          </span>
        );
      },
    },
    {
      name: "Action",
      minWidth: "180px",
      width: "180px",
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      cell: (row) => (
        <div className="d-flex align-items-center justify-content-start gap-2 text-nowrap">
          {/* View Details / Snapshot Button */}
          <button
            type="button"
            className="view-icon rounded-pills border-primary flex-shrink-0"
            title="View Details"
            onClick={() => setViewDetailsModal(row)}
          >
            <i className="ti-eye text-primary" />
          </button>

          {/* Mark Paid / Undo Button */}
          {row.paidDate ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm py-1 px-3 fs-12 rounded-pill d-inline-flex align-items-center gap-1 shadow-xs fw-medium text-nowrap"
              style={{ whiteSpace: "nowrap" }}
              onClick={() => handlePaymentToggle(row)}
              title="Undo Paid status"
            >
              <Undo2 size={13} className="flex-shrink-0" /> Undo
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-success text-white py-1 px-3 fs-12 rounded-pill shadow-xs d-inline-flex align-items-center gap-1 fw-medium text-nowrap"
              style={{ whiteSpace: "nowrap" }}
              onClick={() => handlePaymentToggle(row)}
              title="Mark Invoice as Paid"
            >
              <CheckCircle size={13} className="flex-shrink-0" /> Mark Paid
            </button>
          )}
        </div>
      ),
    },
    {
      name: "Nomi Description",
      omit: true,
      selector: (row) => {
        if (row.nomisma_description) return row.nomisma_description;
        const clientName = Array.isArray(row.calc_json?.selected_clients) && row.calc_json.selected_clients.length > 0
          ? row.calc_json.selected_clients.map((c) => c.label).filter(Boolean).join(", ")
          : (row.client_name || "");
        const serviceName = Array.isArray(row.calc_json?.selected_services) && row.calc_json.selected_services.length > 0
          ? row.calc_json.selected_services.map((s) => s.label).filter(Boolean).join(", ")
          : (row.service_name || "");
        const period = formatPeriodDisplay(row.period_label || row.periodLabel || row.period_date) || "";
        return [clientName, serviceName, period].filter(Boolean).join(" - ") || "—";
      },
    },
  ];

  const totalInvoices = invoices.length;
  const paidCount = invoices.filter((i) => i.paidDate).length;
  const outstandingCount = invoices.filter((i) => !i.paidDate && i.status !== "Overdue").length;
  const overdueCount = invoices.filter((i) => !i.paidDate && i.status === "Overdue").length;
  const paidPct = totalInvoices > 0 ? Math.round((paidCount / totalInvoices) * 100) : 0;

  // If neither Superadmin nor one of the allowed Staff IDs (56, 134, 38, 444), block access
  if (!canAccessCreditControl) {
    return (
      <div>
        <div className="container-fluid">
          <BillingHeader activeTab="dashboard" />
          <div className="row justify-content-center mt-5">
            <div className="col-lg-6 col-md-8 text-center py-5">
              <div className="card shadow-sm border-0 rounded-4 p-5">
                <div className="mb-3 d-flex justify-content-center">
                  <div className="p-3 bg-danger-subtle text-danger rounded-circle">
                    <ShieldAlert size={48} />
                  </div>
                </div>
                <h4 className="fw-bold text-dark mb-2">Access Restricted</h4>
                <p className="text-muted mb-4">
                  The Credit Control panel is strictly restricted to authorized staff only.
                </p>
                <div>
                  <button
                    className="btn btn-primary rounded-pill px-4"
                    onClick={() => navigate("/admin/billing/dashboard")}
                  >
                    Go to My Dashboard
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="container-fluid">
        <BillingHeader activeTab="credit" />

        <div className="report-data mt-4">
          {/* Header Description */}
          <div className="mb-4">
            <h4 className="fw-bold mb-1" style={{ color: "#1e293b" }}>
              Credit Control
            </h4>
            <p className="text-muted fs-13 mb-0">
              Raise bills, record payments and chase overdue invoices. Amounts are shown per currency; nothing is converted.
            </p>
          </div>

          {/* Metric Tiles matching Main Dashboard Cards
          <div className="row justify-content-center mb-4">
            <div className="col-md-12 col-xl-3 col-lg-6 mb-3">
              <div className="card report-card dashboard-card">
                <div className="card-body">
                  <div className="row d-flex justify-content-center">
                    <div className="col-12">
                      <p className="text-dark mb-1 font-weight-semibold">
                        INVOICES RAISED
                      </p>
                    </div>
                    <div className="col-12 d-flex align-items-center justify-content-between">
                      <h3 className="my-4">{totalInvoices}</h3>
                      <img
                        className="dashboad-img"
                        src="/assets/images/dashboards/suitcase.png"
                        alt="invoices"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-12 col-xl-3 col-lg-6 mb-3">
              <div className="card report-card dashboard-card">
                <div className="card-body">
                  <div className="row d-flex justify-content-center">
                    <div className="col-12">
                      <p className="text-dark mb-1 font-weight-semibold">
                        OUTSTANDING
                      </p>
                    </div>
                    <div className="col-12 d-flex align-items-center justify-content-between">
                      <h3 className="my-4">{outstandingCount}</h3>
                      <img
                        className="dashboad-img"
                        src="/assets/images/dashboards/time-management.png"
                        alt="outstanding"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-12 col-xl-3 col-lg-6 mb-3">
              <div className="card report-card dashboard-card">
                <div className="card-body">
                  <div className="row d-flex justify-content-center">
                    <div className="col-12">
                      <p className="text-dark mb-1 font-weight-semibold">
                        OVERDUE
                      </p>
                    </div>
                    <div className="col-12 d-flex align-items-center justify-content-between">
                      <h3 className="my-4 text-danger">{overdueCount}</h3>
                      <img
                        className="dashboad-img"
                        src="/assets/images/dashboards/pending.png"
                        alt="overdue"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-12 col-xl-3 col-lg-6 mb-3">
              <div className="card report-card dashboard-card">
                <div className="card-body">
                  <div className="row d-flex justify-content-center">
                    <div className="col-12">
                      <p className="text-dark mb-1 font-weight-semibold">
                        PAID (BY COUNT)
                      </p>
                    </div>
                    <div className="col-12 d-flex align-items-center justify-content-between">
                      <h3 className="my-4 text-success">{paidPct}%</h3>
                      <img
                        className="dashboad-img"
                        src="/assets/images/dashboards/handshake.png"
                        alt="paid"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          */}

          {/* Section 1: Ready to Invoice */}
          <div className="card mb-4 border-0 shadow-sm" style={{ minWidth: 0 }}>
            <div className="card-body p-3" style={{ minWidth: 0 }}>
              <BillingDatatable
                title="Ready to invoice"
                totalCount={readyToInvoiceList.length}
                columns={readyColumns}
                data={readyToInvoiceList}
                loading={loading}
                filter={true}
                actionColumn={true}
                actionButton={
                  selectedSubmissionIds.length > 1 ? (
                    <button
                      type="button"
                      className="btn btn-outline-info fw-bold border-3 d-flex align-items-center gap-1 py-1 px-3 fs-13"
                      onClick={handleBulkGenerateBill}
                    >
                      <FileText size={16} /> Mark as Billed ({selectedSubmissionIds.length})
                    </button>
                  ) : null
                }
                exportFileName={`Ready_To_Invoice_${billingMonth}`}
                expandJobsOnExport={true}
                noDataText="Nothing approved and waiting to be billed right now."
              />
            </div>
          </div>

          {/* Section 2: Invoice Register removed as requested */}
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

            {/* Revenue Split / Contributors if present */}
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
    </div>
  );
};

export default CreditControl;
