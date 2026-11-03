import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState } from "@/components/ui/states";

const sections: Record<string, { title: string; description: string }> = {
  learn: { title: "Learning workspace is being prepared", description: "Tutor sessions are not connected in this foundation release." },
  labs: { title: "Interactive labs are being prepared", description: "Visualization and DSA lab experiences will appear here as they are implemented." },
  notes: { title: "Your notes space is ready for the next phase", description: "Note capture and refinement are not available in this foundation release." },
  learning: { title: "Your learning history will appear here", description: "Progress tracking has not been implemented yet." },
  interview: { title: "Mock interview practice is coming later", description: "Interview sessions are not available in this foundation release." },
};

export function generateStaticParams() {
  return Object.keys(sections).map((area) => ({ area }));
}

export default async function WorkspacePage({ params }: PageProps<"/[area]">) {
  const { area } = await params;
  const section = sections[area];
  if (!section) notFound();
  return <AppShell><header className="page-header"><span className="eyebrow">LEARNING WORKSPACE</span><h1>{area === "labs" ? "Interactive Labs" : area[0].toUpperCase() + area.slice(1)}</h1></header><EmptyState {...section} /></AppShell>;
}
