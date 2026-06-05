"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { LetterTemplate } from "@/components/cert/LetterTemplate";
import { Button } from "@/components/ui/button";

type Letter = {
  id: string;
  refNo: string;
  subject: string;
  recipientName: string;
  recipientCnic: string | null;
  designation: string | null;
  salary: string | null;
  body: string;
  bullets: string[] | null;
  dated: string;
  status: "ISSUED" | "REVOKED";
};

export default function LetterPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [letter, setLetter] = useState<Letter | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Letter>(`/letters/${id}`)
      .then(setLetter)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Failed"));
  }, [id]);

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!letter) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="bg-slate-100 min-h-screen py-6">
      <div className="max-w-[860px] mx-auto px-4 print:hidden flex items-center justify-between mb-3">
        <div className="text-sm text-slate-600">
          {letter.refNo} {letter.status === "REVOKED" && <span className="text-rose-600">(REVOKED)</span>}
        </div>
        <Button variant="gradient" onClick={() => window.print()}>Print / Save PDF</Button>
      </div>
      <div className="shadow-2xl">
        <LetterTemplate value={letter} />
      </div>
    </main>
  );
}
