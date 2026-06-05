"use client";

import * as React from "react";

/**
 * Print-ready offer / employment-confirmation letter (A4 portrait).
 *
 * Theme is FIXED to match the official Allied Software Engineers letterhead.
 * Automation can only edit the labeled fields below; the layout, header bar,
 * watermark and footer are not user-configurable.
 *
 * Drop /branding/letter-bg.png (the official letterhead image) into
 * apps/web/public/branding/ to render the printed background. If absent,
 * the component falls back to a clean white page with the brand strip.
 */

export type LetterValues = {
  refNo: string;
  dated: string;          // ISO date
  subject: string;
  recipientName: string;
  recipientCnic?: string | null;
  designation?: string | null;
  salary?: string | null;
  body: string;           // multi-paragraph free text (use \n\n for paragraphs)
  bullets?: string[] | null;
};

function fmtDate(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function LetterTemplate({ value }: { value: LetterValues }) {
  const paragraphs = value.body.split(/\n{2,}/g).map((s) => s.trim()).filter(Boolean);
  return (
    <div className="ltr-page">
      <div className="ltr-canvas">
        {/* Brand header strip */}
        <div className="ltr-header">
          <img src="/branding/logo-mark.png" alt="" className="ltr-logo" />
          <div className="ltr-brand">ALLIED SOFTWARE ENGINEERS</div>
        </div>

        <div className="ltr-meta">
          <div><span>Dated :</span><b>{fmtDate(value.dated)}</b></div>
          <div><span>Ref :</span><b>{value.refNo}</b></div>
        </div>

        <h2 className="ltr-subject">Subject: {value.subject}</h2>

        <div className="ltr-body">
          {paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {value.bullets && value.bullets.length > 0 && (
            <ul>
              {value.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="ltr-sign">
          <p>For and on behalf of <b>Allied Software Engineers</b></p>
          <p>Chief Executive Officer (CEO) ____________________</p>
          <p>(Official Company Stamp) ____________________</p>
        </div>

        {/* Footer */}
        <div className="ltr-footer">
          <div>0302-8688169 · hr@alliedsoftwareengineer.com · www.alliedsoftwareengineer.com</div>
          <div>House No. C06 Phase I Ibrahim City Khanewal</div>
          <div>Branches: Lahore · Islamabad · Karachi · Bahawalpur · Sahiwal · Multan · Khanewal</div>
        </div>
      </div>

      <style jsx>{`
        .ltr-page {
          width: 210mm;
          min-height: 297mm;
          background: white;
          margin: 0 auto;
          color: #0B1F4B;
          font-family: "Inter", "Segoe UI", system-ui, sans-serif;
          padding: 0;
        }
        .ltr-canvas {
          position: relative;
          width: 100%;
          min-height: 297mm;
          padding: 16mm 18mm 22mm 18mm;
          background-image: url("/branding/letter-bg.png");
          background-size: 100% 100%;
          background-repeat: no-repeat;
        }
        .ltr-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding-bottom: 8mm;
        }
        .ltr-logo { height: 14mm; }
        .ltr-brand {
          font-size: 22pt;
          font-weight: 800;
          color: #1E3A8A;
          letter-spacing: 1px;
        }
        .ltr-meta {
          display: flex;
          justify-content: space-between;
          font-size: 11pt;
          margin: 6mm 0;
        }
        .ltr-meta span { color: #1E3A8A; margin-right: 6px; font-weight: 600; }
        .ltr-meta b { color: #111827; font-weight: 500; }
        .ltr-subject {
          color: #111827;
          font-size: 13pt;
          font-weight: 700;
          text-decoration: underline;
          margin-top: 6mm;
          margin-bottom: 6mm;
        }
        .ltr-body { font-size: 11pt; line-height: 1.7; color: #111827; }
        .ltr-body p { margin: 0 0 4mm 0; }
        .ltr-body ul { margin: 4mm 0 4mm 6mm; padding-left: 4mm; }
        .ltr-body li { margin-bottom: 2mm; }
        .ltr-sign { margin-top: 14mm; font-size: 11pt; line-height: 1.9; }
        .ltr-footer {
          position: absolute;
          left: 18mm;
          right: 18mm;
          bottom: 10mm;
          font-size: 9pt;
          color: #1E3A8A;
          line-height: 1.5;
          border-top: 2px solid #1E3A8A;
          padding-top: 3mm;
        }

        @media print {
          @page { size: A4 portrait; margin: 0; }
          body { margin: 0; }
        }
      `}</style>
    </div>
  );
}
