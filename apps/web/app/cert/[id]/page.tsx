"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { CertificateTemplate, type CertificateType } from "@/components/cert/CertificateTemplate";
import { Button } from "@/components/ui/button";

type Cert = {
  id: string;
  certificateId: string;
  type: CertificateType;
  status: "ISSUED" | "REVOKED";
  recipientName: string;
  field: string | null;
  role: string | null;
  fromDate: string | null;
  toDate: string | null;
  issuedAt: string;
};

export default function CertificatePrintPage() {
  const params = useParams<{ id: string }>();
  const [cert, setCert] = useState<Cert | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Cert>(`/certificates/${params.id}`)
      .then(setCert)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Failed"));
  }, [params.id]);

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!cert) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="bg-slate-100 min-h-screen py-6">
      <div className="max-w-[1180px] mx-auto px-4 print:hidden flex items-center justify-between mb-3">
        <div className="text-sm text-slate-600">
          {cert.certificateId} · {cert.type} {cert.status === "REVOKED" && <span className="text-rose-600">(REVOKED)</span>}
        </div>
        <Button variant="gradient" onClick={() => window.print()}>Print / Save PDF</Button>
      </div>
      <div className="shadow-2xl">
        <CertificateTemplate value={{
          type: cert.type,
          certificateId: cert.certificateId,
          recipientName: cert.recipientName,
          field: cert.field,
          role: cert.role,
          fromDate: cert.fromDate,
          toDate: cert.toDate,
          issuedOn: cert.issuedAt,
        }} />
      </div>
    </main>
  );
}
