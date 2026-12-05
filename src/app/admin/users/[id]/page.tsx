"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AdminUserDetailView } from "@/components/AdminUserDetailView";

function AdminUserDetailPageContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const userId = decodeURIComponent(String(params?.id || ""));

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#f1f5f9",
        color: "#0f172a",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif',
      }}
    >
      <header
        style={{
          backgroundColor: "#0f172a",
          color: "#ffffff",
          borderBottom: "1px solid #1e293b",
          position: "sticky",
          top: 0,
          zIndex: 30,
        }}
      >
        <div
          style={{
            maxWidth: "960px",
            margin: "0 auto",
            padding: "10px 12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <Link
              href="/admin"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 9px",
                borderRadius: "6px",
                border: "1px solid #334155",
                color: "#e2e8f0",
                fontSize: "12px",
                fontWeight: 700,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={13} />
              <span>CRM一覧へ</span>
            </Link>
            <span
              style={{
                fontSize: "13.5px",
                fontWeight: 800,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              個人詳細
            </span>
          </div>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "5px 9px",
              borderRadius: "6px",
              border: "1px solid #334155",
              color: "#cbd5e1",
              fontSize: "12px",
              fontWeight: 600,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <span>配信サイト</span>
            <ExternalLink size={12} />
          </a>
        </div>
      </header>

      <main style={{ maxWidth: "960px", margin: "0 auto", padding: "14px 12px 48px" }}>
        <AdminUserDetailView
          userId={userId}
          isFullPage
          onSelectUser={(nextId) => router.push(`/admin/users/${encodeURIComponent(nextId)}`)}
        />
      </main>
    </div>
  );
}

export default function AdminUserDetailPage() {
  const params = useParams<{ id: string }>();
  const userId = String(params?.id || "");
  return (
    <RoleGuard
      requiredRole="admin"
      theme="light"
      nextPath={`/admin/users/${encodeURIComponent(userId)}`}
    >
      <AdminUserDetailPageContent />
    </RoleGuard>
  );
}
