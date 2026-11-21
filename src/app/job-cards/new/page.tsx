"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import {
  computeJobTotals,
  formatCurrencyLkr,
  getColomboDateCode,
  TASK_STATUSES,
} from "@/lib/jobCards";
import type { TaskStatus } from "@/generated/prisma/enums";

interface VehicleOption {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
  nic: string | null;
  email: string | null;
}

interface DraftTask {
  description: string;
  labourCost: string;
  assignedTechnician: string;
  status: TaskStatus;
  completionNotes: string;
}

interface DraftPart {
  partName: string;
  partNumber: string;
  quantity: string;
  unitPrice: string;
}

function NewJobCardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedVehicleId = searchParams.get("vehicleId") || "";
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [vehicleQuery, setVehicleQuery] = useState("");
  const [vehicleOptions, setVehicleOptions] = useState<VehicleOption[]>([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(true);
  const [selectedVehicleId, setSelectedVehicleId] =
    useState(preselectedVehicleId);
  const [selectedVehicleLabel, setSelectedVehicleLabel] = useState("");

  const [currentOwner, setCurrentOwner] = useState<CustomerOption | null>(null);
  const [ownerLoading, setOwnerLoading] = useState(false);

  const [customerQuery, setCustomerQuery] = useState("");
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [garageName, setGarageName] = useState("Vehicle Passport Garage");
  const [mileage, setMileage] = useState("");
  const [estimatedCompletionDate, setEstimatedCompletionDate] = useState("");
  const [assignedTechnician, setAssignedTechnician] = useState("");
  const [customerComplaints, setCustomerComplaints] = useState("");
  const [initialInspectionNotes, setInitialInspectionNotes] = useState("");
  const [requestedServices, setRequestedServices] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");

  const [tasks, setTasks] = useState<DraftTask[]>([]);
  const [parts, setParts] = useState<DraftPart[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [dbError, setDbError] = useState("");

  // Load vehicles for selector
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({ limit: "30" });
        if (vehicleQuery.trim()) params.set("q", vehicleQuery.trim());
        const response = await fetch(`/api/vehicles?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbError(result.message || "Unable to load vehicles.");
          setVehicleOptions([]);
          return;
        }
        setDbError("");
        setVehicleOptions(result.data ?? []);
      } catch {
        if (active) setVehicleOptions([]);
      } finally {
        if (active) setVehiclesLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [vehicleQuery]);

  // Load customers for selector
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({ limit: "30" });
        if (customerQuery.trim()) params.set("q", customerQuery.trim());
        const response = await fetch(`/api/customers?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setCustomerOptions([]);
          return;
        }
        setCustomerOptions(result.data ?? []);
      } catch {
        if (active) setCustomerOptions([]);
      } finally {
        if (active) setCustomersLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [customerQuery]);

  // Automatically fetch selected vehicle's current owner
  useEffect(() => {
    if (!selectedVehicleId) return;
    let active = true;
    (async () => {
      setOwnerLoading(true);
      try {
        const response = await fetch(`/api/vehicles/${selectedVehicleId}`);
        const result = await response.json();
        if (!active) return;

        if (response.ok && result.data) {
          const v = result.data;
          setSelectedVehicleLabel(
            `${v.registrationNo}${
              v.make || v.model
                ? ` · ${[v.make, v.model, v.year].filter(Boolean).join(" ")}`
                : ""
            }`
          );
          const ownerships = (v.ownerships ?? []) as Array<{
            isCurrent: boolean;
            user: CustomerOption;
          }>;
          const activeOwnership =
            ownerships.find((o) => o.isCurrent) ?? null;
          if (activeOwnership?.user) {
            setCurrentOwner(activeOwnership.user);
            setSelectedCustomerId(activeOwnership.user.id);
          } else {
            setCurrentOwner(null);
          }
        }
      } catch {
        if (active) setCurrentOwner(null);
      } finally {
        if (active) setOwnerLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedVehicleId]);

  function addTaskRow() {
    setTasks((prev) => [
      ...prev,
      {
        description: "",
        labourCost: "0",
        assignedTechnician: assignedTechnician || "",
        status: "PENDING",
        completionNotes: "",
      },
    ]);
  }

  function removeTaskRow(index: number) {
    setTasks((prev) => prev.filter((_, idx) => idx !== index));
  }

  function addPartRow() {
    setParts((prev) => [
      ...prev,
      {
        partName: "",
        partNumber: "",
        quantity: "1",
        unitPrice: "0",
      },
    ]);
  }

  function removePartRow(index: number) {
    setParts((prev) => prev.filter((_, idx) => idx !== index));
  }

  const liveTotals = computeJobTotals(
    tasks.map((t) => ({ labourCost: Number(t.labourCost || 0), status: t.status })),
    parts.map((p) => ({
      totalPrice: Number(p.quantity || 0) * Number(p.unitPrice || 0),
    }))
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVehicleId) {
      setSubmitError("Please select a registered vehicle first.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const response = await fetch("/api/job-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: selectedVehicleId,
          customerId: selectedCustomerId || null,
          garageName,
          mileage: mileage ? Number(mileage) : null,
          estimatedCompletionDate: estimatedCompletionDate || null,
          assignedTechnician: assignedTechnician || null,
          customerComplaints: customerComplaints || null,
          initialInspectionNotes: initialInspectionNotes || null,
          requestedServices: requestedServices || null,
          additionalNotes: additionalNotes || null,
          tasks: tasks
            .filter((t) => t.description.trim())
            .map((t) => ({
              description: t.description.trim(),
              labourCost: Number(t.labourCost || 0),
              assignedTechnician: t.assignedTechnician.trim() || null,
              status: t.status,
              completionNotes: t.completionNotes.trim() || null,
            })),
          parts: parts
            .filter((p) => p.partName.trim())
            .map((p) => ({
              partName: p.partName.trim(),
              partNumber: p.partNumber.trim() || null,
              quantity: Number(p.quantity || 1),
              unitPrice: Number(p.unitPrice || 0),
            })),
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        setSubmitError(result.message || "Unable to create job card.");
        return;
      }

      router.push(`/job-cards/${result.data.id}`);
    } catch {
      setSubmitError("Unable to connect to the server.");
    } finally {
      setSubmitting(false);
    }
  }

  const previewDateCode = getColomboDateCode();

  return (
    <AppShell
      activeNav="job-cards"
      breadcrumb="VEHICLE PASSPORT / JOB CARDS / NEW"
      title={si ? "නව Job Card එකක් සාදන්න" : "Create New Job Card"}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/job-cards"
            className="text-sm text-[#50E3E8] hover:underline"
          >
            ← Back to Job Cards
          </Link>
          <h1 className="mt-2 text-2xl font-bold md:text-3xl">
            {si ? "නව සේවා ඇණවුම" : "New Workshop Job Card"}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Job Number auto-assigned on creation:{" "}
            <span className="font-mono text-[#50E3E8]">
              JC-{previewDateCode}-XXXX
            </span>
          </p>
        </div>
      </div>

      {dbError && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          <p className="font-semibold">PostgreSQL Database Notice</p>
          <p className="mt-1 text-xs opacity-90">{dbError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SECTION 1: VEHICLE & CUSTOMER */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* VEHICLE SELECTION */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
            <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
              1. VEHICLE SELECTION *
            </p>
            <h2 className="mt-1 text-lg font-bold">
              Select Vehicle by Registration Number
            </h2>

            <input
              value={vehicleQuery}
              onChange={(e) => setVehicleQuery(e.target.value)}
              placeholder="Search registration number (e.g. KD-9213), make, or model..."
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            />

            <select
              required
              value={selectedVehicleId}
              onChange={(e) => {
                setSelectedVehicleId(e.target.value);
                if (!e.target.value) {
                  setSelectedVehicleLabel("");
                  setCurrentOwner(null);
                }
              }}
              className="mt-3 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            >
              <option value="">
                {vehiclesLoading
                  ? "Loading vehicles..."
                  : "-- Select Registered Vehicle --"}
              </option>
              {vehicleOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNo} —{" "}
                  {[v.make, v.model, v.year].filter(Boolean).join(" ")}
                </option>
              ))}
            </select>

            {selectedVehicleLabel && (
              <div className="mt-3 rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-3 text-xs">
                <p className="font-semibold text-[#50E3E8]">
                  Selected: {selectedVehicleLabel}
                </p>
                <p className="mt-1 text-slate-400">
                  {ownerLoading
                    ? "Retrieving current vehicle owner..."
                    : currentOwner
                      ? `Current Registered Owner: ${currentOwner.name}${
                          currentOwner.phone ? ` (${currentOwner.phone})` : ""
                        }`
                      : "No active owner assigned to this vehicle yet."}
                </p>
              </div>
            )}
          </div>

          {/* CUSTOMER SELECTION */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-wider text-[#8295FF]">
                2. CUSTOMER ASSIGNMENT
              </p>
              <Link
                href="/customers?add=1"
                className="text-xs text-[#50E3E8] hover:underline"
              >
                + Add Customer
              </Link>
            </div>
            <h2 className="mt-1 text-lg font-bold">
              Customer / Presenter Details
            </h2>

            <input
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
              placeholder="Filter customers by name, phone, or NIC..."
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            />

            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-3 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            >
              <option value="">
                {customersLoading
                  ? "Loading customers..."
                  : "-- Auto-link current owner / Unassigned --"}
              </option>
              {currentOwner &&
                !customerOptions.some((c) => c.id === currentOwner.id) && (
                  <option value={currentOwner.id}>
                    {currentOwner.name} (Current Owner)
                  </option>
                )}
              {customerOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ""}
                  {c.nic ? ` · NIC: ${c.nic}` : ""}
                </option>
              ))}
            </select>

            <p className="mt-3 text-xs text-slate-400">
              Automatically pre-selects the vehicle&apos;s current owner when
              available; override above if another contact brought the vehicle.
            </p>
          </div>
        </div>

        {/* SECTION 2: INTAKE & INSPECTION DETAILS */}
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            3. INTAKE & INSPECTION DETAILS
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs text-slate-400">
                Odometer / Mileage (km)
              </label>
              <input
                type="number"
                min={0}
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
                placeholder="e.g. 64500"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">
                Estimated Completion Date
              </label>
              <input
                type="date"
                value={estimatedCompletionDate}
                onChange={(e) => setEstimatedCompletionDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">
                Assigned Technician / Mechanic
              </label>
              <input
                value={assignedTechnician}
                onChange={(e) => setAssignedTechnician(e.target.value)}
                placeholder="e.g. Kasun Perera"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Garage / Branch</label>
              <input
                value={garageName}
                onChange={(e) => setGarageName(e.target.value)}
                placeholder="Vehicle Passport Garage"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs text-slate-400">
                Customer Complaints
              </label>
              <textarea
                rows={3}
                value={customerComplaints}
                onChange={(e) => setCustomerComplaints(e.target.value)}
                placeholder="Describe symptoms or complaints reported by customer..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">
                Initial Inspection Notes
              </label>
              <textarea
                rows={3}
                value={initialInspectionNotes}
                onChange={(e) => setInitialInspectionNotes(e.target.value)}
                placeholder="Walk-around check, warning lights, fluid levels, body condition..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">
                Requested Services
              </label>
              <textarea
                rows={2}
                value={requestedServices}
                onChange={(e) => setRequestedServices(e.target.value)}
                placeholder="e.g. Full Service, Brake Inspection, Wheel Alignment"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Additional Notes</label>
              <textarea
                rows={2}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Approval limits, customer waiting instructions..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: INITIAL SERVICE TASKS (OPTIONAL) */}
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                4. INITIAL SERVICE TASKS (OPTIONAL)
              </p>
              <p className="mt-1 text-xs text-slate-400">
                You can add tasks now or manage them after creating the job
                card.
              </p>
            </div>
            <button
              type="button"
              onClick={addTaskRow}
              className="rounded-xl border border-[#50E3E8]/40 px-4 py-2 text-xs font-bold text-[#50E3E8] hover:bg-[#50E3E8]/10"
            >
              + Add Task
            </button>
          </div>

          {tasks.length > 0 && (
            <div className="mt-4 space-y-3">
              {tasks.map((task, idx) => (
                <div
                  key={idx}
                  className="grid gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 md:grid-cols-12"
                >
                  <input
                    value={task.description}
                    onChange={(e) => {
                      const next = [...tasks];
                      next[idx] = { ...task, description: e.target.value };
                      setTasks(next);
                    }}
                    placeholder="Task description *"
                    className="md:col-span-4 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={task.labourCost}
                    onChange={(e) => {
                      const next = [...tasks];
                      next[idx] = { ...task, labourCost: e.target.value };
                      setTasks(next);
                    }}
                    placeholder="Labour (LKR)"
                    className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                  <input
                    value={task.assignedTechnician}
                    onChange={(e) => {
                      const next = [...tasks];
                      next[idx] = {
                        ...task,
                        assignedTechnician: e.target.value,
                      };
                      setTasks(next);
                    }}
                    placeholder="Technician"
                    className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                  <select
                    value={task.status}
                    onChange={(e) => {
                      const next = [...tasks];
                      next[idx] = {
                        ...task,
                        status: e.target.value as TaskStatus,
                      };
                      setTasks(next);
                    }}
                    className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeTaskRow(idx)}
                    className="md:col-span-2 rounded-xl border border-red-400/30 px-3 py-2 text-xs text-red-300 hover:bg-red-400/10"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* SECTION 4: INITIAL SPARE PARTS (OPTIONAL) */}
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#8295FF]">
                5. INITIAL SPARE PARTS (OPTIONAL)
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Record parts used on this job; totals calculate automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={addPartRow}
              className="rounded-xl border border-[#8295FF]/40 px-4 py-2 text-xs font-bold text-[#A8B3FF] hover:bg-[#8295FF]/10"
            >
              + Add Spare Part
            </button>
          </div>

          {parts.length > 0 && (
            <div className="mt-4 space-y-3">
              {parts.map((part, idx) => {
                const rowTotal =
                  Number(part.quantity || 0) * Number(part.unitPrice || 0);
                return (
                  <div
                    key={idx}
                    className="grid items-center gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 md:grid-cols-12"
                  >
                    <input
                      value={part.partName}
                      onChange={(e) => {
                        const next = [...parts];
                        next[idx] = { ...part, partName: e.target.value };
                        setParts(next);
                      }}
                      placeholder="Part name *"
                      className="md:col-span-4 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                    />
                    <input
                      value={part.partNumber}
                      onChange={(e) => {
                        const next = [...parts];
                        next[idx] = { ...part, partNumber: e.target.value };
                        setParts(next);
                      }}
                      placeholder="Part No."
                      className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                    />
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={part.quantity}
                      onChange={(e) => {
                        const next = [...parts];
                        next[idx] = { ...part, quantity: e.target.value };
                        setParts(next);
                      }}
                      placeholder="Qty"
                      className="md:col-span-1 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={part.unitPrice}
                      onChange={(e) => {
                        const next = [...parts];
                        next[idx] = { ...part, unitPrice: e.target.value };
                        setParts(next);
                      }}
                      placeholder="Unit Price"
                      className="md:col-span-2 rounded-xl border border-white/10 bg-[#151E2B] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                    />
                    <div className="md:col-span-2 text-xs font-semibold text-[#50E3E8]">
                      {formatCurrencyLkr(rowTotal)}
                    </div>
                    <button
                      type="button"
                      onClick={() => removePartRow(idx)}
                      className="md:col-span-1 rounded-xl border border-red-400/30 px-2 py-2 text-xs text-red-300 hover:bg-red-400/10"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* SUMMARY & SUBMIT */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-400">Labour Total</p>
              <p className="mt-1 font-bold text-white">
                {formatCurrencyLkr(liveTotals.labourTotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Spare Parts Total</p>
              <p className="mt-1 font-bold text-white">
                {formatCurrencyLkr(liveTotals.partsTotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Estimated Grand Total</p>
              <p className="mt-1 text-lg font-bold text-[#50E3E8]">
                {formatCurrencyLkr(liveTotals.grandTotal)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/job-cards"
              className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-300 hover:text-white"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#50E3E8] px-6 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
            >
              {submitting ? "Creating Job Card..." : "Create Job Card →"}
            </button>
          </div>
        </div>

        {submitError && (
          <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
            {submitError}
          </div>
        )}
      </form>
    </AppShell>
  );
}

export default function NewJobCardPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="job-cards"
          breadcrumb="VEHICLE PASSPORT / JOB CARDS / NEW"
        >
          <p className="py-20 text-center text-slate-400">
            Loading job card creation form...
          </p>
        </AppShell>
      }
    >
      <NewJobCardContent />
    </Suspense>
  );
}
