export interface WatchLogAnomalyInput {
  viewer_id: string;
  player_id: string;
  program_id: string;
  watched_seconds: number;
  is_counted_for_payout: boolean;
}

export interface WatchAnomalyAlert {
  type: "high_monthly_volume" | "single_player_concentration" | "single_viewer_dominance";
  severity: "high" | "medium";
  playerId: string;
  viewerId?: string;
  watchedSeconds: number;
  ratioPct?: number;
  reason: string;
}

export interface WatchAnomalySummary {
  alerts: WatchAnomalyAlert[];
  flaggedPlayerIds: string[];
  flaggedViewerIds: string[];
}

// Thresholds tuned to detect automated playback farming & targeted share capture
const HIGH_MONTHLY_VIEWER_SEC = 40 * 3600; // 40 hours/month by a single account
const CONCENTRATION_MIN_SEC = 5 * 3600; // 5 hours/month concentrated on one player
const CONCENTRATION_RATIO = 0.85; // >= 85% of a viewer's valid watch time on a single player
const DOMINANCE_MIN_PLAYER_SEC = 3 * 3600; // player has >= 3 hours/month total
const DOMINANCE_SINGLE_VIEWER_RATIO = 0.7; // >= 70% of player's watch time comes from 1 viewer

/**
 * Analyze monthly payout-eligible watch_logs to detect suspicious playback patterns
 * and flag players whose payout should be held for admin review before settlement.
 */
export function detectWatchAnomalies(logs: WatchLogAnomalyInput[]): WatchAnomalySummary {
  const validLogs = logs.filter(
    (l) => l.is_counted_for_payout === true && Number(l.watched_seconds) > 0
  );

  const viewerTotal = new Map<string, number>();
  const playerTotal = new Map<string, number>();
  const viewerPlayer = new Map<string, Map<string, number>>();
  const playerViewer = new Map<string, Map<string, number>>();

  for (const row of validLogs) {
    const sec = Math.max(0, Math.round(Number(row.watched_seconds) || 0));
    if (sec === 0) continue;

    viewerTotal.set(row.viewer_id, (viewerTotal.get(row.viewer_id) || 0) + sec);
    playerTotal.set(row.player_id, (playerTotal.get(row.player_id) || 0) + sec);

    let vp = viewerPlayer.get(row.viewer_id);
    if (!vp) {
      vp = new Map();
      viewerPlayer.set(row.viewer_id, vp);
    }
    vp.set(row.player_id, (vp.get(row.player_id) || 0) + sec);

    let pv = playerViewer.get(row.player_id);
    if (!pv) {
      pv = new Map();
      playerViewer.set(row.player_id, pv);
    }
    pv.set(row.viewer_id, (pv.get(row.viewer_id) || 0) + sec);
  }

  const alerts: WatchAnomalyAlert[] = [];
  const flaggedPlayerIds = new Set<string>();
  const flaggedViewerIds = new Set<string>();

  // 1. Single viewer with unusually high monthly volume (>= 40h)
  for (const [viewerId, totalSec] of viewerTotal.entries()) {
    if (totalSec >= HIGH_MONTHLY_VIEWER_SEC) {
      flaggedViewerIds.add(viewerId);
      const vp = viewerPlayer.get(viewerId);
      if (vp) {
        let topPlayerId = "";
        let topSec = 0;
        for (const [pid, psec] of vp.entries()) {
          if (psec > topSec) {
            topSec = psec;
            topPlayerId = pid;
          }
        }
        if (topPlayerId) {
          flaggedPlayerIds.add(topPlayerId);
          alerts.push({
            type: "high_monthly_volume",
            severity: "high",
            playerId: topPlayerId,
            viewerId,
            watchedSeconds: totalSec,
            reason: `単一視聴アカウントの月間有効視聴が ${Math.round(totalSec / 3600)} 時間以上に達しています（自動再生・水増しの疑い）`,
          });
        }
      }
    }
  }

  // 2. Single viewer concentrating >= 85% of watch time (>= 5h) on one player
  for (const [viewerId, vp] of viewerPlayer.entries()) {
    const vTotal = viewerTotal.get(viewerId) || 0;
    if (vTotal < CONCENTRATION_MIN_SEC) continue;
    for (const [playerId, pSec] of vp.entries()) {
      const ratio = pSec / vTotal;
      if (pSec >= CONCENTRATION_MIN_SEC && ratio >= CONCENTRATION_RATIO) {
        flaggedViewerIds.add(viewerId);
        flaggedPlayerIds.add(playerId);
        alerts.push({
          type: "single_player_concentration",
          severity: "high",
          playerId,
          viewerId,
          watchedSeconds: pSec,
          ratioPct: Math.round(ratio * 100),
          reason: `1視聴者の有効視聴の ${Math.round(ratio * 100)}%（${Math.round(pSec / 60)}分）が特定プレイヤーに集中しています`,
        });
      }
    }
  }

  // 3. Player's monthly watch time (>= 3h) dominated >= 70% by a single viewer
  for (const [playerId, pv] of playerViewer.entries()) {
    const pTotal = playerTotal.get(playerId) || 0;
    if (pTotal < DOMINANCE_MIN_PLAYER_SEC) continue;
    for (const [viewerId, vSec] of pv.entries()) {
      const ratio = vSec / pTotal;
      if (ratio >= DOMINANCE_SINGLE_VIEWER_RATIO) {
        flaggedViewerIds.add(viewerId);
        flaggedPlayerIds.add(playerId);
        alerts.push({
          type: "single_viewer_dominance",
          severity: "medium",
          playerId,
          viewerId,
          watchedSeconds: vSec,
          ratioPct: Math.round(ratio * 100),
          reason: `対象プレイヤーの有効視聴の ${Math.round(ratio * 100)}% が単一アカウント由来です`,
        });
      }
    }
  }

  return {
    alerts,
    flaggedPlayerIds: Array.from(flaggedPlayerIds),
    flaggedViewerIds: Array.from(flaggedViewerIds),
  };
}
