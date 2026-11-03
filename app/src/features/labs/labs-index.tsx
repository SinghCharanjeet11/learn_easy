"use client";

import { Brain, FlaskConical } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/layout/app-shell";
import { dataStructureModules } from "@/features/code-lab/registry";

export function LabsIndex() {
  return (
    <AppShell>
      <header className="page-header">
        <span className="eyebrow">INTERACTIVE LABS</span>
        <h1>Learn by experimenting</h1>
        <p>Every lab is deterministic and schema-validated. Learner code is never executed, and predictions you make are judged by the server.</p>
      </header>
      <section className="labs-grid" aria-label="Available labs">
        {[...dataStructureModules.values()].map((module) => (
          <Link key={module.id} className="panel lab-card" href={`/code-lab?module=${module.id}`}>
            <FlaskConical size={20} aria-hidden="true" />
            <span className="eyebrow">DATA STRUCTURE</span>
            <h2>{module.name}</h2>
            <p>{module.description}</p>
            <span className="lab-card-cta">Open the {module.name.toLowerCase()} lab →</span>
          </Link>
        ))}
        <Link className="panel lab-card" href="/learn/brain">
          <Brain size={20} aria-hidden="true" />
          <span className="eyebrow">SPATIAL SUBJECT</span>
          <h2>Brain showcase</h2>
          <p>Explore a simplified, educational brain map with an accessible region list and optional hand gestures.</p>
          <span className="lab-card-cta">Open the brain showcase →</span>
        </Link>
      </section>
    </AppShell>
  );
}
