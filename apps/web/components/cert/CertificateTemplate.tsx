"use client";

import * as React from "react";

/**
 * Print-ready certificate template (A4 landscape, 297×210 mm).
 *
 * The visual theme is FIXED — automation can only edit the values passed
 * as props (name, certificateId, dates, role/field). The background image
 * lives at /branding/cert-{type}.png and matches the four official designs:
 *
 *   - INTERNSHIP    -> /branding/cert-internship.png
 *   - APPRECIATION  -> /branding/cert-appreciation.png
 *   - EMPLOYMENT    -> /branding/cert-employment.png
 *   - EXPERIENCE    -> /branding/cert-experience.png
 *
 * Drop the supplied PNGs into apps/web/public/branding/ to enable. The text
 * positions below align with those template images at 1123×794 px.
 */

export type CertificateType = "INTERNSHIP" | "APPRECIATION" | "EMPLOYMENT" | "EXPERIENCE";

export type CertificateValues = {
  type: CertificateType;
  certificateId: string;
  recipientName: string;
  /** ISO yyyy-mm-dd, used as the "issued on" date in the top-right. */
  issuedOn?: string;
  /** Internship/appreciation: "Web Development". Employment/Experience: designation. */
  field?: string | null;
  role?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
};

const BG_BY_TYPE: Record<CertificateType, string> = {
  INTERNSHIP: "/branding/cert-internship.png",
  APPRECIATION: "/branding/cert-appreciation.png",
  EMPLOYMENT: "/branding/cert-employment.png",
  EXPERIENCE: "/branding/cert-experience.png",
};

function fmt(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function CertificateTemplate({ value }: { value: CertificateValues }) {
  const bg = BG_BY_TYPE[value.type];
  const showFromTo = value.type === "INTERNSHIP" || value.type === "EMPLOYMENT" || value.type === "EXPERIENCE";
  const fieldLabel =
    value.type === "INTERNSHIP" || value.type === "APPRECIATION" ? value.field : value.role;

  return (
    <div className="cert-page">
      <div className="cert-canvas" style={{ backgroundImage: `url(${bg})` }}>
        {/* Top-right meta */}
        <div className="cert-meta">
          <div><span>Certificate ID :</span><b>{value.certificateId}</b></div>
          <div><span>Date :</span><b>{fmt(value.issuedOn ?? new Date().toISOString())}</b></div>
        </div>

        {/* Recipient name (script font) */}
        <div className="cert-name">{value.recipientName}</div>

        {/* Field / role / dates row — positioned over the dotted lines */}
        {fieldLabel && (
          <div className="cert-field">{fieldLabel}</div>
        )}
        {showFromTo && (
          <div className="cert-dates">
            <span className="cert-from">{fmt(value.fromDate)}</span>
            <span className="cert-to">{fmt(value.toDate)}</span>
          </div>
        )}
      </div>

      <style jsx>{`
        .cert-page {
          width: 297mm;
          height: 210mm;
          background: white;
          margin: 0 auto;
        }
        .cert-canvas {
          position: relative;
          width: 100%;
          height: 100%;
          background-size: 100% 100%;
          background-repeat: no-repeat;
          background-color: #ffffff;
          font-family: "Inter", "Segoe UI", system-ui, sans-serif;
          color: #0B1F4B;
        }
        .cert-meta {
          position: absolute;
          top: 6.2%;
          right: 6%;
          font-size: 11pt;
          line-height: 1.7;
          text-align: left;
        }
        .cert-meta span {
          color: #1f2937;
          margin-right: 6px;
        }
        .cert-meta b {
          color: #0B1F4B;
          letter-spacing: 0.5px;
        }
        .cert-name {
          position: absolute;
          left: 0;
          right: 0;
          top: 41%;
          text-align: center;
          font-family: "Great Vibes", "Allura", "Pinyon Script", cursive;
          font-size: 44pt;
          color: #1E3A8A;
          letter-spacing: 1px;
          font-weight: 400;
        }
        .cert-field {
          position: absolute;
          right: 16%;
          top: 53%;
          width: 26%;
          text-align: center;
          font-size: 13pt;
          font-weight: 600;
          color: #0B1F4B;
        }
        .cert-dates {
          position: absolute;
          left: 16%;
          right: 16%;
          top: 58%;
          display: flex;
          justify-content: space-between;
          font-size: 12pt;
        }
        .cert-from { margin-left: 12%; }
        .cert-to { margin-right: 8%; }

        @media print {
          @page { size: A4 landscape; margin: 0; }
          body { margin: 0; }
          .cert-page { box-shadow: none; }
        }
      `}</style>
    </div>
  );
}
