import { useState, useMemo } from "react";
import {
  Compass, Users, MapPin, SlidersHorizontal, Trophy, AlertTriangle,
  Eye, EyeOff, Plus, Trash2, Plane, Sun, Snowflake, CloudRain, Palmtree,
  ShieldCheck, UtensilsCrossed, Mountain, Wallet, Clock, Sparkles
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from "recharts";

/* ------------------------------------------------------------------ */
/* Currency + constants                                               */
/* ------------------------------------------------------------------ */
const fmt = (n) => `Dhs ${Math.round(n).toLocaleString()}`;
const uid = () => Math.random().toString(36).slice(2, 10);

const CLIMATES = [
  { id: "warm", label: "Warm", icon: Sun },
  { id: "tropical", label: "Tropical", icon: Palmtree },
  { id: "cool", label: "Cool", icon: CloudRain },
  { id: "cold", label: "Cold / Snowy", icon: Snowflake },
];
const climateIcon = (id) => (CLIMATES.find((c) => c.id === id) || CLIMATES[0]).icon;
const climateLabel = (id) => (CLIMATES.find((c) => c.id === id) || CLIMATES[0]).label;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* ------------------------------------------------------------------ */
/* Sample data (loadable, not hardcoded into the engine)              */
/* ------------------------------------------------------------------ */
const sampleTravelers = () => [
  { id: uid(), name: "Amina", budget: 6000, maxTravelHours: 8, climate: "tropical", noVisa: false, pastCompromise: 55 },
  { id: uid(), name: "Ravi", budget: 3500, maxTravelHours: 5, climate: "warm", noVisa: true, pastCompromise: 90 },
  { id: uid(), name: "Sofia", budget: 9000, maxTravelHours: 12, climate: "cold", noVisa: false, pastCompromise: 70 },
  { id: uid(), name: "Omar", budget: 4500, maxTravelHours: 6, climate: "warm", noVisa: false, pastCompromise: 40 },
];

const sampleDestinations = () => [
  { id: uid(), name: "Bali, Indonesia", cost: 4200, travelHours: 9, climate: "tropical", requiresVisa: false },
  { id: uid(), name: "Zanzibar, Tanzania", cost: 5200, travelHours: 6, climate: "tropical", requiresVisa: true },
  { id: uid(), name: "Interlaken, Switzerland", cost: 8800, travelHours: 8, climate: "cold", requiresVisa: true },
  { id: uid(), name: "Dubai, UAE", cost: 3000, travelHours: 2, climate: "warm", requiresVisa: false },
  { id: uid(), name: "Marrakech, Morocco", cost: 3600, travelHours: 7, climate: "warm", requiresVisa: false },
];

const defaultRating = () => ({ adventure: 3, food: 3, safety: 3 });

/* ------------------------------------------------------------------ */
/* Scoring engine                                                     */
/* ------------------------------------------------------------------ */
function budgetScore(traveler, dest, budgetBoostPct) {
  const budget = traveler.budget * (1 + budgetBoostPct / 100);
  if (dest.cost > budget) return 0;
  const ratio = dest.cost / budget;
  if (ratio <= 0.6) return 5;
  return clamp(5 - ((ratio - 0.6) / 0.4) * 2.5, 2.5, 5);
}

function travelScore(traveler, dest, travelBoostPct) {
  const maxHrs = traveler.maxTravelHours * (1 + travelBoostPct / 100);
  if (dest.travelHours > maxHrs) return 0;
  const ratio = dest.travelHours / maxHrs;
  if (ratio <= 0.5) return 5;
  return clamp(5 - ((ratio - 0.5) / 0.5) * 2.5, 2.5, 5);
}

const WEATHER_COMPAT = { warm: ["tropical"], tropical: ["warm"], cool: ["cold"], cold: ["cool"] };
function weatherScore(traveler, dest) {
  if (traveler.climate === dest.climate) return 5;
  if (WEATHER_COMPAT[traveler.climate]?.includes(dest.climate)) return 3.5;
  return 1.5;
}

function isDealBreaker(traveler, dest, whatIf) {
  const reasons = [];
  const budget = traveler.budget * (1 + whatIf.budgetBoostPct / 100);
  const maxHrs = traveler.maxTravelHours * (1 + whatIf.travelBoostPct / 100);
  if (dest.cost > budget) reasons.push(`over ${traveler.name}'s budget`);
  if (dest.travelHours > maxHrs) reasons.push(`too far for ${traveler.name}`);
  if (traveler.noVisa && dest.requiresVisa) reasons.push(`${traveler.name} requires no-visa travel`);
  return reasons;
}

function fairnessWeight(traveler) {
  // Someone who compromised more in the past (lower pastCompromise score)
  // gets their dissatisfaction counted more heavily this round.
  return 1 + ((100 - traveler.pastCompromise) / 100) * 0.6;
}

function satisfaction(traveler, dest, ratings, whatIf) {
  const r = ratings[traveler.id]?.[dest.id] || defaultRating();
  const scores = [
    budgetScore(traveler, dest, whatIf.budgetBoostPct),
    weatherScore(traveler, dest),
    travelScore(traveler, dest, whatIf.travelBoostPct),
    r.adventure,
    r.food,
    r.safety,
  ];
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

/**
 * Core consensus algorithm.
 * Deliberately NOT a simple average-of-votes: it combines a fairness-weighted
 * average dissatisfaction with a worst-case (max) dissatisfaction penalty, so a
 * destination loved by most but hated by one person scores worse than a solid
 * all-round compromise.
 */
function computeResults(travelers, destinations, ratings, whatIf, excluded) {
  return destinations
    .filter((d) => !excluded.has(d.id))
    .map((dest) => {
      const perTraveler = travelers.map((t) => {
        const dealBreakers = isDealBreaker(t, dest, whatIf);
        const sat = satisfaction(t, dest, ratings, whatIf);
        return {
          traveler: t,
          satisfaction: sat,
          dissatisfaction: 5 - sat,
          weight: fairnessWeight(t),
          dealBreakers,
        };
      });
      const eligible = perTraveler.every((p) => p.dealBreakers.length === 0);
      const weightSum = perTraveler.reduce((a, p) => a + p.weight, 0);
      const weightedDissatSum = perTraveler.reduce((a, p) => a + p.dissatisfaction * p.weight, 0);
      const avgWeightedDissat = weightSum ? weightedDissatSum / weightSum : 0;
      const maxDissat = Math.max(...perTraveler.map((p) => p.dissatisfaction), 0);
      const minSat = Math.min(...perTraveler.map((p) => p.satisfaction), 5);
      const consensusScore = eligible
        ? clamp(100 - avgWeightedDissat * 15 - maxDissat * 10, 0, 100)
        : 0;
      return { dest, perTraveler, eligible, avgWeightedDissat, maxDissat, minSat, consensusScore };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (b.consensusScore !== a.consensusScore) return b.consensusScore - a.consensusScore;
      if (a.maxDissat !== b.maxDissat) return a.maxDissat - b.maxDissat; // tie-break 1: least worst-case
      if (b.minSat !== a.minSat) return b.minSat - a.minSat; // tie-break 2: happiest unhappiest person
      return a.dest.name.localeCompare(b.dest.name); // tie-break 3: alphabetical
    });
}

/* ------------------------------------------------------------------ */
/* Small UI primitives                                                */
/* ------------------------------------------------------------------ */
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-teal-200/70 mb-1">{label}</span>
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-md bg-teal-950/60 border border-teal-700/60 px-3 py-2 text-sm text-amber-50 placeholder-teal-400/50 focus:outline-none focus:ring-2 focus:ring-amber-400/60";

function IconBtn({ onClick, children, title }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="inline-flex items-center justify-center rounded-md p-2 text-rose-300 hover:bg-rose-500/10 hover:text-rose-200 transition-colors"
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Main App                                                           */
/* ------------------------------------------------------------------ */
export default function App() {
  const [tab, setTab] = useState("travelers");
  const [travelers, setTravelers] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [ratings, setRatings] = useState({});
  const [anonymous, setAnonymous] = useState(false);
  const [whatIf, setWhatIf] = useState({ budgetBoostPct: 0, travelBoostPct: 0 });
  const [excluded, setExcluded] = useState(new Set());

  const loadSample = () => {
    const t = sampleTravelers();
    const d = sampleDestinations();
    const r = {};
    t.forEach((tr) => {
      r[tr.id] = {};
      d.forEach((de) => {
        r[tr.id][de.id] = {
          adventure: Math.round(2 + Math.random() * 3),
          food: Math.round(2 + Math.random() * 3),
          safety: Math.round(2 + Math.random() * 3),
        };
      });
    });
    setTravelers(t);
    setDestinations(d);
    setRatings(r);
    setExcluded(new Set());
    setTab("results");
  };

  const resetAll = () => {
    setTravelers([]);
    setDestinations([]);
    setRatings({});
    setExcluded(new Set());
    setWhatIf({ budgetBoostPct: 0, travelBoostPct: 0 });
    setTab("travelers");
  };

  const addTraveler = () =>
    setTravelers((prev) => [
      ...prev,
      { id: uid(), name: `Traveler ${prev.length + 1}`, budget: 3000, maxTravelHours: 6, climate: "warm", noVisa: false, pastCompromise: 100 },
    ]);
  const updateTraveler = (id, patch) =>
    setTravelers((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const removeTraveler = (id) => {
    setTravelers((prev) => prev.filter((t) => t.id !== id));
    setRatings((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const addDestination = () =>
    setDestinations((prev) => [
      ...prev,
      { id: uid(), name: `Destination ${prev.length + 1}`, cost: 3000, travelHours: 6, climate: "warm", requiresVisa: false },
    ]);
  const updateDestination = (id, patch) =>
    setDestinations((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const removeDestination = (id) => {
    setDestinations((prev) => prev.filter((d) => d.id !== id));
    setRatings((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((tid) => delete next[tid]?.[id]);
      return next;
    });
    setExcluded((prev) => {
      const n = new Set(prev);
      n.delete(id);
      return n;
    });
  };

  const setRating = (travelerId, destId, field, value) =>
    setRatings((prev) => ({
      ...prev,
      [travelerId]: {
        ...prev[travelerId],
        [destId]: { ...(prev[travelerId]?.[destId] || defaultRating()), [field]: value },
      },
    }));

  const toggleExclude = (destId) =>
    setExcluded((prev) => {
      const n = new Set(prev);
      n.has(destId) ? n.delete(destId) : n.add(destId);
      return n;
    });

  const results = useMemo(
    () => computeResults(travelers, destinations, ratings, whatIf, excluded),
    [travelers, destinations, ratings, whatIf, excluded]
  );

  const winner = results.find((r) => r.eligible);

  const travelerLabel = (t, i) => (anonymous ? `Traveler ${i + 1}` : t.name);

  const tabs = [
    { id: "travelers", label: "Travelers", icon: Users, count: travelers.length },
    { id: "destinations", label: "Destinations", icon: MapPin, count: destinations.length },
    { id: "ratings", label: "Ratings", icon: Sparkles, count: null },
    { id: "results", label: "Results", icon: Trophy, count: null },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-950 to-teal-900 text-amber-50 font-sans">
      {/* Header */}
      <header className="border-b border-teal-800/60 px-6 py-5">
        <div className="max-w-6xl mx-auto flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-amber-400/10 p-2.5 border border-amber-400/30">
              <Compass className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h1 className="font-serif text-2xl tracking-tight text-amber-50">Consensus Compass</h1>
              <p className="text-xs text-teal-300">Group trip decisions, weighted by fairness — not just votes</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAnonymous((a) => !a)}
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-800/50"
            >
              {anonymous ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {anonymous ? "Anonymous" : "Names shown"}
            </button>
            <button
              onClick={loadSample}
              className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-teal-950 hover:bg-amber-300"
            >
              Load example group
            </button>
            <button
              onClick={resetAll}
              className="rounded-md border border-rose-800/60 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-900/30"
            >
              Reset
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav className="max-w-6xl mx-auto px-6 pt-5 flex gap-2 flex-wrap">
        {tabs.map((tItem) => (
          <button
            key={tItem.id}
            onClick={() => setTab(tItem.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors border ${
              tab === tItem.id
                ? "bg-amber-400 text-teal-950 border-amber-400"
                : "border-teal-700 text-teal-200 hover:bg-teal-800/40"
            }`}
          >
            <tItem.icon className="w-4 h-4" />
            {tItem.label}
            {tItem.count !== null && (
              <span className={`text-xs rounded-full px-1.5 ${tab === tItem.id ? "bg-teal-950/20" : "bg-teal-800"}`}>
                {tItem.count}
              </span>
            )}
          </button>
        ))}
      </nav>

      <main className="max-w-6xl mx-auto px-6 py-6">
        {tab === "travelers" && (
          <TravelersTab
            travelers={travelers}
            addTraveler={addTraveler}
            updateTraveler={updateTraveler}
            removeTraveler={removeTraveler}
          />
        )}
        {tab === "destinations" && (
          <DestinationsTab
            destinations={destinations}
            addDestination={addDestination}
            updateDestination={updateDestination}
            removeDestination={removeDestination}
          />
        )}
        {tab === "ratings" && (
          <RatingsTab
            travelers={travelers}
            destinations={destinations}
            ratings={ratings}
            setRating={setRating}
            travelerLabel={travelerLabel}
          />
        )}
        {tab === "results" && (
          <ResultsTab
            travelers={travelers}
            destinations={destinations}
            results={results}
            winner={winner}
            whatIf={whatIf}
            setWhatIf={setWhatIf}
            excluded={excluded}
            toggleExclude={toggleExclude}
            travelerLabel={travelerLabel}
          />
        )}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Travelers Tab                                                      */
/* ------------------------------------------------------------------ */
function TravelersTab({ travelers, addTraveler, updateTraveler, removeTraveler }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-lg text-amber-100">Who's going?</h2>
        <button
          onClick={addTraveler}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-teal-700"
        >
          <Plus className="w-4 h-4" /> Add traveler
        </button>
      </div>

      {travelers.length === 0 && (
        <EmptyState text="Add each traveler's budget, travel-time tolerance and hard constraints. These become the deal-breaker filters and scoring inputs." />
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {travelers.map((t) => (
          <div key={t.id} className="rounded-xl border border-teal-700/60 bg-teal-900/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                value={t.name}
                onChange={(e) => updateTraveler(t.id, { name: e.target.value })}
                className={`${inputCls} font-semibold`}
              />
              <IconBtn onClick={() => removeTraveler(t.id)} title="Remove traveler">
                <Trash2 className="w-4 h-4" />
              </IconBtn>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={<span className="inline-flex items-center gap-1"><Wallet className="w-3 h-3" /> Max budget (Dhs)</span>}>
                <input
                  type="number"
                  min={0}
                  value={t.budget}
                  onChange={(e) => updateTraveler(t.id, { budget: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
              <Field label={<span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> Max travel (hrs)</span>}>
                <input
                  type="number"
                  min={0}
                  value={t.maxTravelHours}
                  onChange={(e) => updateTraveler(t.id, { maxTravelHours: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
            </div>

            <Field label="Preferred climate">
              <select
                value={t.climate}
                onChange={(e) => updateTraveler(t.id, { climate: e.target.value })}
                className={inputCls}
              >
                {CLIMATES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </Field>

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-teal-200">
                <input
                  type="checkbox"
                  checked={t.noVisa}
                  onChange={(e) => updateTraveler(t.id, { noVisa: e.target.checked })}
                  className="accent-amber-400"
                />
                Deal-breaker: no visa required
              </label>
            </div>

            <Field label={`Fairness input — satisfaction on last trip (${t.pastCompromise}%)`}>
              <input
                type="range"
                min={0}
                max={100}
                value={t.pastCompromise}
                onChange={(e) => updateTraveler(t.id, { pastCompromise: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
              <p className="text-[11px] text-teal-400 mt-1">
                Lower past satisfaction → this trip weighs their preferences more heavily.
              </p>
            </Field>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Destinations Tab                                                   */
/* ------------------------------------------------------------------ */
function DestinationsTab({ destinations, addDestination, updateDestination, removeDestination }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-lg text-amber-100">Candidate destinations</h2>
        <button
          onClick={addDestination}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-teal-700"
        >
          <Plus className="w-4 h-4" /> Add destination
        </button>
      </div>

      {destinations.length === 0 && (
        <EmptyState text="Add the destinations being considered, with estimated cost per person and typical flight time." />
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {destinations.map((d) => (
          <div key={d.id} className="rounded-xl border border-teal-700/60 bg-teal-900/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                value={d.name}
                onChange={(e) => updateDestination(d.id, { name: e.target.value })}
                className={`${inputCls} font-semibold`}
              />
              <IconBtn onClick={() => removeDestination(d.id)} title="Remove destination">
                <Trash2 className="w-4 h-4" />
              </IconBtn>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Est. cost / person (Dhs)">
                <input
                  type="number"
                  min={0}
                  value={d.cost}
                  onChange={(e) => updateDestination(d.id, { cost: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
              <Field label="Travel time (hrs)">
                <input
                  type="number"
                  min={0}
                  value={d.travelHours}
                  onChange={(e) => updateDestination(d.id, { travelHours: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
            </div>

            <Field label="Climate">
              <select
                value={d.climate}
                onChange={(e) => updateDestination(d.id, { climate: e.target.value })}
                className={inputCls}
              >
                {CLIMATES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm text-teal-200">
              <input
                type="checkbox"
                checked={d.requiresVisa}
                onChange={(e) => updateDestination(d.id, { requiresVisa: e.target.checked })}
                className="accent-amber-400"
              />
              Requires a visa
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ratings Tab                                                        */
/* ------------------------------------------------------------------ */
function RatingsTab({ travelers, destinations, ratings, setRating, travelerLabel }) {
  if (!travelers.length || !destinations.length) {
    return <EmptyState text="Add at least one traveler and one destination first, then rate Adventure, Food and Safety for each pair. Budget, weather-fit and travel-time are scored automatically from the data you already entered." />;
  }
  return (
    <div className="space-y-6">
      <h2 className="font-serif text-lg text-amber-100">Rate each destination</h2>
      <p className="text-sm text-teal-300 -mt-4">
        Adventure, food and safety are subjective — everyone rates 1 (poor) to 5 (excellent). Budget, weather match and travel time are calculated automatically.
      </p>
      {travelers.map((t, i) => (
        <div key={t.id} className="rounded-xl border border-teal-700/60 bg-teal-900/30 overflow-hidden">
          <div className="px-4 py-2 bg-teal-800/50 font-semibold text-amber-100">{travelerLabel(t, i)}</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-teal-300 text-xs uppercase tracking-wide">
                  <th className="text-left px-4 py-2">Destination</th>
                  <th className="px-3 py-2"><Mountain className="w-3.5 h-3.5 inline mr-1" />Adventure</th>
                  <th className="px-3 py-2"><UtensilsCrossed className="w-3.5 h-3.5 inline mr-1" />Food</th>
                  <th className="px-3 py-2"><ShieldCheck className="w-3.5 h-3.5 inline mr-1" />Safety</th>
                </tr>
              </thead>
              <tbody>
                {destinations.map((d) => {
                  const r = ratings[t.id]?.[d.id] || defaultRating();
                  return (
                    <tr key={d.id} className="border-t border-teal-800/60">
                      <td className="px-4 py-2 text-amber-50">{d.name}</td>
                      {["adventure", "food", "safety"].map((field) => (
                        <td key={field} className="px-3 py-2 text-center">
                          <select
                            value={r[field]}
                            onChange={(e) => setRating(t.id, d.id, field, Number(e.target.value))}
                            className="rounded-md bg-teal-950/60 border border-teal-700/60 px-2 py-1 text-amber-50 text-sm"
                          >
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Results Tab                                                        */
/* ------------------------------------------------------------------ */
function ResultsTab({ travelers, destinations, results, winner, whatIf, setWhatIf, excluded, toggleExclude, travelerLabel }) {
  if (!travelers.length || !destinations.length) {
    return <EmptyState text="Once travelers, destinations and ratings are in, the consensus engine will pick the destination with the least overall dissatisfaction." />;
  }

  const chartData = results.map((r) => ({
    name: r.dest.name.split(",")[0],
    score: Math.round(r.consensusScore),
    eligible: r.eligible,
  }));

  return (
    <div className="space-y-8">
      {/* What-if controls */}
      <div className="rounded-xl border border-teal-700/60 bg-teal-900/40 p-4">
        <h3 className="font-serif text-base text-amber-100 mb-3 flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4" /> What if…
        </h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={`Everyone's budget is ${whatIf.budgetBoostPct}% higher`}>
            <input
              type="range" min={0} max={50} value={whatIf.budgetBoostPct}
              onChange={(e) => setWhatIf((w) => ({ ...w, budgetBoostPct: Number(e.target.value) }))}
              className="w-full accent-amber-400"
            />
          </Field>
          <Field label={`Everyone will travel ${whatIf.travelBoostPct}% further`}>
            <input
              type="range" min={0} max={50} value={whatIf.travelBoostPct}
              onChange={(e) => setWhatIf((w) => ({ ...w, travelBoostPct: Number(e.target.value) }))}
              className="w-full accent-amber-400"
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {destinations.map((d) => (
            <button
              key={d.id}
              onClick={() => toggleExclude(d.id)}
              className={`text-xs rounded-full px-3 py-1 border ${
                excluded.has(d.id)
                  ? "border-rose-700 text-rose-300 bg-rose-900/30 line-through"
                  : "border-teal-700 text-teal-200 hover:bg-teal-800/40"
              }`}
            >
              {excluded.has(d.id) ? `Excluded: ${d.name}` : `Remove ${d.name}`}
            </button>
          ))}
        </div>
      </div>

      {/* Winner card */}
      {winner ? (
        <WinnerCard winner={winner} />
      ) : (
        <div className="rounded-xl border border-rose-800/60 bg-rose-950/30 p-5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-300 mt-0.5" />
          <div>
            <p className="font-semibold text-rose-200">No destination survives every deal-breaker.</p>
            <p className="text-sm text-rose-300/80 mt-1">Loosen a constraint (budget, travel time, or visa requirement) or use the What-if sliders above.</p>
          </div>
        </div>
      )}

      {/* Leaderboard chart */}
      <div className="rounded-xl border border-teal-700/60 bg-teal-900/40 p-4">
        <h3 className="font-serif text-base text-amber-100 mb-3 flex items-center gap-2">
          <Trophy className="w-4 h-4" /> Destination leaderboard
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#134E4A" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} stroke="#5EEAD4" fontSize={12} />
              <YAxis type="category" dataKey="name" stroke="#5EEAD4" fontSize={12} width={110} />
              <Tooltip
                contentStyle={{ background: "#042f2e", border: "1px solid #115e59", borderRadius: 8, color: "#fef3c7" }}
                formatter={(v, n, p) => [p.payload.eligible ? `${v} / 100` : "Filtered out", "Consensus score"]}
              />
              <Bar dataKey="score" radius={[0, 6, 6, 0]}>
                {chartData.map((entry, i) => (
                  <Cell key={i} fill={entry.eligible ? (i === 0 ? "#FBBF24" : "#2DD4BF") : "#9F1239"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Full table */}
      <div className="rounded-xl border border-teal-700/60 bg-teal-900/40 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-teal-300 text-xs uppercase tracking-wide bg-teal-800/50">
              <th className="text-left px-4 py-2">Destination</th>
              <th className="px-3 py-2">Consensus</th>
              <th className="px-3 py-2">Avg. satisfaction</th>
              <th className="px-3 py-2">Worst-case</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.dest.id} className="border-t border-teal-800/60">
                <td className="px-4 py-2 text-amber-50 font-medium">{r.dest.name}</td>
                <td className="px-3 py-2 text-center">{r.eligible ? `${Math.round(r.consensusScore)}/100` : "—"}</td>
                <td className="px-3 py-2 text-center">{r.eligible ? `${((5 - r.avgWeightedDissat) / 5 * 100).toFixed(0)}%` : "—"}</td>
                <td className="px-3 py-2 text-center">{r.eligible ? `${(r.minSat / 5 * 100).toFixed(0)}% happy` : "—"}</td>
                <td className="px-3 py-2 text-center">
                  {r.eligible ? (
                    <span className="text-emerald-300 text-xs">Eligible</span>
                  ) : (
                    <span className="text-rose-300 text-xs" title={[...new Set(r.perTraveler.flatMap((p) => p.dealBreakers))].join("; ")}>
                      Deal-breaker
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Compromise meter */}
      {winner && (
        <div className="rounded-xl border border-teal-700/60 bg-teal-900/40 p-4">
          <h3 className="font-serif text-base text-amber-100 mb-3">Compromise meter — {winner.dest.name}</h3>
          <div className="space-y-2">
            {winner.perTraveler.map((p, i) => {
              const pct = Math.round((p.satisfaction / 5) * 100);
              return (
                <div key={p.traveler.id} className="flex items-center gap-3">
                  <span className="w-28 text-sm text-teal-200 shrink-0 truncate">{travelerLabel(p.traveler, i)}</span>
                  <div className="flex-1 h-3 rounded-full bg-teal-950/60 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct >= 75 ? "bg-emerald-400" : pct >= 55 ? "bg-amber-400" : "bg-rose-400"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-10 text-sm text-amber-50 text-right">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function WinnerCard({ winner }) {
  const d = winner.dest;
  const eligibleCount = winner.perTraveler.length;
  const happyCount = winner.perTraveler.filter((p) => p.satisfaction >= 3.5).length;
  const ClimateIcon = climateIcon(d.climate);
  return (
    <div className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-400/10 to-teal-900/40 p-5">
      <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold uppercase tracking-wide mb-2">
        <Trophy className="w-4 h-4" /> Group pick
      </div>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-serif text-2xl text-amber-50">{d.name}</h3>
          <p className="text-teal-300 text-sm mt-1 flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1"><Wallet className="w-3.5 h-3.5" />{fmt(d.cost)} est. / person</span>
            <span className="inline-flex items-center gap-1"><Plane className="w-3.5 h-3.5" />{d.travelHours} hrs travel</span>
            <span className="inline-flex items-center gap-1"><ClimateIcon className="w-3.5 h-3.5" />{climateLabel(d.climate)}</span>
          </p>
        </div>
        <div className="text-right">
          <div className="font-serif text-3xl text-amber-300">{Math.round(winner.consensusScore)}</div>
          <div className="text-xs text-teal-300">consensus / 100</div>
        </div>
      </div>
      <p className="text-sm text-teal-100 mt-4 leading-relaxed">
        <strong>{d.name}</strong> won because it satisfied {happyCount} of {eligibleCount} travelers
        at 70%+ happiness, hit no deal-breakers, and its worst-case dissatisfaction
        ({(winner.maxDissat).toFixed(1)}/5) was lower than any other eligible option — so nobody
        is left strongly disliking the trip.
      </p>
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="rounded-xl border border-dashed border-teal-700/60 bg-teal-900/20 p-8 text-center">
      <p className="text-teal-300 text-sm max-w-md mx-auto">{text}</p>
    </div>
  );
}
