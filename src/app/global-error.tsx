"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          fontFamily: "system-ui, sans-serif",
          gap: "1rem",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>
          Something went wrong
        </h1>
        <p style={{ color: "#666", maxWidth: "32rem" }}>
          An unexpected error occurred. The error has been reported and we are
          looking into it.
        </p>
        <div style={{ display: "flex", gap: "0.75rem" }}>
          <button
            onClick={reset}
            style={{
              padding: "0.5rem 1.5rem",
              borderRadius: "20px",
              border: "1px solid #ccc",
              background: "transparent",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: 500,
            }}
          >
            Try again
          </button>
          <a
            href="/"
            style={{
              padding: "0.5rem 1.5rem",
              borderRadius: "20px",
              border: "1px solid #ccc",
              background: "transparent",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: 500,
              textDecoration: "none",
              color: "inherit",
              display: "inline-flex",
              alignItems: "center",
            }}
          >
            Go home
          </a>
        </div>
      </body>
    </html>
  );
}
