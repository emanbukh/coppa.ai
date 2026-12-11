"use client";

import { useState } from "react";
import { FilterChip, IconButton, CoursefileCard, EmptyState } from "@/components/m3";

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
  created_at: string;
};

interface Props {
  generations: Generation[];
}

type Filter = "all" | "completed" | "processing" | "needs_review";

export function CoursefileFilterBar({ generations }: Props) {
  const [filter, setFilter] = useState<Filter>("all");

  const filtered: Generation[] =
    filter === "all" ? generations : generations.filter((g) => g.status === filter);

  return (
    <div className="grid gap-4">
      {/* Filter row */}
      <div className="flex flex-wrap items-center gap-2 pb-2">
        <FilterChip label="All" selected={filter === "all"} onClick={() => setFilter("all")} />
        <FilterChip
          label="Completed"
          selected={filter === "completed"}
          onClick={() => setFilter("completed")}
        />
        <FilterChip
          label="Processing"
          selected={filter === "processing"}
          onClick={() => setFilter("processing")}
        />
        <FilterChip
          label="Needs review"
          selected={filter === "needs_review"}
          onClick={() => setFilter("needs_review")}
        />
      </div>

      {/* Grid or empty state */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="folder_open"
          title="No coursefiles found"
          description={
            filter === "all"
              ? "Upload a Table 4 to generate your first coursefile."
              : `No coursefiles with status "${filter.replace("_", " ")}".`
          }
          action={filter === "all" ? { label: "Upload Table 4", href: "/workspace/upload" } : undefined}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          {filtered.map((g) => {
            const rawScore = g.quality_score;
            const score =
              rawScore != null
                ? rawScore > 1
                  ? Math.round(rawScore)
                  : Math.round(rawScore * 100)
                : 0;
            return (
              <div key={g.id} className="basis-[400px] flex-1 min-w-[280px]">
                <CoursefileCard
                  id={g.id}
                  code={g.course_code ?? "Unknown"}
                  name={g.course_name ?? ""}
                  score={score}
                  docsAt90={0}
                  totalDocs={0}
                  updatedAt={g.created_at}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
