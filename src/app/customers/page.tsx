"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";

interface CustomerVehicleSummary {
  id: string;
  startDate: string;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
  };
}

interface CustomerListItem {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  nic: string | null;
  address: string | null;
  createdAt: string;
  _count: {
    vehicles: number;
  };
  vehicles: CustomerVehicleSummary[];
}

interface PaginationInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function CustomersDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
  });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dbNotConfigured, setDbNotConfigured] = useState(false);

  const [showAddModal, setShowAddModal] = useState(
    searchParams.get("add") === "1"
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [form, setForm] = useState({
    name: "",
    phone: "",
    nic: "",
    email: "",
    address: "",
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "12",
        });
        if (query.trim()) {
          params.set("q", query.trim());
        }

        const response = await fetch(`/api/customers?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load customers.");
          setCustomers([]);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setCustomers(result.data ?? []);
        if (result.pagination) {
          setPagination(result.pagination);
        }
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setCustomers([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, query]);

  async function handleAddCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const result = await response.json();

      if (!response.ok) {
        setSaveError(result.message || "Unable to create customer.");
        return;
      }

      setShowAddModal(false);
      setForm({
        name: "",
        phone: "",
        nic: "",
        email: "",
        address: "",
      });
      router.push(`/customers/${result.data.id}`);
    } catch {
      setSaveError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      activeNav="customers"
      breadcrumb="VEHICLE PASSPORT / CUSTOMERS"
      title={si ? "පාරිභෝගික නාමාවලිය" : "Customers Directory"}
    >
      {/* HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            CUSTOMER REGISTRY
          </p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">
            {si ? "ලියාපදිංචි පාරිභෝගිකයන්" : "Registered Customers"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pagination.total}{" "}
            {pagination.total === 1 ? "customer" : "customers"} in PostgreSQL
            registry
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSaveError("");
            setShowAddModal(true);
          }}
          className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
        >
          + {si ? "නව පාරිභෝගිකයෙක්" : "Add New Customer"}
        </button>
      </div>

      {/* SEARCH BAR */}
      <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={query}
            onChange={(e) => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder={
              si
                ? "නම, දුරකථන අංකය හෝ NIC අංකයෙන් සොයන්න..."
                : "Search by customer name, phone number, NIC, or email..."
            }
            className="flex-1 rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-[#50E3E8]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setQuery("");
              }}
              className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* ERROR / 503 STATE */}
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
              : "Unable to Load Customers"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {/* CUSTOMER GRID */}
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading customers from PostgreSQL...
        </div>
      ) : !error && customers.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center">
          <p className="text-lg font-semibold text-white">No customers found</p>
          <p className="mt-2 text-sm text-slate-400">
            {query
              ? "Try another name, phone number, or NIC."
              : "Add your first customer to link vehicles and ownership history."}
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-5 rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018]"
          >
            + Add New Customer
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {customers.map((customer) => (
            <Link
              key={customer.id}
              href={`/customers/${customer.id}`}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/50"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold text-white">
                    {customer.name}
                  </h3>
                  {customer.nic && (
                    <span className="rounded-lg border border-[#8295FF]/30 bg-[#8295FF]/10 px-2.5 py-1 text-xs font-semibold text-[#A8B3FF]">
                      {customer.nic}
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-400">
                  <p>Phone: {customer.phone || "Not added"}</p>
                  <p>Email: {customer.email || "Not added"}</p>
                  {customer.address && (
                    <p className="truncate">Address: {customer.address}</p>
                  )}
                </div>

                {customer.vehicles.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {customer.vehicles.map((item) => (
                      <span
                        key={item.id}
                        className="rounded-lg border border-[#50E3E8]/30 bg-[#50E3E8]/10 px-2.5 py-1 text-xs font-semibold text-[#50E3E8]"
                      >
                        {item.vehicle.registrationNo}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-400">
                <span>
                  {customer.vehicles.length} current · {customer._count.vehicles}{" "}
                  total{" "}
                  {customer._count.vehicles === 1 ? "vehicle" : "vehicles"}
                </span>
                <span className="font-semibold text-[#50E3E8]">
                  Open Profile →
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* PAGINATION */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#151E2B] px-5 py-4 text-sm">
          <span className="text-slate-400">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() =>
                setPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* ADD NEW CUSTOMER MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                NEW CUSTOMER REGISTRATION
              </p>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <h3 className="mt-2 text-xl font-bold">
              {si ? "නව පාරිභෝගිකයෙක් එක් කරන්න" : "Add New Customer"}
            </h3>

            <form onSubmit={handleAddCustomer} className="mt-5 space-y-3">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Full Name *"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Phone Number (e.g. +94 77 123 4567)"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  value={form.nic}
                  onChange={(e) => setForm({ ...form, nic: e.target.value })}
                  placeholder="NIC Number (Optional)"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Email Address (Optional)"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
              />

              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Address (Optional)"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
              />

              {saveError && (
                <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                  {saveError}
                </p>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Customer →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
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

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="customers"
          breadcrumb="VEHICLE PASSPORT / CUSTOMERS"
        >
          <p className="py-20 text-center text-slate-400">
            Loading customers directory...
          </p>
        </AppShell>
      }
    >
      <CustomersDirectoryContent />
    </Suspense>
  );
}
