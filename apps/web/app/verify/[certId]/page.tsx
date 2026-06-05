"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Verify = {
  valid: boolean;
  reason?: string;
  certificateId?: string;
  type?: string;
  status?: "ISSUED" | "REVOKED";
  recipientName?: string;
  field?: string | null;
  role?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  issuedAt?: string;
  revokedAt?: string | null;
};

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export default function VerifyCertificatePage() {
  const { certId } = useParams<{ certId: string }>();
  const [data, setData] = useState<Verify | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API}/certificates/verify/${encodeURIComponent(certId)}`)
      .then(async (r) => {
        const json = await r.json();
        setData(json);
      })
      .catch(() => setData({ valid: false, reason: "network_error" }))
      .finally(() => setLoading(false));
  }, [certId]);

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="bg-white border rounded-2xl shadow-md max-w-lg w-full p-8 text-center space-y-4">
        <img src="/branding/logo-mark.png" alt="" className="h-14 mx-auto" />
        <h1 className="text-xl font-bold text-[#0B1F4B]">Allied Software Engineers</h1>
        <h2 className="text-sm uppercase tracking-wider text-slate-500">Certificate Verification</h2>
        <div className="font-mono text-base">{certId}</div>
        {loading ? (
          <div className="text-slate-500">Verifying…</div>
        ) : data?.valid ? (
          <>
            <div className="inline-block px-4 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-semibold border border-emerald-200">
              ✓ Valid certificate
            </div>
            <dl className="text-left text-sm space-y-1 mt-3">
              <div><dt className="inline text-slate-500">Type: </dt><dd className="inline font-semibold">{data.type}</dd></div>
              <div><dt className="inline text-slate-500">Recipient: </dt><dd className="inline font-semibold">{data.recipientName}</dd></div>
              {data.field && <div><dt className="inline text-slate-500">Field: </dt><dd className="inline">{data.field}</dd></div>}
              {data.role && <div><dt className="inline text-slate-500">Role: </dt><dd className="inline">{data.role}</dd></div>}
              {data.fromDate && data.toDate && (
                <div><dt className="inline text-slate-500">Period: </dt>
                  <dd className="inline">{new Date(data.fromDate).toLocaleDateString()} — {new Date(data.toDate).toLocaleDateString()}</dd>
                </div>
              )}
              {data.issuedAt && <div><dt className="inline text-slate-500">Issued: </dt><dd className="inline">{new Date(data.issuedAt).toLocaleDateString()}</dd></div>}
            </dl>
          </>
        ) : (
          <div className="inline-block px-4 py-1 bg-rose-100 text-rose-800 rounded-full text-xs font-semibold border border-rose-200">
            ✗ {data?.reason === "not_found" ? "Certificate not found" : data?.status === "REVOKED" ? "Certificate has been revoked" : "Invalid"}
          </div>
        )}
      </div>
    </main>
  );
}
