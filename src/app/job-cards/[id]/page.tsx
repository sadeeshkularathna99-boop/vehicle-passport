"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import {
  formatCurrencyLkr,
  jobStatusBadgeClass,
  TASK_STATUSES,
  taskStatusBadgeClass,
  VALID_JOB_TRANSITIONS,
} from "@/lib/jobCards";
import type { JobStatus, TaskStatus } from "@/generated/prisma/enums";

interface JobTaskItem {
  id: string;
  description: string;
  labourCost: string | number;
  assignedTechnician: string | null;
  status: TaskStatus;
  completionNotes: string | null;
}

interface JobPartItem {
  id: string;
  partName: string;
  partNumber: string | null;
  quantity: number;
  unitPrice: string | number;
  totalPrice: string | number;
}

interface JobStatusHistoryItem {
  id: string;
  fromStatus: JobStatus | null;
  toStatus: JobStatus;
  changedBy: string | null;
  note: string | null;
  changedAt: string;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
  nic: string | null;
  email: string | null;
}

interface JobCardDetail {
  id: string;
  jobNumber: string;
  garageName: string;
  mileage: number | null;
  customerComplaints: string | null;
  initialInspectionNotes: string | null;
  requestedServices: string | null;
  estimatedCompletionDate: string | null;
  assignedTechnician: string | null;
  additionalNotes: string | null;
  status: JobStatus;
  startedAt: string | null;
  completedAt: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  cancelledAt: string | null;
  statusUpdatedAt: string;
  serviceRecordId: string | null;
  createdAt: string;
  updatedAt: string;
  labourTotal: number;
  partsTotal: number;
  grandTotal: number;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
    chassisNumber: string | null;
    ownerships: Array<{
      id: string;
      user: {
        id: string;
        name: string;
        phone: string | null;
      };
    }>;
  };
  customer: {
    id: string;
    name: string;
    phone: string | null;
    nic: string | null;
    email: string | null;
    address: string | null;
  } | null;
  tasks: JobTaskItem[];
  parts: JobPartItem[];
  statusLogs: JobStatusHistoryItem[];
  serviceRecord: {
    id: string;
    status: string;
    serviceDate: string;
    invoiceNumber: string | null;
  } | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    paymentStatus: string;
    grandTotal: string | number;
    balanceDue: string | number;
  } | null;
  invoiceHistory?: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    paymentStatus: string;
    grandTotal: string | number;
    balanceDue: string | number;
    createdAt: string;
  }>;
}

function JobCardDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;

  const [job, setJob] = useState<JobCardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dbNotConfigured, setDbNotConfigured] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  // Edit Job Card modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [editForm, setEditForm] = useState({
    customerId: "",
    garageName: "",
    mileage: "",
    estimatedCompletionDate: "",
    assignedTechnician: "",
    customerComplaints: "",
    initialInspectionNotes: "",
    requestedServices: "",
    additionalNotes: "",
  });

  // Add Task form
  const [taskForm, setTaskForm] = useState({
    description: "",
    labourCost: "",
    assignedTechnician: "",
    status: "PENDING" as TaskStatus,
    completionNotes: "",
  });
  const [addingTask, setAddingTask] = useState(false);

  // Edit Task modal
  const [editingTask, setEditingTask] = useState<JobTaskItem | null>(null);
  const [editTaskForm, setEditTaskForm] = useState({
    description: "",
    labourCost: "",
    assignedTechnician: "",
    status: "PENDING" as TaskStatus,
    completionNotes: "",
  });
  const [savingTask, setSavingTask] = useState(false);

  // Add Part form
  const [partForm, setPartForm] = useState({
    partName: "",
    partNumber: "",
    quantity: "1",
    unitPrice: "",
  });
  const [addingPart, setAddingPart] = useState(false);

  // Edit Part modal
  const [editingPart, setEditingPart] = useState<JobPartItem | null>(null);
  const [editPartForm, setEditPartForm] = useState({
    partName: "",
    partNumber: "",
    quantity: "1",
    unitPrice: "",
  });
  const [savingPart, setSavingPart] = useState(false);

  // Status & Verify modals
  const [statusBusy, setStatusBusy] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifiedByInput, setVerifiedByInput] = useState("");
  const [verifyNoteInput, setVerifyNoteInput] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(`/api/job-cards/${id}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load job card.");
          setJob(null);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setJob(result.data);
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setJob(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, refreshTick]);

  // Trigger print automatically if ?print=1 is passed
  useEffect(() => {
    if (searchParams.get("print") === "1" && job && !loading) {
      const timer = setTimeout(() => {
        window.print();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [searchParams, job, loading]);

  async function openEditModal() {
    if (!job) return;
    setActionError("");
    setEditForm({
      customerId: job.customer?.id || "",
      garageName: job.garageName || "Vehicle Passport Garage",
      mileage: job.mileage !== null ? String(job.mileage) : "",
      estimatedCompletionDate: job.estimatedCompletionDate
        ? job.estimatedCompletionDate.slice(0, 10)
        : "",
      assignedTechnician: job.assignedTechnician || "",
      customerComplaints: job.customerComplaints || "",
      initialInspectionNotes: job.initialInspectionNotes || "",
      requestedServices: job.requestedServices || "",
      additionalNotes: job.additionalNotes || "",
    });
    setShowEditModal(true);

    try {
      const res = await fetch("/api/customers?limit=50");
      const data = await res.json();
      if (res.ok) setCustomerOptions(data.data ?? []);
    } catch {
      // ignore optional list refresh error
    }
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEditSaving(true);
    setActionError("");

    try {
      const response = await fetch(`/api/job-cards/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: editForm.customerId || null,
          garageName: editForm.garageName,
          mileage: editForm.mileage ? Number(editForm.mileage) : null,
          estimatedCompletionDate: editForm.estimatedCompletionDate || null,
          assignedTechnician: editForm.assignedTechnician || null,
          customerComplaints: editForm.customerComplaints || null,
          initialInspectionNotes: editForm.initialInspectionNotes || null,
          requestedServices: editForm.requestedServices || null,
          additionalNotes: editForm.additionalNotes || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to update job card.");
        return;
      }
      setShowEditModal(false);
      setNotice("Job card details updated.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleStatusTransition(targetStatus: JobStatus) {
    setStatusBusy(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/job-cards/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: targetStatus,
          changedBy: job?.assignedTechnician || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to change job status.");
        return;
      }
      setNotice(`Job card status changed to ${targetStatus}.`);
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleVerifyJob(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setVerifying(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/job-cards/${id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verifiedBy: verifiedByInput,
          note: verifyNoteInput || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to verify job card.");
        return;
      }
      setShowVerifyModal(false);
      setVerifiedByInput("");
      setVerifyNoteInput("");
      setNotice(
        "Job card verified and synced to Vehicle Service History (Record status: VERIFIED)."
      );
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleAddTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddingTask(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/job-cards/${id}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: taskForm.description,
          labourCost: Number(taskForm.labourCost || 0),
          assignedTechnician: taskForm.assignedTechnician || null,
          status: taskForm.status,
          completionNotes: taskForm.completionNotes || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to add task.");
        return;
      }
      setTaskForm({
        description: "",
        labourCost: "",
        assignedTechnician: job?.assignedTechnician || "",
        status: "PENDING",
        completionNotes: "",
      });
      setNotice("Service task added.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setAddingTask(false);
    }
  }

  function startEditTask(task: JobTaskItem) {
    setEditingTask(task);
    setEditTaskForm({
      description: task.description,
      labourCost: String(task.labourCost),
      assignedTechnician: task.assignedTechnician || "",
      status: task.status,
      completionNotes: task.completionNotes || "",
    });
  }

  async function handleSaveTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTask) return;
    setSavingTask(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/job-cards/${id}/tasks/${editingTask.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            description: editTaskForm.description,
            labourCost: Number(editTaskForm.labourCost || 0),
            assignedTechnician: editTaskForm.assignedTechnician || null,
            status: editTaskForm.status,
            completionNotes: editTaskForm.completionNotes || null,
          }),
        }
      );
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to update task.");
        return;
      }
      setEditingTask(null);
      setNotice("Service task updated.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setSavingTask(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    setActionError("");
    try {
      const response = await fetch(`/api/job-cards/${id}/tasks/${taskId}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to remove task.");
        return;
      }
      setNotice("Service task removed.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    }
  }

  async function handleAddPart(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddingPart(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/job-cards/${id}/parts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partName: partForm.partName,
          partNumber: partForm.partNumber || null,
          quantity: Number(partForm.quantity || 1),
          unitPrice: Number(partForm.unitPrice || 0),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to add spare part.");
        return;
      }
      setPartForm({
        partName: "",
        partNumber: "",
        quantity: "1",
        unitPrice: "",
      });
      setNotice("Spare part added.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setAddingPart(false);
    }
  }

  function startEditPart(part: JobPartItem) {
    setEditingPart(part);
    setEditPartForm({
      partName: part.partName,
      partNumber: part.partNumber || "",
      quantity: String(part.quantity),
      unitPrice: String(part.unitPrice),
    });
  }

  async function handleSavePart(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPart) return;
    setSavingPart(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/job-cards/${id}/parts/${editingPart.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            partName: editPartForm.partName,
            partNumber: editPartForm.partNumber || null,
            quantity: Number(editPartForm.quantity || 1),
            unitPrice: Number(editPartForm.unitPrice || 0),
          }),
        }
      );
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to update spare part.");
        return;
      }
      setEditingPart(null);
      setNotice("Spare part updated.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setSavingPart(false);
    }
  }

  async function handleDeletePart(partId: string) {
    setActionError("");
    try {
      const response = await fetch(`/api/job-cards/${id}/parts/${partId}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to remove spare part.");
        return;
      }
      setNotice("Spare part removed.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    }
  }

  const hasActiveInvoice = Boolean(job?.invoice);
  const isLocked =
    job?.status === "VERIFIED" ||
    job?.status === "CANCELLED" ||
    hasActiveInvoice;
  const allowedNextStatuses =
    job && !hasActiveInvoice
      ? VALID_JOB_TRANSITIONS[job.status] ?? []
      : [];
  const priorCancelledInvoices = (job?.invoiceHistory ?? []).filter(
    (inv) => inv.status === "CANCELLED"
  );

  return (
    <AppShell
      activeNav="job-cards"
      breadcrumb={`VEHICLE PASSPORT / JOB CARDS / ${
        job?.jobNumber ?? "DETAIL"
      }`}
      title={job ? `${job.jobNumber} · ${job.vehicle.registrationNo}` : "Job Card"}
    >
      {/* BACK & PRINT BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/job-cards"
          className="text-sm text-[#50E3E8] hover:underline"
        >
          ← Back to Job Cards
        </Link>

        {job && (
          <div className="flex flex-wrap gap-2">
            {!isLocked && (
              <button
                type="button"
                onClick={() => void openEditModal()}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#50E3E8]"
              >
                Edit Job Card
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl border border-[#50E3E8]/40 bg-[#50E3E8]/10 px-4 py-2 text-xs font-bold text-[#50E3E8] hover:bg-[#50E3E8]/20"
            >
              Print Job Card
            </button>
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading job card from PostgreSQL...
        </div>
      )}

      {error && (
        <div
          className={`rounded-2xl border p-5 text-sm ${
            dbNotConfigured
              ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
              : "border-red-400/20 bg-red-400/10 text-red-300"
          }`}
        >
          <p className="font-semibold">
            {dbNotConfigured
              ? "PostgreSQL Database Not Configured"
              : "Unable to Load Job Card"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#50E3E8]/30 bg-[#50E3E8]/10 px-4 py-3 text-sm text-[#50E3E8] print:hidden">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-300 print:hidden">
          {actionError}
        </div>
      )}

      {job && (
        <div className="space-y-6 print:text-black">
          {/* PRINT HEADER (ONLY ON PRINT) */}
          <div className="hidden border-b border-slate-300 pb-4 print:block">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest">
                  VEHICLE PASSPORT · WORKSHOP JOB CARD
                </p>
                <h1 className="mt-1 text-2xl font-bold">{job.jobNumber}</h1>
                <p className="text-xs">{job.garageName}</p>
              </div>
              <div className="text-right text-xs">
                <p>Status: {job.status}</p>
                <p>Created: {new Date(job.createdAt).toLocaleString()}</p>
                {job.estimatedCompletionDate && (
                  <p>
                    Est. Completion:{" "}
                    {new Date(job.estimatedCompletionDate).toLocaleDateString()}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* HEADER SUMMARY CARD */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-sm font-bold text-[#50E3E8] print:text-black">
                    {job.jobNumber}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${jobStatusBadgeClass(
                      job.status
                    )} print:border-slate-400 print:bg-transparent print:text-black`}
                  >
                    {job.status}
                  </span>
                </div>
                <h1 className="mt-2 text-2xl font-bold text-white print:text-black md:text-3xl">
                  <Link
                    href={`/vehicles/${job.vehicle.id}`}
                    className="hover:text-[#50E3E8]"
                  >
                    {job.vehicle.registrationNo}
                  </Link>{" "}
                  <span className="text-lg font-normal text-slate-400 print:text-slate-700">
                    {[job.vehicle.make, job.vehicle.model, job.vehicle.year]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                </h1>
                <p className="mt-1 text-xs text-slate-400 print:text-slate-700">
                  {job.garageName} · Created{" "}
                  {new Date(job.createdAt).toLocaleString()}
                  {job.estimatedCompletionDate
                    ? ` · Est. Completion: ${new Date(
                        job.estimatedCompletionDate
                      ).toLocaleDateString()}`
                    : ""}
                </p>
              </div>

              <div className="rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] px-5 py-3 text-right print:border-slate-300 print:bg-slate-50">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 print:text-slate-600">
                  Total Job Cost
                </p>
                <p className="mt-1 text-2xl font-bold text-[#50E3E8] print:text-black">
                  {formatCurrencyLkr(job.grandTotal)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 print:text-slate-600">
                  Labour {formatCurrencyLkr(job.labourTotal)} + Parts{" "}
                  {formatCurrencyLkr(job.partsTotal)}
                </p>
              </div>
            </div>

            {/* WORKFLOW ACTION BUTTONS */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 print:hidden">
              <div className="flex flex-wrap gap-2">
                {allowedNextStatuses.map((nextStatus) => (
                  <button
                    key={nextStatus}
                    type="button"
                    disabled={statusBusy}
                    onClick={() => void handleStatusTransition(nextStatus)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                      nextStatus === "COMPLETED"
                        ? "bg-emerald-400 text-[#0B1018] hover:bg-emerald-300"
                        : nextStatus === "IN_PROGRESS"
                          ? "bg-[#8295FF] text-[#0B1018] hover:bg-[#9DADFF]"
                          : nextStatus === "CANCELLED"
                            ? "border border-red-400/35 text-red-300 hover:bg-red-400/10"
                            : "border border-white/15 text-slate-200 hover:border-[#50E3E8]"
                    }`}
                  >
                    {nextStatus === "IN_PROGRESS"
                      ? "Mark In Progress"
                      : nextStatus === "COMPLETED"
                        ? "Mark Completed"
                        : nextStatus === "CANCELLED"
                          ? "Cancel Job"
                          : "Reopen as Draft"}
                  </button>
                ))}

                {job.status === "COMPLETED" && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionError("");
                      setShowVerifyModal(true);
                    }}
                    className="rounded-xl bg-[#50E3E8] px-5 py-2 text-xs font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
                  >
                    ✓ Verify & Sync to Service History
                  </button>
                )}

                {(job.status === "COMPLETED" || job.status === "VERIFIED") &&
                  (job.invoice ? (
                    <Link
                      href={`/invoices/${job.invoice.id}`}
                      className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-400/20"
                    >
                      View Invoice {job.invoice.invoiceNumber} →
                    </Link>
                  ) : (
                    <Link
                      href={`/invoices/new?jobCardId=${job.id}`}
                      className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-400/20"
                    >
                      {priorCancelledInvoices.length > 0
                        ? "+ Generate Replacement Invoice"
                        : "+ Generate Invoice"}
                    </Link>
                  ))}
              </div>

              {job.status === "VERIFIED" && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-[#50E3E8]">
                    ✓ Verified by {job.verifiedBy || "Supervisor"}
                    {job.verifiedAt
                      ? ` on ${new Date(job.verifiedAt).toLocaleString()}`
                      : ""}
                  </span>
                  <Link
                    href={`/vehicles/${job.vehicle.id}`}
                    className="rounded-lg border border-[#50E3E8]/35 px-3 py-1.5 font-semibold text-[#50E3E8] hover:bg-[#50E3E8]/10"
                  >
                    View Vehicle Service History →
                  </Link>
                </div>
              )}
            </div>

            {(hasActiveInvoice || priorCancelledInvoices.length > 0) && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#50E3E8]/25 bg-[#0B1018] px-4 py-3 text-xs print:hidden">
                {job.invoice ? (
                  <p className="text-slate-300">
                    Locked for editing while active invoice{" "}
                    <Link
                      href={`/invoices/${job.invoice.id}`}
                      className="font-mono font-bold text-[#50E3E8] hover:underline"
                    >
                      {job.invoice.invoiceNumber}
                    </Link>{" "}
                    ({job.invoice.status}) exists. Cancel or fully refund that
                    invoice before modifying tasks, parts, or job status.
                  </p>
                ) : (
                  <p className="text-slate-400">
                    Prior cancelled / refunded invoices remain archived below.
                  </p>
                )}

                {priorCancelledInvoices.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">Archived:</span>
                    {priorCancelledInvoices.map((inv) => (
                      <Link
                        key={inv.id}
                        href={`/invoices/${inv.id}`}
                        className="rounded-lg border border-white/10 px-2 py-1 font-mono text-[11px] text-slate-300 hover:border-[#50E3E8]"
                      >
                        {inv.invoiceNumber} ({inv.paymentStatus})
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CUSTOMER, METADATA & NOTES */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-5 print:border-slate-300 print:bg-white">
              <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                CUSTOMER & VEHICLE
              </p>
              <div className="mt-3 space-y-2 text-sm">
                <div>
                  <span className="text-xs text-slate-500">Customer</span>
                  {job.customer ? (
                    <p className="font-semibold">
                      <Link
                        href={`/customers/${job.customer.id}`}
                        className="text-white hover:text-[#50E3E8] print:text-black"
                      >
                        {job.customer.name}
                      </Link>
                    </p>
                  ) : (
                    <p className="text-slate-400">Not assigned</p>
                  )}
                  {job.customer?.phone && (
                    <p className="text-xs text-slate-400">
                      Phone: {job.customer.phone}
                    </p>
                  )}
                  {job.customer?.nic && (
                    <p className="text-xs text-slate-400">
                      NIC: {job.customer.nic}
                    </p>
                  )}
                </div>

                <div className="border-t border-white/10 pt-2">
                  <span className="text-xs text-slate-500">
                    Odometer / Mileage
                  </span>
                  <p className="font-semibold">
                    {job.mileage !== null
                      ? `${job.mileage.toLocaleString()} km`
                      : "Not recorded"}
                  </p>
                </div>

                <div className="border-t border-white/10 pt-2">
                  <span className="text-xs text-slate-500">
                    Lead Technician
                  </span>
                  <p className="font-semibold">
                    {job.assignedTechnician || "Unassigned"}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#151E2B] p-5 print:border-slate-300 print:bg-white">
              <p className="text-xs font-semibold tracking-wider text-[#8295FF] print:text-black">
                COMPLAINTS, INSPECTION & NOTES
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 text-sm">
                <div className="rounded-xl bg-[#0B1018] p-3 print:bg-slate-50">
                  <p className="text-xs text-slate-500">Customer Complaints</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-200 print:text-black">
                    {job.customerComplaints || "None recorded"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0B1018] p-3 print:bg-slate-50">
                  <p className="text-xs text-slate-500">
                    Initial Inspection Notes
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-200 print:text-black">
                    {job.initialInspectionNotes || "None recorded"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0B1018] p-3 print:bg-slate-50">
                  <p className="text-xs text-slate-500">Requested Services</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-200 print:text-black">
                    {job.requestedServices || "None recorded"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0B1018] p-3 print:bg-slate-50">
                  <p className="text-xs text-slate-500">Additional Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-200 print:text-black">
                    {job.additionalNotes || "None recorded"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SERVICE TASKS SECTION */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                  SERVICE TASKS
                </p>
                <h2 className="mt-1 text-lg font-bold">
                  Labour & Workshop Tasks ({job.tasks.length})
                </h2>
              </div>
              <p className="text-sm font-bold text-[#50E3E8] print:text-black">
                Labour Total: {formatCurrencyLkr(job.labourTotal)}
              </p>
            </div>

            {job.tasks.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400 print:bg-slate-50">
                No service tasks added yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {job.tasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 print:border-slate-300 print:bg-slate-50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${taskStatusBadgeClass(
                            task.status
                          )}`}
                        >
                          {task.status}
                        </span>
                        <p className="font-semibold text-white print:text-black">
                          {task.description}
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-slate-400 print:text-slate-700">
                        Technician: {task.assignedTechnician || "Unassigned"}
                        {task.completionNotes
                          ? ` · Notes: ${task.completionNotes}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-white print:text-black">
                        {formatCurrencyLkr(task.labourCost)}
                      </span>
                      {!isLocked && (
                        <div className="flex gap-1.5 print:hidden">
                          <button
                            type="button"
                            onClick={() => startEditTask(task)}
                            className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:border-[#50E3E8]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTask(task.id)}
                            className="rounded-lg border border-red-400/25 px-2.5 py-1 text-xs text-red-300 hover:bg-red-400/10"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!isLocked && (
              <form
                onSubmit={handleAddTask}
                className="mt-5 grid gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 md:grid-cols-12 print:hidden"
              >
                <input
                  required
                  value={taskForm.description}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, description: e.target.value })
                  }
                  placeholder="Add service task description *"
                  className="md:col-span-4 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={taskForm.labourCost}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, labourCost: e.target.value })
                  }
                  placeholder="Labour (LKR)"
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  value={taskForm.assignedTechnician}
                  onChange={(e) =>
                    setTaskForm({
                      ...taskForm,
                      assignedTechnician: e.target.value,
                    })
                  }
                  placeholder="Technician"
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <select
                  value={taskForm.status}
                  onChange={(e) =>
                    setTaskForm({
                      ...taskForm,
                      status: e.target.value as TaskStatus,
                    })
                  }
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={addingTask}
                  className="md:col-span-2 rounded-xl bg-[#50E3E8] px-3 py-2.5 text-xs font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {addingTask ? "Adding..." : "+ Add Task"}
                </button>
                <input
                  value={taskForm.completionNotes}
                  onChange={(e) =>
                    setTaskForm({
                      ...taskForm,
                      completionNotes: e.target.value,
                    })
                  }
                  placeholder="Completion notes (optional)"
                  className="md:col-span-12 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-xs text-white outline-none focus:border-[#50E3E8]"
                />
              </form>
            )}
          </div>

          {/* SPARE PARTS SECTION */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#8295FF] print:text-black">
                  SPARE PARTS
                </p>
                <h2 className="mt-1 text-lg font-bold">
                  Parts & Materials ({job.parts.length})
                </h2>
              </div>
              <p className="text-sm font-bold text-[#50E3E8] print:text-black">
                Parts Total: {formatCurrencyLkr(job.partsTotal)}
              </p>
            </div>

            {job.parts.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400 print:bg-slate-50">
                No spare parts added yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs uppercase text-slate-500 print:border-slate-300">
                      <th className="py-2 pr-4">Part Name</th>
                      <th className="py-2 pr-4">Part Number</th>
                      <th className="py-2 pr-4">Qty</th>
                      <th className="py-2 pr-4">Unit Price</th>
                      <th className="py-2 pr-4">Total</th>
                      {!isLocked && (
                        <th className="py-2 text-right print:hidden">
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {job.parts.map((part) => (
                      <tr
                        key={part.id}
                        className="border-b border-white/5 print:border-slate-200"
                      >
                        <td className="py-3 pr-4 font-semibold text-white print:text-black">
                          {part.partName}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400 print:text-slate-700">
                          {part.partNumber || "—"}
                        </td>
                        <td className="py-3 pr-4">{part.quantity}</td>
                        <td className="py-3 pr-4 text-slate-300 print:text-black">
                          {formatCurrencyLkr(part.unitPrice)}
                        </td>
                        <td className="py-3 pr-4 font-bold text-[#50E3E8] print:text-black">
                          {formatCurrencyLkr(part.totalPrice)}
                        </td>
                        {!isLocked && (
                          <td className="py-3 text-right print:hidden">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditPart(part)}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:border-[#50E3E8]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePart(part.id)}
                                className="rounded-lg border border-red-400/25 px-2.5 py-1 text-xs text-red-300 hover:bg-red-400/10"
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!isLocked && (
              <form
                onSubmit={handleAddPart}
                className="mt-5 grid gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 md:grid-cols-12 print:hidden"
              >
                <input
                  required
                  value={partForm.partName}
                  onChange={(e) =>
                    setPartForm({ ...partForm, partName: e.target.value })
                  }
                  placeholder="Spare part name *"
                  className="md:col-span-4 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  value={partForm.partNumber}
                  onChange={(e) =>
                    setPartForm({ ...partForm, partNumber: e.target.value })
                  }
                  placeholder="Part number (opt.)"
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={partForm.quantity}
                  onChange={(e) =>
                    setPartForm({ ...partForm, quantity: e.target.value })
                  }
                  placeholder="Qty"
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={partForm.unitPrice}
                  onChange={(e) =>
                    setPartForm({ ...partForm, unitPrice: e.target.value })
                  }
                  placeholder="Unit price (LKR)"
                  className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <button
                  type="submit"
                  disabled={addingPart}
                  className="md:col-span-2 rounded-xl bg-[#8295FF] px-3 py-2.5 text-xs font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {addingPart ? "Adding..." : "+ Add Part"}
                </button>
              </form>
            )}
          </div>

          {/* STATUS HISTORY TIMELINE */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:hidden">
            <p className="text-xs font-semibold tracking-wider text-slate-400">
              AUDIT TRAIL
            </p>
            <h2 className="mt-1 text-lg font-bold">Job Status History</h2>

            {job.statusLogs.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No status transitions recorded yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {job.statusLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B1018] px-4 py-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">
                        {log.fromStatus
                          ? `${log.fromStatus} → ${log.toStatus}`
                          : `Created (${log.toStatus})`}
                      </span>
                      {log.note && (
                        <p className="mt-0.5 text-slate-400">{log.note}</p>
                      )}
                    </div>
                    <div className="text-right text-slate-400">
                      <p>{new Date(log.changedAt).toLocaleString()}</p>
                      {log.changedBy && <p>By: {log.changedBy}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VERIFY JOB MODAL */}
      {showVerifyModal && job && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                VERIFY COMPLETED JOB
              </p>
              <button
                type="button"
                onClick={() => setShowVerifyModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <h3 className="mt-2 text-xl font-bold">
              Publish to Vehicle Service History
            </h3>
            <p className="mt-2 text-xs text-slate-400">
              Verifying {job.jobNumber} locks this job card and automatically
              creates one VERIFIED service record on{" "}
              <span className="font-semibold text-white">
                {job.vehicle.registrationNo}
              </span>{" "}
              with Labour {formatCurrencyLkr(job.labourTotal)} and Parts{" "}
              {formatCurrencyLkr(job.partsTotal)}.
            </p>

            <form onSubmit={handleVerifyJob} className="mt-4 space-y-3">
              <input
                required
                value={verifiedByInput}
                onChange={(e) => setVerifiedByInput(e.target.value)}
                placeholder="Supervisor / Verifier Name *"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <textarea
                rows={2}
                value={verifyNoteInput}
                onChange={(e) => setVerifyNoteInput(e.target.value)}
                placeholder="Verification note (optional)"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={verifying}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {verifying ? "Verifying..." : "Confirm & Verify →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowVerifyModal(false)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT JOB CARD MODAL */}
      {showEditModal && job && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                EDIT JOB CARD · {job.jobNumber}
              </p>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-slate-400">Customer</label>
                  <select
                    value={editForm.customerId}
                    onChange={(e) =>
                      setEditForm({ ...editForm, customerId: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  >
                    <option value="">Unassigned</option>
                    {customerOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` (${c.phone})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-400">
                    Mileage (km)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.mileage}
                    onChange={(e) =>
                      setEditForm({ ...editForm, mileage: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-400">
                    Estimated Completion Date
                  </label>
                  <input
                    type="date"
                    value={editForm.estimatedCompletionDate}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        estimatedCompletionDate: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-400">
                    Assigned Technician
                  </label>
                  <input
                    value={editForm.assignedTechnician}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        assignedTechnician: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400">Garage Name</label>
                <input
                  value={editForm.garageName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, garageName: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400">
                  Customer Complaints
                </label>
                <textarea
                  rows={2}
                  value={editForm.customerComplaints}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      customerComplaints: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400">
                  Initial Inspection Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.initialInspectionNotes}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      initialInspectionNotes: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400">
                  Requested Services
                </label>
                <textarea
                  rows={2}
                  value={editForm.requestedServices}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      requestedServices: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400">
                  Additional Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.additionalNotes}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      additionalNotes: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={editSaving}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {editSaving ? "Saving..." : "Save Changes →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TASK MODAL */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                EDIT SERVICE TASK
              </p>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="mt-4 space-y-3">
              <input
                required
                value={editTaskForm.description}
                onChange={(e) =>
                  setEditTaskForm({
                    ...editTaskForm,
                    description: e.target.value,
                  })
                }
                placeholder="Task description *"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editTaskForm.labourCost}
                  onChange={(e) =>
                    setEditTaskForm({
                      ...editTaskForm,
                      labourCost: e.target.value,
                    })
                  }
                  placeholder="Labour cost (LKR)"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <select
                  value={editTaskForm.status}
                  onChange={(e) =>
                    setEditTaskForm({
                      ...editTaskForm,
                      status: e.target.value as TaskStatus,
                    })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={editTaskForm.assignedTechnician}
                onChange={(e) =>
                  setEditTaskForm({
                    ...editTaskForm,
                    assignedTechnician: e.target.value,
                  })
                }
                placeholder="Assigned technician"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <textarea
                rows={2}
                value={editTaskForm.completionNotes}
                onChange={(e) =>
                  setEditTaskForm({
                    ...editTaskForm,
                    completionNotes: e.target.value,
                  })
                }
                placeholder="Completion notes"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingTask}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {savingTask ? "Saving..." : "Save Task →"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PART MODAL */}
      {editingPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-[#8295FF]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#A8B3FF]">
                EDIT SPARE PART
              </p>
              <button
                type="button"
                onClick={() => setEditingPart(null)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePart} className="mt-4 space-y-3">
              <input
                required
                value={editPartForm.partName}
                onChange={(e) =>
                  setEditPartForm({ ...editPartForm, partName: e.target.value })
                }
                placeholder="Part name *"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <input
                value={editPartForm.partNumber}
                onChange={(e) =>
                  setEditPartForm({
                    ...editPartForm,
                    partNumber: e.target.value,
                  })
                }
                placeholder="Part number (optional)"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={editPartForm.quantity}
                  onChange={(e) =>
                    setEditPartForm({
                      ...editPartForm,
                      quantity: e.target.value,
                    })
                  }
                  placeholder="Quantity"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={editPartForm.unitPrice}
                  onChange={(e) =>
                    setEditPartForm({
                      ...editPartForm,
                      unitPrice: e.target.value,
                    })
                  }
                  placeholder="Unit price (LKR)"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>
              <p className="text-xs text-[#50E3E8]">
                Calculated Total:{" "}
                {formatCurrencyLkr(
                  Number(editPartForm.quantity || 0) *
                    Number(editPartForm.unitPrice || 0)
                )}
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingPart}
                  className="flex-1 rounded-xl bg-[#8295FF] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {savingPart ? "Saving..." : "Save Part →"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPart(null)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function JobCardDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="job-cards"
          breadcrumb="VEHICLE PASSPORT / JOB CARDS"
        >
          <p className="py-20 text-center text-slate-400">
            Loading job card...
          </p>
        </AppShell>
      }
    >
      <JobCardDetailContent />
    </Suspense>
  );
}
