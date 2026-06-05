import type { ReactNode } from "react";
import { LogoMark, Logo } from "./logo";

type Props = {
  children: ReactNode;
  hero?: { title: string; subtitle?: string };
  intro?: { title: string; body: string; bullets?: string[] };
};

export function AuthShell({ children, hero, intro }: Props) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-100 to-blue-50">
      {/* Top navy bar */}
      <header className="bg-[#0B1F4B] text-white shadow-md">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-3">
          <LogoMark size={40} />
          <div>
            <div className="font-bold text-base leading-tight">Allied Software Engineers</div>
            <div className="text-xs text-blue-100/80 leading-tight">
              Comprehensive Management System for CEO, Admin, Employees &amp; Interns
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 lg:px-6 py-6 space-y-6">
        {hero && (
          <section className="rounded-2xl px-6 py-10 text-center text-white shadow-lg bg-gradient-to-br from-[#1E73E8] via-[#3B5BDB] to-[#4F46E5]">
            <h1 className="text-3xl md:text-4xl font-extrabold leading-tight tracking-tight">
              {hero.title}
            </h1>
            {hero.subtitle && (
              <p className="mt-3 text-sm md:text-base text-blue-100">{hero.subtitle}</p>
            )}
          </section>
        )}

        {/* Two-column card: left intro (blue gradient) + right form (white) */}
        <section className="rounded-2xl shadow-xl overflow-hidden bg-white border border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-2">
            {/* LEFT: intro panel */}
            {intro ? (
              <div className="relative p-8 md:p-10 text-white bg-gradient-to-br from-[#1E73E8] via-[#3B5BDB] to-[#4F46E5] overflow-hidden">
                {/* Decorative blurred circle */}
                <div className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute -right-10 bottom-10 w-40 h-40 rounded-full bg-white/5 blur-xl" />

                <div className="relative">
                  <div className="bg-white/15 backdrop-blur w-16 h-16 rounded-xl flex items-center justify-center mb-5 shadow-md">
                    <LogoMark size={42} />
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold leading-tight">
                    {intro.title}
                  </h2>
                  <p className="mt-4 text-sm md:text-[15px] leading-relaxed text-blue-50">
                    {intro.body}
                  </p>
                  {intro.bullets && intro.bullets.length > 0 && (
                    <div className="mt-6">
                      <div className="text-sm font-semibold mb-2">Instructions:</div>
                      <div className="h-px bg-white/30 mb-3" />
                      <ul className="space-y-3">
                        {intro.bullets.map((b, i) => (
                          <li
                            key={i}
                            className="bg-white/10 rounded-lg px-3 py-2 text-[13px] md:text-sm text-blue-50 flex gap-2"
                          >
                            <span className="text-blue-100 mt-0.5">•</span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* RIGHT: form */}
            <div className={`p-8 md:p-10 ${intro ? "" : "lg:col-span-2"}`}>{children}</div>
          </div>
        </section>

        <footer className="text-center text-[11px] md:text-xs text-slate-500 pt-2 pb-6 leading-relaxed">
          © Copyright All Rights Reserved {new Date().getFullYear()}
          <br />
          <span className="text-slate-400">
            Allied Software Engineers || Automation Department
          </span>
        </footer>
      </main>
    </div>
  );
}

export function BrandTextBlock() {
  return <Logo withText size={48} />;
}
