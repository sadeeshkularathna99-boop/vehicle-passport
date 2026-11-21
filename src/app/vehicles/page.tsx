"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";

interface VehicleListItem {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
  chassisNumber: string | null;
  createdAt: string;
  _count: {
    serviceRecords: number;
    ownerships: number;
  };
  serviceRecords: Array<{
    id: string;
    serviceDate: string;
    mileage: number | null;
    description: string;
    garageName: string;
    status: string;
  }>;
}

interface PaginationInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function VehiclesDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [vehicles, setVehicles] = useState<VehicleListItem[]>([]);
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

  const [showRegisterModal, setShowRegisterModal] = useState(
    searchParams.get("register") === "1"
  );
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState("");
  const [form, setForm] = useState({
    registrationNo: "",
    make: "",
    model: "",
    year: "",
    chassisNumber: "",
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

        const response = await fetch(`/api/vehicles?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load vehicles.");
          setVehicles([]);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setVehicles(result.data ?? []);
        if (result.pagination) {
          setPagination(result.pagination);
        }
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setVehicles([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, query]);

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegisterLoading(true);
    setRegisterError("");

    try {
      const response = await fetch("/api/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          year: Number(form.year),
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        setRegisterError(result.message || "Unable to register vehicle.");
        return;
      }

      setShowRegisterModal(false);
      setForm({
        registrationNo: "",
        make: "",
        model: "",
        year: "",
        chassisNumber: "",
      });
      router.push(`/vehicles/${result.data.id}`);
    } catch {
      setRegisterError("Unable to connect to the server.");
    } finally {
      setRegisterLoading(false);
    }
  }

  return (
    <AppShell
      activeNav="vehicles"
      breadcrumb="VEHICLE PASSPORT / VEHICLES"
      title={si ? "වාහන නාමාවලිය" : "Vehicles Directory"}
    >
      {/* HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            VEHICLE REGISTRY
          </p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">
            {si ? "ලියාපදිංචි වාහන" : "Registered Vehicles"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pagination.total} {pagination.total === 1 ? "vehicle" : "vehicles"}{" "}
            in PostgreSQL registry
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRegisterError("");
            setShowRegisterModal(true);
          }}
          className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
        >
          + {si ? "නව වාහනයක් ලියාපදිංචි කරන්න" : "Register Vehicle"}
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
                ? "ලියාපදිංචි අංකය, Make, Model හෝ Chassis අංකයෙන් සොයන්න..."
                : "Filter by registration no, make, model, or chassis number..."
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
              : "Unable to Load Vehicles"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {/* VEHICLE LIST */}
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading vehicles from PostgreSQL...
        </div>
      ) : !error && vehicles.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center">
          <p className="text-lg font-semibold text-white">No vehicles found</p>
          <p className="mt-2 text-sm text-slate-400">
            {query
              ? "Try a different search term or register a new vehicle."
              : "Register your first vehicle to start tracking service passports."}
          </p>
          <button
            type="button"
            onClick={() => setShowRegisterModal(true)}
            className="mt-5 rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018]"
          >
            + Register Vehicle
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((vehicle) => {
            const latest = vehicle.serviceRecords[0];
            return (
              <Link
                key={vehicle.id}
                href={`/vehicles/${vehicle.id}`}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-lg border border-[#50E3E8]/30 bg-[#50E3E8]/10 px-3 py-1 text-sm font-bold text-[#50E3E8]">
                      {vehicle.registrationNo}
                    </span>
                    <span className="text-xs text-slate-400">
                      {vehicle.year || "N/A"}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-bold text-white">
                    {[vehicle.make, vehicle.model].filter(Boolean).join(" ") ||
                      "Vehicle"}
                  </h3>

                  <p className="mt-1 text-xs text-slate-400">
                    Chassis: {vehicle.chassisNumber || "Not added"}
                  </p>
                </div>

                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {vehicle._count.serviceRecords}{" "}
                      {vehicle._count.serviceRecords === 1
                        ? "service record"
                        : "service records"}
                    </span>
                    <span className="font-semibold text-[#50E3E8]">
                      Open Passport →
                    </span>
                  </div>
                  {latest && (
                    <p className="mt-2 truncate text-xs text-slate-500">
                      Last: {latest.description} (
                      {new Date(latest.serviceDate).toLocaleDateString()})
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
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

      {/* REGISTER VEHICLE MODAL */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#8295FF]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#8295FF]">
                NEW VEHICLE REGISTRATION
              </p>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <h3 className="mt-2 text-xl font-bold">Register New Vehicle</h3>

            <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3">
              <input
                required
                value={form.registrationNo}
                onChange={(e) =>
                  setForm({ ...form, registrationNo: e.target.value })
                }
                placeholder="Registration Number (e.g. KD-9213) *"
                className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  value={form.make}
                  onChange={(e) => setForm({ ...form, make: e.target.value })}
                  placeholder="Make (e.g. Toyota) *"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  required
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  placeholder="Model (e.g. Aqua) *"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  type="number"
                  min={1886}
                  max={new Date().getFullYear() + 1}
                  value={form.year}
                  onChange={(e) => setForm({ ...form, year: e.target.value })}
                  placeholder="Manufacturing Year *"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
                <input
                  value={form.chassisNumber}
                  onChange={(e) =>
                    setForm({ ...form, chassisNumber: e.target.value })
                  }
                  placeholder="Chassis Number (Optional)"
                  className="w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              {registerError && (
                <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                  {registerError}
                </p>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={registerLoading}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {registerLoading ? "Saving..." : "Register Vehicle →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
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

export default function VehiclesPage() {
  return (
    <Suspense
      fallback={
        <AppShell activeNav="vehicles" breadcrumb="VEHICLE PASSPORT / VEHICLES">
          <p className="py-20 text-center text-slate-400">
            Loading vehicles directory...
          </p>
        </AppShell>
      }
    >
      <VehiclesDirectoryContent />
    </Suspense>
  );
}
