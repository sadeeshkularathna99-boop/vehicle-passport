
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface ServiceRecordSummary {
  id: string;
  garageName: string;
  serviceDate: string;
  mileage: number | null;
  description: string;
  status: string;
}

interface VehicleSearchResult {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
  chassisNumber: string | null;
  serviceRecords?: ServiceRecordSummary[];
}

export default function Home() {
  const router = useRouter();

  const [language, setLanguage] = useState<"EN" | "SI">("EN");
  const [search, setSearch] = useState("");
  const [searchResult, setSearchResult] = useState<VehicleSearchResult | null>(null);
  const [searchError, setSearchError] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);

  const [showRegister, setShowRegister] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerMessage, setRegisterMessage] = useState("");

  const [vehicleForm, setVehicleForm] = useState({
    registrationNo: "",
    make: "",
    model: "",
    year: "",
    chassisNumber: "",
  });

  const si = language === "SI";

  async function handleSearch() {
    const registrationNo = search.trim();

    if (!registrationNo) {
      setSearchError("Please enter a registration number.");
      setSearchResult(null);
      return;
    }

    setSearchLoading(true);
    setSearchError("");
    setSearchResult(null);
    setShowRegister(false);
    setRegisterMessage("");

    try {
      const response = await fetch(
        `/api/vehicles?registrationNo=${encodeURIComponent(registrationNo)}`
      );

      const result = await response.json();

      if (!response.ok) {
        if (response.status === 404) {
          setShowRegister(true);
          setVehicleForm({
            registrationNo: registrationNo.toUpperCase(),
            make: "",
            model: "",
            year: "",
            chassisNumber: "",
          });
        } else {
          setSearchError(result.message || "Vehicle search failed.");
        }
        return;
      }

      setSearchResult(result.data);
    } catch {
      setSearchError("Unable to connect to the server.");
    } finally {
      setSearchLoading(false);
    }
  }

  async function handleRegister() {
    setRegisterLoading(true);
    setRegisterMessage("");

    try {
      const response = await fetch("/api/vehicles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...vehicleForm,
          year: Number(vehicleForm.year),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setRegisterMessage(result.message || "Registration failed.");
        return;
      }

      setSearchResult({
        ...result.data,
        serviceRecords: [],
      });

      setSearch(result.data.registrationNo);
      setShowRegister(false);
      setSearchError("");
      setRegisterMessage("Vehicle registered successfully!");
    } catch {
      setRegisterMessage("Unable to connect to the server.");
    } finally {
      setRegisterLoading(false);
    }
  }

  const stats = [
    {
      label: si ? "මුළු වාහන" : "Total Vehicles",
      value: "248",
      icon: "🚘",
      change: "+12%",
    },
    {
      label: si ? "සේවා වාර්තා" : "Service Records",
      value: "1,420",
      icon: "⚙️",
      change: "+18%",
    },
    {
      label: si ? "පාරිභෝගිකයන්" : "Customers",
      value: "892",
      icon: "👥",
      change: "+24%",
    },
    {
      label: si ? "අද Job Cards" : "Today's Jobs",
      value: "12",
      icon: "📋",
      change: "4 Pending",
    },
  ];

  return (
    <main className="min-h-screen bg-[#0B1018] text-[#F1F5FA]">
      <div className="flex min-h-screen">

        {/* SIDEBAR */}
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#101722] p-6 md:flex md:flex-col">
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#50E3E8] text-xl font-black text-[#0B1018]">
              VP
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wider">VEHICLE</h1>
              <h1 className="text-sm font-bold tracking-wider text-[#50E3E8]">
                PASSPORT
              </h1>
            </div>
          </div>

          <p className="mb-4 text-xs font-semibold tracking-[0.2em] text-slate-500">
            WORKSPACE
          </p>

          <nav className="space-y-2">
            {[
              ["▦", si ? "සාරාංශය" : "Dashboard"],
              ["🚘", si ? "වාහන" : "Vehicles"],
              ["♙", si ? "පාරිභෝගිකයන්" : "Customers"],
              ["▤", "Job Cards"],
              ["◈", si ? "සේවා වාර්තා" : "Service Records"],
              ["▣", si ? "ඉන්වොයිස්" : "Invoices"],
              ["◷", si ? "සිහිකැඳවීම්" : "Reminders"],
              ["⌁", si ? "වාර්තා" : "Reports"],
            ].map(([icon, label], index) => (
              <button
                key={label}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition ${
                  index === 0
                    ? "border border-[#50E3E8]/20 bg-[#50E3E8]/10 text-[#50E3E8]"
                    : "text-slate-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                <span>{icon}</span>
                {label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-2xl border border-white/10 bg-[#151E2B] p-4">
            <p className="text-xs text-slate-400">GARAGE PLAN</p>
            <p className="mt-2 font-semibold">Free Workspace</p>
            <p className="mt-1 text-xs text-slate-500">
              Welcome to Vehicle Passport
            </p>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <section className="min-w-0 flex-1">

          {/* TOP BAR */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5 md:px-8">
            <div>
              <p className="text-xs text-slate-500">
                VEHICLE PASSPORT / WORKSPACE
              </p>
              <h2 className="mt-1 text-lg font-semibold">
                {si ? "ගරාජ් කළමනාකරණය" : "Garage Management"}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setLanguage(si ? "EN" : "SI")}
                className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:border-[#50E3E8]"
              >
                {language === "EN" ? "සිංහල" : "English"}
              </button>

              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#50E3E8]/30 bg-[#151E2B] text-[#50E3E8]">
                G
              </div>
            </div>
          </header>

          <div className="space-y-8 p-5 md:p-8">

            {/* WELCOME */}
            <div>
              <p className="text-sm text-[#50E3E8]">
                {si ? "ඔබේ ව්‍යාපාරයට සාදරයෙන් පිළිගනිමු" : "WELCOME TO YOUR WORKSPACE"}
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
                {si ? "ආයුබෝවන්!" : "Your Garage,"}{" "}
                <span className="text-[#50E3E8]">
                  {si ? "අද වැඩ පටන් ගමු." : "Elevated."}
                </span>
              </h1>
              <p className="mt-2 text-sm text-slate-400">
                {si
                  ? "ඔබේ ගරාජයේ සියලුම කටයුතු එකම තැනකින් කළමනාකරණය කරන්න."
                  : "Manage vehicles, customers and service operations in one place."}
              </p>
            </div>

            {/* STAT CARDS */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-2xl">{stat.icon}</span>
                    <span className="text-xs text-[#50E3E8]">{stat.change}</span>
                  </div>
                  <h3 className="mt-5 text-3xl font-bold">{stat.value}</h3>
                  <p className="mt-1 text-sm text-slate-400">{stat.label}</p>
                </div>
              ))}
            </div>

            {/* QUICK ACTIONS */}
            <div className="grid gap-6 lg:grid-cols-2">

              {/* FIND VEHICLE */}
              <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">
                    {si ? "වාහනයක් සොයන්න" : "Find a Vehicle"}
                  </h3>
                  <span className="text-xl text-[#50E3E8]">⌕</span>
                </div>

                <p className="mt-2 text-sm text-slate-400">
                  {si
                    ? "Registration Number එකෙන් වාහනය සොයන්න."
                    : "Search vehicle by registration number."}
                </p>

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSearch();
                  }}
                  placeholder="e.g. KD-9213"
                  className="mt-5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-[#50E3E8]"
                />

                <button
                  onClick={handleSearch}
                  disabled={searchLoading}
                  className="mt-3 w-full rounded-xl bg-[#50E3E8] px-4 py-3 font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
                >
                  {searchLoading
                    ? "Searching..."
                    : si
                      ? "වාහනය සොයන්න →"
                      : "Search Vehicle →"}
                </button>

                {searchError && (
                  <div className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
                    {searchError}
                  </div>
                )}

                {registerMessage && (
                  <div className="mt-4 rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
                    {registerMessage}
                  </div>
                )}

                {/* REGISTER FORM */}
                {showRegister && (
                  <div className="mt-4 rounded-xl border border-[#8295FF]/30 bg-[#0B1018] p-4">
                    <p className="text-xs font-bold text-[#8295FF]">
                      NEW VEHICLE REGISTRATION
                    </p>

                    <h4 className="mt-2 text-lg font-bold">
                      Register New Vehicle
                    </h4>

                    <div className="mt-4 space-y-3">
                      <input
                        value={vehicleForm.registrationNo}
                        onChange={(e) =>
                          setVehicleForm({
                            ...vehicleForm,
                            registrationNo: e.target.value,
                          })
                        }
                        placeholder="Registration Number *"
                        className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                      />

                      <input
                        value={vehicleForm.make}
                        onChange={(e) =>
                          setVehicleForm({
                            ...vehicleForm,
                            make: e.target.value,
                          })
                        }
                        placeholder="Vehicle Make (e.g. Toyota) *"
                        className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                      />

                      <input
                        value={vehicleForm.model}
                        onChange={(e) =>
                          setVehicleForm({
                            ...vehicleForm,
                            model: e.target.value,
                          })
                        }
                        placeholder="Vehicle Model (e.g. Aqua) *"
                        className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                      />

                      <input
                        type="number"
                        value={vehicleForm.year}
                        onChange={(e) =>
                          setVehicleForm({
                            ...vehicleForm,
                            year: e.target.value,
                          })
                        }
                        placeholder="Manufacturing Year *"
                        className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                      />

                      <input
                        value={vehicleForm.chassisNumber}
                        onChange={(e) =>
                          setVehicleForm({
                            ...vehicleForm,
                            chassisNumber: e.target.value,
                          })
                        }
                        placeholder="Chassis Number (Optional)"
                        className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                      />

                      {registerMessage && (
                        <p className="text-sm text-red-300">
                          {registerMessage}
                        </p>
                      )}

                      <button
                        onClick={handleRegister}
                        disabled={registerLoading}
                        className="w-full rounded-xl bg-[#50E3E8] px-4 py-3 font-bold text-[#0B1018] disabled:opacity-50"
                      >
                        {registerLoading ? "Saving..." : "Register Vehicle →"}
                      </button>
                    </div>
                  </div>
                )}

                {/* VEHICLE SEARCH RESULT */}
                {searchResult && (
                  <div className="mt-4 rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-4">
                    <p className="text-xs font-semibold text-[#50E3E8]">
                      VEHICLE FOUND
                    </p>

                    <h4 className="mt-2 text-xl font-bold">
                      {searchResult.registrationNo}
                    </h4>

                    <p className="mt-1 text-sm text-slate-300">
                      {[searchResult.make, searchResult.model]
                        .filter(Boolean)
                        .join(" ") || "Vehicle details unavailable"}
                    </p>

                    <p className="mt-1 text-sm text-slate-400">
                      Year: {searchResult.year || "Not available"}
                    </p>

                    <div className="mt-4 border-t border-white/10 pt-3">
                      <p className="text-sm font-semibold">Service Records</p>

                      {(searchResult.serviceRecords ?? []).length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">
                          No service records yet.
                        </p>
                      ) : (
                        (searchResult.serviceRecords ?? []).map((record: ServiceRecordSummary) => (
                          <div
                            key={record.id}
                            className="mt-3 border-b border-white/5 pb-3 last:border-0"
                          >
                            <p className="text-sm font-medium">
                              {record.description}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              {record.garageName} ·{" "}
                              {record.mileage ?? "Mileage unavailable"} km
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <button
                      onClick={() =>
                        router.push(`/vehicles/${searchResult.id}`)
                      }
                      className="mt-5 w-full rounded-xl border border-[#50E3E8]/40 px-4 py-3 text-sm font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/10"
                    >
                      View Full Vehicle Profile →
                    </button>
                  </div>
                )}
              </div>

              {/* QUICK ACTION */}
              <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#151E2B] to-[#18253A] p-6">
                <p className="text-sm text-[#8295FF]">QUICK ACTION</p>
                <h3 className="mt-3 text-2xl font-bold">
                  {si ? "නව Service Job එකක්" : "Create New Job"}
                </h3>
                <p className="mt-2 text-sm text-slate-400">
                  {si
                    ? "වාහනයක් සඳහා අලුත් සේවා කාර්යයක් ආරම්භ කරන්න."
                    : "Start a new service job for a vehicle."}
                </p>
                <button
                  onClick={() => alert("Job Card module coming next!")}
                  className="mt-6 rounded-xl border border-[#8295FF]/50 px-5 py-3 text-sm font-semibold text-[#A8B3FF] hover:bg-[#8295FF]/10"
                >
                  + {si ? "Job Card සාදන්න" : "Create Job Card"}
                </button>
              </div>
            </div>

            {/* RECENT ACTIVITY */}
            <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {si ? "මෑතකාලීන සේවා" : "Recent Service Activity"}
                </h3>
                <span className="text-xs text-slate-500">SAMPLE DATA</span>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  ["KD-9213", "Toyota Aqua", "Regular Service", "Completed"],
                  ["CAB-4587", "Suzuki Wagon R", "Oil Change", "Completed"],
                  ["WP-1234", "Honda Fit", "Brake Inspection", "Pending"],
                ].map((vehicle) => (
                  <div
                    key={vehicle[0]}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="font-semibold">{vehicle[0]}</p>
                      <p className="text-xs text-slate-400">
                        {vehicle[1]} · {vehicle[2]}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        vehicle[3] === "Completed"
                          ? "bg-[#50E3E8]/10 text-[#50E3E8]"
                          : "bg-[#8295FF]/10 text-[#A8B3FF]"
                      }`}
                    >
                      {vehicle[3]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* FOOTER */}
            <footer className="border-t border-white/10 pt-5 text-center text-xs text-slate-600">
              VEHICLE PASSPORT · QUANTUM TITANIUM DESIGN · VERSION 1.0
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
