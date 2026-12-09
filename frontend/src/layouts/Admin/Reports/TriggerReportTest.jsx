import React, { useState, useEffect } from "react";
import Swal from "sweetalert2";
import Select from "react-select";
import { Send, RefreshCw, FileText, Eye } from "lucide-react";
import { SEND_TRIGGER_TEST, GET_TRIGGER_STAFF_LIST } from "../../../Services/TriggerTest/triggerTestService";

const AVAILABLE_REPORTS = [
  {
    key: "wip_7_days",
    name: "Jobs in WIP or to be started - Status not updated in 7 days",
    desc: "WIP & To Be Started jobs with customer month-wise ageing",
    info: "Tracks all jobs currently in 'WIP' or 'To Be Started' status whose status has not been updated for more than 7 days, grouped with customer month-wise ageing.",
  },
  {
    key: "sitting_over_month",
    name: "Jobs Sitting With Staff For Over Month",
    desc: "Jobs received over 30 days ago and still pending",
    info: "Lists jobs that were received over 30 days ago and are still sitting pending with staff members without completion.",
  },
  {
    key: "not_delivered_14_days",
    name: "Jobs Not Delivered Within 14 Days",
    desc: "Jobs older than 14 days and not yet delivered",
    info: "Identifies jobs that are older than 14 days from creation/receipt and have not yet been delivered to the customer.",
  },
  {
    key: "missing_paperwork_7_days",
    name: "Jobs Not Delivered Missing Paperwork 7 Days",
    desc: "Missing paperwork reviewed > 7 days ago",
    info: "Highlights undelivered jobs where missing paperwork was reviewed more than 7 days ago and is still awaiting resolution.",
  },
  {
    key: "missing_paperwork_2_days",
    name: "Missing Paperwork In Max 2 Days",
    desc: "Missing paperwork pending review within 2 days",
    info: "Shows jobs with missing paperwork that are pending review within a 2-day window so staff can follow up quickly.",
  },
  {
    key: "expected_delivery_date_changed",
    name: "Expected Delivery Date Changed Report",
    desc: "Jobs where expected delivery date has been modified",
    info: "Reports all jobs where the expected delivery date has been modified, helping track deadline extensions and schedule changes.",
  },
  {
    key: "missing_timesheet",
    name: "Missing Timesheet Report",
    desc: "Staff who haven't submitted timesheets",
    info: "Lists staff members who have not submitted their timesheets for the expected period.",
  },
  {
    key: "submit_timesheet_reminder",
    name: "Submit Timesheet Reminder Report",
    desc: "Reminder to submit pending timesheets",
    info: "Sends reminder emails to staff members who have pending or unsubmitted timesheets.",
  },
];

const TriggerReportTest = () => {
  const getRawToken = () => {
    try {
      const stored = localStorage.getItem("token");
      if (!stored) return "";
      try {
        return JSON.parse(stored);
      } catch (e) {
        return stored;
      }
    } catch (e) {
      return "";
    }
  };

  const staffDetails = JSON.parse(localStorage.getItem("staffDetails") || "{}");
  const role = JSON.parse(localStorage.getItem("role") || '""');

  if (role !== "SUPERADMIN") {
    return (
      <div className="container-fluid px-3 py-5 text-center">
        <div className="alert alert-danger d-inline-block px-4 py-3 shadow-sm rounded-3">
          <h4 className="fw-bold mb-2">Access Denied</h4>
          <p className="mb-0">This testing panel is restricted to Super Admin only.</p>
        </div>
      </div>
    );
  }

  const [email, setEmail] = useState(staffDetails?.email);
  const [reportType, setReportType] = useState("all");
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchStaffs = async () => {
      try {
        const activeToken = getRawToken();
        const res = await GET_TRIGGER_STAFF_LIST(activeToken);
        if (res?.status) {
          setStaffList(res?.data || []);
        }
      } catch (e) {
        console.error("Failed to load staff list for trigger test", e);
      }
    };
    fetchStaffs();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !email.trim()) {
      Swal.fire({
        icon: "warning",
        title: "Email Required",
        text: "Please enter a valid recipient email address.",
      });
      return;
    }

    setLoading(true);

    try {
      const activeToken = getRawToken();
      const staffEmailVal = selectedStaff?.value || "";
      const res = await SEND_TRIGGER_TEST(
        { email: email.trim(), reportType, staffEmail: staffEmailVal.trim() },
        activeToken
      );

      if (res?.status) {
        Swal.fire({
          icon: "success",
          title: "Report Triggered!",
          text: res?.message || `Report process initiated for ${email}`,
          timer: 3500,
          showConfirmButton: true,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Trigger Failed",
          text: res?.message || "Something went wrong while dispatching report.",
        });
      }
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: "Server Error",
        text: err?.message || "Could not connect to trigger test service.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container-fluid px-3 py-2">
      <div className="report-data">
        {/* Title */}
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div className="tab-title">
            <h3 className="mb-0">Trigger Reports Test</h3>
          </div>
        </div>

        {/* Card */}
        <div className="datatable-wrapper">
          <div className="card border-0 shadow-sm rounded-3">
            <div className="card-body p-4">
            <form onSubmit={handleSubmit}>
              {/* Form Input Row (Recipient Email + Target Staff Perspective) */}
              <div className="row g-3 mb-4">
                {/* 1. Recipient Email */}
                <div className="col-lg-6 col-md-6">
                  <label className="form-label fw-semibold text-dark">
                    Recipient Email Address (Delivery To) <span className="text-danger">*</span>
                  </label>
                  <input
                    type="email"
                    className="form-control"
                    placeholder="Enter email (e.g. your email)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <div className="form-text text-muted" style={{ fontSize: "12px" }}>
                    The generated Excel report attachment will be delivered to this email.
                  </div>
                </div>

                {/* 2. Target Staff Perspective */}
                <div className="col-lg-6 col-md-6">
                  <label className="form-label fw-semibold text-dark d-flex align-items-center justify-content-between">
                    <span>
                      Generate Report for Specific Staff <span className="text-muted fw-normal">(Optional)</span>
                    </span>
                    {selectedStaff && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none text-danger"
                        style={{ fontSize: "12px" }}
                        onClick={() => setSelectedStaff(null)}
                      >
                        Reset to Super Admin (All Data)
                      </button>
                    )}
                  </label>
                  <Select
                    className="basic-single"
                    classNamePrefix="react-select"
                    isClearable
                    isSearchable
                    placeholder="Search or select staff..."
                    options={staffList.map((s) => ({
                      value: s.email,
                      label: `${s.staff_fullname} (${s.email}) - ${s.role_name}`,
                    }))}
                    value={selectedStaff}
                    onChange={(selected) => setSelectedStaff(selected)}
                    styles={{
                      control: (base, state) => ({
                        ...base,
                        borderColor: state.isFocused ? "#0dcaf0" : "#dee2e6",
                        boxShadow: state.isFocused ? "0 0 0 0.2rem rgba(13, 202, 240, 0.25)" : "none",
                        "&:hover": { borderColor: "#0dcaf0" },
                      }),
                      option: (base, state) => ({
                        ...base,
                        backgroundColor: state.isSelected
                          ? "#0dcaf0"
                          : state.isFocused
                          ? "rgba(13, 202, 240, 0.12)"
                          : "white",
                        color: state.isSelected ? "#fff" : "#212529",
                      }),
                    }}
                  />
                  <div className="form-text text-muted" style={{ fontSize: "12px" }}>
                    Select a staff member whose perspective report you want to view, or leave empty for Super Admin full company report.
                  </div>
                </div>
              </div>

              {/* Select Report */}
              <div className="mb-4">
                <label className="form-label fw-semibold text-dark mb-2">
                  Select Report to Dispatch <span className="text-danger">*</span>
                </label>

                <div className="row g-3">
                  {/* All option */}
                  <div className="col-12 col-md-6">
                    <div
                      className={`p-3 border rounded-3 d-flex align-items-center ${
                        reportType === "all"
                          ? "border-info"
                          : "border-light-subtle bg-white"
                      }`}
                      style={{
                        cursor: "pointer",
                        transition: "all 0.2s",
                        backgroundColor: reportType === "all" ? "rgba(13, 202, 240, 0.08)" : undefined,
                      }}
                      onClick={() => setReportType("all")}
                    >
                      <div className="form-check m-0 d-flex align-items-center w-100">
                        <input
                          type="radio"
                          id="report_all"
                          name="reportSelect"
                          className="form-check-input me-3 mt-0"
                          style={{
                            borderColor: reportType === "all" ? "#0dcaf0" : undefined,
                            backgroundColor: reportType === "all" ? "#0dcaf0" : undefined,
                          }}
                          checked={reportType === "all"}
                          onChange={() => setReportType("all")}
                        />
                        <label
                          htmlFor="report_all"
                          className="form-check-label w-100"
                          style={{ cursor: "pointer" }}
                        >
                          <div className="fw-bold text-dark">All Triggered Reports</div>
                          <div className="text-muted" style={{ fontSize: "12px" }}>
                            Generates and dispatches all 7 triggered reports together
                          </div>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Individual Reports */}
                  {AVAILABLE_REPORTS.map((r) => (
                    <div className="col-12 col-md-6" key={r.key}>
                      <div
                        className={`p-3 border rounded-3 d-flex align-items-center ${
                          reportType === r.key
                            ? "border-info"
                            : "border-light-subtle bg-white"
                        }`}
                        style={{
                          cursor: "pointer",
                          transition: "all 0.2s",
                          backgroundColor: reportType === r.key ? "rgba(13, 202, 240, 0.08)" : undefined,
                        }}
                        onClick={() => setReportType(r.key)}
                      >
                        <div className="form-check m-0 d-flex align-items-center w-100">
                          <input
                            type="radio"
                            id={`report_${r.key}`}
                            name="reportSelect"
                            className="form-check-input me-3 mt-0"
                            style={{
                              borderColor: reportType === r.key ? "#0dcaf0" : undefined,
                              backgroundColor: reportType === r.key ? "#0dcaf0" : undefined,
                            }}
                            checked={reportType === r.key}
                            onChange={() => setReportType(r.key)}
                          />
                          <label
                            htmlFor={`report_${r.key}`}
                            className="form-check-label w-100"
                            style={{ cursor: "pointer" }}
                          >
                            <div className="fw-semibold text-dark d-flex align-items-center justify-content-between gap-2">
                              <div className="d-flex align-items-center">
                                <FileText size={16} className="me-2 text-info flex-shrink-0" />
                                <span>{r.name}</span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-link p-0 text-info flex-shrink-0"
                                title="View report details"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  Swal.fire({
                                    icon: "info",
                                    title: r.name,
                                    text: r.info,
                                    confirmButtonColor: "#0dcaf0",
                                  });
                                }}
                              >
                                <Eye size={16} />
                              </button>
                            </div>
                            {r.desc && (
                              <div className="text-muted ms-4" style={{ fontSize: "12px" }}>
                                {r.desc}
                              </div>
                            )}
                          </label>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="btn btn-info text-white blue-btn px-4 py-2 rounded-pill fw-semibold shadow-sm d-inline-flex align-items-center gap-2"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <RefreshCw size={16} className="spinner-border spinner-border-sm" />
                      Dispatching Report...
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      Send Report to Email
                    </>
                  )}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TriggerReportTest;
