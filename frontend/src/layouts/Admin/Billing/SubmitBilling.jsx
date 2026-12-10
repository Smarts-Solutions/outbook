import React, { useState, useEffect, useRef } from 'react';
import Select from 'react-select';
import { getActiveCustomersBilling, getCustomerEngagementDetailsBilling, getClientsByCustomerBilling, getJobsBilling, getServicesBilling, getJobTypesBilling, getServicesByClientBilling, getTimesheetContributorsBilling, submitBillingApi } from '../../../Services/Billing/BillingService';
import { Steps } from 'antd';
const { Step } = Steps;
import { useNavigate, useLocation } from "react-router-dom";
import BillingHeader from "./BillingHeader";
import BillingDatatable from "./BillingDatatable";
import { Plus, Trash2, ArrowLeft, ArrowRight } from "lucide-react";
import sweatalert from "sweetalert2";

export const SubmitBilling = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const editData = location.state?.editSubmission || null;
  const [editSubmissionId, setEditSubmissionId] = useState(editData?.id || null);
  const [editStatus, setEditStatus] = useState(editData?.status || null);
  const [submitStep, setSubmitStep] = useState(1);

  // Active billing month: 20th of month M to 19th of month M+1 => billing month is M
  const getActiveBillingMonth = () => {
    const today = new Date();
    let year = today.getFullYear();
    let month = today.getMonth() + 1; // 1-12
    if (today.getDate() < 20) {
      month -= 1;
      if (month === 0) {
        month = 12;
        year -= 1;
      }
    }
    return `${year}-${String(month).padStart(2, "0")}`;
  };
  const activeBillingMonth = getActiveBillingMonth();

  // Form State
  const [billingMonth, setBillingMonth] = useState("");
  const [practice, setPractice] = useState(
    editData?.customer_id
      ? {
        value: editData.customer_id,
        label: editData.customer_name || ("Customer #" + editData.customer_id),
      }
      : null
  );
  const [customersList, setCustomersList] = useState([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [engagement, setEngagement] = useState("alpha_adhoc");

  // Engagement State
  const [engagementModels, setEngagementModels] = useState([]);
  const [selectedEngagement, setSelectedEngagement] = useState(null);
  const [loadingEngagement, setLoadingEngagement] = useState(false);
  const [customerMeta, setCustomerMeta] = useState(null);
  // Fetch Active Customers based on logged in user role/access
  // Hierarchy States: Customer -> Client -> Job -> Service -> JobType
  // ---------------- Customer Infinite Scroll & Search States ----------------
  const [customerPage, setCustomerPage] = useState(1);
  const [customerHasMore, setCustomerHasMore] = useState(true);
  const [customerSearch, setCustomerSearch] = useState("");
  const customerDebounceRef = useRef(null);

  // Track previous practice & client to avoid resetting states when going back/forth steps
  const prevPracticeIdRef = useRef(null);
  const prevNetAmountRef = useRef(null);
  const prevEngPracticeIdRef = useRef(null);
  const prevClientIdRef = useRef(null);

  // Function to load customers with pagination & search
  const fetchCustomersPaginated = async ({
    searchValue = "",
    pageNo = 1,
    append = false,
  }) => {
    try {
      setLoadingCustomers(true);
      const staffDetailsStr = localStorage.getItem("staffDetails");
      const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
      let token = null;
      try {
        const rawToken = localStorage.getItem("token");
        token = rawToken ? JSON.parse(rawToken) : null;
      } catch (e) {
        token = localStorage.getItem("token");
      }
      if (!token && staffDetails) {
        token = staffDetails.login_auth_token;
      }

      const payload = {
        StaffUserId: staffDetails?.id || null,
        search: searchValue,
        page: pageNo,
        limit: 20,
      };

      const res = await getActiveCustomersBilling(payload, token);
      if (res && res.status && Array.isArray(res.data)) {
        const formatted = res.data.map((c) => ({
          value: c.customer_id,
          label: c.trading_name,
          staff_id: c.staff_id,
        }));

        setCustomersList((prev) => {
          const combined = append ? [...prev, ...formatted] : formatted;
          const unique = Array.from(
            new Map(combined.map((item) => [item.value, item])).values()
          );
          return unique;
        });

        setCustomerHasMore(res.data.length === 20);
        setCustomerPage(pageNo);
      } else {
        if (!append) setCustomersList([]);
        setCustomerHasMore(false);
      }
    } catch (err) {
      console.error("Error fetching customers paginated:", err);
    } finally {
      setLoadingCustomers(false);
    }
  };

  const handleCustomerSearch = (value, { action }) => {
    // Only search when user types or clears text
    if (action !== "input-change" && action !== "menu-close") return;

    clearTimeout(customerDebounceRef.current);
    customerDebounceRef.current = setTimeout(() => {
      const searchTerm = value || "";
      setCustomerSearch(searchTerm);
      setCustomerPage(1);
      fetchCustomersPaginated({ searchValue: searchTerm, pageNo: 1, append: false });
    }, 300);
  };

  // ---------------- Client Infinite Scroll & Search States ----------------
  const [clientPage, setClientPage] = useState(1);
  const [clientHasMore, setClientHasMore] = useState(true);
  const [clientSearch, setClientSearch] = useState("");
  const clientDebounceRef = useRef(null);

  const fetchClientsPaginated = async ({
    searchValue = "",
    pageNo = 1,
    append = false,
    customerId = null,
  } = {}) => {
    const custId = customerId || practice?.value || editData?.customer_id;
    if (!custId) {
      setClientsList([]);
      return;
    }
    try {
      setLoadingClients(true);
      const payload = {
        customer_id: custId,
        search: searchValue,
        page: pageNo,
        limit: 20,
      };

      const res = await getClientsByCustomerBilling(payload, getAuthToken());
      if (res && res.status && Array.isArray(res.data)) {
        const formatted = res.data.map((c) => ({
          value: c.client_id,
          label: c.trading_name,
          client_id: c.client_id,
          customer_id: c.customer_id,
        }));

        setClientsList((prev) => {
          const combined = append ? [...prev, ...formatted] : formatted;
          // Keep pre-selected client if present in state/editData
          if (editData?.client_id && !combined.some((x) => x.value === editData.client_id)) {
            combined.unshift({
              value: editData.client_id,
              label: editData.client_name || ("Client #" + editData.client_id),
              client_id: editData.client_id,
              customer_id: editData.customer_id,
            });
          }
          const unique = Array.from(
            new Map(combined.map((item) => [item.value, item])).values()
          );
          return unique;
        });

        setClientHasMore(res.data.length === 20);
        setClientPage(pageNo);
      } else {
        if (!append) {
          if (editData?.client_id) {
            setClientsList([
              {
                value: editData.client_id,
                label: editData.client_name || ("Client #" + editData.client_id),
                client_id: editData.client_id,
                customer_id: editData.customer_id,
              },
            ]);
          } else {
            setClientsList([]);
          }
        }
        setClientHasMore(false);
      }
    } catch (err) {
      console.error("Error fetching clients paginated:", err);
    } finally {
      setLoadingClients(false);
    }
  };

  const handleClientSearch = (value, { action }) => {
    // Only search when user types or clears text
    if (action !== "input-change" && action !== "menu-close") return;

    clearTimeout(clientDebounceRef.current);
    clientDebounceRef.current = setTimeout(() => {
      const searchTerm = value || "";
      setClientSearch(searchTerm);
      setClientPage(1);
      fetchClientsPaginated({ searchValue: searchTerm, pageNo: 1, append: false });
    }, 300);
  };

  const [clientsList, setClientsList] = useState(
    editData?.client_id
      ? [
        {
          value: editData.client_id,
          label: editData.client_name || ("Client #" + editData.client_id),
          client_id: editData.client_id,
          customer_id: editData.customer_id,
        },
      ]
      : []
  );
  const [selectedClient, setSelectedClient] = useState(
    editData?.client_id
      ? [{
        value: editData.client_id,
        label: editData.client_name || ("Client #" + editData.client_id),
        client_id: editData.client_id,
        customer_id: editData.customer_id,
      }]
      : []
  );
  const [loadingClients, setLoadingClients] = useState(false);

  const [jobsList, setJobsList] = useState([]);
  const [selectedJob, setSelectedJob] = useState([]);
  // Safe helper alias in case any leftover callback references setSelectedJobs
  const setSelectedJobs = (val) => {
    if (!val || (Array.isArray(val) && val.length === 0)) setSelectedJob([]);
    else if (Array.isArray(val)) setSelectedJob(val[0]);
    else setSelectedJob(val);
  };
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [incompleteJobsList, setIncompleteJobsList] = useState([]);
  const [selectedIncompleteJob, setSelectedIncompleteJob] = useState([]);
  const [loadingIncompleteJobs, setLoadingIncompleteJobs] = useState(false);

  const [servicesList, setServicesList] = useState(
    editData?.service_id
      ? [
        {
          value: editData.service_id,
          label: editData.service_name || ("Service #" + editData.service_id),
        },
      ]
      : []
  );
  const [selectedService, setSelectedService] = useState(
    editData?.service_id
      ? [{
        value: editData.service_id,
        label: editData.service_name || ("Service #" + editData.service_id),
      }]
      : []
  );
  const [loadingServices, setLoadingServices] = useState(false);

  const [jobTypesList, setJobTypesList] = useState([]);
  const [selectedJobType, setSelectedJobType] = useState(null);
  const [loadingJobTypes, setLoadingJobTypes] = useState(false);
  useEffect(() => {
    fetchCustomersPaginated({ searchValue: "", pageNo: 1, append: false });
  }, []);
  // Populate form when navigating from Edit button
  useEffect(() => {
    if (!editData) return;
    setEditSubmissionId(editData.id);
    setEditStatus(editData.status || null);

    // 0. Billing Month
    if (editData.billing_month || editData.billing_period_month) {
      setBillingMonth(editData.billing_month || editData.billing_period_month);
    } else if (activeBillingMonth) {
      setBillingMonth(activeBillingMonth);
    }

    // 1. Practice / Customer
    if (editData.customer_id) {
      setPractice({
        value: editData.customer_id,
        label: editData.customer_name || ("Customer #" + editData.customer_id),
      });
    }

    let calcMeta = null;
    try {
      calcMeta = typeof editData.calc_json === "string" ? JSON.parse(editData.calc_json) : editData.calc_json;
    } catch {
      calcMeta = null;
    }

    // 2. Client
    if (Array.isArray(calcMeta?.selected_clients) && calcMeta.selected_clients.length > 0) {
      setSelectedClient(calcMeta.selected_clients);
      setClientsList(calcMeta.selected_clients);
      prevClientIdRef.current = calcMeta.selected_clients.map((c) => c.value).join(",");
    } else if (editData.client_id) {
      const clientObj = {
        value: editData.client_id,
        label: editData.client_name || ("Client #" + editData.client_id),
        client_id: editData.client_id,
        customer_id: editData.customer_id,
      };
      setSelectedClient([clientObj]);
      setClientsList([clientObj]);
      prevClientIdRef.current = String(editData.client_id);
    }

    // 3. Service
    if (Array.isArray(calcMeta?.selected_services) && calcMeta.selected_services.length > 0) {
      setSelectedService(calcMeta.selected_services);
      setServicesList(calcMeta.selected_services);
    } else if (editData.service_id) {
      const serviceObj = {
        value: editData.service_id,
        label: editData.service_name || ("Service #" + editData.service_id),
      };
      setSelectedService([serviceObj]);
      setServicesList([serviceObj]);
    }

    // 4. Job & Incomplete Job
    if (Array.isArray(calcMeta?.selected_jobs) && calcMeta.selected_jobs.length > 0) {
      setSelectedJob(calcMeta.selected_jobs);
    } else if (editData.job_id) {
      setSelectedJob([{
        value: editData.job_id,
        label: editData.job_name || ("Job #" + editData.job_id),
      }]);
    }
    if (Array.isArray(calcMeta?.selected_incomplete_jobs) && calcMeta.selected_incomplete_jobs.length > 0) {
      setSelectedIncompleteJob(calcMeta.selected_incomplete_jobs);
    }

    // 5. Period
    if (editData.period_type) setPeriodType(editData.period_type);
    if (editData.period_date) {
      const pd = String(editData.period_date).trim();
      setPeriodDate(pd);
      setRawDateValue(pd);
      const pt = String(editData.period_type || "").toLowerCase().trim();
      if (pt === "daily" || pt === "day") {
        setSubDailyDate(pd);
      } else if (pt === "weekly" || pt === "week") {
        const parts = pd.split(",").map((s) => s.trim());
        if (parts[0]) setSubWeek(parts[0]);
        if (parts[1]) setSubMonth(parts[1]);
        if (parts[2]) setSubYear(parts[2]);
      } else if (pt === "monthly" || pt === "month") {
        const parts = pd.split(" ").map((s) => s.trim());
        if (parts[0]) setSubMonth(parts[0]);
        if (parts[1]) setSubYear(parts[1]);
      } else if (pt === "fortnightly" || pt === "fortnight") {
        const parts = pd.split(",").map((s) => s.trim());
        if (parts[0]) setSubFortnight(parts[0]);
        if (parts[1]) setSubMonth(parts[1]);
        if (parts[2]) setSubYear(parts[2]);
      } else if (pt === "quarterly" || pt === "quarter") {
        const parts = pd.split(" ").map((s) => s.trim());
        if (parts[0]) setSubQuarter(parts[0]);
        if (parts[1]) setSubYear(parts[1]);
      } else if (pt === "yearly" || pt === "year") {
        setSubYear(pd);
      } else if (pt === "tax year") {
        setSubTaxYear(pd);
      } else if (pt === "year end" || pt === "year ending") {
        setSubYearEndDate(pd);
      } else if (pt === "other") {
        if (pd.includes(" to ")) {
          const [fromD, toD] = pd.split(" to ").map((s) => s.trim());
          if (fromD) setSubOtherFromDate(fromD);
          if (toD) setSubOtherToDate(toD);
        } else {
          setSubOtherFromDate(pd);
        }
      }
    }

    // 6. Discount & Breakdown from calc_json
    if (editData.discount_pct) setDiscountPct(String(editData.discount_pct));

    let parsedCalc = editData.calc_json;
    if (typeof parsedCalc === 'string') {
      try {
        parsedCalc = JSON.parse(parsedCalc);
      } catch (e) { }
    }

    if (parsedCalc && typeof parsedCalc === 'object') {
      if (parsedCalc.adhoc) {
        if (parsedCalc.adhoc.role) setAdhocRole(parsedCalc.adhoc.role);
        if (parsedCalc.adhoc.hours != null) setAdhocHours(String(parsedCalc.adhoc.hours));
      }
      if (parsedCalc.fte) {
        if (parsedCalc.fte.accountants != null) setFteAccountantQty(String(parsedCalc.fte.accountants));
        if (parsedCalc.fte.bookkeepers != null) setFteBookkeeperQty(String(parsedCalc.fte.bookkeepers));
        if (parsedCalc.fte.payroll != null) setFtePayrollQty(String(parsedCalc.fte.payroll));
        if (parsedCalc.fte.tax != null) setFteTaxQty(String(parsedCalc.fte.tax));
        if (parsedCalc.fte.admin != null) setFteAdminQty(String(parsedCalc.fte.admin));
      }
      if (parsedCalc.percentage) {
        if (Array.isArray(parsedCalc.percentage.items)) {
          const baseMap = {};
          parsedCalc.percentage.items.forEach((item) => {
            if (item.key && item.base != null) {
              baseMap[item.key] = String(item.base);
            }
          });
          setPercentageBaseAmounts(baseMap);
        } else if (parsedCalc.percentage.base != null) {
          setPercentageBaseAmount(String(parsedCalc.percentage.base));
        }
      }
      if (parsedCalc.customised && parsedCalc.customised.count != null) {
        setCustomJobsCount(String(parsedCalc.customised.count));
      }
    }

    // 7. Contributors
    if (Array.isArray(editData.contributors) && editData.contributors.length > 0) {
      setContributors(
        editData.contributors.map((c, i) => ({
          id: c.id || (Date.now() + i),
          staff_id: c.staff_id,
          name: c.staff_name || c.name || 'Contributor',
          mode: c.amount && !c.pct ? "flat" : "pct",
          pct: c.pct != null ? String(c.pct) : "",
          amount: c.amount != null ? String(c.amount) : "",
        }))
      );
    }

    // 8. Remark
    if (editData.remark != null) {
      setRemarkText(editData.remark);
    }
  }, [editData]);


  // Fetch Customer Engagement Models when practice changes
  useEffect(() => {
    if (!practice || !practice.value) {
      prevEngPracticeIdRef.current = null;
      setEngagementModels([]);
      setSelectedEngagement([]);
      setCustomerMeta(null);
      return;
    }

    // Only refetch if the customer actually changed
    if (prevEngPracticeIdRef.current === practice.value) {
      return;
    }

    prevEngPracticeIdRef.current = practice.value;

    const fetchEngagement = async () => {
      try {
        setLoadingEngagement(true);
        const staffDetailsStr = localStorage.getItem("staffDetails");
        const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
        let token = null;
        try {
          const rawToken = localStorage.getItem("token");
          token = rawToken ? JSON.parse(rawToken) : null;
        } catch (e) {
          token = localStorage.getItem("token");
        }
        if (!token && staffDetails) {
          token = staffDetails.login_auth_token;
        }

        console.log("Fetching engagement for customer:", practice.value);
        const res = await getCustomerEngagementDetailsBilling(
          { customer_id: practice.value, StaffUserId: staffDetails?.id },
          token
        );

        if (res && res.status && res.data) {
          setCustomerMeta(res.data);
          const models = res.data.available_models || [];
          const formatted = models.map((m) => ({
            value: m.model_type,
            label: `${m.label} (${m.model_type})`,
            model: m,
          }));

          console.log("Engagement API Response:", res);
          console.log("Formatted models:", formatted);
          setEngagementModels(formatted);

          // Auto-select initial adhoc role if available
          const adhocItem = models.find((m) => m.model_type === "Adhoc");
          if (adhocItem && adhocItem.details) {
            const adhocKeys = [
              "adhoc_bookkeepers",
              "adhoc_accountants",
              "adhoc_payroll_experts",
              "adhoc_tax_experts",
              "adhoc_admin_staff",
            ];
            const firstValidRole = adhocKeys.find((k) => parseFloat(adhocItem.details[k]) > 0);
            if (firstValidRole) {
              setAdhocRole(firstValidRole);
            }
          }

          // Auto-select model or match editData engagement_model
          if (editData && editData.engagement_model) {
            const editModelNames = String(editData.engagement_model).toLowerCase();
            const matched = formatted.filter(f =>
              editModelNames.includes((f.value || '').toLowerCase()) ||
              editModelNames.includes((f.model?.label || '').toLowerCase())
            );
            if (matched.length > 0) {
              setSelectedEngagement(matched);
            } else if (formatted.length === 1) {
              setSelectedEngagement(formatted[0]);
            } else {
              // If not matched directly by string, default to available models or first
              setSelectedEngagement(formatted);
            }
          } else if (formatted.length === 1) {
            setSelectedEngagement(formatted[0]);
          } else {
            setSelectedEngagement(formatted);
          }
        } else {
          setEngagementModels([]);
          setSelectedEngagement([]);
          setCustomerMeta(null);
        }
      } catch (err) {
        console.error("Error fetching engagement models:", err);
        setEngagementModels([]);
        setSelectedEngagement([]);
      } finally {
        setLoadingEngagement(false);
      }
    };

    fetchEngagement();
  }, [practice]);

  // Helper to get auth token
  const getAuthToken = () => {
    try {
      const raw = localStorage.getItem("token");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return localStorage.getItem("token");
    }
  };

  // Reset Step 3 (Calculations, Hours, Quantities, Contributors)
  const resetStep3States = () => {
    setAdhocHours("");
    setFteAccountantQty("0");
    setFteBookkeeperQty("0");
    setFtePayrollQty("0");
    setFteTaxQty("0");
    setFteAdminQty("0");
    setPercentageBaseAmount("");
    setPercentageBaseAmounts({});
    setCustomJobsCount("");
    setDiscountPct("");
    setRemarkText("");
    setContributors([]);
    setTimesheetStaffList([]);
  };

  // Reset Step 2 (Client, Service, Period) & Step 3
  const resetStep2And3States = () => {
    setSelectedClient([]);
    setSelectedService([]);
    setServicesList([]);
    setJobsList([]);
    setSelectedJob([]);
    setJobTypesList([]);
    setSelectedJobType(null);
    setAssignmentName("");
    setPeriodType("Month");
    const defaultM = getTodayMonthValue();
    setRawDateValue(defaultM);
    setPeriodDate(formatPeriodDate("Month", defaultM));
    resetStep3States();
  };

  // 1. Fetch Clients and Reset children when Customer (practice) changes
  useEffect(() => {
    if (!practice || !practice.value) {
      prevPracticeIdRef.current = null;
      setClientsList([]);
      resetStep2And3States();
      return;
    }

    // If customer has not changed, do nothing
    if (prevPracticeIdRef.current === practice.value) {
      return;
    }

    // Check if this is initial editData load
    const isInitialEdit = editData && editData.customer_id === practice.value && !prevPracticeIdRef.current;
    prevPracticeIdRef.current = practice.value;

    if (!isInitialEdit) {
      // User manually picked another customer -> completely reset Step 2 and Step 3
      resetStep2And3States();
    }

    setClientPage(1);
    setClientSearch("");
    setClientHasMore(true);

    fetchClientsPaginated({ customerId: practice.value, searchValue: "", pageNo: 1, append: false });
  }, [practice]);

  // 2. Fetch Services STRICTLY from the Selected Client's existing jobs
  useEffect(() => {
    const clientIds = Array.isArray(selectedClient)
      ? selectedClient.map((c) => c.value).filter(Boolean)
      : selectedClient?.value
        ? [selectedJob?.client_id || (Array.isArray(selectedClient) ? selectedClient[0]?.value : selectedClient?.value)]
        : [];
    const clientIdsKey = clientIds.join(",");

    if (clientIds.length === 0) {
      prevClientIdRef.current = null;
      setServicesList([]);
      setSelectedService([]);
      resetStep3States();
      return;
    }

    // Prevent duplicate calls if client has not changed
    if (prevClientIdRef.current === clientIdsKey) {
      return;
    }

    prevClientIdRef.current = clientIdsKey;

    // Fetch services strictly belonging to this client's jobs
    const fetchClientServices = async () => {
      try {
        setLoadingServices(true);
        const staffDetailsStr = localStorage.getItem("staffDetails");
        const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
        const res = await getServicesByClientBilling(
          { client_id: clientIds, StaffUserId: staffDetails?.id || staffDetails?.staff_id },
          getAuthToken()
        );
        if (res && res.status && Array.isArray(res.data)) {
          const formatted = res.data.map((s) => ({
            value: s.service_id,
            label: s.service_name,
            latest_period_type: s.latest_period_type || null,
            latest_period_date: s.latest_period_date || null,
            period_types: Array.isArray(s.period_types) ? s.period_types : [],
            latest_year_end: s.latest_year_end || null,
          }));
          if (editData?.service_id && !formatted.some(s => s.value === editData.service_id)) {
            formatted.unshift({
              value: editData.service_id,
              label: editData.service_name || ("Service #" + editData.service_id),
              period_types: [],
            });
          }
          setServicesList(formatted);

          // Only pre-fill period from editData if editing
          if (editData?.period_type && editData?.period_date) {
            setPeriodType(editData.period_type);
            setRawDateValue(editData.period_date);
            setPeriodDate(editData.period_date);
          } else {
            // Do NOT auto-fill period from service; wait for Job selection
            setPeriodType("");
            setRawDateValue("");
            setPeriodDate("");
          }

          if (editData?.service_id || (editData?.calc_json && Array.isArray((typeof editData.calc_json === "string" ? JSON.parse(editData.calc_json) : editData.calc_json)?.selected_services))) {
            let parsedCalc = null;
            try {
              parsedCalc = typeof editData.calc_json === "string" ? JSON.parse(editData.calc_json) : editData.calc_json;
            } catch (_) {}
            const savedServices = Array.isArray(parsedCalc?.selected_services) ? parsedCalc.selected_services : [];
            if (savedServices.length > 0) {
              const savedIds = savedServices.map((sv) => Number(sv.value));
              const matchedServices = formatted.filter((s) => savedIds.includes(Number(s.value)));
              if (matchedServices.length > 0) {
                setSelectedService(matchedServices);
              }
            } else if (editData?.service_id) {
              let foundService = formatted.find(s => s.value === editData.service_id);
              if (!foundService) {
                foundService = formatted[0]; // fallback to first if not matching
              }
              if (foundService) {
                setSelectedService([foundService]);
              }
            }
            let foundService = formatted.find(s => s.value === editData?.service_id) || formatted[0];
            if (foundService) {
              // Ensure editData's period_type and period_date are in the service's period_types so dropdowns display them
              if (editData.period_type && editData.period_date) {
                if (!Array.isArray(foundService.period_types)) {
                  foundService.period_types = [];
                }
                let ptObj = foundService.period_types.find(p => p.type === editData.period_type);
                if (!ptObj) {
                  ptObj = { type: editData.period_type, dates: [] };
                  foundService.period_types.push(ptObj);
                }
                if (!ptObj.dates.includes(editData.period_date)) {
                  ptObj.dates.unshift(editData.period_date);
                }
              }
            }
          } else {
            setSelectedService((prev) => {
              const prevList = Array.isArray(prev) ? prev : prev ? [prev] : [];
              const stillValid = formatted.filter((s) => prevList.some((p) => p.value === s.value));
              if (stillValid.length > 0) return stillValid;
              return formatted.length === 1 ? [formatted[0]] : [];
            });
          }
        } else {
          if (editData?.service_id) {
            const fallbackService = {
              value: editData.service_id,
              label: editData.service_name || ("Service #" + editData.service_id),
              period_types: editData.period_type && editData.period_date ? [{
                type: editData.period_type,
                dates: [editData.period_date]
              }] : [],
            };
            setServicesList([fallbackService]);
            setSelectedService([fallbackService]);
            if (editData.period_type) setPeriodType(editData.period_type);
            if (editData.period_date) {
              setRawDateValue(editData.period_date);
              setPeriodDate(editData.period_date);
            }
          } else {
            setServicesList([]);
          }
        }
      } catch (err) {
        console.error("Error fetching client services:", err);
        setServicesList([]);
      } finally {
        setLoadingServices(false);
      }
    };

    fetchClientServices();
  }, [selectedClient]);

  // Fetch Completed Jobs when Customer, Client, and Service are selected
  useEffect(() => {
    const clientIds = Array.isArray(selectedClient)
      ? selectedClient.map((c) => c.value).filter(Boolean)
      : selectedClient?.value
        ? [selectedJob?.client_id || (Array.isArray(selectedClient) ? selectedClient[0]?.value : selectedClient?.value)]
        : [];

    const serviceIds = Array.isArray(selectedService)
      ? selectedService.map((s) => s.value).filter(Boolean)
      : selectedService?.value
        ? [(selectedJob?.service_id || (Array.isArray(selectedService) ? selectedService[0]?.value : selectedService?.value))]
        : [];

    if (!practice?.value || clientIds.length === 0 || serviceIds.length === 0) {
      setJobsList([]);
      setSelectedJob([]);
      return;
    }

    let isSubscribed = true;
    const fetchCompletedJobs = async () => {
      try {
        setLoadingJobs(true);
        const staffDetailsStr = localStorage.getItem("staffDetails");
        const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
        const currentStaffId = staffDetails?.id || staffDetails?.staff_id;

        const res = await getJobsBilling(
          {
            customer_id: practice.value,
            client_id: clientIds,
            service_id: serviceIds,
            StaffUserId: currentStaffId,
            status_type: ["6", "7", "17", "18", "19", "20"], // All Completed statuses (Completed, Draft Sent, Update Sent, Filed, etc.)
          },
          getAuthToken()
        );

        if (!isSubscribed) return;

        if (res && res.status && Array.isArray(res.data)) {
          const formatted = res.data.map((j) => {
            let label = j.job_code_id || ("Job #" + j.job_id);
            return {
              value: j.job_id,
              label: label,
              raw_job: j,
              status_name: j.status_name || null,
              existing_billing_status: j.existing_billing_status || null,
            };
          });

          // If editing and editData has job_id not currently in list, keep it
          if (editData?.job_id && !formatted.some((item) => item.value === editData.job_id)) {
            formatted.unshift({
              value: editData.job_id,
              label: editData.job_name || ("Job #" + editData.job_id),
            });
          }

          setJobsList(formatted);

          // Auto-select job only in edit mode if editData.job_id is present
          const applyJobPeriod = (jobItem) => {
            if (!jobItem) return;
            const pType = jobItem.raw_job?.period_type;
            const pDate = jobItem.raw_job?.period_date;
            if (pType) {
              setPeriodType(pType);
              if (pDate) {
                setRawDateValue(pDate);
                setPeriodDate(pDate);
              } else if (editData?.period_date && editData?.job_id === jobItem.value) {
                // If this is the job being edited and editData has the manually selected date, preserve it!
                setRawDateValue(editData.period_date);
                setPeriodDate(editData.period_date);
              } else {
                // If date was not filled in job's other data, keep date empty so user can select manually
                setRawDateValue("");
                setPeriodDate("");
              }
            } else if (editData?.period_type && editData?.job_id === jobItem.value) {
              setPeriodType(editData.period_type);
              setRawDateValue(editData.period_date || "");
              setPeriodDate(editData.period_date || "");
            }
          };

          let parsedCalcJobs = [];
          if (editData?.calc_json) {
            try {
              const parsed = typeof editData.calc_json === "string" ? JSON.parse(editData.calc_json) : editData.calc_json;
              if (Array.isArray(parsed?.selected_jobs)) {
                parsedCalcJobs = parsed.selected_jobs;
              }
            } catch (_) {}
          }

          if (parsedCalcJobs.length > 0) {
            const savedIds = parsedCalcJobs.map((j) => Number(j.value));
            const matchedJobs = formatted.filter((item) => savedIds.includes(Number(item.value)));
            if (matchedJobs.length > 0) {
              setSelectedJob(matchedJobs);
              applyJobPeriod(matchedJobs[0]);
            }
          } else if (editData?.job_id) {
            const found = formatted.find((item) => item.value === editData.job_id);
            if (found) {
              setSelectedJob([found]);
              applyJobPeriod(found);
            }
          } else if (Array.isArray(selectedJob) ? selectedJob.length > 0 : selectedJob) {
            const currentArr = Array.isArray(selectedJob) ? selectedJob : [selectedJob];
            const currentIds = currentArr.map((j) => Number(j?.value));
            const stillValid = formatted.filter((item) => currentIds.includes(Number(item.value)));
            setSelectedJob(stillValid);
            if (stillValid.length > 0) {
              applyJobPeriod(stillValid[0]);
            } else {
              setPeriodType("");
              setRawDateValue("");
              setPeriodDate("");
            }
          } else {
            // No auto-selection when user creates new billing: let user choose job explicitly
            setSelectedJob([]);
            setPeriodType("");
            setRawDateValue("");
            setPeriodDate("");
          }
        } else {
          setJobsList([]);
          setSelectedJob([]);
        }
      } catch (err) {
        console.error("Error fetching completed jobs:", err);
        if (isSubscribed) {
          setJobsList([]);
          setSelectedJob([]);
        }
      } finally {
        if (isSubscribed) setLoadingJobs(false);
      }
    };

    fetchCompletedJobs();

    return () => {
      isSubscribed = false;
    };
  }, [practice, selectedClient, selectedService]);

  // Fetch Incomplete (Not Completed) Jobs when Customer, Client, and Service are selected
  useEffect(() => {
    const clientIds = Array.isArray(selectedClient)
      ? selectedClient.map((c) => c.value).filter(Boolean)
      : selectedClient?.value
        ? [selectedClient.value]
        : [];
    const serviceIds = Array.isArray(selectedService)
      ? selectedService.map((s) => s.value).filter(Boolean)
      : selectedService?.value
        ? [selectedService.value]
        : [];

    if (!practice?.value || clientIds.length === 0) {
      setIncompleteJobsList([]);
      setSelectedIncompleteJob([]);
      return;
    }

    let isSubscribed = true;
    const fetchIncompleteJobs = async () => {
      try {
        setLoadingIncompleteJobs(true);
        const staffDetailsStr = localStorage.getItem("staffDetails");
        const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
        const currentStaffId = staffDetails?.id || staffDetails?.staff_id;

        const res = await getJobsBilling(
          {
            customer_id: practice.value,
            client_id: clientIds,
            ...(serviceIds.length > 0 ? { service_id: serviceIds } : {}),
            StaffUserId: currentStaffId,
            status_type: "not_completed",
          },
          getAuthToken()
        );

        if (!isSubscribed) return;

        if (res && res.status && Array.isArray(res.data)) {
          const formatted = res.data.map((j) => ({
            value: j.job_id,
            label: j.job_code_id || ("Job #" + j.job_id),
            client_id: j.client_id,
            service_id: j.service_id,
            raw_job: j,
          }));
          setIncompleteJobsList(formatted);
          setSelectedIncompleteJob((prev) =>
            Array.isArray(prev)
              ? formatted.filter((item) => prev.some((sj) => sj.value === item.value))
              : []
          );
        } else {
          setIncompleteJobsList([]);
          setSelectedIncompleteJob([]);
        }
      } catch (err) {
        console.error("Error fetching incomplete jobs:", err);
        if (isSubscribed) {
          setIncompleteJobsList([]);
          setSelectedIncompleteJob([]);
        }
      } finally {
        if (isSubscribed) setLoadingIncompleteJobs(false);
      }
    };

    fetchIncompleteJobs();

    return () => {
      isSubscribed = false;
    };
  }, [practice, selectedClient, selectedService]);

  // Format helper for dynamic calendar / period dates
  const formatPeriodDate = (type, val) => {
    if (!val) return "";
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    if (type === "Month") {
      // val is "YYYY-MM"
      const parts = val.split("-");
      if (parts.length === 2) {
        const y = parts[0];
        const m = parseInt(parts[1], 10) - 1;
        return `${months[m] || ""} ${y}`.trim();
      }
      return val;
    }
    if (type === "Week") {
      // val is "YYYY-Www"
      const parts = val.split("-W");
      if (parts.length === 2) {
        return `Week ${parts[1]}, ${parts[0]}`;
      }
      return val;
    }
    if (type === "Quarter") {
      return val;
    }
    if (type === "One-Off" || type === "Year End") {
      // val is "YYYY-MM-DD"
      const d = new Date(val);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      }
      return val;
    }
    return val;
  };

  const getTodayMonthValue = () => {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${d.getFullYear()}-${m}`;
  };

  const getTodayDateValue = () => {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  };

  const getTodayWeekValue = () => {
    const d = new Date();
    const oneJan = new Date(d.getFullYear(), 0, 1);
    const numberOfDays = Math.floor((d - oneJan) / (24 * 60 * 60 * 1000));
    const week = Math.ceil((d.getDay() + 1 + numberOfDays) / 7);
    return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
  };

  // Helper to get all allowed frequency/period types for a service strictly based on Job Other Data
  const getAllowedPeriodTypesForService = (serviceId) => {
    const sId = Number(serviceId);
    // Service 2: Bookkeeping & Service 32: Aus - Bookkeeping
    // Job has: Bookkeeping Frequency -> Daily, Weekly, Fortnightly, Monthly, Quarterly, Yearly, Other
    if (sId === 2 || sId === 32) {
      return ["Daily", "Weekly", "Fortnightly", "Monthly", "Quarterly", "Yearly", "Other"];
    }
    // Service 3: Payroll & Service 31: Aus - Payroll
    // Job has: Payroll Frequency -> Weekly, Fortnightly, Monthly, Quarterly, Yearly
    if (sId === 3 || sId === 31) {
      return ["Weekly", "Fortnightly", "Monthly", "Quarterly", "Yearly"];
    }
    // Service 4: Personal Tax Return
    // Job has: Tax Year dropdown (e.g. 2024/25)
    if (sId === 4) {
      return ["Tax Year"];
    }
    // Service 1: Accounts Production, Service 27: Audit, Service 37: Accounts Finalisation, Service 38: Audit New
    // Job has: Year Ending (Date)
    if (sId === 1 || sId === 27 || sId === 37 || sId === 38) {
      return ["Year End"];
    }
    // Service 8: VAT Returns
    // Job has: Filing Frequency -> Monthly, Quarterly, Yearly
    if (sId === 8) {
      return ["Monthly", "Quarterly", "Yearly", "Period Ending"];
    }
    // Service 6: Management Accounts
    // Job has: Management Accounts Frequency -> Quarterly, Yearly, Monthly, Weekly, Fortnightly, Other
    if (sId === 6) {
      return ["Quarterly", "Yearly", "Monthly", "Weekly", "Fortnightly", "Other"];
    }
    // Service 28: Aus - SMSF & Service 33: Aus - Compliance
    // Job has: Year dropdown (e.g. 2025, 2024...)
    if (sId === 28 || sId === 33) {
      return ["Yearly"];
    }
    // Services without custom Other Data (e.g. Service 5: Admin Support, Service 7: Company Secretarial, etc.)
    return ["Monthly", "Weekly", "Fortnightly", "Quarterly", "Yearly", "Year End", "Tax Year", "Date Received"];
  };

  // Helper to get fallback options for standard period types if job or service doesn't have populated dates
  const getStandardOptionsForPeriodType = (pType) => {
    if (!pType) return [];
    const t = String(pType).trim().toLowerCase();
    const currentYear = new Date().getFullYear();

    // 0. Daily (Last 30 days)
    if (t === "daily" || t === "day") {
      const list = [];
      const today = new Date();
      for (let i = 0; i < 30; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        list.push(`${day}/${month}/${year}`);
      }
      return list;
    }

    // 1. Tax Year (Matching Personal Tax Return options exactly)
    if (t === "tax year") {
      return [
        "2018/19", "2019/20", "2020/21", "2021/22", "2022/23",
        "2023/24", "2024/25", "2025/26", "2026/27", "2027/28"
      ];
    }

    // 2. Year End (Recent year ends for Accounts Production, Audit, etc.)
    if (t === "year end" || t === "year ending") {
      const list = [];
      for (let y = currentYear + 1; y >= currentYear - 5; y--) {
        list.push(`31/03/${y}`);
        list.push(`30/04/${y}`);
        list.push(`31/05/${y}`);
        list.push(`31/12/${y}`);
      }
      return list;
    }

    // 3. Quarterly (Matching Job Other Data: Q1 2026, Q2 2026, Q3 2026, Q4 2026)
    if (t === "quarterly" || t === "quarter") {
      const list = [];
      for (let y = currentYear + 1; y >= currentYear - 4; y--) {
        ["Q1", "Q2", "Q3", "Q4"].forEach(q => list.push(`${q} ${y}`));
      }
      return list;
    }

    // 4. Year / Yearly (Matching Job Other Data Year dropdown: 2026, 2025...)
    if (t === "year" || t === "yearly") {
      const list = [];
      for (let y = currentYear + 1; y >= currentYear - 5; y--) {
        list.push(String(y));
      }
      return list;
    }

    // 5. Monthly (Matching Job Other Data: Month Year e.g. "November 2026")
    if (t === "monthly" || t === "month") {
      const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const list = [];
      for (let y = currentYear; y >= currentYear - 3; y--) {
        for (let m = 11; m >= 0; m--) {
          list.push(`${months[m]} ${y}`);
        }
      }
      return list;
    }

    // 6. Weekly (Matching Job Other Data: Week, Month, Year e.g. "Week 1, November, 2026")
    if (t === "weekly" || t === "week") {
      const list = [];
      const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      for (let y = currentYear; y >= currentYear - 2; y--) {
        const startM = y === currentYear ? new Date().getMonth() : 11;
        for (let m = startM; m >= 0; m--) {
          for (let w = 4; w >= 1; w--) {
            list.push(`Week ${w}, ${months[m]}, ${y}`);
          }
        }
      }
      return list;
    }

    // 7. Fortnightly (Matching Job Other Data: Fortnight, Month, Year e.g. "1st Half, November, 2026")
    if (t === "fortnightly" || t === "fortnight") {
      const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const list = [];
      for (let y = currentYear; y >= currentYear - 2; y--) {
        const startM = y === currentYear ? new Date().getMonth() : 11;
        for (let m = startM; m >= 0; m--) {
          list.push(`2nd Half, ${months[m]}, ${y}`);
          list.push(`1st Half, ${months[m]}, ${y}`);
        }
      }
      return list;
    }

    // 8. Period Ending / VAT
    if (t === "period ending") {
      const list = [];
      for (let y = currentYear + 1; y >= currentYear - 3; y--) {
        ["31/03", "30/06", "30/09", "31/12"].forEach(d => list.push(`${d}/${y}`));
      }
      return list;
    }

    return [];
  };

  // Step 2 Form State
  const [assignmentName, setAssignmentName] = useState("");
  const [workType, setWorkType] = useState("Yearend");
  const [periodType, setPeriodType] = useState(editData?.period_type || "Month");
  const [periodDate, setPeriodDate] = useState(
    editData?.period_date || formatPeriodDate("Month", getTodayMonthValue())
  );
  const [rawDateValue, setRawDateValue] = useState(
    editData?.period_type === "Month" ? getTodayMonthValue() : ""
  );

  // Structured sub-input states matching Job Other Data
  const [subYear, setSubYear] = useState(String(new Date().getFullYear()));
  const [subMonth, setSubMonth] = useState("November");
  const [subWeek, setSubWeek] = useState("Week 1");
  const [subFortnight, setSubFortnight] = useState("1st Half");
  const [subQuarter, setSubQuarter] = useState("Q1");
  const [subTaxYear, setSubTaxYear] = useState("2024/25");
  const [subDailyDate, setSubDailyDate] = useState("");
  const [subYearEndDate, setSubYearEndDate] = useState(`31/03/${new Date().getFullYear()}`);
  const [subOtherFromDate, setSubOtherFromDate] = useState("");
  const [subOtherToDate, setSubOtherToDate] = useState("");

  // Synchronize periodDate whenever periodType or structured sub-input states change
  useEffect(() => {
    // If the job already has a fixed period_date from its Other Data and periodType matches, keep it fixed
    const primaryJob = Array.isArray(selectedJob) ? selectedJob[0] : selectedJob;
    if (primaryJob?.raw_job?.period_date && periodType === primaryJob.raw_job.period_type) {
      setPeriodDate(primaryJob.raw_job.period_date);
      setRawDateValue(primaryJob.raw_job.period_date);
      return;
    }

    if (!periodType) return;
    const pt = periodType.toLowerCase().trim();

    if (pt === "weekly" || pt === "week") {
      const val = `${subWeek}, ${subMonth}, ${subYear}`;
      setPeriodDate(val);
      setRawDateValue(val);
    } else if (pt === "monthly" || pt === "month") {
      const val = `${subMonth} ${subYear}`;
      setPeriodDate(val);
      setRawDateValue(val);
    } else if (pt === "fortnightly" || pt === "fortnight") {
      const val = `${subFortnight}, ${subMonth}, ${subYear}`;
      setPeriodDate(val);
      setRawDateValue(val);
    } else if (pt === "quarterly" || pt === "quarter") {
      const val = `${subQuarter} ${subYear}`;
      setPeriodDate(val);
      setRawDateValue(val);
    } else if (pt === "yearly" || pt === "year") {
      setPeriodDate(subYear);
      setRawDateValue(subYear);
    } else if (pt === "tax year") {
      setPeriodDate(subTaxYear);
      setRawDateValue(subTaxYear);
    } else if (pt === "daily" || pt === "day") {
      setPeriodDate(subDailyDate);
      setRawDateValue(subDailyDate);
    } else if (pt === "year end" || pt === "year ending") {
      setPeriodDate(subYearEndDate);
      setRawDateValue(subYearEndDate);
    } else if (pt === "other") {
      if (subOtherFromDate && subOtherToDate) {
        const val = `${subOtherFromDate} to ${subOtherToDate}`;
        setPeriodDate(val);
        setRawDateValue(val);
      } else if (subOtherFromDate) {
        setPeriodDate(subOtherFromDate);
        setRawDateValue(subOtherFromDate);
      } else {
        setPeriodDate("");
        setRawDateValue("");
      }
    }
  }, [periodType, subYear, subMonth, subWeek, subFortnight, subQuarter, subTaxYear, subDailyDate, subYearEndDate, subOtherFromDate, subOtherToDate, selectedJob]);

  // Step 3 Multi-Model Dynamic Form States
  const [submitting, setSubmitting] = useState(false);
  const [saveAction, setSaveAction] = useState(null); // 'save' (Draft) or 'submit' (Approval)
  // 1. Adhoc states: Selected role and hours
  const [adhocRole, setAdhocRole] = useState("adhoc_accountants");
  const [adhocHours, setAdhocHours] = useState("");

  // 2. FTE states: Quantity / Count overrides if needed (default from customer agreement)
  const [fteAccountantQty, setFteAccountantQty] = useState("0");
  const [fteBookkeeperQty, setFteBookkeeperQty] = useState("0");
  const [ftePayrollQty, setFtePayrollQty] = useState("0");
  const [fteTaxQty, setFteTaxQty] = useState("0");
  const [fteAdminQty, setFteAdminQty] = useState("0");

  // 3. Percentage Model state: Base amounts for each percentage category
  const [percentageBaseAmounts, setPercentageBaseAmounts] = useState({});
  const [percentageBaseAmount, setPercentageBaseAmount] = useState("");

  // 4. Customised Pricing state: Completed number of jobs
  const [customJobsCount, setCustomJobsCount] = useState("");

  // 5. Discount % state (Optional percentage discount applied on Gross Amount)
  const [discountPct, setDiscountPct] = useState("");

  // Optional Remark state
  const [remarkText, setRemarkText] = useState(editData?.remark || "");

  // Contributors State & Staff Options from Timesheet
  const [contributors, setContributors] = useState([]);
  const [timesheetStaffList, setTimesheetStaffList] = useState([]);
  const [loadingContributors, setLoadingContributors] = useState(false);

  // Fetch timesheet staff when practice, selectedClient or selectedService changes
  useEffect(() => {
    // If editing existing submission and contributors already populated from editData, preserve them
    if (editData && Array.isArray(editData.contributors) && editData.contributors.length > 0) {
      return;
    }

    const fetchTimesheetStaff = async () => {
      if (!practice?.value || !(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient)?.value) {
        setTimesheetStaffList([]);
        return;
      }

      try {
        setLoadingContributors(true);
        const payload = {
          customer_id: practice.value,
          client_id: selectedJob?.client_id || (Array.isArray(selectedClient) ? selectedClient[0]?.value : selectedClient?.value),
          service_id: selectedService?.value || null,
          period_date: periodDate || null,
          job_id: (Array.isArray(selectedJob) ? selectedJob[0]?.value : selectedJob?.value) || (Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob[0]?.value : selectedIncompleteJob?.value) || null,
        };

        const res = await getTimesheetContributorsBilling(payload, getAuthToken());
        if (res && res.status) {
          const list = (res.data && Array.isArray(res.data)) ? res.data : [];
          setTimesheetStaffList(list);

          // By default, add only the first contributor (user can add remaining via "Add contributor")
          if (list.length > 0) {
            const first = list[0];
            const newContributors = [
              {
                id: Date.now(),
                staff_id: first.staff_id,
                name: first.staff_name,
                total_hours: first.total_hours || null,
                mode: null, // "pct" or "flat"
                pct: "",
                amount: "",
              },
            ];

            setContributors(newContributors);
          } else {
            // No staff found for this client & service
            setContributors([]);
          }
        }
      } catch (err) {
        console.error("Error fetching timesheet contributors:", err);
      } finally {
        setLoadingContributors(false);
      }
    };

    fetchTimesheetStaff();
  }, [practice, selectedClient, selectedService, selectedJob, periodDate]);

  const engagementsData = {
    alpha_adhoc: {
      client: "Alpha Retail Ltd (Demo Accountants LLP)",
      serviceLine: "Accounts Finalisation",
      model: "Adhoc",
      manager: "Ravi Manager",
      currency: "GBP",
      rate: 22.0,
    },
    peak_fte: {
      client: "Peak Digital Ltd (Acorn Accountancy LLP)",
      serviceLine: "Bookkeeping",
      model: "FTE",
      manager: "David Smith",
      currency: "GBP",
      rate: 1850.0,
      subTitle: "Acorn Accountancy LLP — FTE — Bookkeeping",
    },
    glen_adhoc: {
      client: "Glen View Hotels (Highland Chartered CPAs)",
      serviceLine: "Payroll",
      model: "Adhoc",
      manager: "Sarah Jenkins",
      currency: "GBP",
      rate: 25.0,
      subTitle: "Highland Chartered CPAs — Adhoc — Payroll",
    },
  };

  const selectedEngData = engagementsData[engagement] || engagementsData.alpha_adhoc;

  // Dynamic calculations based on selected engagement model(s)
  const activeEngagementsList = Array.isArray(selectedEngagement)
    ? selectedEngagement
    : selectedEngagement?.model
      ? [selectedEngagement]
      : [];

  // Helper to find model by type
  const getSelectedModelData = (type) => {
    const found = activeEngagementsList.find(
      (m) => m?.model?.model_type === type || m?.value === type
    );
    return found?.model || null;
  };

  const adhocModelData = getSelectedModelData("Adhoc");
  const fteModelData = getSelectedModelData("FTE");
  const percentageModelData = getSelectedModelData("Percentage");
  const customisedModelData = getSelectedModelData("Customised");

  // 1. Adhoc Amount
  const getAdhocHourlyRate = () => {
    if (!adhocModelData?.details) return 0;
    // Check currently selected role, or fallback to first available role with a rate
    let rateVal = adhocModelData.details[adhocRole];
    if ((rateVal === null || rateVal === undefined || rateVal === "") || parseFloat(rateVal) === 0) {
      const allAdhocKeys = [
        "adhoc_bookkeepers",
        "adhoc_accountants",
        "adhoc_payroll_experts",
        "adhoc_tax_experts",
        "adhoc_admin_staff",
      ];
      const validKey = allAdhocKeys.find((k) => parseFloat(adhocModelData.details[k]) > 0);
      if (validKey) {
        rateVal = adhocModelData.details[validKey];
      }
    }
    return parseFloat(rateVal) || 0;
  };
  const adhocRate = getAdhocHourlyRate();
  const adhocHoursNum = parseFloat(adhocHours) || 0;
  const adhocTotal = adhocHoursNum * adhocRate;

  // 2. FTE Amount
  const calculateFteTotal = () => {
    if (!fteModelData?.details) return 0;
    const d = fteModelData.details;
    const accQty = parseFloat(fteAccountantQty) || 0;
    const accFee = parseFloat(d.fee_per_accountant) || 0;

    const bkQty = parseFloat(fteBookkeeperQty) || 0;
    const bkFee = parseFloat(d.fee_per_bookkeeper) || 0;

    const prQty = parseFloat(ftePayrollQty) || 0;
    const prFee = parseFloat(d.fee_per_payroll_expert) || 0;

    const txQty = parseFloat(fteTaxQty) || 0;
    const txFee = parseFloat(d.fee_per_tax_expert) || 0;

    const adQty = parseFloat(fteAdminQty) || 0;
    const adFee = parseFloat(d.fee_per_admin_staff) || 0;

    return (accQty * accFee) + (bkQty * bkFee) + (prQty * prFee) + (txQty * txFee) + (adQty * adFee);
  };
  const fteTotal = calculateFteTotal();

  // 3. Percentage Amount across all configured fields
  const getPercentageModelFields = () => {
    if (!percentageModelData?.details) return [];
    const d = percentageModelData.details;
    const allDefs = [
      { key: "total_outsourcing", label: "Total Outsourcing" },
      { key: "accountants", label: "Accountants" },
      { key: "bookkeepers", label: "Bookkeepers" },
      { key: "payroll_experts", label: "Payroll Experts" },
      { key: "tax_experts", label: "Tax Experts" },
      { key: "admin_staff", label: "Admin/Other Staff" },
    ];
    // Filter only those fields where percentage value is entered / exists
    return allDefs
      .map((def) => {
        const val = parseFloat(d[def.key]);
        return {
          ...def,
          pct: !isNaN(val) && val > 0 ? val : null,
        };
      })
      .filter((item) => item.pct !== null);
  };

  const percentageFieldsList = getPercentageModelFields();

  const calculatePercentageTotal = () => {
    if (percentageFieldsList.length === 0) return 0;
    return percentageFieldsList.reduce((acc, f) => {
      const baseVal = parseFloat(percentageBaseAmounts[f.key]) || 0;
      return acc + (baseVal * f.pct) / 100;
    }, 0);
  };

  const percentageTotal = calculatePercentageTotal();

  // 4. Customised Pricing Amount (matches selectedService)
  const getCustomPricingDetails = () => {
    if (!customisedModelData?.details || !Array.isArray(customisedModelData.details)) {
      return { costPerJob: 0, maxJobs: 0 };
    }
    let match = null;
    if (selectedService?.value) {
      match = customisedModelData.details.find((c) => String(c.service_id) === String((selectedJob?.service_id || (Array.isArray(selectedService) ? selectedService[0]?.value : selectedService?.value))));
    }
    if (!match) {
      match = customisedModelData.details[0];
    }
    return {
      costPerJob: parseFloat(match?.cost_per_job) || 0,
      maxJobs: parseFloat(match?.minimum_number_of_jobs) || 0,
    };
  };
  const { costPerJob: customCostPerJob, maxJobs: customMaxJobs } = getCustomPricingDetails();
  const customJobsCountNum = parseFloat(customJobsCount) || 0;
  const customTotal = customJobsCountNum * customCostPerJob;

  // Gross Total across all active models
  let grandTotal = 0;
  if (adhocModelData) grandTotal += adhocTotal;
  if (fteModelData) grandTotal += fteTotal;
  if (percentageModelData) grandTotal += percentageTotal;
  if (customisedModelData) grandTotal += customTotal;

  // Gross & Discount calculations
  const grossAmount = grandTotal;
  const discountPctNum = Math.min(100, Math.max(0, parseFloat(discountPct) || 0));
  const discountAmt = (grossAmount * discountPctNum) / 100;
  const netAmount = Math.max(0, grossAmount - discountAmt);

  // Calculate total allocated percentage & amount across all contributors
  // Net Amount is the basis (£ netAmount)
  const computeContributorValues = (c, net) => {
    if (c.mode === "pct" && c.pct !== "") {
      const p = parseFloat(c.pct) || 0;
      const amt = net > 0 ? parseFloat(((net * p) / 100).toFixed(2)) : 0;
      return { pct: p, amount: amt };
    }
    if (c.mode === "flat" && c.amount !== "") {
      const amt = parseFloat(c.amount) || 0;
      const p = net > 0 ? parseFloat(((amt / net) * 100).toFixed(2)) : 0;
      return { pct: p, amount: amt };
    }
    return { pct: 0, amount: 0 };
  };

  // Exact penny-balanced calculation of contributor values
  const getBalancedContributors = (list, net) => {
    if (!list || list.length === 0) return { list: [], totalAmt: 0, totalPct: 0, remAmt: 0, remPct: 0 };

    let totalPct = 0;
    let totalAmt = 0;

    const values = list.map((c) => {
      const v = computeContributorValues(c, net);
      totalPct += v.pct;
      totalAmt += v.amount;
      return { ...c, calculatedPct: v.pct, calculatedAmt: v.amount };
    });

    totalPct = parseFloat(totalPct.toFixed(2));
    totalAmt = parseFloat(totalAmt.toFixed(2));

    // If total percentage is strictly 100%, guarantee sum of amounts exactly equals netAmount (no 1 penny mismatch)
    if (totalPct === 100) {
      totalAmt = net;
    }

    const remAmt = parseFloat(Math.max(0, net - totalAmt).toFixed(2));
    const remPct = parseFloat(Math.max(0, 100 - totalPct).toFixed(2));

    return {
      list: values,
      totalAmt,
      totalPct,
      remAmt,
      remPct,
    };
  };

  const balanced = getBalancedContributors(contributors, netAmount);
  const totalAllocatedPct = balanced.totalPct;
  const totalAllocatedAmt = balanced.totalAmt;
  const remainingAmt = balanced.remAmt;
  const remainingPct = balanced.remPct;

  // Check if exactly 100% and exact net amount is distributed
  // If 100% discount is applied (netAmount === 0), contributor allocation is not required (£0 billable)
  const isFullyAllocated = netAmount === 0
    ? true
    : (totalAllocatedPct === 100 && Math.abs(totalAllocatedAmt - netAmount) < 0.001);

  // Distribute equally across current contributors
  const handleDistributeEqually = () => {
    if (!contributors || contributors.length === 0) return;
    const count = contributors.length;
    const equalPct = parseFloat((100 / count).toFixed(2));

    // Distribute percentages so they sum to exactly 100%
    setContributors(
      contributors.map((c, idx) => {
        let p = equalPct;
        if (idx === count - 1) {
          p = parseFloat((100 - equalPct * (count - 1)).toFixed(2));
        }
        const amt = netAmount > 0 ? parseFloat(((netAmount * p) / 100).toFixed(2)) : 0;
        return {
          ...c,
          mode: "pct",
          pct: String(p),
          amount: amt > 0 ? String(amt) : "",
        };
      })
    );
  };

  // Synchronize contributors when netAmount changes (e.g. hours, rates or discounts change)
  useEffect(() => {
    if (prevNetAmountRef.current === null) {
      prevNetAmountRef.current = netAmount;
      return;
    }
    if (prevNetAmountRef.current === netAmount) {
      return;
    }
    prevNetAmountRef.current = netAmount;

    setContributors((prev) =>
      prev.map((c) => {
        if (c.mode === "pct" && c.pct !== "") {
          const p = parseFloat(c.pct) || 0;
          const amt = netAmount > 0 ? parseFloat(((netAmount * p) / 100).toFixed(2)) : 0;
          return {
            ...c,
            amount: amt > 0 ? String(amt) : "",
          };
        } else if (c.mode === "flat" && c.amount !== "") {
          const amt = parseFloat(c.amount) || 0;
          const p = netAmount > 0 ? parseFloat(((amt / netAmount) * 100).toFixed(2)) : 0;
          return {
            ...c,
            pct: p > 0 ? String(p) : "",
          };
        }
        return c;
      })
    );
  }, [netAmount]);

  const handleAddContributor = () => {
    // Find first staff from timesheet list that is not yet selected in contributors
    const unselected = timesheetStaffList.find(
      (ts) => !contributors.some((c) => String(c.staff_id) === String(ts.staff_id))
    ) || timesheetStaffList[0] || {};

    setContributors([
      ...contributors,
      {
        id: Date.now(),
        staff_id: unselected.staff_id || null,
        name: unselected.staff_name || "",
        total_hours: unselected.total_hours || null,
        mode: null,
        pct: "",
        amount: "",
      },
    ]);
  };

  const handleRemoveContributor = (id) => {
    setContributors(contributors.filter((c) => c.id !== id));
  };

  const handleContributorChange = (id, field, value) => {
    setContributors((prevContribs) => {
      const updated = prevContribs.map((c) => {
        if (c.id !== id) return c;
        if (field === "staff_id") {
          const selectedObj = timesheetStaffList.find((s) => String(s.staff_id) === String(value));
          return {
            ...c,
            staff_id: Number(value),
            name: selectedObj?.staff_name || c.name,
            total_hours: selectedObj?.total_hours || null,
          };
        }

        // Percentage Input Change (Freely editable by user, capped at 100%)
        if (field === "pct") {
          if (value === "") {
            return { ...c, mode: null, pct: "", amount: "" };
          }
          let numVal = parseFloat(value);
          if (isNaN(numVal) || numVal < 0) numVal = 0;
          if (numVal > 100) numVal = 100;

          const calculatedAmt = netAmount > 0 ? parseFloat(((netAmount * numVal) / 100).toFixed(2)) : 0;
          return {
            ...c,
            mode: "pct",
            pct: String(numVal),
            amount: calculatedAmt > 0 ? String(calculatedAmt) : "",
          };
        }

        // Flat Amount Input Change (Freely editable by user, capped at netAmount)
        if (field === "amount") {
          if (value === "") {
            return { ...c, mode: null, pct: "", amount: "" };
          }
          let numVal = parseFloat(value);
          if (isNaN(numVal) || numVal < 0) numVal = 0;
          if (netAmount > 0 && numVal > netAmount) numVal = netAmount;

          const calculatedPct = netAmount > 0 ? parseFloat(((numVal / netAmount) * 100).toFixed(2)) : 0;
          return {
            ...c,
            mode: "flat",
            amount: String(numVal),
            pct: calculatedPct > 0 ? String(calculatedPct) : "",
          };
        }

        return { ...c, [field]: value };
      });

      // Exact Penny Balancing:
      // If the sum of entered percentages is exactly 100%, ensure the sum of amounts exactly equals netAmount
      // by adjusting the rounding difference (e.g. ±£0.01) on the currently edited row or last row
      if (netAmount > 0) {
        let currentTotalPct = 0;
        let currentTotalAmt = 0;
        updated.forEach((c) => {
          const vals = computeContributorValues(c, netAmount);
          currentTotalPct += vals.pct;
          currentTotalAmt += vals.amount;
        });

        currentTotalPct = parseFloat(currentTotalPct.toFixed(2));
        currentTotalAmt = parseFloat(currentTotalAmt.toFixed(2));

        if (Math.abs(currentTotalPct - 100) < 0.001) {
          const diff = parseFloat((netAmount - currentTotalAmt).toFixed(2));
          if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05) {
            // Find row to adjust penny difference
            const targetIndex = updated.findIndex((c) => c.id === id);
            const adjustIndex = targetIndex >= 0 ? targetIndex : updated.length - 1;
            if (adjustIndex >= 0 && updated[adjustIndex].amount !== "") {
              const adjustedAmt = parseFloat((parseFloat(updated[adjustIndex].amount) + diff).toFixed(2));
              updated[adjustIndex] = {
                ...updated[adjustIndex],
                amount: String(adjustedAmt),
              };
            }
          }
        }
      }

      return updated;
    });
  };

  const handleSubmit = async (submitType = "submit") => {
    if (typeof submitType === "object" && submitType.preventDefault) {
      submitType.preventDefault();
      submitType = "submit";
    }

    if (!practice || !practice.value) {
      sweatalert.fire({
        icon: "warning",
        title: "Customer Required",
        text: "Please select an Accounting Practice / Customer.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    if (!(Array.isArray(selectedClient) ? selectedClient.length > 0 : Boolean(selectedClient?.value))) {
      sweatalert.fire({
        icon: "warning",
        title: "Client Required",
        text: "Please select a Client in Step 2.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    if (!selectedService || !(selectedJob?.service_id || (Array.isArray(selectedService) ? selectedService[0]?.value : selectedService?.value))) {
      sweatalert.fire({
        icon: "warning",
        title: "Service Required",
        text: "Please select a Service in Step 2.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    const hasCompletedJob = Array.isArray(selectedJob) ? selectedJob.length > 0 : Boolean(selectedJob?.value);
    const hasIncompleteJob = Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob.length > 0 : Boolean(selectedIncompleteJob?.value);
    if (!hasCompletedJob && !hasIncompleteJob) {
      sweatalert.fire({
        icon: "warning",
        title: "Job Required",
        text: "Please select at least one Job or Incomplete Job in Step 2.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    if (grandTotal <= 0) {
      sweatalert.fire({
        icon: "warning",
        title: "Billable Amount Required",
        text: "Billable figures must result in an amount greater than £0.00.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    // --- ENGAGEMENT MODEL VALIDATIONS ---

    // 1. FTE Resource Agreement Caps Validation
    if (fteModelData && fteModelData.details) {
      const fteChecks = [
        {
          label: "Accountants",
          val: parseFloat(fteAccountantQty) || 0,
          limit: parseFloat(fteModelData.details.number_of_accountants) || 0,
        },
        {
          label: "Bookkeepers",
          val: parseFloat(fteBookkeeperQty) || 0,
          limit: parseFloat(fteModelData.details.number_of_bookkeepers) || 0,
        },
        {
          label: "Payroll Experts",
          val: parseFloat(ftePayrollQty) || 0,
          limit: parseFloat(fteModelData.details.number_of_payroll_experts) || 0,
        },
        {
          label: "Tax Experts",
          val: parseFloat(fteTaxQty) || 0,
          limit: parseFloat(fteModelData.details.number_of_tax_experts) || 0,
        },
        {
          label: "Admin Staff",
          val: parseFloat(fteAdminQty) || 0,
          limit: parseFloat(fteModelData.details.number_of_admin_staff) || 0,
        },
      ];

      for (const check of fteChecks) {
        if (check.limit > 0 && check.val > check.limit) {
          sweatalert.fire({
            icon: "warning",
            title: "Agreement Limit Exceeded",
            text: `Cannot bill ${check.val} ${check.label}. The customer agreement allows a maximum of ${check.limit} ${check.label}.`,
            confirmButtonColor: "#26bdf0",
          });
          return;
        }
        if (check.val < 0) {
          sweatalert.fire({
            icon: "warning",
            title: "Invalid Quantity",
            text: `${check.label} quantity cannot be negative.`,
            confirmButtonColor: "#26bdf0",
          });
          return;
        }
      }
    }

    // 2. Customised Pricing Max Jobs Validation
    if (customisedModelData) {
      if (customJobsCount !== "" && (!Number.isInteger(Number(customJobsCount)) || Number(customJobsCount) < 0)) {
        sweatalert.fire({
          icon: "warning",
          title: "Invalid Completed Jobs",
          text: "Completed jobs must be a whole positive integer (no decimal points allowed).",
          confirmButtonColor: "#26bdf0",
        });
        return;
      }
      if (customMaxJobs > 0 && customJobsCountNum > customMaxJobs) {
        sweatalert.fire({
          icon: "warning",
          title: "Maximum Jobs Exceeded",
          text: `Completed jobs (${customJobsCountNum}) cannot be greater than the agreed limit of ${customMaxJobs} jobs.`,
          confirmButtonColor: "#26bdf0",
        });
        return;
      }
    }

    // 3. Adhoc Hours Validation
    if (adhocModelData) {
      if (adhocHoursNum < 0) {
        sweatalert.fire({
          icon: "warning",
          title: "Invalid Hours",
          text: "Adhoc hours cannot be negative.",
          confirmButtonColor: "#26bdf0",
        });
        return;
      }
    }

    // 4. Percentage Turnover Validation
    if (percentageModelData) {
      for (const field of percentageFieldsList) {
        const val = parseFloat(percentageBaseAmounts[field.key]) || 0;
        if (val < 0) {
          sweatalert.fire({
            icon: "warning",
            title: "Invalid Base Amount",
            text: `Base value for ${field.label} cannot be negative.`,
            confirmButtonColor: "#26bdf0",
          });
          return;
        }
      }
    }

    /* Temporarily disabled Revenue Split allocation check
    if (!isFullyAllocated) {
      sweatalert.fire({
        icon: "warning",
        title: "Revenue Allocation Incomplete",
        text: `Revenue split across contributors must total exactly 100% (£${netAmount.toFixed(2)}). Currently allocated: ${totalAllocatedPct}% (£${totalAllocatedAmt.toFixed(2)}). Remaining: £${remainingAmt.toFixed(2)} (${remainingPct}%).`,
        confirmButtonColor: "#26bdf0",
      });
      return;
    }
    */

    // If this submission was already submitted (e.g. Pending Manager Approval, Returned, etc.), draft save is not permitted
    const isAlreadySubmitted = Boolean(
      editSubmissionId && editStatus && String(editStatus).toLowerCase() !== "draft"
    );
    if (submitType === "save" && isAlreadySubmitted) {
      sweatalert.fire({
        icon: "warning",
        title: "Draft Not Allowed",
        text: "This billing has already been submitted for approval and cannot be converted back to a draft. Please use 'Update & Submit'.",
        confirmButtonColor: "#26bdf0",
      });
      return;
    }

    // Confirmation Popup before submission
    const isDraftAction = submitType === "save";
    const isFullDiscount = discountPctNum === 100;

    let confirmTitle = isDraftAction ? "Save as Draft?" : (editSubmissionId ? "Update Billing?" : "Submit Billing?");
    let confirmText = isDraftAction
      ? "Draft saves keep the billing editable. Would you like to save this draft?"
      : isFullDiscount
        ? "You are applying a 100% discount to this bill. Are you sure you want to submit it?"
        : (editSubmissionId ? "Are you sure you want to update this billing submission?" : "Are you sure you want to submit this billing for approval?");
    let confirmBtn = isDraftAction
      ? "Yes, Save Draft"
      : isFullDiscount
        ? "Yes, Submit with 100% Discount"
        : (editSubmissionId ? "Yes, Update" : "Yes, Submit");

    const confirmResult = await sweatalert.fire({
      icon: isFullDiscount ? "warning" : "question",
      title: confirmTitle,
      text: confirmText,
      showCancelButton: true,
      confirmButtonText: confirmBtn,
      cancelButtonText: "Cancel",
      confirmButtonColor: isFullDiscount ? "#ea5455" : isDraftAction ? "#26bdf0" : "#28c76f",
      cancelButtonColor: "#6c757d",
    });

    if (!confirmResult.isConfirmed) {
      return;
    }

    try {
      setSubmitting(true);
      setSaveAction(submitType);

      const staffDetailsStr = localStorage.getItem("staffDetails");
      const staffDetails = staffDetailsStr ? JSON.parse(staffDetailsStr) : null;
      let token = null;
      try {
        const rawToken = localStorage.getItem("token");
        token = rawToken ? JSON.parse(rawToken) : null;
      } catch (err) {
        token = localStorage.getItem("token");
      }
      if (!token && staffDetails) {
        token = staffDetails.login_auth_token;
      }

      // Generate clean Nomisma period label e.g. "Sep-26"
      const periodLabel = periodDate?.trim() || "Period";
      const clientLabels = Array.isArray(selectedClient)
        ? selectedClient.map((c) => c?.label).filter(Boolean).join(", ")
        : selectedClient?.label || "";
      const serviceLabels = Array.isArray(selectedService)
        ? selectedService.map((s) => s?.label).filter(Boolean).join(", ")
        : selectedService?.label || "";
      const nomismaDescription = `${clientLabels} - ${serviceLabels} - ${periodDate}`;

      // Detailed calc json breakdown
      const calcBreakdown = {
        adhoc: adhocModelData ? { role: adhocRole, rate: adhocRate, hours: adhocHoursNum, total: adhocTotal } : null,
        fte: fteModelData ? {
          total: fteTotal,
          accountants: fteAccountantQty !== "" ? parseFloat(fteAccountantQty) || 0 : 0,
          fee_per_accountant: parseFloat(fteModelData.details?.fee_per_accountant || 0),
          bookkeepers: fteBookkeeperQty !== "" ? parseFloat(fteBookkeeperQty) || 0 : 0,
          fee_per_bookkeeper: parseFloat(fteModelData.details?.fee_per_bookkeeper || 0),
          payroll: ftePayrollQty !== "" ? parseFloat(ftePayrollQty) || 0 : 0,
          fee_per_payroll: parseFloat(fteModelData.details?.fee_per_payroll_expert || 0),
          tax: fteTaxQty !== "" ? parseFloat(fteTaxQty) || 0 : 0,
          fee_per_tax: parseFloat(fteModelData.details?.fee_per_tax_expert || 0),
          admin: fteAdminQty !== "" ? parseFloat(fteAdminQty) || 0 : 0,
          fee_per_admin: parseFloat(fteModelData.details?.fee_per_admin_staff || 0),
        } : null,
        percentage: percentageModelData ? {
          items: percentageFieldsList.map((f) => ({
            key: f.key,
            label: f.label,
            pct: f.pct,
            base: parseFloat(percentageBaseAmounts[f.key]) || 0,
            subtotal: ((parseFloat(percentageBaseAmounts[f.key]) || 0) * f.pct) / 100,
          })),
          total: percentageTotal,
        } : null,
        customised: customisedModelData ? { service: selectedService.label, costPerJob: customCostPerJob, count: customJobsCountNum, total: customTotal } : null,
        grossAmount: grossAmount,
        discountPct: discountPctNum,
        discountAmt: discountAmt,
        netAmount: netAmount,
        grandTotal: netAmount,
        selected_clients: Array.isArray(selectedClient) ? selectedClient.map((c) => ({ value: c.value, label: c.label, client_id: c.client_id || c.value })) : [],
        selected_services: Array.isArray(selectedService) ? selectedService.map((s) => ({ value: s.value, label: s.label })) : [],
        selected_jobs: Array.isArray(selectedJob) ? selectedJob.map((j) => ({ value: j.value, label: j.label, client_id: j.client_id, service_id: j.service_id, budgeted_hours: j.budgeted_hours ?? j.raw_job?.total_hours ?? j.raw_job?.budgeted_hours ?? null, raw_job: j.raw_job || null })) : [],
        selected_incomplete_jobs: Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob.map((j) => ({ value: j.value, label: j.label, client_id: j.client_id, service_id: j.service_id, budgeted_hours: j.budgeted_hours ?? j.raw_job?.total_hours ?? j.raw_job?.budgeted_hours ?? null, raw_job: j.raw_job || null })) : [],
        billing_month: billingMonth || null,
      };

      const payload = {
        StaffUserId: staffDetails?.id || null,
        edit_submission_id: editSubmissionId || null,
        submission_id: editSubmissionId || null,
        customer_id: practice.value,
        client_id: selectedJob?.client_id || (Array.isArray(selectedClient) ? selectedClient[0]?.value : selectedClient?.value),
        service_id: (selectedJob?.service_id || (Array.isArray(selectedService) ? selectedService[0]?.value : selectedService?.value)),
        job_id: (Array.isArray(selectedJob) ? selectedJob[0]?.value : selectedJob?.value) || (Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob[0]?.value : selectedIncompleteJob?.value) || null,
        period_type: periodType,
        period_date: periodDate,
        period_label: periodLabel,
        engagement_model: activeEngagementsList.map((m) => m?.label || m?.value).join(", "),
        calc_json: calcBreakdown,
        gross_amount: grossAmount,
        discount_pct: discountPctNum,
        discount_amt: discountAmt,
        net_amount: netAmount,
        currency: "GBP",
        nomisma_description: nomismaDescription,
        remark: remarkText ? remarkText.trim() : null,
        action: submitType,
        // Keep existing manager_id if editing an existing submission, or backend will resolve staff's Line Manager
        manager_id: editData?.manager_id || null,
        contributors: contributors.map((c, idx) => {
          const vals = computeContributorValues(c, netAmount);
          // If netAmount is 0 (100% discount), ensure total pct sums to 100% across contributors so backend validation passes
          let defaultPct = vals.pct;
          if (netAmount === 0 && totalAllocatedPct === 0) {
            defaultPct = idx === 0 ? 100 : 0;
          }
          return {
            staff_id: c.staff_id || staffDetails?.id || 1,
            staff_name: c.name,
            pct: parseFloat(defaultPct.toFixed(2)) || 0,
            amount: 0,
          };
        }),
      };

      const res = await submitBillingApi(payload, token);

      if (res && res.status) {
        const successTitle = isDraftAction
          ? "Draft Saved!"
          : editSubmissionId
            ? "Billing Updated!"
            : "Billing Submitted!";
        const successText = isDraftAction
          ? `Billing draft of £${netAmount.toFixed(2)} saved successfully.`
          : editSubmissionId
            ? `Billing of £${netAmount.toFixed(2)} updated successfully.`
            : `Billing of £${netAmount.toFixed(2)} submitted successfully. Sent to your Account Manager for approval.`;

        await sweatalert.fire({
          icon: "success",
          title: successTitle,
          text: successText,
          confirmButtonColor: "#26bdf0",
        });
        navigate("/admin/billing/dashboard");
      } else if (res && res.isDuplicate) {
        sweatalert.fire({
          icon: "error",
          title: "Duplicate Billing Attempt",
          text: res.message || "Billing has already been submitted for this client for this period.",
          confirmButtonColor: "#26bdf0",
        });
      } else {
        sweatalert.fire({
          icon: "error",
          title: isDraftAction ? "Save Failed" : "Submission Failed",
          text: res?.message || "Something went wrong while processing billing.",
          confirmButtonColor: "#26bdf0",
        });
      }
    } catch (error) {
      console.error("Error submitting billing:", error);
      sweatalert.fire({
        icon: "error",
        title: "Error",
        text: error.message || "Failed to submit billing.",
        confirmButtonColor: "#26bdf0",
      });
    } finally {
      setSubmitting(false);
      setSaveAction(null);
    }
  };

  const handleStep1Continue = () => {
    if (!billingMonth) {
      sweatalert.fire({
        icon: "warning",
        title: "Billing Period Required",
        text: "Please select Billing For Month before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    if (!practice || !practice.value) {
      sweatalert.fire({
        icon: "warning",
        title: "Customer Required",
        text: "Please select an Accounting Practice / Customer before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    const hasEngagement = Array.isArray(selectedEngagement)
      ? selectedEngagement.length > 0
      : Boolean(selectedEngagement?.value);

    if (!hasEngagement) {
      sweatalert.fire({
        icon: "warning",
        title: "Engagement Model Required",
        text: "Please select at least one Engagement Model for this customer before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    setSubmitStep(2);
    return true;
  };

  const handleStep2Continue = () => {
    if (!(Array.isArray(selectedClient) ? selectedClient.length > 0 : Boolean(selectedClient?.value))) {
      sweatalert.fire({
        icon: "warning",
        title: "Client Required",
        text: "Please select a Client before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    if (!selectedService || !(selectedJob?.service_id || (Array.isArray(selectedService) ? selectedService[0]?.value : selectedService?.value))) {
      sweatalert.fire({
        icon: "warning",
        title: "Service Required",
        text: "Please select a Service before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    const hasCompletedJob = Array.isArray(selectedJob) ? selectedJob.length > 0 : Boolean(selectedJob?.value);
    const hasIncompleteJob = Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob.length > 0 : Boolean(selectedIncompleteJob?.value);
    if (!hasCompletedJob && !hasIncompleteJob) {
      sweatalert.fire({
        icon: "warning",
        title: "Job Required",
        text: "Please select at least one Job or Incomplete Job before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    if (!periodType) {
      sweatalert.fire({
        icon: "warning",
        title: "Billing Period Required",
        text: "Please select a Billing Period type before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    if (!periodDate || !periodDate.trim()) {
      sweatalert.fire({
        icon: "warning",
        title: "Period Date Required",
        text: "Please provide a Period Date before continuing.",
        confirmButtonColor: "#26bdf0",
      });
      return false;
    }

    setSubmitStep(3);
    return true;
  };

  return (
    <div>
      <div className="container-fluid">
        <BillingHeader activeTab="submit" />

        <div className="report-data mt-4">
          <div className="card shadow-sm border-0">
            <div className="card-body p-4">
              {/* Header Title & Subtitle */}
              <div className="mb-4">
                <h4 className="fw-bold mb-1 text-dark" style={{ fontSize: "20px" }}>
                  Submit billing
                </h4>
                <p className="text-muted mb-0" style={{ fontSize: "13px" }}>
                  {selectedEngData.subTitle}
                </p>
              </div>

              {/* Stepper Navigation (Outbooks Antd Steps standard) */}
              <div className="mb-4 pb-2 border-bottom">
                <Steps
                  current={submitStep - 1}
                  onChange={(step) => {
                    const targetStep = step + 1;
                    if (targetStep === submitStep) return;
                    if (targetStep === 1) {
                      setSubmitStep(1);
                      return;
                    }
                    if (targetStep === 2) {
                      if (!practice || !practice.value || (Array.isArray(selectedEngagement) ? selectedEngagement.length === 0 : !selectedEngagement?.value)) {
                        handleStep1Continue();
                        return;
                      }
                      setSubmitStep(2);
                      return;
                    }
                    if (targetStep === 3) {
                      if (!practice || !practice.value || (Array.isArray(selectedEngagement) ? selectedEngagement.length === 0 : !selectedEngagement?.value)) {
                        handleStep1Continue();
                        return;
                      }
                      const hasClient = Array.isArray(selectedClient) ? selectedClient.length > 0 : Boolean(selectedClient?.value);
                      const hasService = Array.isArray(selectedService) ? selectedService.length > 0 : Boolean(selectedService?.value);
                      if (!hasClient || !hasService || !periodType || !periodDate?.trim()) {
                        handleStep2Continue();
                        return;
                      }
                      setSubmitStep(3);
                    }
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <Step title="Practice & engagement" />
                  <Step title="Assignment & period" />
                  <Step title="Figures, revenue split & submit" />
                </Steps>
              </div>
              {/* ================= STEP 1: Practice & Engagement ================= */}
              {submitStep === 1 && (
                <div>
                  <div className="row g-3 mb-4 align-items-start">
                    {/* 1. Billing Period (Month) */}
                    <div className="col-lg-4 col-md-4">
                      <label className="form-label fw-medium">Billing For Month</label>
                      <input
                        type={billingMonth ? "month" : "text"}
                        placeholder="Select Billing Month..."
                        onFocus={(e) => {
                          e.target.type = "month";
                          setTimeout(() => {
                            try { e.target.showPicker?.(); } catch {}
                          }, 0);
                        }}
                        onClick={(e) => {
                          e.target.type = "month";
                          try { e.target.showPicker?.(); } catch {}
                        }}
                        onBlur={(e) => {
                          if (!e.target.value) e.target.type = "text";
                        }}
                        className="form-control shadow-sm rounded-pill"
                        style={{ height: "38px" }}
                        max={activeBillingMonth}
                        value={billingMonth}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBillingMonth(val);
                          if (val) {
                            const [yr, mo] = val.split("-");
                            const monthNames = [
                              "January", "February", "March", "April", "May", "June",
                              "July", "August", "September", "October", "November", "December"
                            ];
                            const monthName = monthNames[parseInt(mo, 10) - 1] || "";
                            setPeriodType("Month");
                            setSubYear(yr);
                            setSubMonth(monthName);
                            setPeriodDate(`${monthName} ${yr}`);
                          }
                        }}
                      />
                      <small className="text-muted d-block mt-1" style={{ fontSize: "11px" }}>
                        {(() => {
                          const targetMonth = billingMonth || activeBillingMonth;
                          const [yr, mo] = targetMonth.split("-").map(Number);
                          const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                          const fullMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
                          const nextMo = mo === 12 ? 1 : mo + 1;
                          return `Billing Period: ${fullMonths[mo - 1]} ${yr} (20 ${shortMonths[mo - 1]} – 19 ${shortMonths[nextMo - 1]})`;
                        })()}
                      </small>
                    </div>

                    {/* 2. Customer Name */}
                    <div className="col-lg-4 col-md-4">
                      <label className="form-label fw-medium">Customer Name</label>
                      <Select
                        isClearable={true}
                        closeMenuOnSelect={true}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingCustomers}
                        isDisabled={!billingMonth}
                        options={customersList}
                        value={practice}
                        onChange={(selected) => setPractice(selected)}
                        onInputChange={(val, actionMeta) => handleCustomerSearch(val, actionMeta)}
                        onMenuScrollToBottom={() => {
                          if (customerHasMore && !loadingCustomers) {
                            fetchCustomersPaginated({
                              searchValue: customerSearch,
                              pageNo: customerPage + 1,
                              append: true,
                            });
                          }
                        }}
                        onMenuOpen={() => {
                          if (customerSearch !== "") {
                            setCustomerSearch("");
                            setCustomerPage(1);
                            fetchCustomersPaginated({ searchValue: "", pageNo: 1, append: false });
                          } else if (customersList.length === 0) {
                            fetchCustomersPaginated({ searchValue: "", pageNo: 1, append: false });
                          }
                        }}
                        placeholder="Select..."
                      />
                    </div>

                    {/* 3. Engagement Model */}
                    <div className="col-lg-4 col-md-4">
                      <label className="form-label fw-medium">Engagement Model</label>
                      <Select
                        isMulti={true}
                        isClearable={true}
                        closeMenuOnSelect={false}
                        styles={{ valueContainer: (base) => ({ ...base, maxHeight: "85px", overflowY: "auto" }) }}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingEngagement}
                        isDisabled={!billingMonth || !practice || loadingEngagement}
                        options={engagementModels}
                        value={selectedEngagement}
                        onChange={(selected) => setSelectedEngagement(selected || [])}
                        placeholder={
                          !billingMonth || !practice
                            ? "Select..."
                            : loadingEngagement
                              ? "Loading..."
                              : engagementModels.length === 0
                                ? "No engagement model"
                                : "Select..."
                        }
                      />
                    </div>
                  </div>



                  {/* Actions Bar for Step 1 */}
                  <div className="d-flex align-items-center justify-content-end pt-4 mt-3 border-top">
                    <button
                      type="button"
                      className="btn btn-info text-white d-flex align-items-center gap-2"
                      onClick={handleStep1Continue}
                    >
                      Continue <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP 2: Assignment & Period ================= */}
              {submitStep === 2 && (
                <div>
                  {/* Context Summary Box */}
                  <div className="card bg-light border mb-4">
                    <div className="card-body p-3">
                      <div className="row g-3" style={{ fontSize: "13px" }}>
                        <div className="col-lg-3 col-md-4 col-sm-6">
                          <span className="text-muted d-block mb-1">Customer</span>
                          <span className="fw-bold text-dark fs-6">{practice?.label || selectedEngData.client}</span>
                        </div>

                        <div className="col-lg-3 col-md-4 col-sm-6">
                          <span className="text-muted d-block mb-1">Engagement Model</span>
                          <div className="d-flex flex-wrap gap-1">
                            {Array.isArray(selectedEngagement) && selectedEngagement.length > 0 ? (
                              selectedEngagement.map((m, i) => (
                                <span key={i} className="badge bg-white text-info border px-2 py-1 fw-semibold">
                                  {m.label}
                                </span>
                              ))
                            ) : selectedEngagement?.label ? (
                              <span className="badge bg-white text-info border px-2 py-1 fw-semibold">
                                {selectedEngagement.label}
                              </span>
                            ) : (
                              <span className="badge bg-light text-dark border px-2 py-1">
                                {selectedEngData.model}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="col-lg-2 col-md-4 col-sm-6">
                          <span className="text-muted d-block mb-1">Account Manager</span>
                          <span className="fw-semibold text-dark fs-6">
                            {customerMeta?.account_manager || "—"}
                          </span>
                        </div>

                        <div className="col-lg-2 col-md-4 col-sm-6">
                          <span className="text-muted d-block mb-1">Line Manager</span>
                          <span className="fw-semibold text-dark fs-6">
                            {customerMeta?.line_manager || customerMeta?.account_manager || "—"}
                          </span>
                        </div>

                        <div className="col-lg-2 col-md-4 col-sm-6">
                          <span className="text-muted d-block mb-1">Currency</span>
                          <span className="fw-semibold text-dark fs-6">{selectedEngData.currency}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Form fields: Client Name, Service Type, and Job Dropdown */}
                  <div className="row g-4 mb-4">
                    {/* Client Name Dropdown */}
                    <div className="col-lg-4 col-md-6">
                      <label className="form-label text-muted small mb-1 fw-medium">
                        Client Name
                      </label>
                      <Select
                        isMulti={true}
                        isClearable={true}
                        closeMenuOnSelect={false}
                        styles={{ valueContainer: (base) => ({ ...base, maxHeight: "85px", overflowY: "auto" }) }}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingClients}
                        isDisabled={!practice}
                        options={clientsList}
                        value={selectedClient}
                        onChange={(selected) => {
                          const next = selected || [];
                          setSelectedClient(next);
                          if (next.length === 0) {
                            setSelectedService([]);
                            setSelectedJob([]);
                            setSelectedIncompleteJob([]);
                            setJobsList([]);
                            setIncompleteJobsList([]);
                            resetStep3States();
                          }
                        }}
                        onInputChange={(val, actionMeta) => handleClientSearch(val, actionMeta)}
                        onMenuScrollToBottom={() => {
                          if (clientHasMore && !loadingClients) {
                            fetchClientsPaginated({
                              searchValue: clientSearch,
                              pageNo: clientPage + 1,
                              append: true,
                            });
                          }
                        }}
                        onMenuOpen={() => {
                          if (clientSearch !== "") {
                            setClientSearch("");
                            setClientPage(1);
                            fetchClientsPaginated({ searchValue: "", pageNo: 1, append: false });
                          } else if (clientsList.length === 0 && practice) {
                            fetchClientsPaginated({ searchValue: "", pageNo: 1, append: false });
                          }
                        }}
                        placeholder={
                          !practice
                            ? "Select a customer first..."
                            : loadingClients && clientsList.length === 0
                              ? "Loading clients..."
                              : clientsList.length === 0
                                ? "No clients found for this customer"
                                : "Select Client..."
                        }
                      />
                    </div>

                    {/* Services Dropdown (populated from client's jobs) */}
                    <div className="col-lg-4 col-md-6">
                      <label className="form-label text-muted small mb-1 fw-medium">
                        Service
                      </label>
                      <Select
                        isMulti={true}
                        isClearable={true}
                        closeMenuOnSelect={false}
                        styles={{ valueContainer: (base) => ({ ...base, maxHeight: "85px", overflowY: "auto" }) }}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingServices}
                        isDisabled={!(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient) || loadingServices}
                        options={servicesList}
                        value={selectedService}
                        onChange={(selected) => {
                          const next = selected || [];
                          setSelectedService(next);
                          if (next.length === 0) {
                            setSelectedJob([]);
                            setJobsList([]);
                            setSelectedIncompleteJob([]);
                            setIncompleteJobsList([]);
                          }
                        }}
                        placeholder={
                          !(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient)
                            ? "Select client first..."
                            : loadingServices
                              ? "Loading services..."
                              : servicesList.length === 0
                                ? "No services found"
                                : "Select Service..."
                        }
                      />
                    </div>

                    {/* Job Dropdown (Filtered to Completed Jobs for selected Customer, Client & Service with Staff Access) */}
                    <div className="col-lg-4 col-md-12">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <label className="form-label text-muted small mb-0 fw-medium">
                          Job
                        </label>
                        {selectedJob?.raw_job?.status_name && (
                          <span
                            className="badge px-2 py-0 fw-semibold align-self-center"
                            style={{
                              backgroundColor: "#e8f5e9",
                              color: "#2e7d32",
                              border: "1px solid #c8e6c9",
                              fontSize: "11px",
                              lineHeight: "17px",
                            }}
                          >
                            {selectedJob.raw_job.status_name}
                          </span>
                        )}
                      </div>
                      <Select
                        isMulti={true}
                        isClearable={true}
                        closeMenuOnSelect={false}
                        styles={{ valueContainer: (base) => ({ ...base, maxHeight: "85px", overflowY: "auto" }) }}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingJobs}
                        isDisabled={!(Array.isArray(selectedService) ? selectedService.length > 0 : selectedService) || loadingJobs}
                        options={jobsList}
                        value={selectedJob}
                        onChange={(selected) => {
                          const selectedList = Array.isArray(selected) ? selected : selected ? [selected] : [];
                          const blockedJob = selectedList.find((item) => {
                            if (!item?.raw_job?.existing_billing_status) return false;
                            const isSameAsEditing =
                              (editSubmissionId && item?.raw_job?.existing_billing_id && Number(item.raw_job.existing_billing_id) === Number(editSubmissionId)) ||
                              (editData?.job_id && Number(editData.job_id) === Number(item.value));
                            return !isSameAsEditing;
                          });
                          if (blockedJob) {
                            const existingStatus = blockedJob.raw_job.existing_billing_status;
                            sweatalert.fire({
                              icon: "warning",
                              title: "Billing Already Exists!",
                              html: `A billing submission for this job has already been created.<br/><br/><b>Status:</b> <span class="fw-semibold text-dark">${existingStatus}</span><br/><br/>You cannot submit a duplicate bill for this job. If changes are needed, please edit the existing entry from the <b>Approvals</b> tab.`,
                              confirmButtonText: "Okay",
                              confirmButtonColor: "#0070ba",
                            });
                            const filtered = selectedList.filter((item) => item.value !== blockedJob.value);
                            setSelectedJob(filtered);
                            return;
                          }
                          setSelectedJob(selectedList);
                        }}
                        placeholder={
                          !(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient)
                            ? "Select client first..."
                            : !(Array.isArray(selectedService) ? selectedService.length > 0 : selectedService)
                              ? "Select service first..."
                              : loadingJobs
                                ? "Loading completed jobs..."
                                : jobsList.length === 0
                                  ? "No completed jobs found"
                                  : "Select Job..."
                        }
                      />
                    </div>

                    {/* Incomplete / Pending Job */}
                    <div className="col-md-4 mb-3">
                      <label className="form-label fw-semibold" style={{ fontSize: "14px", color: "#344767" }}>
                        Incomplete Job
                      </label>
                      <Select
                        isMulti={true}
                        isClearable={true}
                        closeMenuOnSelect={false}
                        styles={{ valueContainer: (base) => ({ ...base, maxHeight: "85px", overflowY: "auto" }) }}
                        className="shadow-sm select-staff rounded-pill"
                        isSearchable={true}
                        isLoading={loadingIncompleteJobs}
                        isDisabled={!(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient) || loadingIncompleteJobs}
                        options={incompleteJobsList}
                        value={selectedIncompleteJob}
                        onChange={(selected) => {
                          const selectedList = Array.isArray(selected) ? selected : selected ? [selected] : [];
                          const blockedJob = selectedList.find((item) => {
                            if (!item?.raw_job?.existing_billing_status) return false;
                            const isSameAsEditing =
                              (editSubmissionId && item?.raw_job?.existing_billing_id && Number(item.raw_job.existing_billing_id) === Number(editSubmissionId)) ||
                              (editData?.job_id && Number(editData.job_id) === Number(item.value));
                            return !isSameAsEditing;
                          });
                          if (blockedJob) {
                            const existingStatus = blockedJob.raw_job.existing_billing_status;
                            sweatalert.fire({
                              icon: "warning",
                              title: "Billing Already Exists!",
                              html: `A billing submission for this job has already been created.<br/><br/><b>Status:</b> <span class="fw-semibold text-dark">${existingStatus}</span><br/><br/>You cannot submit a duplicate bill for this job. If changes are needed, please edit the existing entry from the <b>Approvals</b> tab.`,
                              confirmButtonText: "Okay",
                              confirmButtonColor: "#0070ba",
                            });
                            const filtered = selectedList.filter((item) => item.value !== blockedJob.value);
                            setSelectedIncompleteJob(filtered);
                            return;
                          }
                          setSelectedIncompleteJob(selectedList);
                        }}
                        placeholder={
                          !(Array.isArray(selectedClient) ? selectedClient.length > 0 : selectedClient)
                            ? "Select client first..."
                            : loadingIncompleteJobs
                              ? "Loading incomplete jobs..."
                              : incompleteJobsList.length === 0
                                ? "No incomplete jobs found"
                                : "Select Incomplete Job..."
                        }
                      />
                    </div>
                  </div>

                  {/* Billing Period row */}
                  {(() => {
                    const primaryService = Array.isArray(selectedService) ? selectedService[0] : selectedService;
                    const isServiceSelected = Boolean(primaryService?.value);
                    const serviceAllowedTypes = primaryService?.value ? getAllowedPeriodTypesForService(primaryService.value) : [];

                    // Strictly build available period types from the service's allowed frequencies
                    let availablePeriodTypes = serviceAllowedTypes.map((sType) => {
                      const matched = (primaryService?.period_types || []).find(
                        (pt) => pt.type?.toLowerCase() === sType.toLowerCase()
                      );
                      return matched || { type: sType, dates: [] };
                    });

                    // If a job is selected and has a valid period_type that is in serviceAllowedTypes
                    if (selectedJob?.raw_job?.period_type) {
                      const jType = selectedJob.raw_job.period_type;
                      const jDate = selectedJob.raw_job.period_date;
                      let matchType = availablePeriodTypes.find(
                        (pt) => pt.type?.toLowerCase() === jType.toLowerCase()
                      );
                      if (matchType) {
                        if (jDate && !matchType.dates.includes(jDate)) {
                          matchType.dates = [jDate, ...matchType.dates];
                        }
                        // Move selected job's period type to the top
                        availablePeriodTypes = [matchType, ...availablePeriodTypes.filter((pt) => pt !== matchType)];
                      }
                    }

                    // In Edit mode, if editData period_type is valid for this service, ensure it's available
                    if (editData?.period_type && !availablePeriodTypes.some((pt) => pt.type === editData.period_type)) {
                      if (serviceAllowedTypes.length === 0 || serviceAllowedTypes.some((st) => st.toLowerCase() === editData.period_type.toLowerCase())) {
                        availablePeriodTypes.unshift({
                          type: editData.period_type,
                          dates: editData.period_date ? [editData.period_date] : []
                        });
                      }
                    }

                    const currentTypeObj = availablePeriodTypes.find((pt) => pt.type === periodType);
                    let availableDates = [];

                    // 1. Check if the selected job already has a frequency defined from its Other Data
                    const rawJobType = selectedJob?.raw_job?.period_type;
                    const isJobFrequencyLocked = Boolean(
                      rawJobType && serviceAllowedTypes.some(at => at.toLowerCase() === rawJobType.toLowerCase())
                    );
                    // Check if the selected job has a pre-filled period date from its Other Data
                    const isJobDateFixed = Boolean(selectedJob?.raw_job?.period_date && isJobFrequencyLocked);

                    if (isJobDateFixed && periodType === selectedJob.raw_job.period_type) {
                      availableDates = [selectedJob.raw_job.period_date];
                    } else if (currentTypeObj && Array.isArray(currentTypeObj.dates) && currentTypeObj.dates.length > 0) {
                      availableDates = [...currentTypeObj.dates];
                    }

                    // 2. In Edit mode, ensure editData period_date is in availableDates
                    if (editData?.period_date && !availableDates.includes(editData.period_date)) {
                      availableDates.unshift(editData.period_date);
                    }

                    const hasJobPeriods = availablePeriodTypes.length > 0;
                    const ptLower = (periodType || "").toLowerCase().trim();

                    // Years list: 2026, 2025, 2024, 2023, 2022, 2021
                    const yearsList = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - i));
                    const monthsList = [
                      "January", "February", "March", "April", "May", "June",
                      "July", "August", "September", "October", "November", "December"
                    ];
                    const weeksList = ["Week 1", "Week 2", "Week 3", "Week 4"];
                    const fortnightsList = ["1st Half", "2nd Half"];
                    const quartersList = ["Q1", "Q2", "Q3", "Q4"];
                    const taxYearsList = [
                      "2018/19", "2019/20", "2020/21", "2021/22", "2022/23",
                      "2023/24", "2024/25", "2025/26", "2026/27", "2027/28"
                    ];
                    const yearEndsList = (() => {
                      const list = [];
                      const curY = new Date().getFullYear();
                      for (let y = curY + 1; y >= curY - 5; y--) {
                        list.push(`31/03/${y}`);
                        list.push(`30/04/${y}`);
                        list.push(`31/05/${y}`);
                        list.push(`31/12/${y}`);
                      }
                      return list;
                    })();

                    const isAnyJobSelected =
                      (Array.isArray(selectedJob) ? selectedJob.length > 0 : Boolean(selectedJob?.value)) ||
                      (Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob.length > 0 : Boolean(selectedIncompleteJob?.value));

                    return (
                      <div className="mb-4">
                        <div className="row g-4 align-items-end">
                          {/* 1. Billing Period Dropdown (Locked if Job has a frequency defined) */}
                          <div className={ptLower === "weekly" || ptLower === "week" || ptLower === "fortnightly" || ptLower === "fortnight" ? "col-lg-3 col-md-6" : "col-lg-6 col-md-6"}>
                            <div className="d-flex align-items-center justify-content-between mb-1">
                              <label className="form-label text-muted small mb-0 fw-medium">
                                Billing Period
                              </label>
                              {isJobFrequencyLocked && (
                                <span className="badge bg-light text-muted border" style={{ fontSize: "10.5px" }}>
                                  Frequency from Job
                                </span>
                              )}
                            </div>
                            <select
                              className={`form-select shadow-sm rounded-pill ${isJobFrequencyLocked ? "bg-light text-dark fw-medium" : ""}`}
                              disabled={!isServiceSelected || !isAnyJobSelected || isJobFrequencyLocked}
                              value={periodType || ""}
                              onChange={(e) => {
                                const newType = e.target.value;
                                setPeriodType(newType);
                              }}
                            >
                              {!isServiceSelected ? (
                                <option value="">Please select a service first</option>
                              ) : !isAnyJobSelected ? (
                                <option value="">Please select a job first</option>
                              ) : !hasJobPeriods ? (
                                <option value="">No Billing Period Found</option>
                              ) : (
                                <>
                                  {!isJobFrequencyLocked && <option value="">-- Select Billing Period --</option>}
                                  {availablePeriodTypes.map((pt) => (
                                    <option key={pt.type} value={pt.type}>
                                      {pt.type}
                                    </option>
                                  ))}
                                </>
                              )}
                            </select>
                          </div>

                          {/* 2. Dynamic Period Inputs matching Create/Edit Job Other Data */}

                          {/* CASE A: Fixed Period Date from Job */}
                          {isJobDateFixed ? (
                            <div className="col-lg-6 col-md-6">
                              <div className="d-flex align-items-center justify-content-between mb-1">
                                <label className="form-label text-muted small mb-0 fw-medium">
                                  Period Date
                                </label>
                                <span className="badge bg-light text-muted border" style={{ fontSize: "10.5px" }}>
                                  Auto-filled from Job
                                </span>
                              </div>
                              <input
                                type="text"
                                className="form-control shadow-sm rounded-pill bg-light text-dark fw-medium"
                                disabled={true}
                                value={periodDate || ""}
                              />
                            </div>
                          ) : (
                            /* CASE B: When Date was NOT filled in Job, render exact Job-like sub-input dropdowns */
                            <>
                              {/* WEEKLY: Year, Month, Week (matching Job Weekly fields) */}
                              {(ptLower === "weekly" || ptLower === "week") && (
                                <>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Year</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subYear}
                                      onChange={(e) => setSubYear(e.target.value)}
                                    >
                                      {yearsList.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Month</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subMonth}
                                      onChange={(e) => setSubMonth(e.target.value)}
                                    >
                                      {monthsList.map((m) => (
                                        <option key={m} value={m}>{m}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Week</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subWeek}
                                      onChange={(e) => setSubWeek(e.target.value)}
                                    >
                                      {weeksList.map((w) => (
                                        <option key={w} value={w}>{w}</option>
                                      ))}
                                    </select>
                                  </div>
                                </>
                              )}

                              {/* FORTNIGHTLY: Year, Month, Fortnight */}
                              {(ptLower === "fortnightly" || ptLower === "fortnight") && (
                                <>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Year</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subYear}
                                      onChange={(e) => setSubYear(e.target.value)}
                                    >
                                      {yearsList.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Month</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subMonth}
                                      onChange={(e) => setSubMonth(e.target.value)}
                                    >
                                      {monthsList.map((m) => (
                                        <option key={m} value={m}>{m}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Fortnight</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subFortnight}
                                      onChange={(e) => setSubFortnight(e.target.value)}
                                    >
                                      {fortnightsList.map((f) => (
                                        <option key={f} value={f}>{f}</option>
                                      ))}
                                    </select>
                                  </div>
                                </>
                              )}

                              {/* MONTHLY: Year, Month */}
                              {(ptLower === "monthly" || ptLower === "month") && (
                                <>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Year</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subYear}
                                      onChange={(e) => setSubYear(e.target.value)}
                                    >
                                      {yearsList.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Month</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subMonth}
                                      onChange={(e) => setSubMonth(e.target.value)}
                                    >
                                      {monthsList.map((m) => (
                                        <option key={m} value={m}>{m}</option>
                                      ))}
                                    </select>
                                  </div>
                                </>
                              )}

                              {/* QUARTERLY: Year, Quarter */}
                              {(ptLower === "quarterly" || ptLower === "quarter") && (
                                <>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Year</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subYear}
                                      onChange={(e) => setSubYear(e.target.value)}
                                    >
                                      {yearsList.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">Quarter</label>
                                    <select
                                      className="form-select shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      value={subQuarter}
                                      onChange={(e) => setSubQuarter(e.target.value)}
                                    >
                                      {quartersList.map((q) => (
                                        <option key={q} value={q}>{q}</option>
                                      ))}
                                    </select>
                                  </div>
                                </>
                              )}

                              {/* YEARLY: Year */}
                              {(ptLower === "yearly" || ptLower === "year") && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Year</label>
                                  <select
                                    className="form-select shadow-sm rounded-pill"
                                    disabled={!isServiceSelected || !selectedJob}
                                    value={subYear}
                                    onChange={(e) => setSubYear(e.target.value)}
                                  >
                                    {yearsList.map((y) => (
                                      <option key={y} value={y}>{y}</option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {/* TAX YEAR: Tax Year dropdown */}
                              {ptLower === "tax year" && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Tax Year</label>
                                  <select
                                    className="form-select shadow-sm rounded-pill"
                                    disabled={!isServiceSelected || !selectedJob}
                                    value={subTaxYear}
                                    onChange={(e) => setSubTaxYear(e.target.value)}
                                  >
                                    {taxYearsList.map((ty) => (
                                      <option key={ty} value={ty}>{ty}</option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {/* YEAR END: Year End dropdown */}
                              {(ptLower === "year end" || ptLower === "year ending") && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Year End</label>
                                  <select
                                    className="form-select shadow-sm rounded-pill"
                                    disabled={!isServiceSelected || !selectedJob}
                                    value={subYearEndDate}
                                    onChange={(e) => setSubYearEndDate(e.target.value)}
                                  >
                                    {yearEndsList.map((ye) => (
                                      <option key={ye} value={ye}>{ye}</option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {/* DAILY: Date Calendar Picker */}
                              {(ptLower === "daily" || ptLower === "day") && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Select Date</label>
                                  <input
                                    type="date"
                                    className="form-control shadow-sm rounded-pill"
                                    disabled={!isServiceSelected || !selectedJob}
                                    onKeyDown={(e) => e.preventDefault()}
                                    onClick={(e) => !e.target.disabled && e.target.showPicker && e.target.showPicker()}
                                    value={
                                      subDailyDate && /^\d{2}\/\d{2}\/\d{4}$/.test(subDailyDate)
                                        ? `${subDailyDate.split('/')[2]}-${subDailyDate.split('/')[1]}-${subDailyDate.split('/')[0]}`
                                        : (subDailyDate && /^\d{4}-\d{2}-\d{2}$/.test(subDailyDate) ? subDailyDate : "")
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                                        const parts = val.split('-');
                                        const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
                                        setSubDailyDate(formatted);
                                      } else {
                                        setSubDailyDate("");
                                      }
                                    }}
                                  />
                                </div>
                              )}

                              {/* OTHER: From Date & To Date Calendar Pickers (matching Job Other fields) */}
                              {ptLower === "other" && (
                                <>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">From Date</label>
                                    <input
                                      type="date"
                                      className="form-control shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      onKeyDown={(e) => e.preventDefault()}
                                      onClick={(e) => !e.target.disabled && e.target.showPicker && e.target.showPicker()}
                                      value={
                                        subOtherFromDate && /^\d{2}\/\d{2}\/\d{4}$/.test(subOtherFromDate)
                                          ? `${subOtherFromDate.split('/')[2]}-${subOtherFromDate.split('/')[1]}-${subOtherFromDate.split('/')[0]}`
                                          : (subOtherFromDate && /^\d{4}-\d{2}-\d{2}$/.test(subOtherFromDate) ? subOtherFromDate : "")
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                                          const parts = val.split('-');
                                          const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
                                          setSubOtherFromDate(formatted);
                                        } else {
                                          setSubOtherFromDate("");
                                        }
                                      }}
                                    />
                                  </div>
                                  <div className="col-lg-3 col-md-6">
                                    <label className="form-label text-muted small mb-1 fw-medium">To Date</label>
                                    <input
                                      type="date"
                                      className="form-control shadow-sm rounded-pill"
                                      disabled={!isServiceSelected || !selectedJob}
                                      onKeyDown={(e) => e.preventDefault()}
                                      onClick={(e) => !e.target.disabled && e.target.showPicker && e.target.showPicker()}
                                      value={
                                        subOtherToDate && /^\d{2}\/\d{2}\/\d{4}$/.test(subOtherToDate)
                                          ? `${subOtherToDate.split('/')[2]}-${subOtherToDate.split('/')[1]}-${subOtherToDate.split('/')[0]}`
                                          : (subOtherToDate && /^\d{4}-\d{2}-\d{2}$/.test(subOtherToDate) ? subOtherToDate : "")
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                                          const parts = val.split('-');
                                          const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
                                          setSubOtherToDate(formatted);
                                        } else {
                                          setSubOtherToDate("");
                                        }
                                      }}
                                    />
                                  </div>
                                </>
                              )}

                              {/* CASE C: No Period Type selected yet */}
                              {!periodType && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Period Date</label>
                                  <input
                                    type="text"
                                    className="form-control shadow-sm rounded-pill bg-light"
                                    placeholder="Please select Billing Period first..."
                                    disabled={true}
                                    value=""
                                  />
                                </div>
                              )}

                              {/* DEFAULT / FALLBACK */}
                              {periodType &&
                                ptLower !== "weekly" && ptLower !== "week" &&
                                ptLower !== "monthly" && ptLower !== "month" &&
                                ptLower !== "fortnightly" && ptLower !== "fortnight" &&
                                ptLower !== "quarterly" && ptLower !== "quarter" &&
                                ptLower !== "yearly" && ptLower !== "year" &&
                                ptLower !== "tax year" &&
                                ptLower !== "year end" && ptLower !== "year ending" &&
                                ptLower !== "daily" && ptLower !== "day" &&
                                ptLower !== "other" && (
                                <div className="col-lg-6 col-md-6">
                                  <label className="form-label text-muted small mb-1 fw-medium">Period Date</label>
                                  <input
                                    type="text"
                                    className="form-control shadow-sm rounded-pill"
                                    placeholder="Enter period date..."
                                    disabled={!isServiceSelected || !selectedJob}
                                    value={periodDate || ""}
                                    onChange={(e) => {
                                      setPeriodDate(e.target.value);
                                      setRawDateValue(e.target.value);
                                    }}
                                  />
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Selected Jobs Summary Table */}
                  {(() => {
                    const completedRows = (Array.isArray(selectedJob) ? selectedJob : selectedJob ? [selectedJob] : []).map((j) => ({ ...j, _isIncomplete: false }));
                    const incompleteRows = (Array.isArray(selectedIncompleteJob) ? selectedIncompleteJob : selectedIncompleteJob ? [selectedIncompleteJob] : []).map((j) => ({ ...j, _isIncomplete: true }));
                    const allSelectedJobs = [...completedRows, ...incompleteRows];
                    if (allSelectedJobs.length === 0) return null;

                    const tableData = allSelectedJobs.map((j, idx) => {
                      const r = j.raw_job || {};
                      const hours = j.budgeted_hours ?? r.total_hours ?? r.budgeted_hours ?? "-";
                      const statusLabel = r.status_name || (j._isIncomplete ? "Incomplete" : "Completed");
                      return {
                        id: `${j.value}-${j._isIncomplete ? "inc" : "cmp"}-${idx}`,
                        job_value: j.value,
                        _isIncomplete: j._isIncomplete,
                        client_name: r.client_name || "-",
                        service_name: r.service_name || "-",
                        job_id_label: r.job_code_id || j.label || "-",
                        hours,
                        billing_period: periodType || "-",
                        period_date: periodDate || "-",
                        status_label: statusLabel,
                      };
                    });

                    const handleBudgetedHoursChange = (jobValue, isIncomplete, newHours) => {
                      if (isIncomplete) {
                        setSelectedIncompleteJob((prev) =>
                          (Array.isArray(prev) ? prev : []).map((item) =>
                            item.value === jobValue ? { ...item, budgeted_hours: newHours } : item
                          )
                        );
                      } else {
                        setSelectedJob((prev) =>
                          (Array.isArray(prev) ? prev : []).map((item) =>
                            item.value === jobValue ? { ...item, budgeted_hours: newHours } : item
                          )
                        );
                      }
                    };

                    const summaryColumns = [
                      { name: "Client Name", selector: (row) => row.client_name, sortable: true, minWidth: "200px", wrap: true },
                      { name: "Service", selector: (row) => row.service_name, sortable: true, minWidth: "150px", wrap: true },
                      { name: "Job ID", selector: (row) => row.job_id_label, sortable: true, minWidth: "210px", wrap: true },
                      {
                        name: "Budgeted Hours",
                        selector: (row) => row.hours,
                        sortable: true,
                        minWidth: editSubmissionId ? "140px" : "120px",
                        cell: (row) =>
                          editSubmissionId ? (
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              style={{ width: "95px" }}
                              value={row.hours === "-" ? "" : row.hours}
                              onChange={(e) =>
                                handleBudgetedHoursChange(row.job_value, row._isIncomplete, e.target.value)
                              }
                            />
                          ) : (
                            <span>{row.hours}</span>
                          ),
                      },
                      { name: "Billing Period", selector: (row) => row.billing_period, sortable: true, minWidth: "130px", wrap: true },
                      { name: "Period Date", selector: (row) => row.period_date, sortable: true, minWidth: "140px", wrap: true },
                      { name: "Status", selector: (row) => row.status_label, sortable: true, minWidth: "170px", wrap: true },
                    ];

                    return (
                      <div className="mt-4">
                        <BillingDatatable
                          title="Selected Jobs Summary"
                          columns={summaryColumns}
                          data={tableData}
                          showExportButtons={false}
                          dense={true}
                          includeSno={true}
                        />
                      </div>
                    );
                  })()}

                  {/* Actions Bar for Step 2 */}
                  <div className="d-flex align-items-center justify-content-between pt-4 mt-4 border-top">
                    <button
                      type="button"
                      className="btn btn-outline-info fw-bold border-3 d-flex align-items-center gap-2"
                      onClick={() => setSubmitStep(1)}
                    >
                      <ArrowLeft size={16} /> Back
                    </button>
                    <button
                      type="button"
                      className="btn btn-info text-white d-flex align-items-center gap-2"
                      onClick={handleStep2Continue}
                    >
                      Continue <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP 3: Figures, Revenue Split & Submit ================= */}
              {submitStep === 3 && (
                <div>
                  {/* Dynamic Engagement Model Figures Cards */}
                  <div className="mb-4">
                    {/* --- Model 1: Adhoc / PAYG / Hourly --- */}
                    {adhocModelData && (
                      <div className="card border shadow-sm mb-4">
                        <div
                          className="card-header py-2 px-3 d-flex justify-content-between align-items-center"
                          style={{ backgroundColor: "#eaf3fa", borderBottom: "1px solid #d2e4f3" }}
                        >
                          <span className="fw-semibold text-dark">
                            Adhoc / PAYG / Hourly — Figures
                          </span>
                          <span className="badge bg-white text-info border">Adhoc Model</span>
                        </div>
                        <div className="card-body p-3">
                          <div className="row g-3">
                            <div className="col-md-5">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Select Role
                              </label>
                              <select
                                className="form-select shadow-sm rounded-pill"
                                value={adhocRole}
                                onChange={(e) => setAdhocRole(e.target.value)}
                              >
                                {adhocModelData.details.adhoc_accountants && (
                                  <option value="adhoc_accountants">
                                    Accountants (£{parseFloat(adhocModelData.details.adhoc_accountants).toFixed(2)}/hr)
                                  </option>
                                )}
                                {adhocModelData.details.adhoc_bookkeepers && (
                                  <option value="adhoc_bookkeepers">
                                    Bookkeepers (£{parseFloat(adhocModelData.details.adhoc_bookkeepers).toFixed(2)}/hr)
                                  </option>
                                )}
                                {adhocModelData.details.adhoc_payroll_experts && (
                                  <option value="adhoc_payroll_experts">
                                    Payroll Experts (£{parseFloat(adhocModelData.details.adhoc_payroll_experts).toFixed(2)}/hr)
                                  </option>
                                )}
                                {adhocModelData.details.adhoc_tax_experts && (
                                  <option value="adhoc_tax_experts">
                                    Tax Experts (£{parseFloat(adhocModelData.details.adhoc_tax_experts).toFixed(2)}/hr)
                                  </option>
                                )}
                                {adhocModelData.details.adhoc_admin_staff && (
                                  <option value="adhoc_admin_staff">
                                    Admin/Other Staff (£{parseFloat(adhocModelData.details.adhoc_admin_staff).toFixed(2)}/hr)
                                  </option>
                                )}
                              </select>
                            </div>

                            <div className="col-md-3">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Number of Hours
                              </label>
                              <input
                                type="number" onWheel={(e) => e.target.blur()}
                                min="0"
                                step="any"
                                className="form-control shadow-sm rounded-pill"
                                placeholder="e.g. 15"
                                value={adhocHours}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === "") {
                                    setAdhocHours("");
                                    return;
                                  }
                                  const num = parseFloat(val);
                                  if (num < 0) {
                                    setAdhocHours("0");
                                  } else {
                                    setAdhocHours(val);
                                  }
                                }}
                              />
                            </div>

                            <div className="col-md-4">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Adhoc Subtotal
                              </label>
                              <input
                                type="text"
                                className="form-control bg-light fw-bold text-info"
                                readOnly
                                value={`£ ${adhocTotal.toFixed(2)}`}
                                style={{ borderRadius: "50px" }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* --- Model 2: FTE / Dedicated Staffing --- */}
                    {fteModelData && (
                      <div className="card border shadow-sm mb-4">
                        <div
                          className="card-header py-2 px-3 d-flex justify-content-between align-items-center"
                          style={{ backgroundColor: "#eaf3fa", borderBottom: "1px solid #d2e4f3" }}
                        >
                          <span className="fw-semibold text-dark">
                            FTE / Dedicated Staffing — Resource Breakdown
                          </span>
                          <span className="badge bg-white text-info border">FTE Model</span>
                        </div>
                        <div className="card-body p-3">
                          <div className="table-responsive">
                            <table className="table table-bordered table-sm mb-2 align-middle">
                              <thead className="table-light">
                                <tr>
                                  <th>Role</th>
                                  <th style={{ width: "130px" }}>Agreement Qty</th>
                                  <th style={{ width: "150px" }}>Fee Per Resource</th>
                                  <th style={{ width: "150px" }}>Billable Total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {fteModelData.details.number_of_accountants > 0 && (
                                  <tr>
                                    <td>
                                      Accountants
                                      <div className="small text-muted" style={{ fontSize: "11px" }}>
                                        Max agreed: {fteModelData.details.number_of_accountants}
                                      </div>
                                    </td>
                                    <td>
                                      <input
                                        type="number" onWheel={(e) => e.target.blur()}
                                        min="0"
                                        max={fteModelData.details.number_of_accountants}
                                        className={`form-control form-control-sm text-center ${(parseFloat(fteAccountantQty) || 0) > parseFloat(fteModelData.details.number_of_accountants) ? "is-invalid border-danger text-danger fw-bold" : ""
                                          }`}
                                        value={fteAccountantQty}
                                        onChange={(e) => setFteAccountantQty(e.target.value.replace(/^0+(?=\d)/, ""))}
                                      />
                                      {(parseFloat(fteAccountantQty) || 0) > parseFloat(fteModelData.details.number_of_accountants) && (
                                        <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                          Exceeds max ({fteModelData.details.number_of_accountants})
                                        </div>
                                      )}
                                    </td>
                                    <td>£ {parseFloat(fteModelData.details.fee_per_accountant || 0).toFixed(2)}</td>
                                    <td className="fw-bold">
                                      £ {((parseFloat(fteAccountantQty) || 0) * (parseFloat(fteModelData.details.fee_per_accountant) || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                )}
                                {fteModelData.details.number_of_bookkeepers > 0 && (
                                  <tr>
                                    <td>
                                      Bookkeepers
                                      <div className="small text-muted" style={{ fontSize: "11px" }}>
                                        Max agreed: {fteModelData.details.number_of_bookkeepers}
                                      </div>
                                    </td>
                                    <td>
                                      <input
                                        type="number" onWheel={(e) => e.target.blur()}
                                        min="0"
                                        max={fteModelData.details.number_of_bookkeepers}
                                        className={`form-control form-control-sm text-center ${(parseFloat(fteBookkeeperQty) || 0) > parseFloat(fteModelData.details.number_of_bookkeepers) ? "is-invalid border-danger text-danger fw-bold" : ""
                                          }`}
                                        value={fteBookkeeperQty}
                                        onChange={(e) => setFteBookkeeperQty(e.target.value.replace(/^0+(?=\d)/, ""))}
                                      />
                                      {(parseFloat(fteBookkeeperQty) || 0) > parseFloat(fteModelData.details.number_of_bookkeepers) && (
                                        <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                          Exceeds max ({fteModelData.details.number_of_bookkeepers})
                                        </div>
                                      )}
                                    </td>
                                    <td>£ {parseFloat(fteModelData.details.fee_per_bookkeeper || 0).toFixed(2)}</td>
                                    <td className="fw-bold">
                                      £ {((parseFloat(fteBookkeeperQty) || 0) * (parseFloat(fteModelData.details.fee_per_bookkeeper) || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                )}
                                {fteModelData.details.number_of_payroll_experts > 0 && (
                                  <tr>
                                    <td>
                                      Payroll Experts
                                      <div className="small text-muted" style={{ fontSize: "11px" }}>
                                        Max agreed: {fteModelData.details.number_of_payroll_experts}
                                      </div>
                                    </td>
                                    <td>
                                      <input
                                        type="number" onWheel={(e) => e.target.blur()}
                                        min="0"
                                        max={fteModelData.details.number_of_payroll_experts}
                                        className={`form-control form-control-sm text-center ${(parseFloat(ftePayrollQty) || 0) > parseFloat(fteModelData.details.number_of_payroll_experts) ? "is-invalid border-danger text-danger fw-bold" : ""
                                          }`}
                                        value={ftePayrollQty}
                                        onChange={(e) => setFtePayrollQty(e.target.value)}
                                      />
                                      {(parseFloat(ftePayrollQty) || 0) > parseFloat(fteModelData.details.number_of_payroll_experts) && (
                                        <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                          Exceeds max ({fteModelData.details.number_of_payroll_experts})
                                        </div>
                                      )}
                                    </td>
                                    <td>£ {parseFloat(fteModelData.details.fee_per_payroll_expert || 0).toFixed(2)}</td>
                                    <td className="fw-bold">
                                      £ {((parseFloat(ftePayrollQty) || 0) * (parseFloat(fteModelData.details.fee_per_payroll_expert) || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                )}
                                {fteModelData.details.number_of_tax_experts > 0 && (
                                  <tr>
                                    <td>
                                      Tax Experts
                                      <div className="small text-muted" style={{ fontSize: "11px" }}>
                                        Max agreed: {fteModelData.details.number_of_tax_experts}
                                      </div>
                                    </td>
                                    <td>
                                      <input
                                        type="number" onWheel={(e) => e.target.blur()}
                                        min="0"
                                        max={fteModelData.details.number_of_tax_experts}
                                        className={`form-control form-control-sm text-center ${(parseFloat(fteTaxQty) || 0) > parseFloat(fteModelData.details.number_of_tax_experts) ? "is-invalid border-danger text-danger fw-bold" : ""
                                          }`}
                                        value={fteTaxQty}
                                        onChange={(e) => setFteTaxQty(e.target.value)}
                                      />
                                      {(parseFloat(fteTaxQty) || 0) > parseFloat(fteModelData.details.number_of_tax_experts) && (
                                        <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                          Exceeds max ({fteModelData.details.number_of_tax_experts})
                                        </div>
                                      )}
                                    </td>
                                    <td>£ {parseFloat(fteModelData.details.fee_per_tax_expert || 0).toFixed(2)}</td>
                                    <td className="fw-bold">
                                      £ {((parseFloat(fteTaxQty) || 0) * (parseFloat(fteModelData.details.fee_per_tax_expert) || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                )}
                                {fteModelData.details.number_of_admin_staff > 0 && (
                                  <tr>
                                    <td>
                                      Admin Staff
                                      <div className="small text-muted" style={{ fontSize: "11px" }}>
                                        Max agreed: {fteModelData.details.number_of_admin_staff}
                                      </div>
                                    </td>
                                    <td>
                                      <input
                                        type="number" onWheel={(e) => e.target.blur()}
                                        min="0"
                                        max={fteModelData.details.number_of_admin_staff}
                                        className={`form-control form-control-sm text-center ${(parseFloat(fteAdminQty) || 0) > parseFloat(fteModelData.details.number_of_admin_staff) ? "is-invalid border-danger text-danger fw-bold" : ""
                                          }`}
                                        value={fteAdminQty}
                                        onChange={(e) => setFteAdminQty(e.target.value)}
                                      />
                                      {(parseFloat(fteAdminQty) || 0) > parseFloat(fteModelData.details.number_of_admin_staff) && (
                                        <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                          Exceeds max ({fteModelData.details.number_of_admin_staff})
                                        </div>
                                      )}
                                    </td>
                                    <td>£ {parseFloat(fteModelData.details.fee_per_admin_staff || 0).toFixed(2)}</td>
                                    <td className="fw-bold">
                                      £ {((parseFloat(fteAdminQty) || 0) * (parseFloat(fteModelData.details.fee_per_admin_staff) || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                          <div className="d-flex justify-content-end align-items-center gap-2 pt-2">
                            <span className="text-muted fw-medium">FTE Subtotal:</span>
                            <span className="fs-6 fw-bold text-info">£ {fteTotal.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* --- Model 3: Percentage Model --- */}
                    {percentageModelData && (
                      <div className="card border shadow-sm mb-4">
                        <div
                          className="card-header py-2 px-3 d-flex justify-content-between align-items-center"
                          style={{ backgroundColor: "#eaf3fa", borderBottom: "1px solid #d2e4f3" }}
                        >
                          <span className="fw-semibold text-dark">
                            Percentage Model — Breakdown
                          </span>
                          <span className="badge bg-white text-info border">Percentage Model</span>
                        </div>
                        <div className="card-body p-3">
                          {percentageFieldsList.length === 0 ? (
                            <div className="text-muted small py-2">
                              No percentage figures defined in customer agreement.
                            </div>
                          ) : (
                            <div className="table-responsive">
                              <table className="table table-bordered table-sm mb-2 align-middle">
                                <thead className="table-light">
                                  <tr>
                                    <th>Role / Category</th>
                                    <th style={{ width: "130px" }} className="text-center">Agreed %</th>
                                    <th style={{ width: "220px" }}>Base Value (£)</th>
                                    <th style={{ width: "150px" }}>Billable Total</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {percentageFieldsList.map((f) => {
                                    const baseVal = percentageBaseAmounts[f.key] || "";
                                    const baseNum = parseFloat(baseVal) || 0;
                                    const rowSubtotal = (baseNum * f.pct) / 100;
                                    return (
                                      <tr key={f.key}>
                                        <td className="fw-medium text-dark">{f.label}</td>
                                        <td className="text-center">
                                          <span className="badge bg-light text-primary border px-3 py-1 fw-bold fs-12">
                                            {f.pct}%
                                          </span>
                                        </td>
                                        <td>
                                          <div className="input-group input-group-sm">
                                            <span className="input-group-text py-0 px-2 bg-light text-muted">£</span>
                                            <input
                                              type="number"
                                              min="0"
                                              step="any"
                                              onWheel={(e) => e.target.blur()}
                                              className="form-control form-control-sm"
                                              placeholder="e.g. 10000"
                                              value={baseVal}
                                              onChange={(e) =>
                                                setPercentageBaseAmounts({
                                                  ...percentageBaseAmounts,
                                                  [f.key]: e.target.value,
                                                })
                                              }
                                            />
                                          </div>
                                        </td>
                                        <td className="fw-bold text-dark">
                                          £ {rowSubtotal.toFixed(2)}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                          <div className="d-flex justify-content-end align-items-center gap-2 pt-2">
                            <span className="text-muted fw-medium">Percentage Subtotal:</span>
                            <span className="fs-6 fw-bold text-info">£ {percentageTotal.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* --- Model 4: Customised Pricing --- */}
                    {customisedModelData && (
                      <div className="card border shadow-sm mb-4">
                        <div
                          className="card-header py-2 px-3 d-flex justify-content-between align-items-center"
                          style={{ backgroundColor: "#eaf3fa", borderBottom: "1px solid #d2e4f3" }}
                        >
                          <span className="fw-semibold text-dark">
                            Customised Pricing — Figures
                          </span>
                          <span className="badge bg-white text-info border">Customised Model</span>
                        </div>
                        <div className="card-body p-3">
                          <div className="row g-3 align-items-end">
                            <div className="col-md-4">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Selected Service
                              </label>
                              <input
                                type="text"
                                className="form-control bg-light fw-semibold"
                                readOnly
                                value={selectedService?.label || "Service"}
                                style={{ borderRadius: "50px" }}
                              />
                            </div>
                            <div className="col-md-3">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Cost Per Job
                              </label>
                              <input
                                type="text"
                                className="form-control bg-light fw-bold"
                                readOnly
                                value={`£ ${customCostPerJob.toFixed(2)}`}
                                style={{ borderRadius: "50px" }}
                              />
                            </div>
                            <div className="col-md-2">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Completed Jobs {customMaxJobs > 0 && <span className="text-secondary">(Max: {customMaxJobs})</span>}
                              </label>
                              <input
                                type="number"
                                onWheel={(e) => e.target.blur()}
                                min="0"
                                step="1"
                                max={customMaxJobs > 0 ? customMaxJobs : undefined}
                                className={`form-control shadow-sm rounded-pill ${customJobsCount !== "" && customMaxJobs > 0 && customJobsCountNum > customMaxJobs ? "is-invalid border-danger text-danger fw-bold" : ""
                                  }`}
                                placeholder={customMaxJobs > 0 ? `Max: ${customMaxJobs}` : "e.g. 5"}
                                value={customJobsCount}
                                onKeyDown={(e) => {
                                  // Disallow decimal point, e, +, -
                                  if (e.key === "." || e.key === "e" || e.key === "E" || e.key === "+" || e.key === "-") {
                                    e.preventDefault();
                                  }
                                }}
                                onChange={(e) => {
                                  // Clean input strictly to digits only
                                  const cleanVal = e.target.value.replace(/[^0-9]/g, "");
                                  setCustomJobsCount(cleanVal);
                                }}
                              />
                              {customJobsCount !== "" && customMaxJobs > 0 && customJobsCountNum > customMaxJobs && (
                                <div className="text-danger small mt-1" style={{ fontSize: "11px" }}>
                                  Maximum {customMaxJobs} allowed
                                </div>
                              )}
                            </div>
                            <div className="col-md-3">
                              <label className="form-label text-muted small mb-1 fw-medium">
                                Custom Subtotal
                              </label>
                              <input
                                type="text"
                                className="form-control bg-light fw-bold text-info"
                                readOnly
                                value={`£ ${customTotal.toFixed(2)}`}
                                style={{ borderRadius: "50px" }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* --- Discount % Input (Placed Above Grand Total) --- */}
                    <div className="card border shadow-sm mb-4">
                      <div
                        className="card-header py-2 px-3 d-flex justify-content-between align-items-center"
                        style={{ backgroundColor: "#eaf3fa", borderBottom: "1px solid #d2e4f3" }}
                      >
                        <span className="fw-semibold text-dark">
                          Discount (Optional)
                        </span>
                        <span className="badge bg-white text-info border">
                          Percentage Discount
                        </span>
                      </div>
                      <div className="card-body p-3">
                        <div className="row g-3">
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
                                className="form-control shadow-sm rounded-pill pe-4"
                                placeholder="e.g. 10"
                                value={discountPct}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === "") {
                                    setDiscountPct("");
                                    return;
                                  }
                                  const num = parseFloat(val);
                                  if (num > 100) {
                                    setDiscountPct("100");
                                  } else if (num < 0) {
                                    setDiscountPct("0");
                                  } else {
                                    setDiscountPct(val);
                                  }
                                }}
                              />
                              <span
                                className="position-absolute end-0 top-50 translate-middle-y me-3 text-muted fw-bold"
                                style={{ zIndex: 5, pointerEvents: "none" }}
                              >
                                %
                              </span>
                            </div>
                            <div style={{ minHeight: "18px", marginTop: "4px" }}>
                              {discountPctNum > 0 && (
                                <small className="text-muted d-block" style={{ fontSize: "11.5px" }}>
                                  {discountPctNum}% of £{grossAmount.toFixed(2)} ={" "}
                                  <strong className="text-danger">- £{discountAmt.toFixed(2)}</strong>
                                </small>
                              )}
                            </div>
                          </div>

                          <div className="col-md-4">
                            <label className="form-label text-muted small mb-1 fw-medium">
                              Gross Amount
                            </label>
                            <input
                              type="text"
                              className="form-control bg-light text-dark fw-bold rounded-pill"
                              readOnly
                              value={`£ ${grossAmount.toFixed(2)}`}
                            />
                          </div>

                          <div className="col-md-4">
                            <label className="form-label text-muted small mb-1 fw-medium">
                              Discount Amount
                            </label>
                            <input
                              type="text"
                              className={`form-control bg-light fw-bold rounded-pill ${discountAmt > 0 ? "text-danger" : "text-muted"
                                }`}
                              readOnly
                              value={
                                discountAmt > 0
                                  ? `- £ ${discountAmt.toFixed(2)}`
                                  : "£ 0.00"
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* --- Grand Total Calculation Summary Banner --- */}
                    <div
                      className="card border shadow-sm p-3 mb-4"
                      style={{ backgroundColor: "#fafbfc", borderLeft: "5px solid #26bdf0" }}
                    >
                      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                        <div>
                          <span className="small text-muted d-block">
                            Nomisma Description Line:
                          </span>
                          <span className="fw-semibold text-dark">
                            {(Array.isArray(selectedClient) ? selectedClient.map((c) => c.label).join(", ") : selectedClient?.label) || "Client"} - {(Array.isArray(selectedService) ? selectedService.map((s) => s.label).join(", ") : selectedService?.label) || "Service"} - {periodDate}
                          </span>
                          {discountPctNum > 0 && (
                            <span
                              className="badge ms-2"
                              style={{
                                backgroundColor: "#ffebe9",
                                color: "#df2c2c",
                                border: "1px solid #ffd1cd",
                                fontSize: "11.5px",
                                fontWeight: "600",
                              }}
                            >
                              {discountPctNum}% Discount Applied (-£{discountAmt.toFixed(2)})
                            </span>
                          )}
                        </div>
                        <div className="text-end">
                          <span className="text-muted small d-block">Grand Total Net Billable</span>
                          <span className="fs-4 fw-bold text-info">
                            £ {netAmount.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Revenue Split Section (Temporarily Commented Out) */}
                  {false && (
                  <div className="card border mb-4">
                    <div className="card-body p-3">
                      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                        <div>
                          <h6 className="fw-bold text-dark mb-0">
                            Revenue split — who worked on this?
                          </h6>
                          <small className="text-muted" style={{ fontSize: "12px" }}>
                            Assigned staff (Reviewer, Allocated To, Allocated To Other) and staff who logged timesheet
                          </small>
                        </div>
                       
                      </div>

                      <div className="row g-2 mb-2 text-muted small fw-medium">
                        <div className="col-5">Contributor</div>
                        <div className="col-3 text-center">% Share</div>
                        <div className="col-3 text-center">Flat Amount (£)</div>
                        <div className="col-1"></div>
                      </div>

                      {loadingContributors ? (
                        <div className="py-2 text-center text-muted small">
                          <span className="spinner-border spinner-border-sm me-2 text-info" role="status" />
                          Checking assigned staff and timesheets for this customer, client & service...
                        </div>
                      ) : contributors.length === 0 ? (
                        <div className="py-3 px-3 text-center bg-light rounded text-muted small border mb-2">
                          <span className="fw-semibold text-secondary">No assigned staff or timesheet entries found</span> for this client & service.
                        </div>
                      ) : (
                        contributors.map((c) => (
                          <div key={c.id} className="row g-2 align-items-center mb-2">
                            {/* Contributor Name (Fixed label, no focus, no click) */}
                            <div className="col-5">
                              <input
                                type="text"
                                className="form-control form-control-sm bg-light fw-medium text-dark"
                                readOnly
                                tabIndex={-1}
                                style={{ pointerEvents: "none", userSelect: "none" }}
                                value={c.name || "Staff"}
                              />
                            </div>

                            {/* Percentage Share Input */}
                            <div className="col-3">
                              <div className="input-group input-group-sm">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="any"
                                  onWheel={(e) => e.target.blur()}
                                  className={`form-control form-control-sm text-end ${c.mode === "flat" ? "bg-light text-muted" : ""}`}
                                  value={c.mode === "flat" ? (c.amount !== "" && netAmount > 0 ? String(parseFloat(((parseFloat(c.amount) / netAmount) * 100).toFixed(2))) : "") : c.pct}
                                  placeholder="0"
                                  disabled={c.mode === "flat"}
                                  title={c.mode === "flat" ? "Calculated from Flat Amount. Clear Flat to enter %." : "Enter percentage share"}
                                  onChange={(e) =>
                                    handleContributorChange(c.id, "pct", e.target.value)
                                  }
                                />
                                <span className="input-group-text py-0 px-2">%</span>
                              </div>
                            </div>

                            {/* Flat Amount Input */}
                            <div className="col-3">
                              <div className="input-group input-group-sm">
                                <span className="input-group-text py-0 px-2">£</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={(e) => e.target.blur()}
                                  className={`form-control form-control-sm text-end ${c.mode === "pct" ? "bg-light text-muted" : ""}`}
                                  value={c.mode === "pct" ? (c.pct !== "" && netAmount > 0 ? String(parseFloat(((netAmount * parseFloat(c.pct)) / 100).toFixed(2))) : "") : c.amount}
                                  placeholder="0.00"
                                  disabled={c.mode === "pct"}
                                  title={c.mode === "pct" ? "Calculated from % Share. Clear % to enter Flat £." : "Enter flat amount in £"}
                                  onChange={(e) =>
                                    handleContributorChange(c.id, "amount", e.target.value)
                                  }
                                />
                              </div>
                            </div>

                            {/* Remove Contributor Button */}
                            <div className="col-1 text-center">
                              {contributors.length > 1 && (
                                <button
                                  type="button"
                                  className="btn btn-link text-danger p-0"
                                  onClick={() => handleRemoveContributor(c.id)}
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}

                      <div className="mt-2 d-flex justify-content-between align-items-center">
                        {(contributors.length < timesheetStaffList.length) && (
                          <button
                            type="button"
                            className="btn btn-outline-info btn-sm fw-semibold"
                            onClick={handleAddContributor}
                          >
                            <Plus size={14} className="me-1" /> Add contributor
                          </button>
                        )}

                        {/* Remaining / Over-allocated indicator */}
                        {netAmount > 0 && (
                          <span style={{ fontSize: "14px" }}>
                            {totalAllocatedPct > 100 ? (
                              <span className="text-danger fw-bold">
                                ⚠ Over-allocated by: £{(totalAllocatedAmt - netAmount).toFixed(2)} ({(totalAllocatedPct - 100).toFixed(2)}%)
                              </span>
                            ) : (
                              <span className="text-muted fw-medium">
                                Remaining:{" "}
                                <strong
                                  style={{ fontSize: "15px" }}
                                  className={isFullyAllocated ? "text-success" : "text-danger"}
                                >
                                  £{remainingAmt.toFixed(2)} ({remainingPct}%)
                                </strong>
                              </span>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 pt-2 border-top d-flex justify-content-between align-items-center">
                        <span className="text-muted fw-semibold" style={{ fontSize: "14px" }}>
                          Total Allocated:
                        </span>
                        <span
                          className={`fw-bold ${isFullyAllocated ? "text-success" : "text-danger"
                            }`}
                          style={{ fontSize: "15px" }}
                        >
                          £{totalAllocatedAmt.toFixed(2)} of £{netAmount.toFixed(2)} ({totalAllocatedPct}% {isFullyAllocated ? "✓" : totalAllocatedPct > 100 ? "⚠ Exceeds 100% — must be 100%" : "— must be 100%"})
                        </span>
                      </div>
                      {totalAllocatedPct > 100 && (
                        <div className="alert alert-danger py-1 px-2 mt-2 mb-0 small text-center fw-medium">
                          Total allocation exceeds 100%. Please adjust percentages or flat amounts before submitting.
                        </div>
                      )}
                      {totalAllocatedPct < 100 && netAmount > 0 && totalAllocatedPct > 0 && (
                        <div className="alert alert-warning py-1 px-2 mt-2 mb-0 small text-center fw-medium">
                          Revenue allocation incomplete ({totalAllocatedPct}% of 100%). Remaining {remainingPct}% (£{remainingAmt.toFixed(2)}) must be allocated.
                        </div>
                      )}
                    </div>
                  </div>
                  )}

                  {/* Optional Remark Section (Matching Timesheet Style) */}
                  <div className="card border mb-4">
                    <div className="card-body p-3">
                      <label className="form-label text-dark fw-semibold mb-1" style={{ fontSize: "14px" }}>
                        Final Remark <span className="text-muted fw-normal" style={{ fontSize: "12px" }}>(Optional)</span>
                      </label>
                      <textarea
                        className="form-control shadow-sm"
                        placeholder="e.g. Completed all assigned billing tasks or specific notes for this period..."
                        style={{ minHeight: "75px", borderRadius: "10px", fontSize: "13px" }}
                        value={remarkText || ""}
                        onChange={(e) => setRemarkText(e.target.value)}
                        disabled={submitting}
                      ></textarea>
                    </div>
                  </div>

                  {/* Helper / Validation warning */}
                  {grandTotal <= 0 && (
                    <p className="text-muted small mb-2">
                      To continue: Billable figures must result in an amount greater than £0.00.
                    </p>
                  )}

                  {/* Timesheet-style Bottom Action Section */}
                  <div className="timesheet-submit-div mt-4 pt-3 border-top">
                    <div className="timesheet-submit-div-left d-flex align-items-center gap-3">
                      <button
                        type="button"
                        className="btn btn-outline-info fw-bold border-3 d-flex align-items-center gap-2"
                        onClick={() => setSubmitStep(2)}
                        disabled={submitting}
                      >
                        <ArrowLeft size={16} /> Back
                      </button>
                      <p className="mb-0 text-muted" style={{ fontSize: "13.5px" }}>
                        Draft saves keep the billing editable. Submitting locks it for manager review.
                      </p>
                    </div>

                    <div className="timesheet-submit-div-right">
                      {/* Save Draft Button (Exact match with Timesheet Save button) */}
                      {(!editSubmissionId || !editStatus || String(editStatus).toLowerCase() === "draft") && (
                        <button
                          type="button"
                          className="btn btn-info text-white d-flex align-items-center gap-2"
                          disabled={grandTotal <= 0 || submitting}
                          onClick={() => handleSubmit("save")}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-check">
                            <path d="M20 6 9 17l-5-5"></path>
                          </svg>
                          {submitting && saveAction === "save" ? "Saving..." : "Save Draft"}
                        </button>
                      )}

                      {/* Submit for Approval Button (Exact match with Timesheet Submit button) */}
                      <button
                        type="button"
                        className="btn btn-outline-success d-flex align-items-center gap-2"
                        disabled={grandTotal <= 0 || submitting}
                        onClick={() => handleSubmit("submit")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-save">
                          <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"></path>
                          <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"></path>
                          <path d="M7 3v4a1 1 0 0 0 1 1h7"></path>
                        </svg>
                        {submitting && saveAction === "submit" ? "Submitting..." : editSubmissionId ? "Update & Submit" : "Submit"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SubmitBilling;
