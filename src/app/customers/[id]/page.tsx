"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import { formatCurrencyLkr } from "@/lib/jobCards";
import {
  invoiceStatusBadgeClass,
  paymentStatusBadgeClass,
} from "@/lib/invoices";

interface CustomerInvoiceSummary {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  grandTotal: string | number;
  paidAmount: string | number;
  balanceDue: string | number;
  status: string;
  paymentStatus: string;
  vehicle: {
    id: string;
    registrationNo: string;
  };
}

interface CustomerVehicleOwnership {
  id: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
    chassisNumber: string | null;
  };
}

interface CustomerDetail {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  nic: string | null;
  address: string | null;
  createdAt: string;
  vehicles: CustomerVehicleOwnership[];
  invoices?: CustomerInvoiceSummary[];
}

export default function CustomerProfilePage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editForm, setEditForm] = useState({
    name: "",
    phone: "",
    nic: "",
    email: "",
    address: "",
  });

  const loadCustomer = useCallback(async () => {
    try {
      const response = await fetch(`/api/customers/${id}`);
      const result = await response.json();

      if (!response.ok) {
        setError(result.message || "Customer not found.");
        return;
      }

      setCustomer(result.data);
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
        const response = await fetch(`/api/customers/${id}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setError(result.message || "Customer not found.");
          return;
        }

        setCustomer(result.data);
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
    if (!customer) return;
    setEditForm({
      name: customer.name,
      phone: customer.phone || "",
      nic: customer.nic || "",
      email: customer.email || "",
      address: customer.address || "",
    });
    setEditError("");
    setEditMessage("");
    setEditing(true);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setEditError("");
    setEditMessage("");

    try {
      const response = await fetch(`/api/customers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const result = await response.json();

      if (!response.ok) {
        setEditError(result.message || "Unable to update customer.");
        return;
      }

      setEditing(false);
      setEditMessage("Customer details updated successfully.");
      await loadCustomer();
    } catch {
      setEditError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]";
  const labelClass = "mb-2 block text-sm text-slate-300";

  const currentVehicles = (customer?.vehicles ?? []).filter((v) => v.isCurrent);
  const pastVehicles = (customer?.vehicles ?? []).filter((v) => !v.isCurrent);

  return (
    <AppShell
      activeNav="customers"
      breadcrumb="VEHICLE PASSPORT / CUSTOMER PROFILE"
      title={
        customer
          ? customer.name
          : si
            ? "පාරිභෝගික පැතිකඩ"
            : "Customer Profile"
      }
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => router.push("/customers")}
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-300 hover:border-[#50E3E8] hover:text-white"
            >
              ← Back to Customers
            </button>
            <Link
              href="/vehicles"
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-300 hover:border-[#50E3E8] hover:text-white"
            >
              Vehicles Directory
            </Link>
          </div>
        </div>

        {loading ? (
          <p className="py-20 text-center text-slate-400">
            Loading customer profile...
          </p>
        ) : error ? (
          <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-5 text-red-300">
            {error}
          </p>
        ) : customer ? (
          <div className="space-y-6">
            {/* CUSTOMER OVERVIEW */}
            <section className="rounded-2xl border border-[#50E3E8]/20 bg-[#151E2B] p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#50E3E8]">
                    {si ? "පාරිභෝගික පැතිකඩ" : "CUSTOMER PROFILE"}
                  </p>
                  <h2 className="mt-3 text-3xl font-bold md:text-4xl">
                    {customer.name}
                  </h2>
                  <p className="mt-2 text-sm text-slate-400">
                    NIC: {customer.nic || "Not provided"} · Registered{" "}
                    {new Date(customer.createdAt).toLocaleDateString()}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openEditMode}
                  className="rounded-xl border border-white/15 bg-[#0B1018] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-[#50E3E8]"
                >
                  Edit Customer
                </button>
              </div>

              {editMessage && (
                <p className="mt-4 rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
                  {editMessage}
                </p>
              )}
            </section>

            {/* EDIT CUSTOMER FORM */}
            {editing && (
              <section className="rounded-2xl border border-[#8295FF]/40 bg-[#151E2B] p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#8295FF]">
                      EDIT CUSTOMER DETAILS
                    </p>
                    <h3 className="mt-1 text-xl font-bold">{customer.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="text-sm text-slate-400 hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
                  <div>
                    <label className={labelClass}>Full Name *</label>
                    <input
                      required
                      value={editForm.name}
                      onChange={(e) =>
                        setEditForm({ ...editForm, name: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Phone Number</label>
                      <input
                        value={editForm.phone}
                        onChange={(e) =>
                          setEditForm({ ...editForm, phone: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>NIC Number</label>
                      <input
                        value={editForm.nic}
                        onChange={(e) =>
                          setEditForm({ ...editForm, nic: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Email Address</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) =>
                        setEditForm({ ...editForm, email: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Address</label>
                    <textarea
                      rows={2}
                      value={editForm.address}
                      onChange={(e) =>
                        setEditForm({ ...editForm, address: e.target.value })
                      }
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
                      disabled={saving}
                      className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save Changes →"}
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

            {/* CONTACT INFORMATION */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <h3 className="text-lg font-bold">
                {si ? "සම්බන්ධතා තොරතුරු" : "Contact Information"}
              </h3>

              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">CUSTOMER ID</p>
                  <p className="mt-1 break-all text-sm">{customer.id}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">PHONE NUMBER</p>
                  <p className="mt-1">{customer.phone || "Not provided"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">NIC NUMBER</p>
                  <p className="mt-1">{customer.nic || "Not provided"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">EMAIL</p>
                  <p className="mt-1">{customer.email || "Not provided"}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-slate-500">ADDRESS</p>
                  <p className="mt-1">{customer.address || "Not provided"}</p>
                </div>
              </div>
            </section>

            {/* CURRENTLY OWNED VEHICLES */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <h3 className="text-lg font-bold">
                {si ? "දැනට හිමි වාහන" : "Current Owned Vehicles"} (
                {currentVehicles.length})
              </h3>

              {currentVehicles.length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400">
                  No vehicles currently assigned to this customer. You can
                  assign or transfer a vehicle from any Vehicle Profile page.
                </p>
              ) : (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {currentVehicles.map((item) => (
                    <Link
                      key={item.id}
                      href={`/vehicles/${item.vehicle.id}`}
                      className="rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-4 transition hover:border-[#50E3E8]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#50E3E8]">
                          {item.vehicle.registrationNo}
                        </span>
                        <span className="rounded-full bg-[#50E3E8]/10 px-2.5 py-0.5 text-xs text-[#50E3E8]">
                          Current Owner
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-white">
                        {[item.vehicle.make, item.vehicle.model]
                          .filter(Boolean)
                          .join(" ") || "Vehicle"}{" "}
                        {item.vehicle.year ? `(${item.vehicle.year})` : ""}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">
                        Owner since:{" "}
                        {new Date(item.startDate).toLocaleDateString()}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* PREVIOUS OWNED VEHICLES (HISTORY) */}
            {pastVehicles.length > 0 && (
              <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
                <h3 className="text-lg font-bold">
                  {si ? "පෙර හිමිකාරිත්ව ඉතිහාසය" : "Past Vehicle Ownerships"}{" "}
                  ({pastVehicles.length})
                </h3>

                <div className="mt-4 space-y-3">
                  {pastVehicles.map((item) => (
                    <Link
                      key={item.id}
                      href={`/vehicles/${item.vehicle.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 transition hover:border-white/30"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {item.vehicle.registrationNo} ·{" "}
                          {[item.vehicle.make, item.vehicle.model]
                            .filter(Boolean)
                            .join(" ")}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          From: {new Date(item.startDate).toLocaleDateString()}
                          {item.endDate
                            ? ` · To: ${new Date(item.endDate).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-400">
                        Previous Owner
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* INVOICE HISTORY */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold">
                  {si ? "ඉන්වොයිස් ඉතිහාසය" : "Invoice History"} (
                  {(customer.invoices ?? []).length})
                </h3>
                <Link
                  href="/invoices/new"
                  className="text-xs font-semibold text-[#50E3E8] hover:underline"
                >
                  + Generate Invoice
                </Link>
              </div>

              {(customer.invoices ?? []).length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400">
                  No invoices issued for this customer yet.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {(customer.invoices ?? []).map((inv) => (
                    <Link
                      key={inv.id}
                      href={`/invoices/${inv.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1018] p-4 transition hover:border-[#50E3E8]/50"
                    >
                      <div>
                        <p className="font-mono text-sm font-bold text-[#50E3E8]">
                          {inv.invoiceNumber} ·{" "}
                          <span className="font-sans text-white">
                            {inv.vehicle.registrationNo}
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
      </div>
    </AppShell>
  );
}
