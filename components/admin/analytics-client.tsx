"use client";

/**
 * Admin analytics dashboard: growth, engagement, premium, and icebreaker
 * A/B metrics. Data comes from GET /api/admin/analytics; every chart has a
 * client-side CSV export of exactly the rows it renders.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const RANGES = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "all", label: "All time" },
] as const;

type Analytics = {
  range: string;
  signupsPerDay: { date: string; signups: number }[];
  funnel: { stage: string; count: number; dropOffPct: number }[];
  swipesPerDay: { date: string; swipes: number; likes: number }[];
  likeRatePct: number;
  matchRatePct: number;
  totalSwipes: number;
  totalMatches: number;
  messagesPerDay: { date: string; text: number; voice: number; video: number }[];
  totalMessages: number;
  premium: {
    conversionsPerDay: { date: string; conversions: number }[];
    activePremium: number;
    churnRatePct: number;
  };
  handoff: { totalMatches: number; activated: number; activationRatePct: number };
  topInterests: {
    mostSelected: { name: string; selections: number }[];
    highestMatchRate: {
      name: string;
      matchesWhenShared: number;
      usersWithInterest: number;
      matchRatePct: number;
    }[];
    highestMessageRate: {
      name: string;
      matchesWhenShared: number;
      avgMessagesPerMatch: number;
    }[];
  };
  icebreakers: {
    category: string;
    variant: string;
    prompt: string;
    impressions: number;
    taps: number;
    messagesTriggered: number;
    tapRatePct: number;
    conversionRatePct: number;
    winner: boolean;
  }[];
};

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.join(","),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ChartCard({
  title,
  subtitle,
  csvName,
  csvRows,
  children,
}: {
  title: string;
  subtitle?: string;
  csvName: string;
  csvRows: Record<string, unknown>[];
  children: React.ReactNode;
}) {
  return (
    <section className="border border-gray-100 rounded-2xl p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h2 className="font-semibold text-gray-800">{title}</h2>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <button
          onClick={() => downloadCsv(csvName, csvRows)}
          className="text-xs text-rose-600 border border-rose-200 rounded-lg px-2.5 py-1 hover:bg-rose-50 flex-shrink-0"
        >
          ⬇ CSV
        </button>
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-50 rounded-xl px-4 py-3 text-center">
      <p className="text-2xl font-bold text-gray-800">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}

export function AnalyticsClient() {
  const [range, setRange] = useState<string>("30d");
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (r: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?range=${r}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load]);

  if (loading && !data) {
    return <div className="py-24 text-center text-gray-400">Loading analytics…</div>;
  }
  if (!data) {
    return <div className="py-24 text-center text-gray-400">Failed to load analytics.</div>;
  }

  return (
    <div className="space-y-6">
      {/* Range picker */}
      <div className="flex gap-2">
        {RANGES.map((r) => (
          <button
            key={r.value}
            onClick={() => setRange(r.value)}
            className={`px-4 py-2 rounded-xl text-sm font-medium ${
              range === r.value
                ? "bg-rose-500 text-white"
                : "bg-gray-50 text-gray-600 hover:bg-gray-100"
            }`}
          >
            {r.label}
          </button>
        ))}
        {loading && <span className="text-xs text-gray-400 self-center">refreshing…</span>}
      </div>

      {/* Headline stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Total swipes" value={String(data.totalSwipes)} />
        <Stat label={`Like rate (of ${data.totalSwipes} swipes)`} value={`${data.likeRatePct}%`} />
        <Stat label={`Match rate (of likes)`} value={`${data.matchRatePct}%`} />
        <Stat label="Messages sent" value={String(data.totalMessages)} />
      </div>

      {/* Signups */}
      <ChartCard
        title="New signups per day"
        csvName={`signups-${data.range}.csv`}
        csvRows={data.signupsPerDay}
      >
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data.signupsPerDay}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Line type="monotone" dataKey="signups" stroke="#f43f5e" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Funnel */}
      <ChartCard
        title="Verification funnel"
        subtitle="Users created in the selected range"
        csvName={`funnel-${data.range}.csv`}
        csvRows={data.funnel}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data.funnel} layout="vertical" margin={{ left: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="stage" width={130} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="count" fill="#fb7185" radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap gap-3 mt-2">
          {data.funnel.slice(1).map((s) => (
            <span key={s.stage} className="text-xs text-gray-500">
              → {s.stage}: <span className="font-medium text-rose-600">-{s.dropOffPct}%</span>
            </span>
          ))}
        </div>
      </ChartCard>

      {/* Swipes */}
      <ChartCard
        title="Swipes per day"
        subtitle={`Like rate ${data.likeRatePct}% · match rate ${data.matchRatePct}% · ${data.totalMatches} matches`}
        csvName={`swipes-${data.range}.csv`}
        csvRows={data.swipesPerDay}
      >
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data.swipesPerDay}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="swipes" stroke="#94a3b8" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="likes" stroke="#f43f5e" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Messages */}
      <ChartCard
        title="Messages per day by type"
        csvName={`messages-${data.range}.csv`}
        csvRows={data.messagesPerDay}
      >
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data.messagesPerDay}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="text" stackId="m" fill="#f43f5e" />
            <Bar dataKey="voice" stackId="m" fill="#fb923c" />
            <Bar dataKey="video" stackId="m" fill="#a78bfa" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Premium */}
      <ChartCard
        title="Premium conversions per day"
        subtitle={`${data.premium.activePremium} active premium · churn ${data.premium.churnRatePct}%`}
        csvName={`premium-${data.range}.csv`}
        csvRows={data.premium.conversionsPerDay}
      >
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={data.premium.conversionsPerDay}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Line type="monotone" dataKey="conversions" stroke="#eab308" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Handoff */}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Matches (range)" value={String(data.handoff.totalMatches)} />
        <Stat label="WhatsApp handoffs" value={String(data.handoff.activated)} />
        <Stat label="Handoff activation" value={`${data.handoff.activationRatePct}%`} />
      </div>

      {/* Top interests */}
      <ChartCard
        title="Top interests — most selected"
        csvName={`interests-selected-${data.range}.csv`}
        csvRows={data.topInterests.mostSelected}
      >
        <InterestTable
          headers={["Interest", "Selections"]}
          rows={data.topInterests.mostSelected.map((i) => [i.name, String(i.selections)])}
        />
      </ChartCard>

      <ChartCard
        title="Top interests — highest match rate when shared"
        csvName={`interests-matchrate-${data.range}.csv`}
        csvRows={data.topInterests.highestMatchRate}
      >
        <InterestTable
          headers={["Interest", "Matches when shared", "Users", "Match rate"]}
          rows={data.topInterests.highestMatchRate.map((i) => [
            i.name,
            String(i.matchesWhenShared),
            String(i.usersWithInterest),
            `${i.matchRatePct}%`,
          ])}
        />
      </ChartCard>

      <ChartCard
        title="Top interests — highest message rate when shared"
        csvName={`interests-messagerate-${data.range}.csv`}
        csvRows={data.topInterests.highestMessageRate}
      >
        <InterestTable
          headers={["Interest", "Matches when shared", "Avg messages / match"]}
          rows={data.topInterests.highestMessageRate.map((i) => [
            i.name,
            String(i.matchesWhenShared),
            String(i.avgMessagesPerMatch),
          ])}
        />
      </ChartCard>

      {/* Icebreaker A/B */}
      <ChartCard
        title="Icebreaker A/B test"
        subtitle="Winning variant per category highlighted (best conversion, then tap rate)"
        csvName={`icebreakers-${data.range}.csv`}
        csvRows={data.icebreakers}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Variant</th>
                <th className="py-2 pr-3">Prompt</th>
                <th className="py-2 pr-3 text-right">Impr.</th>
                <th className="py-2 pr-3 text-right">Taps</th>
                <th className="py-2 pr-3 text-right">Tap rate</th>
                <th className="py-2 pr-3 text-right">Conversations</th>
                <th className="py-2 text-right">Conv. rate</th>
              </tr>
            </thead>
            <tbody>
              {data.icebreakers.map((row) => (
                <tr
                  key={`${row.category}-${row.variant}`}
                  className={`border-b border-gray-50 ${row.winner ? "bg-green-50/60" : ""}`}
                >
                  <td className="py-2 pr-3 font-medium text-gray-700">
                    {row.category} {row.winner && <span title="Winning variant">🏆</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`inline-block w-6 h-6 rounded-full text-center leading-6 text-xs font-bold ${
                        row.variant === "A"
                          ? "bg-rose-100 text-rose-700"
                          : "bg-indigo-100 text-indigo-700"
                      }`}
                    >
                      {row.variant}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-gray-500 max-w-[280px] truncate" title={row.prompt}>
                    {row.prompt}
                  </td>
                  <td className="py-2 pr-3 text-right">{row.impressions}</td>
                  <td className="py-2 pr-3 text-right">{row.taps}</td>
                  <td className="py-2 pr-3 text-right">{row.tapRatePct}%</td>
                  <td className="py-2 pr-3 text-right">{row.messagesTriggered}</td>
                  <td className="py-2 text-right font-medium">{row.conversionRatePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}

function InterestTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-gray-400 py-4 text-center">No data in this range.</p>;
  }
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
          {headers.map((h, i) => (
            <th key={h} className={`py-2 ${i > 0 ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, ri) => (
          <tr key={ri} className="border-b border-gray-50">
            {cells.map((c, ci) => (
              <td
                key={ci}
                className={`py-2 ${ci > 0 ? "text-right" : "font-medium text-gray-700"}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
