
"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";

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
}

export default function VehicleProfile() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [vehicle, setVehicle] = useState<VehicleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  const totalCost =
    (Number(labourCost) || 0) + (Number(partsCost) || 0);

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

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none focus:border-[#50E3E8]";

  const labelClass = "mb-2 block text-sm text-slate-300";

  return (
    <main className="min-h-screen bg-[#0B1018] p-5 text-[#F1F5FA] md:p-10">
      <div className="mx-auto max-w-5xl">

        <header className="flex items-center justify-between border-b border-white/10 pb-6">
          <div>
            <h1 className="font-bold tracking-wider">VEHICLE</h1>
            <h1 className="font-bold tracking-wider text-[#50E3E8]">
              PASSPORT
            </h1>
          </div>

          <button
            onClick={() => router.push("/")}
            className="rounded-xl border border-white/15 px-4 py-2 text-sm"
          >
            ← Back to Dashboard
          </button>
        </header>

        {loading ? (
          <p className="py-20 text-center text-slate-400">
            Loading vehicle profile...
          </p>
        ) : error ? (
          <p className="mt-10 rounded-xl bg-red-400/10 p-5 text-red-300">
            {error}
          </p>
        ) : vehicle ? (
          <div className="mt-8 space-y-6">

            {/* VEHICLE OVERVIEW */}
            <section className="rounded-2xl border border-[#50E3E8]/20 bg-[#151E2B] p-8">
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
            </section>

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
            <section className="rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                  GARAGE WORKSPACE
                </p>
                <h3 className="mt-2 text-xl font-bold">
                  Add Service Record
                </h3>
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
                    Rs. {totalCost.toLocaleString("en-LK", {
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
                (vehicle.serviceRecords ?? []).map((record: ServiceRecordItem) => {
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
                        Date: {new Date(record.serviceDate).toLocaleDateString()}
                      </p>

                      {record.partsReplaced && (
                        <p className="mt-3 text-sm text-slate-300">
                          Parts Replaced: {record.partsReplaced}
                        </p>
                      )}

                      <div className="mt-3 grid gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
                        <p className="text-sm text-slate-400">
                          Labour: Rs. {labour.toLocaleString("en-LK", {
                            minimumFractionDigits: 2,
                          })}
                        </p>
                        <p className="text-sm text-slate-400">
                          Parts: Rs. {parts.toLocaleString("en-LK", {
                            minimumFractionDigits: 2,
                          })}
                        </p>
                      </div>

                      <p className="mt-3 font-semibold text-[#50E3E8]">
                        Total: Rs. {total.toLocaleString("en-LK", {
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
                })
              )}
            </section>

            {/* OWNERSHIP HISTORY */}
            <section className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <h3 className="text-lg font-bold">Ownership History</h3>

              {(vehicle.ownerships ?? []).length === 0 ? (
                <p className="mt-4 text-sm text-slate-400">
                  Owner information has not been added yet.
                </p>
              ) : (
                (vehicle.ownerships ?? []).map((owner: OwnershipItem) => (
                  <div
                    key={owner.id}
                    className="mt-4 rounded-xl bg-[#0B1018] p-4"
                  >
                    <p>{owner.user.name}</p>
                    <p className="mt-2 text-sm text-slate-400">
                      From: {new Date(owner.startDate).toLocaleDateString()}
                    </p>
                    <p className="text-sm text-slate-400">
                      {owner.endDate
                        ? `To: ${new Date(owner.endDate).toLocaleDateString()}`
                        : owner.isCurrent
                          ? "Current Owner"
                          : "Not available"}
                    </p>
                  </div>
                ))
              )}
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
