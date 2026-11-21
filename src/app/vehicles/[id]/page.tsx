"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import { formatCurrencyLkr } from "@/lib/jobCards";
import {
  invoiceStatusBadgeClass,
  paymentStatusBadgeClass,
} from "@/lib/invoices";

interface ServiceRecordItem {
  id: string;
  garageName: string;
  serviceDate: string;
  mileage: number | null;
  description: string;
  partsReplaced: string | null;
  labourCost: string | number | null;
  partsCost: string | number | null;
  invoiceNumber: string | null;
  status: string;
}

interface OwnershipItem {
  id: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  user: {
    id: string;
    name: string;
    phone: string | null;
    nic: string | null;
    email: string | null;
  };
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
  nic: string | null;
  email: string | null;
}

interface VehicleInvoiceSummary {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  grandTotal: string | number;
  paidAmount: string | number;
  balanceDue: string | number;
  status: string;
  paymentStatus: string;
  customer: {
    id: string;
    name: string;
  };
}

interface VehicleDetail {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
  chassisNumber: string | null;
  serviceRecords?: ServiceRecordItem[];
  ownerships?: OwnershipItem[];
  invoices?: VehicleInvoiceSummary[];
}

export default function VehicleProfile() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [vehicle, setVehicle] = useState<VehicleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Edit vehicle state
  const [editing, setEditing] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    registrationNo: "",
    make: "",
    model: "",
    year: "",
    chassisNumber: "",
  });

  // QR & PDF Passport state
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [pdfGenerating, setPdfGenerating] = useState(false);

  // Add service record state
  const [garageName, setGarageName] = useState("");
  const [description, setDescription] = useState("");
  const [mileage, setMileage] = useState("");
  const [serviceDate, setServiceDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [partsReplaced, setPartsReplaced] = useState("");
  const [labourCost, setLabourCost] = useState("");
  const [partsCost, setPartsCost] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");

  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const [formError, setFormError] = useState("");

  // Assign / Transfer Ownership state
  const [showOwnershipModal, setShowOwnershipModal] = useState(false);
  const [ownershipMode, setOwnershipMode] = useState<"existing" | "new">(
    "existing"
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [ownershipStartDate, setOwnershipStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [newCustomer, setNewCustomer] = useState({
    name: "",
    phone: "",
    nic: "",
    email: "",
    address: "",
  });
  const [ownershipSaving, setOwnershipSaving] = useState(false);
  const [ownershipError, setOwnershipError] = useState("");
  const [ownershipMessage, setOwnershipMessage] = useState("");

  const totalCost = (Number(labourCost) || 0) + (Number(partsCost) || 0);

  const loadVehicle = useCallback(async () => {
    try {
      const response = await fetch(`/api/vehicles/${id}`);
      const result = await response.json();

      if (!response.ok) {
        setError(result.message || "Vehicle not found.");
        return;
      }

      setVehicle(result.data);
      setError("");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const response = await fetch(`/api/vehicles/${id}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setError(result.message || "Vehicle not found.");
          return;
        }

        setVehicle(result.data);
        setError("");
      } catch {
        if (active) setError("Unable to connect to the server.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  function openEditMode() {
    if (!vehicle) return;
    setEditForm({
      registrationNo: vehicle.registrationNo,
      make: vehicle.make || "",
      model: vehicle.model || "",
      year: vehicle.year ? String(vehicle.year) : "",
      chassisNumber: vehicle.chassisNumber || "",
    });
    setEditError("");
    setEditMessage("");
    setEditing(true);
  }

  async function handleSaveVehicleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditSaving(true);
    setEditError("");
    setEditMessage("");

    try {
      const response = await fetch(`/api/vehicles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          year: Number(editForm.year),
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        setEditError(result.message || "Unable to update vehicle.");
        return;
      }

      setEditing(false);
      setEditMessage("Vehicle details updated successfully.");
      await loadVehicle();
    } catch {
      setEditError("Unable to connect to the server.");
    } finally {
      setEditSaving(false);
    }
  }

  async function generateQrImage(vehicleId: string): Promise<string> {
    const passportUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/vehicles/${vehicleId}`
        : `/vehicles/${vehicleId}`;

    return QRCode.toDataURL(passportUrl, {
      width: 280,
      margin: 2,
      color: {
        dark: "#0B1018",
        light: "#FFFFFF",
      },
    });
  }

  async function handleToggleQr() {
    if (!vehicle) return;
    if (!showQr && !qrDataUrl) {
      const url = await generateQrImage(vehicle.id);
      setQrDataUrl(url);
    }
    setShowQr((prev) => !prev);
  }

  async function handleDownloadPdf() {
    if (!vehicle) return;
    setPdfGenerating(true);

    try {
      const qr = qrDataUrl || (await generateQrImage(vehicle.id));
      if (!qrDataUrl) setQrDataUrl(qr);

      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 44;
      let y = 48;

      // Header band
      doc.setFillColor(11, 16, 24);
      doc.rect(0, 0, pageWidth, 110, "F");

      doc.setTextColor(80, 227, 232);
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text("DIGITAL VEHICLE PASSPORT", margin, 38);

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(22);
      doc.text(vehicle.registrationNo, margin, 66);

      doc.setTextColor(203, 213, 225);
      doc.setFontSize(11);
      doc.setFont("helvetica", "normal");
      doc.text(
        `${[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Vehicle"} (${vehicle.year || "N/A"})`,
        margin,
        88
      );

      // QR Code on header right
      doc.addImage(qr, "PNG", pageWidth - margin - 76, 17, 76, 76);

      y = 136;

      // Vehicle Metadata Section
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text("Vehicle Information", margin, y);
      y += 18;

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      const metaRows = [
        ["Vehicle ID", vehicle.id],
        ["Registration No", vehicle.registrationNo],
        ["Make / Model", `${vehicle.make || "N/A"} ${vehicle.model || ""}`.trim()],
        ["Manufacturing Year", String(vehicle.year || "N/A")],
        ["Chassis Number", vehicle.chassisNumber || "Not added yet"],
      ];

      for (const [label, value] of metaRows) {
        doc.setFont("helvetica", "bold");
        doc.text(`${label}:`, margin, y);
        doc.setFont("helvetica", "normal");
        doc.text(value, margin + 130, y);
        y += 16;
      }

      y += 14;

      // Ownership History
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text("Ownership History", margin, y);
      y += 18;

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      const ownerships = vehicle.ownerships ?? [];
      if (ownerships.length === 0) {
        doc.text("No ownership records added yet.", margin, y);
        y += 18;
      } else {
        for (const owner of ownerships) {
          if (y > pageHeight - 80) {
            doc.addPage();
            y = 48;
          }
          const period = owner.endDate
            ? `${new Date(owner.startDate).toLocaleDateString()} - ${new Date(owner.endDate).toLocaleDateString()}`
            : `${new Date(owner.startDate).toLocaleDateString()} - ${owner.isCurrent ? "Current Owner" : "N/A"}`;
          doc.text(`• ${owner.user.name} (${period})`, margin, y);
          y += 16;
        }
      }

      y += 14;

      // Service History
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text("Service History", margin, y);
      y += 18;

      const records = vehicle.serviceRecords ?? [];
      doc.setFontSize(10);
      if (records.length === 0) {
        doc.setFont("helvetica", "normal");
        doc.text("No service records recorded yet.", margin, y);
      } else {
        for (const record of records) {
          if (y > pageHeight - 110) {
            doc.addPage();
            y = 48;
          }

          const labour = Number(record.labourCost ?? 0);
          const parts = Number(record.partsCost ?? 0);
          const total = labour + parts;

          doc.setFont("helvetica", "bold");
          const descLines = doc.splitTextToSize(
            `${new Date(record.serviceDate).toLocaleDateString()} — ${record.description}`,
            pageWidth - margin * 2
          );
          doc.text(descLines, margin, y);
          y += descLines.length * 14;

          doc.setFont("helvetica", "normal");
          doc.text(
            `Garage: ${record.garageName} | Mileage: ${record.mileage ?? "N/A"} km | Status: ${record.status}`,
            margin + 10,
            y
          );
          y += 14;

          if (record.partsReplaced) {
            const partsLines = doc.splitTextToSize(
              `Parts Replaced: ${record.partsReplaced}`,
              pageWidth - margin * 2 - 10
            );
            doc.text(partsLines, margin + 10, y);
            y += partsLines.length * 14;
          }

          doc.text(
            `Labour: Rs. ${labour.toFixed(2)} | Parts: Rs. ${parts.toFixed(2)} | Total: Rs. ${total.toFixed(2)}${record.invoiceNumber ? ` | Invoice: ${record.invoiceNumber}` : ""}`,
            margin + 10,
            y
          );
          y += 22;
        }
      }

      doc.save(`${vehicle.registrationNo}-vehicle-passport.pdf`);
    } finally {
      setPdfGenerating(false);
    }
  }

  async function handleAddService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setFormMessage("");
    setFormError("");

    try {
      const response = await fetch(`/api/vehicles/${id}/services`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          garageName,
          description,
          mileage,
          serviceDate,
          partsReplaced,
          labourCost,
          partsCost,
          invoiceNumber,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setFormError(result.message || "Unable to save service record.");
        return;
      }

      setFormMessage("Service record saved successfully!");

      setGarageName("");
      setDescription("");
      setMileage("");
      setPartsReplaced("");
      setLabourCost("");
      setPartsCost("");
      setInvoiceNumber("");
      setServiceDate(new Date().toISOString().slice(0, 10));

      await loadVehicle();
    } catch {
      setFormError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  async function fetchCustomersForOwnership(searchText: string) {
    setCustomersLoading(true);
    try {
      const params = new URLSearchParams({ limit: "25" });
      if (searchText.trim()) {
        params.set("q", searchText.trim());
      }
      const response = await fetch(`/api/customers?${params.toString()}`);
      const result = await response.json();
      if (response.ok) {
        setCustomerOptions(result.data ?? []);
      }
    } catch {
      // ignore transient search error; user can retry
    } finally {
      setCustomersLoading(false);
    }
  }

  function openOwnershipModal() {
    setOwnershipMode("existing");
    setCustomerSearch("");
    setSelectedUserId("");
    setOwnershipStartDate(new Date().toISOString().slice(0, 10));
    setNewCustomer({ name: "", phone: "", nic: "", email: "", address: "" });
    setOwnershipError("");
    setShowOwnershipModal(true);
    void fetchCustomersForOwnership("");
  }

  async function handleOwnershipSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOwnershipSaving(true);
    setOwnershipError("");
    setOwnershipMessage("");

    try {
      const payload =
        ownershipMode === "existing"
          ? {
              mode: "existing",
              userId: selectedUserId,
              startDate: ownershipStartDate,
            }
          : {
              mode: "new",
              customer: newCustomer,
              startDate: ownershipStartDate,
            };

      const response = await fetch(`/api/vehicles/${id}/ownerships`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();

      if (!response.ok) {
        setOwnershipError(
          result.message || "Unable to update vehicle ownership."
        );
        return;
      }

      setShowOwnershipModal(false);
      setOwnershipMessage(result.message || "Ownership updated successfully.");
      await loadVehicle();
    } catch {
      setOwnershipError("Unable to connect to the server.");
    } finally {
      setOwnershipSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]";

  const labelClass = "mb-2 block text-sm text-slate-300";

  return (
    <AppShell
      activeNav="vehicles"
      breadcrumb="VEHICLE PASSPORT / VEHICLE PROFILE"
      title={vehicle ? `${vehicle.registrationNo} Passport` : "Vehicle Profile"}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-300 hover:border-[#50E3E8] hover:text-white"
            >
              ← Back to Dashboard
            </button>
            <Link
              href="/vehicles"
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-300 hover:border-[#50E3E8] hover:text-white"
            >
              All Vehicles
            </Link>
          </div>
        </div>

        {loading ? (
          <p className="py-20 text-center text-slate-400">
            Loading vehicle profile...
          </p>
        ) : error ? (
          <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-5 text-red-300">
            {error}
          </p>
        ) : vehicle ? (
          <div className="space-y-6">
            {/* VEHICLE OVERVIEW */}
            <section className="rounded-2xl border border-[#50E3E8]/20 bg-[#151E2B] p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#50E3E8]">
                    DIGITAL VEHICLE PASSPORT
                  </p>

                  <h2 className="mt-3 text-4xl font-bold">
                    {vehicle.registrationNo}
                  </h2>

                  <p className="mt-2 text-lg text-slate-300">
                    {vehicle.make} {vehicle.model}
                  </p>

                  <p className="mt-2 text-[#50E3E8]">
                    Manufacturing Year: {vehicle.year || "N/A"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={openEditMode}
                    className="rounded-xl border border-white/15 bg-[#0B1018] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-[#50E3E8]"
                  >
                    Edit Vehicle
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleQr()}
                    className="rounded-xl border border-[#8295FF]/40 bg-[#8295FF]/10 px-4 py-2.5 text-sm font-semibold text-[#A8B3FF] transition hover:bg-[#8295FF]/20"
                  >
                    {showQr ? "Hide QR Passport" : "QR Passport"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    disabled={pdfGenerating}
                    className="rounded-xl bg-[#50E3E8] px-4 py-2.5 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
                  >
                    {pdfGenerating ? "Generating PDF..." : "Download PDF"}
                  </button>
                </div>
              </div>

              {editMessage && (
                <p className="mt-4 rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
                  {editMessage}
                </p>
              )}

              {/* QR PASSPORT CARD */}
              {showQr && qrDataUrl && (
                <div className="mt-6 flex flex-col items-center gap-4 rounded-xl border border-[#8295FF]/30 bg-[#0B1018] p-6 sm:flex-row">
                  <div className="rounded-xl bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`QR Passport for ${vehicle.registrationNo}`}
                      className="h-40 w-40"
                    />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <p className="text-xs font-semibold text-[#50E3E8]">
                      SCANNABLE VEHICLE PASSPORT QR
                    </p>
                    <h4 className="mt-1 text-lg font-bold">
                      {vehicle.registrationNo} · {vehicle.make} {vehicle.model}
                    </h4>
                    <p className="mt-1 text-xs text-slate-400">
                      Scan to open this vehicle&apos;s digital passport and
                      verified service history.
                    </p>
                    <a
                      href={qrDataUrl}
                      download={`${vehicle.registrationNo}-passport-qr.png`}
                      className="mt-4 inline-block rounded-xl border border-[#50E3E8]/40 px-4 py-2 text-xs font-bold text-[#50E3E8] hover:bg-[#50E3E8]/10"
                    >
                      Download QR Image (.png)
                    </a>
                  </div>
                </div>
              )}
            </section>

            {/* EDIT VEHICLE FORM */}
            {editing && (
              <section className="rounded-2xl border border-[#8295FF]/40 bg-[#151E2B] p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#8295FF]">
                      EDIT VEHICLE DETAILS
                    </p>
                    <h3 className="mt-1 text-xl font-bold">
                      Update {vehicle.registrationNo}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="text-sm text-slate-400 hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                <form
                  onSubmit={handleSaveVehicleEdit}
                  className="mt-5 space-y-4"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Registration Number *</label>
                      <input
                        required
                        value={editForm.registrationNo}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            registrationNo: e.target.value,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Manufacturing Year *</label>
                      <input
                        required
                        type="number"
                        min={1886}
                        max={new Date().getFullYear() + 1}
                        value={editForm.year}
                        onChange={(e) =>
                          setEditForm({ ...editForm, year: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Make *</label>
                      <input
                        required
                        value={editForm.make}
                        onChange={(e) =>
                          setEditForm({ ...editForm, make: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Model *</label>
                      <input
                        required
                        value={editForm.model}
                        onChange={(e) =>
                          setEditForm({ ...editForm, model: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Chassis Number</label>
                    <input
                      value={editForm.chassisNumber}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          chassisNumber: e.target.value,
                        })
                      }
                      placeholder="Optional"
                      className={inputClass}
                    />
                  </div>

                  {editError && (
                    <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                      {editError}
                    </p>
                  )}

                  <div className="flex gap-3">
                    <button
                      type="submit"
                      disabled={editSaving}
                      className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                    >
                      {editSaving ? "Saving..." : "Save Changes →"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-xl border border-white/15 px-5 py-3 text-sm text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* VEHICLE INFORMATION */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <h3 className="text-lg font-bold">Vehicle Information</h3>

              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">VEHICLE ID</p>
                  <p className="mt-1 break-all">{vehicle.id}</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">REGISTRATION NUMBER</p>
                  <p className="mt-1">{vehicle.registrationNo}</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">MAKE</p>
                  <p className="mt-1">{vehicle.make || "Not available"}</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">MODEL</p>
                  <p className="mt-1">{vehicle.model || "Not available"}</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">YEAR</p>
                  <p className="mt-1">{vehicle.year || "Not available"}</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">CHASSIS NUMBER</p>
                  <p className="mt-1">
                    {vehicle.chassisNumber || "Not added yet"}
                  </p>
                </div>
              </div>
            </section>

            {/* ADD SERVICE RECORD */}
            <section
              id="add-service"
              className="rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6"
            >
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                  GARAGE WORKSPACE
                </p>
                <h3 className="mt-2 text-xl font-bold">Add Service Record</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Add a service entry to this vehicle&apos;s history.
                </p>
              </div>

              <form onSubmit={handleAddService} className="space-y-4">
                <div>
                  <label className={labelClass}>Garage Name *</label>
                  <input
                    required
                    value={garageName}
                    onChange={(e) => setGarageName(e.target.value)}
                    placeholder="Enter garage name"
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Service Date *</label>
                    <input
                      required
                      type="date"
                      value={serviceDate}
                      onChange={(e) => setServiceDate(e.target.value)}
                      max={new Date().toISOString().slice(0, 10)}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Mileage (km)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={mileage}
                      onChange={(e) => setMileage(e.target.value)}
                      placeholder="e.g. 85000"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Service Description *</label>
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the service performed..."
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Parts Replaced</label>
                  <textarea
                    rows={3}
                    value={partsReplaced}
                    onChange={(e) => setPartsReplaced(e.target.value)}
                    placeholder="e.g. Engine oil, Oil filter, Air filter"
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Labour Cost (Rs.)</label>
                    <input
                      type="number"
                      min="0"
                      max="9999999999.99"
                      step="0.01"
                      value={labourCost}
                      onChange={(e) => setLabourCost(e.target.value)}
                      placeholder="0.00"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Parts Cost (Rs.)</label>
                    <input
                      type="number"
                      min="0"
                      max="9999999999.99"
                      step="0.01"
                      value={partsCost}
                      onChange={(e) => setPartsCost(e.target.value)}
                      placeholder="0.00"
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* AUTOMATIC TOTAL */}
                <div className="rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-5">
                  <p className="text-sm text-slate-400">TOTAL SERVICE COST</p>
                  <p className="mt-2 text-3xl font-bold text-[#50E3E8]">
                    Rs.{" "}
                    {totalCost.toLocaleString("en-LK", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Labour Cost + Parts Cost
                  </p>
                </div>

                <div>
                  <label className={labelClass}>Invoice Number</label>
                  <input
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="e.g. INV-2026-001"
                    className={inputClass}
                  />
                </div>

                {formMessage && (
                  <p className="rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
                    {formMessage}
                  </p>
                )}

                {formError && (
                  <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-[#50E3E8] px-5 py-3 font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
                >
                  {saving ? "Saving Service Record..." : "Save Service Record →"}
                </button>
              </form>
            </section>

            {/* SERVICE HISTORY */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <h3 className="text-lg font-bold">Service History</h3>

              {(vehicle.serviceRecords ?? []).length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#0B1018] p-5 text-sm text-slate-400">
                  No service records have been added yet.
                </p>
              ) : (
                (vehicle.serviceRecords ?? []).map(
                  (record: ServiceRecordItem) => {
                    const labour = Number(record.labourCost ?? 0);
                    const parts = Number(record.partsCost ?? 0);
                    const total = labour + parts;

                    return (
                      <div
                        key={record.id}
                        className="mt-4 rounded-xl border border-white/10 bg-[#0B1018] p-5"
                      >
                        <p className="font-semibold">{record.description}</p>

                        <p className="mt-2 text-sm text-slate-400">
                          Garage: {record.garageName}
                        </p>

                        <p className="mt-1 text-sm text-slate-400">
                          Mileage: {record.mileage ?? "Not recorded"} km
                        </p>

                        <p className="mt-1 text-sm text-slate-400">
                          Date:{" "}
                          {new Date(record.serviceDate).toLocaleDateString()}
                        </p>

                        {record.partsReplaced && (
                          <p className="mt-3 text-sm text-slate-300">
                            Parts Replaced: {record.partsReplaced}
                          </p>
                        )}

                        <div className="mt-3 grid gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
                          <p className="text-sm text-slate-400">
                            Labour: Rs.{" "}
                            {labour.toLocaleString("en-LK", {
                              minimumFractionDigits: 2,
                            })}
                          </p>
                          <p className="text-sm text-slate-400">
                            Parts: Rs.{" "}
                            {parts.toLocaleString("en-LK", {
                              minimumFractionDigits: 2,
                            })}
                          </p>
                        </div>

                        <p className="mt-3 font-semibold text-[#50E3E8]">
                          Total: Rs.{" "}
                          {total.toLocaleString("en-LK", {
                            minimumFractionDigits: 2,
                          })}
                        </p>

                        {record.invoiceNumber && (
                          <p className="mt-2 text-sm text-slate-400">
                            Invoice: {record.invoiceNumber}
                          </p>
                        )}

                        <p className="mt-3 text-xs text-[#50E3E8]">
                          {record.status}
                        </p>
                      </div>
                    );
                  }
                )
              )}
            </section>

            {/* OWNERSHIP HISTORY & CURRENT OWNER */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              {(() => {
                const ownerships = vehicle.ownerships ?? [];
                const currentOwner = ownerships.find((o) => o.isCurrent);
                const previousOwners = ownerships.filter((o) => !o.isCurrent);

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold">
                          {si
                            ? "හිමිකරු සහ හිමිකාරිත්ව ඉතිහාසය"
                            : "Ownership History"}
                        </h3>
                        <p className="mt-1 text-xs text-slate-400">
                          {currentOwner
                            ? "Previous ownership history is preserved automatically when transferring."
                            : "Assign a registered customer or create a new customer as current owner."}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={openOwnershipModal}
                        className="rounded-xl border border-[#50E3E8]/40 bg-[#50E3E8]/10 px-4 py-2.5 text-sm font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/20"
                      >
                        {currentOwner
                          ? si
                            ? "හිමිකාරිත්වය පවරන්න"
                            : "Transfer Ownership"
                          : si
                            ? "හිමිකරු එක් කරන්න"
                            : "+ Assign Owner"}
                      </button>
                    </div>

                    {ownershipMessage && (
                      <p className="mt-4 rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
                        {ownershipMessage}
                      </p>
                    )}

                    {/* CURRENT OWNER CARD */}
                    <div className="mt-5">
                      <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                        CURRENT OWNER
                      </p>
                      {currentOwner ? (
                        <div className="mt-2 rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <Link
                                href={`/customers/${currentOwner.user.id}`}
                                className="text-base font-bold text-white hover:text-[#50E3E8]"
                              >
                                {currentOwner.user.name} →
                              </Link>
                              <div className="mt-2 space-y-1 text-xs text-slate-400">
                                <p>
                                  Phone:{" "}
                                  {currentOwner.user.phone || "Not provided"}
                                </p>
                                <p>
                                  NIC: {currentOwner.user.nic || "Not provided"}
                                </p>
                                <p>
                                  Email:{" "}
                                  {currentOwner.user.email || "Not provided"}
                                </p>
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="rounded-full bg-[#50E3E8]/10 px-3 py-1 text-xs font-semibold text-[#50E3E8]">
                                Current Owner
                              </span>
                              <p className="mt-2 text-xs text-slate-400">
                                Since:{" "}
                                {new Date(
                                  currentOwner.startDate
                                ).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400">
                          No current owner assigned yet.
                        </p>
                      )}
                    </div>

                    {/* PREVIOUS OWNERS */}
                    {previousOwners.length > 0 && (
                      <div className="mt-5">
                        <p className="text-xs font-semibold tracking-wider text-slate-400">
                          PREVIOUS OWNERS ({previousOwners.length})
                        </p>
                        <div className="mt-2 space-y-3">
                          {previousOwners.map((owner: OwnershipItem) => (
                            <div
                              key={owner.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4"
                            >
                              <div>
                                <Link
                                  href={`/customers/${owner.user.id}`}
                                  className="font-semibold text-slate-200 hover:text-[#50E3E8]"
                                >
                                  {owner.user.name}
                                </Link>
                                <p className="mt-1 text-xs text-slate-400">
                                  From:{" "}
                                  {new Date(
                                    owner.startDate
                                  ).toLocaleDateString()}
                                  {owner.endDate
                                    ? ` · To: ${new Date(owner.endDate).toLocaleDateString()}`
                                    : ""}
                                </p>
                              </div>
                              <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-400">
                                Previous Owner
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </section>

            {/* INVOICE HISTORY */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold">
                  {si ? "ඉන්වොයිස් ඉතිහාසය" : "Invoice History"} (
                  {(vehicle.invoices ?? []).length})
                </h3>
                <Link
                  href={`/job-cards/new?vehicleId=${vehicle.id}`}
                  className="text-xs font-semibold text-[#50E3E8] hover:underline"
                >
                  + New Job Card
                </Link>
              </div>

              {(vehicle.invoices ?? []).length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400">
                  No invoices generated for this vehicle yet.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {(vehicle.invoices ?? []).map((inv) => (
                    <Link
                      key={inv.id}
                      href={`/invoices/${inv.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 transition hover:border-[#50E3E8]/50"
                    >
                      <div>
                        <p className="font-mono text-sm font-bold text-[#50E3E8]">
                          {inv.invoiceNumber} ·{" "}
                          <span className="font-sans text-white">
                            {inv.customer.name}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          Issued:{" "}
                          {new Date(inv.issueDate).toLocaleDateString()} ·
                          Total: {formatCurrencyLkr(inv.grandTotal)} · Balance:{" "}
                          {formatCurrencyLkr(inv.balanceDue)}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${invoiceStatusBadgeClass(
                            inv.status
                          )}`}
                        >
                          {inv.status}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${paymentStatusBadgeClass(
                            inv.paymentStatus
                          )}`}
                        >
                          {inv.paymentStatus}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}

        {/* ASSIGN / TRANSFER OWNERSHIP MODAL */}
        {showOwnershipModal && vehicle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#50E3E8]">
                  {(vehicle.ownerships ?? []).some((o) => o.isCurrent)
                    ? "TRANSFER VEHICLE OWNERSHIP"
                    : "ASSIGN VEHICLE OWNER"}
                </p>
                <button
                  type="button"
                  onClick={() => setShowOwnershipModal(false)}
                  className="text-sm text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <h3 className="mt-2 text-xl font-bold">
                {vehicle.registrationNo} · {vehicle.make} {vehicle.model}
              </h3>
              {(vehicle.ownerships ?? []).some((o) => o.isCurrent) && (
                <p className="mt-1 text-xs text-slate-400">
                  The current active owner&apos;s record will be preserved with
                  an end date matching the new start date.
                </p>
              )}

              {/* MODE TABS */}
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#0B1018] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setOwnershipMode("existing");
                    setOwnershipError("");
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    ownershipMode === "existing"
                      ? "bg-[#50E3E8] text-[#0B1018]"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Existing Customer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOwnershipMode("new");
                    setOwnershipError("");
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    ownershipMode === "new"
                      ? "bg-[#50E3E8] text-[#0B1018]"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  + New Customer
                </button>
              </div>

              <form onSubmit={handleOwnershipSubmit} className="mt-4 space-y-4">
                <div>
                  <label className={labelClass}>
                    Ownership Start / Transfer Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={ownershipStartDate}
                    onChange={(e) => setOwnershipStartDate(e.target.value)}
                    max={new Date().toISOString().slice(0, 10)}
                    className={inputClass}
                  />
                </div>

                {ownershipMode === "existing" ? (
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>
                        Search Customer (Name, Phone, NIC)
                      </label>
                      <input
                        value={customerSearch}
                        onChange={(e) => {
                          setCustomerSearch(e.target.value);
                          void fetchCustomersForOwnership(e.target.value);
                        }}
                        placeholder="Type to filter customers..."
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>Select Customer *</label>
                      {customersLoading ? (
                        <p className="text-xs text-slate-400">
                          Loading customers...
                        </p>
                      ) : customerOptions.length === 0 ? (
                        <p className="rounded-xl bg-[#0B1018] p-3 text-xs text-slate-400">
                          No matching customers found. Switch to &quot;+ New
                          Customer&quot; above to add one.
                        </p>
                      ) : (
                        <select
                          required
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">-- Choose a customer --</option>
                          {customerOptions.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.phone ? ` · ${c.phone}` : ""}
                              {c.nic ? ` · ${c.nic}` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <input
                      required
                      value={newCustomer.name}
                      onChange={(e) =>
                        setNewCustomer({ ...newCustomer, name: e.target.value })
                      }
                      placeholder="Customer Full Name *"
                      className={inputClass}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        value={newCustomer.phone}
                        onChange={(e) =>
                          setNewCustomer({
                            ...newCustomer,
                            phone: e.target.value,
                          })
                        }
                        placeholder="Phone Number"
                        className={inputClass}
                      />
                      <input
                        value={newCustomer.nic}
                        onChange={(e) =>
                          setNewCustomer({
                            ...newCustomer,
                            nic: e.target.value,
                          })
                        }
                        placeholder="NIC Number"
                        className={inputClass}
                      />
                    </div>
                    <input
                      type="email"
                      value={newCustomer.email}
                      onChange={(e) =>
                        setNewCustomer({
                          ...newCustomer,
                          email: e.target.value,
                        })
                      }
                      placeholder="Email Address (Optional)"
                      className={inputClass}
                    />
                    <textarea
                      rows={2}
                      value={newCustomer.address}
                      onChange={(e) =>
                        setNewCustomer({
                          ...newCustomer,
                          address: e.target.value,
                        })
                      }
                      placeholder="Address (Optional)"
                      className={inputClass}
                    />
                  </div>
                )}

                {ownershipError && (
                  <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                    {ownershipError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={ownershipSaving}
                    className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                  >
                    {ownershipSaving
                      ? "Saving..."
                      : (vehicle.ownerships ?? []).some((o) => o.isCurrent)
                        ? "Confirm Ownership Transfer →"
                        : "Assign Owner →"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOwnershipModal(false)}
                    className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
