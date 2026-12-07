"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";
import type { PlayerPayoutRow, ReferrerPayoutRow } from "@/lib/payouts";
import type { WatchAnomalySummary } from "@/lib/security/watchAnomaly";

interface SnapshotListItem {
  id: string;
  billing_month: string;
  active_paid_members: number;
  total_revenue_jpy: number;
  player_pool_jpy: number;
  referrer_pool_jpy: number;
  operator_pool_jpy: number;
  status: string;
  closed_at: string;
  paid_at: string | null;
}

interface SnapshotDetail extends SnapshotListItem {
  breakdown?: {
    paidTransactionsCount?: number;
    manualExcludedCount?: number;
    totalValidWatchSeconds?: number;
    playerPayoutRows?: PlayerPayoutRow[];
    referrerPayoutRows?: ReferrerPayoutRow[];
    anomalies?: WatchAnomalySummary;
    clearedHoldPlayerIds?: string[];
    paidRecipientIds?: string[];
  };
}

interface PayoutPreviewPayload {
  activePaidMembers: number;
  manualExcludedCount: number;
  paidTransactionsCount: number;
  totalRevenueJpy: number;
  playerPoolJpy: number;
  referrerPoolJpy: number;
  operatorPoolJpy: number;
  totalValidWatchSeconds: number;
  unallocatedPlayerPoolJpy: number;
  playerPayoutRows: PlayerPayoutRow[];
  referrerPayoutRows: ReferrerPayoutRow[];
  anomalies: WatchAnomalySummary;
}

interface AdminPayoutsResponse {
  billingMonth: string;
  snapshot: SnapshotDetail | null;
  snapshots: SnapshotListItem[];
  preview: PayoutPreviewPayload;
}

export function AdminMonthlyClosePanel() {
  const { currentUser, fetchWithAuth } = usePlatform();
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentBillingMonthJst());
  const [data, setData] = useState<AdminPayoutsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMonth = useCallback(
    async (month: string) => {
      if (!currentUser?.isAdmin || !isUuid(currentUser.id)) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchWithAuth(
          `/api/admin/payouts?month=${encodeURIComponent(month)}`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as AdminPayoutsResponse & { error?: string };
        if (!res.ok) {
          setError(json.error || "月次集計の取得に失敗しました");
          return;
        }
        setData(json);
      } catch {
        setError("月次集計の取得中に通信エラーが発生しました");
      } finally {
        setLoading(false);
      }
    },
    [currentUser?.id, currentUser?.isAdmin, fetchWithAuth]
  );

  useEffect(() => {
    void loadMonth(selectedMonth);
  }, [selectedMonth, loadMonth]);

  const handleCloseMonth = async () => {
    const rev = preview?.totalRevenueJpy ?? 0;
    const playerPool = preview?.playerPoolJpy ?? 0;
    const alertCount = preview?.anomalies?.alerts?.length ?? 0;
    const confirmed = window.confirm(
      `【月次確定の確認】\n` +
        `対象月: ${selectedMonth}\n` +
        `実決済売上: ¥${rev.toLocaleString()} / プレイヤー原資: ¥${playerPool.toLocaleString()}\n` +
        `異常視聴アラート: ${alertCount}件\n\n` +
        `確定後のスナップショットは画面から取り消せません。本当に確定しますか？`
    );
    if (!confirmed) return;

    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetchWithAuth("/api/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billingMonth: selectedMonth }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "月次確定に失敗しました");
        return;
      }
      setNotice(`${selectedMonth} の月次報酬スナップショットを確定しました`);
      await loadMonth(selectedMonth);
    } catch {
      setError("月次確定中に通信エラーが発生しました");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePatchSnapshot = async (
    snapshotId: string,
    payload: {
      action: "mark_recipient_paid" | "clear_hold" | "mark_month_paid";
      recipientId?: string;
      recipientLabel?: string;
      playerId?: string;
      holdReason?: string;
    }
  ) => {
    let confirmMsg = "";
    if (payload.action === "mark_month_paid") {
      confirmMsg =
        `【月次振込完了の確認】\n` +
        `対象月: ${selectedMonth}\n\n` +
        `この月の振込ステータスを「振込完了済」にします。画面から取り消せません。よろしいですか？`;
    } else if (payload.action === "mark_recipient_paid") {
      confirmMsg =
        `【個別振込済の確認】\n` +
        `対象: ${payload.recipientLabel || payload.recipientId || "受取人"}\n\n` +
        `振込完了として記録します。画面から取り消せません。よろしいですか？`;
    } else if (payload.action === "clear_hold") {
      confirmMsg =
        `【異常視聴保留の解除確認】\n` +
        `${payload.holdReason ? `内容: ${payload.holdReason}\n\n` : ""}` +
        `確認済みとして支払い保留を解除しますか？`;
    }
    if (confirmMsg && !window.confirm(confirmMsg)) {
      return;
    }

    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const { recipientLabel: _rl, holdReason: _hr, ...apiPayload } = payload;
      const res = await fetchWithAuth("/api/admin/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId, ...apiPayload }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "更新に失敗しました");
        return;
      }
      setNotice("振込・保留ステータスを更新しました");
      await loadMonth(selectedMonth);
    } catch {
      setError("更新中に通信エラーが発生しました");
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentUser?.isAdmin || !isUuid(currentUser.id)) {
    return null;
  }

  const snap = data?.snapshot || null;
  const preview = data?.preview || null;
  const activeAlerts = snap?.breakdown?.anomalies?.alerts || preview?.anomalies?.alerts || [];
  const clearedHolds = new Set(snap?.breakdown?.clearedHoldPlayerIds || []);
  const paidRecipientIds = new Set(snap?.breakdown?.paidRecipientIds || []);

  return (
    <div
      style={{
        backgroundColor: "#ffffff",
        border: "1px solid #e5e7eb",
        borderRadius: "10px",
        padding: "16px",
        marginBottom: "18px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "12px",
        }}
      >
        <div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#111827" }}>
            月次締め・報酬確定（実決済のみ・削除済み番組含む直接集計）
          </div>
          <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "2px" }}>
            手動・テスト会員は除外し、対象月の watch_logs 直接集計と異常視聴検知をもとに確定スナップショットを保存します。
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              border: "1px solid #d1d5db",
              fontSize: "12.5px",
              fontWeight: 700,
            }}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMonth(selectedMonth)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "6px 10px",
              borderRadius: "6px",
              border: "1px solid #d1d5db",
              backgroundColor: "#ffffff",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={13} />
            <span>再集計</span>
          </button>
          {!snap ? (
            <button
              type="button"
              disabled={submitting || loading || selectedMonth >= getCurrentBillingMonthJst()}
              title={
                selectedMonth >= getCurrentBillingMonthJst()
                  ? "当月または未来の請求月は月末締切後の翌月以降に確定できます"
                  : undefined
              }
              onClick={handleCloseMonth}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 12px",
                borderRadius: "6px",
                border: "none",
                backgroundColor:
                  selectedMonth >= getCurrentBillingMonthJst() ? "#9ca3af" : "#111827",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 700,
                cursor:
                  selectedMonth >= getCurrentBillingMonthJst()
                    ? "not-allowed"
                    : submitting
                      ? "wait"
                      : "pointer",
              }}
            >
              <Lock size={13} />
              <span>
                {selectedMonth >= getCurrentBillingMonthJst()
                  ? `${selectedMonth} は月末締切後に確定可`
                  : `${selectedMonth} を確定`}
              </span>
            </button>
          ) : (
            snap.status !== "paid" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePatchSnapshot(snap.id, { action: "mark_month_paid" })}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "6px 12px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: "#047857",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: submitting ? "wait" : "pointer",
                }}
              >
                <CheckCircle2 size={13} />
                <span>月次振込完了にする</span>
              </button>
            )
          )}
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "6px",
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: "12px",
            fontWeight: 600,
            marginBottom: "10px",
          }}
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "6px",
            backgroundColor: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: "12px",
            fontWeight: 600,
            marginBottom: "10px",
          }}
        >
          {notice}
        </div>
      )}

      {preview && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <div style={{ padding: "10px", borderRadius: "8px", backgroundColor: "#f9fafb", border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: "11px", color: "#6b7280" }}>状態</div>
            <div style={{ fontSize: "14px", fontWeight: 800, color: snap ? "#047857" : "#92400e", marginTop: "2px" }}>
              {snap ? (snap.status === "paid" ? "振込完了済" : "確定済（振込待）") : "未確定（ライブ集計）"}
            </div>
          </div>
          <div style={{ padding: "10px", borderRadius: "8px", backgroundColor: "#f9fafb", border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: "11px", color: "#6b7280" }}>実決済会員（手動除外）</div>
            <div style={{ fontSize: "14px", fontWeight: 800, color: "#111827", marginTop: "2px" }}>
              {(snap ? snap.active_paid_members : preview.activePaidMembers).toLocaleString()}名
              <span style={{ fontSize: "11px", color: "#6b7280", fontWeight: 500 }}>
                {" "}
                (手動除外 {preview.manualExcludedCount}名)
              </span>
            </div>
          </div>
          <div style={{ padding: "10px", borderRadius: "8px", backgroundColor: "#f9fafb", border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: "11px", color: "#6b7280" }}>実決済売上 / プレイヤー原資</div>
            <div style={{ fontSize: "14px", fontWeight: 800, color: "#111827", marginTop: "2px" }}>
              ¥{(snap ? snap.total_revenue_jpy : preview.totalRevenueJpy).toLocaleString()} / ¥
              {(snap ? snap.player_pool_jpy : preview.playerPoolJpy).toLocaleString()}
            </div>
          </div>
          <div style={{ padding: "10px", borderRadius: "8px", backgroundColor: "#f9fafb", border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: "11px", color: "#6b7280" }}>異常視聴アラート</div>
            <div
              style={{
                fontSize: "14px",
                fontWeight: 800,
                color: activeAlerts.length > 0 ? "#b91c1c" : "#047857",
                marginTop: "2px",
              }}
            >
              {activeAlerts.length}件
            </div>
          </div>
        </div>
      )}

      {activeAlerts.length > 0 && (
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "8px",
            backgroundColor: "#fffbeb",
            border: "1px solid #fde68a",
            marginBottom: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12.5px",
              fontWeight: 800,
              color: "#92400e",
              marginBottom: "6px",
            }}
          >
            <AlertTriangle size={14} />
            <span>支払い前確認（異常視聴検知・保留対象）</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {activeAlerts.map((al, idx) => {
              const isCleared = clearedHolds.has(al.playerId);
              return (
                <div
                  key={`${al.playerId}-${idx}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    fontSize: "12px",
                    color: "#78350f",
                  }}
                >
                  <span>
                    [{al.severity.toUpperCase()}] {al.reason} {isCleared ? "（確認・保留解除済）" : ""}
                  </span>
                  {snap && !isCleared && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        handlePatchSnapshot(snap.id, {
                          action: "clear_hold",
                          playerId: al.playerId,
                          holdReason: al.reason,
                        })
                      }
                      style={{
                        padding: "3px 8px",
                        borderRadius: "5px",
                        border: "1px solid #d97706",
                        backgroundColor: "#ffffff",
                        color: "#92400e",
                        fontSize: "11px",
                        fontWeight: 700,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      確認済・保留解除
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {snap && (snap.breakdown?.playerPayoutRows?.length || 0) > 0 && (
        <div style={{ marginBottom: "12px" }}>
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
            確定スナップショット内訳（振込チェック）
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            {(snap.breakdown?.playerPayoutRows || []).map((row) => {
              const isPaid = paidRecipientIds.has(row.id);
              const isHeld = row.payoutHold && !clearedHolds.has(row.id);
              return (
                <div
                  key={row.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "6px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#f9fafb",
                    border: "1px solid #e5e7eb",
                    fontSize: "12px",
                  }}
                >
                  <span>
                    <strong>{row.name}</strong>：{row.watchMinutes}分 ({row.sharePct}%) →{" "}
                    <strong>¥{row.totalPayout.toLocaleString()}</strong>
                    {isHeld && (
                      <span style={{ marginLeft: "6px", color: "#b91c1c", fontWeight: 700 }}>
                        [保留中]
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={submitting || isPaid || isHeld}
                    onClick={() =>
                      handlePatchSnapshot(snap.id, {
                        action: "mark_recipient_paid",
                        recipientId: row.id,
                        recipientLabel: `${row.name}（¥${row.totalPayout.toLocaleString()}）`,
                      })
                    }
                    style={{
                      padding: "4px 9px",
                      borderRadius: "5px",
                      border: "none",
                      backgroundColor: isPaid ? "#10b981" : isHeld ? "#e5e7eb" : "#111827",
                      color: isHeld ? "#6b7280" : "#ffffff",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: isPaid || isHeld ? "default" : "pointer",
                    }}
                  >
                    {isPaid ? "振込済" : isHeld ? "保留解除が必要" : "振込済にする"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {data && data.snapshots.length > 0 && (
        <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: "10px" }}>
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
            過去の確定スナップショット履歴（{data.snapshots.length}件）
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {data.snapshots.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedMonth(s.billing_month)}
                style={{
                  padding: "4px 9px",
                  borderRadius: "6px",
                  border:
                    s.billing_month === selectedMonth
                      ? "1px solid #111827"
                      : "1px solid #d1d5db",
                  backgroundColor:
                    s.billing_month === selectedMonth ? "#111827" : "#ffffff",
                  color: s.billing_month === selectedMonth ? "#ffffff" : "#374151",
                  fontSize: "11.5px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {s.billing_month} (¥{s.total_revenue_jpy.toLocaleString()} /{" "}
                {s.status === "paid" ? "振込済" : "確定"})
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
